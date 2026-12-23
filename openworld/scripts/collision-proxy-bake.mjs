#!/usr/bin/env node
/**
 * scripts/collision-proxy-bake.mjs -- B2 W1 collider-proxy-v1 adoption bake.
 *
 * Pure Node (no runtime code is imported). Deterministic: no Date.now(), no
 * randomness, no timestamps in any bake output.
 *
 * Sources (read only):
 *   public/data/world.v2.json (or the in-memory worldV2 passed by build-world)
 *   public/data/generated/street.normalized.json
 *   public/data/street/street-layout.json, public/data/street/street-colliders.json
 *   public/data/street/cells/street-{a,b,c}.colliders.json
 *   public/data/corridor/profile.json
 *   public/data/generated/full-profile.json
 *   world-src/collision-design/stairs-guardrail.json
 *   worldV2.decisions (data-repairs + world-src/decisions/b2-collision.json)
 *
 * Writes ONLY:
 *   public/data/collision/<cellId>.collider-proxy.json   (80 docs)
 *   (the manifest itself is written by build-world, not by this module)
 *
 * CLI:
 *   node scripts/collision-proxy-bake.mjs --self-check --world public/data/world.v2.b2.json --report <path>
 *   node scripts/collision-proxy-bake.mjs --help
 *
 * Design: docs/plans/B2-adoption-plan.md section 4; contract: docs/plans/B2-collision-contract.md.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const DATA_DIR = join(ROOT, 'public', 'data')

export const COLLIDER_PROXY_FORMAT = 'collider-proxy-v1'
export const COLLIDER_PROXY_GENERATOR = 'b2-collision-proxy-bake v1'
export const STREET_CANDIDATE_GENERATOR = 'b2-street-collider-candidate v1'
export const ROUTE_ORDER = Object.freeze(['street', 'stairs', 'full'])
export const COLLISION_DIR_REL = 'collision'
export const STAGED_WORLD_FILE = 'world.v2.b2.json'
export const CANONICAL_WORLD_FILE = 'world.v2.json'
export const GUARDRAIL_SOURCE_ID = 'stairs-guardrail-design'
export const GUARDRAIL_DECISION_ID = 'b2-stairs-guardrail-candidate'
export const GUARDRAIL_NOTE = 'B2 QA guardrail candidate; replace with source-derived rail artwork/collision in C.'
export const STAIR_RISER_DECISION_ID = 'stairs-riser-omit'
export const B2_DECISIONS_FILE = 'world-src/decisions/b2-collision.json'
export const GUARDRAIL_DESIGN_FILE = 'world-src/collision-design/stairs-guardrail.json'
export const STREET_TAIL_EXTENSION_DECISION_ID = 'b2-street-tail-extension-candidate'
export const STREET_TAIL_EXTENSION_DESIGN_FILE = 'world-src/collision-design/street-tail-extension.json'
export const FOLD_MITIGATION_DECISION_ID = 'b2-stairs-fold-mitigation-candidate'
export const FOLD_MITIGATION_DESIGN_FILE = 'world-src/collision-design/stairs-fold-mitigation.json'
export const FOLD_MITIGATION_REVISION = 'Q05-G1b'
export const STREET_FOLD_MITIGATION_DECISION_ID = 'b2-street-fold-mitigation-candidate'
export const STREET_FOLD_MITIGATION_DESIGN_FILE = 'world-src/collision-design/street-fold-mitigation.json'
export const STREET_FOLD_MITIGATION_REVISION = 'Q05-G1b-street'

const EPS = 1e-9
const STREET_LATS = [-2.7, 0, 2.7]
const STREET_DYS = [0, 0.035, 0]
const STAIRS_LATS = [-2.3, 0, 2.3]
const STAIRS_DYS = [0, 0.018, 0]
const FULL_LATS = [-2.3, 0, 2.3]
const LAMBDA7 = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]
const Q04_STEP_M = 0.25
const COVERAGE_TOL = 1e-9 // same numeric tolerance as validateColliderProxyDocument sameValue

function fail(message) { throw new Error('collision-proxy-bake: ' + message) }
function assert(cond, message) { if (!cond) fail(message) }
function compareCodeUnit(a, b) { return a < b ? -1 : a > b ? 1 : 0 }
export function sha16(buf) { return createHash('sha256').update(buf).digest('hex').slice(0, 16) }
export function round9(x) { return Math.round(x * 1e9) / 1e9 }

function roundYaw(yaw) {
  const out = round9(yaw)
  if (out > Math.PI) return Math.PI
  if (out < -Math.PI) return -Math.PI
  return out
}

function routeById(world, id) { return (world.routes || []).find((r) => r.id === id) }

// ---------------------------------------------------------------------------
// 1. Deterministic serialisation (lifted verbatim from the street candidate builder)
// ---------------------------------------------------------------------------
function isLeaf(v) {
  return v === null || typeof v !== 'object' || Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object')
}
function dump(v) {
  if (isLeaf(v)) return JSON.stringify(v)
  if (Array.isArray(v)) {
    const parts = v.map((x) => JSON.stringify(x))
    if (v.every((x) => x === null || typeof x !== 'object' || !Array.isArray(x) && Object.values(x).every(isLeaf))) {
      if (JSON.stringify(v).length <= 200) return JSON.stringify(v)
    }
    return '[' + String.fromCharCode(10) + v.map((x) => '  ' + dump(x).split(String.fromCharCode(10)).join(String.fromCharCode(10) + '  ')).join(',' + String.fromCharCode(10)) + String.fromCharCode(10) + ']'
  }
  const keys = Object.keys(v)
  const oneLine = JSON.stringify(v)
  if (oneLine.length <= 260 && keys.every((k) => isLeaf(v[k]))) return oneLine
  return '{' + String.fromCharCode(10) + keys.map((k) => '  ' + JSON.stringify(k) + ': ' + dump(v[k]).split(String.fromCharCode(10)).join(String.fromCharCode(10) + '  ')).join(',' + String.fromCharCode(10)) + String.fromCharCode(10) + '}'
}

/** Candidate-compatible pretty serialisation: leaf arrays inline, objects 2-space, trailing newline. */
export function serializeColliderDoc(doc) {
  return dump(doc) + String.fromCharCode(10)
}

function countSemantic(proxies) {
  const counts = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  for (const p of proxies) {
    assert(Object.prototype.hasOwnProperty.call(counts, p.semantic), 'unknown semantic ' + JSON.stringify(p.semantic))
    counts[p.semantic] += 1
  }
  return counts
}

/**
 * Build the world.v2 cell collision layer summary for one document.
 * URL convention: collision/<cellId>.collider-proxy.json (relative to public/data).
 */
export function buildCollisionLayer(docBuf, doc, url) {
  const buf = Buffer.isBuffer(docBuf) ? docBuf : Buffer.from(docBuf, 'utf8')
  const bytes = buf.length
  const rel = url || COLLISION_DIR_REL + '/' + doc.cellId + '.collider-proxy.json'
  const rec = { schemaVersion: COLLIDER_PROXY_FORMAT, url: rel, bytes, sha256: sha16(buf) }
  return {
    format: COLLIDER_PROXY_FORMAT,
    bytes,
    records: [rec],
    proxies: doc.proxies.length,
    semanticCounts: countSemantic(doc.proxies),
    portals: doc.portals.length,
    overlapM: doc.overlapM,
  }
}

// ---------------------------------------------------------------------------
// 2. Boundary station interpolation (shared helper; section 4.5)
// ---------------------------------------------------------------------------
/**
 * Linear interpolation / endpoint extrapolation of one station from rows.
 * rows: [{s,x,y,z,tx,tz}] strictly increasing by s (already riser-filtered).
 * Returns a new row with round9 values and a normalised (tx,tz).
 */
export function boundaryStation(rows, s) {
  assert(Array.isArray(rows) && rows.length >= 2, 'boundaryStation needs >= 2 rows')
  const n = rows.length
  let i
  if (s <= rows[0].s) i = 0
  else if (s >= rows[n - 1].s) i = n - 2
  else {
    let lo = 0
    let hi = n - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (rows[mid].s < s) lo = mid + 1
      else hi = mid
    }
    i = lo - 1
  }
  const a = rows[i]
  const b = rows[i + 1]
  const ds = b.s - a.s
  assert(ds > 0, 'boundaryStation: non-increasing rows at ' + i)
  const t = (s - a.s) / ds
  const out = { s: round9(s) }
  for (const key of ['x', 'y', 'z', 'tx', 'tz']) out[key] = a[key] + (b[key] - a[key]) * t
  const h = Math.hypot(out.tx, out.tz)
  assert(h > 0.5, 'boundaryStation: degenerate tangent at s=' + s)
  out.tx = round9(out.tx / h)
  out.tz = round9(out.tz / h)
  out.x = round9(out.x)
  out.y = round9(out.y)
  out.z = round9(out.z)
  return out
}

/**
 * Add the sLo/sHi boundary stations to the source rows inside [sLo, sHi].
 * Returns { rows, inserted: [{s, role:'sLo'|'sHi'}] }; rows is strictly increasing.
 * At most 2 new stations are inserted per cell; an existing row within eps is reused.
 */
export function addBoundaryStations(rows, sLo, sHi, eps = 1e-9) {
  assert(Array.isArray(rows) && rows.length >= 2, 'addBoundaryStations needs >= 2 rows')
  for (let i = 1; i < rows.length; i++) assert(rows[i].s > rows[i - 1].s, 'addBoundaryStations: rows.s must be strictly increasing at ' + i)
  assert(Number.isFinite(sLo) && Number.isFinite(sHi) && sLo < sHi, 'addBoundaryStations: bad sLo/sHi')
  const inside = rows.filter((r) => r.s >= sLo - eps && r.s <= sHi + eps)
  assert(inside.length >= 2, 'addBoundaryStations: fewer than 2 source rows inside [' + sLo + ', ' + sHi + ']')
  const hasLo = Math.abs(inside[0].s - sLo) <= eps
  const hasHi = Math.abs(inside[inside.length - 1].s - sHi) <= eps
  const out = []
  const inserted = []
  if (!hasLo) { out.push(boundaryStation(rows, sLo)); inserted.push({ s: round9(sLo), role: 'sLo' }) }
  for (const r of inside) out.push(r)
  if (!hasHi) { out.push(boundaryStation(rows, sHi)); inserted.push({ s: round9(sHi), role: 'sHi' }) }
  for (let i = 1; i < out.length; i++) assert(out[i].s > out[i - 1].s, 'addBoundaryStations: not strictly increasing at ' + i)
  assert(inserted.length <= 2, 'addBoundaryStations: more than 2 inserted boundary stations')
  return { rows: out, inserted }
}

/** Q-04 groundY for one ramp shape: contract section 9.0. Returns y or null when undefined. */
export function rampGroundY(shape, s, lambda) {
  if (!shape || shape.type !== 'ramp') return null
  const R = shape.rows
  const lats = shape.lats
  const dys = shape.dys
  const n = R.s.length
  if (s < R.s[0] - COVERAGE_TOL || s > R.s[n - 1] + COVERAGE_TOL) return null
  if (lambda < lats[0] - 1e-12 || lambda > lats[lats.length - 1] + 1e-12) return null
  let lo = 0
  let hi = n - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (R.s[mid] < s) lo = mid + 1
    else hi = mid
  }
  let i = lo
  if (i >= n - 1) i = n - 2
  if (i > 0 && R.s[i] > s + 1e-12) i -= 1
  const denom = R.s[i + 1] - R.s[i]
  const t = denom > 0 ? Math.max(0, Math.min(1, (s - R.s[i]) / denom)) : 0
  const cy = R.y[i] + (R.y[i + 1] - R.y[i]) * t
  let j = 0
  while (j < lats.length - 2 && lambda > lats[j + 1]) j += 1
  const ld = lats[j + 1] - lats[j]
  const u = ld > 0 ? (lambda - lats[j]) / ld : 0
  return cy + dys[j] + (dys[j + 1] - dys[j]) * u
}

