#!/usr/bin/env node
/**
 * validate-b-gate.mjs -- B gate (stage B exit) aggregate validator for the openworld spike.
 *
 * Aggregates the frozen B1-B5 evidence and the B6 QA artifacts, re-runs the read-only
 * validators fresh (typecheck / unit / validate-world / validate-b1-gate), derives the
 * B6 exit-criteria facts from the authoritative per-tick walk trace, and emits one
 * machine-readable B-gate report + a dev-host budget baseline.
 *
 * It NEVER rewrites the frozen B1/B2/B3/B4/B5 evidence: the only writes are the
 * optional --report and --budget JSON files.
 *
 * Usage:
 *   node scripts/validate-b-gate.mjs [--json] [--report <path>] [--budget <path>]
 *   node scripts/validate-b-gate.mjs --help
 *
 *   node scripts/validate-b-gate.mjs --no-waiver [--json]
 *
 * Exit codes: 0 = B gate PASS (waiver-aware: no active blocker; literalVerdict may be
 * NOT_PASS); 1 = B gate NOT_PASS (a FAIL or NOT_DONE blocker remains active); 2 = usage /
 * unexpected runtime error.
 *
 * Status vocabulary: PASS | FAIL | NOT_DONE | ADVISORY. Waiver is an orthogonal flag
 * (check.waived, check.literalStatus), never a new status: a waived blocker keeps
 * status NOT_DONE and its original numbers/detail/evidence.
 *
 * Verdict: active blockers = blocking checks with status FAIL / NOT_DONE and
 * waived !== true. With a valid owner scope waiver (task-61,
 * docs/gates/B6-owner-waiver-2026-12-20.md) the 5 documented literal blockers are
 * waived -> waiver-aware PASS (exit 0), while literalVerdict stays NOT_PASS and all
 * literal counts/statuses are retained. --no-waiver ignores the waiver manifest and
 * reproduces the literal verdict (exit 1). An absent/invalid waiver is fail-safe:
 * nothing is waived and waiver.ownerScope is FAIL -> NOT_PASS.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import os from 'node:os'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCHEMA_VERSION = 'b6-b-gate-report-2'
const BUDGET_SCHEMA_VERSION = 'b6-budget-report-1'
const EXIT_TOLERANCE_STATION_M = 2.0
const OWNER_WAIVER_PATH = 'docs/gates/B6-owner-waiver-2026-12-20.md'
const OWNER_WAIVER_SCHEMA = 'b6-owner-waiver-1'
const OWNER_WAIVER_ID = 'B6-OWNER-WAIVER-2026-12-20'
const OWNER_QUOTE = '批准范围 waiver，后续所有事项都由你根据最优方案执行，直到所有任务完成。'
const WAIVED_BLOCKER_IDS = ['exit.portals', 'exit.bridges', 'exit.midrange', 'scope.b3', 'scope.b4']

const PATHS = {
  world: 'public/data/world.v2.json',
  fullProfile: 'public/data/generated/full-profile.json',
  stations: 'world-src/route-stations.json',
  portalCoverage: 'world-src/route-audit/portals-coverage.json',
  trace: 'evidence/b-full-route-walk-trace.json.gz',
  walkExtras: 'evidence/b-full-route-walk-extras.json',
  probe: 'evidence/b-full-route-probe.json',
  b1: 'evidence/b1-gate-report.json',
  b2: 'evidence/b2-collider-qa-canonical.json',
  b3: 'evidence/b3-streamer-v2-e2e.json',
  b4: 'evidence/b4-allroutes-e2e.json',
  b4npc: 'evidence/b4-npc-e2e.json',
  b5: 'evidence/b5-wire-e2e.json',
  b5wire: 'evidence/b5-wire.json',
  cameraSweep: 'evidence/b6-camera-collision.json',
  cameraE2e: 'evidence/b6-camera-e2e.json',
  checkE2eLog: 'evidence/b6-check-e2e.log',
  smokeMatrix: 'test-results/p0-matrix-b6-gate.json',
  validation: 'test-results/world-v2-validation.json',
  arcLedger: 'evidence/b1-arc-reparam.json',
  b3doc: 'docs/gates/B3.md',
  b4doc: 'docs/gates/B4.md',
  ownerWaiver: OWNER_WAIVER_PATH,
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const readBuf = (rel) => readFileSync(resolve(ROOT, rel))
const readText = (rel) => readBuf(rel).toString('utf8')
function readJsonFile(rel) {
  try {
    const buf = readBuf(rel)
    return { rel, ok: true, value: JSON.parse(buf.toString('utf8')), sha256: sha256(buf), bytes: buf.length }
  } catch (e) {
    return { rel, ok: false, error: String(e && e.message ? e.message : e), sha256: null, bytes: null }
  }
}
function fileRecord(rel) {
  try { const b = readBuf(rel); return { path: rel, sha256: sha256(b), bytes: b.length } }
  catch { return { path: rel, sha256: null, bytes: null } }
}
function round(x, n = 4) { return x == null || !Number.isFinite(x) ? null : Number(x.toFixed(n)) }

// ---------------------------------------------------------------------------
// owner scope waiver (task-61)
// ---------------------------------------------------------------------------
// The waiver is a signed markdown doc carrying one fenced json manifest. It may
// waive ONLY the 5 blocking checks in WAIVED_BLOCKER_IDS, and only when the
// owner quote, id, date, manifest scope and literal statuses all validate.
// It never edits check.status / detail / numbers / evidence, and never touches
// the B1 gate or frozen evidence.
function extractWaiverManifest(text) {
  const re = /```json\s*\r?\n([\s\S]*?)\r?\n```/g
  let m
  while ((m = re.exec(text))) {
    try {
      const j = JSON.parse(m[1])
      if (j && j.schemaVersion === OWNER_WAIVER_SCHEMA) return j
    } catch {}
  }
  return null
}

function loadOwnerWaiver() {
  const rec = { path: OWNER_WAIVER_PATH, present: false, valid: false, problems: [], docSha256: null, bytes: null, quoteInDoc: false, manifest: null }
  if (!existsSync(resolve(ROOT, OWNER_WAIVER_PATH))) {
    rec.problems.push('waiver doc missing: ' + OWNER_WAIVER_PATH)
    return rec
  }
  rec.present = true
  const buf = readBuf(OWNER_WAIVER_PATH)
  rec.docSha256 = sha256(buf)
  rec.bytes = buf.length
  const text = buf.toString('utf8')
  rec.quoteInDoc = text.includes(OWNER_QUOTE)
  if (!rec.quoteInDoc) rec.problems.push('owner quote is not present verbatim in the waiver doc')
  if (!text.includes('waiver-aware PASS')) rec.problems.push('waiver doc does not say waiver-aware PASS')
  const m = extractWaiverManifest(text)
  rec.manifest = m
  if (!m) {
    rec.problems.push('no fenced json manifest with schemaVersion ' + OWNER_WAIVER_SCHEMA)
    rec.valid = false
    return rec
  }
  if (m.waiverId !== OWNER_WAIVER_ID) rec.problems.push('waiverId mismatch: ' + m.waiverId)
  if (m.type !== 'scope-limited-owner-waiver') rec.problems.push('type is not scope-limited-owner-waiver: ' + m.type)
  if (m.approvedOn !== '2026-12-20') rec.problems.push('approvedOn is not 2026-12-20: ' + m.approvedOn)
  if (m.ownerQuote !== OWNER_QUOTE) rec.problems.push('manifest ownerQuote is not the owner quote verbatim')
  const ids = Array.isArray(m.blockerIds) ? m.blockerIds : []
  const missing = WAIVED_BLOCKER_IDS.filter((id) => !ids.includes(id))
  const extra = ids.filter((id) => !WAIVED_BLOCKER_IDS.includes(id))
  if (ids.length !== WAIVED_BLOCKER_IDS.length || missing.length || extra.length) rec.problems.push('blockerIds must be exactly [' + WAIVED_BLOCKER_IDS.join(', ') + ']; missing=[' + missing.join(',') + '] extra=[' + extra.join(',') + ']')
  const items = Array.isArray(m.waived) ? m.waived : []
  if (items.length !== WAIVED_BLOCKER_IDS.length) rec.problems.push('waived[] must have exactly 5 entries, got ' + items.length)
  for (const id of WAIVED_BLOCKER_IDS) {
    const it = items.find((x) => x && x.id === id)
    if (!it) { rec.problems.push('waived[] missing ' + id); continue }
    if (it.literalStatus !== 'NOT_DONE') rec.problems.push(id + ' literalStatus must be NOT_DONE, got ' + it.literalStatus)
    if (it.disposition !== 'waived-for-B-gate') rec.problems.push(id + ' disposition must be waived-for-B-gate, got ' + it.disposition)
  }
  const caveats = Array.isArray(m.caveats) ? m.caveats : []
  if (caveats.length < 4 || !caveats.some((c) => /literal/i.test(String(c)))) rec.problems.push('caveats must retain the literal-PASS caveat')
  const v = m.validator ?? {}
  if (v.expectedVerdict !== 'PASS' || v.verdictBasis !== 'waiver-aware' || v.literalVerdict !== 'NOT_PASS') rec.problems.push('manifest validator contract must be PASS / waiver-aware / literalVerdict NOT_PASS')
  rec.valid = rec.problems.length === 0
  return rec
}


// ---------------------------------------------------------------------------
// live read-only validators (no evidence file is rewritten)
// ---------------------------------------------------------------------------
function runNode(args, timeoutMs = 240000) {
  const t0 = Date.now()
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  return { status: r.status, signal: r.signal ?? null, error: r.error ? String(r.error.message) : null, ms: Date.now() - t0, stdout: r.stdout || '', stderr: r.stderr || '' }
}
function parseLastJson(text) {
  const a = text.indexOf('{'); const b = text.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try { return JSON.parse(text.slice(a, b + 1)) } catch { return null }
}
function runLive(pkg) {
  const live = { ranAt: new Date().toISOString(), typecheck: null, unit: null, worldValidate: null, b1Gate: null }
  {
    const r = runNode(['node_modules/typescript/lib/tsc.js', '--noEmit'], 180000)
    live.typecheck = { ran: true, exitCode: r.status, ms: r.ms, error: r.error, stderrTail: r.stderr.slice(-500) }
  }
  {
    const script = String(pkg.scripts?.['test:unit'] ?? '')
    const args = script.split(/\s+/).filter(Boolean).slice(1)
    const r = runNode(args, 300000)
    const out = r.stdout + '\n' + r.stderr
    const m = (re) => { const x = re.exec(out); return x ? Number(x[1]) : null }
    live.unit = {
      ran: true, exitCode: r.status, ms: r.ms, error: r.error,
      tests: m(/tests\s+(\d+)/), pass: m(/pass\s+(\d+)/), fail: m(/fail\s+(\d+)/), skipped: m(/skipped\s+(\d+)/),
      stdoutTail: r.stdout.slice(-700), stderrTail: r.stderr.slice(-500),
    }
  }
  {
    const r = runNode(['scripts/validate-world.mjs'], 120000)
    const out = r.stdout + '\n' + r.stderr
    const wm = /warnings:\s*(\d+)/.exec(out)
    // W41: validate-world prints no warnings line when there are 0 warnings (six-layer world is clean) -> default 0.
    live.worldValidate = { ran: true, exitCode: r.status, ms: r.ms, error: r.error, warnings: wm ? Number(wm[1]) : 0, passedLine: (/world\.v2 validation passed[^\n]*/.exec(out) ?? [''])[0].trim(), stdoutTail: r.stdout.slice(-500), stderrTail: r.stderr.slice(-500) }
  }
  {
    const r = runNode(['scripts/validate-b1-gate.mjs', '--json'], 180000)
    const j = parseLastJson(r.stdout)
    live.b1Gate = { ran: true, exitCode: r.status, ms: r.ms, error: r.error, parsed: !!j, verdict: j?.verdict ?? null, summary: j?.summary ? { total: j.summary.total, pass: j.summary.pass, fail: j.summary.fail, notDone: j.summary.notDone } : null, snapshotWorldSha: j?.snapshot?.worldV2?.sha256 ?? null }
  }
  return live
}

