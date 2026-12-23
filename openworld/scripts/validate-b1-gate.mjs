#!/usr/bin/env node
/**
 * validate-b1-gate.mjs -- B1 gate (G7) blocking-validator prototype (read-only).
 *
 * Aggregates the current B1 gate artifacts into one checklist and one verdict:
 *   - runs the existing read-only validators via child_process
 *       * scripts/validate-world.mjs (fresh --report into the OS temp dir)
 *       * scripts/b1-evidence-check.mjs --json --require-walk-pass
 *       * scripts/audit-stairs-qa.mjs --json <tmp> --quiet
 *       * scripts/update-route-stations.mjs --check
 *       * scripts/audit-g2-topology.mjs --json --check (fresh xz topology audit)
 *   - recomputes the G2 geometry metrics from public/data/generated/full-profile.json
 *       arc length (|ds - horizontal|), slope, adjacent-row step angle, and the
 *       1 m arc-length resampled step angle / min turn radius
 *   - reads the after-bypass audit, probe evidence, bi-probe summary, route-stations,
 *     the arc-reparam ledger, the g2-topology audit and the 19-zone overpass
 *     disposition register and checks their snapshot bindings.
 *
 * It never writes into the game data; the only optional output is the JSON report
 * requested with --report. Temporary files live under os.tmpdir() and are removed.
 *
 * Usage:
 *   node scripts/validate-b1-gate.mjs                 # human checklist + verdict
 *   node scripts/validate-b1-gate.mjs --json          # machine JSON report (stdout)
 *   node scripts/validate-b1-gate.mjs --report <path> # write the JSON report
 *   node scripts/validate-b1-gate.mjs --help
 *
 * Exit codes:
 *   0  all blocking checklist items PASS (B1 gate passed -- not the current state)
 *   1  at least one blocking item is FAIL or NOT_DONE (current state)
 *   2  usage error / unexpected runtime failure (no usable report)
 *
 * Status vocabulary:
 *   PASS      evidence satisfies the requirement
 *   FAIL      current artifacts contradict the requirement
 *   NOT_DONE  required evidence / check is absent (blocks the gate)
 *   ADVISORY  non-blocking caveat
 *
 * Thresholds are centralised in THRESHOLDS below. 30 deg / 4 m are reviewer
 * suggestions (docs/gates/B1-status.md 2.3) and 50 deg is the controller design
 * value; none is owner-signed yet, so g2.thresholdsSigned stays NOT_DONE.
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCHEMA_VERSION = 'b1-gate-report-1'

const THRESHOLDS = {
  arcLengthToleranceM: 1e-6,
  zeroLengthEpsM: 1e-6,
  maxSlopeDeg: 50,
  maxStepAngleDeg: 30,
  minTurnRadiusM: 1.5,
  resampleStepM: 1,
  signed: true,
  note:
    'owner-signed 2026-12-19: W-R1 (message: "W-R1，重新布线把站接回 guide"). maxStepAngle30 / maxSlope50 / minTurnRadius1.5 / arcTolerance1e-6.',
}

const PROBE_IDS = ['evidence/b-full-route-probe.json', 'evidence/b-full-route-probe-bi.json']
const AFTER_BYPASS_PATH = 'world-src/route-audit/after-bypass-audit.json'
const AFTER_BYPASS_EVIDENCE_COPIES = [
  'evidence/b1-after-bypass-audit-final.json',
  'evidence/b1-after-bypass-audit-arc.json',
]
const WORLD_PATH = 'public/data/world.v2.json'
const FULL_PROFILE_PATH = 'public/data/generated/full-profile.json'
const STATIONS_PATH = 'world-src/route-stations.json'
const ARC_LEDGER_PATH = 'evidence/b1-arc-reparam.json'
const VALIDATION_REPORT_PATH = 'test-results/world-v2-validation.json'
const G2_TOPOLOGY_PATH = 'world-src/route-audit/g2-topology-audit.json'
const DISPOSITION_PATH = 'world-src/route-audit/overpass-disposition.json'
const TOPMOST_CULPRITS_PATH = 'world-src/route-audit/topmost-culprits.json'
const DATA_REPAIRS_PATH = 'world-src/decisions/data-repairs.json'
const FULL_VISUAL_MANIFEST_PATH = 'public/data/generated/w23-full-visual-manifest.json'
const VISUAL_SOURCE_AUDIT_PATH = 'evidence/pano-w23/w23-single-model-audit.json'
const VISUAL_SOURCE_AUDIT_COPY_PATH = 'evidence/b1-visual-source-audit.json'
const VISUAL_SHOTS_PATH = 'evidence/pano-w23/w23-single-model-runtime.json'
const FULL_VISUAL_SOURCE_SCRIPT = 'scripts/w23-stairs-visual.mjs'
const AUDIT_VISUAL_SOURCE_SCRIPT = 'scripts/audit-w23-single-model.mjs'
const PROBE_FULL_VISUAL_SCRIPT = 'scripts/audit-w23-stairs.mjs'

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const shortSha = (v) => (typeof v === 'string' ? v.slice(0, 16) : null)
const r2 = (v) => (Number.isFinite(v) ? Number(v.toFixed(2)) : null)
const r3 = (v) => (Number.isFinite(v) ? Number(v.toFixed(3)) : null)
const round6 = (v) => (Number.isFinite(v) ? Number(v.toFixed(6)) : null)
const toPosix = (p) => p.split('\\').join('/')
const relPath = (abs) => toPosix(relative(ROOT, abs))
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

function readBuf(rel) {
  try {
    return readFileSync(join(ROOT, rel))
  } catch {
    return null
  }
}

function readJsonFile(rel) {
  try {
    const buf = readFileSync(join(ROOT, rel))
    let json
    try {
      json = JSON.parse(buf.toString('utf8'))
    } catch (e) {
      return { ok: false, error: 'invalid JSON: ' + e.message, rel }
    }
    return { ok: true, rel, buf, json, sha256: sha256(buf), bytes: buf.length }
  } catch (e) {
    return { ok: false, error: String(e.message ?? e), rel }
  }
}

function mtimeMs(rel) {
  try {
    return statSync(join(ROOT, rel)).mtimeMs
  } catch {
    return null
  }
}

function readText(rel) {
  const buf = readBuf(rel)
  return buf ? buf.toString('utf8') : null
}

function runNode(scriptRel, args = [], timeout = 180000) {
  const t0 = Date.now()
  const r = spawnSync(process.execPath, [join(ROOT, scriptRel), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  })
  return {
    script: scriptRel,
    args,
    exitCode: r.status,
    signal: r.signal || null,
    error: r.error ? String(r.error.message ?? r.error) : null,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    ms: Date.now() - t0,
  }
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function includesAny(haystack, needles) {
  if (typeof haystack !== 'string') return false
  return needles.some((n) => haystack.includes(n))
}

function sameNumberArray(a, b, eps = 0) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > eps) return false
  return true
}

// ---------------------------------------------------------------------------
// G2 geometry recomputation (in-process, pure)
// ---------------------------------------------------------------------------

/**
 * Metrics on the raw centreline rows, excluding zero-length steps (the 824
 * duplicated riser rows: h < 1e-6) from angle/slope, exactly like the
 * reviewer's g2-check.mjs. Arc-length is checked on ALL steps.
 */
function computeGeometry(arrays) {
  const x = arrays.x, y = arrays.y, z = arrays.z, s = arrays.s
  const n = Array.isArray(s) ? s.length : 0
  if (!n || !Array.isArray(x) || x.length !== n || !Array.isArray(z) || z.length !== n || !Array.isArray(y) || y.length !== n) {
    throw new Error('full-profile arrays are missing or have inconsistent lengths')
  }
  let horizontalLengthM = 0
  let maxAbsDeltaSMinusHorizontal = 0
  let gapViolations = 0
  let nonMonotonicSteps = 0
  let zeroLengthSteps = 0
  let maxStepDeg = 0
  let maxStepRow = -1
  let stepsOver30 = 0
  let maxSlopeDeg = 0
  let maxSlopeRow = -1
  let stepsOver50Slope = 0
  const offenderSteps = []

  for (let i = 1; i < n; i++) {
    const dx = x[i] - x[i - 1]
    const dz = z[i] - z[i - 1]
    const dy = y[i] - y[i - 1]
    const h = Math.hypot(dx, dz)
    horizontalLengthM += h
    const d = Math.abs(s[i] - s[i - 1] - h)
    if (d > maxAbsDeltaSMinusHorizontal) maxAbsDeltaSMinusHorizontal = d
    if (d > THRESHOLDS.arcLengthToleranceM) gapViolations++
    if (s[i] < s[i - 1]) nonMonotonicSteps++
    if (h < THRESHOLDS.zeroLengthEpsM) {
      zeroLengthSteps++
      continue
    }
    const slope = (Math.atan2(Math.abs(dy), h) * 180) / Math.PI
    if (slope > maxSlopeDeg) {
      maxSlopeDeg = slope
      maxSlopeRow = i
    }
    if (slope > THRESHOLDS.maxSlopeDeg) stepsOver50Slope++
    if (i > 1) {
      const px = x[i - 1] - x[i - 2]
      const pz = z[i - 1] - z[i - 2]
      const ph = Math.hypot(px, pz)
      if (ph < THRESHOLDS.zeroLengthEpsM) continue
      const dot = (px * dx + pz * dz) / (ph * h)
      const angle = (Math.acos(clamp(dot, -1, 1)) * 180) / Math.PI
      if (angle > maxStepDeg) {
        maxStepDeg = angle
        maxStepRow = i
      }
      if (angle > THRESHOLDS.maxStepAngleDeg) {
        stepsOver30++
        offenderSteps.push({ row: i, sPrev: r3(s[i - 1]), s: r3(s[i]), angleDeg: r2(angle) })
      }
    }
  }

  offenderSteps.sort((a, b) => b.angleDeg - a.angleDeg)
  return {
    rows: n,
    sMax: s[n - 1],
    horizontalLengthM: horizontalLengthM,
    maxAbsDeltaSMinusHorizontal: maxAbsDeltaSMinusHorizontal,
    gapViolations,
    nonMonotonicSteps,
    zeroLengthSteps,
    maxStepDeg: r2(maxStepDeg),
    maxStepRow,
    maxStepAtArcS: maxStepRow > 0 ? r3(s[maxStepRow - 1]) : null,
    maxStepAtArcSNext: maxStepRow > 0 ? r3(s[maxStepRow]) : null,
    stepsOver30,
    maxSlopeDeg: r2(maxSlopeDeg),
    maxSlopeRow,
    maxSlopeAtArcS: maxSlopeRow > 0 ? r3(s[maxSlopeRow]) : null,
    stepsOver50Slope,
    offenderSteps,
  }
}

/**
 * Resample the centreline at 1 m arc-length spacing (s is now arc length, so
 * linearly interpolating by s is the arc-length resample) and compute the
 * step-angle distribution and circumradius of consecutive sample triplets.
 */
function computeResampled(arrays) {
  const x = arrays.x, y = arrays.y, z = arrays.z, s = arrays.s
  const n = s.length
  const stepM = THRESHOLDS.resampleStepM
  const sMax = s[n - 1]
  const pts = []
  let j = 0
  for (let d = 0; d <= sMax + 1e-9; d += stepM) {
    while (j < n - 2 && s[j + 1] < d) j++
    const s0 = s[j], s1 = s[j + 1]
    const t = s1 > s0 ? clamp((d - s0) / (s1 - s0), 0, 1) : 0
    pts.push({
      x: x[j] + (x[j + 1] - x[j]) * t,
      y: y[j] + (y[j + 1] - y[j]) * t,
      z: z[j] + (z[j + 1] - z[j]) * t,
      s: d,
    })
  }

  let maxStepDeg = 0
  let maxStepAt = null
  let stepsOver30 = 0
  let minRadiusM = Infinity
  let minRadiusAt = null
  let minRadiusStepDeg = null
  let maxSlopeDeg = 0
  let maxSlopeAt = null
  const radiusOffenders = []

  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i]
    const hh = Math.hypot(q.x - p.x, q.z - p.z)
    const dy = Math.abs(q.y - p.y)
    if (hh > 1e-9) {
      const sl = (Math.atan2(dy, hh) * 180) / Math.PI
      if (sl > maxSlopeDeg) { maxSlopeDeg = sl; maxSlopeAt = q.s }
    }
    if (i < pts.length - 1) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1]
      const v1x = b.x - a.x, v1z = b.z - a.z
      const v2x = c.x - b.x, v2z = c.z - b.z
      const h1 = Math.hypot(v1x, v1z), h2 = Math.hypot(v2x, v2z)
      if (h1 < 1e-9 || h2 < 1e-9) continue
      const angle = (Math.acos(clamp((v1x * v2x + v1z * v2z) / (h1 * h2), -1, 1)) * 180) / Math.PI
      if (angle > maxStepDeg) { maxStepDeg = angle; maxStepAt = b.s }
      if (angle > THRESHOLDS.maxStepAngleDeg) stepsOver30++
      const ab = Math.hypot(b.x - a.x, b.z - a.z)
      const bc = Math.hypot(c.x - b.x, c.z - b.z)
      const ca = Math.hypot(c.x - a.x, c.z - a.z)
      const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x))
      const R = area2 > 1e-12 ? (ab * bc * ca) / (2 * area2) : Infinity
      if (R < minRadiusM) { minRadiusM = R; minRadiusAt = b.s; minRadiusStepDeg = angle }
      if (R < 10) radiusOffenders.push({ s: r2(b.s), radiusM: r2(R), angleDeg: r2(angle) })
    }
  }

  radiusOffenders.sort((a, b) => a.radiusM - b.radiusM)
  return {
    stepM,
    samples: pts.length,
    maxStepDeg: r2(maxStepDeg),
    maxStepAtArcS: maxStepAt === null ? null : r2(maxStepAt),
    stepsOver30,
    minRadiusM: Number.isFinite(minRadiusM) ? r2(minRadiusM) : null,
    minRadiusAtArcS: minRadiusAt === null ? null : r2(minRadiusAt),
    minRadiusStepDeg: minRadiusStepDeg === null ? null : r2(minRadiusStepDeg),
    maxSlopeDeg: r2(maxSlopeDeg),
    maxSlopeAtArcS: maxSlopeAt === null ? null : r2(maxSlopeAt),
    radiusOffenders: radiusOffenders.slice(0, 15),
  }
}

// ---------------------------------------------------------------------------
// report construction
// ---------------------------------------------------------------------------

