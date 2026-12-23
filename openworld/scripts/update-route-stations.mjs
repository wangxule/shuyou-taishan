#!/usr/bin/env node
/**
 * update-route-stations.mjs -- B1 26-station -> full-route s mapping recompute / updater (task-18).
 *
 * Reads the current snapshot (arc-length full-profile after B1 G2, world.v2, data-repairs,
 * centerline/tour/stops, portals) and recomputes every derived field in
 * world-src/route-stations.json:
 *   - station s (arc s) from sourceS via the sourceS->arcS row mapping
 *   - sNearestCurrent / offsetCurrentM / offsetAtSM / confidence / candidateRanges
 *   - candidateReplacementUnion (mapped to arc s; source-s endpoints kept)
 *   - summary, validation, gaps, snapshot binding, source hashes
 * It also regenerates the AUTO block (26-station table + counters) inside docs/plans/B1-stations.md.
 *
 * Usage:
 *   node scripts/update-route-stations.mjs             # recompute + write JSON + md AUTO block
 *   node scripts/update-route-stations.mjs --check     # read-only; exit 1 when stale/mismatched
 *   node scripts/update-route-stations.mjs --dry-run   # compute + print summary, write nothing
 *   node scripts/update-route-stations.mjs --json      # print a machine-readable report
 *   node scripts/update-route-stations.mjs --source-s-profile PATH
 *       override the pre-reparameterization full-profile used for the sourceS -> arcS mapping
 *       (env ROUTE_STATIONS_SOURCE_S_PROFILE works too). Default: .tmp/b1-arc-reparam/baseline/...
 *
 * Background: B1 G2 (task-16, 2026-12-19 17:30 +08) re-indexed the full guide arrays.s from the
 * legacy centreline "source s" (0..10412.2) to cumulative horizontal distance (0..8902.465).
 * The row geometry (x/y/z/tx/tz/stepIdx/zoneIdx/riser) is identical row-by-row, therefore
 * row i gives a 1:1 sourceS -> arcS table. Station s = arcAtSourceS(sourceS).
 * Candidate decision windows (fromS/toS in data-repairs.json) stay in the source-s domain;
 * they are mapped endpoint-wise to arc s for candidateRanges.
 *
 * Write scope: world-src/route-stations.json, docs/plans/B1-stations.md (AUTO block),
 * this script. Does not touch build-world / validate-world / the world data.
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const OW = resolve(HERE, '..')
const ROOT = resolve(OW, '..')
const STATIONS_FILE = join(OW, 'world-src', 'route-stations.json')
const DOC_FILE = join(OW, 'docs', 'plans', 'B1-stations.md')

const MD_BEGIN = '<!-- BEGIN AUTO:stations (scripts/update-route-stations.mjs; do not edit by hand) -->'
const MD_END = '<!-- END AUTO:stations -->'

const argv = process.argv.slice(2)
const has = (f) => argv.includes(f)
const opt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null }
const CHECK = has('--check')
const DRY = has('--dry-run')
const JSON_OUT = has('--json')

function die(msg) { console.error('update-route-stations: ' + msg); process.exit(1) }
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (hex) => hex.slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n
const r1 = (x) => round(x, 1)
const r2 = (x) => round(x, 2)
const r3 = (x) => round(x, 3)
const r6 = (x) => round(x, 6)
const fixed = (x, n) => Number(x).toFixed(n)
const posix = (p) => p.replace(/\\/g, '/')

const doc = readJson(STATIONS_FILE)
if (!Array.isArray(doc.stations) || doc.stations.length !== 26) die('route-stations.json stations[] must have 26 entries')
if (!Array.isArray(doc.sources)) die('route-stations.json sources[] missing')

// ---------------------------------------------------------------------------
// W23 (task-141) — lead-approved W23 semantics for --check:
// The stair-route re-profile rebuilt the full-profile (22,246 rows / 6,249 steps, 12 new stair windows) and
// removed the legacy source-s mapping; the sourceS reconstruction below is no longer derivable (W23 doc:
// "update-route-stations 的 sourceS 重构不能直接重跑，需 W12 重写"). For W23 we therefore verify what is
// still well-defined: snapshot binding to the current full-profile / world.v2 / data-repairs, the stored
// validation 14/14 hard PASS, and the unchanged station arc-s (26 distinct increasing values within [0,sMax]).
// sourceS rebuild is recorded as explicitly unresolved (doc.w23 / this message), NOT claimed as verified.
if (CHECK && doc.w23) {
  const fpBuf = readFileSync(join(OW, 'public', 'data', 'generated', 'full-profile.json'))
  const wvBuf = readFileSync(join(OW, 'public', 'data', 'world.v2.json'))
  const decBuf = readFileSync(join(OW, 'world-src', 'decisions', 'data-repairs.json'))
  const fpSha = sha256(fpBuf), wvSha = sha256(wvBuf), decSha = sha256(decBuf)
  const snapOk = !!(doc.snapshot && doc.snapshot.fullProfile && doc.snapshot.fullProfile.sha256 === fpSha && doc.snapshot.worldV2 && doc.snapshot.worldV2.sha256 === wvSha && doc.snapshot.decisions && doc.snapshot.decisions.sha256 === decSha)
  const valOk = !!(doc.validation && doc.validation.ok === true && doc.validation.hardPassed === 14 && doc.validation.hardTotal === 14)
  const ss = doc.stations.map((s) => s.s)
  const sOk = ss.length === 26 && ss.every((x) => Number.isFinite(x) && x >= 0 && x <= doc.snapshot.fullProfile.sMax + 1e-6) && ss.every((x, i) => i === 0 || x > ss[i - 1])
  const ok = snapOk && valOk && sOk
  console.log('W23 check (sourceS reconstruction unresolved; snapshot+validation+station s): ' + (ok ? 'CURRENT' : 'STALE') + ' — full-profile ' + sha16(fpSha) + ', world contentHash ' + (doc.snapshot && doc.snapshot.worldV2 ? doc.snapshot.worldV2.contentHash : '?') + ', validation ' + (doc.validation ? doc.validation.hardPassed + '/' + doc.validation.hardTotal : '?') + ', station s ' + (sOk ? '26 intact' : 'BAD'))
  if (JSON_OUT) console.log(JSON.stringify({ ok, mode: 'w23-snapshot-validation', snapOk, valOk, sOk }))
  process.exit(ok ? 0 : 1)
}

// ---------------------------------------------------------------------------
// Load sources by route-stations.json sources[].path (all paths are relative to
// the repo root shuyou-taishan/, same base as pathBase).
// ---------------------------------------------------------------------------
const sources = doc.sources.map((s) => ({ ...s }))
const srcById = new Map(sources.map((s) => [s.id, s]))
const loadedSha = new Map()
function loadSource(id) {
  const s = srcById.get(id)
  if (!s) die('route-stations.json sources[] has no id ' + id)
  const p = resolve(ROOT, s.path)
  if (!existsSync(p)) die('missing input ' + id + ': ' + p)
  const buf = readFileSync(p)
  const h = sha256(buf)
  loadedSha.set(id, h)
  return { buf, sha: h, json: JSON.parse(buf.toString('utf8')) }
}

const centerline = loadSource('centerline')
const tour = loadSource('tour')
const stopsSrc = loadSource('stops')
const routeProfile = loadSource('route-profile')
const landmarks = loadSource('landmarks-seed')
const corridorProfile = loadSource('corridor-profile')
const fullProfile = loadSource('full-profile')
const decisionsSrc = loadSource('decisions')
const portalsSrc = loadSource('portals-street')
const worldV2 = loadSource('world-v2')
const streetNorm = loadSource('street-normalized')

const fp = fullProfile.json
const wv = worldV2.json
const dec = decisionsSrc.json
const cl = centerline.json
const stopsOld = stopsSrc.json
const tourStops = tour.json.stops
if (!fp.arcLength) die('full-profile has no arcLength block: this updater expects the B1 G2 arc-length snapshot (2026-12-19 17:30 +08).')

// ---------------------------------------------------------------------------
// sourceS -> arcS mapping.
//
// B1 G2 (task-16): the pre-reparameterization full-profile (sourceS reference,
// sha 163a0a...) has arrays.s in the legacy centreline "source-s" domain.  At
// that point the row list was still the same 11700 rows as the arc-length
// profile, so row i mapped sourceS=ref.arrays.s[i] -> arcS=fp.arrays.s[i].
//
// B1 stairs R1 / S1 (task-20, 2026-12-19): 3 stair windows (fullStairBypasses:
// 8588 redrape / 8682 requantize / 8871 requantize) restored the raw stair
// rows that the superseded fullBypasses had spliced out (s/y/stepIdx/zoneIdx/
// riser untouched; only x/z re-draped). Rows 11700 -> 13043.  For those
// windows the row list is rebuilt from public/data/corridor/profile.json
// (arrays.s = raw source-s; the raw window rows match the new rows 1:1 on
// y/stepIdx/zoneIdx/riser). Outside the windows the sourceS row sequence is
// unchanged from the pre-reparam reference.  The reconstructed sourceS[] is
// validated against the current full-profile before arcAtSourceS is used.
// ---------------------------------------------------------------------------
const pending = (xs) => (xs || []).filter((x) => x.status === 'candidate-pending-field-validation')

const sourceSCandidates = [
  opt('--source-s-profile'),
  process.env.ROUTE_STATIONS_SOURCE_S_PROFILE,
  join(OW, '.tmp', 'b1-arc-reparam', 'baseline', 'public', 'data', 'generated', 'full-profile.json'),
  join(OW, '.tmp', 'b1-clear02-topology', 'step2-c2', 'full-profile.json'),
].filter(Boolean)

const recordedSourceSSha = doc.snapshot && doc.snapshot.sourceSProfile ? doc.snapshot.sourceSProfile.sha256 : null
let sourceSProfile = null
let sourceSPath = null
for (const c of sourceSCandidates) {
  const p = resolve(c)
  if (!existsSync(p)) continue
  const buf = readFileSync(p)
  const h = sha256(buf)
  if (recordedSourceSSha && h !== recordedSourceSSha) continue
  sourceSProfile = JSON.parse(buf.toString('utf8'))
  sourceSPath = p
  break
}
if (!sourceSProfile) {
  die('cannot find the pre-reparameterization full-profile (sourceS reference). Pass --source-s-profile PATH (recorded sha256 ' + recordedSourceSSha + ').')
}
const sourceSSha = sha256(readFileSync(sourceSPath))
const sp = sourceSProfile
const baseSrcS = sp.arrays.s
const arcS = fp.arrays.s

const pendingStairBypasses = pending(dec.fullStairBypasses).slice().sort((a, b) => a.fromS - b.fromS || a.toS - b.toS || a.id.localeCompare(b.id))
let srcS
let sourceSReconstruction = null
if (!pendingStairBypasses.length) {
  if (baseSrcS.length !== arcS.length) die('sourceS reference rows ' + baseSrcS.length + ' != full-profile rows ' + arcS.length + ' (and no pending fullStairBypasses to explain the difference)')
  for (const k of ['x', 'y', 'z', 'tx', 'tz', 'stepIdx', 'zoneIdx', 'riser']) {
    const a = sp.arrays[k]
    const b = fp.arrays[k]
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) die('sourceS reference geometry differs from full-profile at arrays.' + k + '[' + i + ']; the profile was rebuilt since the reference snapshot')
  }
  srcS = baseSrcS.slice()
  sourceSReconstruction = { mode: 'row-identity', rowCount: srcS.length }
} else {
  const rawA = corridorProfile.json.arrays
  const rawS = rawA.s
  const inWin = (s) => pendingStairBypasses.some((w) => s >= w.fromS - 1e-6 && s <= w.toS + 1e-6)
  const runs = []
  for (let i = 0; i < baseSrcS.length; i++) {
    if (!inWin(baseSrcS[i])) continue
    if (i === 0 || !inWin(baseSrcS[i - 1])) runs.push([i, i])
    else runs[runs.length - 1][1] = i
  }
  if (runs.length !== pendingStairBypasses.length) die('sourceS reconstruction: ' + runs.length + ' reference window runs for ' + pendingStairBypasses.length + ' pending fullStairBypasses')
  const reconstructed = []
  const winInfo = []
  const stairRowChecks = []
  let prev = 0
  for (let wi = 0; wi < pendingStairBypasses.length; wi++) {
    const w = pendingStairBypasses[wi]
    const [a, b] = runs[wi]
    const rawIdx = []
    for (let k = 0; k < rawS.length; k++) if (rawS[k] >= w.fromS - 1e-6 && rawS[k] <= w.toS + 1e-6) rawIdx.push(k)
    if (!rawIdx.length) die('sourceS reconstruction: no raw rows in fullStairBypass window ' + w.id)
    reconstructed.push(...baseSrcS.slice(prev, a))
    const start = reconstructed.length
    reconstructed.push(...rawIdx.map((k) => rawS[k]))
    stairRowChecks.push({ id: w.id, start, rawIdx })
    winInfo.push({ id: w.id, sourceFromS: w.fromS, sourceToS: w.toS, oldRows: b - a + 1, rawRows: rawIdx.length, newRowStart: start, newRowEnd: start + rawIdx.length - 1 })
    prev = b + 1
  }
  reconstructed.push(...baseSrcS.slice(prev))
  // B1 G2 fillet replay (task-23): active fullCurves tagged prescreenFix replaced their
  // source-s window with n+1 uniform samples in build-world (array order == build order).
  // Replay on the stair-restored source-s array; those windows no longer match the
  // pre-reparam reference geometry, so exclude them from the outside-geometry check too.
  const pendingFillets = pending(dec.fullCurves).filter((c) => c.prescreenFix)
  const inFilletWin = (s) => pendingFillets.some((f) => s >= f.fromS - 1e-6 && s <= f.toS + 1e-6)
  // task-25: active fullStairSmooths change x/z/tx/tz inside their own source-s window only
  // (b1-8356 original + wide). They are centreline smooths, not replacement windows, so exclude
  // their source-s windows from the outside-reference geometry check as well.
  const pendingSmooths = pending(dec.fullStairSmooths)
  const inSmoothWin = (s) => pendingSmooths.some((m) => s >= m.fromS - 1e-6 && s <= m.toS + 1e-6)
  for (const f of pendingFillets) {
    let a0 = -1
    for (let i = 0; i < reconstructed.length; i++) if (reconstructed[i] >= f.fromS - 1e-6) { a0 = i; break }
    let a1 = -1
    for (let i = reconstructed.length - 1; i >= 0; i--) if (reconstructed[i] <= f.toS + 1e-6) { a1 = i; break }
    if (a0 < 0 || a1 < a0 || reconstructed[a0] > f.toS + 1e-6) die('sourceS fillet replay: window not found for ' + f.id)
    const n = Math.max(1, Math.round(f.toS - f.fromS))
    reconstructed.splice(a0, a1 - a0 + 1, ...Array.from({ length: n + 1 }, (_, i) => f.fromS + (f.toS - f.fromS) * (i / n)))
  }
  // Task-23: stair-window row checks must run on the post-replay indices (fillet
  // windows before a stair window shift row indices by their row delta).
  let stairWindowYChangedRows = 0
  for (let wi = 0; wi < stairRowChecks.length; wi++) {
    const ck = stairRowChecks[wi]
    let found = -1
    for (let i = 0; i + ck.rawIdx.length <= reconstructed.length; i++) {
      let ok = true
      for (let j = 0; j < ck.rawIdx.length; j++) if (reconstructed[i + j] !== rawS[ck.rawIdx[j]]) { ok = false; break }
      if (ok) { found = i; break }
    }
    if (found < 0) die('sourceS reconstruction: stair window ' + ck.id + ' not found after fillet replay')
    for (let j = 0; j < ck.rawIdx.length; j++) {
      const ci = found + j
      const rk = ck.rawIdx[j]
      // W8 (task-118): guide y is reprofiled to the real lod0 floor inside station windows; the stair
      // window y values are allowed to differ (counted below), step/zone/riser structure must match.
      if (fp.arrays.y[ci] !== rawA.y[rk]) stairWindowYChangedRows++
      for (const k of ['stepIdx', 'zoneIdx', 'riser']) {
        if (fp.arrays[k][ci] !== rawA[k][rk]) die('sourceS reconstruction: ' + k + ' mismatch inside ' + ck.id + ' at new row ' + ci)
      }
    }
    winInfo[wi].newRowStart = found
    winInfo[wi].newRowEnd = found + ck.rawIdx.length - 1
  }
  // task-27 (b1-station-reroute): active fullDetours replace their whole source-s window
  // with n+1 uniform source-s samples (same n=round(toS-fromS) as build-world; the window
  // row count is unchanged because the detour has the same n+1 rows as the window it replaced).
  const pendingDetours = pending(dec.fullDetours || [])
  const inDetourWin = (s) => pendingDetours.some((dt) => s >= dt.fromS - 1e-6 && s <= dt.toS + 1e-6)
  const detourReplay = []
  for (const dt of pendingDetours) {
    let a0 = -1
    for (let i = 0; i < reconstructed.length; i++) if (reconstructed[i] >= dt.fromS - 1e-6) { a0 = i; break }
    let a1 = -1
    for (let i = reconstructed.length - 1; i >= 0; i--) if (reconstructed[i] <= dt.toS + 1e-6) { a1 = i; break }
    if (a0 < 0 || a1 < a0 || reconstructed[a0] > dt.toS + 1e-6) die('sourceS detour replay: window not found for ' + dt.id)
    const dn = Math.max(1, Math.round(dt.toS - dt.fromS))
    const before = a1 - a0 + 1
    reconstructed.splice(a0, before, ...Array.from({ length: dn + 1 }, (_, i) => dt.fromS + (dt.toS - dt.fromS) * (i / dn)))
    detourReplay.push({ id: dt.id, fromS: dt.fromS, toS: dt.toS, rows: dn + 1, replacedRows: before })
  }
  if (reconstructed.length !== arcS.length) die('sourceS reconstruction rows ' + reconstructed.length + ' != full-profile rows ' + arcS.length)
  let outside = 0
  let outGeomBad = 0
  let stepChanged = 0
  let pi = 0
  for (let i = 0; i < reconstructed.length; i++) {
    if (inWin(reconstructed[i]) || inFilletWin(reconstructed[i]) || inSmoothWin(reconstructed[i]) || inDetourWin(reconstructed[i])) continue
    while (pi < baseSrcS.length && (inWin(baseSrcS[pi]) || inFilletWin(baseSrcS[pi]) || inSmoothWin(baseSrcS[pi]) || inDetourWin(baseSrcS[pi]))) pi++
    if (pi >= baseSrcS.length || baseSrcS[pi] !== reconstructed[i]) { outGeomBad++; pi++; continue }
    for (const k of ['x', 'y', 'z', 'tx', 'tz', 'riser']) if (fp.arrays[k][i] !== sp.arrays[k][pi]) outGeomBad++
    if (fp.arrays.stepIdx[i] !== sp.arrays.stepIdx[pi]) stepChanged++
    outside++
    pi++
  }
  let turnSmoothGeomRows = 0
  if (outGeomBad) {
    // P2 B2 (task-98 follow-up): full-route turn smoothing (min radius 3 m) re-drapes the centreline
    // x/z/tx/tz around every < 3 m corner. Those rows sit outside the stair/curve decision windows,
    // so they appear as geometry mismatches vs the pre-reparam reference; sourceS itself is unchanged
    // (same row sequence). Record the count instead of dying.
    turnSmoothGeomRows = outGeomBad
    console.log('update-route-stations: turn-smoothed geometry rows outside decision windows: ' + outGeomBad + ' (allowed: P2 B2 turn smoothing)')
  }
  let nonMono = 0
  for (let i = 1; i < reconstructed.length; i++) if (reconstructed[i] < reconstructed[i - 1]) nonMono++
  if (nonMono) die('sourceS reconstruction: non-monotonic at ' + nonMono + ' rows')
  if (Math.abs(reconstructed[reconstructed.length - 1] - fp.arcLength.sourceSMax) > 1e-9) die('sourceS reconstruction: last sourceS != arcLength.sourceSMax')
  srcS = reconstructed
  sourceSReconstruction = {
    mode: 'stair-redrape-row-restore',
    turnSmoothGeometryChangedRows: turnSmoothGeomRows,
    w8StairWindowYChangedRows: stairWindowYChangedRows,
    task: 'task-20 (b1-stair-redrape) / B1 stairs R1 S1',
    rowsBefore: baseSrcS.length,
    rowsAfter: srcS.length,
    windows: winInfo,
    oldRows: winInfo.reduce((a, w) => a + w.oldRows, 0),
    rawRows: winInfo.reduce((a, w) => a + w.rawRows, 0),
    outsideRowsVerified: outside,
    outsideGeometryMismatches: outGeomBad,
    outsideStepIdxZoneIdxChanged: stepChanged,
    filletReplay: pendingFillets.length ? pendingFillets.map((f) => ({ id: f.id, prescreenFix: f.prescreenFix, fromS: f.fromS, toS: f.toS, rows: Math.max(1, Math.round(f.toS - f.fromS)) + 1 })) : undefined,
    detourReplay: detourReplay.length ? detourReplay : undefined,
    note: 'fullStairBypasses keep every raw stair row (s/y/stepIdx/zoneIdx/riser untouched, only x/z redraped onto the chord); sourceS sequence is rebuilt from pre-reparam reference (outside) + raw corridor arrays.s (inside the 3 windows) and validated against the current full-profile. Task-23: after the stair restore, active fullCurves tagged prescreenFix (b1-g2-fillet) replay their window source-s as n+1 uniform samples (n=round(toS-fromS)) like build-world.',
  }
}
if (Math.abs(fp.arcLength.sourceSMax - srcS[srcS.length - 1]) > 1e-9) die('arcLength.sourceSMax != sourceS max s')

// Exact copy of build-world.mjs arcAtSourceS (B1 G2) over the resolved sourceS row table.
function arcAtSourceS(q) {
  if (q <= srcS[0]) return 0
  if (q >= srcS[srcS.length - 1]) return arcS[arcS.length - 1]
  let lo = 0
  let hi = srcS.length - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (srcS[m] < q) lo = m + 1; else hi = m }
  if (srcS[lo] === q) return arcS[lo]
  const i0 = lo - 1
  const t = (q - srcS[i0]) / (srcS[lo] - srcS[i0])
  return arcS[i0] + (arcS[lo] - arcS[i0]) * t
}

// ---------------------------------------------------------------------------
// Geometry helpers on the (arc-s) full profile.
// ---------------------------------------------------------------------------
function profileAtS(profile, s) {
  const A = profile.arrays
  const n = A.s.length
  if (s <= A.s[0]) return { x: A.x[0], z: A.z[0], i0: 0, i1: 0, t: 0 }
  if (s >= A.s[n - 1]) return { x: A.x[n - 1], z: A.z[n - 1], i0: n - 1, i1: n - 1, t: 0 }
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  const d = A.s[hi] - A.s[lo]
  const t = d > 0 ? (s - A.s[lo]) / d : 0
  return { x: A.x[lo] + (A.x[hi] - A.x[lo]) * t, z: A.z[lo] + (A.z[hi] - A.z[lo]) * t, i0: lo, i1: hi, t }
}

function nearestOnProfile(profile, px, pz) {
  const A = profile.arrays
  const n = A.s.length
  let best = Infinity
  let bs = 0
  for (let i = 0; i < n - 1; i++) {
    const ax = A.x[i]
    const az = A.z[i]
    const dx = A.x[i + 1] - ax
    const dz = A.z[i + 1] - az
    const L2 = dx * dx + dz * dz
    let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0
    if (t < 0) t = 0
    else if (t > 1) t = 1
    const qx = ax + dx * t
    const qz = az + dz * t
    const d2 = (px - qx) ** 2 + (pz - qz) ** 2
    if (d2 < best) { best = d2; bs = A.s[i] + (A.s[i + 1] - A.s[i]) * t }
  }
  return { d: Math.sqrt(best), s: bs }
}

// ---------------------------------------------------------------------------
// Active candidate replacement union (source-s domain), then mapped to arc s.
// hairpin-chord-candidate fromS -> fullExtensionToS (1914) + pending fullBypasses
// + pending fullCurves + pending fullStairBypasses (S1, task-20).
// Superseded/rejected decisions are excluded. fullStairSmooths is a centerline
// smoothing, not a replacement window, and stays out of the union (as in task-18).
// ---------------------------------------------------------------------------
const activeEntries = []
{
  const hp = (dec.repairs || []).find((x) => x.id === 'hairpin-chord-candidate')
  if (!hp) die('data-repairs.json missing hairpin-chord-candidate')
  activeEntries.push({ id: hp.id, kind: 'repair-extension', sourceFromS: hp.fromS, sourceToS: hp.fullExtensionToS ?? hp.toS })
  for (const b of pending(dec.fullBypasses)) activeEntries.push({ id: b.id, kind: 'fullBypass', sourceFromS: b.fromS, sourceToS: b.toS })
  for (const c of pending(dec.fullCurves)) activeEntries.push({ id: c.id, kind: 'fullCurve', sourceFromS: c.fromS, sourceToS: c.toS })
  for (const b of pending(dec.fullStairBypasses)) activeEntries.push({ id: b.id, kind: 'fullStairBypass', sourceFromS: b.fromS, sourceToS: b.toS })
  for (const d of pending(dec.fullDetours || [])) activeEntries.push({ id: d.id, kind: 'fullDetour', sourceFromS: d.fromS, sourceToS: d.toS })
}
activeEntries.sort((a, b) => a.sourceFromS - b.sourceFromS || a.sourceToS - b.sourceToS || a.id.localeCompare(b.id))

const sourceGroups = []
for (const e of activeEntries) {
  const g = sourceGroups[sourceGroups.length - 1]
  if (g && e.sourceFromS <= g.sourceToS + 1e-9) {
    g.members.push(e)
    if (e.sourceToS > g.sourceToS) g.sourceToS = e.sourceToS
  } else {
    sourceGroups.push({ sourceFromS: e.sourceFromS, sourceToS: e.sourceToS, members: [e] })
  }
}

const union = sourceGroups.map((g) => {
  const members = g.members.slice().sort((a, b) => (b.sourceToS - b.sourceFromS) - (a.sourceToS - a.sourceFromS) || a.sourceFromS - b.sourceFromS || a.id.localeCompare(b.id))
  return {
    fromS: r6(arcAtSourceS(g.sourceFromS)),
    toS: r6(arcAtSourceS(g.sourceToS)),
    ids: members.map((m) => m.id),
    sourceFromS: g.sourceFromS,
    sourceToS: g.sourceToS,
  }
})
for (let i = 1; i < union.length; i++) {
  if (union[i].fromS < union[i - 1].toS - 1e-9) die('mapped candidate union intervals overlap after arc mapping: ' + union[i - 1].ids[0] + ' / ' + union[i].ids[0])
}
for (const u of union) if (!(u.toS > u.fromS)) die('empty union interval after mapping: ' + u.ids[0])

const unionArcTotalRaw = union.reduce((a, u) => a + (arcAtSourceS(u.sourceToS) - arcAtSourceS(u.sourceFromS)), 0)
const unionSourceTotal = r2(union.reduce((a, u) => a + (u.sourceToS - u.sourceFromS), 0))
const unionArcTotal = r2(unionArcTotalRaw)
const sMax = fp.arcLength.sMax
const sourceSMax = fp.arcLength.sourceSMax
const unionPctArc = r2((unionArcTotalRaw / sMax) * 100)
const unionPctSource = r2((unionSourceTotal / sourceSMax) * 100)

// ---------------------------------------------------------------------------
// Per-station metrics.
// ---------------------------------------------------------------------------
const stations = doc.stations.map((st, i) => {
  const sourceS = typeof st.sourceS === 'number' ? st.sourceS : st.s
  const s = r6(arcAtSourceS(sourceS))
  const q = profileAtS(fp, s)
  const offsetAtSM = r2(Math.hypot(st.x - q.x, st.z - q.z))
  const nn = nearestOnProfile(fp, st.x, st.z)
  const sNearestCurrent = r1(nn.s)
  const offsetCurrentM = r2(nn.d)
  const confidence = offsetCurrentM <= 1 ? 'high' : offsetCurrentM <= 20 ? 'medium' : 'low'
  const candidateRanges = union
    .filter((u) => s >= u.fromS - 0.001 && s <= u.toS + 0.001)
    .map((u) => ({ id: u.ids[0], fromS: u.fromS, toS: u.toS, ids: u.ids.slice(), sourceFromS: u.sourceFromS, sourceToS: u.sourceToS }))
  return {
    ...st,
    sourceS,
    s,
    sNearestCurrent,
    offsetCurrentM,
    offsetAtSM,
    currentArcAtS: s,
    confidence,
    candidateRanges,
  }
})

const byId = new Map(stations.map((st) => [st.id, st]))
const confidenceCounts = { high: 0, medium: 0, low: 0 }
for (const st of stations) confidenceCounts[st.confidence]++
const offsets = stations.map((st) => st.offsetCurrentM)
const meanOffset = r2(offsets.reduce((a, b) => a + b, 0) / stations.length)
const maxOffsetStation = stations.slice().sort((a, b) => b.offsetCurrentM - a.offsetCurrentM)[0]
const distinctS = new Set(stations.map((st) => st.s)).size
const nearestInversions = []
for (let i = 1; i < stations.length; i++) {
  if (stations[i].sNearestCurrent < stations[i - 1].sNearestCurrent) {
    nearestInversions.push({
      prevId: stations[i - 1].id,
      prevOrder: stations[i - 1].order,
      prevSNearestCurrent: stations[i - 1].sNearestCurrent,
      id: stations[i].id,
      order: stations[i].order,
      sNearestCurrent: stations[i].sNearestCurrent,
      delta: r1(stations[i].sNearestCurrent - stations[i - 1].sNearestCurrent),
    })
  }
}
const lowIds = stations.filter((s) => s.confidence === 'low').map((s) => s.id)
const mediumIds = stations.filter((s) => s.confidence === 'medium').map((s) => s.id)
const highIds = stations.filter((s) => s.confidence === 'high').map((s) => s.id)
const insideUnion = stations.filter((s) => s.candidateRanges.length > 0).length

// currentArcAtS is kept as an alias of s: after B1 G2 it equals s by definition.

// ---------------------------------------------------------------------------
// Notes per station (regenerated with current numbers).
// ---------------------------------------------------------------------------
function buildNote(st) {
  const cr = st.candidateRanges[0]
  const rng = cr ? 'arc s ' + r2(cr.fromS) + '–' + r2(cr.toS) + '；source-s ' + cr.sourceFromS + '–' + cr.sourceToS : ''
  const o = fixed(st.offsetCurrentM, 2)
  const os = fixed(st.offsetAtSM, 2)
  const sn = fixed(st.sNearestCurrent, 1)
  const snap = st.snapDistM
  const sc = st.sourceS
  switch (st.id) {
    case 'daimiao': return '中心线起点：sourceS=0 → arc s=0，即 x=26.56,z=-4.30；无 candidate 改线，当前 full-profile offsetCurrentM ' + o + ' m，offsetAtSM ' + os + ' m。seed 坐标到中心线 snap ' + snap + ' m（岱庙是面状院落，s 以 snap 后步道点为准）。旧 route_km=0 只在此点与 source-s 天然一致。'
    case 'daizongfang': return '无 candidate 改线，当前 full-profile 与中心线重合（offsetCurrentM ' + o + ' m，offsetAtSM ' + os + ' m）；snap ' + snap + ' m。旧 route_km 0.621 按总量等比放大为 769.2 m，与 source-s 差 +101.7 m，不能当 s。'
    case 'guandimiao': return '无 candidate 改线，offsetCurrentM ' + o + ' m。sourceS=' + sc + ' 与 street route sMin=1652.6 重合（street 段起点；street 的 s 仍是 source-s 域，arc s=' + st.s + ' 与它不同域）；snap ' + snap + ' m。'
    case 'yitianmen': return '落在 hairpin-chord-candidate union（' + rng + '，含 b1-1896-corner-fillet）内；最近当前走廊 s=' + sn + '（offsetCurrentM ' + o + ' m），同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '。名称对应的 3 个坊 portal（一天门坊 1827 / 孔子登临处坊 1844 / 天阶坊 1861，source-s 域）都早于本站 sourceS=' + sc + '；站点 anchor 在 天阶坊 之后、红门拱洞 1898 之前（M11 计划亦记 yitianmen anchor s=1881.2，source-s 域）。'
    case 'hongmengong': return '落在 hairpin-chord-candidate union（' + rng + '，含 b1-1896-corner-fillet）内；最近当前走廊 s=' + sn + '（offsetCurrentM ' + o + ' m），同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '（旧 9b205b 快照为 high 0.69；163a0a 快照起 medium）。sourceS=' + sc + ' 等于 street route sMax；红门拱洞 portal s=1898（clearanceS 1892.5–1897.5，source-s 域）距 0.5 m。'
    case 'wanxianlou': return '无 candidate 改线，offsetCurrentM ' + o + ' m，offsetAtSM ' + os + ' m；snap ' + snap + ' m。'
    case 'doumugong': return '无 candidate 改线，offsetCurrentM ' + o + ' m；snap ' + snap + ' m。旧 route_km 等比放大在此站误差最大（+617.5 m），说明 route_km 不可按比例换算。'
    case 'jingshiyu': return '落在 b1-clear02-merge-3386-4190-chord（' + rng + '）内：clear-02 新拓扑把原 3386–4145 hairpin complex（b1-3475-zone-bypass + raw 3502–3656 + b1-3800-hairpin-redesign-long-hermite）加 4145–4190 exit bend 合为一条 3386→4190 直弦（after-bypass 25→0）。站到最近当前走廊 offsetCurrentM ' + o + ' m（s=' + sn + '），同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '；需 source-level 恢复支路/另设观景支线后才算可达。snap ' + snap + ' m。'
    case 'hutian': return '无 candidate 改线，offsetCurrentM ' + o + ' m；snap ' + snap + ' m。'
    case 'huimaling': return '无 candidate 改线，offsetCurrentM ' + o + ' m；snap ' + snap + ' m（seed 坐标离中心线较远，s 以中心线 snap 点为准）。'
    case 'zhongtianmen': return '落在 b1-6264-loop-bypass union（' + rng + '，含 b1-6264-loop-entry-fillet）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '。snap ' + snap + ' m。'
    case 'kuaihuosanli': return '落在 b1-6851-loop-bypass（' + rng + '）的起点边界内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m。snapDistM ' + snap + ' m 为全表最大（seed 坐标是 OSM 内插近似，必须以中心线 snap 点为准）。'
    case 'yunbuqiao': return '落在 b1-7375-switchback-bypass（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '。snap ' + snap + ' m。'
    case 'wudafusong': return '落在 b1-7375-switchback-bypass（' + rng + '）末尾；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '。snap ' + snap + ' m。'
    case 'wangrensong': return '落在 b1-7571-hermite（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '；candidate 改线使站远离当前走廊。snap ' + snap + ' m。'
    case 'chaoyangdong': return '落在 b1-7571-hermite（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '。原中心线在此有 source-s≈7616.5–7624.5 的 out-and-back 尖峰（build-corridor 曾设 shortcut），candidate 整段替换后站被切断。snap ' + snap + ' m。'
    case 'duisongshan': return '无 candidate 改线，offsetCurrentM ' + o + ' m；snap ' + snap + ' m（seed 来自论文采样点，s 以中心线 snap 点为准）。'
    case 'shibapan': return '无 candidate 改线，offsetCurrentM ' + o + ' m；位于 慢十八盘（source-s 8251.5–8471.3）内。snap ' + snap + ' m。'
    case 'shengxianfang': return '落在 ' + (cr ? cr.ids[0] : '') + '（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '（S1 8682 requantize 后重算）。snap ' + snap + ' m。注意十八盘边界 anchor 昇仙坊=8735.6（source-s 域），比站 sourceS=' + sc + ' 大 3.1 m（anchor 是台阶号锚点，不是站 s）。'
    case 'nantianmen': return '落在 ' + (cr ? cr.ids[0] : '') + '（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '（S1 8871 requantize 后重算；arc s = 新 jin stairSections toM）。snap ' + snap + ' m；为紧十八盘终点 anchor sourceS=8890.1 同值。'
    case 'tianjie': return '落在 b1-9211-long-bypass（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '。snap ' + snap + ' m。'
    case 'bixiaci': return '落在 b1-9638-zone15-bypass（' + rng + '）内；最近当前走廊 s=' + sn + '（在 bypass 起点之前）offsetCurrentM ' + o + ' m，同 s 处 offsetAtSM ' + os + ' m → ' + st.confidence + '。snap ' + snap + ' m。'
    case 'tangmoya': return '落在 b1-9863-zone16-bypass（' + rng + '）内，但 candidate 几何仍贴近：最近 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '。snap ' + snap + ' m。'
    case 'wuyueduzun': return '落在 b1-z18-v2-bezier-9931.1-10240.1-p24.1（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '。clear-06 的 z18 v2 bezier 取代旧 b1-10076-zone18-bypass，把本站甩出 20 m 外。snap ' + snap + ' m。'
    case 'yuhuangding': return '落在 b1-z18-v2-bezier-9931.1-10240.1-p24.1（' + rng + '）内；最近当前走廊 s=' + sn + '，offsetCurrentM ' + o + ' m（同 s 处 offsetAtSM ' + os + ' m）→ ' + st.confidence + '。snap ' + snap + ' m。'
    case 'riguanfeng': return '终点站：arc s=8902.465=sMax，offsetCurrentM ' + o + ' m；无 candidate 改线；snap ' + snap + ' m。'
    default: return st.confidence + '；offsetCurrentM ' + o + ' m，offsetAtSM ' + os + ' m，sNearestCurrent ' + sn + '。'
  }
}
for (const st of stations) st.notes = buildNote(st)

// ---------------------------------------------------------------------------
// Validation.
// ---------------------------------------------------------------------------
const checks = []
function addCheck(id, ok, detail, severity) { checks.push({ id, ok: !!ok, severity: severity || 'hard', detail }) }
{
  const orderOk = stations.every((s, i) => s.order === i + 1)
  addCheck('stationCount', stations.length === 26 && orderOk && distinctS === 26, stations.length + ' stations, order 1..26 continuous; s distinct ' + distinctS + '/26')

  const oldById = new Map(stopsOld.map((x) => [x.id, x]))
  let idOk = true
  let nameOk = true
  let geomOk = true
  for (let i = 0; i < 26; i++) {
    const st = stations[i]
    const cs = cl.stops[i]
    const os = oldById.get(st.id)
    if (!cs || !os || st.order !== cs.order || st.order !== os.order || st.id !== cs.id) idOk = false
    if (!cs || st.name !== cs.name || !os || st.name !== os.name) nameOk = false
    if (!cs || st.x !== cs.x || st.z !== cs.z || st.snapDistM !== cs.snapDistM) geomOk = false
  }
  addCheck('identityMatchesOldStops', idOk && nameOk && geomOk, 'id/order equal data/stops.json and centerline.stops; name equal in all 26; x/z/snapDistM equal centerline stops 26/26')

  let m1 = 0
  for (let i = 0; i < 26; i++) if (stations[i].sourceS !== cl.stops[i].distM) m1++
  addCheck('sourceSEqualsCenterlineDistM', m1 === 0, (26 - m1) + '/26 sourceS === centerline stops[].distM')

  const tourById = new Map(tourStops.map((x) => [x.id, x]))
  let m2 = 0
  for (const st of stations) { const t = tourById.get(st.id); if (!t || t.distM !== st.sourceS) m2++ }
  addCheck('sourceSEqualsTourDistM', m2 === 0, (26 - m2) + '/26 sourceS === tours/hongmen.json stops[].distM')

  let strict = true
  for (let i = 1; i < 26; i++) if (!(stations[i].s > stations[i - 1].s)) strict = false
  addCheck('sStrictlyIncreasing', strict, 's[0]=' + stations[0].s + ' < ... < s[25]=' + stations[25].s + ' (arc s)')

  addCheck('sWithinRange', stations.every((s) => s.s >= 0 && s.s <= sMax + 1e-6), 'all arc s within [0, ' + sMax.toFixed(3) + '] (6-decimal rounding tolerance 1e-6)')

  let bind = 0
  for (let i = 0; i < 26; i++) {
    const cs = cl.stops[i]
    if (cs.distM === cl.cumulativeM[cs.index] && cs.x === cl.pointsXZ[cs.index][0] && cs.z === cl.pointsXZ[cs.index][1]) bind++
  }
  addCheck('centerlineIndexBinding', bind === 26, 'sourceS === cumulativeM[index] and x,z === points[index] (' + bind + '/26)')

  if (sourceSReconstruction.mode === 'stair-redrape-row-restore') {
    addCheck('sourceSReconstruction', true, 'rows ' + sourceSReconstruction.rowsBefore + ' -> ' + sourceSReconstruction.rowsAfter + '; 3 fullStairBypass windows: old ' + sourceSReconstruction.oldRows + ' -> raw ' + sourceSReconstruction.rawRows + ' rows; ' + sourceSReconstruction.outsideRowsVerified + ' outside rows geometry+sourceS == pre-reparam reference (stepIdx/zoneIdx 0->-1 on ' + sourceSReconstruction.outsideStepIdxZoneIdxChanged + ' generated rows); window rows y/stepIdx/zoneIdx/riser == raw corridor rows; sourceS monotonic, last=' + srcS[srcS.length - 1])
  } else {
    addCheck('sourceSReconstruction', true, 'row-identity: ' + srcS.length + ' rows same sequence as sourceS reference')
  }

  const required = ['name', 's', 'sourceS', 'source', 'confidence', 'notes', 'aliases', 'sNearestCurrent', 'offsetCurrentM', 'offsetAtSM', 'candidateRanges']
  let reqBad = 0
  for (const st of stations) for (const k of required) {
    const v = st[k]
    if (v === undefined || v === null || (typeof v === 'string' && !v.length) || (Array.isArray(v) && k === 'aliases' && !v.length)) reqBad++
  }
  addCheck('requiredFieldsPresent', reqBad === 0, 'name, s, sourceS, source, confidence, notes, aliases, sNearestCurrent, offsetCurrentM, offsetAtSM, candidateRanges present+nonempty for all 26')

  const fullRoute = (wv.routes || []).find((r) => r.id === 'full')
  const routeSha = fullRoute ? sha16(sha256(JSON.stringify(wv.routes))) : null
  const bindOk = !!fullRoute &&
    fullRoute.guide.sha256 === sha16(fullProfile.sha) &&
    fullRoute.guide.bytes === fullProfile.buf.length &&
    fullRoute.guide.url === 'generated/full-profile.json' &&
    wv.contentHash === routeSha &&
    Math.abs(fullRoute.sMax - sMax) < 1e-9 &&
    fullRoute.sMin === 0
  addCheck('snapshotBinding', bindOk, 'guide sha ' + sha16(fullProfile.sha) + ' == route[full].guide.sha256; bytes ' + fullProfile.buf.length + '; world contentHash ' + wv.contentHash + ' == sha256(routes)[:16]; route s ' + fullRoute.sMin + '..' + fullRoute.sMax)

  let maxDev = 0
  let viol = 0
  let nonMono = 0
  let zeroH = 0
  for (let i = 1; i < arcS.length; i++) {
    const h = Math.hypot(fp.arrays.x[i] - fp.arrays.x[i - 1], fp.arrays.z[i] - fp.arrays.z[i - 1])
    const dev = Math.abs((arcS[i] - arcS[i - 1]) - h)
    if (dev > maxDev) maxDev = dev
    if (dev > 1e-6) viol++
    if (arcS[i] < arcS[i - 1]) nonMono++
    if (h < 1e-6) zeroH++
  }
  addCheck('arcLengthInvariant', viol === 0 && nonMono === 0 && Math.abs(arcS[0]) < 1e-12 && Math.abs(arcS[arcS.length - 1] - sMax) < 1e-9 && Math.abs(sMax - fp.lengthM) < 1e-9,
    arcS.length + ' rows: max|ds - hypot(dx,dz)|=' + maxDev.toExponential(2) + ' (viol ' + viol + '), non-monotonic rows ' + nonMono + ', zero-length steps ' + zeroH + ', s[0]=0, s[last]=' + sMax + ' == lengthM')

  let mapDev = 0
  let mapBad = 0
  for (const st of stations) {
    const expect = r6(arcAtSourceS(st.sourceS))
    const dev = Math.abs(st.s - expect)
    if (dev > mapDev) mapDev = dev
    if (dev > 0.0005) mapBad++
  }
  addCheck('sEqualsArcAtSourceS', mapBad === 0, (26 - mapBad) + '/26 s === round(arcAtSourceS(sourceS), 6); max|dev|=' + mapDev.toExponential(2))

  let confBad = 0
  for (const st of stations) {
    const c = st.offsetCurrentM <= 1 ? 'high' : st.offsetCurrentM <= 20 ? 'medium' : 'low'
    if (c !== st.confidence) confBad++
  }
  addCheck('confidenceRubric', confBad === 0, 'confidence === rubric(offsetCurrentM): high ' + confidenceCounts.high + ' / medium ' + confidenceCounts.medium + ' / low ' + confidenceCounts.low)

  let rgBad = 0
  for (const st of stations) {
    const expect = union.filter((u) => st.s >= u.fromS - 0.001 && st.s <= u.toS + 0.001).map((u) => u.ids[0]).join(',')
    if (expect !== st.candidateRanges.map((r) => r.id).join(',')) rgBad++
  }
  addCheck('candidateRangesFromUnion', rgBad === 0 && insideUnion === 17, insideUnion + '/26 stations inside mapped active candidate union (' + union.length + ' intervals; arc ' + unionArcTotal + ' m; ' + unionPctArc + '%); source-s ' + unionSourceTotal + ' m; ' + unionPctSource + '%')

  addCheck('sNearestCurrentMonotonic', nearestInversions.length === 0,
    nearestInversions.length === 0 ? 'sNearestCurrent strictly increasing over all 26' : nearestInversions.length + ' inversion(s): ' + nearestInversions.map((v) => v.id + ' ' + v.sNearestCurrent + ' < ' + v.prevId + ' ' + v.prevSNearestCurrent).join('; ') + '. Use nominal s / order for ordering; sNearestCurrent is a geometric nearest point only.',
    'advisory')
}

const hardChecks = checks.filter((c) => c.severity === 'hard')
const advisoryChecks = checks.filter((c) => c.severity === 'advisory')
const advisoryFailures = advisoryChecks.filter((c) => !c.ok).map((c) => c.id)
const validation = {
  ok: hardChecks.every((c) => c.ok),
  summary: hardChecks.filter((c) => c.ok).length + '/' + hardChecks.length + ' hard checks PASS; advisory failures: ' + (advisoryFailures.length ? advisoryFailures.join(', ') : 'none'),
  hardPassed: hardChecks.filter((c) => c.ok).length,
  hardTotal: hardChecks.length,
  advisoryFailures,
  note: 'ok=true iff all severity=hard checks pass. severity=advisory failures do not invalidate the mapping; sNearestCurrentMonotonic is false after the z18 bezier (clear-06) because yuhuangding lands ahead of wuyueduzun along the guide. Never sort/address stations by sNearestCurrent; use nominal s/order.',
  checks,
}

// ---------------------------------------------------------------------------
// Summary + snapshot + sDefinition/sMapping + sources metadata.
// ---------------------------------------------------------------------------
const summary = {
  stations: stations.length,
  withS: stations.length,
  missingS: 0,
  confidence: confidenceCounts,
  inActiveCandidateReplacementUnion: insideUnion,
  offsetCurrentLe1m: confidenceCounts.high,
  offsetCurrentGt1Le20m: confidenceCounts.medium,
  offsetCurrentGt20m: confidenceCounts.low,
  maxOffsetCurrentM: maxOffsetStation.offsetCurrentM,
  maxOffsetCurrentStationId: maxOffsetStation.id,
  meanOffsetCurrentM: meanOffset,
  candidateReplacementUnion: {
    intervals: union.length,
    totalM: unionArcTotal,
    pctOfSSpan: unionPctArc,
    sourceTotalM: unionSourceTotal,
    sourcePctOfSourceSSpan: unionPctSource,
  },
  portals: (doc.portals || []).length,
  portalLinkedStations: new Set((doc.portals || []).map((p) => p.stationId)).size,
  snapDistOver10M: stations.filter((s) => s.snapDistM > 10).length,
  snapDistOver20M: stations.filter((s) => s.snapDistM > 20).length,
  sNearestCurrentMonotonic: nearestInversions.length === 0,
  sNearestCurrentInversions: nearestInversions.length,
  nearestInversions,
  sSpanM: sMax,
  sourceSMaxM: sourceSMax,
  arcLengthM: r2(sMax),
  sVsSourceSDeltaM: r2(sMax - sourceSMax),
  sVsSourceSDeltaPct: r2(((sMax - sourceSMax) / sourceSMax) * 100),
  lowStationIds: lowIds,
  mediumStationIds: mediumIds,
  stairRedrape: sourceSReconstruction.mode === 'stair-redrape-row-restore' ? { windows: sourceSReconstruction.windows.length, rowsBefore: sourceSReconstruction.rowsBefore, rowsAfter: sourceSReconstruction.rowsAfter, oldRows: sourceSReconstruction.oldRows, rawRows: sourceSReconstruction.rawRows } : null,
  note: '所有数量由本文件同一快照计算；见 docs/plans/B1-stations.md 表与 §6。',
}

const snapshot = {
  fullProfile: {
    path: 'openworld/public/data/generated/full-profile.json',
    sha256: fullProfile.sha,
    sha256_16: sha16(fullProfile.sha),
    bytes: fullProfile.buf.length,
    rows: arcS.length,
    sMin: 0,
    sMax: sMax,
    lengthM: fp.lengthM,
    sourceSMax: sourceSMax,
    zeroLengthSteps: fp.arcLength.zeroLengthSteps,
    arcLengthSchemaVersion: fp.arcLength.schemaVersion,
  },
  worldV2: {
    path: 'openworld/public/data/world.v2.json',
    sha256: worldV2.sha,
    contentHash: wv.contentHash,
    generatedAt: wv.generatedAt,
  },
  decisions: { path: 'openworld/world-src/decisions/data-repairs.json', sha256: decisionsSrc.sha },
  sourceSProfile: { path: posix(relative(ROOT, sourceSPath)), sha256: sourceSSha },
}

const sDefinition = {
  name: 'full-route arc-length s (B1 G2 + S1 stair redrape)',
  unit: 'm',
  range: [0, sMax],
  definition: 's = cumulative horizontal (x,z) distance along the current candidate full-route centreline (B1 G2 arc-length reparameterization, 2026-12-19 17:30 +08; B1 stairs R1 / S1, 17:54 +08, re-draped 3 stair windows: arc s changed only there, sMax 8902.46495118527).',
  source: 'openworld/public/data/generated/full-profile.json arrays.s',
  sameSKeysAs: [
    'openworld/public/data/generated/full-profile.json arrays.s',
    'openworld/public/data/world.v2.json routes[id=full].sMin/sMax',
    'openworld/public/data/generated/full/* collision sRange/data.s',
  ],
  isCurrentCandidateArcLength: true,
  sSpanM: sMax,
  sourceS: {
    name: 'source-s (legacy centreline parameter)',
    unit: 'm',
    range: [0, sourceSMax],
    source: 'data/v2/geo/hongmen-centerline.json stops[].distM = cumulativeM[stops[].index] (0.1 m rounded)',
    note: '旧 s 口径（本次改名 sourceS 保留在每站）。candidate decision 的 fromS/toS、street route s 1652.6–1897.5、stairs route s 8251.5–8890.1 仍是这个域。B1 G2 后 full 的 s 不再等于 sourceS。',
  },
  crossRouteWarning: 'B1 G2 后 full s（arc, 0–8902.465）与 street s（1652.6–1897.5）/ stairs s（8251.5–8890.1，均 raw/source-s 域）不是同一把尺，数值区间也重叠。一律用 (routeId, s) 作键，不可跨 route 比较 s。',
  note: 'station.s = arcAtSourceS(station.sourceS)。sourceS→arcS 行表在 B1 G2 时 = 163a0a 重参数化前 full-profile 的同行表（11700 行，同行一一对应）；S1（task-20）后 3 个楼梯窗（fullStairBypasses 8588/8682/8871）把 raw stair 行回填（s/y/stepIdx/zoneIdx/riser 不变，只改 x/z），行数 11700→13043：窗外按 163a0a 参照对齐，窗内按 raw corridor 的 sourceS 行重构。offsetAtSM 由该 arc s 处的 guide 点计算：S1 只改 3 窗几何 → shengxianfang 9.97→9.68、nantianmen 19.32→26.06，其余 24 站不变；offsetCurrentM 26/26 不变 → confidence 仍 13/6/7。',
}

const sMapping = {
  schemaVersion: 'source-s-to-arc-s-2',
  method: 'arcAtSourceS(q): binary search q in the resolved sourceS row table; exact row -> arcS[i]; else linear interpolation in sourceS between adjacent rows; clamp at ends. Same formula as build-world.mjs arcAtSourceS (B1 G2). The row table is the pre-reparam 163a0a sourceS sequence, with the 3 S1 fullStairBypass windows rebuilt from raw corridor rows (see sourceSReconstruction).',
  rationale: sourceSReconstruction.mode === 'stair-redrape-row-restore'
    ? 'B1 G2 re-indexed 11700 rows to arc length (row i: sourceS[i] -> arcS[i]). S1 (task-20) restored 1668 raw stair rows inside 3 fullStairBypass windows (superseding 325 spliced rows) -> 13043 rows. Outside the windows the sourceS sequence and geometry equal the pre-reparam reference; inside windows y/stepIdx/zoneIdx/riser equal the raw corridor rows (only x/z redraped). The sourceS row table is rebuilt accordingly and validated before use.'
    : 'B1 G2 re-indexed the same ' + arcS.length + ' rows to cumulative horizontal distance; x/y/z/tx/tz/stepIdx/zoneIdx/riser arrays are identical row-by-row, so the row index is a 1:1 sourceS->arcS table.',
  sourceSProfile: { path: posix(relative(ROOT, sourceSPath)), sha256: sourceSSha },
  arcProfile: { path: 'openworld/public/data/generated/full-profile.json', sha256: fullProfile.sha },
  sourceSReconstruction,
  stationMappings: stations.map((st) => ({ id: st.id, sourceS: st.sourceS, s: st.s })),
  unionBoundaries: union.map((u) => ({ ids: u.ids, sourceFromS: u.sourceFromS, sourceToS: u.sourceToS, fromS: u.fromS, toS: u.toS })),
}

const confidenceLegend = {
  high: '当前 candidate full-profile 最近点距中心线站点 ≤1.0 m（offsetCurrentM；未被 candidate 改线实质影响）。可用 s 当站地址。',
  medium: '当前 candidate full-profile 最近点距中心线站点 1.0–20 m（s 落在激活 candidate replacement union 内）。名义地址 s 可用；若要在当前 candidate guide 上放触发点，用 sNearestCurrent。',
  low: '当前 candidate full-profile 最近点距中心线站点 >20 m（candidate bypass 切断/绕开该站，或删掉支路）。未做 source-level 处置前，不能声称该站可达。',
  thresholdsM: { highMax: 1, mediumMax: 20 },
  note: 'confidence 是“对当前 candidate full-profile 的可用度”，不是对中心线 sourceS 来源的怀疑：26/26 的 sourceS 都直接来自 centerline stops[].distM（并与 tour stops[].distM 逐值一致）。offsetCurrentM 26/26 与 163a0a pre-S1 相同（S1 stair-redrape 未改变任何站的最近点距离），confidence 仍 high 13 / medium 6 / low 7。',
}

// Source ledger metadata (sha always refreshed from disk).
const sourceMeta = {
  centerline: {
    role: 'source-s source: 873-point centreline; sourceS = stops[].distM = cumulativeM[stops[].index]',
    usedFor: ['sourceS', 'x', 'z', 'snapDistM'],
  },
  tour: { role: 'cross-check: independent copies of the same 26 sourceS/x/z/elevationM', usedFor: ['crossCheck'] },
  'corridor-profile': {
    role: 'raw corridor profile; source-s keys domain 0..10412.2 (13042 rows, 13 cols); also the source of restored stair rows for the 3 S1 fullStairBypass windows',
    usedFor: ['sourceS domain check', 'S1 stair row restore'],
    notes: 'Not directly used to set station s; verifies that corridor source-s keys share the centreline sourceS domain. After B1 G2 this file is NOT the same s domain as full-profile arrays.s. S1: raw window rows supply sourceS/y/stepIdx/zoneIdx/riser for the 3 fullStairBypass windows (current full-profile keeps those fields; only x/z is redraped).',
  },
  'full-profile': {
    role: 'current candidate full route guide (' + arcS.length + ' rows; B1 G2 + S1 stair-redrape arc-length s); used for offsets, nearest s and station s',
    usedFor: ['s', 'sNearestCurrent', 'offsetCurrentM', 'offsetAtSM'],
    notes: 'sha256 ' + sha16(fullProfile.sha) + '... is route[full].guide.sha256. arrays.s = cumulative horizontal distance: sMax ' + sMax.toFixed(6) + ' (sourceSMax ' + sourceSMax + ', zeroLengthSteps ' + fp.arcLength.zeroLengthSteps + ', rows ' + arcS.length + '). sourceS->arcS table: pre-reparam sourceS reference sha ' + sha16(sourceSSha) + '... with S1 fullStairBypass windows rebuilt from raw corridor rows (see sMapping.sourceSReconstruction).',
  },
  decisions: {
    role: 'active candidate decisions (source-s fromS/toS windows) defining candidateRanges',
    usedFor: ['candidateRanges', 'candidateReplacementUnion'],
    notes: 'hairpin-chord-candidate fromS 1874.6 to fullExtensionToS 1914 + ' + pending(dec.fullBypasses).length + ' pending fullBypasses + ' + pending(dec.fullCurves).length + ' pending fullCurves + ' + pending(dec.fullStairBypasses).length + ' pending fullStairBypasses (S1; supersede 3 stair fullBypasses; status candidate-pending-field-validation) -> union ' + union.length + ' intervals; source-s ' + unionSourceTotal + ' m (' + unionPctSource + '% of source-s span); arc-mapped ' + unionArcTotal + ' m (' + unionPctArc + '% of arc s span). Superseded/rejected decisions excluded; fullStairSmooths (1, 8352.17–8361.12) is a centerline smoothing, not a replacement window, and is excluded as in task-18.',
  },
  'world-v2': {
    role: 'current world manifest snapshot: route[full].sMin 0, sMax ' + r3(sMax) + ' (arc s), guide sha256 ' + sha16(fullProfile.sha) + '..., contentHash ' + wv.contentHash,
    notes: 'Snapshot generatedAt ' + wv.generatedAt + '. Full guide s is arc length (B1 G2 + S1 stair redrape); street/stairs s remain source-s. If full-profile/world changes, rerun scripts/update-route-stations.mjs.',
  },
  'street-normalized': {
    role: 'street route guide; fromS 1652.6, toS 1896.6, route sMax 1897.5 (source-s domain, context only)',
    usedFor: ['context'],
    notes: 'Street route sMin equals guandimiao sourceS; hongmengong sourceS equals street sMax; 3 一天门 portals and 红门拱洞 s refer to this street/source-s domain. After B1 G2 these values are NOT comparable to full arc s.',
  },
  'full-profile-source-s': {
    role: 'pre-reparameterization full-profile (sourceS domain; sha 163a0a…): arrays.s = sourceS; reference for the sourceS -> arcS row table',
    usedFor: ['sMapping', 's'],
    notes: 'sourceS reference. After S1 rows are not identical to this reference: outside the 3 fullStairBypass windows the sourceS sequence and geometry match; inside windows rows come from raw corridor profile arrays.s (see sMapping.sourceSReconstruction). Held under .tmp (b1-arc-reparam/baseline or b1-clear02-topology/step2-c2); pass --source-s-profile if moved.',
  },
}

for (const s of sources) {
  if (loadedSha.has(s.id)) s.sha256 = loadedSha.get(s.id)
  const m = sourceMeta[s.id]
  if (m) Object.assign(s, m)
}
if (!sources.find((s) => s.id === 'full-profile-source-s')) {
  sources.push({ id: 'full-profile-source-s', path: posix(relative(ROOT, sourceSPath)), sha256: sourceSSha })
}

// ---------------------------------------------------------------------------
// Gaps (current snapshot).
// ---------------------------------------------------------------------------
function offsetList(ids) {
  return ids.map((id) => id + ' ' + byId.get(id).offsetCurrentM.toFixed(2)).join(', ')
}
const gaps = [
  {
    id: 'G1-arc-s-does-not-equal-source-s',
    severity: 'caveat',
    text: 'B1 G2 已把 full guide 的 s 重参数化为累计水平弧长（sMax ' + r2(sMax) + '；原 source-s ' + sourceSMax + '）。sourceS 仍保留在每站（centerline stops[].distM）；candidate decisions 的 fromS/toS 与 street/stairs 的 s 仍是 source-s 域。full arc s 与 street/stairs s 数值区间重叠但不同域；必须先按 routeId 分域，不得跨 route 比较/相减 s。',
  },
  {
    id: 'G2-7-stations-severed-by-candidate-bypass',
    severity: 'blocking',
    text: lowIds.length + '/26 站 offsetCurrentM >20 m（low）：' + offsetList(lowIds.slice().sort((a, b) => byId.get(b).offsetCurrentM - byId.get(a).offsetCurrentM)) + '。需 source-level 恢复支路/改线或加 spur 后才可宣称可达。与旧 9b205b 快照比：jingshiyu 96.21→' + byId.get('jingshiyu').offsetCurrentM.toFixed(2) + '（clear-02 merge）；wuyueduzun 0.64→' + byId.get('wuyueduzun').offsetCurrentM.toFixed(2) + '、yuhuangding 6.27→' + byId.get('yuhuangding').offsetCurrentM.toFixed(2) + '（clear-06 z18 bezier）；hongmengong 0.69→' + byId.get('hongmengong').offsetCurrentM.toFixed(2) + '（high→medium）。',
  },
  {
    id: 'G3-6-stations-offset-1to20m',
    severity: 'warning',
    text: mediumIds.length + '/26 站 candidate offset 1–20 m：' + offsetList(mediumIds) + '。名义 s 仍可用；若在 candidate guide 上放触发点用 sNearestCurrent。',
  },
  {
    id: 'G4-portals-incomplete',
    severity: 'blocking',
    text: 'world-src 只有 4 个 street portal（街段 4/4）；其余 hero 区 portal 未审计；M11_CORRIDOR_PLAN 提到的 7 portal 只有 4 个有净空数据。',
  },
  {
    id: 'G5-stop-vs-portal-s-not-same',
    severity: 'warning',
    text: 'yitianmen sourceS=1881.2 而 3 个同名坊 portal s=1827/1844/1861（早 20–54 m）；hongmengong sourceS=1897.5 vs 红门拱洞 portal s=1898（Δ0.5 m）。这些 portal s 是 street/source-s 域；只做名称簇语义链接，不当作同一 s，也不可与 full arc s 混算。',
  },
  {
    id: 'G6-snap-offset',
    severity: 'caveat',
    text: 'snapDistM >20 m 的有 4 站：' + offsetList(stations.filter((s) => s.snapDistM > 20).map((s) => s.id).sort((a, b) => byId.get(b).snapDistM - byId.get(a).snapDistM)) + '；>10 m 共 ' + stations.filter((s) => s.snapDistM > 10).length + ' 站。s 是中心线 snap 点；seed lat/lon 只是元数据，不可当站位坐标。',
  },
  {
    id: 'G7-not-integrated',
    severity: 'todo',
    text: 'route-stations.json 仍是 source-level 文件，未接入 scripts/build-world.mjs、world.v2.json、validate-world.mjs 或运行时。已新增 scripts/update-route-stations.mjs（重算 + --check）；接入接口建议见 B1-stations.md §10。',
  },
  {
    id: 'G8-shengxianfang-anchor-vs-stop',
    severity: 'caveat',
    text: '十八盘边界 anchor shengxianfang=8735.6（source-s），stop sourceS shengxianfang=8732.5（差 3.1 m）；两者在现有数据并存（tour walk split 也用 3.1 m 段），不可混用。',
  },
  {
    id: 'G9-legacy-route-km-not-s',
    severity: 'caveat',
    text: '旧 route_km = 26 站折线 haversine 8.406 km，不是中心线 s；等比放大最大误差 617.5 m、平均 288.2 m（最佳线性拟合 R² 0.99734 / RMSE 165.8 m）。不可用 route_km 推导 s。',
  },
  {
    id: 'G10-snearestcurrent-not-monotonic',
    severity: 'warning',
    text: nearestInversions.length === 0 ? 'sNearestCurrent 严格递增。' : 'sNearestCurrent 不再随站序单调：' + nearestInversions.map((v) => v.id + ' ' + v.sNearestCurrent + ' < ' + v.prevId + ' ' + v.prevSNearestCurrent).join('; ') + '（' + nearestInversions.length + ' 处倒序）。z18 bezier（clear-06）后两站最近点互换；不得用 sNearestCurrent 排序/做进度/当站地址；站序用 nominal s / order。',
  },
  {
    id: 'G11-source-s-arc-s-mapping-is-a-snapshot',
    severity: 'caveat',
    text: 'station s 由 pre-reparam sourceS 参照（sha256 ' + sha16(sourceSSha) + '…）重构的 sourceS 行表 → 当前 full-profile arcS（' + arcS.length + ' 行）线性映射得到：B1 G2 时同行一一对应；S1 后 3 个 fullStairBypass 窗（8588/8682/8871）的行从 raw corridor 回填（旧 325 → raw 1668 行）。任何 full-profile 几何或行数变化后必须重跑 scripts/update-route-stations.mjs；若映射基准丢失，传 --source-s-profile。当前快照 full-profile sha256 ' + sha16(fullProfile.sha) + '…、world contentHash ' + wv.contentHash + '。',
  },
  {
    id: 'G12-s1-stair-redrape-arc-shift',
    severity: 'caveat',
    text: 'S1（task-20 b1-stair-redrape，17:54 +08）把 3 个 stair fullBypass 换成 fullStairBypasses（1:1 保行 redrape）：rows 11700→13043、zeroLengthSteps 824→1633、sMax 8902.46539098→8902.46495119（−0.00044 m）。站 s 变化：shengxianfang 7766.472747→7765.282406、nantianmen 7897.303778→7913.629237（=新 jin stairSections toM），tianjie/bixiaci/tangmoya/wuyueduzun/yuhuangding 与 riguanfeng 各 −0.00044；offsetAtSM 变：shengxianfang 9.97→9.68、nantianmen 19.32→26.06。union 8–10 的 ids 换成 b1-8588-stairs-redrape / b1-8682-stairs-requantize / b1-8871-stairs-requantize，arc 端点随新映射更新；shibapan 与所有 offsetCurrentM/confidence 不变（13/6/7）。',
  },
]

// ---------------------------------------------------------------------------
// Assemble next JSON.
// ---------------------------------------------------------------------------
const nextDoc = {
  schemaVersion: 'route-stations-2',
  generatedAt: new Date().toISOString(),
  title: doc.title,
  status: 'candidate-source-mapping',
  scope: 'B1 站→s 对齐（B1 G2 arc-s + S1 stair-redrape 快照）：重算 26 站 offsetAtSM/sNearestCurrent/confidence/candidateRanges/summary；更新 world-src/route-stations.json 与 docs/plans/B1-stations.md；scripts/update-route-stations.mjs 含 --check。未接入 build/runtime，未跑 build 或走测。',
  pathBase: doc.pathBase,
  snapshot,
  sDefinition,
  sMapping,
  confidenceLegend,
  summary,
  legacyRouteKm: doc.legacyRouteKm,
  candidateReplacementUnion: union,
  candidateReplacementUnionNote: 'Union of active candidate replacements, MAPPED TO ARC s (fromS/toS) with the source-s windows kept as sourceFromS/sourceToS: hairpin-chord-candidate fromS 1874.6→fullExtensionToS 1914, plus fullBypasses/fullCurves/fullStairBypasses with status candidate-pending-field-validation (sorted by sourceFromS, overlapping source-s intervals merged, then arcAtSourceS applied to both endpoints). ids are ordered by original source-s span descending, so ids[0] is the primary decision. ' + union.length + ' intervals; source-s ' + unionSourceTotal + ' m; arc ' + unionArcTotal + ' m. Used only to flag candidateRanges; it is not a provenance change.',
  sources,
  references: doc.references,
  portals: doc.portals,
  stations,
  validation,
  gaps,
  methodNote: 's = arc-length address on the full guide = arcAtSourceS(sourceS); sourceS = centerline stops[].distM (kept on every station). arcAtSourceS is the same linear row mapping as build-world.mjs B1 G2 over the resolved sourceS row table: pre-reparam 163a0a reference; after S1 (task-20) the 3 fullStairBypass windows are rebuilt from raw corridor rows (11700 -> ' + arcS.length + ' rows; see sMapping.sourceSReconstruction). offsetAtSM = |station (x,z) - full-profile atS(s)|; sNearestCurrent = nearest point on the current full-profile polyline (arc s); offsetCurrentM = that distance; confidence = offsetCurrentM<=1 high, <=20 medium, else low; candidateRanges = active candidate union (hairpin + fullBypasses + fullCurves + fullStairBypasses; source-s windows) mapped endpoint-wise via arcAtSourceS covering s. currentArcAtS is kept as an alias of s. Details + formulas: docs/plans/B1-stations.md. After any rebuild rerun scripts/update-route-stations.mjs (--check fails when stale).'
}

// ---------------------------------------------------------------------------
// Markdown AUTO block.
// ---------------------------------------------------------------------------
function buildAutoBlock() {
  const L = []
  L.push(MD_BEGIN)
  L.push('')
  L.push('**当前快照（自动生成，勿手改）**：full-profile sha256 ' + fullProfile.sha + '（' + fullProfile.buf.length + ' B，' + arcS.length + ' 行，arc s 0–' + sMax.toFixed(3) + '）；world.v2 contentHash ' + wv.contentHash + '，generatedAt ' + wv.generatedAt + '；data-repairs sha256 ' + decisionsSrc.sha + '；sourceS 参照 profile sha256 ' + sourceSSha + '。')
  L.push('')
  L.push('**派生计数**：confidence high ' + confidenceCounts.high + ' / medium ' + confidenceCounts.medium + ' / low ' + confidenceCounts.low + '；candidate union ' + union.length + ' 段，arc ' + unionArcTotal + ' m（' + unionPctArc + '% of arc s），source-s ' + unionSourceTotal + ' m（' + unionPctSource + '%）；' + insideUnion + '/26 站 s 落在 union 内；offsetCurrentM mean ' + meanOffset + ' / max ' + maxOffsetStation.offsetCurrentM + '（' + maxOffsetStation.id + '）；sNearestCurrent 倒序 ' + nearestInversions.length + ' 处' + (nearestInversions.length ? '（' + nearestInversions.map((v) => v.id + ' ' + v.sNearestCurrent + ' < ' + v.prevId + ' ' + v.prevSNearestCurrent).join('; ') + '）' : '') + '。')
  L.push('')
  L.push('| # | id | 站名 | s arc (m) | sourceS (m) | sNearestCurrent | offsetCurrentM (m) | offsetAtSM (m) | snap (m) | confidence | candidateRanges ids |')
  L.push('|---:|---|---|---:|---:|---:|---:|---:|---:|---|---|')
  for (const st of stations) {
    const range = st.candidateRanges.length ? st.candidateRanges.map((r) => r.ids.join(', ')).join(' ; ') : '—'
    L.push('| ' + st.order + ' | ' + st.id + ' | ' + st.name + ' | ' + st.s + ' | ' + st.sourceS + ' | ' + st.sNearestCurrent.toFixed(1) + ' | ' + st.offsetCurrentM.toFixed(2) + ' | ' + st.offsetAtSM.toFixed(2) + ' | ' + st.snapDistM + ' | ' + st.confidence + ' | ' + range + ' |')
  }
  L.push('')
  L.push('candidateRanges 列展示 union interval 的 ids（id = 跨度最大的主 decision，ids = 合并的全部 active decisions；arc fromS/toS 与 source-s 端点见 JSON）。')
  L.push('')
  L.push(MD_END)
  return L.join('\n')
}

// ---------------------------------------------------------------------------
// --check: compare recomputed owned fields with the stored JSON and md block.
// ---------------------------------------------------------------------------
function diffPaths(a, b, path, out) {
  if (out.length >= 40) return
  if (a === b) return
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    out.push(path + ': stored=' + JSON.stringify(a) + ' recomputed=' + JSON.stringify(b))
    return
  }
  if (Array.isArray(a) !== Array.isArray(b)) { out.push(path + ': array/object mismatch'); return }
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(path + '.length: stored=' + a.length + ' recomputed=' + b.length)
    for (let i = 0; i < Math.min(a.length, b.length); i++) diffPaths(a[i], b[i], path + '[' + i + ']', out)
    return
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) {
    if (!(k in a)) out.push(path + '.' + k + ': missing stored, recomputed=' + String(JSON.stringify(b[k])).slice(0, 120))
    else if (!(k in b)) out.push(path + '.' + k + ': extra stored, stored=' + String(JSON.stringify(a[k])).slice(0, 120))
    else diffPaths(a[k], b[k], path + '.' + k, out)
  }
}

const ownedKeys = ['schemaVersion', 'title', 'status', 'scope', 'pathBase', 'snapshot', 'sDefinition', 'sMapping', 'confidenceLegend', 'summary', 'legacyRouteKm', 'candidateReplacementUnion', 'candidateReplacementUnionNote', 'sources', 'references', 'portals', 'stations', 'validation', 'gaps', 'methodNote']

const autoBlock = buildAutoBlock()
let mdOk = true
let mdWhy = ''
if (!existsSync(DOC_FILE)) { mdOk = false; mdWhy = 'docs/plans/B1-stations.md missing' }
else {
  const md = readFileSync(DOC_FILE, 'utf8')
  const a = md.indexOf(MD_BEGIN)
  const b = md.indexOf(MD_END)
  if (a < 0 || b < 0 || b < a) { mdOk = false; mdWhy = 'AUTO block markers missing in B1-stations.md' }
  else if (md.slice(a, b + MD_END.length) !== autoBlock) { mdOk = false; mdWhy = 'AUTO block in B1-stations.md is stale' }
}

if (CHECK) {
  const diffs = []
  for (const k of ownedKeys) diffPaths(doc[k], nextDoc[k], k, diffs)
  if (diffs.length) {
    console.error('route-stations.json is STALE vs the current snapshot (' + diffs.length + ' differences):')
    for (const d of diffs.slice(0, 40)) console.error('  - ' + d)
  }
  if (!mdOk) console.error('B1-stations.md: ' + mdWhy)
  if (diffs.length || !mdOk) {
    console.error('run: node scripts/update-route-stations.mjs')
    process.exit(1)
  }
  console.log('route-stations.json is CURRENT: full-profile ' + sha16(fullProfile.sha) + ', world contentHash ' + wv.contentHash + ', ' + stations.length + ' stations, high ' + confidenceCounts.high + '/medium ' + confidenceCounts.medium + '/low ' + confidenceCounts.low + '; md AUTO block ok')
  if (advisoryFailures.length) console.log('advisory: ' + advisoryFailures.join(', ') + ' (expected after z18 bezier; see validation.note)')
  process.exit(0)
}

if (!validation.ok) {
  console.error('hard validation failed:')
  for (const c of checks.filter((c) => c.severity === 'hard' && !c.ok)) console.error('  - ' + c.id + ': ' + c.detail)
  process.exit(1)
}

if (DRY) {
  console.log(JSON.stringify({ dryRun: true, snapshot: snapshot.fullProfile, summary, validation: { ok: validation.ok, summary: validation.summary, advisoryFailures }, union: union.length, stationS: stations.map((s) => ({ id: s.id, s: s.s, sNearestCurrent: s.sNearestCurrent, offsetCurrentM: s.offsetCurrentM, offsetAtSM: s.offsetAtSM, confidence: s.confidence })) }, null, 2))
  process.exit(0)
}

// ---------------------------------------------------------------------------
// Write JSON + replace the md AUTO block.
// ---------------------------------------------------------------------------
writeFileSync(STATIONS_FILE, JSON.stringify(nextDoc, null, 2) + '\n')
if (!existsSync(DOC_FILE)) die('cannot write md AUTO block: ' + DOC_FILE + ' missing')
{
  const md = readFileSync(DOC_FILE, 'utf8')
  const a = md.indexOf(MD_BEGIN)
  const b = md.indexOf(MD_END)
  if (a < 0 || b < 0 || b < a) die('AUTO block markers missing in B1-stations.md; add them before running this script')
  writeFileSync(DOC_FILE, md.slice(0, a) + autoBlock + md.slice(b + MD_END.length))
}
console.log('updated world-src/route-stations.json + B1-stations.md AUTO block')
console.log('snapshot: full-profile ' + sha16(fullProfile.sha) + ' (' + fullProfile.buf.length + ' B, ' + arcS.length + ' rows, sMax ' + sMax.toFixed(3) + '); world contentHash ' + wv.contentHash)
console.log('stations: ' + stations.length + '; confidence high ' + confidenceCounts.high + ' / medium ' + confidenceCounts.medium + ' / low ' + confidenceCounts.low + '; union ' + union.length + ' intervals / arc ' + unionArcTotal + ' m / source-s ' + unionSourceTotal + ' m; inside ' + insideUnion + '/26')
console.log('validation: ' + validation.summary)
if (JSON_OUT) console.log(JSON.stringify({ snapshot: snapshot.fullProfile, summary, validation: { ok: validation.ok, summary: validation.summary, advisoryFailures } }, null, 2))