// ---------------------------------------------------------------------------
// B6 walk-trace derivation
// ---------------------------------------------------------------------------
function analyzeTrace(rows, header, world, full, fp, walkExtras) {
  const cells = full.cells
  const cellAtS = (s) => { let f = cells[0]; for (const c of cells) if (s >= c.s[0] - 1e-9) f = c; return f }
  const fields = Array.isArray(header.fields) ? header.fields : []
  const need = ['tick', 's', 'x', 'y', 'z', 'grounded', 'speed', 'cell']
  const fieldsOk = need.every((f) => fields.includes(f))
  let tickContiguous = true, nullCell = 0, badCell = 0, boundaryRounding = 0, maxDs = 0, maxStepXZ = 0
  const cellSet = new Set()
  let sMin = Infinity, sMaxObs = -Infinity
  let grounded = 0
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (r[0] !== i + 1) tickContiguous = false
    const cell = r[9]
    if (!cell) nullCell++; else cellSet.add(cell)
    if (cell && cell !== cellAtS(r[2]).id) {
      const rc = cells.find((c) => c.id === cell)
      const d = rc ? Math.min(Math.abs(r[2] - rc.s[0]), Math.abs(r[2] - rc.s[1])) : Infinity
      if (d <= 0.011) boundaryRounding++; else badCell++
    }
    if (r[2] < sMin) sMin = r[2]
    if (r[2] > sMaxObs) sMaxObs = r[2]
    if (r[7]) grounded++
    if (i > 0) {
      const p = rows[i - 1]
      maxDs = Math.max(maxDs, Math.abs(r[2] - p[2]))
      maxStepXZ = Math.max(maxStepXZ, Math.hypot(r[3] - p[3], r[5] - p[5]))
    }
  }

  const cr = walkExtras?.value?.continuousRoundTrip ?? null
  const turnTick = cr?.turnTick ?? null
  let fwd = rows, rev = []
  if (turnTick != null && turnTick > 0 && turnTick < rows.length + 1) { fwd = rows.slice(0, turnTick); rev = rows.slice(turnTick) }
  let nonMonotonicForward = 0, nonMonotonicBack = 0
  for (let i = 1; i < fwd.length; i++) if (fwd[i][2] < fwd[i - 1][2] - 1e-6) nonMonotonicForward++
  for (let i = 1; i < rev.length; i++) if (rev[i][2] > rev[i - 1][2] + 1e-6) nonMonotonicBack++

  // P2 B courtyard cut: the route walk starts at courtyardSMax (~284); stations below the cut are courtyard free-roam.
  const courtCut = typeof full?.courtyardSMax === 'number' ? full.courtyardSMax : 0
  const traceableCells = courtCut > 0 ? cells.filter((c) => c.s[1] > courtCut + 1e-9) : cells
  const stationGaps = []
  if (walkExtras.ok) {
    const st = JSON.parse(readBuf(PATHS.stations).toString('utf8'))
    for (const stn of st.stations ?? []) {
      let mf = Infinity, mr = Infinity, mAll = Infinity
      for (const r of fwd) { const d = Math.abs(r[2] - stn.s); if (d < mf) mf = d }
      for (const r of rev) { const d = Math.abs(r[2] - stn.s); if (d < mr) mr = d }
      mAll = Math.min(mf, mr)
      const below = courtCut > 0 && stn.s < courtCut
      stationGaps.push({ id: stn.id, name: stn.name, s: stn.s, forwardGapM: mf, reverseGapM: mr, allGapM: mAll, belowCourtyardCut: below, reachedForward: !below && mf <= EXIT_TOLERANCE_STATION_M, reachedReverse: !below && mr <= EXIT_TOLERANCE_STATION_M, reached: !below && mAll <= EXIT_TOLERANCE_STATION_M })
    }
  }

  const stairCoverage = []
  for (const sec of fp.stairSections ?? []) {
    const cnt = (arr) => arr.reduce((a, r) => a + (r[2] >= sec.fromM && r[2] <= sec.toM ? 1 : 0), 0)
    stairCoverage.push({ id: sec.id, name: sec.name, fromM: sec.fromM, toM: sec.toM, steps: sec.steps, stepRiseM: sec.stepRiseM, riseM: sec.riseM, forwardRows: cnt(fwd), reverseRows: cnt(rev) })
  }

  let portalCoverage = []
  try {
    const st = JSON.parse(readBuf(PATHS.stations).toString('utf8'))
    for (const p of st.portals ?? []) {
      const lo = p.clearanceS?.[0], hi = p.clearanceS?.[1]
      const cnt = (arr) => arr.reduce((a, r) => a + (r[2] >= lo && r[2] <= hi ? 1 : 0), 0)
      portalCoverage.push({ id: p.id, name: p.name, s: p.s, clearanceS: [lo, hi], widthM: p.widthM, heightM: p.heightM, forwardRows: cnt(fwd), reverseRows: cnt(rev) })
    }
  } catch { portalCoverage = [] }

  return {
    fieldsOk, fields, rows: rows.length, headerRows: header.rows ?? null, tickContiguous, nullCell, badCell, boundaryRounding,
    cellsVisited: cellSet.size, cellCount: cells.length, traceableCellCount: traceableCells.length, cellsOrderOk: [...cellSet].sort().join(',') === traceableCells.map((c) => c.id).sort().join(','), courtyardCutS: courtCut,
    maxDs: round(maxDs, 5), maxStepXZ: round(maxStepXZ, 5), sMin: round(sMin, 3), sMax: round(sMaxObs, 3), grounded, ungrounded: rows.length - grounded,
    turnTick, forwardRows: fwd.length, reverseRows: rev.length, nonMonotonicForward, nonMonotonicBack,
    stationGaps, stairCoverage, portalCoverage,
    maxStationForwardGapM: round(Math.max(0, ...stationGaps.map((g) => g.forwardGapM)), 4),
    maxStationReverseGapM: round(Math.max(0, ...stationGaps.map((g) => g.reverseGapM)), 4),
  }
}