// ---------------------------------------------------------------------------
// 3. Street: lifted from public/data/collision-candidate/street-candidate-build.mjs
//    (must stay byte-identical to the 3 verified candidate docs)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 3a. Q05-G1b -- street ramp fold mitigation (2026-12-19, task-49)
// ---------------------------------------------------------------------------
// After the stairs fold fix (task-47) the independent quadDist reclassify of the
// 3671 snapshot leaves 59 street fold hits: street-b is a 1 m zigzag with four
// ~90 deg heading turns (94.5 deg at 1800.6, 67.9 at 1804.6, 66.5 at 1807.6,
// 89.3 at 1810.6) and street-c turns 64 deg at 1875.6 while the ribbon is 5.4 m
// wide. Per-row tangents were constant per run, so expandRampGrid cross-sections
// sweep through each other -> quadDist >= 2 ground fold hits in five clusters.
//
// Mitigation: local tangent-field smoothing ONLY (tx,tz) on the street lane
// points inside two s-windows: (tx_i,tz_i) = normalize(x[i+k]-x[i-k], z[i+k]-z[i-k]).
// x, y, z, s, lats, dys and row count are untouched -> Q-04 / Q-07 / Q-09
// centreline steering and portal s ranges are geometrically unchanged.
// Analytic re-scan: street Q-05 hits 109 (local 50, fold 59) -> 0.
//
// Design ledger: world-src/collision-design/street-fold-mitigation.json.
export function applyStreetFoldMitigation(pts, route, design) {
  assert(design && design.schemaVersion === 'street-fold-mitigation-design-1', 'street-fold-mitigation design missing/malformed')
  assert(design.decisionId === STREET_FOLD_MITIGATION_DECISION_ID, 'street-fold-mitigation design decisionId mismatch')
  assert(design.revision === STREET_FOLD_MITIGATION_REVISION, 'street-fold-mitigation design revision mismatch')
  assert(Array.isArray(design.windows) && design.windows.length > 0, 'street-fold-mitigation design has no windows')
  assert(Array.isArray(design.affectedCells) && design.affectedCells.length > 0, 'street-fold-mitigation design has no affectedCells')

  const before = pts.map((p) => p.slice())
  const report = { revision: design.revision, decisionId: design.decisionId, method: 'local tangent-field smoothing (tx,tz only; x,y,z,s unchanged)', windows: [] }
  const touched = new Set()
  for (const w of design.windows) {
    assert(typeof w.cellId === 'string' && route.cells.some((c) => c.id === w.cellId), 'street-fold-mitigation: unknown window cell ' + w.cellId)
    assert(Number.isInteger(w.k) && w.k >= 1 && w.k <= 32, 'street-fold-mitigation: bad k for ' + w.cellId + ' fromS ' + w.fromS)
    let i0 = -1
    let i1 = -1
    for (let i = 0; i < pts.length; i++) {
      if (i0 < 0 && Math.abs(pts[i][0] - w.fromS) <= 1e-9) i0 = i
      if (Math.abs(pts[i][0] - w.toS) <= 1e-9) i1 = i
    }
    assert(i0 >= 0, 'street-fold-mitigation: fromS ' + w.fromS + ' not found in street lane points')
    assert(i1 >= i0, 'street-fold-mitigation: toS ' + w.toS + ' before fromS ' + w.fromS)
    assert(i1 - i0 + 1 === w.rowCount, 'street-fold-mitigation: rowCount mismatch for ' + w.cellId + ' ' + w.fromS + '..' + w.toS + ' (got ' + (i1 - i0 + 1) + ', want ' + w.rowCount + ')')
    const cell = route.cells.find((c) => c.id === w.cellId)
    assert(w.fromS >= cell.s[0] && w.toS <= cell.s[1], 'street-fold-mitigation: window ' + w.fromS + '..' + w.toS + ' is not inside cell.s of ' + w.cellId)
    touched.add(w.cellId)
    let maxAngle = 0
    let maxAngleAtS = null
    for (let i = i0; i <= i1; i++) {
      const a = Math.max(0, i - w.k)
      const b = Math.min(pts.length - 1, i + w.k)
      const dx = pts[b][1] - pts[a][1]
      const dz = pts[b][3] - pts[a][3]
      const h = Math.hypot(dx, dz)
      assert(h > 1e-9, 'street-fold-mitigation: degenerate chord at s=' + pts[i][0])
      const tx = Number((dx / h).toFixed(6))
      const tz = Number((dz / h).toFixed(6))
      const dot = Math.max(-1, Math.min(1, tx * before[i][4] + tz * before[i][5]))
      const ang = Math.acos(dot) * 180 / Math.PI
      if (ang > maxAngle) { maxAngle = ang; maxAngleAtS = pts[i][0] }
      pts[i][4] = tx
      pts[i][5] = tz
    }
    report.windows.push({ cellId: w.cellId, fromS: w.fromS, toS: w.toS, rowCount: w.rowCount, k: w.k, maxTangentChangeDeg: +maxAngle.toFixed(2), maxTangentChangeAtS: maxAngleAtS })
  }
  assert([...touched].sort().join(',') === [...design.affectedCells].sort().join(','), 'street-fold-mitigation affectedCells mismatch: windows cover ' + [...touched].sort().join(',') + ', design says ' + [...design.affectedCells].sort().join(','))

  let maxAngle = 0
  let maxAngleAtS = null
  let changedRows = 0
  let maxAdjacentTurnDeg = 0
  let maxAdjacentTurnAtS = null
  for (let i = 0; i < pts.length; i++) {
    assert(pts[i][0] === before[i][0] && pts[i][1] === before[i][1] && pts[i][2] === before[i][2] && pts[i][3] === before[i][3], 'street-fold-mitigation must not change s,x,y,z at index ' + i)
    const changed = pts[i][4] !== before[i][4] || pts[i][5] !== before[i][5]
    const h = Math.hypot(pts[i][4], pts[i][5])
    // source tangents are rounded 4 dp (hypot ~0.99999, validator tolerance 0.01); smoothed tangents are 6 dp unit
    if (changed) assert(Math.abs(h - 1) <= 1e-6, 'street-fold-mitigation: non-unit smoothed tangent at s=' + pts[i][0] + ' h=' + h)
    else assert(Math.abs(h - 1) <= 0.01, 'street-fold-mitigation: pre-existing tangent outside validator tolerance at s=' + pts[i][0] + ' h=' + h)
    if (changed) changedRows += 1
    const dot = Math.max(-1, Math.min(1, pts[i][4] * before[i][4] + pts[i][5] * before[i][5]))
    const ang = Math.acos(dot) * 180 / Math.PI
    if (ang > maxAngle) { maxAngle = ang; maxAngleAtS = pts[i][0] }
    if (i > 0) {
      const pa = Math.atan2(pts[i - 1][5], pts[i - 1][4])
      const pb = Math.atan2(pts[i][5], pts[i][4])
      const d = Math.abs(((pb - pa + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180 / Math.PI
      if (d > maxAdjacentTurnDeg) { maxAdjacentTurnDeg = d; maxAdjacentTurnAtS = pts[i][0] }
    }
  }
  report.changedRows = changedRows
  report.totalRows = pts.length
  report.maxTangentChangeDeg = +maxAngle.toFixed(2)
  report.maxTangentChangeAtS = maxAngleAtS
  report.maxAdjacentTangentTurnAfterDeg = +maxAdjacentTurnDeg.toFixed(2)
  report.maxAdjacentTangentTurnAfterAtS = maxAdjacentTurnAtS
  report.sXYUnchanged = true
  return report
}

export function buildStreetProxyDocs(ctx) {
  const world = ctx.worldV2
  const route = routeById(world, 'street')
  assert(route, 'world.v2 has route street')
  assert(Array.isArray(route.cells) && route.cells.length === 3, 'street route has exactly 3 cells')
  const overlapM = route.streaming.groundOverlapM
  assert(overlapM === 1.2, 'route.streaming.groundOverlapM === 1.2 (got ' + overlapM + ')')
  assert(route.sMin === 1652.6 && route.sMax === 1897.5, 'street route span is [1652.6, 1897.5]')
  const cells = route.cells

  const normalized = ctx.normalized
  // clone: the Q05-G1b street fold mitigation below rewrites tx,tz in place (x,y,z,s untouched)
  const pts = normalized.lane.points.map((p) => p.slice())
  assert(Array.isArray(pts) && pts.length === 246, 'normalized lane.points has 246 rows (245 1 m-grid rows + D-02 tail endpoint 1897.5)')
  assert(normalized.lane.halfWidthM === 2.7, 'lane.halfWidthM === 2.7')
  assert(normalized.lane.repaired === true, 'lane is the repaired (normalized) guide')
  for (let i = 1; i < pts.length; i++) assert(pts[i][0] > pts[i - 1][0], 'lane.points.s strictly increasing at ' + i)
  const lastGuideS = pts[pts.length - 1][0]
  assert(lastGuideS === 1897.5, 'last lane.points s === 1897.5 (D-02 tail endpoint)')

  const rawColliders = ctx.rawColliders
  const layout = ctx.layout
  const rawIndex = new Map()
  for (let i = 0; i < rawColliders.colliders.length; i++) {
    const id = rawColliders.colliders[i].id
    assert(!rawIndex.has(id), 'raw street-colliders id unique: ' + id)
    rawIndex.set(id, i)
  }
  assert(rawColliders.colliders.length === 457, 'raw street-colliders has 457 records')
  assert(layout.portals.length === 4, 'street-layout has 4 portals')
  const openingsById = new Map(((rawColliders.openings) || []).map((o) => [o.id, o]))
  assert(openingsById.size === 4, 'street-colliders.openings has 4 entries (used only for yawRad)')

  const hairpinDecision = (world.decisions || []).find((d) => d.id === 'hairpin-chord-candidate')
  assert(hairpinDecision && Number.isFinite(hairpinDecision.fromS) && Number.isFinite(hairpinDecision.toS), 'hairpin-chord-candidate decision missing')
  const HAIRPIN = { id: hairpinDecision.id, fromS: hairpinDecision.fromS, toS: hairpinDecision.toS }
  const tailDesign = ctx.streetTailDesign
  assert(tailDesign && tailDesign.gap && tailDesign.rule && tailDesign.rule.addedRow, 'street-tail-extension-design missing')
  assert(tailDesign.decisionId === STREET_TAIL_EXTENSION_DECISION_ID, 'street-tail-extension-design decisionId mismatch')
  const TAIL = { id: STREET_TAIL_EXTENSION_DECISION_ID, fromS: tailDesign.gap.fromS, toS: tailDesign.gap.toS }
  assert(TAIL.fromS === 1896.6 && TAIL.toS === 1897.5, 'street tail extension range is [1896.6, 1897.5]')
  {
    const added = pts[pts.length - 1]
    const want = tailDesign.rule.addedRow
    for (let k = 0; k < 6; k++) assert(Math.abs(added[k] - want[k]) <= 1e-9, 'appended lane endpoint must equal the street-tail-extension design row (col ' + k + ')')
  }

  // Q05-G1b street fold mitigation (task-49): local tangent-field smoothing on lane points (tx,tz only).
  const streetFoldReport = applyStreetFoldMitigation(pts, route, ctx.streetFoldMitigation)
  const streetFoldAffected = new Set(ctx.streetFoldMitigation.affectedCells)

  function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b) }

  function interpolateStation(s) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      if (s < a[0] - EPS || s > b[0] + EPS) continue
      if (Math.abs(s - a[0]) <= EPS) return a.slice()
      if (Math.abs(s - b[0]) <= EPS) return b.slice()
      const t = (s - a[0]) / (b[0] - a[0])
      const out = a.map((v, k) => v + (b[k] - v) * t)
      const h = Math.hypot(out[4], out[5])
      assert(h > 0.5, 'interpolated tangent is sane at s=' + s)
      return [s, round9(out[1]), round9(out[2]), round9(out[3]), round9(out[4] / h), round9(out[5] / h)]
    }
    throw new Error('collision-proxy-bake: cannot interpolate station s=' + s + ' (outside guide span ' + pts[0][0] + '..' + lastGuideS + ')')
  }

  function buildGround(cell) {
    const sLo = round9(Math.max(route.sMin, cell.s[0] - overlapM))
    const sHi = round9(Math.min(route.sMax, cell.s[1] + overlapM))
    const included = pts.filter((p) => p[0] >= sLo - EPS && p[0] <= sHi + EPS)
    assert(included.length >= 2, cell.id + ' ramp has >= 2 guide stations')

    const rows = []
    const inserted = []
    if (included[0][0] - sLo > EPS) {
      const st = interpolateStation(sLo)
      rows.push(st)
      inserted.push(sLo)
    }
    for (const p of included) rows.push(p.slice())
    let coveredHi = included[included.length - 1][0]
    let tailGap = null
    if (sHi - coveredHi > EPS) {
      if (sHi <= lastGuideS + EPS) {
        rows.push(interpolateStation(sHi))
        inserted.push(sHi)
        coveredHi = sHi
      } else {
        // Do NOT extrapolate past the last guide station: the 0.9 m street tail gap is a
        // known data blocker (contract section 7.5-4) and must be fixed at source level.
        tailGap = [coveredHi, sHi]
      }
    }

    for (let i = 1; i < rows.length; i++) {
      const ds = rows[i][0] - rows[i - 1][0]
      assert(ds > 0 && ds <= 5, cell.id + ' ramp ds in (0,5] at ' + i + ': ' + ds)
      assert(!(ds < 0.05 && Math.abs(rows[i][2] - rows[i - 1][2]) > 0.05), cell.id + ' cycle riser at ' + i)
      const h = Math.hypot(rows[i][4], rows[i][5])
      assert(Math.abs(h - 1) <= 0.01, cell.id + ' ramp tangent unit at ' + i + ' hypot=' + h)
      const ang = Math.atan2(Math.abs(rows[i][2] - rows[i - 1][2]), ds) * 180 / Math.PI
      assert(ang <= 50, cell.id + ' ramp slope <= 50deg at ' + i + ' got ' + ang)
    }

    const decisionIds = []
    if (sLo < HAIRPIN.toS && sHi > HAIRPIN.fromS) decisionIds.push(HAIRPIN.id)
    if (sLo < TAIL.toS && sHi > TAIL.fromS) decisionIds.push(TAIL.id)
    if (streetFoldAffected.has(cell.id)) decisionIds.push(STREET_FOLD_MITIGATION_DECISION_ID)
    decisionIds.sort()
    const sourceRef = {
      sourceId: 'street-colliders',
      confidence: 'designed',
      license: 'MIT-project-original',
      pointer: '/lane/points',
    }
    if (decisionIds.length) sourceRef.decisionIds = decisionIds

    let notes = 'Rows from generated/street.normalized.json lane.points over [' + sLo + ', ' + coveredHi + ']'
      + (inserted.length ? ' with linearly interpolated endpoint station(s) at ' + inserted.join(', ') + ' (tangents normalised).' : '.')
    if (tailGap) {
      notes += ' Ends at the last lane.points row s=' + coveredHi + '; required sHi=' + sHi
      notes += ' is not covered (0.9 m Q-04 gap, contract §7.5-4). NOT extrapolated: known blocker, fix at source.'
    }
    if (sHi > TAIL.fromS + EPS && sLo < TAIL.toS - EPS) {
      notes += ' Tail s=1896.6→1897.5 is ' + TAIL.id + ': linear continuation of the hairpin-chord tangent (designed, not surveyed).'
    }
    if (streetFoldAffected.has(cell.id)) {
      notes += ' Q05-G1b street fold fix: tangent smoothing only (tx,tz); ' + STREET_FOLD_MITIGATION_DECISION_ID + '.'
    }
    assert(notes.length <= 400, cell.id + ' ramp notes <= 400 chars')

    const proxy = {
      id: cell.id + ':ramp:street-ground',
      kind: 'street-ground',
      semantic: 'ground',
      layer: 1,
      mask: 3840,
      shape: {
        type: 'ramp',
        rows: {
          s: rows.map((r) => r[0]),
          x: rows.map((r) => r[1]),
          y: rows.map((r) => r[2]),
          z: rows.map((r) => r[3]),
          tx: rows.map((r) => r[4]),
          tz: rows.map((r) => r[5]),
        },
        lats: STREET_LATS.slice(),
        dys: STREET_DYS.slice(),
      },
      sourceRef,
      notes,
    }
    const tailExtension = decisionIds.includes(TAIL.id) ? { decisionId: TAIL.id, fromS: TAIL.fromS, toS: TAIL.toS } : null
    return { proxy, sLo, sHi, coveredHi, inserted, tailGap, tailExtension, rowCount: rows.length, decisionIds }
  }

  function buildBoxes(cell) {
    const cellDoc = ctx.cellColliders[cell.id]
    assert(cellDoc && Array.isArray(cellDoc.colliders) && cellDoc.colliders.length > 0, cell.id + ' colliders non-empty')
    const list = cellDoc.colliders
    const expectedBodies = typeof cell.layers.collision.bodies === 'number'
      ? cell.layers.collision.bodies
      : (cell.stats && Number.isFinite(cell.stats.colliderBodies) ? cell.stats.colliderBodies - 1 : null)
    assert(expectedBodies === null || list.length === expectedBodies, cell.id + ' collider count == manifest bodies (' + expectedBodies + ')')
    const out = []
    for (const o of list) {
      const idx = rawIndex.get(o.id)
      assert(idx !== undefined, cell.id + ' collider ' + o.id + ' exists in raw street-colliders')
      const r = rawColliders.colliders[idx]
      assert(r.id === o.id, 'raw pointer id matches ' + o.id)
      assert(r.kind === o.kind, 'kind identical for ' + o.id)
      assert(eq(r.center, o.center) && eq(r.halfExtents, o.halfExtents) && r.yawRad === o.yawRad, 'center/halfExtents/yawRad identical for ' + o.id)
      out.push({
        id: cell.id + ':box:' + o.id,
        kind: o.kind,
        semantic: 'solid',
        layer: 2,
        mask: 3840,
        groupId: o.bayId,
        shape: { type: 'box', center: o.center.slice(), halfExtents: o.halfExtents.slice(), yawRad: o.yawRad },
        sourceRef: {
          sourceId: 'street-colliders',
          confidence: 'designed',
          license: 'MIT-project-original',
          pointer: '/colliders/' + idx,
        },
      })
    }
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    return out
  }

  function buildPortal(p, i, note) {
    const op = openingsById.get(p.id)
    assert(op, 'openings entry for ' + p.id)
    assert(p.open === true, 'portal ' + p.id + ' is open/passable in source')
    const portal = {
      id: p.id,
      name: p.name,
      s: p.s,
      sRange: p.clearanceS.slice(),
      clearWidthM: p.portalWidthM,
      clearHeightM: p.portalHeightM,
      center: p.centerlineWorld.slice(),
      yawRad: op.yawRad,
      passable: p.open === true,
      sourceRef: {
        sourceId: 'street-layout',
        confidence: 'designed',
        license: 'MIT-project-original',
        pointer: '/portals/' + i,
      },
    }
    if (note) portal.notes = note
    assert(!portal.notes || portal.notes.length <= 400, 'portal notes <= 400 chars')
    return portal
  }

  const PORTAL_NOTES = {
    'hongmen-arch': 'Source inconsistency (contract §7.5-1): s=1898 exceeds route sMax=1897.5 and sRange [1892.5,1897.5]; clearance is measured on sRange only. centerlineWorld xz is ~0.74 m from the last guide point (1897.5 after D-02 tail extension) and is not adjusted. WARN; source not modified.',
  }

  function portalsForCell(cell) {
    const hits = []
    for (let i = 0; i < layout.portals.length; i++) {
      const p = layout.portals[i]
      if (cell.s[0] < p.clearanceS[1] && cell.s[1] > p.clearanceS[0]) hits.push([p, i])
    }
    hits.sort((a, b) => (a[0].s - b[0].s) || (a[0].id < b[0].id ? -1 : a[0].id > b[0].id ? 1 : 0))
    return hits.map(([p, i]) => buildPortal(p, i, PORTAL_NOTES[p.id]))
  }

  const entries = []
  const buildInfo = []
  const interpolatedStations = []
  for (const cell of cells) {
    const g = buildGround(cell)
    const boxes = buildBoxes(cell)
    const portals = portalsForCell(cell)
    assert(typeof cell.layers.collision.bodies !== 'number' || boxes.length === cell.layers.collision.bodies, cell.id + ' box count matches manifest bodies')
    const proxies = [g.proxy].concat(boxes)
    assert(new Set(proxies.map((p) => p.id)).size === proxies.length, cell.id + ' proxy ids unique')
    assert(new Set(portals.map((p) => p.id)).size === portals.length, cell.id + ' portal ids unique')

    const notes = [
      'CANDIDATE ONLY — not referenced by public/data/world.v2.json; manifest, build scripts and runtime are unchanged.',
      'Built by public/data/collision-candidate/street-candidate-build.mjs from street-colliders + normalized lane + street-layout; see docs/plans/B2-street-candidate.md.',
    ]
    if (streetFoldAffected.has(cell.id)) {
      notes.push('Q05-G1b street fold mitigation (task-49): local tangent-field smoothing on the street lane points (tx,tz only; x,y,z,s unchanged) — street-fold-mitigation-design / ' + STREET_FOLD_MITIGATION_DECISION_ID + '. Analytic street Q-05 hits 109 -> 0 (fold 59 -> 0).')
    }
    if (cell.id === 'street-a') {
      notes.push('portals: none — no street-layout portal sRange intersects cell.s [' + cell.s[0] + ', ' + cell.s[1] + '].')
    } else if (cell.id === 'street-b') {
      notes.push('portals: yitianmen-fang, kongzi-denglinchu-fang — assigned by sRange intersection (cell.s[0] < sRange[1] && cell.s[1] > sRange[0]).')
      notes.push('tianjie-fang is NOT in this cell: its sRange [1859.15, 1862.85] is inside street-c. Contract §7.3 prose says street-b 3 / street-c 1, but its normative formula and validator Q-03 give street-b 2 / street-c 2; see docs/plans/B2-street-candidate.md.')
    } else if (cell.id === 'street-c') {
      notes.push('portals: tianjie-fang, hongmen-arch — assigned by sRange intersection (cell.s[0] < sRange[1] && cell.s[1] > sRange[0]).')
      notes.push('ground ramp tail s=1896.6→1897.5 is b2-street-tail-extension-candidate: linear continuation of the hairpin-chord tangent (designed, not surveyed). D-02 source-level fix; the Q-04 tail gap is closed.')
    }

    const doc = {
      schemaVersion: 'collider-proxy-v1',
      cellId: cell.id,
      routeId: 'street',
      s: cell.s.slice(),
      units: 'm',
      overlapM,
      generator: STREET_CANDIDATE_GENERATOR,
      notes,
      proxies,
      portals,
    }
    const text = serializeColliderDoc(doc)
    JSON.parse(text)
    const buf = Buffer.from(text, 'utf8')
    const info = {
      cellId: cell.id,
      routeId: 'street',
      sLo: g.sLo,
      sHi: g.sHi,
      coveredHi: g.coveredHi,
      rampRows: g.rowCount,
      insertedStations: g.inserted.map((s) => ({ s, role: Math.abs(s - g.sLo) <= EPS ? 'sLo' : 'sHi' })),
      tailGap: g.tailGap,
      tailExtension: g.tailExtension,
      decisionIds: g.decisionIds,
      boxes: boxes.length,
      rails: 0,
      proxies: proxies.length,
      portals: portals.map((p) => p.id),
    }
    entries.push({ cellId: cell.id, routeId: 'street', doc, text, buf, bytes: buf.length, sha16: sha16(buf), buildInfo: info })
    buildInfo.push(info)
    for (const st of info.insertedStations) interpolatedStations.push({ routeId: 'street', cellId: cell.id, s: st.s, role: st.role })
  }
  return { routeId: 'street', docs: entries, buildInfo, interpolatedStations, rails: 0, streetFoldMitigation: streetFoldReport }
}