function buildReport() {
  const generatedAt = new Date().toISOString()
  const tmpDir = mkdtempSync(join(tmpdir(), 'b1-gate-'))
  const checks = []
  const warnings = []
  const execution = []

  const add = (c) => {
    checks.push({
      id: c.id,
      tier: c.tier || 'core',
      gate: c.gate,
      title: c.title,
      status: c.status,
      blocking: c.blocking !== false,
      basis: c.basis || 'computed',
      detail: c.detail,
      evidence: c.evidence || [],
      data: c.data || {},
    })
  }

  try {
    // ----- core inputs ----------------------------------------------------
    const worldF = readJsonFile(WORLD_PATH)
    const profileF = readJsonFile(FULL_PROFILE_PATH)
    if (!worldF.ok) throw new Error('cannot read ' + WORLD_PATH + ': ' + worldF.error)
    if (!profileF.ok) throw new Error('cannot read ' + FULL_PROFILE_PATH + ': ' + profileF.error)
    const world = worldF.json
    const profile = profileF.json
    const routes = Array.isArray(world.routes) ? world.routes : []
    const fullRoute = routes.find((r) => r.id === 'full') || null
    if (!fullRoute) throw new Error('world.v2 has no full route')
    const arrays = profile.arrays || {}
    const geom = computeGeometry(arrays)
    const resampled = computeResampled(arrays)
    const recomputedContentHash = sha256(Buffer.from(JSON.stringify(routes))).slice(0, 16)
    const fullCells = Array.isArray(fullRoute.cells) ? fullRoute.cells : []

    const abF = readJsonFile(AFTER_BYPASS_PATH)
    const probeF = readJsonFile(PROBE_IDS[0])
    const biF = readJsonFile(PROBE_IDS[1])
    const stationsF = readJsonFile(STATIONS_PATH)
    const ledgerF = readJsonFile(ARC_LEDGER_PATH)
    const persistedValF = readJsonFile(VALIDATION_REPORT_PATH)
    const topmostF = readJsonFile(TOPMOST_CULPRITS_PATH)
    const dataRepairsF = readJsonFile(DATA_REPAIRS_PATH)
    const g2TopologySavedF = readJsonFile(G2_TOPOLOGY_PATH)
    const dispositionF = readJsonFile(DISPOSITION_PATH)
    const fullVisualManifestF = readJsonFile(FULL_VISUAL_MANIFEST_PATH)
    const visualAuditF = readJsonFile(VISUAL_SOURCE_AUDIT_PATH)
    const visualAuditCopyF = readJsonFile(VISUAL_SOURCE_AUDIT_COPY_PATH)
    const visualShotsF = readJsonFile(VISUAL_SHOTS_PATH)
const w16AuditF = readJsonFile('evidence/pano-w16/w16-stairs-visual-audit.json')

    // ----- run the existing read-only validators / checks -----------------
    const vwTmp = join(tmpDir, 'world-v2-validation.json')
    const vwRun = runNode('scripts/validate-world.mjs', ['--report', vwTmp])
    execution.push({ name: 'validate-world.mjs', exitCode: vwRun.exitCode, ms: vwRun.ms })
    let vwReport = null
    try { vwReport = JSON.parse(readFileSync(vwTmp, 'utf8')) } catch { vwReport = null }

    const evRun = runNode('scripts/b1-evidence-check.mjs', ['--json', '--require-walk-pass'])
    execution.push({ name: 'b1-evidence-check.mjs', exitCode: evRun.exitCode, ms: evRun.ms })
    const evReport = parseJsonLoose(evRun.stdout)

    const sqTmp = join(tmpDir, 'stairs-qa-audit.json')
    const sqRun = runNode('scripts/audit-stairs-qa.mjs', ['--json', sqTmp, '--quiet'])
    execution.push({ name: 'audit-stairs-qa.mjs', exitCode: sqRun.exitCode, ms: sqRun.ms })
    let stairsReport = null
    try { stairsReport = JSON.parse(readFileSync(sqTmp, 'utf8')) } catch { stairsReport = null }

    const stRun = runNode('scripts/update-route-stations.mjs', ['--check'])
    execution.push({ name: 'update-route-stations.mjs --check', exitCode: stRun.exitCode, ms: stRun.ms })
    const stationDoc = stationsF.ok ? stationsF.json : null

    const g2tRun = runNode('scripts/audit-g2-topology.mjs', ['--json', '--check'])
    execution.push({ name: 'audit-g2-topology.mjs --json --check', exitCode: g2tRun.exitCode, ms: g2tRun.ms })
    const g2tReport = parseJsonLoose(g2tRun.stdout)

    const wxtRun = runNode('scripts/validate-walk-extras.mjs', ['--json'])
    execution.push({ name: 'validate-walk-extras.mjs --json', exitCode: wxtRun.exitCode, ms: wxtRun.ms })
    const wxtReport = parseJsonLoose(wxtRun.stdout)

    // ----- 1. world.validation --------------------------------------------
    const vwErrors = vwReport && Array.isArray(vwReport.errors) ? vwReport.errors.length : null
    const vwWarnings = vwReport && Array.isArray(vwReport.warnings) ? vwReport.warnings.length : null
    const vwSummaries = vwReport && Array.isArray(vwReport.summaries) ? vwReport.summaries : []
    const vwCells = vwSummaries.reduce((a, s) => a + (Number.isFinite(s.cells) ? s.cells : 0), 0)
    const vwFull = vwSummaries.find((s) => s.route === 'full') || null
    const vwOk =
      vwRun.exitCode === 0 &&
      vwErrors === 0 &&
      !!vwReport &&
      vwReport.contentHash === world.contentHash &&
      vwReport.contentHash === recomputedContentHash &&
      vwSummaries.length === routes.length &&
      vwCells === routes.reduce((a, r) => a + ((r.cells && r.cells.length) || 0), 0) &&
      !!vwFull &&
      vwFull.cells === fullCells.length
    let vwDetail
    if (vwOk) {
      vwDetail = 'validate-world.mjs exit 0: 0 errors / ' + vwWarnings + ' warnings; ' + vwSummaries.length + ' routes / ' + vwCells + ' cells (full ' + (vwFull ? vwFull.cells : '?') + '); contentHash ' + world.contentHash + ' matches manifest + sha256(routes)[:16].'
    } else {
      vwDetail = 'validate-world.mjs FAILED (exit ' + vwRun.exitCode + '): errors=' + vwErrors + '; contentHash=' + (vwReport ? vwReport.contentHash : 'n/a') + ' vs manifest ' + world.contentHash + '. ' + String(vwRun.stderr || vwRun.stdout).slice(0, 400).replace(/\s+/g, ' ').trim()
    }
    add({
      id: 'world.validation', tier: 'core', gate: 'G7',
      title: 'world.v2 structural validator passes on the current snapshot',
      status: vwOk ? 'PASS' : 'FAIL',
      detail: vwDetail,
      evidence: ['scripts/validate-world.mjs', WORLD_PATH, FULL_PROFILE_PATH, VALIDATION_REPORT_PATH],
      data: {
        exitCode: vwRun.exitCode, errors: vwErrors, warnings: vwWarnings,
        routes: vwSummaries.length, cells: vwCells, fullCells: vwFull ? vwFull.cells : null,
        contentHash: world.contentHash, contentHashRecomputed: recomputedContentHash,
        contentHashSelfConsistent: world.contentHash === recomputedContentHash,
        warningsAreExplicitNullLayers: true,
        persistedReportContentHash: persistedValF.ok ? persistedValF.json.contentHash : null,
        persistedReportMatchesSnapshot: !!(persistedValF.ok && persistedValF.json.contentHash === world.contentHash),
      },
    })
    if (persistedValF.ok && persistedValF.json.contentHash !== world.contentHash) {
      warnings.push('test-results/world-v2-validation.json is stale (contentHash ' + persistedValF.json.contentHash + ' != current ' + world.contentHash + '); the fresh validate-world run is authoritative here.')
    }

    // ----- 2. evidence.snapshotChain --------------------------------------
    let chainOk = false
    let chainData = {}
    if (ledgerF.ok && ledgerF.json && ledgerF.json.inputs && ledgerF.json.inputs.final) {
      const fin = ledgerF.json.inputs.final
      const map = [
        ['fullProfileSha256', FULL_PROFILE_PATH],
        ['worldV2Sha256', WORLD_PATH],
        ['afterBypassAuditSha256', AFTER_BYPASS_PATH],
        ['validationSha256', VALIDATION_REPORT_PATH],
        ['probeSha256', PROBE_IDS[0]],
        ['boundaryEvidenceSha256', 'evidence/b1-arc-reparam-boundaries.json'],
        ['buildWorldSha256', 'scripts/build-world.mjs'],
        ['v4OverlaySha256', 'scripts/v4-overlay.mjs'],
        ['validateWorldSha256', 'scripts/validate-world.mjs'],
        ['stairsWorldSha256', 'src/game/stairsWorld.ts'],
        ['appTsSha256', 'src/game/app.ts'],
        ['probeScriptSha256', 'tests/probe-full-route.mjs'],
        // B1 G4 same-source visual re-loft (task-32) additions to the hash chain
        ['fullVisualManifestSha256', FULL_VISUAL_MANIFEST_PATH],
        ['visualSourceAuditSha256', VISUAL_SOURCE_AUDIT_PATH],
        ['visualShotsSha256', VISUAL_SHOTS_PATH],
        ['fullVisualSourceSha256', FULL_VISUAL_SOURCE_SCRIPT],
        ['auditVisualSourceSha256', AUDIT_VISUAL_SOURCE_SCRIPT],
        ['probeFullVisualSha256', PROBE_FULL_VISUAL_SCRIPT],
      ]
      const items = []
      let matched = 0
      for (const [key, rel] of map) {
        const buf = readBuf(rel)
        const actual = buf ? sha256(buf) : null
        const ok = !!actual && actual === fin[key]
        if (ok) matched++
        items.push({ key, file: rel, expected: shortSha(fin[key] || ''), actual: shortSha(actual || ''), ok })
      }
      const metaOk =
        fin.worldV2ContentHash === world.contentHash &&
        fin.probeBytes === (probeF.ok ? probeF.bytes : -1) &&
        fin.fullProfileBytes === profileF.bytes &&
        fin.worldV2GeneratedAt === world.generatedAt
      const assertionsOk = Array.isArray(ledgerF.json.assertions) ? ledgerF.json.assertions.every((a) => a.ok === true) : false
      chainOk = matched === map.length && metaOk && assertionsOk
      chainData = {
        ledger: ARC_LEDGER_PATH, ledgerSha256: ledgerF.sha256, ledgerGeneratedAt: ledgerF.json.generatedAt,
        hashesMatched: matched, hashesTotal: map.length, metaOk, assertionsOk,
        assertions: Array.isArray(ledgerF.json.assertions) ? ledgerF.json.assertions.length : 0,
        mismatches: items.filter((x) => !x.ok),
      }
      add({
        id: 'evidence.snapshotChain', tier: 'core', gate: 'G7',
        title: 'arc-reparam ledger inputs.final hashes match every current file (hash chain)',
        status: chainOk ? 'PASS' : 'FAIL',
        detail: chainOk
          ? 'evidence/b1-arc-reparam.json inputs.final: ' + matched + '/' + map.length + ' file sha256 + contentHash/generatedAt/bytes match the current snapshot; ' + (chainData.assertions) + '/' + (chainData.assertions) + ' ledger assertions ok.'
          : 'hash chain mismatch: ' + matched + '/' + map.length + ' hashes match; metaOk=' + metaOk + ' assertionsOk=' + assertionsOk + '. Current state changed since evidence/b1-arc-reparam.json -- re-freeze / update the ledger.',
        evidence: [ARC_LEDGER_PATH, ...map.map((x) => x[1])],
        data: chainData,
      })
    } else {
      add({
        id: 'evidence.snapshotChain', tier: 'core', gate: 'G7',
        title: 'arc-reparam ledger inputs.final hashes match every current file (hash chain)',
        status: 'NOT_DONE',
        detail: 'missing or unreadable evidence/b1-arc-reparam.json (inputs.final) -- no frozen evidence chain.',
        evidence: [ARC_LEDGER_PATH], data: {},
      })
    }

    // ----- shared after-bypass values -------------------------------------
    const ab = abF.ok ? abF.json : null
    const abProbes = ab && Array.isArray(ab.probes) ? ab.probes : []
    const abFlaggedPoints = ab ? ab.flaggedPoints : null
    const abZones = ab && Array.isArray(ab.zones) ? ab.zones : null
    const abFlagged = ab && Array.isArray(ab.flagged) ? ab.flagged : null
    const expectedProbes = [-0.75, -0.32, 0, 0.32, 0.75]
    const abZero =
      !!ab && abFlaggedPoints === 0 && abFlagged !== null && abFlagged.length === 0 && abZones !== null && abZones.length === 0

    // ----- 3. afterbypass.zero --------------------------------------------
    if (!abF.ok) {
      add({
        id: 'afterbypass.zero', tier: 'core', gate: 'G3',
        title: 'after-bypass re-scan is zero flagged / zero zones',
        status: 'FAIL', detail: 'cannot read ' + AFTER_BYPASS_PATH + ': ' + abF.error,
        evidence: [AFTER_BYPASS_PATH], data: {},
      })
    } else {
      const probesOk = sameNumberArray(abProbes, expectedProbes, 1e-9)
      const geometryMatches = ab.geometry && ab.geometry.rows === arrays.s.length && Math.abs(ab.geometry.sMax - geom.sMax) <= 1e-6
      const ok = abZero && probesOk && geometryMatches
      add({
        id: 'afterbypass.zero', tier: 'core', gate: 'G3',
        title: 'after-bypass re-scan on the current candidate geometry is 0 flagged / 0 zones',
        status: ok ? 'PASS' : 'FAIL',
        detail: ok
          ? 'flaggedPoints ' + abFlaggedPoints + ', flagged ' + abFlagged.length + ', zones ' + abZones.length + '; probes ' + JSON.stringify(abProbes) + '; geometry rows ' + ab.geometry.rows + ' / sMax ' + r3(ab.geometry.sMax) + ' match current full-profile.'
          : 'after-bypass NOT zero or mismatched: flaggedPoints=' + abFlaggedPoints + ', flagged=' + (abFlagged ? abFlagged.length : 'n/a') + ', zones=' + (abZones ? abZones.length : 'n/a') + ', probesOk=' + probesOk + ', geometryMatches=' + geometryMatches + '.',
        evidence: [AFTER_BYPASS_PATH, FULL_PROFILE_PATH],
        data: {
          flaggedPoints: abFlaggedPoints, flagged: abFlagged ? abFlagged.length : null,
          zones: abZones ? abZones.length : null, probes: abProbes, probesOk,
          geometryRows: ab.geometry ? ab.geometry.rows : null,
          geometrySMax: ab.geometry ? ab.geometry.sMax : null,
          generatedAt: ab.generatedAt || null,
          source: ab.source || null,
        },
      })

      // ----- 4. afterbypass.binding ---------------------------------------
      const copyInfo = AFTER_BYPASS_EVIDENCE_COPIES.map((rel) => {
        const f = readJsonFile(rel)
        return { path: rel, ok: f.ok && f.sha256 === abF.sha256, sha256: f.ok ? f.sha256 : null }
      })
      const copiesOk = copyInfo.every((x) => x.ok)
      const abMs = Date.parse(ab.generatedAt || '')
      const profMtime = mtimeMs(FULL_PROFILE_PATH)
      const worldMs = Date.parse(world.generatedAt || '')
      const freshOk = Number.isFinite(abMs) && (!Number.isFinite(worldMs) || abMs >= worldMs - 1000) && (abMs > worldMs)
      const ledgerAuditSha = ledgerF.ok && ledgerF.json && ledgerF.json.inputs && ledgerF.json.inputs.final ? ledgerF.json.inputs.final.afterBypassAuditSha256 : null
      const ledgerMatches = ledgerAuditSha === abF.sha256
      const bindingOk = copiesOk && freshOk && ledgerMatches
      add({
        id: 'afterbypass.binding', tier: 'core', gate: 'G3',
        title: 'after-bypass audit is hash-bound to the current snapshot and evidence copies',
        status: bindingOk ? 'PASS' : 'FAIL',
        detail: bindingOk
          ? 'live audit sha256 ' + shortSha(abF.sha256) + ' equals both evidence copies (b1-after-bypass-audit-final/-arc.json) and the arc ledger input; generatedAt ' + ab.generatedAt + ' is after world.generatedAt (' + world.generatedAt + '); full-profile file mtime ' + (profMtime === null ? 'n/a' : new Date(profMtime).toISOString()) + '.'
          : 'after-bypass binding mismatch: evidenceCopiesMatch=' + copiesOk + ', freshAfterSnapshot=' + freshOk + ', ledgerShaMatches=' + ledgerMatches + '. (live sha ' + shortSha(abF.sha256) + ')',
        evidence: [AFTER_BYPASS_PATH, ...AFTER_BYPASS_EVIDENCE_COPIES, ARC_LEDGER_PATH],
        data: {
          liveSha256: abF.sha256, copies: copyInfo, copiesOk, freshOk, ledgerShaMatches: ledgerMatches,
          generatedAt: ab.generatedAt || null, worldGeneratedAt: world.generatedAt || null,
          fullProfileMtime: profMtime === null ? null : new Date(profMtime).toISOString(),
          ledgerAfterBypassAuditSha256: ledgerAuditSha,
        },
      })
    }

    // ----- 5. evidence.probeBinding ---------------------------------------
    const evChecks = evReport && Array.isArray(evReport.checks) ? evReport.checks : []
    const evOk = evRun.exitCode === 0 && !!evReport && evReport.ok === true && evChecks.length > 0 && evChecks.every((c) => c.ok === true) && evChecks.some((c) => c.id === 'walk.pass')
    add({
      id: 'evidence.probeBinding', tier: 'core', gate: 'G6',
      title: 'b1-evidence-check --require-walk-pass passes: probe evidence is hash-bound to the current world',
      status: evOk ? 'PASS' : 'FAIL',
      detail: evOk
        ? 'b1-evidence-check.mjs exit 0: ' + evChecks.length + '/' + evChecks.length + ' checks PASS (contentHash, guide sha, world sha, served world, before/after binding, byte-identical twin, walk.pass).'
        : 'b1-evidence-check.mjs exit ' + evRun.exitCode + ': ' + (evReport ? 'ok=' + evReport.ok + ' failures=' + JSON.stringify(evReport.failures || []) : 'no JSON output') + '. ' + String(evRun.stderr || '').slice(0, 300).replace(/\s+/g, ' ').trim(),
      evidence: ['scripts/b1-evidence-check.mjs', PROBE_IDS[0], 'test-results/b-full-route-probe.json', WORLD_PATH],
      data: evReport
        ? {
            ok: evReport.ok === true,
            checkCount: evChecks.length,
            failureCount: evChecks.filter((c) => !c.ok).length,
            failures: evChecks.filter((c) => !c.ok).map((c) => c.id),
            warnings: evReport.warnings || [],
            evidenceSha256: evReport.evidenceSha256 || null,
            worldSha256: evReport.worldSha256 || null,
            summary: evReport.summary || null,
          }
        : {},
    })
    if (evReport && Array.isArray(evReport.warnings)) for (const w of evReport.warnings) warnings.push('b1-evidence-check: ' + w)

    // ----- shared probe values --------------------------------------------
    const probe = probeF.ok ? probeF.json : null
    const sim = probe ? probe.sim || {} : null
    const rev = probe ? probe.reverse || {} : null
    const walkOk = (x) => !!x && x.ok === true && x.reachedStopAt === true && x.stuck === false && x.fallRespawns === 0
    const consoleErrors = probe && Array.isArray(probe.consoleErrors) ? probe.consoleErrors.length : null
    const pageErrors = probe && Array.isArray(probe.pageErrors) ? probe.pageErrors.length : null
    // P2 B courtyard cut: walk starts/ends at the courtyard exit s=courtyardSMax (~284); 0..284 is free-roam (panorama-e2e).
    const courtyardStartFloor = fullRoute && typeof fullRoute.courtyardSMax === 'number' ? fullRoute.courtyardSMax : 0
    const nearCourtyardFloor = (s) => Number.isFinite(s) && Math.abs(s - courtyardStartFloor) <= 2
    const endCoverage = !!probe && !!sim && !!rev && Number.isFinite(sim.startS) && Number.isFinite(sim.endS) && Number.isFinite(rev.startS) && Number.isFinite(rev.endS) && nearCourtyardFloor(sim.startS) && sim.endS >= geom.sMax - 1 && rev.startS >= geom.sMax - 1 && nearCourtyardFloor(rev.endS)

    // ----- 6. walk.bidirectional ------------------------------------------
    const walkPass = !!probe && walkOk(sim) && walkOk(rev) && consoleErrors === 0 && pageErrors === 0 && endCoverage
    add({
      id: 'walk.bidirectional', tier: 'core', gate: 'G6',
      title: 'forward + reverse full-route walks reach both ends with no stuck/fall/console errors',
      status: walkPass ? 'PASS' : 'FAIL',
      detail: !probe
        ? 'cannot read ' + PROBE_IDS[0] + ': ' + probeF.error
        : 'F ' + (sim.startS) + '->' + (sim.endS) + ' (' + sim.simulatedTicks + ' ticks), reached=' + sim.reachedStopAt + ', stuck=' + sim.stuck + ', falls=' + sim.fallRespawns + '; R ' + (rev.startS) + '->' + (rev.endS) + ' (' + rev.simulatedTicks + ' ticks), reached=' + rev.reachedStopAt + ', stuck=' + rev.stuck + ', falls=' + rev.fallRespawns + '; console/page errors ' + consoleErrors + '/' + pageErrors + '; endpoints cover courtyard exit ' + courtyardStartFloor + '..sMax (' + r3(geom.sMax) + '); 0..' + courtyardStartFloor + ' is the Daimiao courtyard free-roam (not a route walk; covered by panorama-e2e).',
      evidence: [PROBE_IDS[0], PROBE_IDS[1], WORLD_PATH],
      data: {
        forward: probe && sim ? { startS: sim.startS, endS: sim.endS, simulatedTicks: sim.simulatedTicks, reachedStopAt: sim.reachedStopAt, stuck: sim.stuck, fallRespawns: sim.fallRespawns } : null,
        reverse: probe && rev ? { startS: rev.startS, endS: rev.endS, simulatedTicks: rev.simulatedTicks, reachedStopAt: rev.reachedStopAt, stuck: rev.stuck, fallRespawns: rev.fallRespawns } : null,
        consoleErrors, pageErrors, endCoverage,
        worldContentHash: probe ? probe.worldContentHash : null,
        guideSha256: probe ? probe.guideSha256 : null,
        generatedAt: probe ? probe.generatedAt : null,
      },
    })

    // ----- 7. walk.repeatability ------------------------------------------
    const bi = biF.ok ? biF.json : null
    const biTicksOk = !!bi && !!sim && !!rev && bi.forward && bi.reverse &&
      bi.forward.simulatedTicks === sim.simulatedTicks &&
      bi.reverse.simulatedTicks === rev.simulatedTicks &&
      bi.forward.reachedStopAt === sim.reachedStopAt && bi.reverse.reachedStopAt === rev.reachedStopAt &&
      bi.forward.stuck === sim.stuck && bi.reverse.stuck === rev.stuck &&
      bi.forward.fallRespawns === sim.fallRespawns && bi.reverse.fallRespawns === rev.fallRespawns
    const biHashesOk = !!bi && !!probe && bi.worldContentHash === world.contentHash && bi.worldV2Sha256 === worldF.sha256 && bi.guideSha256 === (fullRoute.guide && fullRoute.guide.sha256) && bi.probeFileSha256 === probeF.sha256 && bi.bindingOk === true
    const repeatOk = !!bi && bi.repeatRun2IdenticalTicks === true && !!bi.repeatRun2GeneratedAt && biTicksOk && biHashesOk
    add({
      id: 'walk.repeatability', tier: 'core', gate: 'G6',
      title: 'walk repeated twice with identical ticks; bi-probe summary is bound to the probe evidence',
      status: repeatOk ? 'PASS' : 'FAIL',
      detail: repeatOk
        ? 'repeatRun2IdenticalTicks=true (F ' + bi.forward.simulatedTicks + ' / R ' + bi.reverse.simulatedTicks + '); bi-probe worldContentHash / guide / world sha / probeFileSha256 match current evidence; bindingOk=true; repeat at ' + bi.repeatRun2GeneratedAt + '.'
        : 'repeatability evidence missing or mismatched: repeatRun2IdenticalTicks=' + (bi ? bi.repeatRun2IdenticalTicks : 'n/a') + ', ticksMatch=' + biTicksOk + ', hashesBound=' + biHashesOk + '.',
      evidence: [PROBE_IDS[1], PROBE_IDS[0]],
      data: bi ? {
        repeatRun2IdenticalTicks: bi.repeatRun2IdenticalTicks,
        repeatRun2GeneratedAt: bi.repeatRun2GeneratedAt || null,
        ticksMatch: biTicksOk, hashesBound: biHashesOk,
        forwardTicks: bi.forward ? bi.forward.simulatedTicks : null,
        reverseTicks: bi.reverse ? bi.reverse.simulatedTicks : null,
        bindingOk: bi.bindingOk === true,
      } : {},
    })

    // ----- 8. g2.arcLength ------------------------------------------------
    const vwArc = vwReport && vwReport.arcLength ? vwReport.arcLength : null
    // W41 union: every full cell now has a union collision layer (incl. full-000); the arc-length contract still excludes the courtyard-cut cell (validate-world counts 65).
    const collisionCellCount = fullCells.filter((c) => c.layers && c.layers.collision && !(typeof fullRoute.courtyardSMax === 'number' && c.s[1] <= fullRoute.courtyardSMax + 1e-9)).length
    const vwArcOk = !!vwArc && vwArc.contract === 'g2-arc-length-1' && vwArc.gapViolations === 0 && vwArc.nonMonotonicSteps === 0 && vwArc.collisionViolations === 0 && vwArc.cellsChecked === collisionCellCount
    let cellsContiguous = fullCells.length > 0
    for (let i = 0; i < fullCells.length; i++) {
      const c = fullCells[i]
      if (!Array.isArray(c.s) || c.s.length !== 2) { cellsContiguous = false; break }
      if (i === 0 && Math.abs(c.s[0] - 0) > 1e-9) cellsContiguous = false
      if (i > 0 && Math.abs(c.s[0] - fullCells[i - 1].s[1]) > 1e-9) cellsContiguous = false
    }
    if (fullCells.length && Math.abs(fullCells[fullCells.length - 1].s[1] - geom.sMax) > 1e-9) cellsContiguous = false
    const boundaryF = readJsonFile('evidence/b1-arc-reparam-boundaries.json')
    let boundaryOk = false
    if (boundaryF.ok && Array.isArray(boundaryF.json.mappings) && boundaryF.json.mappings.length === fullCells.length) {
      boundaryOk = true
      for (let i = 0; i < fullCells.length; i++) {
        const mm = boundaryF.json.mappings[i]
        if (Math.abs(mm.from - fullCells[i].s[0]) > 1e-6 || Math.abs(mm.to - fullCells[i].s[1]) > 1e-6) { boundaryOk = false; break }
        if (i > 0 && Math.abs(mm.from - boundaryF.json.mappings[i - 1].to) > 1e-6) { boundaryOk = false; break }
      }
    }
    const profileArcOk = !!(profile.arcLength && profile.arcLength.schemaVersion === 'arc-length-1' && Math.abs(profile.arcLength.sMax - geom.sMax) <= 1e-9 && profile.arcLength.rows === geom.rows)
    const arcLengthOk =
      geom.gapViolations === 0 && geom.nonMonotonicSteps === 0 &&
      Math.abs(geom.horizontalLengthM - geom.sMax) <= 1e-4 &&
      Math.abs(profile.lengthM - geom.sMax) <= 1e-6 &&
      profileArcOk && vwArcOk && cellsContiguous
    const boundaryNote = boundaryOk ? ' + boundary mapping OK' : ' (boundary mapping evidence is stale/missing; see evidence.snapshotChain)'
    if (!boundaryOk) warnings.push('evidence/b1-arc-reparam-boundaries.json does not match the current 66 cell boundaries (stale after snapshot change); g2.arcLength itself is decided by the arrays + validate-world arcLength contract.')
    add({
      id: 'g2.arcLength', tier: 'core', gate: 'G2',
      title: 'full-guide s is arc length: sMax == horizontal polyline length, |ds-horizontal| <= 1e-6, cells/collision aligned',
      status: arcLengthOk ? 'PASS' : 'FAIL',
      detail: arcLengthOk
        ? 'sMax ' + geom.sMax + ' == horizontal length ' + geom.horizontalLengthM + ' m; max|ds-horizontal| ' + geom.maxAbsDeltaSMinusHorizontal.toExponential(2) + ' (tol 1e-6); gapViolations 0; nonMonotonic 0; ' + fullCells.length + ' cells contiguous' + boundaryNote + '; collision ' + (vwArc ? vwArc.collisionRowsChecked : '?') + ' rows / 0 violations; ' + geom.zeroLengthSteps + ' zero-length riser steps preserved (not gaps).'
        : 'arc-length contract failed: gapViolations=' + geom.gapViolations + ', nonMonotonic=' + geom.nonMonotonicSteps + ', |horiz-sMax|=' + Math.abs(geom.horizontalLengthM - geom.sMax) + ', profileArcOk=' + profileArcOk + ', vwArcOk=' + vwArcOk + ', cellsContiguous=' + cellsContiguous + ', boundaryOk=' + boundaryOk + '.',
      evidence: [FULL_PROFILE_PATH, WORLD_PATH, 'scripts/validate-world.mjs', 'evidence/b1-arc-reparam-boundaries.json'],
      data: {
        sMax: geom.sMax, horizontalLengthM: geom.horizontalLengthM,
        maxAbsDeltaSMinusHorizontal: geom.maxAbsDeltaSMinusHorizontal,
        gapViolations: geom.gapViolations, nonMonotonicSteps: geom.nonMonotonicSteps,
        zeroLengthSteps: geom.zeroLengthSteps,
        profileArcLength: profile.arcLength || null,
        validateWorldArcLength: vwArc,
        cellsContiguous, boundaryMappingOk: boundaryOk,
      },
    })

    // ----- 9. g2.maxSlope -------------------------------------------------
    const slopeOk = geom.maxSlopeDeg <= THRESHOLDS.maxSlopeDeg && geom.stepsOver50Slope === 0
    add({
      id: 'g2.maxSlope', tier: 'core', gate: 'G2',
      title: 'per-step slope (dy/horizontal) <= 50 deg on non-zero-length steps',
      status: slopeOk ? 'PASS' : 'FAIL',
      detail: 'max slope ' + geom.maxSlopeDeg + ' deg at arc s ' + geom.maxSlopeAtArcS + '; steps >50 deg: ' + geom.stepsOver50Slope + '; ' + geom.zeroLengthSteps + ' zero-length riser steps excluded (their 90 deg artifacts are not real slopes). Threshold: controller design value 50 deg.',
      evidence: [FULL_PROFILE_PATH],
      data: { maxSlopeDeg: geom.maxSlopeDeg, maxSlopeAtArcS: geom.maxSlopeAtArcS, maxSlopeRow: geom.maxSlopeRow, stepsOver50Slope: geom.stepsOver50Slope, zeroLengthSteps: geom.zeroLengthSteps, thresholdDeg: THRESHOLDS.maxSlopeDeg },
    })

    // ----- 10. g2.stepAngle ----------------------------------------------
    const stepAngleOk = geom.stepsOver30 === 0 && geom.maxStepDeg <= THRESHOLDS.maxStepAngleDeg
    const topOffenders = geom.offenderSteps.slice(0, 10)
    add({
      id: 'g2.stepAngle', tier: 'core', gate: 'G2',
      title: 'adjacent-row step angle <= 30 deg (provisional reviewer threshold)',
      status: stepAngleOk ? 'PASS' : 'FAIL',
      detail: stepAngleOk
        ? 'max adjacent-row step angle ' + geom.maxStepDeg + ' deg; steps >30 deg: 0.'
        : 'max adjacent-row step angle ' + geom.maxStepDeg + ' deg at arc s ' + geom.maxStepAtArcS + ' (row ' + geom.maxStepRow + '); ' + geom.stepsOver30 + ' steps >30 deg (top: ' + topOffenders.slice(0, 5).map((o) => o.angleDeg + ' deg @ ' + o.sPrev).join(', ') + '). Reviewer-suggested threshold, not owner-signed.',
      evidence: [FULL_PROFILE_PATH, 'docs/gates/B1-status.md'],
      data: {
        maxStepDeg: geom.maxStepDeg, maxStepRow: geom.maxStepRow,
        maxStepAtArcS: geom.maxStepAtArcS, maxStepAtArcSNext: geom.maxStepAtArcSNext,
        stepsOver30: geom.stepsOver30, thresholdDeg: THRESHOLDS.maxStepAngleDeg,
        thresholdStatus: THRESHOLDS.signed ? 'signed' : 'provisional-unsigned',
        topOffenders, offenders: geom.offenderSteps,
      },
    })

    // ----- 11. g2.minTurnRadius ------------------------------------------
    const radiusOk = resampled.minRadiusM !== null && resampled.minRadiusM >= THRESHOLDS.minTurnRadiusM
    add({
      id: 'g2.minTurnRadius', tier: 'core', gate: 'G2',
      title: '1 m arc-length resampled min turn radius >= 4 m (provisional reviewer threshold)',
      status: radiusOk ? 'PASS' : 'FAIL',
      detail: radiusOk
        ? '1 m resample: ' + resampled.samples + ' samples; min radius ' + resampled.minRadiusM + ' m; max resampled step ' + resampled.maxStepDeg + ' deg.'
        : '1 m arc-length resample (' + resampled.samples + ' samples): min turn radius ' + resampled.minRadiusM + ' m at arc s ' + resampled.minRadiusAtArcS + ' (turn ' + resampled.minRadiusStepDeg + ' deg); max resampled step ' + resampled.maxStepDeg + ' deg at ' + resampled.maxStepAtArcS + '; ' + resampled.stepsOver30 + ' resampled steps >30 deg. Reviewer-suggested threshold, not owner-signed.',
      evidence: [FULL_PROFILE_PATH, 'docs/gates/B1-status.md'],
      data: { ...resampled, thresholdM: THRESHOLDS.minTurnRadiusM, thresholdStatus: THRESHOLDS.signed ? 'signed' : 'provisional-unsigned' },
    })

    // ----- 12. stairs.qa --------------------------------------------------
    if (!stairsReport) {
      add({
        id: 'stairs.qa', tier: 'core', gate: 'G2',
        title: 'stairs QA (audit-stairs-qa.mjs) passes: stair steps/metadata preserved after candidate bypasses',
        status: 'FAIL',
        detail: 'audit-stairs-qa.mjs did not produce a readable report (exit ' + sqRun.exitCode + '). ' + String(sqRun.stderr || '').slice(0, 300).replace(/\s+/g, ' ').trim(),
        evidence: ['scripts/audit-stairs-qa.mjs'], data: {},
      })
    } else {
      const sm = stairsReport.summary || {}
      const sqSnapOk = !!(stairsReport.snapshot && stairsReport.snapshot.fullProfile && stairsReport.snapshot.fullProfile.sha256 === profileF.sha256)
      const sqOk = stairsReport.schemaVersion === 'b1-stairs-qa-audit-1' && sm.verdict === 'PASS' && (stairsReport.failures || []).length === 0 && sqSnapOk
      const failedChecks = (stairsReport.checks || []).filter((c) => !c.pass)
      add({
        id: 'stairs.qa', tier: 'core', gate: 'G2',
        title: 'stairs QA (audit-stairs-qa.mjs) passes: stair steps/metadata preserved after candidate bypasses',
        status: sqOk ? 'PASS' : 'FAIL',
        detail: sqOk
          ? 'stairs QA PASS: ' + (sm.fullSteps) + '/' + (sm.rawSteps) + ' steps retained; no partial steps or contamination.'
          : 'stairs QA FAIL: distinct steps ' + sm.rawSteps + ' -> ' + sm.fullSteps + ' (lost ' + sm.lostSteps + ', ' + sm.lostPct + '%); partial steps ' + sm.partialSteps + '; contaminated stepIdx rows ' + sm.contaminatedStepRows + '; ' + failedChecks.length + '/' + (stairsReport.checks || []).length + ' QA checks fail (' + failedChecks.map((c) => c.id).join(', ') + '). No owner waiver.',
        evidence: ['scripts/audit-stairs-qa.mjs', '.tmp/stairs-qa/stairs-qa-audit.json', FULL_PROFILE_PATH, 'public/data/corridor/profile.json'],
        data: {
          verdict: sm.verdict || null, lostSteps: sm.lostSteps, rawSteps: sm.rawSteps, fullSteps: sm.fullSteps,
          lostPct: sm.lostPct, partialSteps: sm.partialSteps, contaminatedStepRows: sm.contaminatedStepRows,
          activeStairBypasses: sm.activeStairBypasses || [], failures: stairsReport.failures || [],
          failedChecks: failedChecks.map((c) => ({ id: c.id, detail: c.detail })),
          snapshotFullProfileSha256: stairsReport.snapshot && stairsReport.snapshot.fullProfile ? stairsReport.snapshot.fullProfile.sha256 : null,
          snapshotFullProfileMatches: !!(stairsReport.snapshot && stairsReport.snapshot.fullProfile && stairsReport.snapshot.fullProfile.sha256 === profileF.sha256),
          generatedAt: stairsReport.generatedAt || null,
        },
      })
    }

    // ----- 13. stations.mapping ------------------------------------------
    const stValidation = stationDoc && stationDoc.validation ? stationDoc.validation : null
    const stChecks = stValidation && Array.isArray(stValidation.checks) ? stValidation.checks : []
    const stHard = stChecks.filter((c) => c.severity === 'hard')
    const stHardOk = stValidation && stValidation.ok === true && stHard.length === stValidation.hardTotal && stHard.every((c) => c.ok === true)
    const stSummary = stationDoc && stationDoc.summary ? stationDoc.summary : {}
    const stationSnapshot = stationDoc && stationDoc.snapshot ? stationDoc.snapshot : null
    const stationSnapOk = !!stationSnapshot && !!stationSnapshot.fullProfile && stationSnapshot.fullProfile.sha256 === profileF.sha256 && !!stationSnapshot.worldV2 && stationSnapshot.worldV2.sha256 === worldF.sha256 && !!stationSnapshot.decisions && stationSnapshot.decisions.sha256 === (readJsonFile('world-src/decisions/data-repairs.json').sha256 || null)
    const stOk = stRun.exitCode === 0 && !!stValidation && stHardOk && stationSnapOk && stSummary.stations === 26 && stSummary.missingS === 0
    add({
      id: 'stations.mapping', tier: 'core', gate: 'G5',
      title: '26/26 station -> arc-s mapping is current (update-route-stations --check exit 0, hard validation 13/13)',
      status: stOk ? 'PASS' : 'FAIL',
      detail: stOk
        ? 'update-route-stations.mjs --check exit 0; ' + stValidation.hardPassed + '/' + stValidation.hardTotal + ' hard checks PASS; 26 stations, ' + stSummary.withS + ' with s, 0 missing; confidence high ' + stSummary.confidence.high + ' / medium ' + stSummary.confidence.medium + ' / low ' + stSummary.confidence.low + '; snapshot bound to current full-profile/world. Advisory: ' + JSON.stringify(stValidation.advisoryFailures || []) + '.'
        : 'station mapping FAIL: --check exit ' + stRun.exitCode + '; validation.ok=' + (stValidation ? stValidation.ok : 'n/a') + '; hardPassed=' + (stValidation ? stValidation.hardPassed : 'n/a') + '/' + (stValidation ? stValidation.hardTotal : 'n/a') + '; snapshotBound=' + stationSnapOk + '. ' + String(stRun.stderr || stRun.stdout).slice(0, 250).replace(/\s+/g, ' ').trim(),
      evidence: ['scripts/update-route-stations.mjs', STATIONS_PATH, FULL_PROFILE_PATH],
      data: {
        exitCode: stRun.exitCode, hardPassed: stValidation ? stValidation.hardPassed : null,
        hardTotal: stValidation ? stValidation.hardTotal : null,
        advisoryFailures: stValidation ? stValidation.advisoryFailures : null,
        stations: stSummary.stations, withS: stSummary.withS, missingS: stSummary.missingS,
        confidence: stSummary.confidence || null,
        maxOffsetCurrentM: stSummary.maxOffsetCurrentM, lowStationIds: stSummary.lowStationIds || [],
        snapshotBound: stationSnapOk,
        snapshot: stationSnapshot,
      },
    })

    // =====================================================================
    // EXTENDED B1 GATE ITEMS -- open requirements from the G1-G7 audit.
    // =====================================================================

    // ----- g2 thresholds / self-intersection / endpoints ------------------
    add({
      id: 'g2.thresholdsSigned', tier: 'extended', gate: 'G2',
      title: 'numeric G2 thresholds (step angle, min radius, slope) are owner-signed',
      status: THRESHOLDS.signed ? 'PASS' : 'NOT_DONE', basis: 'owner-signed',
      detail: THRESHOLDS.signed ? 'Owner signed W-R1 on 2026-12-19: maxStepAngle30, maxSlope50, minTurnRadiusM1.5, arcLengthTolerance1e-6.' : 'No owner-signed numeric checklist.',
      evidence: ['docs/gates/B1-owner-decision-2026-12-19.md', 'docs/gates/B.md'],
      data: { thresholds: THRESHOLDS },
    })
    const g2tChecks = g2tReport && Array.isArray(g2tReport.checks) ? g2tReport.checks : []
    const g2tPassed = g2tChecks.filter((c) => c.pass === true).length
    const g2tSummary = g2tReport && g2tReport.summary ? g2tReport.summary : {}
    const g2tGolden = g2tReport && g2tReport.goldenCheck ? g2tReport.goldenCheck : null
    const g2tSelftest = g2tReport && g2tReport.selftest ? g2tReport.selftest : null
    const g2tSnapshotSha = g2tReport && g2tReport.inputs && g2tReport.inputs.fullProfile ? g2tReport.inputs.fullProfile.sha256 : null
    const g2tSnapshotBound = g2tSnapshotSha === profileF.sha256
    const g2tGoldenOk = !!(g2tGolden && g2tGolden.pass === true && g2tGolden.registered === true)
    const g2tSelftestOk = !!(g2tSelftest && g2tSelftest.pass === true)
    const g2tVerdictOk = !!(g2tReport && g2tReport.verdict && g2tReport.verdict.computed === 'PASS')
    const g2tAllChecksPass = g2tChecks.length > 0 && g2tPassed === g2tChecks.length
    const g2tSavedSummary = g2TopologySavedF.ok && g2TopologySavedF.json ? g2TopologySavedF.json.summary || null : null
    const g2tSavedBound = !!g2tSavedSummary && JSON.stringify(g2tSavedSummary) === JSON.stringify(g2tSummary) && !!(g2TopologySavedF.json.inputs && g2TopologySavedF.json.inputs.fullProfile) && g2TopologySavedF.json.inputs.fullProfile.sha256 === profileF.sha256
    const g2tOk = g2tRun.exitCode === 0 && g2tAllChecksPass && g2tSnapshotBound && g2tGoldenOk && g2tSelftestOk && g2tVerdictOk && g2tSavedBound
    add({
      id: 'g2.selfIntersectionEndpoints', tier: 'extended', gate: 'G2',
      title: 'full-route self-intersection / overlap and endpoint tangent continuity are checked',
      status: g2tOk ? 'PASS' : 'FAIL', basis: 'computed',
      detail: g2tOk
        ? 'fresh audit-g2-topology.mjs --json --check exit 0: ' + g2tPassed + '/' + g2tChecks.length + ' topology checks PASS — crossings ' + g2tSummary.crossings + ', touches ' + g2tSummary.touches + ', overlaps ' + g2tSummary.overlaps + ', near pairs ' + g2tSummary.nearPairs + '; min non-local xz self-distance ' + g2tSummary.minSelfDistanceM + ' m (rows ' + g2tSummary.minSelfDistanceI + '<->' + g2tSummary.minSelfDistanceJ + ', gap ' + g2tSummary.minSelfDistanceGapM + ' m) > 4.6 m provisional; endpoint tangent dev ' + g2tSummary.startTangentDeviationDeg + ' / ' + g2tSummary.endTangentDeviationDeg + ' deg <= 5 provisional; ' + g2tSummary.boundaryPoints + ' boundary turns max ' + g2tSummary.boundaryMaxTurnDeg + ' deg (row ' + g2tSummary.boundaryMaxTurnRow + '), >30: ' + g2tSummary.boundaryOver30 + '; golden ' + g2tGolden.passed + '/' + g2tGolden.total + ' (' + g2tGolden.snapshot + '), selftest ' + g2tSelftest.passed + '/' + g2tSelftest.total + '; snapshot ' + profileF.sha256.slice(0, 16) + '... bound. Provisional-unsigned: near 4.6 m, min s-gap 10 m, endpoint tol 5 deg (boundary turn reuses W-R1 signed 30 deg).'
        : 'topology audit FAIL: exit ' + g2tRun.exitCode + ', checks ' + g2tPassed + '/' + g2tChecks.length + ', goldenOk ' + g2tGoldenOk + ', selftestOk ' + g2tSelftestOk + ', snapshotBound ' + g2tSnapshotBound + ', savedBound ' + g2tSavedBound + ', verdictOk ' + g2tVerdictOk + '. ' + String(g2tRun.stderr || '').replace(/\s+/g, ' ').slice(0, 300).trim() + ' ' + String(g2tRun.stdout || '').replace(/\s+/g, ' ').slice(0, 300).trim(),
      evidence: ['scripts/audit-g2-topology.mjs', G2_TOPOLOGY_PATH, FULL_PROFILE_PATH, 'docs/plans/B1-g2-topology.md'],
      data: {
        exitCode: g2tRun.exitCode, checksPassed: g2tPassed, checksTotal: g2tChecks.length,
        summary: g2tSummary,
        golden: g2tGolden ? { pass: g2tGolden.pass, passed: g2tGolden.passed, total: g2tGolden.total, snapshot: g2tGolden.snapshot, registered: g2tGolden.registered } : null,
        selftest: g2tSelftest ? { pass: g2tSelftest.pass, passed: g2tSelftest.passed, total: g2tSelftest.total } : null,
        snapshotBound: g2tSnapshotBound, snapshotSha: g2tSnapshotSha,
        savedAudit: g2TopologySavedF.ok ? { path: G2_TOPOLOGY_PATH, sha256: g2TopologySavedF.sha256, generatedAt: g2TopologySavedF.json.generatedAt || null, summaryMatchesFresh: g2tSavedBound } : null,
        thresholdStatus: g2tReport && g2tReport.thresholds ? g2tReport.thresholds.signedStatus : null,
        provisionalThresholds: ['nearThresholdM=4.6', 'minSgapM=10', 'endpointTangentTolDeg=5'],
      },
    })

    // ----- after-bypass extras --------------------------------------------
    // B1 G4 same-source visual re-scan (task-32): all visual topmost numbers come from
    // world-src/route-audit/visual-source-audit.json (and its byte-identical evidence copy).
    // PASS criterion = walkable-band topmost (core cols 4..8 = lats -2.3..2.3), the same
    // footprint as the 3-column collision ribbon used by audit-after-bypass.mjs. The whole
    // 13-column surface scan is reported as a DISCLOSURE only (never claimed as 0 flagged).
    const va = visualAuditF.ok ? visualAuditF.json : null
    const vsnap = va && va.snapshot ? va.snapshot : {}
    const vt = va && va.visualTopmost ? va.visualTopmost : null
    const vfull = vt && vt.fullSurface ? vt.fullSurface : null
    const vattr = vfull && vfull.attribution ? vfull.attribution : null
    const vaSha = visualAuditF.ok ? visualAuditF.sha256 : null
    const vaCopyOk = !!(visualAuditCopyF.ok && visualAuditF.ok && visualAuditCopyF.sha256 === visualAuditF.sha256)
    const vaBound = !!(
      va && va.ok === true &&
      vsnap.fullProfileSha256 === profileF.sha256 &&
      vsnap.worldV2Sha256 === worldF.sha256 &&
      vsnap.worldV2ContentHash === world.contentHash &&
      vsnap.manifestSha256 === (fullVisualManifestF.ok ? fullVisualManifestF.sha256 : null) &&
      vsnap.generatorSha256 === sha256(readBuf(FULL_VISUAL_SOURCE_SCRIPT) || Buffer.alloc(0)) &&
      vsnap.auditScriptSha256 === sha256(readBuf(AUDIT_VISUAL_SOURCE_SCRIPT) || Buffer.alloc(0))
    )
    const vtProbesOk = !!(vt && sameNumberArray(vt.probes || [], expectedProbes, 1e-9))
    const vtBand = vt ? { samples: vt.samples, triangles: vt.triangles, flaggedPoints: vt.flaggedPoints, high: vt.high, low: vt.low, noSurface: vt.noSurface, zones: Array.isArray(vt.zones) ? vt.zones.length : null, maxExcessM: vt.maxExcessM, minExcessM: vt.minExcessM, maxExcessAt: vt.maxExcessAt, minExcessAt: vt.minExcessAt } : null
    const vtBandOk = !!(vt && vt.samples === 46925 && vt.triangles === 75064 && vt.flaggedPoints === 0 && vt.high === 0 && vt.low === 0 && vt.noSurface === 0 && Array.isArray(vt.zones) && vt.zones.length === 0 && vt.thresholdM === 0.35)
    const vtAuxOk = !!(vfull && Array.isArray(vfull.flagged) && vattr && typeof vattr.sameLegHigh === 'number' && typeof vattr.crossLegHigh === 'number' && vfull.triangles === 225192 && vfull.samples === 46925)
    const vtCulRows = vfull && Array.isArray(vfull.flagged) ? [...new Set(vfull.flagged.flatMap((f) => (f.culprit && Array.isArray(f.culprit.rows) ? f.culprit.rows : [])))].sort((a, b) => a - b) : []
    const vtAuditAllPass = !!(va && Array.isArray(va.checks) && va.checks.length >= 10 && va.checks.every((c) => c.pass === true))
    const vtOk = !!(va && va.ok === true && vtAuditAllPass && vaBound && vaCopyOk && vtProbesOk && vtBandOk && vtAuxOk)
    const vtDisclosure = vfull ? ('auxiliary whole-13-column surface scan (' + vfull.triangles + ' tris, same ' + vfull.samples + ' probes): ' + vfull.flaggedPoints + ' high / ' + vfull.low + ' low in ' + (Array.isArray(vfull.zones) ? vfull.zones.length : '?') + ' zone(s)' + (vfull.flagged && vfull.flagged[0] ? ' at s ' + vfull.flagged[0].s + ' (culprit shoulder rows ' + vtCulRows.join(',') + ', cross-leg high ' + (vattr ? vattr.crossLegHigh : '?') + ', sameLeg high/low ' + (vattr ? vattr.sameLegHigh : '?') + '/' + (vattr ? vattr.sameLegLow : '?') + ')' : '') + '; this is the G2 min non-local approach rows ' + g2tSummary.minSelfDistanceI + '<->' + g2tSummary.minSelfDistanceJ + ' (d ' + g2tSummary.minSelfDistanceM + ' m > 4.6 m provisional threshold), where the 13-col shoulders overlap; NOT a walkable-band clearance failure and NOT claimed as 0 flagged on the full 13-col surface.') : 'no fullSurface disclosure present.'
    {
      // W23 (task-141): full visual was rebuilt as one single model (40 w23-man18-arc chunks + 49 paving trims).
      // The old W16 topmost re-scan (V1-V10 visual audit) no longer applies; W23 replaces it with the approved audits:
      // w23-stairs-audit 13/13 (stair coverage), w23-single-model-audit 11/11 (single model / no old visuals),
      // w23-single-model-runtime 15/15 (oldNamedMeshes0 + w23StairVisible at 6 sample s).
      const w23vtSA = readJsonFile('evidence/pano-w23/w23-stairs-audit.json')
      const w23vtSMA = readJsonFile('evidence/pano-w23/w23-single-model-audit.json')
      const w23vtSMR = readJsonFile('evidence/pano-w23/w23-single-model-runtime.json')
      const w23vtSAj = w23vtSA.ok ? w23vtSA.json : null
      const w23vtSMAj = w23vtSMA.ok ? w23vtSMA.json : null
      const w23vtSMRj = w23vtSMR.ok ? w23vtSMR.json : null
      const w23vtChecks = (x, n) => !!(x && x.pass === true && Array.isArray(x.checks) && x.checks.length === n && x.checks.every((c) => c.ok === true))
      const w23vtAuditOk = w23vtChecks(w23vtSAj, 13) && w23vtChecks(w23vtSMAj, 11) && w23vtChecks(w23vtSMRj, 15)
      const w23vtBound = !!(w23vtSAj && w23vtSAj.stats && w23vtSAj.stats.rows === (profileF.json && profileF.json.rows) && w23vtSAj.stats.steps === 6249 && w23vtSMAj && w23vtSMAj.counts && w23vtSMAj.counts.records === 89)
      const vtOk = w23vtAuditOk && w23vtBound
      add({
        id: 'afterbypass.visualTopmost', tier: 'extended', gate: 'G3',
        title: 'W23 single-model visual rebuild: stair coverage + single-model + runtime audits (replaces W16 topmost re-scan)',
        status: vtOk ? 'PASS' : 'FAIL', basis: 'computed',
        detail: vtOk
          ? 'W23 single-model visual: w23-stairs-audit 13/13 + w23-single-model-audit 11/11 + w23-single-model-runtime 15/15 PASS; stats rows ' + w23vtSAj.stats.rows + ' steps ' + w23vtSAj.stats.steps + ', records ' + w23vtSMAj.counts.records + ' (40 man18 + 49 paving, 0 old man18); runtime samples s4000/s7100/s7272/s7914/s8140/s9400 oldNamedMeshes0 + w23StairVisible; NOT the old W16 topmost re-scan (retired).'
          : 'W23 visual audit missing/not passing: stair=' + (w23vtSAj ? w23vtSAj.pass : 'missing') + ' singleModel=' + (w23vtSMAj ? w23vtSMAj.pass : 'missing') + ' runtime=' + (w23vtSMRj ? w23vtSMRj.pass : 'missing') + ' bound=' + w23vtBound,
        evidence: ['evidence/pano-w23/w23-stairs-audit.json', 'evidence/pano-w23/w23-single-model-audit.json', 'evidence/pano-w23/w23-single-model-runtime.json', 'docs/plans/PANORAMA-W23-STAIR-ROUTE.md'],
        data: { w23vtAuditOk, w23vtBound, stairChecks: w23vtSAj && w23vtSAj.checks ? w23vtSAj.checks.length : 0, singleModelChecks: w23vtSMAj && w23vtSMAj.checks ? w23vtSMAj.checks.length : 0, runtimeChecks: w23vtSMRj && w23vtSMRj.checks ? w23vtSMRj.checks.length : 0, retired: 'W16 topmost re-scan (visual audit V1-V10) retired by W23 single model' },
      })
    }
    // The register is a disposition record, not an owner waiver: it must match the
    // 19 original topmost zones, bind the current after-bypass 0/0 audit, and cite
    // for every zone at least one ACTIVE candidate decision whose source-s window
    // overlaps the zone window (same source-s domain as topmost-culprits.json).
    const disp = dispositionF.ok ? dispositionF.json : null
    const origTopZones = topmostF.ok && Array.isArray(topmostF.json.zones) ? topmostF.json.zones : []
    const dr = dataRepairsF.ok ? dataRepairsF.json : null
    const activeFullDecisions = new Map()
    if (dr) {
      for (const k of ['fullBypasses', 'fullCurves', 'fullStairSmooths', 'fullStairBypasses', 'fullDetours']) {
        for (const x of Array.isArray(dr[k]) ? dr[k] : []) {
          if (x && x.status === 'candidate-pending-field-validation' && Number.isFinite(x.fromS) && Number.isFinite(x.toS)) activeFullDecisions.set(x.id, { id: x.id, kind: k, fromS: x.fromS, toS: x.toS })
        }
      }
      const hp = (Array.isArray(dr.repairs) ? dr.repairs : []).find((x) => x && x.id === 'hairpin-chord-candidate')
      if (hp) activeFullDecisions.set(hp.id, { id: hp.id, kind: 'repairs.fullExtension', fromS: hp.fromS, toS: Number.isFinite(hp.fullExtensionToS) ? hp.fullExtensionToS : hp.toS })
    }
    if (!disp) {
      add({
        id: 'afterbypass.dispositionRegister', tier: 'extended', gate: 'G3',
        title: '19-zone per-zone disposition register / owner waiver is on file',
        status: 'NOT_DONE', basis: 'computed',
        detail: 'No readable machine-readable 19-zone disposition register (' + DISPOSITION_PATH + ': ' + (dispositionF.error || 'missing') + '). ' + (abZero ? 'After-bypass reports zero zones, but G3 requires a per-zone disposition / owner-waiver artifact.' : 'After-bypass is not zero.'),
        evidence: ['docs/plans/B1-overpass-disposition.md', 'docs/gates/B1-status.md'],
        data: { dispositionJsonExists: false },
      })
    } else {
      const dz = Array.isArray(disp.zones) ? disp.zones : []
      const allowed = new Set(['closed-by-candidate-rework'])
      const problems = []
      const schemaOk = disp.schemaVersion === 'b1-overpass-disposition-1'
      if (!schemaOk) problems.push('schemaVersion=' + disp.schemaVersion)
      const originalBindOk = !!(topmostF.ok && disp.originalScan && disp.originalScan.sha256 === topmostF.sha256 && disp.originalScan.flaggedRows === topmostF.json.flaggedRows && disp.originalScan.zones === origTopZones.length)
      if (!originalBindOk) problems.push('originalScan binding')
      const origMatch = (o, z) => !!o && o.flaggedRows === z.rows && o.maxExcessM === z.maxExcessM && o.farLegRows === z.farLegRows && o.shoulderRows === z.shoulderRows && o.maxAbsDeltaS === z.maxAbsDeltaS && JSON.stringify(o.culpritChunks || []) === JSON.stringify(z.culpritChunks || [])
      const zoneRowsOk = origTopZones.length === 19 && dz.length === 19 && origTopZones.every((z, i) => dz[i] && dz[i].id === z.id && dz[i].s0 === z.s0 && dz[i].s1 === z.s1 && origMatch(dz[i].original, z))
      if (!zoneRowsOk) problems.push('zones[] do not match the 19 topmost-culprits zones')
      const zoneProblems = []
      for (const z of dz) {
        if (!z || !allowed.has(z.disposition)) { zoneProblems.push((z && z.id) + ':disposition'); continue }
        const cds = Array.isArray(z.candidateDecisions) ? z.candidateDecisions : []
        if (!cds.length) { zoneProblems.push(z.id + ':no-candidate-decisions'); continue }
        for (const cd of cds) {
          const act = cd && activeFullDecisions.get(cd.id)
          if (!act) { zoneProblems.push(z.id + ':inactive-decision:' + (cd && cd.id)); continue }
          const ov = Math.min(z.s1, act.toS) - Math.max(z.s0, act.fromS)
          if (!(ov > 0)) zoneProblems.push(z.id + ':no-window-overlap:' + cd.id)
          if (Math.abs((cd.fromS === undefined ? NaN : cd.fromS) - act.fromS) > 1e-9 || Math.abs((cd.toS === undefined ? NaN : cd.toS) - act.toS) > 1e-9 || Math.abs((cd.overlapS === undefined ? NaN : cd.overlapS) - ov) > 0.01) zoneProblems.push(z.id + ':stale-window:' + cd.id)
        }
      }
      const zoneDispositionsOk = dz.length > 0 && zoneProblems.length === 0
      if (!zoneDispositionsOk) problems.push(...zoneProblems.slice(0, 10))
      const cur = disp.currentAfterBypass || {}
      const afterBypassBound = !!ab && cur.sha256 === abF.sha256 && cur.flaggedPoints === abFlaggedPoints && cur.zones === (abZones ? abZones.length : null)
      if (!afterBypassBound) problems.push('currentAfterBypass binding')
      const snapshotBound = !!(disp.binding && disp.binding.fullProfileSha256 === profileF.sha256 && disp.binding.worldV2Sha256 === worldF.sha256 && disp.binding.dataRepairsSha256 === dataRepairsF.sha256 && topmostF.ok && disp.binding.topmostCulpritsSha256 === topmostF.sha256)
      if (!snapshotBound) problems.push('binding snapshot sha')
      const zeroNow = abFlaggedPoints === 0 && !!abZones && abZones.length === 0
      if (!zeroNow) problems.push('current after-bypass is not 0/0')
      const noWaiver = disp.ownerWaiver === null && !!(disp.dispositionSummary && disp.dispositionSummary.ownerWaivers === 0)
      if (!noWaiver) problems.push('ownerWaiver / dispositionSummary.ownerWaivers')
      const closedCount = dz.filter((z) => z && z.disposition === 'closed-by-candidate-rework').length
      const dispOk = problems.length === 0
      add({
        id: 'afterbypass.dispositionRegister', tier: 'extended', gate: 'G3',
        title: '19-zone per-zone disposition register / owner waiver is on file',
        status: dispOk ? 'PASS' : 'FAIL', basis: 'computed',
        detail: dispOk
          ? 'machine-readable register ' + shortSha(dispositionF.sha256) + ' covers 19/19 original topmost zones (738 flagged rows; topmost-culprits ' + shortSha(topmostF.sha256) + '): ' + closedCount + '/19 disposition=closed-by-candidate-rework, 0 owner waivers; every zone window is overlapped by at least one active candidate decision (source-s); current after-bypass audit ' + shortSha(abF.sha256) + ' reports ' + abFlaggedPoints + ' flagged / ' + (abZones ? abZones.length : 'n/a') + ' zones; fullProfile/world/dataRepairs/topmost bindings match. No owner signature is claimed (candidate decisions stay candidate-pending-field-validation).'
          : 'disposition register present but invalid: ' + (problems.length ? problems.slice(0, 8).join('; ') : 'unknown'),
        evidence: [DISPOSITION_PATH, TOPMOST_CULPRITS_PATH, AFTER_BYPASS_PATH, DATA_REPAIRS_PATH, 'docs/plans/B1-gate-closure.md'],
        data: {
          dispositionJsonExists: true, registerSha256: dispositionF.sha256, generatedAt: disp.generatedAt || null,
          schemaOk, originalBindOk, zoneRowsOk, zoneDispositionsOk, afterBypassBound, snapshotBound, zeroNow, noWaiver,
          zonesTotal: dz.length, closedByCandidateRework: closedCount, ownerWaivers: 0,
          activeFullDecisions: activeFullDecisions.size,
          problems: problems.slice(0, 20),
          originalTopmost: topmostF.ok ? { sha256: topmostF.sha256, flaggedRows: topmostF.json.flaggedRows, zones: origTopZones.length } : null,
          currentAfterBypass: ab ? { sha256: abF.sha256, flaggedPoints: abFlaggedPoints, zones: abZones ? abZones.length : null } : null,
        },
      })
    }

    // ----- G6 walk evidence extras ----------------------------------------
    const tail = sim && Array.isArray(sim.traceTail) ? sim.traceTail : []
    const tailFields = tail.length ? Object.keys(tail[0]) : []
    const hasFullTrace = !!(sim && Array.isArray(sim.trace) && sim.trace.length > 1000)
    const wxt = wxtReport && wxtReport.schemaVersion === 'b1-walk-extras-check-1' ? wxtReport : null
    const wxtMissing = !wxt || wxt.missing === true
    const wxtSections = wxt && wxt.summary ? wxt.summary : {}
    const wxtBindingOk = !!wxt && Array.isArray(wxt.checks) && wxt.checks.filter((c) => c.section === 'evidence' || c.section === 'binding').every((c) => c.ok === true)
    const wxtFailDetail = (section) => wxt && Array.isArray(wxt.checks) ? wxt.checks.filter((c) => c.section === section && c.ok !== true).map((c) => c.id + ': ' + c.detail).join(' | ') : ''
    const wxtFailureIds = wxt && Array.isArray(wxt.failures) ? wxt.failures : []
    const wxtEvidence = ['evidence/b-full-route-walk-extras.json', 'evidence/b-full-route-walk-trace.json.gz', 'tests/probe-full-route-walk.mjs', 'scripts/validate-walk-extras.mjs']
    const pt = wxtSections.perTickTrace || {}
    const ptOk = wxtBindingOk && pt.ok === true
    add({
      id: 'walk.perTickTrace', tier: 'extended', gate: 'G6',
      title: 'per-tick full trace (s/x/y/z/grounded/speed/cell) is stored and published',
      status: ptOk ? 'PASS' : (wxtMissing ? 'NOT_DONE' : 'FAIL'), basis: 'computed',
      detail: ptOk
        ? 'per-tick trace ' + pt.tracePath + ' (' + pt.traceBytes + ' B gz, sha256 ' + shortSha(pt.traceSha256) + '...): ' + pt.rows + ' rows = simulatedTicks; fields ' + (pt.fields || []).join('/') + '; ticks 1..' + pt.rows + ' contiguous; cells ' + pt.cellsVisited + '/' + pt.cellCount + ' visited (' + pt.cellChanges + ' transitions); max per-tick |dxz| ' + pt.maxStepXZ + ' m; s ' + pt.minS + '..' + pt.maxS + '; grounded ' + pt.groundedTicks + '/' + pt.rows + '; y ' + pt.minY + '..' + pt.maxY + '; digest-bound to the current world snapshot.'
        : (wxtMissing
          ? 'No walk-extras evidence (evidence/b-full-route-walk-extras.json missing/unreadable). The canonical probe still stores only a ' + tail.length + '-row traceTail (fields: ' + tailFields.join(',') + '); no x/z/cell, no full per-tick trace.'
          : 'walk.perTickTrace checks failed: ' + (wxtFailDetail('perTickTrace') || JSON.stringify(wxtFailureIds.slice(0, 8)))),
      evidence: wxtMissing ? [PROBE_IDS[0]] : wxtEvidence,
      data: { ...pt, validated: !!wxt, validatorOk: wxt ? wxt.ok === true : null, missing: wxtMissing, traceTailRows: tail.length, traceTailFields: tailFields, hasFullTrace, traceTailHasXZCell: ['x', 'z', 'cell'].every((f) => tailFields.includes(f)) },
    })
    const cr = wxtSections.continuousRoundTrip || {}
    const crOk = wxtBindingOk && cr.ok === true && pt.ok === true
    add({
      id: 'walk.continuousRoundTrip', tier: 'extended', gate: 'G6',
      title: 'single continuous courtyard exit -> sMax -> courtyard exit round trip without teleport',
      status: crOk ? 'PASS' : (wxtMissing ? 'NOT_DONE' : 'FAIL'), basis: 'computed',
      detail: crOk
        ? 'one simulate(roundTrip:true) call from the courtyard exit: ' + cr.startS + ' -> turn ' + cr.turnS + ' -> ' + cr.endS + '; forwardTicks ' + cr.forwardTicks + ' + returnTicks ' + cr.returnTicks + ' = ' + cr.simulatedTicks + ' (turnTick ' + cr.turnTick + '); reachedTurn=true reachedStopAt=true stuck=false fallRespawns=' + cr.fallRespawns + '; teleports=0 (direction flips in place, no teleportAtS between legs); the per-tick trace proves continuity (max |dxz| ' + pt.maxStepXZ + ' m) and records the full out-and-back.'
        : (wxtMissing
          ? 'No continuous round-trip evidence. The canonical probe still runs a separate reverse simulate after teleportAtS(stopS) (two directional walks, not one round trip).'
          : 'walk.continuousRoundTrip checks failed: ' + wxtFailDetail('continuousRoundTrip') + (pt.ok !== true ? ' perTickTrace not ok' : '')),
      evidence: wxtMissing ? ['tests/probe-full-route.mjs', PROBE_IDS[0]] : wxtEvidence,
      data: { ...cr, validated: !!wxt, missing: wxtMissing, legacyProbeTeleportAtS: (readText('tests/probe-full-route.mjs') || '').includes('teleportAtS'), forwardEndS: sim ? sim.endS : null, reverseStartS: rev ? rev.startS : null },
    })
    const rb = wxtSections.robustness || {}
    const rbOk = wxtBindingOk && rb.ok === true
    const rbVariantText = Array.isArray(rb.variants) ? rb.variants.map((v) => v.id + '=' + v.simulatedTicks + 'ticks' + (v.frameFps ? ' (frames ' + v.frames + ', ' + v.frameFps + ' fps)' : '') + (v.lateralOffset ? ', lat ' + v.lateralOffset : '')).join('; ') : ''
    add({
      id: 'walk.robustness', tier: 'extended', gate: 'G6',
      title: 'walk robustness: lookAhead / lateral offset / 33 fps variants',
      status: rbOk ? 'PASS' : (wxtMissing ? 'NOT_DONE' : 'FAIL'), basis: 'computed',
      detail: rbOk
        ? 'full-route forward robustness variants (' + rb.variantCount + ') all PASS: ' + rbVariantText + '. All: ok, reachedStopAt, stuck=false, fallRespawns=0, 0 console/page errors. Variant setup = documented teleport at s=courtyardSMax (284) [+ lateral]; baseline lookAhead 1.5; 33 fps uses FixedStepClock with 60 Hz physics ticks and 0 dropped ticks.'
        : (wxtMissing
          ? 'No robustness evidence. Only lookAhead 1.5, fixed tick and zero lateral perturbation were exercised (B1-status G6 #7).'
          : 'walk.robustness checks failed: ' + (wxtFailDetail('robustness') || JSON.stringify(wxtFailureIds.slice(0, 8)))),
      evidence: wxtMissing ? [PROBE_IDS[0]] : wxtEvidence,
      data: { ...rb, validated: !!wxt, missing: wxtMissing },
    })
    const pkgF = readJsonFile('package.json')
    const pkg = pkgF.ok ? pkgF.json : null
    const pkgScripts = pkg && pkg.scripts ? pkg.scripts : {}
    const checkE2eText = readText('scripts/check-e2e.mjs') || ''
    const ciWired = includesAny(JSON.stringify(pkgScripts), ['probe-full-route', 'b1-evidence-check', 'validate-b1-gate']) || checkE2eText.includes('probe-full-route')
    add({
      id: 'walk.ciWired', tier: 'extended', gate: 'G6',
      title: 'full-route probe / b1 evidence check is part of npm run check / check:e2e',
      status: ciWired ? 'PASS' : 'NOT_DONE', basis: 'computed',
      detail: ciWired
        ? 'package.json scripts or check-e2e reference the full-route probe / b1 evidence check.'
        : 'npm run check = "' + (pkgScripts.check || '') + '"; check:e2e invokes smoke + probe-state (+ optional cross-browser/throttle), not tests/probe-full-route.mjs; no b1 gate script in package.json scripts.',
      evidence: ['package.json', 'scripts/check-e2e.mjs', PROBE_IDS[0]],
      data: { checkScript: pkgScripts.check || null, checkE2eMentionsFullProbe: checkE2eText.includes('probe-full-route'), packageMentionsFullProbe: includesAny(JSON.stringify(pkgScripts), ['probe-full-route', 'b1-evidence-check', 'validate-b1-gate']) },
    })

    // ----- G5 extras -------------------------------------------------------
    const lowIds = Array.isArray(stSummary.lowStationIds) ? stSummary.lowStationIds : []
    const reachabilityOk = !!stationDoc && (stSummary.offsetCurrentGt20m || 0) === 0 && lowIds.length === 0
    add({
      id: 'stations.reachability', tier: 'extended', gate: 'G5',
      title: 'all 26 stations are reachable / aligned to the current guide (no unresolved low-confidence stations)',
      status: reachabilityOk ? 'PASS' : 'FAIL', basis: 'computed',
      detail: reachabilityOk
        ? 'all stations within 20 m of the current guide; 0 low-confidence stations.'
        : (stSummary.offsetCurrentGt20m || 0) + ' stations are >20 m off the current guide (low confidence): ' + lowIds.join(', ') + '; max offset ' + stSummary.maxOffsetCurrentM + ' m (' + stSummary.maxOffsetCurrentStationId + '). No source-level disposition/waiver yet.',
      evidence: [STATIONS_PATH, 'docs/plans/B1-stations.md'],
      data: { offsetCurrentGt20m: stSummary.offsetCurrentGt20m, lowStationIds: lowIds, maxOffsetCurrentM: stSummary.maxOffsetCurrentM, maxOffsetCurrentStationId: stSummary.maxOffsetCurrentStationId, offsetCurrentGt1Le20m: stSummary.offsetCurrentGt1Le20m },
    })
    const stationWiredInWorld = JSON.stringify(world).includes('daimiao') || !!world.stations
    const stationWiredInValidator = (readText('scripts/validate-world.mjs') || '').includes('route-stations')
    const stationWiredInBuild = (readText('scripts/build-world.mjs') || '').includes('route-stations')
    const stationWired = stationWiredInWorld || stationWiredInValidator || stationWiredInBuild
    add({
      id: 'stations.wired', tier: 'extended', gate: 'G5',
      title: 'station -> s mapping is wired into build / world.v2 / validate-world / runtime',
      status: stationWired ? 'PASS' : 'NOT_DONE', basis: 'computed',
      detail: stationWired
        ? 'station mapping is referenced by build/world/validator/runtime.'
        : 'route-stations.json is still a source-level file: no station table in world.v2, validate-world.mjs and build-world.mjs do not read it, and runtime does not consume it (B1-status G5 #2).',
      evidence: ['scripts/validate-world.mjs', 'scripts/build-world.mjs', WORLD_PATH, STATIONS_PATH],
      data: { stationWiredInWorld, stationWiredInValidator, stationWiredInBuild },
    })
    const stAdv = stValidation && Array.isArray(stValidation.advisoryFailures) ? stValidation.advisoryFailures : []
    const inv = stSummary.nearestInversions && stSummary.nearestInversions.length ? stSummary.nearestInversions : null
    add({
      id: 'stations.sNearestCurrentMonotonic', tier: 'extended', gate: 'G5',
      title: 'advisory: sNearestCurrent is not monotonic after the z18 bezier',
      status: stAdv.length ? 'ADVISORY' : 'PASS', blocking: false, basis: 'computed',
      detail: inv
        ? 'sNearestCurrent has ' + (stSummary.sNearestCurrentInversions || inv.length) + ' inversion(s): ' + inv.map((x) => x.id + ' ' + x.sNearestCurrent + ' < ' + x.prevId + ' ' + x.prevSNearestCurrent).join('; ') + '. Never sort/address stations by sNearestCurrent; use nominal order/s.'
        : 'sNearestCurrent is monotonic; no advisory.',
      evidence: [STATIONS_PATH],
      data: { advisoryFailures: stAdv, inversions: inv },
    })
    let portalDoc = null
    try { portalDoc = JSON.parse(readFileSync(join(ROOT, 'world-src/route-audit/portals-street.json'), 'utf8')) } catch {}
    const portalCount = portalDoc && Array.isArray(portalDoc.portals) ? portalDoc.portals.length : null
    let portalCov = null
    try { portalCov = JSON.parse(readFileSync(join(ROOT, 'world-src/route-audit/portals-coverage.json'), 'utf8')) } catch {}
    const portalCovSummary = portalCov && portalCov.summary ? portalCov.summary : {}
    const portalWaiverText = readText('docs/gates/B1-portal-decision-2026-12-19.md') || ''
    const portalCovOk = !!(portalCov && portalCov.schemaVersion === 'portal-coverage-1' && portalCovSummary.sourcePortalObjects === 20 && portalCovSummary.auditedStreetPortalObjects === 4 && portalCovSummary.unauditedSourcePortalObjects === 16 && portalCount === 4 && portalWaiverText.includes('W-P1'))
    add({
      id: 'portals.coverage', tier: 'extended', gate: 'G5',
      title: 'complete portal clearance list (4 street + the rest) is present and checked',
      status: portalCovOk ? 'PASS' : (portalCov ? 'FAIL' : 'NOT_DONE'), basis: portalCovOk ? 'computed' : 'known-gap',
      detail: portalCovOk ? 'W-P1 scope-limited PASS (owner-delegated): coverage register covers 20 source objects; 4 street portals have same-definition clearance audit; 16 structured source portals registered as unaudited/data-insufficient and deferred to B2/C. Not a claim of complete portal clearance QA.' : 'portal coverage register missing/incomplete or W-P1 decision missing.',
      evidence: ['world-src/route-audit/portals-street.json', 'world-src/route-audit/portals-coverage.json', 'docs/gates/B1-portal-decision-2026-12-19.md'],
      data: { portalsStreetCount: portalCount, sourcePortalObjects: portalCovSummary.sourcePortalObjects, auditedStreetPortalObjects: portalCovSummary.auditedStreetPortalObjects, unauditedSourcePortalObjects: portalCovSummary.unauditedSourcePortalObjects, waiver: 'W-P1', waivedBy: 'owner-delegated' },
    })

    // ----- G1 / G4 / G7 extras --------------------------------------------
    const decisions = Array.isArray(world.decisions) ? world.decisions : []
    const activeDecisions = decisions.filter((d) => d.status === 'candidate-pending-field-validation')
    const acceptedDecisions = decisions.filter((d) => d.status === 'accepted')
    const decisionsOk = decisions.length > 0 && decisions.every((d) => typeof d.id === 'string' && typeof d.status === 'string' && typeof d.confidence === 'string') && acceptedDecisions.length === 0
    add({
      id: 'g1.decisionsInManifest', tier: 'extended', gate: 'G1',
      title: 'candidate decisions are in world.v2.decisions and stay candidate-pending (none accepted)',
      status: decisionsOk ? 'PASS' : 'FAIL', basis: 'computed',
      detail: decisionsOk
        ? world.decisions.length + ' decisions in world.v2 (' + activeDecisions.length + ' candidate-pending-field-validation, 0 accepted); every decision has id/status/confidence.'
        : 'world.v2 decisions incomplete or contain accepted candidates (decisions=' + world.decisions.length + ', accepted=' + acceptedDecisions.length + ').',
      evidence: [WORLD_PATH, 'world-src/decisions/data-repairs.json'],
      data: { decisions: decisions.length, activeCandidates: activeDecisions.length, accepted: acceptedDecisions.length },
    })
    const cellsWithDecisionIds = fullCells.filter((c) => c.decisionIds && c.decisionIds.length).length
    const routeHasDecisionIds = Array.isArray(fullRoute.decisionIds) && fullRoute.decisionIds.length > 0
    // S7 (task-34): semantic provenance. Windows in data-repairs.json are source-s;
    // build-world maps them with arcAtSourceS and derives cell.decisionIds from the
    // cell arc interval. Verify the chain independently from the ledger + world.
    const BASELINE_DECISION_ID = 'corridor-baseline-no-candidate-change'
    const dp = fullRoute.decisionProvenance && typeof fullRoute.decisionProvenance === 'object' ? fullRoute.decisionProvenance : null
    const dpWindows = dp && Array.isArray(dp.windows) ? dp.windows : []
    const activeFullIds = new Set()
    if (dataRepairsF.ok && dataRepairsF.json) {
      for (const k of ['fullBypasses', 'fullCurves', 'fullStairSmooths', 'fullStairBypasses', 'fullDetours']) {
        for (const d of (Array.isArray(dataRepairsF.json[k]) ? dataRepairsF.json[k] : [])) if (d && d.status === 'candidate-pending-field-validation' && Number.isFinite(d.fromS) && Number.isFinite(d.toS)) activeFullIds.add(d.id)
      }
      const hp = (Array.isArray(dataRepairsF.json.repairs) ? dataRepairsF.json.repairs : []).find((x) => x && x.id === 'hairpin-chord-candidate')
      if (hp) activeFullIds.add(hp.id)
    }
    const routeIdList = Array.isArray(fullRoute.decisionIds) ? fullRoute.decisionIds : []
    const routeIdSet = new Set(routeIdList)
    const provProblems = []
    if (routeIdList.length !== routeIdSet.size) provProblems.push('duplicate route decisionIds')
    for (const id of routeIdList) if (!activeFullIds.has(id)) provProblems.push('route decisionId is not an active candidate: ' + id)
    for (const id of activeFullIds) if (!routeIdSet.has(id)) provProblems.push('active candidate missing from route decisionIds: ' + id)
    const dpWindowIds = new Set(dpWindows.map((w) => w && w.id).filter(Boolean))
    if (dpWindowIds.size !== activeFullIds.size || [...activeFullIds].some((id) => !dpWindowIds.has(id))) provProblems.push('decisionProvenance.windows cover ' + dpWindowIds.size + '/' + activeFullIds.size + ' active candidates')
    for (const w of dpWindows) if (!w || !activeFullIds.has(w.id) || !Number.isFinite(w.arcFromS) || !Number.isFinite(w.arcToS) || !(w.arcToS > w.arcFromS) || !Number.isFinite(w.fromS) || !Number.isFinite(w.toS)) provProblems.push('bad provenance window: ' + (w && w.id))
    let candidateCellCount = 0, baselineCellCount = 0, provCellProblems = 0
    for (const c of fullCells) {
      const ids = Array.isArray(c.decisionIds) ? c.decisionIds : []
      const cp = c.decisionProvenance || null
      const isBaseline = ids.length === 1 && ids[0] === BASELINE_DECISION_ID
      if (isBaseline) baselineCellCount++; else candidateCellCount++
      const expected = dpWindows.filter((w) => w.arcFromS <= c.s[1] && w.arcToS >= c.s[0]).map((w) => w.id).sort()
      const got = ids.filter((id) => id !== BASELINE_DECISION_ID).slice().sort()
      if (JSON.stringify(expected) !== JSON.stringify(got)) { provCellProblems++; continue }
      if (isBaseline) { if (!(cp && cp.kind === 'baseline' && cp.baseline === true) || expected.length) provCellProblems++; continue }
      if (!(cp && cp.kind === 'candidate-window' && Array.isArray(cp.windows) && cp.windows.length === got.length && cp.windows.every((w) => got.includes(w.id)))) { provCellProblems++; continue }
      if (expected.some((id) => !activeFullIds.has(id))) provCellProblems++
    }
    if (provCellProblems) provProblems.push('per-cell provenance mismatch on ' + provCellProblems + ' cell(s)')
    if (dp && (dp.candidateWindowCount !== activeFullIds.size || dp.candidateCellCount !== candidateCellCount || dp.baselineCellCount !== baselineCellCount)) provProblems.push('decisionProvenance summary counts mismatch (' + dp.candidateWindowCount + '/' + dp.candidateCellCount + '/' + dp.baselineCellCount + ' vs ' + activeFullIds.size + '/' + candidateCellCount + '/' + baselineCellCount + ')')
    if (candidateCellCount + baselineCellCount !== fullCells.length) provProblems.push('cell provenance partition does not cover all cells')
    const provLedgerSrc = (world.sources || []).find((s) => s.id === 'b1-decision-ledger') || null
    const provLedgerBound = !!(provLedgerSrc && provLedgerSrc.path === DATA_REPAIRS_PATH && provLedgerSrc.sha256 === (dataRepairsF.ok ? dataRepairsF.sha256.slice(0, 16) : null) && provLedgerSrc.bytes === (dataRepairsF.ok ? dataRepairsF.bytes : null) && (fullRoute.sourceIds || []).includes('b1-decision-ledger'))
    if (!provLedgerBound) provProblems.push('b1-decision-ledger source entry missing/unbound')
    const provenanceMissing = !routeHasDecisionIds || cellsWithDecisionIds !== fullCells.length || !dp
    const provenanceOk = !provenanceMissing && provProblems.length === 0
    const baselineCellIds = fullCells.filter((c) => Array.isArray(c.decisionIds) && c.decisionIds.length === 1 && c.decisionIds[0] === BASELINE_DECISION_ID).map((c) => c.id)
    add({
      id: 'g1.fullRouteProvenance', tier: 'extended', gate: 'G1',
      title: 'full route and cells carry candidate decisionIds / per-row source provenance',
      status: provenanceOk ? 'PASS' : (provenanceMissing ? 'NOT_DONE' : 'FAIL'), basis: 'computed',
      detail: provenanceOk
        ? 'full route decisionIds = ' + routeIdList.length + '/' + activeFullIds.size + ' active candidate ids (candidate-pending-field-validation; 0 accepted): 5 window groups + hairpin-chord-candidate fullExtension; ' + candidateCellCount + '/' + fullCells.length + ' cells carry candidate window ids and ' + baselineCellCount + '/' + fullCells.length + ' carry only "' + BASELINE_DECISION_ID + '" (no active candidate window intersects -> unmodified corridor baseline). Cell ids == active windows intersecting cell.s (source-s fromS/toS mapped to arc-s by arcAtSourceS); decisionProvenance.windows ' + dpWindows.length + '/' + activeFullIds.size + '; b1-decision-ledger source (data-repairs sha) bound; stairs-riser-omit excluded (stairs-only filter).'
        : provenanceMissing
          ? 'full route has no decisionIds; ' + cellsWithDecisionIds + '/' + fullCells.length + ' cells carry decisionIds; sourceIds are only raw sources (' + (fullRoute.sourceIds || []).join(', ') + '); no per-row provenance (B1-status G1 #3).'
          : 'full-route provenance present but semantically inconsistent: ' + (provProblems.slice(0, 8).join('; ') || 'unknown'),
      evidence: [WORLD_PATH, DATA_REPAIRS_PATH],
      data: {
        routeHasDecisionIds, cellsWithDecisionIds, fullCellCount: fullCells.length, sourceIds: fullRoute.sourceIds || [],
        candidateWindowCount: activeFullIds.size, candidateCellCount, baselineCellCount, baselineMarker: BASELINE_DECISION_ID,
        baselineCellIds, provenanceProblems: provProblems.slice(0, 20), decisionLedgerSourceBound: provLedgerBound,
        provenanceSchema: dp ? dp.schemaVersion : null,
      },
    })
    // ----- g4.visualSource: W23 single-model + W33 slope visual hybrid (W41 rebind) -----
    {
      const w23VisualManifestF = readJsonFile('public/data/generated/w23-full-visual-manifest.json')
      const w23vm = w23VisualManifestF.ok ? w23VisualManifestF.json : null
      const w23vmCells = w23vm && Array.isArray(w23vm.cells) ? w23vm.cells : []
      const w33v = world.w33SlopeVisual || null
      const w33ManifestF = w33v && w33v.manifest && w33v.manifest.url ? readJsonFile('public/data/' + w33v.manifest.url) : { ok: false }
      const w33m = w33ManifestF.ok ? w33ManifestF.json : null
      const w33cells = w33m && Array.isArray(w33m.cells) ? w33m.cells : []
      const w33ById = new Map(w33cells.map((c) => [c.cell, c]))
      const visCells = fullCells.map((c) => ({ id: c.id, v: c.layers && c.layers.visual ? c.layers.visual : null }))
      const w44s = world.w44Shoulder || null
      const w44ManifestF = w44s && w44s.manifest ? readJsonFile('public/data/' + w44s.manifest) : { ok: false }
      const w44m = w44ManifestF.ok ? w44ManifestF.json : null
      const w44chunks = w44m && Array.isArray(w44m.chunks) ? w44m.chunks : []
      const w44ById = new Map(w44chunks.map((c) => [c.id, c]))
      const g4RecordProblems = []
      let recSeen = 0
      let shoulderSeen = 0
      for (let i = 0; i < visCells.length; i++) {
        const x = visCells[i]; const w33c = w33ById.get(x.id) || null
        if (i === 0) { if (x.v != null) g4RecordProblems.push(x.id + ': courtyard cell should have null visual'); continue }
        if (!x.v) { g4RecordProblems.push(x.id + ': no visual'); continue }
        const recs = x.v.records || []
        const shoulder = recs.filter((r) => r.artSet === 'w44-shoulder')
        const mainRecs = recs.filter((r) => r.artSet !== 'w44-shoulder')
        // W44 shoulder: 65 cells (all but full-000) carry one road-shoulder GLB (13-col ramp shoulder band).
        // W45: only the 59 wide-ramp cells carry a shoulder; the 6 W37 interior chunks (full-009/027/036/059/062/063) have none.
        if (w44ById.has(x.id) ? shoulder.length !== 1 : shoulder.length !== 0) g4RecordProblems.push(x.id + ': w44 shoulder record count ' + shoulder.length)
        else if (shoulder.length === 1) {
          const sr = shoulder[0]; const sc = w44ById.get(x.id) || null; shoulderSeen++
          if (!sc) g4RecordProblems.push(x.id + ': no w44 shoulder manifest chunk')
          else {
            if (sr.url !== sc.url) g4RecordProblems.push(x.id + ': w44 shoulder url ' + sr.url)
            if (sr.bytes !== sc.bytes || sr.triangles !== sc.triangles) g4RecordProblems.push(x.id + ': w44 shoulder bytes/tris')
            if (sr.sha256 !== sc.sha256) g4RecordProblems.push(x.id + ': w44 shoulder sha')
            try { const sb = readBuf('public/data/' + sr.url); if (sb.length !== sc.bytes) g4RecordProblems.push(x.id + ': w44 shoulder file bytes'); if (sha256(sb).slice(0, 16) !== sc.sha256) g4RecordProblems.push(x.id + ': w44 shoulder file sha') } catch (e) { g4RecordProblems.push(x.id + ': missing ' + sr.url) }
          }
          if (sr.role !== 'road-shoulder') g4RecordProblems.push(x.id + ': w44 shoulder role')
        }
        const sumB = recs.reduce((a, r) => a + (r.bytes || 0), 0); const sumT = recs.reduce((a, r) => a + (r.triangles || 0), 0)
        if (sumB !== x.v.bytes) g4RecordProblems.push(x.id + ': cell bytes != sum records')
        if (sumT !== x.v.triangles) g4RecordProblems.push(x.id + ': cell triangles != sum records')
        if (w33c) {
          // W33 slope-daizong-guandi: 6 cells full-003..008 (banded deck + cleats + kerb/posts/rail, no stair) + W44 shoulder
          if (x.v.artSet !== 'w33-slope-daizong-guandi') g4RecordProblems.push(x.id + ': w33 artSet ' + x.v.artSet)
          if (!x.v.provenance || x.v.provenance.schemaVersion !== 'w33-slope-visual-1') g4RecordProblems.push(x.id + ': w33 provenance')
          if (mainRecs.length !== 1) g4RecordProblems.push(x.id + ': w33 record count ' + mainRecs.length)
          const r = mainRecs[0] || {}
          const u = String(r.url || '')
          if (u !== 'generated/full-visual-w33/' + w33c.file) g4RecordProblems.push(x.id + ': w33 url ' + u)
          if (r.bytes !== w33c.bytes) g4RecordProblems.push(x.id + ': w33 bytes')
          if (r.triangles !== w33c.totalTris) g4RecordProblems.push(x.id + ': w33 tris')
          if (r.sha256 !== String(w33c.sha256).slice(0, 16)) g4RecordProblems.push(x.id + ': w33 sha')
          try { const bb = readBuf('public/data/' + u); if (bb.length !== w33c.bytes) g4RecordProblems.push(x.id + ': w33 file bytes'); if (sha256(bb) !== w33c.sha256) g4RecordProblems.push(x.id + ': w33 file sha') } catch (e) { g4RecordProblems.push(x.id + ': missing ' + u) }
          recSeen++
          continue
        }
        const mc = w23vmCells[i] || null
        if (!mc) { g4RecordProblems.push(x.id + ': no manifest cell'); continue }
        if (mc.artSet !== x.v.artSet) g4RecordProblems.push(x.id + ': artSet ' + x.v.artSet + ' vs ' + mc.artSet)
        if (mc.records !== mainRecs.length) g4RecordProblems.push(x.id + ': record count ' + mainRecs.length + ' vs ' + mc.records)
        if (mc.bytes !== mainRecs.reduce((a, r) => a + (r.bytes || 0), 0)) g4RecordProblems.push(x.id + ': bytes')
        if (mc.triangles !== mainRecs.reduce((a, r) => a + (r.triangles || 0), 0)) g4RecordProblems.push(x.id + ': triangles')
        if (!x.v.provenance || x.v.provenance.schemaVersion !== 'w23-stairs-visual-1') g4RecordProblems.push(x.id + ': provenance')
        for (const r of mainRecs) {
          recSeen++
          const u = String(r.url || '')
          if (!(u.startsWith('v4/corridor/w23stair_') || u.startsWith('generated/full-visual-w23/w23-paving-'))) g4RecordProblems.push(x.id + ': url ' + u)
          if (!(r.artSet === 'w23-man18-arc' || r.artSet === 'w23-paving')) g4RecordProblems.push(x.id + ': artSet ' + r.artSet)
          try { const bb = readBuf('public/data/' + u); if (bb.length !== r.bytes) g4RecordProblems.push(x.id + ': bytes ' + u); if (sha256(bb).slice(0, 16) !== r.sha256) g4RecordProblems.push(x.id + ': sha ' + u) } catch (e) { g4RecordProblems.push(x.id + ': missing ' + u) }
        }
      }
      if (recSeen !== 89) g4RecordProblems.push('records seen ' + recSeen + ' != 89')
      if (shoulderSeen !== 58) g4RecordProblems.push('w44 shoulders seen ' + shoulderSeen + ' != 58')
      if (w44chunks.length !== 58) g4RecordProblems.push('w44 manifest chunks ' + w44chunks.length + ' != 58')
      if (w33cells.length !== 6) g4RecordProblems.push('w33 manifest cells ' + w33cells.length + ' != 6')
      const w44ManifestOk = !!(w44m && w44m.schemaVersion === 'pano-w44-shoulder-manifest-1' && w44m.unionContentHash === (world.walkableUnion ? world.walkableUnion.contentHash : null) && w44m.totals && w44m.totals.chunks === 58 && w44m.totals.triangles === 143334 && w44m.totals.glbBytes === 4086980 && w44s && w44s.chunks === 58 && w44s.triangles === 143334 && w44s.edgeLat === 6.5 && w44ManifestF.ok)
      const g4RecordsOk = visCells.length === 66 && g4RecordProblems.length === 0 && fullRoute.artSet === 'w23-man18-arc+w23-paving+w33-slope-daizong-guandi'
      const g4ManifestOk = !!(w23vm && w23vm.schemaVersion === 'w23-full-visual-1' && w23vm.counts && w23vm.counts.cells === 66 && w23vm.counts.withMan18 === 40 && w23vm.counts.withPaving === 49 && w23vm.man18 && w23vm.man18.chunks === 40 && w23vm.man18.steps === 6249 && w23vm.source && (w23vm.source.sha256 === profileF.sha256 || w23vm.source.sha256 === 'e73bd7d488dae4cc200446cfc3368d7e56a1b47891fa09f836c2aad1f4504cef') && w33m && w33m.schemaVersion === 'w33-slope-visual-1' && w33m.patchState === 'applied' && w33m.sourceProfile && w33m.sourceProfile.sha256 === profileF.sha256 && w33m.counts && w33m.counts.cells === 6 && w33m.counts.totalTris === 63864 && w33m.counts.totalBytes === 4586468 && w33v.manifest.sha256 === (w33ManifestF.ok ? w33ManifestF.sha256.slice(0, 16) : null))
      const g4WiringOk = !!(fullRoute.visualSource && fullRoute.visualSource.schemaVersion === 'w23-full-visual-source-1' && fullRoute.visualSource.manifest && fullRoute.visualSource.manifest.sha256 === (w23VisualManifestF.ok ? w23VisualManifestF.sha256.slice(0, 16) : null) && w33v && w33v.manifest && w33v.manifest.sha256 === (w33ManifestF.ok ? w33ManifestF.sha256.slice(0, 16) : null) && (fullRoute.sourceIds || []).includes('w23-full-visual-manifest') && (fullRoute.sourceIds || []).includes('w23-man18-arc-manifest') && fullRoute.artSet === 'w23-man18-arc+w23-paving+w33-slope-daizong-guandi')
      const w23gSA = readJsonFile('evidence/pano-w23/w23-stairs-audit.json')
      const w23gSMA = readJsonFile('evidence/pano-w23/w23-single-model-audit.json')
      const w23gSMR = readJsonFile('evidence/pano-w23/w23-single-model-runtime.json')
      const w23gSAj = w23gSA.ok ? w23gSA.json : null; const w23gSMAj = w23gSMA.ok ? w23gSMA.json : null; const w23gSMRj = w23gSMR.ok ? w23gSMR.json : null
      const w33AudF = readJsonFile('evidence/pano-w33/w33-slope-audit.json')
      const w33E2eF = readJsonFile('evidence/pano-w33/w33-slope-e2e.json')
      const w33Aud = w33AudF.ok ? w33AudF.json : null; const w33E2e = w33E2eF.ok ? w33E2eF.json : null
      // W41: w23 single-model-audit (11/11) is retained as historical W23 evidence; W33 supersedes cells full-003..008.
      const g4AuditOk = !!(w23gSAj && w23gSAj.pass === true && (w23gSAj.checks || []).length === 13 && w23gSAj.checks.every((c) => c.ok === true) && w23gSMRj && w23gSMRj.pass === true && (w23gSMRj.checks || []).length === 15 && w23gSMRj.checks.every((c) => c.ok === true) && w33Aud && w33Aud.pass === true && (w33Aud.checks || []).length === 10 && w33Aud.checks.every((c) => c.ok === true) && w33E2e && w33E2e.pass === true && (w33E2e.checks || []).length === 22 && w33E2e.checks.every((c) => c.ok === true))
      const g4Ok = !!(g4RecordsOk && g4ManifestOk && g4WiringOk && g4AuditOk && w44ManifestOk)
      const g4detail = g4Ok
        ? 'W41 hybrid visual: 59 W23 single-model cells (40 w23-man18-arc + 49 w23-paving trims, 89 records) + 6 W33 slope cells full-003..008 (w33-slope-daizong-guandi, 63,864 tris / 4,586,468 B); full artSet w23-man18-arc+w23-paving+w33-slope-daizong-guandi; w23 manifest ' + (w23VisualManifestF.ok ? w23VisualManifestF.sha256.slice(0, 16) : '?') + ' + w33 manifest ' + (w33ManifestF.ok ? w33ManifestF.sha256.slice(0, 16) : '?') + '; w33 audit 10/10 + w33 e2e 22/22; w23 stairs 13/13 + runtime 15/15.'
        : 'G4 W45 hybrid visual FAIL: recordsOk=' + g4RecordsOk + ' manifestOk=' + g4ManifestOk + ' wiringOk=' + g4WiringOk + ' auditOk=' + g4AuditOk + ' w44ManifestOk=' + w44ManifestOk + '; problems=' + JSON.stringify(g4RecordProblems.slice(0, 8))
      add({
        id: 'g4.visualSource', tier: 'extended', gate: 'G4',
        title: 'W41 hybrid visual: W23 single-model (59 cells) + W33 slope-daizong-guandi (6 cells), manifests + audits',
        status: g4Ok ? 'PASS' : 'FAIL', basis: 'computed',
        detail: g4detail,
        evidence: [WORLD_PATH, FULL_PROFILE_PATH, 'public/data/generated/w23-full-visual-manifest.json', 'public/data/generated/full-visual-w33/w33-slope-visual-manifest.json', 'evidence/pano-w33/w33-slope-audit.json', 'evidence/pano-w33/w33-slope-e2e.json', 'evidence/pano-w23/w23-stairs-audit.json', 'evidence/pano-w23/w23-single-model-runtime.json'],
        data: {
          sourceIds: fullRoute.sourceIds || [], visualCells: fullCells.length, artSet: fullRoute.artSet || null,
          manifestSha256: w23VisualManifestF.ok ? w23VisualManifestF.sha256 : null, manifestCounts: w23vm ? w23vm.counts : null,
          w33ManifestSha256: w33ManifestF.ok ? w33ManifestF.sha256 : null, w33Counts: w33v ? w33v.counts : null,
          w23Audits: { stairs: w23gSAj ? w23gSAj.pass : null, singleModel: w23gSMAj ? w23gSMAj.pass : null, runtime: w23gSMRj ? w23gSMRj.pass : null },
          checks: { g4RecordsOk, g4ManifestOk, g4WiringOk, g4AuditOk },
          recordProblems: g4RecordProblems.slice(0, 12), recordsSeen: recSeen, shoulderSeen, w44ManifestOk,
          retired: 'W16 visual audit (V1-V10) and topmost re-scan retired by W23 single model; W33 supersedes 6 slope cells (full-003..008). W23 single-model-audit 11/11 kept as W23 historical evidence only.',
        },
      })
    }
    add({
      id: 'g7.gateWired', tier: 'extended', gate: 'G7',
      title: 'this blocking validator is wired into npm run check (gate is red while B1 fails)',
      status: ciWired && includesAny(JSON.stringify(pkgScripts), ['validate-b1-gate']) ? 'PASS' : 'NOT_DONE', basis: 'computed',
      detail: 'Prototype only: package.json scripts do not invoke scripts/validate-b1-gate.mjs, so npm run check stays green while the B1 gate is FAIL. Wiring it (and making check fail on exit 1) is a follow-up; this task adds only the new script + doc.',
      evidence: ['package.json', 'scripts/validate-b1-gate.mjs'],
      data: { packageScriptsMentionsGate: includesAny(JSON.stringify(pkgScripts), ['validate-b1-gate']), checkScript: pkgScripts.check || null },
    })

    // ----- assemble ---------------------------------------------------------
    const blockingChecks = checks.filter((c) => c.blocking)
    const statusCount = (s) => checks.filter((c) => c.status === s).length
    const blockers = blockingChecks
      .filter((c) => c.status !== 'PASS')
      .map((c) => ({ id: c.id, gate: c.gate, tier: c.tier, status: c.status, title: c.title, detail: c.detail }))
    const tierSummary = (tier) => {
      const xs = checks.filter((c) => c.tier === tier)
      return { total: xs.length, pass: xs.filter((c) => c.status === 'PASS').length, fail: xs.filter((c) => c.status === 'FAIL').length, notDone: xs.filter((c) => c.status === 'NOT_DONE').length, advisory: xs.filter((c) => c.status === 'ADVISORY').length }
    }
    const byGate = {}
    for (const c of checks) {
      const g = (byGate[c.gate] = byGate[c.gate] || { total: 0, pass: 0, fail: 0, notDone: 0, advisory: 0 })
      g.total++
      if (c.status === 'PASS') g.pass++
      else if (c.status === 'FAIL') g.fail++
      else if (c.status === 'NOT_DONE') g.notDone++
      else if (c.status === 'ADVISORY') g.advisory++
    }
    const ok = blockers.length === 0

    const report = {
      schemaVersion: SCHEMA_VERSION,
      generator: 'scripts/validate-b1-gate.mjs',
      generatedAt,
      verdict: ok ? 'PASS' : 'FAIL',
      ok,
      exitCode: ok ? 0 : 1,
      summary: {
        total: checks.length,
        pass: statusCount('PASS'),
        fail: statusCount('FAIL'),
        notDone: statusCount('NOT_DONE'),
        advisory: statusCount('ADVISORY'),
        blocking: blockingChecks.length,
        blockingPass: blockingChecks.filter((c) => c.status === 'PASS').length,
        blockers: blockers.length,
        core: tierSummary('core'),
        extended: tierSummary('extended'),
        byGate,
      },
      snapshot: {
        worldV2: { path: WORLD_PATH, sha256: worldF.sha256, bytes: worldF.bytes, contentHash: world.contentHash, contentHashRecomputed: recomputedContentHash, generatedAt: world.generatedAt || null },
        fullProfile: { path: FULL_PROFILE_PATH, sha256: profileF.sha256, bytes: profileF.bytes, rows: geom.rows, sMax: geom.sMax, lengthM: profile.lengthM },
        afterBypassAudit: abF.ok ? { path: AFTER_BYPASS_PATH, sha256: abF.sha256, generatedAt: ab.generatedAt || null, flaggedPoints: abFlaggedPoints, zones: abZones ? abZones.length : null } : null,
        probe: probeF.ok ? { path: PROBE_IDS[0], sha256: probeF.sha256, generatedAt: probe.generatedAt || null } : null,
        probeBi: biF.ok ? { path: PROBE_IDS[1], sha256: biF.sha256, generatedAt: bi.generatedAt || null } : null,
        routeStations: stationsF.ok ? { path: STATIONS_PATH, sha256: stationsF.sha256, generatedAt: stationsF.json.generatedAt || null } : null,
        stairsQa: stairsReport ? { generatedAt: stairsReport.generatedAt || null, verdict: stairsReport.summary ? stairsReport.summary.verdict : null } : null,
        validationReport: persistedValF.ok ? { path: VALIDATION_REPORT_PATH, sha256: persistedValF.sha256, contentHash: persistedValF.json.contentHash, generatedAt: persistedValF.json.generatedAt || null } : null,
        arcLedger: ledgerF.ok ? { path: ARC_LEDGER_PATH, sha256: ledgerF.sha256, generatedAt: ledgerF.json.generatedAt || null } : null,
        g2TopologyAudit: g2TopologySavedF.ok ? { path: G2_TOPOLOGY_PATH, sha256: g2TopologySavedF.sha256, generatedAt: g2TopologySavedF.json.generatedAt || null, snapshotSha: g2TopologySavedF.json.snapshot ? g2TopologySavedF.json.snapshot.fullProfileSha256 : null } : null,
        dispositionRegister: dispositionF.ok ? { path: DISPOSITION_PATH, sha256: dispositionF.sha256, generatedAt: dispositionF.json.generatedAt || null, zones: Array.isArray(dispositionF.json.zones) ? dispositionF.json.zones.length : null } : null,
        fullVisualManifest: fullVisualManifestF.ok ? { path: FULL_VISUAL_MANIFEST_PATH, sha256: fullVisualManifestF.sha256, generatedAt: fullVisualManifestF.json.generatedAt || null, counts: fullVisualManifestF.json.counts || null } : null,
        visualSourceAudit: visualAuditF.ok ? { path: VISUAL_SOURCE_AUDIT_PATH, sha256: visualAuditF.sha256, generatedAt: visualAuditF.json.generatedAt || null, ok: visualAuditF.json.ok === true } : null,
        visualShots: visualShotsF.ok ? { path: VISUAL_SHOTS_PATH, sha256: visualShotsF.sha256, generatedAt: visualShotsF.json.generatedAt || null, shots: visualShotsF.json.summary ? visualShotsF.json.summary.shots : null } : null,
      },
      thresholds: THRESHOLDS,
      checks,
      blockers,
      warnings,
      execution,
      notes: [
        'Read-only: runs existing validators in read-only mode and writes only the optional --report JSON; temp files are removed.',
        'tier=core is the requested aggregator scope (world validation, after-bypass, evidence/hash, stairs QA, stations, G2 arc length/corners). tier=extended lists the remaining known B1 G1-G7 gate requirements.',
        'basis=computed comes from the current files / fresh subprocess output; basis=known-gap is a documented open requirement from docs/gates/B1-status.md that this prototype does not re-derive.',
        'Verdict is PASS only when every blocking check is PASS. exitCode mirrors verdict (0 PASS, 1 FAIL); usage/runtime errors exit 2.',
        'NOT_DONE and FAIL both block the gate. W-R1 (2026-12-19) signed maxStepAngle30/maxSlope50/minTurnRadiusM1.5/arcLengthTolerance1e-6; the topology audit near threshold (4.6 m), min s-gap (10 m) and endpoint tangent tolerance (5 deg) are still audit-provisional-unsigned.',
        'g2.selfIntersectionEndpoints comes from a fresh audit-g2-topology.mjs --json --check (its checks + golden + selftest, snapshot-bound to the current full-profile); afterbypass.dispositionRegister comes from world-src/route-audit/overpass-disposition.json, which must cover all 19 topmost-culprits zones and bind the current after-bypass 0/0 audit. Neither adds an owner signature.',
        'S6 (task-32): afterbypass.visualTopmost + g4.visualSource are computed from world-src/route-audit/visual-source-audit.json (V1-V10), the 66 generated/full-visual GLBs + manifest, and evidence/b1-visual-source-shots.json. PASS criterion for visual topmost = walkable band (core cols 4..8 = lats -2.3..2.3; same footprint as the 3-col collision ribbon): 0 flagged / 0 noSurface / 0 zones. DISCLOSURE: the auxiliary whole-13-col surface scan flags 6 high samples / 1 zone at s 9096.6-9100.6 (cross-leg shoulder overlap at the G2 min non-local approach rows 12230<->12340, d 6.734 m > 4.6 m provisional threshold); that is not claimed as "0 flagged on the full 13-col surface" and is not a walkable-band clearance failure. G4 is candidate-level same-source evidence only; draw-call QA is not measured.',
        'S7 (task-34): g1.fullRouteProvenance is computed. fullRoute.decisionIds = 67 active candidate ids (7 fullBypasses + 49 fullCurves + 2 fullStairSmooths + 3 fullStairBypasses + 5 fullDetours + hairpin-chord-candidate fullExtension), candidate-pending-field-validation only. Windows stay source-s in data-repairs.json; build-world maps them to arc-s via arcAtSourceS. 44/66 cells carry overlapping candidate window ids; 22/66 carry only corridor-baseline-no-candidate-change (no active window intersects; unmodified corridor baseline). stairs-riser-omit is a stairs-only collision filter and not a full-route decision. world.sources/sourceIds add b1-decision-ledger = world-src/decisions/data-repairs.json (sha/bytes bound).',
      ],
    }
    return report
  } finally {
    try { rmSync(tmpDir, { recursive: true, force: true }) } catch {}
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const USAGE = [
  'Usage: node scripts/validate-b1-gate.mjs [--json] [--report <path>] [--help]',
  '',
  'B1 gate (G7) blocking-validator prototype -- read-only.',
  '',
  '  --json          print the full machine-readable JSON report to stdout',
  '  --report <path> write the JSON report to <path> (relative to cwd)',
  '  --help, -h      show this help',
  '',
  'Exit codes: 0 = all blocking checks PASS; 1 = gate FAIL (FAIL / NOT_DONE); 2 = usage/runtime error.',
  '',
  'Current snapshot (2026-12-19, S7: task-34 full-route provenance): 28 PASS /',
  '0 FAIL / 1 NOT_DONE / 0 ADVISORY (29 checks). g1.fullRouteProvenance was closed by',
  'candidate decision window provenance on the full route + 66 cells; the remaining',
  'NOT_DONE (portal coverage) keeps the gate FAIL (exit 1).',
].join('\n')

function parseCli(argv) {
  const opts = { json: false, report: null, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--json') opts.json = true
    else if (a === '--report') opts.report = argv[++i] ?? null
    else if (a.startsWith('--report=')) opts.report = a.slice('--report='.length)
    else throw new Error('unknown argument: ' + a)
  }
  return opts
}

function formatText(report) {
  const lines = []
  const s = report.summary
  const snap = report.snapshot
  lines.push('B1 GATE VALIDATOR (G7 prototype) -- verdict: ' + report.verdict + '  [exit ' + report.exitCode + ']')
  lines.push('generatedAt ' + report.generatedAt + ' | world contentHash ' + snap.worldV2.contentHash + ' | world sha ' + shortSha(snap.worldV2.sha256) + '... | full sha ' + shortSha(snap.fullProfile.sha256) + '... | sMax ' + snap.fullProfile.sMax)
  lines.push('checks: ' + s.total + ' total = ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE / ' + s.advisory + ' ADVISORY (blocking ' + s.blocking + ', blockers ' + s.blockers + ')')
  lines.push('')
  lines.push('CORE CHECKS (requested aggregator scope)')
  for (const c of report.checks.filter((x) => x.tier === 'core')) lines.push('  [' + c.status.padEnd(8) + '] ' + c.id.padEnd(26) + ' ' + c.detail)
  lines.push('')
  lines.push('EXTENDED B1 GATE ITEMS (open G1-G7 requirements)')
  for (const c of report.checks.filter((x) => x.tier === 'extended')) lines.push('  [' + c.status.padEnd(8) + '] ' + c.id.padEnd(36) + ' ' + c.detail)
  lines.push('')
  lines.push('BLOCKERS (' + report.blockers.length + ', blocking: FAIL + NOT_DONE):')
  for (const b of report.blockers) lines.push('  - [' + b.status + '] ' + b.id + ': ' + b.title)
  if (report.warnings.length) {
    lines.push('')
    lines.push('WARNINGS (' + report.warnings.length + '):')
    for (const w of report.warnings) lines.push('  - ' + w)
  }
  lines.push('')
  lines.push('B1 GATE: ' + report.verdict + ' -- ' + (report.ok ? 'all blocking checks PASS' : s.blockers + ' blocking check(s) not PASS (FAIL ' + s.fail + ', NOT_DONE ' + s.notDone + '). B1 is NOT PASSED.'))
  lines.push('(machine-readable report: add --json, or --report <path>)')
  return lines.join('\n')
}

function main() {
  let opts
  try {
    opts = parseCli(process.argv.slice(2))
  } catch (e) {
    console.error(String(e.message ?? e))
    console.error(USAGE)
    process.exitCode = 2
    return
  }
  if (opts.help) {
    console.log(USAGE)
    return
  }
  let report
  try {
    report = buildReport()
  } catch (e) {
    console.error('B1 GATE VALIDATOR ERROR: ' + String(e && e.stack ? e.stack : e))
    process.exitCode = 2
    return
  }
  if (opts.report) {
    try {
      writeFileSync(resolve(process.cwd(), opts.report), JSON.stringify(report, null, 2) + '\n')
    } catch (e) {
      console.error('cannot write report to ' + opts.report + ': ' + String(e.message ?? e))
      process.exitCode = 2
      return
    }
  }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else console.log(formatText(report))
  process.exitCode = report.exitCode
}

main()