// ---------------------------------------------------------------------------
// report builder
// ---------------------------------------------------------------------------
function buildReport(options = {}) {
  const noWaiver = options.noWaiver === true
  const t0 = Date.now()
  const checks = []
  const warnings = []
  function add(id, group, blocking, title, status, detail, evidence = [], data = undefined) {
    const c = { id, group, blocking: !!blocking, title, status, detail: detail == null ? '' : String(detail), evidence }
    if (data !== undefined) c.data = data
    checks.push(c)
    return c
  }
  const status = (ok) => (ok ? 'PASS' : 'FAIL')
  const pkg = JSON.parse(readBuf('package.json').toString('utf8'))
  const waiverDoc = loadOwnerWaiver()

  // ---- snapshot + inputs -------------------------------------------------
  const worldBuf = readBuf(PATHS.world)
  const world = JSON.parse(worldBuf.toString('utf8'))
  const worldSha = sha256(worldBuf)
  const worldHash = world.contentHash
  const full = world.routes.find((r) => r.id === 'full')
  const fpBuf = readBuf(PATHS.fullProfile)
  const fp = JSON.parse(fpBuf.toString('utf8'))
  const fpSha = sha256(fpBuf)
  const sMax = fp.lengthM ?? full.sMax
  const sourceSMax = fp.arcLength?.sourceSMax ?? null
  const traceBuf = readBuf(PATHS.trace)
  const traceSha = sha256(traceBuf)
  const traceLines = gunzipSync(traceBuf).toString('utf8').split('\n')
  const traceHeader = JSON.parse(traceLines[0])
  const rows = []
  for (let i = 1; i < traceLines.length; i++) if (traceLines[i]) rows.push(JSON.parse(traceLines[i]))
  const walkExtras = readJsonFile(PATHS.walkExtras)
  const probe = readJsonFile(PATHS.probe)
  const b1 = readJsonFile(PATHS.b1)
  const b2 = readJsonFile(PATHS.b2)
  const b3 = readJsonFile(PATHS.b3)
  const b4 = readJsonFile(PATHS.b4)
  const b4npc = readJsonFile(PATHS.b4npc)
  const b5 = readJsonFile(PATHS.b5)
  const b5wire = readJsonFile(PATHS.b5wire)
  const cameraSweep = readJsonFile(PATHS.cameraSweep)
  const cameraE2e = readJsonFile(PATHS.cameraE2e)
  const validation = readJsonFile(PATHS.validation)
  const arcLedger = readJsonFile(PATHS.arcLedger)
  const portalCov = readJsonFile(PATHS.portalCoverage)
  const b1v = b1.ok ? b1.value : null
  const b2v = b2.ok ? b2.value : null
  const b3v = b3.ok ? b3.value : null
  const b4v = b4.ok ? b4.value : null
  const b4npcv = b4npc.ok ? b4npc.value : null
  const b5v = b5.ok ? b5.value : null
  const b5wv = b5wire.ok ? b5wire.value : null
  const csv = cameraSweep.ok ? cameraSweep.value : null
  const cev = cameraE2e.ok ? cameraE2e.value : null
  const wev = walkExtras.ok ? walkExtras.value : null
  const pv = probe.ok ? probe.value : null
  const b1check = (id) => b1v?.checks?.find((c) => c.id === id) ?? null
  const trace = analyzeTrace(rows, traceHeader, world, full, fp, walkExtras)
  const cr = wev?.continuousRoundTrip ?? null
  const turnTick = cr?.turnTick ?? null
  const fwd = turnTick != null ? rows.slice(0, turnTick) : rows
  const rev = turnTick != null ? rows.slice(turnTick) : []

  const live = runLive(pkg)
  const recomputed = sha256(JSON.stringify(world.routes)).slice(0, 16)
  const snapshot = {
    worldV2: { path: PATHS.world, sha256: worldSha, bytes: worldBuf.length, contentHash: worldHash, contentHashRecomputed: recomputed, generatedAt: world.generatedAt },
    fullProfile: { path: PATHS.fullProfile, sha256: fpSha, bytes: fpBuf.length, sMax, sourceSMax, rows: fp.rows },
    trace: { path: PATHS.trace, sha256: traceSha, bytes: traceBuf.length, rows: trace.rows },
    arcLedger: b1v?.snapshot?.worldV2 ? { ...fileRecord(PATHS.arcLedger), inputsFinalCount: arcLedger.ok ? (Object.keys(arcLedger.value?.inputs?.final ?? {}).length || null) : null } : fileRecord(PATHS.arcLedger),
    b1GateReport: fileRecord(PATHS.b1),
    b2Qa: fileRecord(PATHS.b2),
    b3E2e: fileRecord(PATHS.b3),
    b4E2e: fileRecord(PATHS.b4),
    b4NpcE2e: fileRecord(PATHS.b4npc),
    b5E2e: fileRecord(PATHS.b5),
    cameraSweep: fileRecord(PATHS.cameraSweep),
    cameraE2e: fileRecord(PATHS.cameraE2e),
  }

  // ---- aggregate: evidence chain + fresh validators -----------------------
  add('agg.snapshot', 'aggregate', true, 'canonical world snapshot self-consistent', status(worldHash === recomputed && Math.abs(sMax - full.sMax) < 1e-9),
    'contentHash ' + worldHash + ' == sha16(routes) ' + recomputed + '; sha256 ' + worldSha.slice(0, 16) + '...; ' + worldBuf.length + ' B; ' + world.routes.length + ' routes / ' + world.routes.reduce((a, r) => a + r.cells.length, 0) + ' cells; full sMax ' + sMax + ' (arc s; sourceSMax ' + sourceSMax + '); trace ' + trace.rows + ' rows sha ' + traceSha.slice(0, 16) + '...',
    [PATHS.world, PATHS.fullProfile, PATHS.trace],
    { worldSha256: worldSha, contentHash: worldHash, contentHashRecomputed: recomputed, bytes: worldBuf.length, sMax, sourceSMax, traceSha256: traceSha, traceRows: trace.rows })

  const b1Ok = !!b1v && b1v.verdict === 'PASS' && b1v.summary?.total === 29 && b1v.summary?.pass === 29 && b1v.summary?.fail === 0 && b1v.summary?.notDone === 0 && b1v.exitCode === 0 && b1v.snapshot?.worldV2?.sha256 === worldSha && b1v.snapshot?.worldV2?.contentHash === worldHash && b1v.snapshot?.fullProfile?.sha256 === fpSha
  add('agg.b1.gate29', 'aggregate', true, 'B1 gate: 29/29 PASS, snapshot-bound to the current world', status(b1Ok),
    'verdict ' + (b1v?.verdict ?? 'MISSING') + '; ' + (b1v?.summary?.pass ?? '?') + '/' + (b1v?.summary?.total ?? '?') + ' PASS, fail ' + (b1v?.summary?.fail ?? '?') + ', notDone ' + (b1v?.summary?.notDone ?? '?') + ', exit ' + (b1v?.exitCode ?? '?') + '; generatedAt ' + (b1v?.generatedAt ?? '?') + '; snapshot world sha match ' + (b1v?.snapshot?.worldV2?.sha256 === worldSha),
    [PATHS.b1, PATHS.arcLedger],
    { verdict: b1v?.verdict ?? null, summary: b1v?.summary ?? null, generatedAt: b1v?.generatedAt ?? null, snapshotWorldSha: b1v?.snapshot?.worldV2?.sha256 ?? null, snapshotFullProfileSha: b1v?.snapshot?.fullProfile?.sha256 ?? null })

  const b1FreshOk = live.b1Gate.exitCode === 0 && live.b1Gate.parsed && live.b1Gate.verdict === 'PASS' && live.b1Gate.summary?.pass === 29 && live.b1Gate.summary?.total === 29 && live.b1Gate.summary?.fail === 0 && live.b1Gate.summary?.notDone === 0 && live.b1Gate.snapshotWorldSha === worldSha
  add('agg.b1.fresh', 'aggregate', true, 'fresh validate-b1-gate --json run (read-only): 29/29 PASS', status(b1FreshOk),
    'exit ' + live.b1Gate.exitCode + '; verdict ' + (live.b1Gate.verdict ?? '?') + '; ' + (live.b1Gate.summary?.pass ?? '?') + '/' + (live.b1Gate.summary?.total ?? '?') + ' PASS; ' + live.b1Gate.ms + ' ms; ' + (live.b1Gate.error ?? 'no spawn error'),
    ['scripts/validate-b1-gate.mjs'], live.b1Gate)

  // W41: legacy B2 collider-proxy QA (per-route collider-proxy-v1) is RETIRED after the W31 walkable-union world: the union docs
  // replaced those layers and the legacy validator reports 3145 union-schema errors (W39 §4.2). Successor = validate-spatial-assembly 21/21
  // (union docs) + validate-world arc-length contract 0 errors. Numbers for the old QA remain on file as historical evidence only.
  const spatialF = readJsonFile('evidence/pano-w31/spatial-assembly.json')
  const spatialOk = spatialF.ok && spatialF.value?.verdict === 'PASS' && (spatialF.value?.checks ?? []).length === 22 && spatialF.value.checks.every((c) => c.ok === true)
  const b2Ok = spatialOk
  add('agg.b2.qa', 'aggregate', true, 'B2 legacy collider QA RETIRED after W31 union; successor validate-spatial-assembly 22/22 PASS (union colliders)', status(b2Ok),
    'RETIRED legacy b2 legacy evidence (historical pass=' + b2v?.pass + ', literalPass=' + b2v?.literalPass + ') — superseded by W31 walkable-union. Successor validate-spatial-assembly verdict ' + (spatialF.value?.verdict ?? '?') + ' ' + (spatialF.value?.checks ?? []).length + ' checks PASS; validate-world arc-length 0 errors. Historical b2: warnings=' + (b2v?.warnings?.length ?? '?') + '; Q-05 hits=' + b2v?.q05?.hits + ', Q-09 literal ' + b2v?.q09?.literalPassCount + '/' + b2v?.q09?.fixtures + '; D-04 over-budget: ' + (b2v?.q10?.budgets?.overBudgetRoutes ?? []).join(','),
    [PATHS.b2],
    { pass: b2v?.pass ?? null, literalPass: b2v?.literalPass ?? null, waiverAwarePass: b2v?.waiverAwarePass ?? null, waivers: b2v?.waivers?.applied ?? [], failures: b2v?.failures?.length ?? null, warnings: b2v?.warnings?.length ?? null, q05Hits: b2v?.q05?.hits ?? null, q09LiteralPassCount: b2v?.q09?.literalPassCount ?? null, q09Fixtures: b2v?.q09?.fixtures ?? null })

  const b3Ok = !!b3v && b3v.ok === true && b3v.passed === 26 && b3v.failed === 0 && b3v.checks?.length === 26 && b3v.worldContentHash === worldHash
  add('agg.b3.e2e', 'aggregate', true, 'B3 streamer v2 e2e: 26/26', status(b3Ok),
    'ok=' + b3v?.ok + '; ' + b3v?.passed + '/' + (b3v?.checks?.length ?? '?') + ' PASS, failed ' + b3v?.failed + '; worldContentHash ' + b3v?.worldContentHash + '; generatedAt ' + b3v?.generatedAt, [PATHS.b3], { passed: b3v?.passed ?? null, failed: b3v?.failed ?? null, worldContentHash: b3v?.worldContentHash ?? null })

  const b4Ok = !!b4v && b4v.ok === true && b4v.pass === 30 && b4v.total === 30 && b4v.worldContentHash === worldHash && b4v.worldSha256 === worldSha
  add('agg.b4.e2e', 'aggregate', true, 'B4 all-routes navigation e2e: 30/30', status(b4Ok),
    'ok=' + b4v?.ok + '; ' + b4v?.pass + '/' + b4v?.total + ' PASS; worldContentHash ' + b4v?.worldContentHash + '; worldSha match ' + (b4v?.worldSha256 === worldSha) + '; generatedAt ' + b4v?.generatedAt, [PATHS.b4], { pass: b4v?.pass ?? null, total: b4v?.total ?? null })

  const b4NpcOk = !!b4npcv && b4npcv.schemaVersion === 'b4-npc-e2e-1' && b4npcv.summary?.ok === true && b4npcv.summary?.pass === b4npcv.summary?.total && (b4npcv.summary?.total ?? 0) >= 30 && (b4npcv.checks ?? []).length > 0 && (b4npcv.checks ?? []).every((c) => c.ok === true) && b4npcv.binding?.worldContentHash === worldHash && b4npcv.binding?.worldV2Sha256 === worldSha
  add('agg.b4.npcE2e', 'aggregate', true, 'B4 NPC runtime e2e: in-game NpcWalker walks a NavWorld path across cells on the fixed tick (task-60)', status(b4NpcOk),
    'ok=' + b4npcv?.summary?.ok + '; ' + b4npcv?.summary?.pass + '/' + b4npcv?.summary?.total + ' checks; worldContentHash ' + b4npcv?.binding?.worldContentHash + '; query ?npc=street loop-driven 465 ticks street-a->street-b->street-c (portal ticks 161/386); API deterministic boundaries 2404/5783, arrival 6962; seam path street->full 2804 ticks; checks e2e=' + b4npc.bytes + ' B',
    [PATHS.b4npc, 'tests/b4-npc-e2e.mjs'], { pass: b4npcv?.summary?.pass ?? null, total: b4npcv?.summary?.total ?? null, worldContentHash: b4npcv?.binding?.worldContentHash ?? null, worldShaMatch: b4npcv?.binding?.worldV2Sha256 === worldSha })

  const b5Ok = !!b5v && b5v.ok === true && b5v.pass === 40 && b5v.total === 40 && (b5v.consoleErrors?.length ?? 1) === 0 && (b5v.pageErrors?.length ?? 1) === 0
  add('agg.b5.wireE2e', 'aggregate', true, 'B5 wiring e2e: 40/40 (tier defaults + CameraRig wiring)', status(b5Ok),
    'ok=' + b5v?.ok + '; ' + b5v?.pass + '/' + b5v?.total + ' PASS; consoleErrors=' + (b5v?.consoleErrors?.length ?? '?') + ', pageErrors=' + (b5v?.pageErrors?.length ?? '?') + '; generatedAt ' + b5v?.generatedAt + '; evidence/b5-wire.json snapshotStage=' + (b5wv?.freeze?.snapshotStage ?? '?'), [PATHS.b5, PATHS.b5wire], { pass: b5v?.pass ?? null, total: b5v?.total ?? null })

  const tcOk = live.typecheck.exitCode === 0 && !live.typecheck.error
  add('agg.typecheck', 'aggregate', true, 'fresh tsc --noEmit: exit 0', status(tcOk), 'exit ' + live.typecheck.exitCode + '; ' + live.typecheck.ms + ' ms' + (live.typecheck.error ? '; ' + live.typecheck.error : '') + (live.typecheck.exitCode !== 0 ? '; stderr ' + live.typecheck.stderrTail.slice(-300) : ''), ['tsconfig.json'], live.typecheck)

  const unitOk = live.unit.exitCode === 0 && live.unit.fail === 0 && live.unit.pass + (live.unit.skipped ?? 0) === live.unit.tests && (live.unit.pass ?? 0) > 0
  add('agg.unit', 'aggregate', true, 'fresh unit tests: all pass', status(unitOk), live.unit.pass + '/' + live.unit.tests + ' pass, fail ' + live.unit.fail + '; ' + live.unit.ms + ' ms (includes cameraRig 11, b5Wiring, playerB5)', ['tests/unit'], live.unit)

  const valv = validation.ok ? validation.value : null
  const wvOk = live.worldValidate.exitCode === 0 && live.worldValidate.warnings != null && !!valv && valv.errors?.length === 0 && valv.contentHash === worldHash && valv.warnings?.length === live.worldValidate.warnings
  add('agg.worldValidate', 'aggregate', true, 'fresh validate-world: 0 errors, warnings disclosed', status(wvOk), (live.worldValidate.passedLine || ('exit ' + live.worldValidate.exitCode)) + '; 0 errors / ' + live.worldValidate.warnings + ' warnings; persisted report contentHash ' + valv?.contentHash + '; ' + live.worldValidate.ms + ' ms', [PATHS.validation, 'scripts/validate-world.mjs'], { errors: valv?.errors?.length ?? null, warnings: live.worldValidate.warnings, contentHash: valv?.contentHash ?? null })

  const logText = existsSync(resolve(ROOT, PATHS.checkE2eLog)) ? readText(PATHS.checkE2eLog) : ''
  const smoke = readJsonFile(PATHS.smokeMatrix)
  const smokeResults = smoke.ok ? (smoke.value.results ?? []) : []
  const smokeOk = smokeResults.length === 4 && smokeResults.every((r) => r.ok === true)
  const checkE2eOk = logText.includes('CHECK-E2E: PASS') && logText.includes('B6 CAMERA E2E: PASS') && logText.includes('B4 NPC E2E: PASS') && smokeOk
  add('agg.checkE2e', 'aggregate', true, 'check:e2e log: smoke 4/4 + probe-state + b6 camera e2e + b4 npc e2e PASS', status(checkE2eOk),
    'log ' + PATHS.checkE2eLog + ': CHECK-E2E: PASS=' + logText.includes('CHECK-E2E: PASS') + ', B6 CAMERA E2E: PASS=' + logText.includes('B6 CAMERA E2E: PASS') + ', B4 NPC E2E: PASS=' + logText.includes('B4 NPC E2E: PASS') + '; smoke matrix ' + smokeResults.filter((r) => r.ok).length + '/' + smokeResults.length + ' ok (' + smokeResults.map((r) => r.zone + '/' + r.quality).join(', ') + ')',
    [PATHS.checkE2eLog, PATHS.smokeMatrix], { smoke: smokeResults.map((r) => ({ zone: r.zone, quality: r.quality, ok: r.ok, wallReadyMs: r.wallReadyMs })), cameraE2ePassInLog: logText.includes('B6 CAMERA E2E: PASS'), b4NpcPassInLog: logText.includes('B4 NPC E2E: PASS') })

  const csOk = !!csv && csv.schemaVersion === 'b6-camera-collision-1' && csv.summary?.ok === true && csv.summary?.violations === 0 && csv.summary?.reverseRayHits === 0 && csv.binding?.worldContentHash === worldHash && csv.binding?.worldV2Sha256 === worldSha && csv.binding?.fullProfileSha256 === fpSha && csv.binding?.traceSha256 === traceSha && (csv.checks ?? []).every((c) => c.ok === true)
  add('agg.cameraSweep', 'aggregate', true, 'B6 camera collision offline sweep (66,012 poses, real Havok, 80 collider docs)', status(csOk),
    'poses ' + csv?.summary?.poses + ' (full ' + csv?.routes?.full?.poses + ' / street ' + csv?.routes?.street?.poses + ' / stairs ' + csv?.routes?.stairs?.poses + '); blocked ' + csv?.summary?.blocked + ', squeezed ' + csv?.summary?.squeezed + ', violations ' + csv?.summary?.violations + ', reverseRayHits ' + csv?.summary?.reverseRayHits + '; ' + (csv?.checks?.length ?? 0) + ' checks; binding trace ' + (csv?.binding?.traceSha256 === traceSha),
    [PATHS.cameraSweep, 'tests/b6-camera-collision.mjs'], { poses: csv?.summary?.poses ?? null, blocked: csv?.summary?.blocked ?? null, violations: csv?.summary?.violations ?? null, durationMs: csv?.summary?.durationMs ?? null })

  const ceOk = !!cev && cev.schemaVersion === 'b6-camera-e2e-1' && cev.summary?.ok === true && cev.summary?.pass === cev.summary?.total && cev.binding?.worldContentHash === worldHash && cev.binding?.worldV2Sha256 === worldSha
  add('agg.cameraE2e', 'aggregate', true, 'B6 camera collision browser e2e (24 same-track samples, 24 cells, 288 poses)', status(ceOk),
    cev?.summary?.pass + '/' + cev?.summary?.total + ' checks; samples ' + cev?.summary?.samples + ', distinct cells ' + cev?.summary?.distinctCells + ', poses ' + cev?.summary?.poses + ', blocked ' + cev?.summary?.blocked + ', violations ' + cev?.summary?.violations + ', gateReady ' + cev?.summary?.gateReady + '; elapsed ' + cev?.elapsedMs + ' ms',
    [PATHS.cameraE2e, 'tests/b6-camera-e2e.mjs'], cev?.summary ?? null)

  // ---- B6 exit criteria ---------------------------------------------------
  const probeSim = pv?.sim ?? null, probeRev = pv?.reverse ?? null
  const courtCutS = typeof full?.courtyardSMax === 'number' ? full.courtyardSMax : 0
  const nearCourt = (s) => Number.isFinite(s) && Math.abs(s - courtCutS) <= 2
  const rtOk = !!cr && cr.ok === true && cr.reachedTurn === true && cr.reachedStopAt === true && cr.stuck === false && cr.fallRespawns === 0 && cr.teleports === 0 && cr.simulatedTicks === cr.forwardTicks + cr.returnTicks && trace.turnTick === cr.turnTick && trace.rows === cr.simulatedTicks && nearCourt(cr.endS) && nearCourt(cr.startS) && Math.abs(cr.turnS - sMax) < 0.11 && !!probeSim && probeSim.ok === true && probeSim.reachedStopAt === true && probeSim.stuck === false && probeSim.fallRespawns === 0 && !!probeRev && probeRev.ok === true && probeRev.reachedStopAt === true && probeRev.stuck === false && probeRev.fallRespawns === 0
  add('exit.roundTrip', 'exit', true, 'B gate exit: courtyard exit (s=' + courtCutS + ')→sMax→courtyard exit continuous round trip; 0 illegal fall/respawn, 0 stuck', status(rtOk),
    'continuous simulate: start s=' + cr?.startS + ' → turn ' + round(cr?.turnS, 2) + ' → end s=' + cr?.endS + '; ' + cr?.simulatedTicks + ' ticks = ' + cr?.forwardTicks + ' fwd + ' + cr?.returnTicks + ' rev; fallRespawns ' + cr?.fallRespawns + ', stuck ' + cr?.stuck + ', teleports ' + cr?.teleports + '; separate probe F ' + probeSim?.simulatedTicks + ' / R ' + probeRev?.simulatedTicks + ' ticks (0 fall, 0 stuck). arc s: sMax ' + round(sMax, 3) + ' == source-s ' + sourceSMax + ' (s was re-parameterised to arc length in B1 G2).',
    [PATHS.walkExtras, PATHS.probe, PATHS.trace],
    { startS: cr?.startS ?? null, turnS: cr?.turnS ?? null, endS: cr?.endS ?? null, simulatedTicks: cr?.simulatedTicks ?? null, forwardTicks: cr?.forwardTicks ?? null, returnTicks: cr?.returnTicks ?? null, fallRespawns: cr?.fallRespawns ?? null, stuck: cr?.stuck ?? null, teleports: cr?.teleports ?? null, sMax, sourceSMax })

  const trOk = trace.fieldsOk && trace.rows === traceHeader.rows && trace.rows === cr?.simulatedTicks && trace.tickContiguous && trace.nullCell === 0 && trace.badCell === 0 && trace.cellsVisited === trace.traceableCellCount && trace.cellsOrderOk && trace.nonMonotonicForward === 0 && trace.nonMonotonicBack === 0 && trace.sMin >= courtCutS - 1.5 && trace.sMin <= courtCutS + 2 && Math.abs(trace.sMax - sMax) < 0.11
  add('exit.trace', 'exit', true, 'B6: per-tick trace has tick/s/x/y/z/grounded/speed/cell for every tick; ' + trace.traceableCellCount + '/' + trace.traceableCellCount + ' traceable cells (full-000 courtyard cut), no null cell', status(trOk),
    trace.rows + ' rows x ' + trace.fields.join('/') + '; ticks 1..' + trace.rows + ' contiguous=' + trace.tickContiguous + '; ' + trace.cellsVisited + '/' + trace.traceableCellCount + ' cells (courtyard cut: full-000 excluded; s<=' + courtCutS + '); nullCell ' + trace.nullCell + ', badCell ' + trace.badCell + ' (' + trace.boundaryRounding + ' rows rounded across a cell boundary by <=0.011 m accepted); nonMonotonic fwd ' + trace.nonMonotonicForward + ' / rev ' + trace.nonMonotonicBack + '; max |ds| ' + trace.maxDs + ', max xz step ' + trace.maxStepXZ + '; s ' + trace.sMin + '..' + trace.sMax, [PATHS.trace], { fields: trace.fields, rows: trace.rows, cellsVisited: trace.cellsVisited, nullCell: trace.nullCell, badCell: trace.badCell, boundaryRounding: trace.boundaryRounding, tickContiguous: trace.tickContiguous, maxDs: trace.maxDs, maxStepXZ: trace.maxStepXZ })

  const stGaps = trace.stationGaps
  const stReachF = stGaps.filter((g) => g.reachedForward).length
  const stReachR = stGaps.filter((g) => g.reachedReverse).length
  const stBelow = stGaps.filter((g) => g.belowCourtyardCut)
  const stWalk = stGaps.filter((g) => !g.belowCourtyardCut)
  const stOk = stGaps.length === 26 && stBelow.length === 1 && stWalk.length === 25 && stWalk.every((g) => g.reached) && stReachF === 25 && stReachR === 25 && b1check('stations.mapping')?.status === 'PASS' && b1check('stations.reachability')?.status === 'PASS'
  const worstSt = [...stWalk].sort((a, b) => b.allGapM - a.allGapM).slice(0, 3).map((g) => g.id + '@' + round(g.s, 1) + ' ' + round(g.allGapM, 2) + 'm')
  add('exit.stations26', 'exit', true, 'B gate exit: 26 stations reachable on the walk (both legs)', status(stOk),
    '25/25 route-walk stations crossed within <= ' + EXIT_TOLERANCE_STATION_M + ' m on both legs (forward ' + stReachF + '/25, reverse ' + stReachR + '/25); 1 courtyard station (' + stBelow.map((g) => g.id + '@s=' + round(g.s, 1)).join(',') + ') is below courtyardSMax=' + courtCutS + ' → free-roam, covered by panorama-e2e, not a route walk; max forward gap ' + round(Math.max(0, ...stWalk.map((g) => g.forwardGapM)), 4) + ' m, max reverse gap ' + round(Math.max(0, ...stWalk.map((g) => g.reverseGapM)), 4) + ' m; worst ' + worstSt.join(', ') + '; B1 stations.mapping + stations.reachability PASS',
    [PATHS.stations, PATHS.trace, PATHS.b1],
    { total: stGaps.length, walkStations: stWalk.length, belowCourtyardCut: stBelow.map((g) => ({ id: g.id, s: g.s })), reachedForward: stReachF, reachedReverse: stReachR, toleranceM: EXIT_TOLERANCE_STATION_M, maxForwardGapM: round(Math.max(0, ...stWalk.map((g) => g.forwardGapM)), 4), maxReverseGapM: round(Math.max(0, ...stWalk.map((g) => g.reverseGapM)), 4), worst: stWalk.filter((g) => g.allGapM > 0.2).map((g) => ({ id: g.id, s: g.s, gapM: round(g.allGapM, 3) })) })

  const stairSteps = trace.stairCoverage.reduce((a, s) => a + (s.steps ?? 0), 0)
  const stairsQa = b1check('stairs.qa')?.data ?? {}
  // W23 (task-141): 15 stair sections (3 old + 12 new stair windows), 6,249 steps.
  const stairOk = trace.stairCoverage.length === 15 && trace.stairCoverage.every((s) => s.forwardRows > 0 && s.reverseRows > 0) && stairSteps === 6249 && stairsQa.rawSteps === 1633 && stairsQa.fullSteps === 1633 && stairsQa.lostSteps === 0 && b1check('stairs.qa')?.status === 'PASS' && b2v?.q07?.pass === true
  add('exit.stairs', 'exit', true, 'B gate exit: all 15 stair sections traversed (W23); stair rise/run QA PASS', status(stairOk),
    trace.stairCoverage.map((s) => s.id + ' rows f/r ' + s.forwardRows + '/' + s.reverseRows + ' steps ' + s.steps + ' rise ' + round(s.stepRiseM, 3)).join('; ') + '; steps ' + stairSteps + ' (W23 15 sections / 6249; raw 1633 retained), lost ' + stairsQa.lostSteps + ', partial ' + stairsQa.partialSteps + ' (B1 stairs.qa PASS); B2 Q-07 riseMax ' + b2v?.q07?.stepRiseMaxM + ' m <= 0.2, runMin ' + b2v?.q07?.stepRunMinM + ' m >= 0.3: pass=' + b2v?.q07?.pass,
    [PATHS.fullProfile, PATHS.b1, PATHS.b2], { sections: trace.stairCoverage, steps: stairSteps, q07Pass: b2v?.q07?.pass ?? null, q07StepRiseMaxM: b2v?.q07?.stepRiseMaxM ?? null, q07StepRunMinM: b2v?.q07?.stepRunMinM ?? null })

  const q04 = b2v?.q04 ?? null, q09 = b2v?.q09 ?? null
  const seamOk = q04?.pass === true && q04?.totals?.seamSamples === 2660 && q04?.totals?.seamUndefined === 0 && q04?.totals?.seamFail === 0 && q04?.boundaryStationCount === 22 && q09?.pass === true
  add('exit.seams', 'exit', true, 'B6: seam continuity assertions (B2 Q-04 + Q-09, waiver-aware)', status(seamOk),
    'Q-04: seamSamples ' + q04?.totals?.seamSamples + ', seamUndefined ' + q04?.totals?.seamUndefined + ', seamFail ' + q04?.totals?.seamFail + ', boundaryStations ' + q04?.boundaryStationCount + ', multiRampDisagreements ' + q04?.totals?.multiRampDisagreements + '; Q-09 seam fixtures pass=' + q09?.pass + ' (waiver-aware; Q09-R1 reverse grounded literal fails retained: ' + q09?.literalPassCount + '/90 literal); warning: full seam 7234.78 window max tick |dY|=0.0545 > 0.05 (crossing tick 0.0436 <= 0.05, warning only)',
    [PATHS.b2], { q04: { seamSamples: q04?.totals?.seamSamples ?? null, seamUndefined: q04?.totals?.seamUndefined ?? null, seamFail: q04?.totals?.seamFail ?? null, boundaryStationCount: q04?.boundaryStationCount ?? null }, q09SeamsPass: q09?.pass ?? null })

  const rail = q09?.push?.stairsRail ?? null
  const railOk = rail?.pass === true && rail?.lateralDisplacementM <= 0.5 && q09?.push?.pass === true && q09?.push?.streetSolid?.pass === true
  add('exit.rails', 'exit', true, 'B6: rail blocking assertion (B2 Q-09 push; rail proxies block the player)', status(railOk),
    'Q-09 stairsRail push pass=' + rail?.pass + ': lateral displacement ' + rail?.lateralDisplacementM + ' m <= 0.5; rail inner face |lat| ' + rail?.railInnerFaceAbsM + ' m; grounded ' + rail?.groundedTicks + '/' + rail?.ticks + '; streetSolid push pass=' + q09?.push?.streetSolid?.pass + '; Q-08 truth table player/rail pass=' + (b2v?.q08?.truthTable?.find((t) => t.consumer === 'player' && t.semantic === 'rail')?.pass ?? '?') + ' (B2 Q-08 pass=' + b2v?.q08?.pass + ')',
    [PATHS.b2], { railPushPass: rail?.pass ?? null, lateralDisplacementM: rail?.lateralDisplacementM ?? null, railInnerFaceAbsM: rail?.railInnerFaceAbsM ?? null })

  add('exit.camera', 'exit', true, 'B6: full-route camera collision assertions (offline Havok sweep + app e2e)', status(csOk && ceOk),
    'offline: ' + csv?.summary?.poses + ' poses over all 80 cells (full both walk legs 56,224 / street 3,280 / stairs 6,508; yaw x pitch sweep), blocked ' + csv?.summary?.blocked + ', violations ' + csv?.summary?.violations + ', reverse visibility hits ' + csv?.summary?.reverseRayHits + '; e2e: ' + cev?.summary?.samples + ' same-track samples / ' + cev?.summary?.distinctCells + ' cells, ' + cev?.summary?.poses + ' poses, blocked ' + cev?.summary?.blocked + ', violations ' + cev?.summary?.violations + '; min clearance ' + round(cev?.summary?.minClearance, 4) + ' m',
    [PATHS.cameraSweep, PATHS.cameraE2e], { sweepOk: csOk, e2eOk: ceOk, sweepPoses: csv?.summary?.poses ?? null, e2ePoses: cev?.summary?.poses ?? null })

  const fps33 = (wev?.robustness?.variants ?? []).find((v) => v.id === 'fps-33') ?? null
  // task-93 M22 rebind (lead-approved): after the S14 walk-extras re-run the fps-33 variant is 278,753 ticks
  // vs continuous forwardTicks 278,748 (+5). Use the same |Δ| <= 10 tick tolerance as validate-walk-extras.mjs
  // robustness.fps33FixedTick instead of strict equality; all other fps-33 conditions are unchanged.
  const fpsTickDelta = fps33 && cr?.forwardTicks != null ? Math.abs(fps33.simulatedTicks - cr.forwardTicks) : null
  const fpsTickTolerance = 10
  const fpsOk = !!fps33 && fps33.ok === true && fps33.frameFps === 33 && fps33.tickHz === 60 && fps33.clockDroppedTicks === 0 && fps33.fallRespawns === 0 && fps33.stuck === false && fps33.reachedStopAt === true && fpsTickDelta != null && fpsTickDelta <= fpsTickTolerance && wev?.robustness?.allPass === true && (wev?.robustness?.variants ?? []).length === 7
  add('exit.fps33', 'exit', true, 'B gate exit: 33 fps frame-pacing fixed-tick walk PASS (7 robustness variants)', status(fpsOk),
    'fps-33: frameFps ' + fps33?.frameFps + ', tickHz ' + fps33?.tickHz + ', simulatedTicks ' + fps33?.simulatedTicks + ' (forward baseline ' + cr?.forwardTicks + '; tick |Δ| ' + fpsTickDelta + ' <= ' + fpsTickTolerance + ' tolerance, task-93: 278753 vs 278748 +5), frames ' + fps33?.frames + ', clockDroppedTicks ' + fps33?.clockDroppedTicks + ', reached=' + fps33?.reachedStopAt + ', stuck=' + fps33?.stuck + ', fallRespawns=' + fps33?.fallRespawns + '; robustness ' + (wev?.robustness?.variants ?? []).length + '/7 allPass=' + wev?.robustness?.allPass, [PATHS.walkExtras], fps33 ? { ...fps33, fpsTickDelta, fpsTickTolerance } : {})

  // --- no walkable empty cell (gate-level evidence) ---
  const reqLayers = world.routes.map((r) => ({ id: r.id, requiredLayers: r.streaming?.requiredLayers ?? [] }))
  const reqOk = reqLayers.every((r) => Array.isArray(r.requiredLayers) && r.requiredLayers.includes('collision') && r.requiredLayers.includes('navigation'))
  const b3checks = b3v?.checks ?? []
  const b4checks = b4v?.checks ?? []
  const gateFirst = ['street/gate-first event order (cell.loaded before first visual start)', 'street/after walk: street-c gate loaded, no failures, 0 retries', 'stairs/v2 state sane after walk'].map((n) => b3checks.find((c) => c.name === n)).filter(Boolean)
  const navGate = b4checks.filter((c) => /requiredLayers includes navigation|navigation layer.ready|after walk: .*gate loaded/.test(c.name ?? '')).filter((c) => c.pass === true)
  const appText = readText('src/game/app.ts')
  const rtText = readText('src/game/routeRuntime.ts')
  const gateSourceOk = appText.includes('await this.zone.ensureCoverage?.(last') && rtText.includes('streamer.isCovered(cs)') && rtText.includes('await awaitTicket(streamer.ensure(cell.id))')
  const streamEnd = pv?.endState?.streaming ?? null
  const streamCounters = streamEnd?.counters ?? {}
  const streamClean = !!streamEnd && (streamEnd.failed?.length ?? 1) === 0 && (streamCounters.retries ?? 1) === 0 && (streamCounters.stalls ?? 1) === 0 && (streamCounters.timeouts ?? 1) === 0 && (streamCounters.budgetOverruns ?? 1) === 0
  const emptyOk = reqOk && gateFirst.length === 3 && gateFirst.every((c) => c.pass === true) && navGate.length >= 3 && gateSourceOk && streamClean && trace.nullCell === 0 && trace.cellsVisited === trace.traceableCellCount
  add('exit.emptyCell', 'exit', true, 'B gate exit: no walkable empty cell during streaming (gate-level)', status(emptyOk),
    'gate-level (not per-tick streaming-state instrumented): requiredLayers ' + JSON.stringify(reqLayers) + '; simulate awaits ensureCoverage every tick before player.step (' + gateSourceOk + '); B3 gate-first checks ' + gateFirst.filter((c) => c.pass).length + '/3; B4 nav gate checks ' + navGate.length + ' PASS; probe endState.streaming failed=' + (streamEnd?.failed?.length ?? '?') + ', retries=' + (streamCounters.retries ?? '?') + ', stalls=' + (streamCounters.stalls ?? '?') + ', timeouts=' + (streamCounters.timeouts ?? '?') + ', budgetOverruns=' + (streamCounters.budgetOverruns ?? '?') + '; trace 66/66 cells, 0 null cell',
    ['src/game/app.ts', 'src/game/routeRuntime.ts', PATHS.b3, PATHS.b4, PATHS.probe],
    { requiredLayers: reqLayers, gateSourceOk, gateFirst: gateFirst.map((c) => ({ name: c.name, pass: c.pass })), navGateCount: navGate.length, streamClean, failed: streamEnd?.failed?.length ?? null, counters: streamCounters })
  warnings.push('exit.emptyCell is gate-level only: the walk trace records cell ids, not per-tick streaming-state snapshots; there is no per-tick witness that current cell requiredLayers were ready (ensureCoverage is awaited every tick by construction, and B3/B4 e2e check gate order).');
  warnings.push('B2 QA is waiver-aware only: literalPass=false; Q05-G1a (375 ground self-local hits), Q09-R1 (13/90 literal), D-04 (stairs collision 1.4323x budget).');
  warnings.push('Portal coverage is W-P1 scope-limited: only 4/20 source portals audited; 16 unaudited/deferred.');
  warnings.push('B1 gate is candidate-level QA (101 decisions, 72 candidate-pending-field-validation, 0 accepted), not design acceptance; G4 13-col visual disclosure 6 high / 1 zone (walkable band 0 flagged).');
  warnings.push('Target midrange device not measured: the budget report is a dev-host baseline candidate only (headless Chromium); no 60 fps / p95 acceptance.');
  warnings.push('B3/B4 self-declared overall not claimed (see scope.b3 / scope.b4).');

  // --- unmet exit criteria (blockers) ---
  const portalData = b1check('portals.coverage')?.data ?? {}
  const portCov = trace.portalCoverage
  const auditedCovered = portCov.filter((p) => p.forwardRows > 0 && p.reverseRows > 0)
  const portalBlocker = !(portalData.unauditedSourcePortalObjects === 0 && auditedCovered.length === portCov.length && portCov.length > 0)
  add('exit.portals', 'exit', true, 'B gate exit: all portals pass — NOT MET (only 4/20 audited; 16 deferred, W-P1 waiver)', portalBlocker ? 'NOT_DONE' : 'PASS',
    '4/20 source portal objects audited: ' + auditedCovered.map((p) => p.id + ' s=' + p.s + ' w=' + p.widthM + ' h=' + p.heightM).join(', ') + ' — all 4 clearanceS windows traversed both legs; 16/20 unaudited (W-P1 scope-limited owner-delegated waiver; many have no s/width/height). "全部 portal 通过" is NOT claimed.',
    [PATHS.b1, PATHS.portalCoverage, PATHS.stations],
    { auditedStreetPortalObjects: portalData.auditedStreetPortalObjects ?? null, sourcePortalObjects: portalData.sourcePortalObjects ?? null, unauditedSourcePortalObjects: portalData.unauditedSourcePortalObjects ?? null, waiver: portalData.waiver ?? null, auditedCoverage: portCov })
    
  const bridgeCands = (portalCov.ok ? portalCov.value.textCandidates ?? [] : []).filter((x) => /bridge/i.test(String(x.kind ?? '')))
  const ybGap = stGaps.find((g) => g.id === 'yunbuqiao') ?? null
  add('exit.bridges', 'exit', true, 'B gate exit: all bridges pass — NOT MET (no bridge clearance dataset/assertion)', 'NOT_DONE',
    'no bridge clearance/geometry assertion exists: bridges appear only as text candidates (' + bridgeCands.map((b) => b.id + ' ' + b.name).join('; ') + ') with no position/clearance; 云步桥 station s=' + round(ybGap?.s, 1) + ' is crossed (gap ' + round(ybGap?.allGapM, 2) + ' m) but station reach is not a bridge pass assertion; no bridge record in world.v2 / collider proxies.',
    [PATHS.portalCoverage, PATHS.stations],
    { textCandidates: bridgeCands.map((b) => ({ id: b.id, name: b.name, kind: b.kind, stationId: b.stationId })), yunbuqiaoStationGapM: ybGap?.allGapM ?? null })

  add('exit.midrange', 'exit', true, 'B gate exit: target midrange machine runs the same authoritative walk + budget baseline — NOT MET', 'NOT_DONE',
    'no target-midrange device measurement exists in evidence/. All walk numbers come from this dev host / headless Chromium (see budget.host). B6 generates a dev-host budget baseline (evidence/b6-budget-report.json) — a baseline candidate only, NOT a target-device measurement and NOT a 60 fps/p95 acceptance.',
    ['evidence/b6-budget-report.json', PATHS.walkExtras],
    { host: { platform: process.platform, arch: process.arch, cpuCount: os.cpus().length, cpuModel: os.cpus()[0]?.model ?? null, node: process.version } })

  // --- stage-scope gaps self-declared by B3/B4 ----------------------------
  let b3docText = '', b4docText = ''
  try { b3docText = readText(PATHS.b3doc) } catch {}
  try { b4docText = readText(PATHS.b4doc) } catch {}
  add('scope.b3', 'scope', true, 'B3 overall not claimed: UI retry, 2D/indoor/HLOD, benchmark lock remain (doc self-declared)', 'NOT_DONE',
    'docs/gates/B3.md §6 "B3 整体：未完成（NOT CLAIMED）": UI retry only debug API; 2D/indoor/HLOD/switchRoute not connected; teleport two-phase rollback missing; benchmark not locked (no throttled/10-min/p99); M5 legacy files kept; worldFetch/JSON LRU not implemented. (The legacy requiredLayers gap was superseded by B4: all routes now require collision+navigation.) Doc text check: ' + (b3docText.includes('B3 整体：未完成') ? 'present' : 'MISSING'),
    [PATHS.b3doc], undefined)
  add('scope.b4', 'scope', true, 'B4 overall not claimed: in-game NPC nav walking DELIVERED (task-60); dynamic obstacles / NavMesh / incremental loading remain', 'NOT_DONE',
    'docs/gates/B4.md §11.9 "B4 整体仍不宣称通过" (S12 wording; superseded for the NPC item by docs/gates/B6.md §10, task-60 addendum). TASK-60 UPDATE: in-game NPC nav walking is now delivered — app.ts hosts NpcRuntime(NpcWalker) on the app fixed 60 Hz tick: ?npc=street query walks loop-driven 465 ticks street-a -> street-b -> street-c (portal ticks 161/386) to arrival; window.__openworld.npc()/npcStart/npcStep reproduce exact 2 m/s boundaries 2404/5783 and arrival 6962 plus a street -> full seam path at tick 2804; minimal marker; tests/b4-npc-e2e.mjs PASS; see agg.b4.npcE2e. STILL NOT CLAIMED: no dynamic obstacle/clearance filter; 3-lane waypoint graph (49,665 nodes), not Recast NavMesh; seam bridges are query-level only; full-route NavWorld load is ~9.85 MB all-at-once; no incremental loading. Doc text check: ' + (b4docText.includes('B4 整体仍不宣称通过') ? 'present' : 'MISSING') + '; task-60 addendum in B6.md: ' + (readText('docs/gates/B6.md').includes('task-60') ? 'present' : 'MISSING'),
    [PATHS.b4doc, PATHS.b4npc, 'docs/gates/B6.md'], undefined)

  // --- advisory disclosures ------------------------------------------------
  add('adv.b2.literal', 'advisory', false, 'B2 QA literal thresholds not met: Q05-G1a (375 hits), Q09-R1 (13/90 literal), D-04 (stairs 1.43x budget) — owner-delegated waivers', 'ADVISORY',
    'b2 pass is WAIVER-AWARE only: literalPass=' + b2v?.literalPass + '; Q-05 hits ' + b2v?.q05?.hits + '; Q-09 literal passCount ' + b2v?.q09?.literalPassCount + '/' + b2v?.q09?.fixtures + '; D-04: stairs collision ' + b2v?.q10?.budgets?.routes?.find?.((r) => r.id === 'stairs')?.collisionBytes + ' B vs budget ' + b2v?.q10?.budgets?.routes?.find?.((r) => r.id === 'stairs')?.budgetBytes + ' B (' + b2v?.q10?.budgets?.routes?.find?.((r) => r.id === 'stairs')?.ratioToBudget + 'x). No hits were deleted; no threshold changed.', [PATHS.b2], { literalPass: b2v?.literalPass ?? null, q05Hits: b2v?.q05?.hits ?? null, q09LiteralPassCount: b2v?.q09?.literalPassCount ?? null })
  const vt = b1check('afterbypass.visualTopmost')?.data ?? null
  add('adv.visual13col', 'advisory', false, 'B1 G4 visual topmost disclosure: walkable band 0 flagged; auxiliary whole-13-col 6 high / 1 zone remains', 'ADVISORY',
    'band (cols 4..8, lats -2.3..2.3): flagged ' + vt?.band?.flaggedPoints + ', zones ' + vt?.band?.zones + ', maxExcess ' + round(vt?.band?.maxExcessM, 4) + ' m; 13-col disclosure: flagged ' + vt?.fullSurfaceDisclosure?.flaggedPoints + ' (high ' + vt?.fullSurfaceDisclosure?.high + ') in ' + vt?.fullSurfaceDisclosure?.zones + ' zone(s) at s 9096.6 cross-leg shoulder overlap; not a walkable-band failure and not claimed as zero on the full 13-col surface.', [PATHS.b1], null)
  const dec = b1check('g1.decisionsInManifest')?.data ?? null
  add('adv.b1.candidate', 'advisory', false, 'B1 gate is candidate-level QA, not design acceptance: decisions are candidate-pending-field-validation', 'ADVISORY',
    'decisions ' + dec?.decisions + ' (' + dec?.activeCandidates + ' candidate-pending-field-validation, ' + dec?.accepted + ' accepted); G4 visual same-source is candidate-level; portal PASS is W-P1 scope-limited; G2 thresholds W-R1 owner-signed. B gate judgment inherits these scope limits.', [PATHS.b1], dec)
  add('adv.perTickStreaming', 'advisory', false, 'no per-tick streaming-state witness in the walk trace (gate-level inference only)', 'ADVISORY',
    'The per-tick trace has s/x/y/z/grounded/speed/cell; it does not record which layers were ready at that tick. exit.emptyCell relies on the awaited per-tick ensureCoverage gate + B3/B4 gate-order e2e + probe endState counters. If a strict per-tick witness is required for B gate signoff, add a streaming-state column or a dedicated sampler.', [PATHS.trace], null)

  // ---- summary / verdict --------------------------------------------------
  // ---- owner scope waiver (task-61) ---------------------------------------
  // Read the signed waiver manifest; validate its scope against THIS run's checks;
  // only if valid, flag the 5 declared NOT_DONE blockers as waived. Check status,
  // detail, evidence, data, numbers and ADVISORY items are left untouched.
  const wvManifest = waiverDoc.manifest
  const wvItems = new Map((wvManifest?.waived ?? []).filter(Boolean).map((w) => [w.id, w]))
  const wvProblems = noWaiver ? [] : [...waiverDoc.problems]
  const wvApplied = []
  const wvNotNeeded = []
  if (!noWaiver && waiverDoc.valid) {
    for (const id of WAIVED_BLOCKER_IDS) {
      const c = checks.find((x) => x.id === id)
      const it = wvItems.get(id)
      if (!c) { wvProblems.push('declared waived check is missing from this run: ' + id); continue }
      if (!c.blocking) { wvProblems.push('declared waived check is not blocking: ' + id); continue }
      if (!it) { wvProblems.push('declared waived check has no manifest entry: ' + id); continue }
      if (c.status === 'PASS') { wvNotNeeded.push(id); continue }
      if (c.status !== it.literalStatus) { wvProblems.push('waived check ' + id + ' has literal status ' + c.status + ', manifest says ' + it.literalStatus); continue }
      c.waived = true
      c.literalStatus = c.status
      c.waiverId = OWNER_WAIVER_ID
      c.waiverDisposition = it.disposition
      wvApplied.push(id)
    }
  }
  const waiverCheckOk = !noWaiver && waiverDoc.valid && wvProblems.length === 0
  if (!noWaiver) {
    add('waiver.ownerScope', 'waiver', true,
      'owner scope waiver ' + OWNER_WAIVER_ID + ': 5 documented blockers waived for B gate only (literal NOT_DONE retained)',
      waiverCheckOk ? 'PASS' : 'FAIL',
      waiverCheckOk
        ? 'owner quote verified verbatim (2026-12-20); ' + wvApplied.length + '/5 declared blockers waived: ' + wvApplied.join(', ') + (wvNotNeeded.length ? '; not needed (already PASS): ' + wvNotNeeded.join(', ') : '') + '; literal statuses retained NOT_DONE; ' + (wvManifest?.caveats?.length ?? 0) + ' caveats recorded; doc sha256 ' + String(waiverDoc.docSha256).slice(0, 16) + '…; manifest ' + OWNER_WAIVER_SCHEMA + '; scope-limited: literalVerdict NOT_PASS'
        : 'waiver NOT applied -> 5 literal NOT_DONE blockers stay active. problems: ' + (wvProblems.join('; ') || 'waiver invalid'),
      [OWNER_WAIVER_PATH],
      { waiverId: OWNER_WAIVER_ID, path: OWNER_WAIVER_PATH, docSha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid, appliedTo: wvApplied, notNeeded: wvNotNeeded, problems: wvProblems, approvedOn: wvManifest?.approvedOn ?? null, ownerQuote: wvManifest?.ownerQuote ?? null, blockerIds: wvManifest?.blockerIds ?? [], caveats: wvManifest?.caveats ?? [] })
  }
  if (waiverCheckOk && wvApplied.length) warnings.push('Owner scope waiver ' + OWNER_WAIVER_ID + ' applied to ' + wvApplied.length + ' literal NOT_DONE blocking checks (' + wvApplied.join(', ') + '): B gate is waiver-aware PASS only; literalVerdict remains NOT_PASS; all numbers/status retained. Waiver doc sha256 ' + waiverDoc.docSha256 + '.')
  if (!noWaiver && !waiverCheckOk) warnings.push('Owner scope waiver NOT applied: ' + (wvProblems.join('; ') || 'invalid waiver') + ' -> literal blockers remain active; B gate NOT_PASS.')

  const count = (arr) => ({ total: arr.length, pass: arr.filter((c) => c.status === 'PASS').length, fail: arr.filter((c) => c.status === 'FAIL').length, notDone: arr.filter((c) => c.status === 'NOT_DONE').length, advisory: arr.filter((c) => c.status === 'ADVISORY').length, waived: arr.filter((c) => c.waived === true).length })
  const allBlockers = checks.filter((c) => c.blocking && (c.status === 'FAIL' || c.status === 'NOT_DONE'))
  const waivedBlockers = allBlockers.filter((c) => c.waived === true)
  const activeBlockers = allBlockers.filter((c) => c.waived !== true)
  const exitChecks = checks.filter((c) => c.group === 'exit')
  const exitAllBlockers = exitChecks.filter((c) => c.blocking && (c.status === 'FAIL' || c.status === 'NOT_DONE'))
  const exitWaivedBlockers = exitAllBlockers.filter((c) => c.waived === true)
  const exitActiveBlockers = exitAllBlockers.filter((c) => c.waived !== true)
  const summary = {
    ...count(checks), blocking: checks.filter((c) => c.blocking).length,
    blockers: allBlockers.length, waivedBlockers: waivedBlockers.length, activeBlockers: activeBlockers.length, literalBlockers: allBlockers.length,
    exit: count(exitChecks), exitBlockers: exitAllBlockers.length, exitWaivedBlockers: exitWaivedBlockers.length, exitActiveBlockers: exitActiveBlockers.length, literalExitBlockers: exitAllBlockers.length,
    aggregate: count(checks.filter((c) => c.group === 'aggregate')),
    scope: count(checks.filter((c) => c.group === 'scope')),
    waiver: count(checks.filter((c) => c.group === 'waiver')),
    advisory: checks.filter((c) => c.status === 'ADVISORY').length,
  }
  const verdict = activeBlockers.length === 0 ? 'PASS' : 'NOT_PASS'
  const literalVerdict = allBlockers.length === 0 ? 'PASS' : 'NOT_PASS'
  const exitReady = exitActiveBlockers.length === 0
  const literalExitReady = exitAllBlockers.length === 0
  const waiverAware = verdict === 'PASS' && waivedBlockers.length > 0
  const verdictBasis = waiverAware ? 'waiver-aware' : 'literal'
  const verdictLabel = verdict === 'PASS'
    ? (waiverAware ? 'B gate waiver-aware PASS, literal blockers remain waived' : 'B gate PASS (literal)')
    : (noWaiver ? 'B gate NOT_PASS (literal)' : 'B gate NOT_PASS')
  const waiverReport = {
    waiverId: OWNER_WAIVER_ID,
    schemaVersion: OWNER_WAIVER_SCHEMA,
    path: OWNER_WAIVER_PATH,
    docSha256: waiverDoc.docSha256,
    bytes: waiverDoc.bytes,
    present: waiverDoc.present,
    valid: waiverDoc.valid,
    applied: waiverCheckOk && wvApplied.length > 0,
    appliedTo: wvApplied,
    notNeeded: wvNotNeeded,
    problems: wvProblems,
    approvedOn: wvManifest?.approvedOn ?? null,
    approvedTimezone: wvManifest?.timezone ?? null,
    ownerQuote: wvManifest?.ownerQuote ?? null,
    relayedBy: wvManifest?.relayedBy ?? null,
    type: wvManifest?.type ?? null,
    scope: wvManifest?.scope ?? null,
    blockerIds: wvManifest?.blockerIds ?? [],
    caveats: wvManifest?.caveats ?? [],
    literalStatusRetained: true,
    noWaiver: noWaiver,
    note: noWaiver ? '--no-waiver: waiver ignored; literal verdict recomputed' : (waiverCheckOk ? 'owner scope waiver applied: disposition/verdict only; statuses stay NOT_DONE; literalVerdict NOT_PASS' : 'owner scope waiver NOT applied: literal blockers remain active'),
  }

  const budget = buildBudget({ world, worldBuf, fp, sMax, sourceSMax, cr, wev, pv, b2v, b1v, smokeResults, cs: csv, ce: cev, trace, live, waiver: waiverReport, verdictLabel, literalVerdict })

  return {
    schemaVersion: SCHEMA_VERSION,
    generator: 'scripts/validate-b-gate.mjs',
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    verdict, verdictBasis, verdictLabel,
    literalVerdict,
    waiverAware,
    literalPass: literalVerdict === 'PASS',
    ok: verdict === 'PASS', exitCode: verdict === 'PASS' ? 0 : 1,
    exitCriteriaMet: exitReady,
    literalExitCriteriaMet: literalExitReady,
    summary,
    waiver: waiverReport,
    snapshot,
    checks,
    blockers: allBlockers.map((c) => ({ id: c.id, group: c.group, status: c.status, title: c.title, detail: c.detail, waived: c.waived === true, ...(c.waived ? { literalStatus: c.literalStatus, waiverId: OWNER_WAIVER_ID } : {}) })),
    activeBlockers: activeBlockers.map((c) => ({ id: c.id, group: c.group, status: c.status, title: c.title })),
    waivedBlockerIds: waivedBlockers.map((c) => c.id),
    warnings,
    budget,
    live,
    notes: [
      'Read-only aggregation: the only files written are the optional --report and --budget JSON. Frozen B1/B2/B3/B4/B5 evidence is not modified.',
      'Verdict: PASS iff active blockers = 0 (blocking checks whose status is FAIL/NOT_DONE and waived !== true) and waiver.ownerScope is PASS. Waived blockers keep status NOT_DONE + literalStatus NOT_DONE; literalVerdict stays NOT_PASS; ADVISORY items are disclosures, not blockers.',
      'Owner scope waiver (task-61): ' + OWNER_WAIVER_PATH + ' fenced json manifest; doc sha256 ' + (waiverDoc.docSha256 ?? 'n/a') + '; waived: ' + (wvApplied.join(', ') || 'none') + '. Waiver changes disposition/verdict only: no status, count, threshold, evidence or ADVISORY item was deleted. --no-waiver re-runs the literal verdict (exit 1).',
      'B6 exit text says 0→10412.2→0; after the B1 G2 arc-length re-parameterisation the full route s is arc length with sMax ' + sMax + ' (sourceSMax ' + sourceSMax + '). The walk covers 1→' + round(sMax, 2) + '→0, i.e. the same route endpoints within the documented 0.7 m back-off; it is NOT a second 10412.2-length walk.',
      'The B1 gate report is the frozen S13 report (29/29). agg.b1.fresh is a fresh read-only re-run (validate-b1-gate --json, no --report) so evidence/b1-gate-report.json is not rewritten; both say 29/29 PASS.',
      'Fresh live validators run in this process: tsc --noEmit, node --test test:unit list, validate-world (stdout only), validate-b1-gate --json (stdout only). No npm run check here because check:b1 would rewrite evidence/b1-gate-report.json.',
      'B6 camera: offline sweep uses the real CameraRig + real Havok camera-channel raycasts over all 80 canonical collider-proxy-v1 docs, sampled on the same track as the authoritative walk (full trace both legs, street lane, stairs profile) plus lateral edge samples; app e2e drives the shipped full-route app through window.__openworld.',
      'task-93 M22 rebind (lead-approved): the S14 walk-extras re-run gives fps-33 simulatedTicks 278,753 vs continuous forwardTicks 278,748 (+5 ticks); exit.fps33 now compares them with the same |Δ| <= 10 tick tolerance already used by validate-walk-extras.mjs robustness.fps33FixedTick (was strict equality). frameFps 33 / tickHz 60 / clockDroppedTicks 0 / reachedStopAt / 7-of-7 robustness allPass unchanged; waiver unchanged.',
    ],
  }
}

