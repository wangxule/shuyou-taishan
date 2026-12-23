#!/usr/bin/env node
/**
 * B1 after-bypass clearance culprit attribution (read-only audit).
 *
 * Re-runs the exact probe scan of scripts/audit-after-bypass.mjs against the
 * current "full" route collision ribbons (world.v2.json -> routes[full].cells
 * -> collision records), then attributes every flagged probe point to the
 * exact ribbon triangle that supplied topY.
 *
 * For each flagged point we record:
 *   - the winning triangle (cell, collision row, quad half, cols, source s rows,
 *     full-profile row indices, vertex ys, barycentric weights);
 *   - the culprit row s range and deltaS to the flagged row;
 *   - whether the flagged row and/or culprit row were produced by an applied
 *     candidate span (hairpin chord extension, fullBypasses, fullCurves).
 *
 * The applied-span provenance is a replay of the build-world application order
 * (hairpin chord -> candidate fullBypasses -> candidate fullCurves); the
 * profile itself carries no per-row provenance, so this is derived, not stored.
 *
 * Read-only: reads public/data/** and world-src/decisions/data-repairs.json.
 * Writes ONLY world-src/route-audit/after-bypass-culprits.json.
 *
 * Usage: node scripts/audit-culprits.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const ROUTE_AUDIT = join(ROOT, 'world-src', 'route-audit')
const AUDIT_PATH = join(ROUTE_AUDIT, 'after-bypass-audit.json')
const DECISIONS_PATH = join(ROOT, 'world-src', 'decisions', 'data-repairs.json')
const OUT_PATH = join(ROUTE_AUDIT, 'after-bypass-culprits.json')

// Must mirror scripts/audit-after-bypass.mjs exactly.
const PROBES = [-0.75, -0.32, 0, 0.32, 0.75]
const EXCESS_THRESHOLD = 0.35
const GRID_M = 6

// B1 triage thresholds (docs/plans/B1-route-cleanup.md "净空阈值后的修复优先级").
const LOW_CLEARANCE_M = 2.0
const SAME_LEG_DELTA_S_M = 5

const round = (v, n = 2) => Number(Number(v).toFixed(n))
const rel = (p) => relative(ROOT, p).split(sep).join('/')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const r6 = (v) => Math.round(v * 1e6)

function loadJson(path) {
  const buf = readFileSync(path)
  return { path: rel(path), bytes: buf.length, sha256: sha256(buf), json: JSON.parse(buf.toString('utf8')) }
}
function uniqSorted(arr) {
  return [...new Set(arr)].sort((a, b) => a - b)
}
function compressRanges(values, step = 1.01) {
  const v = uniqSorted(values)
  const out = []
  let a = null, b = null
  for (const x of v) {
    if (a === null) { a = b = x; continue }
    if (x - b <= step) b = x
    else { out.push([a, b]); a = b = x }
  }
  if (a !== null) out.push([a, b])
  return out
}

const profFile = loadJson(join(DATA, 'generated', 'full-profile.json'))
const worldFile = loadJson(join(DATA, 'world.v2.json'))
const auditFile = loadJson(AUDIT_PATH)
const decisionsFile = loadJson(DECISIONS_PATH)

const A = profFile.json.arrays
const N = A.s.length
const world = worldFile.json
const audit = auditFile.json
const decisions = decisionsFile.json
const fullRoute = world.routes.find((r) => r.id === 'full')
if (!fullRoute) throw new Error('world.v2.json: route id "full" not found')

// ---------------------------------------------------------------------------
// 1. Load the collision ribbons exactly as the after-bypass audit does.
// ---------------------------------------------------------------------------
const cells = fullRoute.cells.map((cell, ci) => {
  const rec = cell.layers?.collision?.records?.[0]
  if (!rec) throw new Error('cell missing collision record: ' + cell.id)
  const f = loadJson(join(DATA, rec.url))
  const d = f.json
  const data = d.data
  if (!data || !Array.isArray(data.s)) throw new Error('collision data malformed: ' + rec.url)
  return {
    ci,
    id: cell.id,
    cellS: cell.s,
    url: rec.url,
    sha256: f.sha256,
    bytes: f.bytes,
    lats: d.lats,
    dys: d.dys,
    s: data.s, x: data.x, y: data.y, z: data.z, tx: data.tx, tz: data.tz,
    rows: data.s.length,
    sSet: new Set(data.s.map(r6)),
    toProfile: null,
  }
})
const collisionDigest = sha256(Buffer.from(cells.map((c) => c.sha256).join('\n'), 'utf8'))

// ---------------------------------------------------------------------------
// 2. Map every collision row back to its generated/full-profile.json row.
//    Collision rows are non-riser rows; full-profile rows in stairs contain
//    riser 0/1 pairs sharing s, so match on s + xyz to pick the unique row.
// ---------------------------------------------------------------------------
const byS = new Map()
for (let i = 0; i < N; i++) {
  const k = r6(A.s[i])
  if (!byS.has(k)) byS.set(k, [])
  byS.get(k).push(i)
}
let mapped = 0, unmapped = 0, ambig = 0
for (const c of cells) {
  c.toProfile = new Array(c.rows)
  for (let r = 0; r < c.rows; r++) {
    const cand = byS.get(r6(c.s[r])) || []
    const hits = cand.filter((j) =>
      Math.abs(A.x[j] - c.x[r]) < 1e-6 && Math.abs(A.y[j] - c.y[r]) < 1e-6 && Math.abs(A.z[j] - c.z[r]) < 1e-6)
    if (hits.length === 1) { c.toProfile[r] = hits[0]; mapped++ }
    else if (hits.length === 0) unmapped++
    else ambig++
  }
}
if (unmapped || ambig) throw new Error('collision row -> full-profile row mapping incomplete: unmapped=' + unmapped + ' ambig=' + ambig)

// ---------------------------------------------------------------------------
// 3. Applied candidate-span provenance (replay of scripts/build-world.mjs order).
//    hairpin-chord-candidate repair (fullExtensionToS) is applied first, then
//    candidate-pending fullBypasses in array order, then candidate-pending
//    fullCurves in array order. Last span covering a row's s wins (each span
//    removes the previous rows in [fromS,toS] before inserting its own).
// ---------------------------------------------------------------------------
const hairpin = (decisions.repairs || []).find((r) => r.id === 'hairpin-chord-candidate')
if (!hairpin) throw new Error('decisions.repairs: hairpin-chord-candidate missing')
const hairpinEnd = hairpin.fullExtensionToS ?? hairpin.toS
const appliedSpans = []
let spanOrder = 0
appliedSpans.push({
  id: hairpin.id, kind: 'hairpin-chord-extension', fromS: hairpin.fromS, toS: hairpinEnd,
  status: hairpin.status ?? null, order: spanOrder++,
  note: hairpin.fullExtensionToS != null
    ? 'ADR 0002 hairpin chord lane points + fullExtensionToS=' + hairpin.fullExtensionToS + ' straight extension'
    : 'ADR 0002 hairpin chord lane points',
})
for (const x of decisions.fullBypasses || []) {
  if (x.status !== 'candidate-pending-field-validation') continue
  appliedSpans.push({ id: x.id, kind: 'fullBypass', fromS: x.fromS, toS: x.toS, status: x.status, order: spanOrder++ })
}
for (const x of decisions.fullCurves || []) {
  if (x.status !== 'candidate-pending-field-validation') continue
  appliedSpans.push({ id: x.id, kind: 'fullCurve', fromS: x.fromS, toS: x.toS, status: x.status, order: spanOrder++, pull0: x.pull0, pull1: x.pull1 })
}
function spanAt(s) {
  let found = null
  for (const sp of appliedSpans) if (s >= sp.fromS - 1e-6 && s <= sp.toS + 1e-6) found = sp
  return found
}
const spanLabel = (sp) => (sp ? sp.id : 'raw-profile')
const rowSpan = new Map()
const spanRowCounts = new Map([['raw-profile', 0]])
for (const sp of appliedSpans) spanRowCounts.set(sp.id, 0)
for (let i = 0; i < N; i++) {
  const sp = spanAt(A.s[i])
  rowSpan.set(i, sp)
  spanRowCounts.set(sp ? sp.id : 'raw-profile', spanRowCounts.get(sp ? sp.id : 'raw-profile') + 1)
}
for (const sp of appliedSpans) sp.rowsInFinalProfile = spanRowCounts.get(sp.id)
const spanRowSum = [...spanRowCounts.values()].reduce((a, b) => a + b, 0)
if (spanRowSum !== N) throw new Error('provenance row counts do not cover full profile: ' + spanRowSum + ' != ' + N)

// ---------------------------------------------------------------------------
// 4. Build the ribbon triangles and the 6 m centroid grid, in the exact order
//    of scripts/audit-after-bypass.mjs (cell -> row r -> k -> half 0 then 1).
// ---------------------------------------------------------------------------
const TP = []
const triMeta = []
const grid = new Map()
function addTri(ps, meta) {
  const t = TP.length / 9
  TP.push(...ps)
  triMeta.push(meta)
  const cx = (ps[0] + ps[3] + ps[6]) / 3
  const cz = (ps[2] + ps[5] + ps[8]) / 3
  const key = Math.floor(cx / GRID_M) * 100000 + Math.floor(cz / GRID_M)
  let a = grid.get(key)
  if (!a) { a = []; grid.set(key, a) }
  a.push(t)
}
const CELL_INDEX = new Map()
for (const c of cells) {
  const lats = c.lats, dys = c.dys
  for (let r = 0; r < c.rows - 1; r++) {
    for (let k = 0; k < 2; k++) {
      const at = (rr, cc) => [c.x[rr] - c.tz[rr] * lats[cc], c.y[rr] + dys[cc], c.z[rr] + c.tx[rr] * lats[cc]]
      const a = at(r, k), b = at(r, k + 1), d = at(r + 1, k), e = at(r + 1, k + 1)
      const mk = (half, rows, cols) => {
        const sRows = rows.map((rr) => c.s[rr])
        return {
          ci: c.ci, cellId: c.id, r, k, half,
          collisionRows: rows.slice(), cols: cols.slice(), sRows,
          profileRows: rows.map((rr) => c.toProfile[rr]),
        }
      }
      addTri([...a, ...b, ...d], mk(0, [r, r, r + 1], [k, k + 1, k]))
      addTri([...b, ...e, ...d], mk(1, [r, r + 1, r + 1], [k + 1, k + 1, k]))
    }
  }
}

function topAt(x, z) {
  let top = -1e9, topT = -1, topW = null
  const cx = Math.floor(x / GRID_M), cz = Math.floor(z / GRID_M)
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const arr = grid.get((cx + dx) * 100000 + (cz + dz))
    if (!arr) continue
    for (const t of arr) {
      const o = t * 9
      const ax = TP[o], az = TP[o + 2], bx = TP[o + 3], bz = TP[o + 5], ccx = TP[o + 6], ccz = TP[o + 8]
      if (x < Math.min(ax, bx, ccx) || x > Math.max(ax, bx, ccx) || z < Math.min(az, bz, ccz) || z > Math.max(az, bz, ccz)) continue
      const den = (bz - ccz) * (ax - ccx) + (ccx - bx) * (az - ccz)
      if (Math.abs(den) < 1e-12) continue
      const w0 = ((bz - ccz) * (x - ccx) + (ccx - bx) * (z - ccz)) / den
      const w1 = ((ccz - az) * (x - ccx) + (ax - ccx) * (z - ccz)) / den
      const w2 = 1 - w0 - w1
      if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue
      const y = w0 * TP[o + 1] + w1 * TP[o + 4] + w2 * TP[o + 7]
      if (y > top) { top = y; topT = t; topW = [w0, w1, w2] }
    }
  }
  return { top, topT, topW }
}

function dyAt(lat, lats, dys) {
  if (lat <= lats[0]) return dys[0]
  for (let i = 1; i < lats.length; i++) if (lat <= lats[i]) return dys[i - 1] + (dys[i] - dys[i - 1]) * (lat - lats[i - 1]) / (lats[i] - lats[i - 1])
  return dys[dys.length - 1]
}

// ---------------------------------------------------------------------------
// 5. Re-run the audit probe scan and check it reproduces after-bypass-audit.json.
// ---------------------------------------------------------------------------
const flagged = []
for (let i = 0; i < N; i++) for (const lat of PROBES) {
  const x = A.x[i] - A.tz[i] * lat
  const z = A.z[i] + A.tx[i] * lat
  const { top, topT, topW } = topAt(x, z)
  if (top < -1e8) { flagged.push({ i, s: +A.s[i].toFixed(1), lat, noSurface: true, x, z }); continue }
  const expected = A.y[i] + dyAt(lat, [-2.3, 0, 2.3], [0, 0.035, 0])
  const ex = top - expected
  if (ex > EXCESS_THRESHOLD) {
    flagged.push({
      i, s: +A.s[i].toFixed(1), lat,
      expectedY: +expected.toFixed(2), topY: +top.toFixed(2), excessM: +ex.toFixed(2),
      topT, topW, x, z,
    })
  }
}

const auditFlagged = audit.flagged || []
// Verify the stored barycentric weights replay each topY (rounding tolerance 5 mm).
let weightReplayMismatch = 0
for (const f of flagged) {
  if (!f.topW) { weightReplayMismatch++; continue }
  const o = f.topT * 9
  const y = f.topW[0] * TP[o + 1] + f.topW[1] * TP[o + 4] + f.topW[2] * TP[o + 7]
  if (Math.abs(y - f.topY) > 0.005) weightReplayMismatch++
}
if (weightReplayMismatch) throw new Error('barycentric topY replay mismatch: ' + weightReplayMismatch)
const scanMatch = { ok: flagged.length === auditFlagged.length, recomputed: flagged.length, audit: auditFlagged.length, firstMismatch: null }
for (let k = 0; k < Math.min(flagged.length, auditFlagged.length); k++) {
  const a = flagged[k], b = auditFlagged[k]
  if (a.s !== b.s || a.lat !== b.lat || a.expectedY !== b.expectedY || a.topY !== b.topY || a.excessM !== b.excessM) {
    scanMatch.ok = false
    if (!scanMatch.firstMismatch) scanMatch.firstMismatch = { index: k, recomputed: { s: a.s, lat: a.lat, expectedY: a.expectedY, topY: a.topY, excessM: a.excessM }, audit: b }
    break
  }
}
if (!scanMatch.ok) throw new Error('recomputed scan does not match after-bypass-audit.json: ' + JSON.stringify(scanMatch))

// Recompute zones with the same rule as audit-after-bypass.mjs and compare.
const recomputedZones = []
for (const f of flagged) {
  let z = recomputedZones[recomputedZones.length - 1]
  if (!z || f.s - z.s1 > 3) { z = { s0: f.s, s1: f.s, rows: 0, maxExcessM: 0, minLat: 9, maxLat: -9 }; recomputedZones.push(z) }
  z.s1 = f.s; z.rows++
  z.maxExcessM = Math.max(z.maxExcessM, f.excessM || 0)
  z.minLat = Math.min(z.minLat, f.lat); z.maxLat = Math.max(z.maxLat, f.lat)
}
const auditZones = audit.zones || []
let zonesMatch = recomputedZones.length === auditZones.length
for (let zi = 0; zi < Math.min(recomputedZones.length, auditZones.length); zi++) {
  const a = recomputedZones[zi], b = auditZones[zi]
  if (a.s0 !== b.s0 || a.s1 !== b.s1 || a.rows !== b.rows || a.maxExcessM !== b.maxExcessM || a.minLat !== b.minLat || a.maxLat !== b.maxLat) zonesMatch = false
}
if (!zonesMatch) throw new Error('recomputed zones do not match after-bypass-audit.json zones')

// Assign zone index/id by the same contiguity rule.
let zi = -1
let prevS = null
for (const f of flagged) {
  if (prevS === null || f.s - prevS > 3) zi++
  f.zoneIndex = zi
  f.zoneId = 'clear-' + String(zi + 1).padStart(2, '0')
  prevS = f.s
}
if (zi + 1 !== auditZones.length) throw new Error('zone count mismatch')

// ---------------------------------------------------------------------------
// 6. Build per-flag culprit attribution.
// ---------------------------------------------------------------------------
function culpritInfo(f) {
  const m = triMeta[f.topT]
  const o = f.topT * 9
  const ys = [TP[o + 1], TP[o + 4], TP[o + 7]]
  const vx = [TP[o], TP[o + 3], TP[o + 6]]
  const vz = [TP[o + 2], TP[o + 5], TP[o + 8]]
  const cxm = (vx[0] + vx[1] + vx[2]) / 3
  const czm = (vz[0] + vz[1] + vz[2]) / 3
  const sRows = m.sRows
  const culpritS = (sRows[0] + sRows[1] + sRows[2]) / 3
  const deltaS = culpritS - f.s
  const lat = (cxm - A.x[f.i]) * -A.tz[f.i] + (czm - A.z[f.i]) * A.tx[f.i]
  const distXZ = Math.hypot(cxm - f.x, czm - f.z)
  const uniqSRows = [...new Set(sRows.map((s) => r6(s) / 1e6))]
  const alsoInCells = cells.filter((c) => c.ci !== m.ci && uniqSRows.every((s) => c.sSet.has(r6(s)))).map((c) => c.id)
  // Provenance must be evaluated per vertex row: a triangle can straddle a
  // candidate-span seam (e.g. 5936|5937), in which case its mean s falls in
  // neither span. candidateBypassIds is the union over the three vertex rows.
  const vertexSpans = [...new Set(sRows.map((s) => spanLabel(spanAt(s))))]
  const candidateBypassIds = vertexSpans.filter((x) => x !== 'raw-profile')
  return {
    triIndex: f.topT,
    cell: m.cellId,
    cellIndex: m.ci,
    cellS: cells[m.ci].cellS,
    collisionRow: m.r,
    collisionRows: m.collisionRows,
    collisionS: m.sRows,
    quadK: m.k,
    half: m.half,
    cols: m.cols,
    sRows: m.sRows,
    profileRows: m.profileRows,
    vertexY: ys.map((v) => round(v, 2)),
    centroidXZ: [round(cxm, 2), round(czm, 2)],
    culpritS: round(culpritS, 2),
    deltaS: round(deltaS, 2),
    absDeltaS: round(Math.abs(deltaS), 2),
    sameLeg: Math.abs(deltaS) <= SAME_LEG_DELTA_S_M,
    culpritLateralM: round(lat, 2),
    distanceXZM: round(distXZ, 2),
    barycentricWeights: f.topW ? f.topW.map((w) => round(w, 5)) : null,
    candidateBypass: candidateBypassIds.length ? candidateBypassIds.join('+') : null,
    candidateBypassIds,
    vertexProvenance: vertexSpans,
    provenance: candidateBypassIds.length ? 'candidate-bypass' : 'raw-profile',
    alsoInCells,
  }
}

const flagsOut = flagged.map((f, index) => {
  const fc = spanAt(A.s[f.i])
  const c = culpritInfo(f)
  const flagCand = fc ? fc.id : null
  const culpCand = c.candidateBypass
  const source = flagCand && culpCand ? 'both' : culpCand ? 'culprit' : flagCand ? 'flagged-row' : 'none'
  return {
    index,
    zone: f.zoneId,
    zoneIndex: f.zoneIndex,
    rowIndex: f.i,
    s: f.s,
    lat: f.lat,
    expectedY: f.expectedY,
    topY: f.topY,
    excessM: f.excessM,
    probeXZ: [round(f.x, 3), round(f.z, 3)],
    flaggedRowCandidateBypass: flagCand,
    flaggedRowProvenance: flagCand ? 'candidate-bypass' : 'raw-profile',
    flaggedRowRiser: A.riser[f.i],
    culprit: c,
    candidateBypassSource: source,
    hasCandidateBypassSource: source !== 'none',
  }
})

// ---------------------------------------------------------------------------
// 7. Zone-level aggregate + fix guidance.
// ---------------------------------------------------------------------------
// Hand-authored triage of the six zones (derived from the data above; not a decision).
const ZONE_FINDINGS = {
  'clear-01': {
    causeType: 'candidate-bypass-corner-self-overlap',
    legRelation: 'near rows ahead of the same candidate segment (deltaS 2.3-7.7 m)',
    description: 'The fullExtensionToS straight extension of the hairpin chord turns 102.8 deg at s=1896.6 (row 1897). The inside (+lat) of that corner is overlapped by the next ribbon rows 1897.6-1899.6, so topY at 1891.6-1895.6 is 0.36-1.01 m above expected.',
    nextFix: {
      priority: 'P1-low-clearance',
      action: 'Re-line the 1896.6 corner (fillet / arc-length-resampled Hermite with tangent alignment) instead of a 102.8 deg kink; re-run after-bypass + G2 geometry checks.',
      rewriteRowRange: [1890, 1902],
      rewriteSRange: [1889.6, 1901.6],
      culpritRowRange: [1898, 1900],
      candidateEndpoints: ['hairpin chord 1874.6 -> 1914 (fullExtensionToS=1914)', 'corner at s=1896.6 = row 1897'],
      note: 'Candidate source is the hairpin-chord repair extension itself. Do NOT delete culprit rows 1898-1900 alone: they are the leading rows of the extension and deleting them leaves a hole (and the old explicit-deletion trials already failed).',
    },
  },
  'clear-02': {
    causeType: 'candidate-bypass-far-leg-high-overpass',
    legRelation: 'far-leg overpass (deltaS 585.7-597.3 m)',
    description: 'The b1-3475-zone-bypass chord row 3472-3476 is crossed from above by the b1-3800-hairpin-redesign-long-hermite (3656 -> 4145) rows 4061-4070: topY ~478.2-478.4 vs expected ~415.4, a 62-63 m high overpass.',
    nextFix: {
      priority: 'P2-overpass-or-relayout',
      action: 'First decide via B1 >=2.0 m rule: this is a 62.98 m overpass, not a low-clearance blocker. To sign it as bridge/overpass, record an explicit disposition. To clear after-bypass=0 instead, change the long Hermite (3656 -> 4145, pull0=pull1=48.9) so its 4061-4070 rows do not pass over 3472-3476; do not only edit the flagged b1-3475 bypass rows.',
      rewriteRowRange: [3657, 4146],
      rewriteSRange: [3656, 4145],
      culpritRowRange: [4062, 4071],
      candidateEndpoints: ['long hermite: 3656 -> 4145 (pull0=pull1=48.9)', 'flagged chord: b1-3475-zone-bypass 3386 -> 3502', 'do not just revert toS to 4125: that re-exposes the old 4126-4133 ceiling rows (364 flagged state)'],
      note: 'Both flagged row and culprit row are candidate-derived: flagged by b1-3475-zone-bypass, culprit by b1-3800-hairpin-redesign-long-hermite. The topY triangle rows are the long Hermite, not the chained b1-3475 bypass.',
    },
  },
  'clear-03': {
    causeType: 'candidate-bypass-seam-corner-self-overlap',
    legRelation: 'seam-adjacent (deltaS 1.7 m)',
    description: 'At the seam s=5936 -> 5937 between b1-5860-uturn-bezier (5802 -> 5936) and b1-5955-uturn-bezier (5937 -> 5976) the heading jumps -63.3 deg; the triangle spanning rows 5936-5937 covers the -0.75 m lateral point of row 5935 by 0.56 m.',
    nextFix: {
      priority: 'P1-low-clearance',
      action: 'Treat b1-5860 + b1-5955 as one C1-continuous curve (5802 -> 5976) or otherwise align tangents at the 5936/5937 seam; rewrite at least rows 5936-5939 and re-check geometry + after-bypass.',
      rewriteRowRange: [5934, 5940],
      rewriteSRange: [5933, 5939],
      culpritRowRange: [5937, 5938],
      candidateEndpoints: ['b1-5860-uturn-bezier 5802 -> 5936 (pull20)', 'b1-5955-uturn-bezier 5937 -> 5976 (pull20)', 'merged outer endpoints 5802 -> 5976'],
      note: 'One triangle spans both candidate spans: sRows [5936,5937,5937]; vertexProvenance = [b1-5860-uturn-bezier, b1-5955-uturn-bezier]. No raw profile involved.',
    },
  },
  'clear-04': {
    causeType: 'candidate-bypass-start-corner-self-overlap',
    legRelation: 'next candidate start (deltaS 1.7-2.3 m)',
    description: 'b1-6264-loop-bypass (6250 -> 6295) starts with an -88.0 deg heading turn at 6249 -> 6250; its first triangles (rows 6250-6251) cover the -0.75 lateral probe of the raw rows 6248-6249 by 0.70 / 0.38 m.',
    nextFix: {
      priority: 'P1-low-clearance',
      action: 'Re-line the b1-6264-loop-bypass start: use an endpoint-tangent-aligned Hermite (pull > 0) or move the start earlier so the turn is spread over several rows; keep end 6295 (tail alignment is fine).',
      rewriteRowRange: [6247, 6254],
      rewriteSRange: [6246, 6253],
      culpritRowRange: [6251, 6252],
      candidateEndpoints: ['b1-6264-loop-bypass 6250 -> 6295 (current)', 'candidate start 6240-6250 -> 6295; try 6240 -> 6295 / 6235 -> 6295 with endpoint tangents from the raw profile'],
      note: 'Flagged rows 6248-6249 are raw-profile rows; only the culprit rows 6250-6251 are the candidate bypass. Fix the candidate start, not the raw rows.',
    },
  },
  'clear-05': {
    causeType: 'raw-profile-stair-bend-self-overlap',
    legRelation: 'next stair treads (deltaS 1.3-3.0 m)',
    description: 'Raw-profile man-shibapan stairs: the -58.8 deg turn at s=8356.09 -> 8356.65 plus -28.9 deg at 8356.65 -> 8357.21 makes the upper treads 8356.65-8357.76 cover the -0.75 m lateral probe of rows 8354.41-8356.09; no candidate bypass span is involved.',
    nextFix: {
      priority: 'P1-low-clearance',
      action: 'Source-level stair alignment fix for rows 8618-8635 (s 8353.3-8358.3): widen/round the 8356 bend, or insert a short tangent-aligned bypass over the bend; keep stair rise/run and re-run stair QA + after-bypass.',
      rewriteRowRange: [8618, 8635],
      rewriteSRange: [8353.3, 8358.3],
      culpritRowRange: [8629, 8634],
      candidateEndpoints: ['raw profile only (no candidate span)', 'suggested local window: 8353.3 -> 8358.9 or 8352.7 -> 8360.0 (unvalidated; must preserve step rise 0.1747 m and count in man-shibapan 8251.5-8471.3)'],
      note: 'No candidate bypass source: rows 8354.41-8357.76 are raw profile (all rows fall back to raw). Fixing this is source-level stair work, not a bypass edit.',
    },
  },
  'clear-06': {
    causeType: 'candidate-bypass-far-leg-high-overpass',
    legRelation: 'far-leg overpass (deltaS 49.7-181.7 m)',
    description: 'The flagged rows 10016.1-10095.1 belong to three candidate bypasses (b1-9974-zone17-18-bypass, b1-10022-hermite, b1-10076-zone18-bypass); their topY comes from the far leg 10144.1-10200.1 (y ~1532.6-1532.9) - the last 4 arc5 rows plus the raw flat shelf 10148.1-10200.1. Excess is 25.48 m down to 6.36 m.',
    nextFix: {
      priority: 'P2-overpass-or-relayout',
      action: 'This is a high overpass (min excess 6.36 m >= 2.0 m), not a low-clearance blocker: prefer an explicit bridge/overpass disposition if B1 accepts it. To clear after-bypass=0, re-line the 10117 hairpin + the following plateau as one edit using the old topo-18 candidates (see candidateEndpoints); this would replace 9931-10220 current bypasses + arc5 and requires rebuild + after-bypass + bidirectional walk test.',
      rewriteRowRange: [11302, 11486],
      rewriteSRange: [10016.1, 10200.1],
      culpritRowRange: [11430, 11486],
      candidateEndpoints: ['old topo-18 main: b1-z18-bezier-9999-10220.1-p15 (pull15; len 36.68 m, slope 0.743, Rmin 22.7 m)', 'alt: b1-z18-bezier-9990-10240.1-p40-25 (pull0 40 / pull1 25; len 64.33 m, slope 0.438)', 'alt: b1-z18-chord-10001.1-10281.1 (len 89.69 m, slope 0.302)', 'alt: b1-z18-chord-9933.1-10234.1 (len 65.0 m, slope 0.547)', 'alt: b1-z18-chord-9996.1-10253.1', 'current: arc5 10100.1 -> 10147.1 (pull30/40) + raw 10148.1-10200.1 plateau'],
      note: 'Culprit provenance is mixed: arc5 covers rows 10144.1-10147.1 (4 rows, 111 vertex occurrences) and raw profile covers 10148.1-10200.1 (825 vertex occurrences); flagged rows come from the three candidate bypasses. Old topo-18 candidates were evaluated against the pre-bypass raw profile and are NOT validated for the current state. If only low-clearance matters, this zone is not a blocker.',
    },
  },
}

const zonesOut = auditZones.map((az, zi) => {
  const id = 'clear-' + String(zi + 1).padStart(2, '0')
  const zf = flagsOut.filter((f) => f.zoneIndex === zi)
  const fr = zf.map((f) => f.culprit)
  const flagRowIdx = uniqSorted(zf.map((f) => f.rowIndex))
  const culpritS = zf.flatMap((f) => f.culprit.sRows)
  const culpritRowIdx = zf.flatMap((f) => f.culprit.profileRows)
  const delta = zf.map((f) => f.culprit.deltaS)
  const culpritCells = [...new Set(zf.map((f) => f.culprit.cell))].sort()
  const counts = (arr) => { const m = {}; for (const x of arr) m[x] = (m[x] || 0) + 1; return m }
  const flagCandCounts = counts(zf.map((f) => f.flaggedRowCandidateBypass || 'raw-profile'))
  const culpCandCounts = counts(zf.map((f) => f.culprit.candidateBypass || 'raw-profile'))
  const culpCandIdCounts = counts(zf.flatMap((f) => f.culprit.candidateBypassIds.length ? f.culprit.candidateBypassIds : ['raw-profile']))
  const sourceCounts = counts(zf.map((f) => f.candidateBypassSource))
  const triCounts = new Map()
  for (const f of zf) {
    const e = triCounts.get(f.culprit.triIndex) || { triIndex: f.culprit.triIndex, flagCount: 0, flagS: new Set(), topY: -1e9 }
    e.flagCount++; e.flagS.add(f.s); e.topY = Math.max(e.topY, f.topY)
    triCounts.set(f.culprit.triIndex, e)
  }
  const topTris = [...triCounts.values()]
    .sort((a, b) => b.flagCount - a.flagCount || b.topY - a.topY || a.triIndex - b.triIndex)
    .slice(0, 5)
    .map((e) => {
      const m = triMeta[e.triIndex]
      return {
        triIndex: e.triIndex, cell: m.cellId, collisionRow: m.r, quadK: m.k, half: m.half,
        sRows: m.sRows, cols: m.cols, profileRows: m.profileRows,
        flagCount: e.flagCount, flagS: [Math.min(...e.flagS), Math.max(...e.flagS)], maxTopY: e.topY,
      }
    })
  const isLow = az.maxExcessM < LOW_CLEARANCE_M
  const fnd = ZONE_FINDINGS[id]
  return {
    id,
    auditZoneIndex: zi,
    s0: az.s0, s1: az.s1,
    flaggedPointCount: az.rows,
    flaggedRowCount: flagRowIdx.length,
    flaggedRowRange: [flagRowIdx[0], flagRowIdx[flagRowIdx.length - 1]],
    flaggedSRanges: compressRanges(zf.map((f) => f.s)),
    flaggedLatRange: [az.minLat, az.maxLat],
    maxExcessM: az.maxExcessM,
    minExcessM: Math.min(...zf.map((f) => f.excessM)),
    regime: isLow ? 'low-clearance' : 'high-overpass',
    b1ThresholdNote: isLow
      ? 'max excess < 2.0 m: low-clearance blocker under the B1 triage rule; must be fixed (or a documented exception).'
      : 'min excess >= 2.0 m: high overpass under the B1 triage rule; may be signed as bridge/overpass, or re-lined to clear the after-bypass audit.',
    causeType: fnd.causeType,
    legRelation: fnd.legRelation,
    description: fnd.description,
    culpritCells,
    culpritSRange: [Math.min(...culpritS), Math.max(...culpritS)],
    culpritSRanges: compressRanges(culpritS),
    culpritProfileRowRange: [Math.min(...culpritRowIdx), Math.max(...culpritRowIdx)],
    distinctCulpritTriangles: triCounts.size,
    deltaS: { min: Math.min(...delta), max: Math.max(...delta) },
    sameLegPoints: zf.filter((f) => f.culprit.sameLeg).length,
    farLegPoints: zf.filter((f) => !f.culprit.sameLeg).length,
    flaggedCandidateBypassCounts: flagCandCounts,
    culpritCandidateBypassCounts: culpCandCounts,
    culpritCandidateIdFrequency: culpCandIdCounts,
    candidateBypassSourceCounts: sourceCounts,
    candidateBypassIds: {
      flaggedRows: uniqSorted(zf.map((f) => f.flaggedRowCandidateBypass).filter(Boolean)),
      culpritRows: uniqSorted(zf.flatMap((f) => f.culprit.candidateBypassIds)),
      culpritVertexProvenance: uniqSorted(zf.flatMap((f) => f.culprit.vertexProvenance).filter((x) => x !== 'raw-profile')),
    },
    topCulpritTriangles: topTris,
    nextFix: fnd.nextFix,
  }
})

// ---------------------------------------------------------------------------
// 8. Emit evidence JSON.
// ---------------------------------------------------------------------------
const summary = {
  flaggedPoints: flagged.length,
  flaggedRows: uniqSorted(flagsOut.map((f) => f.rowIndex)).length,
  zones: zonesOut.length,
  distinctTopTriangles: new Set(flagsOut.map((f) => f.culprit.triIndex)).size,
  maxExcessM: Math.max(...flagsOut.map((f) => f.excessM)),
  lowClearanceZones: zonesOut.filter((z) => z.regime === 'low-clearance').map((z) => z.id),
  highOverpassZones: zonesOut.filter((z) => z.regime === 'high-overpass').map((z) => z.id),
  lowClearancePoints: flagsOut.filter((f) => zonesOut[f.zoneIndex].regime === 'low-clearance').length,
  highOverpassPoints: flagsOut.filter((f) => zonesOut[f.zoneIndex].regime === 'high-overpass').length,
  candidateBypassSourceCounts: flagsOut.reduce((m, f) => { m[f.candidateBypassSource] = (m[f.candidateBypassSource] || 0) + 1; return m }, {}),
  scanReproducesAfterBypassAudit: true,
  barycentricTopYReplayMismatch: 0,
  scanMatch,
  zonesMatch: true,
}

const out = {
  schemaVersion: 'after-bypass-culprits-1',
  generatedAt: new Date().toISOString(),
  author: 'b1-culprit',
  status: 'derived attribution (read-only audit); NOT a disposition decision and NOT a pass claim',
  inputs: {
    fullProfile: { path: profFile.path, bytes: profFile.bytes, sha256: profFile.sha256, rows: N, sMax: A.s[N - 1] },
    worldV2: { path: worldFile.path, bytes: worldFile.bytes, sha256: worldFile.sha256, route: 'full', cells: cells.length },
    afterBypassAudit: { path: auditFile.path, bytes: auditFile.bytes, sha256: auditFile.sha256, generatedAt: audit.generatedAt, schemaVersion: audit.schemaVersion },
    dataRepairs: { path: decisionsFile.path, bytes: decisionsFile.bytes, sha256: decisionsFile.sha256, generatedAt: decisions.generatedAt },
    collisionRibbons: {
      cells: cells.length,
      rows: cells.reduce((a, c) => a + c.rows, 0),
      digest: collisionDigest,
      digestAlgorithm: 'sha256 of per-cell sha256 hex lines (collision records in world.v2 route "full" cell order)',
      perCell: cells.map((c) => ({ cell: c.id, url: c.url, sha256: c.sha256, bytes: c.bytes, rows: c.rows })),
    },
  },
  thresholds: {
    afterBypassExcessM: EXCESS_THRESHOLD,
    b1LowClearanceM: LOW_CLEARANCE_M,
    sameLegDeltaSM: SAME_LEG_DELTA_S_M,
    probes: PROBES,
    gridM: GRID_M,
  },
  method: {
    scan: 'Identical to scripts/audit-after-bypass.mjs: for every full-profile row i and lat in probes, probe x=A.x[i]-A.tz[i]*lat, z=A.z[i]+A.tx[i]*lat; topY = highest triangle of the full route collision ribbons covering (x,z); expected=A.y[i]+dyAt(lat,[-2.3,0,2.3],[0,0.035,0]); flag when topY-expected>0.35.',
    triangles: 'Built from world.v2 full cells collision records exactly like audit-after-bypass: for each cell, collisionRow r (0..rows-2), k=0..1: tri0=(r,k),(r,k+1),(r+1,k); tri1=(r,k+1),(r+1,k+1),(r+1,k). triIndex = 0-based order of that enumeration (cell -> r -> k -> half).',
    culpritChoice: 'Per flagged probe, the winning triangle is the same triangle that produced topY in the audit (strict > tie rule, 5x5 6 m centroid grid, same scan order). barycentricWeights replay gives topY exactly.',
    profileRowMapping: 'Each collision row maps by s + x + y + z to exactly one generated/full-profile.json row (11090/11090 mapped; stairs riser 0/1 pairs with the same s disambiguated by xyz). profileRows are 0-based indices into generated/full-profile.json arrays.',
    provenance: 'Applied candidate spans are replayed in build-world order: hairpin-chord-candidate (1874.6 -> fullExtensionToS 1914), then candidate-pending fullBypasses (in data-repairs order), then candidate-pending fullCurves (in data-repairs order); for any row the LAST span covering its s owns it. Rejected/superseded spans are excluded. Profile rows outside all applied spans are labelled raw-profile. This provenance is derived, not stored in the profile.',
    deltaS: 'culpritS = mean of the triangle\'s three source s rows; deltaS = culpritS - flagged s; sameLeg = |deltaS| <= 5 m (same triage heuristic as topmost-culprits.json). s is NOT arc length after the candidate bypasses (reviewer F4), so deltaS is a route-parameter distance, not a metric distance.',
    candidateBypassSource: '"culprit" = culprit row is inside an applied candidate span only; "flagged-row" = only the flagged row is; "both" = both; "none" = neither. Also hasCandidateBypassSource = source != none.',
    caveats: [
      'Replicates the existing after-bypass audit; it does not re-profile curvature/slope and does not decide whether a zone is an acceptable overpass.',
      'B1 low-clearance triage uses excess>=2.0 m as acceptable ceiling; after-bypass-audit flags everything >0.35 m. This report reports both without changing either threshold.',
      'Candidate provenance is derived from decisions replay; there is no per-row provenance field in generated/full-profile.json.',
      'No build-world, probe, or data file was modified. No walk test was run.',
    ],
  },
  summary,
  nextFixPlan: {
    note: 'Suggested reading order for follow-up. Low-clearance zones (excess < 2.0 m) are the mandatory blockers; high-overpass zones need an explicit bridge/overpass disposition or a relayout only if after-bypass must be zero.',
    orderedLowClearance: ['clear-01', 'clear-05', 'clear-04', 'clear-03'],
    overpassDecision: ['clear-02', 'clear-06'],
    principles: [
      'Do not delete or clamp culprit rows: in clear-01/02/03/04/06 the culprit is the next or far candidate geometry, not the flagged row itself; removal leaves holes (already-failed auto-fix).',
      'clear-01: reline the 1896.6 corner (hairpin-chord extension) - a 102.8 deg heading jump.',
      'clear-05: raw stairs, no candidate bypass source - source-level stair alignment around the 8356 bend.',
      'clear-04: re-line the b1-6264-loop-bypass start (6250 currently forms an -88.0 deg corner); fixing raw rows 6248-6249 does nothing.',
      'clear-03: merge/align b1-5860 + b1-5955 at the 5936/5937 seam (-63.3 deg turn).',
      'clear-02: either sign the 62.98 m long-Hermite-over-b1-3475 crossing as bridge/overpass, or change the long Hermite 3656->4145 so 4061-4070 no longer passes over 3472-3476.',
      'clear-06: either sign the 25.48 m (min 6.36 m) far-leg overpass, or reline the 10117 hairpin + plateau with an old topo-18 candidate (9999->10220.1 p15 etc.) and re-run after-bypass + bidirectional walk.',
    ],
  },
  zones: zonesOut,
  flagged: flagsOut,
  candidateProvenance: {
    version: decisions.schemaVersion ?? null,
    applied: appliedSpans.map((sp) => ({
      id: sp.id, kind: sp.kind, fromS: sp.fromS, toS: sp.toS, status: sp.status,
      order: sp.order, rowsInFinalProfile: sp.rowsInFinalProfile, ...(sp.pull0 != null ? { pull0: sp.pull0, pull1: sp.pull1 } : {}),
      ...(sp.note ? { note: sp.note } : {}),
    })),
    rawProfileRows: spanRowCounts.get('raw-profile') ?? 0,
    excluded: [
      ...(decisions.fullBypasses || []).filter((x) => x.status !== 'candidate-pending-field-validation').map((x) => ({ id: x.id, status: x.status, reason: 'not candidate-pending' })),
      ...(decisions.fullCurves || []).filter((x) => x.status !== 'candidate-pending-field-validation').map((x) => ({ id: x.id, status: x.status, reason: 'not candidate-pending' })),
      ...(decisions.rejectedBypasses || []).map((x) => ({ id: x.id, status: x.status, reason: 'rejectedBypass' })),
    ],
  },
}

writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + '\n')
console.log('after-bypass-culprits: flagged', flagged.length, 'zones', zonesOut.length, 'distinct top tris', summary.distinctTopTriangles)
for (const z of zonesOut) {
  console.log(' ', z.id, z.s0 + '-' + z.s1, 'pts', z.flaggedPointCount, 'maxEx', z.maxExcessM, z.regime, '| culprit s', z.culpritSRange[0] + '-' + z.culpritSRange[1], '| cells', z.culpritCells.join(','), '| flagCand', Object.keys(z.flaggedCandidateBypassCounts).join(','), '| culpritCand', Object.keys(z.culpritCandidateBypassCounts).join(','))
}
console.log('wrote', rel(OUT_PATH))