// ---------------------------------------------------------------------------
// 4. Stairs: 11 ramp + 360 rail (legacy guard-wall loop moved into the bake)
// ---------------------------------------------------------------------------
function corridorRowAtS(arrays, s) {
  let lo = 0
  let hi = arrays.s.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (arrays.s[mid] < s) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** createCorridorGuide(profile, sMin, sMax).atS(s) semantics: clamp then lower_bound. */
function corridorGuideAtS(profile, route, s) {
  const clamped = Math.max(route.sMin, Math.min(route.sMax, s))
  const i = corridorRowAtS(profile.arrays, clamped)
  return { s: profile.arrays.s[i], x: profile.arrays.x[i], y: profile.arrays.y[i], z: profile.arrays.z[i], tx: profile.arrays.tx[i], tz: profile.arrays.tz[i] }
}

function nonRiserRows(arrays) {
  const rows = []
  for (let i = 0; i < arrays.s.length; i++) {
    if (arrays.riser[i] === 0) rows.push({ s: arrays.s[i], x: arrays.x[i], y: arrays.y[i], z: arrays.z[i], tx: arrays.tx[i], tz: arrays.tz[i] })
  }
  return rows
}

/** Independent oracle of the legacy stairs guard-wall loop (unrounded values). */
export function legacyStairsGuardrailOracle(profile, route) {
  const out = []
  for (const cell of route.cells) {
    let k = 0
    for (let s = cell.s[0] + 1.6; s < cell.s[1]; s += 3.6, k++) {
      const a = corridorGuideAtS(profile, route, s)
      const b = corridorGuideAtS(profile, route, Math.min(cell.s[1], s + 3.6))
      const cx = (a.x + b.x) / 2
      const cz = (a.z + b.z) / 2
      const cy = (a.y + b.y) / 2 + 0.62
      const yaw = Math.atan2(b.x - a.x, b.z - a.z)
      const nx = -a.tz
      const nz = a.tx
      const spanLen = Math.hypot(b.x - a.x, b.z - a.z)
      for (const side of [-1, 1]) {
        out.push({
          cellId: cell.id,
          k,
          side,
          center: [cx + nx * 2.48 * side, cy, cz + nz * 2.48 * side],
          halfExtents: [0.07, 0.7, spanLen / 2 + 0.2],
          yawRad: yaw,
        })
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// 4b. Q05-R1 -- walk-band-aware guardrail clip (2026-12-19)
// ---------------------------------------------------------------------------
// The legacy guard-wall loop places each 3.6 m guard chord with the *start tangent*
// normal (a.tx, a.tz). At the stairs switchbacks (8354-8356, 8588-8599, 8860-8872)
// that normal is not perpendicular to the chord, so the candidate box swings into
// the contract 1.5 m clearance band (section 9.3: 7 lambda x 0.25 m s-grid).
// Q-05 measured 6 rail hits (4 proxies); Q-09 got stuck on them.
//
// Candidates (ids, s/k, chord, yaw, halfExtents) are unchanged.  Every candidate
// box is tested against the contract Q-05 walk-band sample grid and, when a
// clearance ray would hit it, clipped along its local z to the longest
// clearance-ray-free sub-span (0.05 m clearance margin, >= 0.25 m span).
// No candidate moves laterally; no QA threshold changes.
export const GUARDRAIL_BAND_CLEARANCE_M = 0.05
export const GUARDRAIL_MIN_SPAN_M = 0.25

function lowerBoundS(sArr, s) {
  let lo = 0
  let hi = sArr.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sArr[mid] < s) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Contract 9.0 groundY world point (x,y,z) for one stair ramp; null when not covered. */
function stairRampSamplePoint(shape, s, lambda) {
  const R = shape.rows
  const n = R.s.length
  const lats = shape.lats
  const dys = shape.dys
  if (s < R.s[0] - COVERAGE_TOL || s > R.s[n - 1] + COVERAGE_TOL) return null
  if (lambda < lats[0] - 1e-12 || lambda > lats[lats.length - 1] + 1e-12) return null
  const lb = lowerBoundS(R.s, s)
  const i = Math.min(n - 2, Math.max(0, lb - (lb > 0 ? 1 : 0)))
  const denom = R.s[i + 1] - R.s[i]
  const t = denom > 0 ? Math.min(1, Math.max(0, (s - R.s[i]) / denom)) : 0
  const cy = R.y[i] + (R.y[i + 1] - R.y[i]) * t
  const cx = R.x[i] + (R.x[i + 1] - R.x[i]) * t
  const cz = R.z[i] + (R.z[i + 1] - R.z[i]) * t
  let tx = R.tx[i] + (R.tx[i + 1] - R.tx[i]) * t
  let tz = R.tz[i] + (R.tz[i + 1] - R.tz[i]) * t
  const h = Math.hypot(tx, tz)
  if (!(h > 0)) return null
  tx /= h
  tz /= h
  let j = 0
  while (j < lats.length - 2 && lambda > lats[j + 1]) j += 1
  const ld = lats[j + 1] - lats[j]
  const u = ld > 0 ? Math.min(1, Math.max(0, (lambda - lats[j]) / ld)) : 0
  const y = cy + dys[j] + (dys[j + 1] - dys[j]) * u
  return { x: cx - tz * lambda, y, z: cz + tx * lambda }
}

/** Contract 9.3 Q-05 walk-band sample points (0.25 m x 7 lambda) for the stairs route. */
export function stairsWalkBandSamples(route, rampShapes) {
  const out = []
  for (let k = 0; ; k++) {
    const s = round9(route.sMin + k * Q04_STEP_M)
    if (s > route.sMax + 1e-9) break
    for (const lambda of LAMBDA7) {
      let hit = null
      for (const shape of rampShapes) { hit = stairRampSamplePoint(shape, s, lambda); if (hit) break }
      if (hit) out.push({ s, lambda, x: hit.x, y: hit.y, z: hit.z })
    }
  }
  return out
}

/** Would the Q-05 vertical clearance ray at `sample` (y+0.02 -> y+2.0) hit this box? */
export function guardrailHitsWalkBand(box, sample) {
  const c = box.center
  const h = box.halfExtents
  const co = Math.cos(box.yawRad)
  const si = Math.sin(box.yawRad)
  const dx = sample.x - c[0]
  const dz = sample.z - c[2]
  const lx = co * dx - si * dz
  const lz = si * dx + co * dz
  if (Math.abs(lx) > h[0] || Math.abs(lz) > h[2]) return false
  return c[1] + h[1] >= sample.y + 0.02 && c[1] - h[1] <= sample.y + 2.0
}

/**
 * Clip one candidate guardrail box to the longest sub-span (along local z) that keeps
 * the Q-05 walk band clear.  Returns { box, changed, conflicts, shiftM, fromHz, toHz }
 * or null when no sub-span >= GUARDRAIL_MIN_SPAN_M remains.
 */
export function clipGuardrailToWalkBand(box, bandSamples) {
  const hx = box.halfExtents[0]
  const hy = box.halfExtents[1]
  const hz = box.halfExtents[2]
  const co = Math.cos(box.yawRad)
  const si = Math.sin(box.yawRad)
  const bad = []
  for (const sm of bandSamples) {
    const dx = sm.x - box.center[0]
    const dz = sm.z - box.center[2]
    const lx = co * dx - si * dz
    const lz = si * dx + co * dz
    if (Math.abs(lx) > hx + GUARDRAIL_BAND_CLEARANCE_M) continue
    if (Math.abs(lz) > hz + GUARDRAIL_BAND_CLEARANCE_M) continue
    if (box.center[1] + hy < sm.y + 0.02 || box.center[1] - hy > sm.y + 2.0) continue
    bad.push(lz)
  }
  if (bad.length === 0) return { box, changed: false, conflicts: 0, shiftM: 0, fromHz: hz, toHz: hz }
  const intervals = bad.map((v) => [v - GUARDRAIL_BAND_CLEARANCE_M, v + GUARDRAIL_BAND_CLEARANCE_M]).sort((p, q) => p[0] - q[0])
  let cur = -hz
  const allowed = []
  for (const [lo, hi] of intervals) {
    if (lo > cur) allowed.push([cur, Math.min(lo, hz)])
    cur = Math.max(cur, hi)
    if (cur >= hz) break
  }
  if (cur < hz) allowed.push([cur, hz])
  allowed.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))
  const best = allowed[0]
  if (!best || best[1] - best[0] < GUARDRAIL_MIN_SPAN_M) return null
  const shiftM = (best[0] + best[1]) / 2
  const toHz = round9((best[1] - best[0]) / 2)
  const center = [round9(box.center[0] + si * shiftM), round9(box.center[1]), round9(box.center[2] + co * shiftM)]
  const out = { center, halfExtents: [hx, hy, toHz], yawRad: box.yawRad }
  return { box: out, changed: true, conflicts: bad.length, shiftM: round9(shiftM), fromHz: hz, toHz }
}

// ---------------------------------------------------------------------------
// 4c. Q05-G1b -- stairs ramp fold mitigation (2026-12-19)
// ---------------------------------------------------------------------------
// The corridor-profile stairs centreline is a tight zigzag: per-row tangents rotate
// up to ~130 deg inside ~0.7 m while the ramp ribbon is 4.6 m wide (lats [-2.3,0,2.3]).
// expandRampGrid builds each cross-section perpendicular to the per-row tangent, so
// adjacent cross-sections sweep through each other and a far leg ribbon folds back
// over the walk band: Q-05 ground fold hits (quadDist >= 2), and at 8589 / 8860.5 the
// fold wall blocks the Q-09 stairs walker.
//
// Mitigation (v3), two parts:
//   (1) local centreline Laplacian smoothing windows (x,z) spread the sharp corners
//       so the walk band is not overlapped and the Q-09 walker gets through;
//   (2) global tangent-field smoothing: tx,tz <- chord (x[i+k]-x[i-k], z[i+k]-z[i-k])
//       so the cross-sections are not twisted (kills the residual fold hits).
// s and y are never changed -> Q-04 groundY/seams and Q-07g/h ramp-vs-visual /
// station match are untouched.  (v1 = windows only: zero fold but a steep / inverted
// tail; v2 = tangent smoothing only: zero fold but the Q-09 walker still stalls.)
//
// Design ledger: world-src/collision-design/stairs-fold-mitigation.json.
export function applyStairsFoldMitigation(rows, route, design) {
  assert(design && design.schemaVersion === 'stairs-fold-mitigation-design-3', 'stairs-fold-mitigation design missing/malformed')
  assert(design.decisionId === FOLD_MITIGATION_DECISION_ID, 'stairs-fold-mitigation design decisionId mismatch')
  assert(design.revision === FOLD_MITIGATION_REVISION, 'stairs-fold-mitigation design revision mismatch')
  assert(Array.isArray(design.windows) && design.windows.length > 0, 'stairs-fold-mitigation design has no windows')
  const ktan = design.algorithm && design.algorithm.tangentSmoothingK
  assert(Number.isInteger(ktan) && ktan >= 1 && ktan <= 32, 'stairs-fold-mitigation: bad tangentSmoothingK=' + ktan)
  assert(Array.isArray(design.affectedCells) && design.affectedCells.length > 0, 'stairs-fold-mitigation design has no affectedCells')

  let lo = 0
  while (lo < rows.length && rows[lo].s < route.sMin - 1e-9) lo += 1
  let hi = rows.length - 1
  while (hi >= 0 && rows[hi].s > route.sMax + 1e-9) hi -= 1
  assert(lo < hi && Math.abs(rows[lo].s - route.sMin) <= 1e-9 && Math.abs(rows[hi].s - route.sMax) <= 1e-9,
    'stairs-fold-mitigation: stairs row span [' + route.sMin + ', ' + route.sMax + '] does not match rows [' + (rows[lo] && rows[lo].s) + ', ' + (rows[hi] && rows[hi].s) + ']')

  const before = rows.map((r) => ({ x: r.x, z: r.z, tx: r.tx, tz: r.tz, y: r.y, s: r.s }))
  const report = { revision: design.revision, decisionId: design.decisionId, method: 'centreline-windows+ tangent-field-smoothing', windows: [] }
  for (const w of design.windows) {
    assert(typeof w.cellId === 'string' && route.cells.some((c) => c.id === w.cellId), 'stairs-fold-mitigation: unknown window cell ' + w.cellId)
    assert(Number.isInteger(w.k) && w.k >= 1 && w.k <= 32, 'stairs-fold-mitigation: bad k for ' + w.cellId + ' fromS ' + w.fromS)
    assert(Number.isInteger(w.iterations) && w.iterations >= 1 && w.iterations <= 64, 'stairs-fold-mitigation: bad iterations for ' + w.cellId + ' fromS ' + w.fromS)
    assert(Number.isInteger(w.tangentPad) && w.tangentPad >= 0 && w.tangentPad <= 8, 'stairs-fold-mitigation: bad tangentPad for ' + w.cellId + ' fromS ' + w.fromS)
    let i0 = -1
    for (let i = lo; i <= hi; i++) if (Math.abs(rows[i].s - w.fromS) <= 1e-9) { i0 = i; break }
    assert(i0 >= 0, 'stairs-fold-mitigation: fromS ' + w.fromS + ' not found in stairs rows')
    const i1 = i0 + w.rowCount - 1
    assert(i1 <= hi && Math.abs(rows[i1].s - w.toS) <= 1e-9, 'stairs-fold-mitigation: toS/rowCount mismatch for window ' + w.cellId + ' ' + w.fromS + '..' + w.toS)
    const pre = rows.map((r) => ({ x: r.x, z: r.z, tx: r.tx, tz: r.tz }))
    let x = rows.map((r) => r.x)
    let z = rows.map((r) => r.z)
    for (let it = 0; it < w.iterations; it++) {
      const nx = x.slice()
      const nz = z.slice()
      for (let i = Math.max(lo, i0); i <= Math.min(hi, i1); i++) {
        let sx = 0
        let sz = 0
        let c = 0
        for (let j = Math.max(lo, i - w.k); j <= Math.min(hi, i + w.k); j++) { sx += x[j]; sz += z[j]; c += 1 }
        nx[i] = x[i] + 0.5 * (sx / c - x[i])
        nz[i] = z[i] + 0.5 * (sz / c - z[i])
      }
      x = nx
      z = nz
    }
    for (let i = lo; i <= hi; i++) {
      rows[i].x = Number(x[i].toFixed(6))
      rows[i].z = Number(z[i].toFixed(6))
    }
    for (let i = Math.max(lo, i0 - w.tangentPad); i <= Math.min(hi, i1 + w.tangentPad); i++) {
      const a = Math.max(lo, i - 1)
      const b = Math.min(hi, i + 1)
      const dx = rows[b].x - rows[a].x
      const dz = rows[b].z - rows[a].z
      const h = Math.hypot(dx, dz)
      assert(h > 1e-9, 'stairs-fold-mitigation: degenerate tangent at s=' + rows[i].s)
      rows[i].tx = Number((dx / h).toFixed(6))
      rows[i].tz = Number((dz / h).toFixed(6))
    }
    let maxShift = 0
    let maxShiftAtS = null
    for (let i = 0; i < rows.length; i++) {
      const d = Math.hypot(rows[i].x - pre[i].x, rows[i].z - pre[i].z)
      if (d > maxShift) { maxShift = d; maxShiftAtS = rows[i].s }
    }
    report.windows.push({ cellId: w.cellId, fromS: w.fromS, toS: w.toS, rowCount: w.rowCount, k: w.k, iterations: w.iterations, tangentPad: w.tangentPad, maxCenterlineShiftM: +maxShift.toFixed(4), maxShiftAtS })
  }

  // part 2: tangent-field smoothing (chord direction over +/-ktan rows)
  let maxTangentTurnDeg = 0
  for (let i = lo; i <= hi; i++) {
    const a = Math.max(lo, i - ktan)
    const b = Math.min(hi, i + ktan)
    const dx = rows[b].x - rows[a].x
    const dz = rows[b].z - rows[a].z
    const h = Math.hypot(dx, dz)
    assert(h > 1e-9, 'stairs-fold-mitigation: degenerate tangent at s=' + rows[i].s)
    const tx = Number((dx / h).toFixed(6))
    const tz = Number((dz / h).toFixed(6))
    const dot = Math.max(-1, Math.min(1, tx * rows[i].tx + tz * rows[i].tz))
    const turn = Math.acos(dot) * 180 / Math.PI
    if (turn > maxTangentTurnDeg) maxTangentTurnDeg = turn
    rows[i].tx = tx
    rows[i].tz = tz
  }

  let maxShift = 0
  let maxShiftAtS = null
  let changedRows = 0
  for (let i = 0; i < rows.length; i++) {
    assert(rows[i].s === before[i].s && rows[i].y === before[i].y, 'stairs-fold-mitigation must not change s or y at index ' + i)
    const d = Math.hypot(rows[i].x - before[i].x, rows[i].z - before[i].z)
    if (d > maxShift) { maxShift = d; maxShiftAtS = rows[i].s }
    if (d > 1e-12 || rows[i].tx !== before[i].tx || rows[i].tz !== before[i].tz) changedRows += 1
  }
  report.tangentSmoothingK = ktan
  report.maxTangentTurnDeg = +maxTangentTurnDeg.toFixed(2)
  report.maxCenterlineShiftM = +maxShift.toFixed(4)
  report.maxShiftAtS = maxShiftAtS
  report.changedRows = changedRows
  report.totalRows = hi - lo + 1
  report.sAndYUnchanged = true
  return report
}

export function buildStairsProxyDocs(ctx) {
  const world = ctx.worldV2
  const route = routeById(world, 'stairs')
  assert(route, 'world.v2 has route stairs')
  const overlapM = route.streaming.groundOverlapM
  assert(overlapM === 1.2, 'stairs overlapM === 1.2')
  const profile = ctx.profile
  const a = profile.arrays
  assert(Array.isArray(a.s) && a.s.length === a.x.length && a.s.length === a.y.length, 'corridor profile arrays malformed')
  assert(profile.lats.indexOf(-2.3) >= 0 && profile.lats.indexOf(0) >= 0 && profile.lats.indexOf(2.3) >= 0, 'corridor profile lats must include -2.3,0,2.3')
  const design = ctx.guardrailDesign
  assert(design && design.cells && design.formula, 'stairs-guardrail-design missing')
  assert(design.formula.wallLenM === 3.6 && design.formula.startOffsetM === 1.6 && design.formula.lateralOffsetM === 2.48, 'guardrail design constants changed; update bake assertions')
  assert(design.formula.centerLiftM === 0.62 && design.formula.halfExtentXM === 0.07 && design.formula.halfExtentYM === 0.7 && design.formula.spanPadM === 0.2, 'guardrail design constants changed (2)')
  assert(design.bandClip && design.bandClip.revision === 'Q05-R1' && design.bandClip.clearanceM === GUARDRAIL_BAND_CLEARANCE_M
    && design.bandClip.minSpanM === GUARDRAIL_MIN_SPAN_M && design.bandClip.walkBandHalfM === 0.75 && design.bandClip.stepM === Q04_STEP_M
    && Array.isArray(design.bandClip.lambdas) && design.bandClip.lambdas.length === LAMBDA7.length
    && design.bandClip.lambdas.every((v, i) => v === LAMBDA7[i]), 'guardrail design bandClip constants changed; update bake assertions')
  const WALL_LEN = design.formula.wallLenM
  const START_OFFSET = design.formula.startOffsetM
  const LATERAL = design.formula.lateralOffsetM
  const LIFT = design.formula.centerLiftM
  const PAD = design.formula.spanPadM

  const allRows = nonRiserRows(a)
  for (let i = 1; i < allRows.length; i++) assert(allRows[i].s > allRows[i - 1].s, 'stairs non-riser rows must be strictly increasing at ' + i)

  // Q05-G1b: tangent-field smoothing (tx,tz only; x,z,s,y untouched); see 4c.
  // Snapshot before the mitigation so the affected-cell set can be asserted.
  const foldBefore = new Map(allRows.map((r) => [r.s, { x: r.x, z: r.z, tx: r.tx, tz: r.tz }]))
  const foldReport = applyStairsFoldMitigation(allRows, route, ctx.foldMitigation)
  const foldAffected = new Set(ctx.foldMitigation.affectedCells)

  const oracle = legacyStairsGuardrailOracle(profile, route)
  let oraclePos = 0
  let oracleMaxDelta = 0
  let oracleMismatch = 0

  // Q05-R1: pre-build the stair ramp shapes so the contract Q-05 walk-band sample grid
  // can be evaluated before guardrail candidates are clipped (see 4b).
  const cellGeom = route.cells.map((cell) => {
    const sLo = round9(Math.max(route.sMin, cell.s[0] - overlapM))
    const sHi = round9(Math.min(route.sMax, cell.s[1] + overlapM))
    const bs = addBoundaryStations(allRows, sLo, sHi)
    const rows = bs.rows
    const shape = {
      type: 'ramp',
      rows: {
        s: rows.map((r) => r.s),
        x: rows.map((r) => r.x),
        y: rows.map((r) => r.y),
        z: rows.map((r) => r.z),
        tx: rows.map((r) => r.tx),
        tz: rows.map((r) => r.tz),
      },
      lats: STAIRS_LATS.slice(),
      dys: STAIRS_DYS.slice(),
    }
    return { cell, sLo, sHi, bs, rows, shape }
  })
  const bandSamples = stairsWalkBandSamples(route, cellGeom.map((g) => g.shape))
  assert(bandSamples.length === 17885, 'stairs Q-05 walk-band sample grid size (got ' + bandSamples.length + ')')

  // Q05-G1b: exactly the design-listed cells must differ from the corridor-profile rows.
  {
    const changedCells = []
    for (const geom of cellGeom) {
      let hit = false
      for (const r of geom.rows) {
        const b = foldBefore.get(r.s)
        if (b && (b.x !== r.x || b.z !== r.z || b.tx !== r.tx || b.tz !== r.tz)) { hit = true; break }
      }
      if (hit) changedCells.push(geom.cell.id)
    }
    assert(JSON.stringify(changedCells) === JSON.stringify(ctx.foldMitigation.affectedCells), 'stairs-fold-mitigation affected cells mismatch: ' + JSON.stringify(changedCells))
  }

  const entries = []
  const buildInfo = []
  const interpolatedStations = []
  let railTotal = 0
  let railClipped = 0
  let railClipConflicts = 0
  const railClipRecords = []

  for (const geom of cellGeom) {
    const cell = geom.cell
    const foldCell = foldAffected.has(cell.id)
    const sLo = geom.sLo
    const sHi = geom.sHi
    const bs = geom.bs
    const rows = geom.rows
    assert(Math.abs(rows[0].s - sLo) <= EPS, cell.id + ' ramp starts at sLo ' + sLo + ' (got ' + rows[0].s + ')')
    assert(Math.abs(rows[rows.length - 1].s - sHi) <= EPS, cell.id + ' ramp ends at sHi ' + sHi + ' (got ' + rows[rows.length - 1].s + ')')
    assert(bs.inserted.length <= 2, cell.id + ' inserted > 2 boundary stations')

    for (let i = 1; i < rows.length; i++) {
      const ds = rows[i].s - rows[i - 1].s
      const dy = Math.abs(rows[i].y - rows[i - 1].y)
      assert(ds > 0, cell.id + ' stairs ramp s strictly increasing at ' + i)
      assert(ds <= 5, cell.id + ' stairs ramp ds <= 5 at ' + i)
      const h = Math.hypot(rows[i].tx, rows[i].tz)
      assert(Math.abs(h - 1) <= 0.01, cell.id + ' stairs ramp tangent unit at ' + i)
      const ang = Math.atan2(dy, ds) * 180 / Math.PI
      assert(ang <= 50, cell.id + ' stairs ramp slope <= 50deg at ' + i + ' got ' + ang)
      assert(!(ds < 0.05 && dy > 0.05), cell.id + ' stairs ramp riser pair at ' + i)
    }

    const insertedPart = bs.inserted.length
      ? ' with linearly interpolated boundary station(s) at ' + bs.inserted.map((x) => x.s).join(', ') + ' (tangents normalised).'
      : '.'
    const rampNotes = 'Non-riser corridor-profile rows (riser===0, raw arrays) over [' + sLo + ', ' + sHi + ']' + insertedPart + ' B2 candidate; not runtime-accepted.'
    assert(rampNotes.length <= 400, cell.id + ' staircase ramp notes <= 400 chars')

    const rampProxy = {
      id: cell.id + ':ramp:stair-ramp',
      kind: 'stair-ramp',
      semantic: 'ground',
      layer: 1,
      mask: 3840,
      shape: geom.shape,
      sourceRef: {
        sourceId: 'corridor-profile',
        confidence: 'designed',
        license: 'MIT-project-original',
        pointer: '/arrays',
        decisionIds: foldCell ? [FOLD_MITIGATION_DECISION_ID, STAIR_RISER_DECISION_ID] : [STAIR_RISER_DECISION_ID],
      },
      notes: rampNotes,
    }

    const designCell = design.cells[cell.id]
    assert(designCell, 'guardrail design has no entry for ' + cell.id)
    assert(Array.isArray(designCell.s) && Math.abs(designCell.s[0] - cell.s[0]) < 1e-9 && Math.abs(designCell.s[1] - cell.s[1]) < 1e-9, 'guardrail design s mismatch for ' + cell.id)

    const rails = []
    const clipRecords = []
    let k = 0
    for (let s = cell.s[0] + START_OFFSET; s < cell.s[1]; s += WALL_LEN, k++) {
      const ga = corridorGuideAtS(profile, route, s)
      const gb = corridorGuideAtS(profile, route, Math.min(cell.s[1], s + WALL_LEN))
      const cx = (ga.x + gb.x) / 2
      const cz = (ga.z + gb.z) / 2
      const cy = (ga.y + gb.y) / 2 + LIFT
      const yaw = Math.atan2(gb.x - ga.x, gb.z - ga.z)
      const nx = -ga.tz
      const nz = ga.tx
      const spanLen = Math.hypot(gb.x - ga.x, gb.z - ga.z)
      const hx = design.formula.halfExtentXM
      const hy = design.formula.halfExtentYM
      const hz = round9(spanLen / 2 + PAD)
      const kk = String(k).padStart(2, '0')
      for (const side of [-1, 1]) {
        const center = [round9(cx + nx * LATERAL * side), round9(cy), round9(cz + nz * LATERAL * side)]
        const halfExtents = [hx, hy, hz]
        const yawRad = roundYaw(yaw)
        const railId = cell.id + ':box:guardrail-' + (side < 0 ? 'L' : 'R') + '-' + kk

        const o = oracle[oraclePos++]
        assert(o && o.cellId === cell.id && o.k === k && o.side === side, 'guardrail oracle order mismatch at ' + cell.id + ' k=' + k)
        for (let c = 0; c < 3; c++) oracleMaxDelta = Math.max(oracleMaxDelta, Math.abs(center[c] - o.center[c]))
        for (let c = 0; c < 3; c++) oracleMaxDelta = Math.max(oracleMaxDelta, Math.abs(halfExtents[c] - o.halfExtents[c]))
        oracleMaxDelta = Math.max(oracleMaxDelta, Math.abs(yawRad - o.yawRad))
        if (Math.abs(center[0] - o.center[0]) > 1e-9 || Math.abs(center[1] - o.center[1]) > 1e-9 || Math.abs(center[2] - o.center[2]) > 1e-9
          || Math.abs(halfExtents[2] - o.halfExtents[2]) > 1e-9 || Math.abs(yawRad - o.yawRad) > 1e-9) oracleMismatch += 1

        // Q05-R1: clip the legacy candidate against the contract Q-05 walk-band sample grid
        // (longest sub-span along local z that keeps the 1.5 m band clear, 0.05 m margin).
        const clipped = clipGuardrailToWalkBand({ center, halfExtents, yawRad }, bandSamples)
        assert(clipped, railId + ' has no walk-band-free sub-span')
        if (clipped.changed) {
          railClipped += 1
          railClipConflicts += clipped.conflicts
          const rec = { id: railId, fromHalfExtentZ: clipped.fromHz, toHalfExtentZ: clipped.toHz, shiftM: clipped.shiftM, conflicts: clipped.conflicts }
          clipRecords.push(rec)
          railClipRecords.push(rec)
        }
        for (const sm of bandSamples) assert(!guardrailHitsWalkBand(clipped.box, sm), railId + ' clipped box still hits the Q-05 walk band')

        const proxy = {
          id: railId,
          kind: 'guardrail',
          semantic: 'rail',
          layer: 4,
          mask: 3840,
          groupId: cell.id + ':guardrail',
          shape: { type: 'box', center: clipped.box.center, halfExtents: clipped.box.halfExtents, yawRad: clipped.box.yawRad },
          sourceRef: {
            sourceId: GUARDRAIL_SOURCE_ID,
            confidence: 'designed',
            license: 'MIT-project-original',
            pointer: '/cells/' + cell.id,
            decisionIds: [GUARDRAIL_DECISION_ID],
          },
          notes: GUARDRAIL_NOTE,
        }
        rails.push(proxy)
      }
    }
    assert(k === designCell.pairs, cell.id + ' guardrail pair count ' + k + ' != design ' + designCell.pairs)
    assert(k * 2 === designCell.rails, cell.id + ' guardrail rail count ' + (k * 2) + ' != design ' + designCell.rails)
    assert(rails.length === k * 2, cell.id + ' rail count')
    assert(designCell.bandClipped === undefined || designCell.bandClipped === clipRecords.length, cell.id + ' bandClipped count ' + clipRecords.length + ' != design ' + designCell.bandClipped)
    railTotal += rails.length

    rails.sort((p, q) => compareCodeUnit(p.id, q.id))
    const proxies = [rampProxy].concat(rails)
    assert(new Set(proxies.map((p) => p.id)).size === proxies.length, cell.id + ' proxy ids unique')

    const notes = [
      'B2 CANDIDATE ONLY — collider-proxy-v1 from corridor/profile.json (riser===0 rows + boundary interpolation) and the stairs guardrail source ledger; not runtime-accepted.',
      'ground: 1 stair-ramp over [' + sLo + ', ' + sHi + '], lats [-2.3, 0, 2.3], dys [0, 0.018, 0]; ' + bs.inserted.length + ' boundary station(s) linearly interpolated.',
      ...(foldCell ? ['Q05-G1b fold mitigation: tangent-field smoothing on this cell (tx,tz only; x,z,s,y unchanged) — stairs-fold-mitigation design / ' + FOLD_MITIGATION_DECISION_ID + '.'] : []),
      'rails: ' + rails.length + ' guard boxes from the legacy runtime guard-wall loop (stairs-guardrail-design / b2-stairs-guardrail-candidate), Q05-R1 band-clipped (' + clipRecords.length + ' trimmed, 0.05 m margin); no portals.',
    ]
    const doc = {
      schemaVersion: 'collider-proxy-v1',
      cellId: cell.id,
      routeId: 'stairs',
      s: cell.s.slice(),
      units: 'm',
      overlapM,
      generator: COLLIDER_PROXY_GENERATOR,
      notes,
      proxies,
      portals: [],
    }
    const text = serializeColliderDoc(doc)
    JSON.parse(text)
    const buf = Buffer.from(text, 'utf8')
    const info = {
      cellId: cell.id,
      routeId: 'stairs',
      sLo,
      sHi,
      rampRows: rows.length,
      insertedStations: bs.inserted,
      rails: rails.length,
      candidateRails: k * 2,
      railsClipped: clipRecords.length,
      railClip: clipRecords,
      pairs: k,
      decisionIds: foldCell ? [FOLD_MITIGATION_DECISION_ID, STAIR_RISER_DECISION_ID] : [STAIR_RISER_DECISION_ID],
      proxies: proxies.length,
    }
    entries.push({ cellId: cell.id, routeId: 'stairs', doc, text, buf, bytes: buf.length, sha16: sha16(buf), buildInfo: info })
    buildInfo.push(info)
    for (const st of bs.inserted) interpolatedStations.push({ routeId: 'stairs', cellId: cell.id, s: st.s, role: st.role })
  }

  assert(oraclePos === oracle.length, 'guardrail oracle unused entries: ' + (oracle.length - oraclePos))
  assert(oracleMismatch === 0, 'guardrail oracle mismatches: ' + oracleMismatch)
  assert(oracleMaxDelta <= 1e-9, 'guardrail oracle max delta ' + oracleMaxDelta)

  return {
    routeId: 'stairs',
    docs: entries,
    buildInfo,
    interpolatedStations,
    rails: railTotal,
    foldMitigation: foldReport,
    railOracle: { boxes: oracle.length, maxAbsDelta: oracleMaxDelta, mismatches: oracleMismatch },
    railClip: {
      revision: 'Q05-R1',
      bandSamples: bandSamples.length,
      clearanceM: GUARDRAIL_BAND_CLEARANCE_M,
      minSpanM: GUARDRAIL_MIN_SPAN_M,
      clipped: railClipped,
      conflicts: railClipConflicts,
      records: railClipRecords,
    },
  }
}

// ---------------------------------------------------------------------------
// 5. Full: 66 route-ground ramps, no rail and no portal (D-01a)
// ---------------------------------------------------------------------------
/** Active full-route candidate decision ids intersecting [sLo, sHi] (arc-s windows from B1 provenance). */
export function fullDecisionIdsForCell(fullRoute, sLo, sHi) {
  const windows = (fullRoute && fullRoute.decisionProvenance && fullRoute.decisionProvenance.windows) || []
  const ids = new Set()
  for (const w of windows) {
    if (w.arcFromS <= sHi && w.arcToS >= sLo) ids.add(w.id)
  }
  return [...ids].sort(compareCodeUnit)
}

export function buildFullProxyDocs(ctx) {
  const world = ctx.worldV2
  const route = routeById(world, 'full')
  assert(route, 'world.v2 has route full')
  const overlapM = route.streaming.groundOverlapM
  assert(overlapM === 1.2, 'full overlapM === 1.2')
  const fp = ctx.fullProfile
  const a = fp.arrays
  assert(a && Array.isArray(a.s) && a.s.length === a.y.length, 'full-profile arrays malformed')
  assert(route.decisionProvenance && Array.isArray(route.decisionProvenance.windows), 'full route.decisionProvenance.windows missing')
  const activeIds = new Set((world.decisions || []).map((d) => d.id))
  for (const w of route.decisionProvenance.windows) assert(activeIds.has(w.id), 'full window id not in world.decisions: ' + w.id)

  const latIdx = FULL_LATS.map((l) => fp.lats.findIndex((x) => Math.abs(x - l) < 1e-12))
  assert(latIdx.every((i) => i >= 0), 'full-profile lats must include -2.3,0,2.3')
  const fullDys = latIdx.map((i) => fp.crossSectionDy[i])
  assert(fullDys.length === 3 && Math.abs(fullDys[1] - 0.035) < 1e-12 && fullDys[0] === 0 && fullDys[2] === 0, 'unexpected full crossSectionDy at [-2.3,0,2.3]: ' + JSON.stringify(fullDys))

  const allRows = nonRiserRows(a)
  for (let i = 1; i < allRows.length; i++) assert(allRows[i].s > allRows[i - 1].s, 'full non-riser rows must be strictly increasing at ' + i)
  assert(allRows[0].s === route.sMin, 'full first non-riser row must be route.sMin')

  const entries = []
  const buildInfo = []
  const interpolatedStations = []
  let totalRows = 0

  const cutS = typeof route.courtyardSMax === 'number' ? route.courtyardSMax : null
  for (const cell of route.cells) {
    if (cutS !== null && cell.s[1] <= cutS + 1e-9) {
      // P2 B 岱庙去主路化: courtyard cell — no route ramp (collision layer is nulled after adoption).
      const doc0 = { schemaVersion: 'collider-proxy-v1', cellId: cell.id, routeId: 'full', s: cell.s.slice(), units: 'm', overlapM, generator: COLLIDER_PROXY_GENERATOR, notes: ['P2 B courtyard cutout: no route ramp for s < ' + cutS + ' (Daimiao walkable courtyard area).'], proxies: [], portals: [] }
      const text0 = serializeColliderDoc(doc0); const buf0 = Buffer.from(text0, 'utf8')
      entries.push({ cellId: cell.id, routeId: 'full', doc: doc0, text: text0, buf: buf0, bytes: buf0.length, sha16: sha16(buf0), buildInfo: { cellId: cell.id, routeId: 'full', sLo: cell.s[0], sHi: cell.s[1], rampRows: 0, insertedStations: [], rails: 0, decisionIds: [], proxies: 0, courtyardCut: true } })
      buildInfo.push({ cellId: cell.id, routeId: 'full', sLo: cell.s[0], sHi: cell.s[1], rampRows: 0, insertedStations: [], rails: 0, decisionIds: [], proxies: 0, courtyardCut: true })
      continue
    }
    const sLo = round9(Math.max(route.sMin, cell.s[0] - overlapM, cutS !== null ? cutS : -Infinity))
    const sHi = round9(Math.min(route.sMax, cell.s[1] + overlapM))
    const bs = addBoundaryStations(allRows, sLo, sHi)
    const rows = bs.rows
    assert(Math.abs(rows[0].s - sLo) <= EPS, cell.id + ' full ramp starts at sLo ' + sLo + ' (got ' + rows[0].s + ')')
    assert(Math.abs(rows[rows.length - 1].s - sHi) <= EPS, cell.id + ' full ramp ends at sHi ' + sHi + ' (got ' + rows[rows.length - 1].s + ')')
    assert(bs.inserted.length <= 2, cell.id + ' inserted > 2 boundary stations')

    for (let i = 1; i < rows.length; i++) {
      const ds = rows[i].s - rows[i - 1].s
      const dy = Math.abs(rows[i].y - rows[i - 1].y)
      assert(ds > 0, cell.id + ' full ramp s strictly increasing at ' + i)
      assert(ds <= 5, cell.id + ' full ramp ds <= 5 at ' + i)
      const h = Math.hypot(rows[i].tx, rows[i].tz)
      assert(Math.abs(h - 1) <= 0.01, cell.id + ' full ramp tangent unit at ' + i)
      const ang = Math.atan2(dy, ds) * 180 / Math.PI
      assert(ang <= 50, cell.id + ' full ramp slope <= 50deg at ' + i + ' got ' + ang)
    }

    const decisionIds = fullDecisionIdsForCell(route, sLo, sHi)
    const insertedPart = bs.inserted.length
      ? ' with linearly interpolated boundary station(s) at ' + bs.inserted.map((x) => x.s).join(', ') + ' (tangents normalised).'
      : '.'
    const rampNotes = 'B1/B2 candidate profile; not runtime-accepted. Non-riser rows from generated/full-profile.json arrays (arc-length s) over [' + sLo + ', ' + sHi + ']' + insertedPart + ' lats [-2.3, 0, 2.3], dys [0, 0.035, 0].'
    assert(rampNotes.length <= 400, cell.id + ' full ramp notes <= 400 chars')

    const rampProxy = {
      id: cell.id + ':ramp:route-ground',
      kind: 'route-ground',
      semantic: 'ground',
      layer: 1,
      mask: 3840,
      shape: {
        type: 'ramp',
        rows: {
          s: rows.map((r) => r.s),
          x: rows.map((r) => r.x),
          y: rows.map((r) => r.y),
          z: rows.map((r) => r.z),
          tx: rows.map((r) => r.tx),
          tz: rows.map((r) => r.tz),
        },
        lats: FULL_LATS.slice(),
        dys: fullDys.slice(),
      },
      sourceRef: {
        sourceId: 'corridor-profile',
        confidence: 'designed',
        license: 'MIT-project-original',
        pointer: '/arrays',
        decisionIds,
      },
      notes: rampNotes,
    }

    const notes = [
      'B2 CANDIDATE ONLY — collider-proxy-v1 from generated/full-profile.json (arc-length s, riser===0 rows + boundary interpolation); not runtime-accepted.',
      'ground: 1 route-ground ramp over [' + sLo + ', ' + sHi + '], lats [-2.3, 0, 2.3], dys [0, 0.035, 0]; ' + bs.inserted.length + ' boundary station(s) linearly interpolated; no rails, no portals (D-01a).',
      'decisionIds: ' + decisionIds.length + ' active candidate window(s) intersect [sLo, sHi]; sorted, deduplicated.',
    ]
    const doc = {
      schemaVersion: 'collider-proxy-v1',
      cellId: cell.id,
      routeId: 'full',
      s: cell.s.slice(),
      units: 'm',
      overlapM,
      generator: COLLIDER_PROXY_GENERATOR,
      notes,
      proxies: [rampProxy],
      portals: [],
    }
    const text = serializeColliderDoc(doc)
    JSON.parse(text)
    const buf = Buffer.from(text, 'utf8')
    const info = {
      cellId: cell.id,
      routeId: 'full',
      sLo,
      sHi,
      rampRows: rows.length,
      insertedStations: bs.inserted,
      rails: 0,
      decisionIds,
      proxies: 1,
    }
    entries.push({ cellId: cell.id, routeId: 'full', doc, text, buf, bytes: buf.length, sha16: sha16(buf), buildInfo: info })
    buildInfo.push(info)
    totalRows += rows.length
    for (const st of bs.inserted) interpolatedStations.push({ routeId: 'full', cellId: cell.id, s: st.s, role: st.role })
  }

  return { routeId: 'full', docs: entries, buildInfo, interpolatedStations, rails: 0 }
}

// ---------------------------------------------------------------------------
// 5b. P2 B 岱庙去主路化: courtyard cutout (called right after adoptColliderProxyV1).
//     full.courtyardSMax = S: every full cell with s[1] <= S carries NO route collision
//     (layers.collision = null) and its stats are zeroed; the straddling cell's ramp
//     (rebuilt by buildFullProxyDocs) starts at S. The 岱庙 walkable floor+wall collider
//     is the landmark collision document (landmarks/daimiao/collision.json).
// ---------------------------------------------------------------------------
export function applyFullCourtyardCut(worldV2) {
  const full = routeById(worldV2, 'full')
  const cut = full && typeof full.courtyardSMax === 'number' ? full.courtyardSMax : null
  if (cut === null) return null
  let cutCells = []
  for (const cell of full.cells) {
    if (cell.s[1] <= cut + 1e-9) {
      cell.layers.collision = null
      cell.stats = cell.stats || {}
      cell.stats.colliderBodies = 0
      cell.stats.colliderProxies = 0
      cell.stats.collisionBytes = 0
      cell.contentHash = sha16(JSON.stringify(cell.layers))
      cutCells.push(cell.id)
    }
  }
  full.courtyardCut = { sMax: cut, cells: cutCells, note: 'P2 B 岱庙去主路化: full route has no route collision/ramp for s < courtyardSMax (walkable Daimiao courtyard area; landmark floor+wall collision owns it). full-visual paving is likewise suppressed for s < courtyardSMax.' }
  worldV2.contentHash = sha16(JSON.stringify(worldV2.routes))
  return { sMax: cut, cells: cutCells }
}
// ---------------------------------------------------------------------------
// 6. Context loading + adoption
// ---------------------------------------------------------------------------
export function loadBakeContext(root = ROOT, worldV2) {
  const dataDir = join(root, 'public', 'data')
  const w = worldV2 || JSON.parse(readFileSync(join(dataDir, CANONICAL_WORLD_FILE), 'utf8'))
  const street = routeById(w, 'street')
  assert(street, 'loadBakeContext: no street route')
  const cellColliders = {}
  for (const c of street.cells) {
    cellColliders[c.id] = JSON.parse(readFileSync(join(dataDir, 'street', 'cells', c.id + '.colliders.json'), 'utf8'))
  }
  const rawCollidersPath = join(dataDir, 'street', 'street-colliders.json')
  const layoutPath = join(dataDir, 'street', 'street-layout.json')
  return {
    root,
    dataDir,
    worldV2: w,
    normalized: JSON.parse(readFileSync(join(dataDir, 'generated', 'street.normalized.json'), 'utf8')),
    layout: JSON.parse(readFileSync(layoutPath, 'utf8')),
    rawColliders: JSON.parse(readFileSync(rawCollidersPath, 'utf8')),
    cellColliders,
    profile: JSON.parse(readFileSync(join(dataDir, 'corridor', 'profile.json'), 'utf8')),
    fullProfile: JSON.parse(readFileSync(join(dataDir, 'generated', 'full-profile.json'), 'utf8')),
    guardrailDesign: JSON.parse(readFileSync(join(root, GUARDRAIL_DESIGN_FILE), 'utf8')),
    streetTailDesign: JSON.parse(readFileSync(join(root, STREET_TAIL_EXTENSION_DESIGN_FILE), 'utf8')),
    foldMitigation: JSON.parse(readFileSync(join(root, FOLD_MITIGATION_DESIGN_FILE), 'utf8')),
    streetFoldMitigation: JSON.parse(readFileSync(join(root, STREET_FOLD_MITIGATION_DESIGN_FILE), 'utf8')),
  }
}

/**
 * Parse B2_COLLISION_ROUTES: empty/null -> [], 'all' -> all 3, or a comma list.
 * Unknown tokens throw. Result is in canonical ROUTE_ORDER order.
 */
export function resolveCollisionRoutes(value) {
  if (value == null) return []
  const text = Array.isArray(value) ? value.join(',') : String(value)
  if (!text.trim()) return []
  const set = new Set()
  for (const raw of text.split(',')) {
    const token = raw.trim().toLowerCase()
    if (!token) continue
    if (token === 'all') { for (const r of ROUTE_ORDER) set.add(r); continue }
    if (ROUTE_ORDER.indexOf(token) < 0) throw new Error('collision-proxy-bake: invalid B2_COLLISION_ROUTES token ' + JSON.stringify(raw) + ' (expected street|stairs|full|all)')
    set.add(token)
  }
  return ROUTE_ORDER.filter((r) => set.has(r))
}

const ROUTE_BUILDERS = {
  street: buildStreetProxyDocs,
  stairs: buildStairsProxyDocs,
  full: buildFullProxyDocs,
}

/**
 * Bake collider-proxy-v1 docs for the given routes, write them under public/data/collision,
 * swap the collision layer of every cell of those routes (all cells, atomically per route),
 * recalculate cell.contentHash and worldV2.contentHash, and update stats.
 *
 * options: { routes: 'all' | 'street,stairs' | string[] | [], stage?: boolean }
 * ctx: optional preloaded context from loadBakeContext(); defaults to loading from ROOT.
 * Returns a deterministic build summary (no timestamps).
 */
export async function adoptColliderProxyV1(worldV2, ctx, options = {}) {
  const context = ctx && ctx.normalized && ctx.profile ? ctx : loadBakeContext((ctx && ctx.root) || ROOT, worldV2)
  if (context.worldV2 !== worldV2) context.worldV2 = worldV2
  const routes = resolveCollisionRoutes(options.routes === undefined ? '' : options.routes)
  const stage = options.stage === true
  const dataDir = context.dataDir
  const collisionDir = join(dataDir, COLLISION_DIR_REL)
  await mkdir(collisionDir, { recursive: true })

  const routeSummaries = []
  const allDocs = []
  const allInterpolated = []
  const railOracle = { boxes: 0, maxAbsDelta: 0, mismatches: 0 }
  let railTotal = 0

  for (const rid of routes) {
    const route = routeById(worldV2, rid)
    assert(route, 'adoptColliderProxyV1: world has no route ' + rid)
    const before = route.cells.map((c) => c.layers && c.layers.collision && c.layers.collision.format)
    const v1Count = before.filter((f) => f === COLLIDER_PROXY_FORMAT).length
    assert(v1Count === 0 || v1Count === route.cells.length, 'adoptColliderProxyV1: route ' + rid + ' is mixed-format before adoption (' + v1Count + '/' + route.cells.length + ' v1)')

    const built = ROUTE_BUILDERS[rid](context)
    assert(built.docs.length === route.cells.length, rid + ' doc count ' + built.docs.length + ' != cell count ' + route.cells.length)
    for (let i = 0; i < route.cells.length; i++) {
      assert(built.docs[i].cellId === route.cells[i].id, rid + ' doc cell order mismatch at ' + i)
      assert(built.docs[i].doc.cellId === route.cells[i].id && built.docs[i].doc.routeId === rid, 'doc binding mismatch ' + built.docs[i].cellId)
    }

    for (const entry of built.docs) {
      await writeFile(join(collisionDir, entry.cellId + '.collider-proxy.json'), entry.buf)
    }

    for (const entry of built.docs) {
      const cell = route.cells.find((c) => c.id === entry.cellId)
      const layer = buildCollisionLayer(entry.buf, entry.doc)
      cell.layers.collision = layer
      cell.contentHash = sha16(JSON.stringify(cell.layers))
      cell.stats = cell.stats || {}
      cell.stats.colliderBodies = entry.doc.proxies.length
      cell.stats.colliderProxies = entry.doc.proxies.length
      cell.stats.collisionBytes = layer.bytes
    }

    const sem = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
    for (const entry of built.docs) for (const k of Object.keys(sem)) sem[k] += countSemantic(entry.doc.proxies)[k]
    const bytes = built.docs.reduce((s, e) => s + e.bytes, 0)
    routeSummaries.push({
      id: rid,
      cells: route.cells.length,
      proxies: built.docs.reduce((s, e) => s + e.doc.proxies.length, 0),
      semanticCounts: sem,
      portals: built.docs.reduce((s, e) => s + e.doc.portals.length, 0),
      collisionBytes: bytes,
      rails: built.rails || 0,
      interpolatedStations: built.interpolatedStations.length,
    })
    if (built.railOracle) {
      railOracle.boxes += built.railOracle.boxes
      railOracle.maxAbsDelta = Math.max(railOracle.maxAbsDelta, built.railOracle.maxAbsDelta)
      railOracle.mismatches += built.railOracle.mismatches
    }
    railTotal += built.rails || 0
    for (const e of built.docs) {
      allDocs.push({
        cellId: e.cellId,
        routeId: e.routeId,
        url: COLLISION_DIR_REL + '/' + e.cellId + '.collider-proxy.json',
        bytes: e.bytes,
        sha16: e.sha16,
        proxies: e.doc.proxies.length,
        semanticCounts: countSemantic(e.doc.proxies),
        portals: e.doc.portals.length,
        rampRows: e.buildInfo.rampRows,
        rails: e.buildInfo.rails || 0,
        insertedStations: e.buildInfo.insertedStations || [],
        decisionIds: e.buildInfo.decisionIds || [],
      })
    }
    for (const st of built.interpolatedStations) allInterpolated.push(st)
  }

  worldV2.contentHash = sha16(JSON.stringify(worldV2.routes))

  // Contract: an all-routes adoption leaves no legacy collision layer behind.
  if (routes.length === ROUTE_ORDER.length) {
    for (const r of worldV2.routes) for (const c of r.cells) {
      assert(c.layers.collision && c.layers.collision.format === COLLIDER_PROXY_FORMAT, 'all-routes adoption left legacy collision in ' + c.id)
    }
  }

  const streetInterpolated = allInterpolated.filter((s) => s.routeId === 'street')
  const boundaryInterpolated = allInterpolated.filter((s) => s.routeId !== 'street')

  return {
    schemaVersion: 'b2-adoption-build-1',
    stage,
    routes: routes.slice(),
    worldContentHash: worldV2.contentHash,
    routeSummaries,
    docs: allDocs,
    interpolatedStations: boundaryInterpolated,
    streetInterpolatedStations: streetInterpolated,
    interpolatedStationCounts: {
      street: streetInterpolated.length,
      stairs: boundaryInterpolated.filter((s) => s.routeId === 'stairs').length,
      full: boundaryInterpolated.filter((s) => s.routeId === 'full').length,
    },
    railOracle,
    rails: railTotal,
  }
}

// ---------------------------------------------------------------------------
// 7. Static Q-04 self-check (W1 acceptance: 0 coverage gaps for stairs/full)
// ---------------------------------------------------------------------------
function makeAuditSampler(route, docsByCell) {
  const cut = typeof route.courtyardSMax === 'number' ? route.courtyardSMax : null
  const spans = route.cells.filter((c) => !(cut !== null && c.s[1] <= cut + 1e-9)).map((c) => {
    const doc = docsByCell[c.id]
    assert(doc, 'missing doc for ' + c.id)
    const ramps = doc.proxies.filter((p) => p.semantic === 'ground' && p.shape && p.shape.type === 'ramp').map((p) => p.shape)
    assert(ramps.length === 1, c.id + ' expected exactly one ground ramp')
    const r = ramps[0].rows.s
    return { cellId: c.id, ramps, lo: r[0], hi: r[r.length - 1] }
  })
  function anyGround(s, lam) {
    for (const span of spans) {
      if (s < span.lo - COVERAGE_TOL || s > span.hi + COVERAGE_TOL) continue
      for (const ramp of span.ramps) {
        const y = rampGroundY(ramp, s, lam)
        if (y !== null) return y
      }
    }
    return null
  }
  return { spans, anyGround }
}

/**
 * Pure Q-04 static audit (contract section 9.2 sampling):
 *  - route coverage (s grid from sMin at 0.25 m up to sMax; endpoints reported separately)
 *  - per-cell overlap-window self coverage (both window ends included)
 *  - seam values at seam +- 0.5/0.25/0
 *  - endpoints at sMin/sMax
 * docsByCell maps cellId -> collider-proxy document.
 */
export function computeQ04Audit(worldV2, docsByCell) {
  const out = { stepM: Q04_STEP_M, lambdas: LAMBDA7.slice(), routes: [] }
  let overallPass = true
  for (const route of worldV2.routes) {
    const { spans, anyGround } = makeAuditSampler(route, docsByCell)
    const docByCell = docsByCell
    const sMin = route.sMin
    const sMax = route.sMax
    const overlapM = route.streaming.groundOverlapM
    const cut = typeof route.courtyardSMax === 'number' ? route.courtyardSMax : null

    // (1) route coverage grid: sMin + k*0.25 <= sMax (does not add an extra off-grid endpoint)
    let routeSamples = 0
    let routeMissing = 0
    const missingS = new Set()
    let k = 0
    for (;;) {
      const s = round9(sMin + k * Q04_STEP_M)
      if (s > sMax + 1e-9) break
      k += 1
      if (cut !== null && s < cut - 1e-9) continue // P2 B courtyard: no route ground coverage for s < courtyardSMax
      for (const lam of LAMBDA7) {
        routeSamples += 1
        if (anyGround(s, lam) === null) { routeMissing += 1; missingS.add(s) }
      }
    }
    const missingSList = [...missingS].sort((a, b) => a - b)

    // (2) per-cell overlap window self coverage (both window ends included)
    let overlapSamples = 0
    let overlapMissing = 0
    const overlapByCell = {}
    for (const span of spans) {
      const cell = route.cells.find((c) => c.id === span.cellId)
      const wLo = round9(Math.max(sMin, cell.s[0] - overlapM, cut !== null ? cut : -Infinity))
      const wHi = round9(Math.min(sMax, cell.s[1] + overlapM))
      const grid = []
      for (let j = 0; ; j++) {
        const s = round9(wLo + j * Q04_STEP_M)
        if (s > wHi + 1e-9) break
        grid.push(s)
      }
      if (grid[grid.length - 1] !== wHi) grid.push(wHi)
      let miss = 0
      for (const s of grid) for (const lam of LAMBDA7) {
        overlapSamples += 1
        if (rampGroundY(span.ramps[0], s, lam) === null) { overlapMissing += 1; miss += 1 }
      }
      if (miss) overlapByCell[span.cellId] = miss
    }

    // (3) seams: both sides defined, |dy| <= 0.01
    let seamSamples = 0
    let seamUndefined = 0
    let seamMaxDeltaY = 0
    let seamMaxAt = null
    let seamFail = 0
    for (let i = 0; i < route.cells.length - 1; i++) {
      const a = route.cells[i]
      const b = route.cells[i + 1]
      const sb = a.s[1]
      if (cut !== null && sb <= cut + 1e-9) continue // P2 B: seam at the courtyard cut has no route ramp on the courtyard side
      const ra = docByCell[a.id].proxies.find((p) => p.semantic === 'ground').shape
      const rb = docByCell[b.id].proxies.find((p) => p.semantic === 'ground').shape
      for (const d of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const s = round9(sb + d)
        for (const lam of LAMBDA7) {
          seamSamples += 1
          const ya = rampGroundY(ra, s, lam)
          const yb = rampGroundY(rb, s, lam)
          if (ya === null || yb === null) { seamUndefined += 1; seamFail += 1; continue }
          const dy = Math.abs(ya - yb)
          if (dy > seamMaxDeltaY) { seamMaxDeltaY = dy; seamMaxAt = { seamCell: a.id, s, lambda: lam } }
          if (dy > 0.01 + 1e-12) seamFail += 1
        }
      }
    }

    // (4) endpoints
    let endpointMissing = 0
    const endpointDetail = {}
    for (const [label, s] of [['sMin', sMin], ['sMax', sMax]]) {
      if (cut !== null && label === 'sMin') { endpointDetail[label] = { s, missing: 0, skippedCourtyard: true }; continue }
      let miss = 0
      for (const lam of LAMBDA7) if (anyGround(s, lam) === null) miss += 1
      endpointDetail[label] = { s, missing: miss }
      endpointMissing += miss
    }

    const pass = routeMissing === 0 && overlapMissing === 0 && seamUndefined === 0 && seamFail === 0 && endpointMissing === 0
    if (!pass) overallPass = false
    out.routes.push({
      routeId: route.id,
      sMin,
      sMax,
      overlapM,
      routeCoverage: { samples: routeSamples, missing: routeMissing, missingS: missingSList.slice(0, 50), missingSCount: missingSList.length },
      overlapCoverage: { samples: overlapSamples, missing: overlapMissing, byCell: overlapByCell },
      seam: { samples: seamSamples, undefined: seamUndefined, fail: seamFail, maxDeltaY: seamMaxDeltaY, maxAt: seamMaxAt },
      endpoints: endpointDetail,
      pass,
    })
  }
  out.pass = overallPass
  return out
}

// ---------------------------------------------------------------------------
// 8. CLI (--self-check only; the build integration lives in build-world.mjs)
// ---------------------------------------------------------------------------
async function runSelfCheck(args) {
  const wi = args.indexOf('--world')
  const worldPath = resolve(wi >= 0 ? args[wi + 1] : join(DATA_DIR, STAGED_WORLD_FILE))
  const ri = args.indexOf('--report')
  const reportPath = ri >= 0 ? resolve(args[ri + 1]) : null
  const world = JSON.parse(await readFile(worldPath, 'utf8'))
  const dataDir = dirname(worldPath)
  const docsByCell = {}
  for (const route of world.routes) {
    for (const cell of route.cells) {
      if (typeof route.courtyardSMax === 'number' && cell.s[1] <= route.courtyardSMax + 1e-9) continue // P2 B courtyard: no route collision record
      const rec = cell.layers && cell.layers.collision && cell.layers.collision.records && cell.layers.collision.records[0]
      assert(rec && rec.url, 'self-check: no collision record for ' + cell.id)
      docsByCell[cell.id] = JSON.parse(await readFile(resolve(dataDir, rec.url), 'utf8'))
    }
  }
  const audit = computeQ04Audit(world, docsByCell)
  audit.world = worldPath
  audit.worldContentHash = world.contentHash
  if (reportPath) {
    await mkdir(dirname(reportPath), { recursive: true })
    await writeFile(reportPath, JSON.stringify(audit, null, 2) + String.fromCharCode(10))
  }
  console.log(JSON.stringify({ pass: audit.pass, routes: audit.routes.map((r) => ({ id: r.routeId, pass: r.pass, routeMissing: r.routeCoverage.missing, routeSamples: r.routeCoverage.samples, overlapMissing: r.overlapCoverage.missing, overlapSamples: r.overlapCoverage.samples, seamUndefined: r.seam.undefined, seamMaxDeltaY: r.seam.maxDeltaY, endpointMissing: r.endpoints.sMin.missing + r.endpoints.sMax.missing })) }, null, 2))
  process.exitCode = audit.pass ? 0 : 1
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h') || argv.length === 0) {
    console.log('Usage: node scripts/collision-proxy-bake.mjs --self-check [--world <world.v2.b2.json>] [--report <path>]')
    console.log('The actual bake is invoked by scripts/build-world.mjs via B2_COLLISION_ROUTES / B2_COLLISION_STAGE.')
  } else if (argv.includes('--self-check')) {
    await runSelfCheck(argv)
  } else {
    console.error('collision-proxy-bake: unknown arguments: ' + argv.join(' '))
    process.exitCode = 2
  }
}