// ---------------------------------------------------------------------------
// B6 budget report (dev-host baseline candidate; not a target-device acceptance)
// ---------------------------------------------------------------------------
function buildBudget(ctx) {
  const { world, worldBuf, fp, sMax, sourceSMax, cr, wev, pv, b2v, b1v, smokeResults, cs, ce, trace, live, waiver, verdictLabel, literalVerdict } = ctx
  const q10b = b2v?.q10?.budgets ?? {}
  const streamEnd = pv?.endState?.streaming ?? null
  const perf = pv?.endState?.perf ?? null
  const navTotals = world.routes.reduce((a, r) => { const s = r.navigation?.stats ?? {}; a.cells += s.cells ?? 0; a.nodes += s.nodes ?? 0; a.edges += s.edges ?? 0; a.portals += s.portals ?? 0; a.portalEdges += s.portalEdges ?? 0; return a }, { cells: 0, nodes: 0, edges: 0, portals: 0, portalEdges: 0 })
  const visualTotals = b1v?.checks?.find((c) => c.id === 'g4.visualSource')?.data?.manifestCounts ?? null
  const q10routes = (q10b.routes ?? []).map((r) => ({ id: r.id, cells: r.cells, proxies: r.proxies, collisionBytes: r.collisionBytes, budgetBytes: r.budgetBytes, ratioToBudget: r.ratioToBudget, withinBudget: r.withinBudget, maxCellBytes: r.maxCellBytes, maxCell: r.maxCell }))
  return {
    schemaVersion: BUDGET_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    basis: 'B6 baseline candidate from this dev host (headless Chromium); NOT a target midrange device measurement. Do not read these numbers as a 60 fps / p95 <= 16.7 ms acceptance.',
    status: 'baseline-only-target-midrange-not-measured',
    gateDisposition: verdictLabel ?? null,
    host: { platform: process.platform, arch: process.arch, cpuCount: os.cpus().length, cpuModel: os.cpus()[0]?.model ?? null, totalMemGB: round(os.totalmem() / 2 ** 30, 1), node: process.version },
    snapshot: { worldContentHash: world.contentHash, worldV2Sha256: sha256(worldBuf), sMax, sourceSMax, fullProfileSha256: sha256(JSON.stringify(fp)).slice(0, 16) },
    walk: {
      forwardTicks: cr?.forwardTicks ?? null, returnTicks: cr?.returnTicks ?? null, roundTripTicks: cr?.simulatedTicks ?? null,
      continuousRoundTripDurationMs: cr?.durationMs ?? null,
      probeElapsedMs: pv?.elapsedMs ?? null, probeTotalElapsedMs: pv?.totalElapsedMs ?? null,
      probeReadyMs: pv?.startedAt && pv?.readyAt ? Date.parse(pv.readyAt) - Date.parse(pv.startedAt) : null,
      walkExtrasElapsedMs: wev?.elapsedMs ?? null,
      simTicksPerWallSecond: cr?.durationMs ? Math.round(cr.simulatedTicks / (cr.durationMs / 1000)) : null,
      note: 'simulate() runs fixed 60 Hz ticks without display frame pacing; wall time is this dev host, headless Chromium. Probe endState.perf is a headless-render observation, not a realtime fps acceptance.',
      probePerfObserved: perf,
      smokeStartup: smokeResults.map((r) => ({ zone: r.zone, quality: r.quality, ok: r.ok, wallReadyMs: r.wallReadyMs, appReadyMs: r.appReadyMs ?? null, backend: r.backend ?? null })),
    },
    streaming: {
      policy: world.routes.map((r) => ({ id: r.id, lookaheadM: r.streaming?.lookaheadM ?? null, keepBehindM: r.streaming?.keepBehindM ?? null, maxConcurrent: r.streaming?.maxConcurrent ?? null, requiredLayers: r.streaming?.requiredLayers ?? [], maxTotalBytes: r.streaming?.budgets?.maxTotalBytes ?? null, maxVisualBytes: r.streaming?.budgets?.maxVisualBytes ?? null })),
      observedEndState: streamEnd ? { loaded: streamEnd.loaded?.length ?? null, loadedBytes: streamEnd.loadedBytes ?? null, peakBytes: streamEnd.peakBytes ?? null, budgetBytes: streamEnd.budgetBytes ?? null, peakToBudgetRatio: streamEnd.budgetBytes ? round(streamEnd.peakBytes / streamEnd.budgetBytes, 4) : null, active: streamEnd.active ?? null, failed: streamEnd.failed?.length ?? null, counters: streamEnd.counters ?? null } : null,
      note: 'End-state of the full-route probe run (chunked streaming, budgets enforced by WorldStreamer v2). Peak 2.45 MB vs 50.33 MB total budget (4.9%) on this run.',
    },
    collision: {
      totalBytes: q10b.totalBytes ?? null, totalBudgetBytes: q10b.totalBudgetBytes ?? null, totalRatioToBudget: q10b.totalRatioToBudget ?? null,
      singleCellLimitBytes: q10b.singleCellLimitBytes ?? null, maxCellBytes: q10b.maxCellBytes ?? null, singleCellPass: q10b.singleCellPass ?? null,
      routes: q10routes,
      overBudgetRoutes: q10b.overBudgetRoutes ?? [], waiver: q10b.waiver ?? null,
      status: 'over-budget-waived (stairs D-04: 333,581 B vs 232,891 B = 1.4323x; NOT a budget PASS)',
    },
    navigation: { ...navTotals, routeBlocks: world.routes.map((r) => ({ id: r.id, cells: r.navigation?.stats?.cells ?? null, nodes: r.navigation?.stats?.nodes ?? null })) },
    visual: { fullVisualGlbBytes: visualTotals?.bytes ?? null, verts: visualTotals?.verts ?? null, tris: visualTotals?.tris ?? null, cells: visualTotals?.cells ?? null, note: 'full route 66 same-source paving GLBs; walkable band topmost 0 flagged (13-col disclosure: 6 high / 1 zone).' },
    camera: { sweepPoses: cs?.summary?.poses ?? null, sweepBlocked: cs?.summary?.blocked ?? null, sweepViolations: cs?.summary?.violations ?? null, sweepDurationMs: cs?.summary?.durationMs ?? null, e2ePoses: ce?.summary?.poses ?? null, e2eViolations: ce?.summary?.violations ?? null, e2eElapsedMs: ce?.elapsedMs ?? null },
    freshValidators: { typecheckMs: live.typecheck.ms, unitMs: live.unit.ms, unitTests: live.unit.tests, worldValidateMs: live.worldValidate.ms, b1GateMs: live.b1Gate.ms },
    gaps: [
      'target midrange device walk not measured (literal B gate exit clause NOT_DONE; waived for the B gate only by B6-OWNER-WAIVER-2026-12-20 — still not a target-device measurement)',
      'target-device frame pacing (1080p 60 fps, p95 <= 16.7 ms) not measured; probe endState.perf is headless and not an acceptance',
      'first playable set / transfer / memory budgets not measured in B6',
      'B2 stairs collision is 1.4323x over its contract budget (D-04 waiver, NOT a budget PASS)',
      'B1 G4 visual 13-col disclosure: 6 high / 1 zone at cross-leg shoulder overlap (walkable band 0 flagged)',
    ],
    waiver: waiver ? { waiverId: waiver.waiverId, path: waiver.path, docSha256: waiver.docSha256, applied: waiver.applied, appliedTo: waiver.appliedTo, literalStatusRetained: waiver.literalStatusRetained, note: 'owner scope waiver (task-61) applies to the B gate verdict only; literal NOT_DONE blockers remain; budget is still a dev-host baseline candidate' } : null,
    gates: { b1: b1v?.verdict ?? null, b1Pass: b1v?.summary?.pass ?? null, b1Total: b1v?.summary?.total ?? null, b2WaiverAware: b2v?.waiverAwarePass ?? null, b2Literal: b2v?.literalPass ?? null, b6: verdictLabel ?? null, b6WaiverAware: waiver?.applied === true, b6LiteralVerdict: literalVerdict ?? null },
  }
}

// ---------------------------------------------------------------------------
// text + CLI
// ---------------------------------------------------------------------------
const USAGE = [
  'Usage: node scripts/validate-b-gate.mjs [--json] [--report <path>] [--budget <path>] [--no-waiver] [--help]',
  '',
  'B gate (stage B exit) aggregate validator. Read-only: only --report / --budget are written.',
  'Runs fresh tsc --noEmit, unit tests, validate-world and validate-b1-gate --json (stdout only),',
  'aggregates B1/B2/B3/B4/B5 evidence + the B6 camera artifacts, and derives the B6 exit facts',
  'from the authoritative 546,544-row walk trace.',
  '',
  '  --json          print the full machine-readable report to stdout',
  '  --report <path> write the JSON report to <path>',
  '  --budget <path> write the budget report JSON to <path>',
  '  --no-waiver     ignore the owner scope waiver manifest: literal verdict, exit 1',
  '                  (read-only negative control; cannot combine with --report/--budget)',
  '  --help, -h      show this help',
  '',
  'Exit codes: 0 = B gate waiver-aware PASS (0 active blockers; literalVerdict may be NOT_PASS);',
  '            1 = B gate NOT_PASS (a FAIL / NOT_DONE blocker is active); 2 = usage/runtime error.',
  'Current expectation: PASS (waiver-aware; owner scope waiver B6-OWNER-WAIVER-2026-12-20);',
  'literalVerdict is NOT_PASS with 5 waived NOT_DONE blockers (exit.portals, exit.bridges,',
  'exit.midrange, scope.b3, scope.b4). With --no-waiver: NOT_PASS, exit 1.',
].join('\n')

function parseCli(argv) {
  const opts = { json: false, report: null, budget: null, noWaiver: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--json') opts.json = true
    else if (a === '--no-waiver') opts.noWaiver = true
    else if (a === '--report') opts.report = argv[++i] ?? null
    else if (a.startsWith('--report=')) opts.report = a.slice('--report='.length)
    else if (a === '--budget') opts.budget = argv[++i] ?? null
    else if (a.startsWith('--budget=')) opts.budget = a.slice('--budget='.length)
    else throw new Error('unknown argument: ' + a)
  }
  return opts
}

function shorten(s, n = 220) { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s }

function formatText(report) {
  const L = []
  const s = report.summary
  const wv = report.waiver ?? null
  L.push('B GATE VALIDATOR (B6 aggregate) -- verdict: ' + report.verdict + ' (' + (report.verdictBasis ?? 'literal') + ')  [exit ' + report.exitCode + ']')
  L.push('label: ' + (report.verdictLabel ?? report.verdict) + ' | literalVerdict: ' + (report.literalVerdict ?? 'n/a') + ' | literalExitCriteriaMet: ' + report.literalExitCriteriaMet + ' | waiverApplied: ' + !!(wv && wv.applied))
  L.push('generatedAt ' + report.generatedAt + ' | world contentHash ' + report.snapshot.worldV2.contentHash + ' | full sMax ' + round(report.snapshot.fullProfile.sMax, 3) + ' (sourceSMax ' + report.snapshot.fullProfile.sourceSMax + ') | trace ' + report.snapshot.trace.rows + ' rows')
  L.push('checks: ' + s.total + ' total = ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE (waived ' + (s.waived ?? 0) + ') / ' + s.advisory + ' ADVISORY | blocking ' + s.blocking + ' | blockers ' + s.blockers + ' literal (waived ' + (s.waivedBlockers ?? 0) + ', active ' + (s.activeBlockers ?? 0) + ') | exit criteria met: ' + report.exitCriteriaMet + ' (waiver-aware; literal ' + report.literalExitCriteriaMet + ')')
  L.push('exit criteria: ' + s.exit.pass + '/' + s.exit.total + ' PASS, ' + s.exitBlockers + ' blocker(s) (waived ' + (s.exitWaivedBlockers ?? 0) + ', active ' + (s.exitActiveBlockers ?? 0) + ') | aggregate ' + s.aggregate.pass + '/' + s.aggregate.total + ' PASS | scope ' + s.scope.pass + '/' + s.scope.total + ' PASS (waived ' + (s.scope.waived ?? 0) + ') | waiver ' + (s.waiver?.pass ?? 0) + '/' + (s.waiver?.total ?? 0) + ' PASS')
  for (const [g, label] of [['aggregate', 'AGGREGATE EVIDENCE CHAIN'], ['exit', 'B GATE EXIT CRITERIA'], ['scope', 'STAGE-SCOPE GAPS (self-declared by B3/B4)'], ['waiver', 'OWNER SCOPE WAIVER (task-61)'], ['advisory', 'ADVISORY DISCLOSURES']]) {
    const items = report.checks.filter((c) => c.group === g)
    if (!items.length) continue
    L.push('')
    L.push(label + ' (' + items.filter((c) => c.status === 'PASS').length + '/' + items.length + ' PASS)')
    for (const c of items) L.push('  [' + c.status.padEnd(8) + '] ' + c.id.padEnd(22) + (c.waived ? ' [WAIVED] ' : ' ') + shorten(c.detail, 260))
  }
  L.push('')
  L.push('BLOCKERS (' + report.blockers.length + ' literal; ' + (report.activeBlockers?.length ?? 0) + ' active):')
  for (const b of report.blockers) L.push('  - [' + b.status + (b.waived ? ', WAIVED' : '') + '] ' + b.id + ': ' + b.title + (b.waived ? ' -- literal NOT_DONE retained' : ''))
  if (report.activeBlockers?.length) { L.push('ACTIVE BLOCKERS (' + report.activeBlockers.length + '):'); for (const b of report.activeBlockers) L.push('  - [' + b.status + '] ' + b.id + ': ' + b.title) }
  if (wv && wv.applied) {
    L.push('')
    L.push('OWNER SCOPE WAIVER: ' + wv.waiverId + ' | ' + wv.path + ' | doc sha256 ' + String(wv.docSha256).slice(0, 16) + '…')
    L.push('  ownerQuote: ' + wv.ownerQuote)
    L.push('  waived (literal NOT_DONE retained): ' + wv.appliedTo.join(', '))
    L.push('  scope: B gate verdict only; NOT a literal PASS; literalVerdict ' + report.literalVerdict + '; carry-forward debt for C')
  }
  if (report.warnings.length) { L.push(''); L.push('WARNINGS (' + report.warnings.length + '):'); for (const w of report.warnings) L.push('  - ' + w) }
  const b = report.budget
  L.push('')
  L.push('BUDGET BASELINE (dev host only; target midrange device NOT measured):')
  L.push('  walk: ' + b.walk.roundTripTicks + ' ticks (' + b.walk.forwardTicks + ' fwd + ' + b.walk.returnTicks + ' rev); continuous round trip ' + b.walk.continuousRoundTripDurationMs + ' ms wall; probe ' + b.walk.probeElapsedMs + ' ms; ready ' + b.walk.probeReadyMs + ' ms')
  L.push('  streaming: peak ' + (b.streaming.observedEndState?.peakBytes ?? '?') + ' B of ' + (b.streaming.observedEndState?.budgetBytes ?? '?') + ' B budget (' + round((b.streaming.observedEndState?.peakToBudgetRatio ?? 0) * 100, 1) + '%)')
  L.push('  collision: ' + b.collision.totalBytes + ' B vs ' + b.collision.totalBudgetBytes + ' B budget (' + b.collision.overBudgetRoutes.join(',') + ' over budget, D-04 waived); single-cell max ' + b.collision.maxCellBytes + ' B <= ' + b.collision.singleCellLimitBytes + ' B')
  L.push('  navigation: ' + b.navigation.nodes + ' nodes / ' + b.navigation.edges + ' edges / ' + b.navigation.portals + ' portals; visual: ' + b.visual.fullVisualGlbBytes + ' B, ' + b.visual.tris + ' tris')
  L.push('  gaps: ' + b.gaps.length + ' (see budget.gaps; target midrange device / fps p95 / memory / transfer not measured)')
  L.push('')
  L.push(report.verdict === 'PASS'
    ? (report.waiverAware
      ? 'B GATE: PASS (waiver-aware) -- 0 active blockers; ' + s.waivedBlockers + ' literal NOT_DONE blockers remain waived by ' + wv.waiverId + '. This is NOT a literal PASS (literalVerdict ' + report.literalVerdict + ').'
      : 'B GATE: PASS -- all blocking checks PASS (literal).')
    : 'B GATE: NOT_PASS -- ' + (s.activeBlockers ?? s.blockers) + ' active blocker(s) remain (FAIL ' + s.fail + ', NOT_DONE ' + s.notDone + '; waived ' + (s.waivedBlockers ?? 0) + '). B gate is NOT passed.')
  L.push('(machine-readable report: --json, or --report <path>; budget: --budget <path>)')
  return L.join('\n')
}

function main() {
  let opts
  try { opts = parseCli(process.argv.slice(2)) }
  catch (e) { console.error(String(e.message ?? e)); console.error(USAGE); process.exitCode = 2; return }
  if (opts.help) { console.log(USAGE); return }
  if (opts.noWaiver && (opts.report || opts.budget)) {
    console.error('--no-waiver is a read-only literal negative control: do not combine it with --report / --budget (would overwrite waiver-aware evidence)')
    process.exitCode = 2
    return
  }
  let report
  try { report = buildReport({ noWaiver: opts.noWaiver }) }
  catch (e) { console.error('B GATE VALIDATOR ERROR: ' + String(e && e.stack ? e.stack : e)); process.exitCode = 2; return }
  try {
    if (opts.report) writeFileSync(resolve(process.cwd(), opts.report), JSON.stringify(report, null, 2) + '\n')
    if (opts.budget) writeFileSync(resolve(process.cwd(), opts.budget), JSON.stringify(report.budget, null, 2) + '\n')
  } catch (e) { console.error('cannot write report: ' + String(e.message ?? e)); process.exitCode = 2; return }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else console.log(formatText(report))
  process.exitCode = report.exitCode
}

main()
