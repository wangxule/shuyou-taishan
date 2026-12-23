#!/usr/bin/env node
/**
 * B1 G2 topology audit (task-28) — read-only.
 *
 * Checks the current full-profile centreline (arc-length s) for:
 *   1. xz self-intersection of non-adjacent edges: proper crossings, endpoint
 *      touches, collinear overlaps (huge overlap);
 *   2. near self-approach (self-distance) of non-local edge pairs;
 *   3. endpoint tangent continuity: the two route ends' stored (tx,tz) vs the
 *      incident edge, and the geometric turn at every active candidate-window
 *      boundary (sMapping.unionBoundaries from route-stations.json when its
 *      snapshot sha matches the full-profile sha).
 *
 * The audit is purely read-only: it never edits the profile, decisions, build,
 * world.v2, gates, or route-stations. It only writes the file passed via --out.
 *
 * Definitions (canonical for this audit, see docs/plans/B1-g2-topology.md):
 *   - valid edge: rows i -> i+1 with horizontal length h > 1e-6 m.
 *     The 1633 zero-length stair-riser steps (h<1e-6) are NOT edges; counted only.
 *   - adjacent valid edges (edges[k], edges[k+1], share a vertex) are skipped.
 *     'non-adjacent' = valid-edge index gap >= 2.
 *   - crossing: strict proper intersection (orientation signs on both segments).
 *   - touch: min distance <= 1e-6 m without proper crossing and without overlap.
 *   - overlap: collinear (both endpoints of one on the other's line within 1e-6 m)
 *     with projection overlap length > 1e-6 m.
 *   - near: non-local pair, d <= nearM. Default nearM = 4.6 m = 2 x the 2.3 m
 *     collision-strip half-width (build-world fullLats = [-2.3,0,2.3]).
 *     PROVISIONAL / not owner-signed (see thresholds block in the report).
 *   - non-local: arc gap = s(edge_b start) - s(edge_a end) >= minSgapM (10 m).
 *     Shorter arc gaps are the local turn neighbourhood, governed by the
 *     stepped-angle / min-radius G2 checks; they are reported separately by
 *     the s-gap band table (never silently dropped).
 *   - self-distance: min xz edge-to-edge distance over non-local pairs.
 *   - endpoint tangent (route ends): angle between stored (tx,tz) at row 0 / N-1
 *     and the incident valid edge direction; 2 m chord angle and the turn angle
 *     at the first/last interior vertex are also reported.
 *   - boundary turn: geometric polyline turn at the nearest row to each
 *     route-stations.sMapping.unionBoundaries fromS/toS arc value (modulo
 *     zero-length stair steps: nearest valid incoming/outgoing edge).
 *
 * Thresholds: the only owner-signed numeric G2 thresholds are
 *   maxStepAngleDeg 30, maxSlopeDeg 50, minTurnRadiusM 1.5, arcLengthToleranceM 1e-6
 * (W-R1, docs/gates/B1-owner-decision-2026-12-19.md).  The near threshold (4.6 m),
 * min s-gap (10 m) and endpoint-tangent tolerance (5 deg) are audit-provisional
 * and NOT owner-signed; they are flagged thresholdStatus='provisional-unsigned'.
 *
 * Usage:
 *   node scripts/audit-g2-topology.mjs                 # human summary
 *   node scripts/audit-g2-topology.mjs --json          # machine-readable report
 *   node scripts/audit-g2-topology.mjs --out world-src/route-audit/g2-topology-audit.json
 *   node scripts/audit-g2-topology.mjs --check         # golden numbers + selftest
 *   node scripts/audit-g2-topology.mjs --selftest      # synthetic geometry cases only
 * Options: --full <path> --stations <path> --snapshot <path> --near <m=4.6>
 *          --min-sgap <m=10> --boundary-snap <m=0.15> --endpoint-tol <deg=5>
 *          --no-boundaries  (skip route-stations boundary source)
 *
 * --check is bound to the snapshot registered in GOLDENS below (sha256).
 * On an unregistered snapshot it only runs the snapshot-independent selftest
 * and prints the sha so the numbers can be re-registered after a rebuild.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FULL_DEFAULT = 'public/data/generated/full-profile.json'
const STATIONS_DEFAULT = 'world-src/route-stations.json'
const SNAPSHOT_DEFAULT = '.tmp/b1-g2-topology/snapshot/full-profile.json'
const COMPANIONS = [
  'world-src/decisions/data-repairs.json',
  'world-src/route-stations.json',
  'public/data/world.v2.json',
  'scripts/build-world.mjs',
  'docs/gates/B1-owner-decision-2026-12-19.md',
]

// --- golden snapshots (--check) --------------------------------------------
// S4 = post G2 minTurnRadius state (task-25), control snapshot before task-27:
//   full-profile sha 4e013c96... (rows 13042, sMax 8821.601574565528, zeroLengthSteps 1633).
//     run: --full .tmp/b1-g2-topology/snapshot/full-profile-S4-4e013c96.json
//          --stations .tmp/b1-station-reroute/baseline/world-src/route-stations.json
// S5 = post station-reroute state (task-27, build 19:37:08 +08) -- the snapshot this
//   audit report is bound to: full-profile sha f3e1fc83... (rows 13042,
//   sMax 9869.632718559, zeroLengthSteps 1633).
// All numbers are from this audit's own --json output (report.summary).
const GOLDENS = [
  {
    key: 'S4-post-g2-radius-4e013c96',
    fullProfileSha256: '4e013c96c7c8668b518e7b4f55b1d2116587d8eaa3a62770abbf1ad302797896',
    rows: 13042,
    sMax: 8821.601574566,
    zeroLengthSteps: 1633,
    validEdges: 11408,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 7.568,
    minSelfDistanceI: 6291,
    minSelfDistanceJ: 6303,
    minSelfDistanceGapM: 10.145,
    boundaryPoints: 82,
    boundaryMaxTurnDeg: 25.058,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 13032,
    startTangentDeviationDeg: 0.027,
    endTangentDeviationDeg: 1.585,
  },
  {
    key: 'S5-post-station-reroute-f3e1fc83',
    fullProfileSha256: 'f3e1fc83b92845dafc95ae1890eba3ed6653f28f9a4a190a7c91e58f197349ee',
    rows: 13042,
    sMax: 9869.632718559,
    zeroLengthSteps: 1633,
    validEdges: 11408,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 6.734,
    minSelfDistanceI: 12230,
    minSelfDistanceJ: 12340,
    minSelfDistanceGapM: 109.129,
    boundaryPoints: 82,
    boundaryMaxTurnDeg: 25.058,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 13032,
    startTangentDeviationDeg: 0.027,
    endTangentDeviationDeg: 1.585,
  },
  {
    key: 'S15-post-turn-smooth-43661388',
    fullProfileSha256: '436613883dd5ce55e6032da2457b6a2f7737a9388968f7d91cd26926d65c8989',
    rows: 13042,
    sMax: 9887.018595795,
    zeroLengthSteps: 1633,
    validEdges: 11408,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 6.799,
    minSelfDistanceI: 12230,
    minSelfDistanceJ: 12340,
    minSelfDistanceGapM: 109.129,
    boundaryPoints: 78,
    boundaryMaxTurnDeg: 16.18,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 7165,
    startTangentDeviationDeg: 0.003,
    endTangentDeviationDeg: 0,
  },
  {
    key: 'S16-w8-w16-2d09eb06',
    fullProfileSha256: '2d09eb0687e58b2852094e019bc75d2ceb8249b6efb78133c71b9dc5a497c143',
    rows: 13042,
    sMax: 9887.018595795,
    zeroLengthSteps: 1633,
    validEdges: 11408,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 6.799,
    minSelfDistanceI: 12230,
    minSelfDistanceJ: 12340,
    minSelfDistanceGapM: 109.129,
    boundaryPoints: 78,
    boundaryMaxTurnDeg: 16.18,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 7165,
    startTangentDeviationDeg: 0.003,
    endTangentDeviationDeg: 0,
  },
  {
    key: 'S17-w23-stair-route-e73bd7d4',
    fullProfileSha256: 'e73bd7d488dae4cc200446cfc3368d7e56a1b47891fa09f836c2aad1f4504cef',
    rows: 22246,
    sMax: 9887.018595795,
    zeroLengthSteps: 6249,
    validEdges: 15996,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 6.799,
    minSelfDistanceI: 20743,
    minSelfDistanceJ: 21044,
    minSelfDistanceGapM: 109.129,
    boundaryPoints: 78,
    boundaryMaxTurnDeg: 16.18,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 12269,
    startTangentDeviationDeg: 0.003,
    endTangentDeviationDeg: 0,
  },
  {
    key: 'S18-w41-world-4b4daf39-2ad6f730',
    fullProfileSha256: '2ad6f730da7c47acd60d9c71b2e78f45b7c91f717ffee3d4204a6ef395ac59cd',
    rows: 22246,
    sMax: 9887.018595795,
    zeroLengthSteps: 6249,
    validEdges: 15996,
    crossings: 0,
    touches: 0,
    overlaps: 0,
    nearPairs: 0,
    minSelfDistanceM: 6.799,
    minSelfDistanceI: 20743,
    minSelfDistanceJ: 21044,
    minSelfDistanceGapM: 109.129,
    boundaryPoints: 78,
    boundaryMaxTurnDeg: 16.18,
    boundaryOver30: 0,
    boundaryMaxTurnRow: 12269,
    startTangentDeviationDeg: 0.003,
    endTangentDeviationDeg: 0,
  },
]

// --- constants --------------------------------------------------------------
const TOUCH_EPS_M = 1e-6 // same as zero-length epsilon: touch/overlap tolerance
const ORI_EPS_M2 = 1e-12 // strict orientation sign tolerance (m^2)
const BAND_EDGES = [0, 1, 2, 5, 10, 20, 50, 100] // lower edges of s-gap bands; last band is >=100
const MIN_SCAN_RADIUS_M = 20 // self-distance is resolved up to this xz radius
const APPROACH_COLLECT_R = 15 // collect pairs this close for the closest-approach table
const APPROACH_CLUSTER_EDGES = 30 // greedy de-dup of nearby-pair rows
const APPROACH_LIST_N = 10

// --- tiny helpers -----------------------------------------------------------
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const toPosix = (p) => p.split('\\').join('/')
const relPath = (abs) => toPosix(relative(ROOT, abs))
const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

function readBuf(rel) {
  try { return readFileSync(resolve(ROOT, rel)) } catch { return null }
}
function fileMeta(rel) {
  const abs = resolve(ROOT, rel)
  const buf = readBuf(rel)
  if (buf === null) return { path: toPosix(rel), exists: false }
  let mtimeIso = null
  try { mtimeIso = new Date(statSync(abs).mtimeMs).toISOString() } catch {}
  return { path: toPosix(rel), exists: true, bytes: buf.length, sha256: sha256(buf), mtimeIso: mtimeIso }
}

// --- geometry ---------------------------------------------------------------
function pointSegDist(px, pz, e) {
  const vx = e.bx - e.ax, vz = e.bz - e.az
  const L2 = vx * vx + vz * vz
  let t = ((px - e.ax) * vx + (pz - e.az) * vz) / L2
  t = clamp(t, 0, 1)
  return Math.hypot(px - (e.ax + t * vx), pz - (e.az + t * vz))
}

/** Relation between two valid edges (xz only). */
function segmentRelation(e, f) {
  const ux = e.bx - e.ax, uz = e.bz - e.az
  const vx = f.bx - f.ax, vz = f.bz - f.az
  const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz)
  const o1 = ux * (f.az - e.az) - uz * (f.ax - e.ax)
  const o2 = ux * (f.bz - e.az) - uz * (f.bx - e.ax)
  const o3 = vx * (e.az - f.az) - vz * (e.ax - f.ax)
  const o4 = vx * (e.bz - f.az) - vz * (e.bx - f.ax)
  const proper =
    ((o1 > ORI_EPS_M2 && o2 < -ORI_EPS_M2) || (o1 < -ORI_EPS_M2 && o2 > ORI_EPS_M2)) &&
    ((o3 > ORI_EPS_M2 && o4 < -ORI_EPS_M2) || (o3 < -ORI_EPS_M2 && o4 > ORI_EPS_M2))
  if (proper) return { d: 0, kind: 'cross', overlapM: 0 }
  const d = Math.min(
    pointSegDist(e.ax, e.az, f), pointSegDist(e.bx, e.bz, f),
    pointSegDist(f.ax, f.az, e), pointSegDist(f.bx, f.bz, e),
  )
  let kind = 'none'
  let overlapM = 0
  if (d <= TOUCH_EPS_M) {
    // collinear? both endpoints of f on the infinite line of e
    const perpC = Math.abs(ux * (f.az - e.az) - uz * (f.ax - e.ax)) / lu
    const perpD = Math.abs(ux * (f.bz - e.az) - uz * (f.bx - e.ax)) / lu
    if (perpC <= TOUCH_EPS_M && perpD <= TOUCH_EPS_M) {
      const tC = ((f.ax - e.ax) * ux + (f.az - e.az) * uz) / (lu * lu)
      const tD = ((f.bx - e.ax) * ux + (f.bz - e.az) * uz) / (lu * lu)
      const lo = Math.max(0, Math.min(tC, tD))
      const hi = Math.min(1, Math.max(tC, tD))
      overlapM = Math.max(0, hi - lo) * lu
    }
    kind = overlapM > TOUCH_EPS_M ? 'overlap' : 'touch'
  }
  return { d, kind, overlapM }
}

function angleDeg(ax, az, bx, bz) {
  const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz)
  if (!la || !lb) return null
  return (Math.acos(clamp((ax * bx + az * bz) / (la * lb), -1, 1)) * 180) / Math.PI
}

/** Horizontal turn at row i: angle between nearest valid incoming edge and nearest
 * valid outgoing edge; zero-length stair steps are stepped over. */
function turnAtRow(A, i) {
  const N = A.s.length
  let p = i
  while (p > 0 && Math.hypot(A.x[p] - A.x[p - 1], A.z[p] - A.z[p - 1]) < TOUCH_EPS_M) p--
  let q = i
  while (q < N - 1 && Math.hypot(A.x[q + 1] - A.x[q], A.z[q + 1] - A.z[q]) < TOUCH_EPS_M) q++
  if (p <= 0 || q >= N - 1) return null
  return angleDeg(A.x[p] - A.x[p - 1], A.z[p] - A.z[p - 1], A.x[q + 1] - A.x[q], A.z[q + 1] - A.z[q])
}

/** Nearest row index to an arc-s value (binary search on the monotonic s[]). */
function nearestRowByS(A, target) {
  const N = A.s.length
  let lo = 0, hi = N - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (A.s[mid] < target) lo = mid + 1
    else hi = mid
  }
  let r = lo
  if (r > 0 && Math.abs(A.s[r - 1] - target) < Math.abs(A.s[r] - target)) r = r - 1
  return r
}

// --- independent bbox sweep cross-check (no grid) ----------------------------
function bboxSweepCrossCheck(edges) {
  const o = edges.map((e) => ({ k: e.k, minx: Math.min(e.ax, e.bx), maxx: Math.max(e.ax, e.bx), minz: Math.min(e.az, e.bz), maxz: Math.max(e.az, e.bz) })).sort((a, b) => a.minx - b.minx)
  let xOverlap = 0, zOverlap = 0, nonAdjacentBboxOverlap = 0
  for (let ii = 0; ii < o.length; ii++) {
    const a = o[ii]
    for (let jj = ii + 1; jj < o.length && o[jj].minx <= a.maxx + 1e-9; jj++) {
      const b = o[jj]
      xOverlap++
      if (b.maxz < a.minz - 1e-9 || b.minz > a.maxz + 1e-9) continue
      zOverlap++
      if (Math.abs(b.k - a.k) < 2) continue
      nonAdjacentBboxOverlap++
    }
  }
  return { xOverlap: xOverlap, zOverlap: zOverlap, nonAdjacentBboxOverlap: nonAdjacentBboxOverlap }
}

// --- core scan: intersections / overlaps / near / self-distance ------------
function analyzeGeometry(A, opts) {
  const N = A.s.length
  const nearM = opts.nearM
  const minSgapM = opts.minSgapM
  const edges = []
  let zeroLengthSteps = 0
  for (let i = 0; i < N - 1; i++) {
    const dx = A.x[i + 1] - A.x[i], dz = A.z[i + 1] - A.z[i]
    const h = Math.hypot(dx, dz)
    if (h <= TOUCH_EPS_M) { zeroLengthSteps++; continue }
    edges.push({ k: edges.length, i: i, ax: A.x[i], az: A.z[i], bx: A.x[i + 1], bz: A.z[i + 1], h: h, s0: A.s[i], s1: A.s[i + 1] })
  }
  const M = edges.length
  const bboxSweep = bboxSweepCrossCheck(edges)
  const scanR = Math.max(MIN_SCAN_RADIUS_M, nearM)
  const cell = scanR
  const grid = new Map()
  const ckey = (cx, cz) => cx + ':' + cz
  for (let k = 0; k < M; k++) {
    const e = edges[k]
    const cx0 = Math.floor(Math.min(e.ax, e.bx) / cell), cx1 = Math.floor(Math.max(e.ax, e.bx) / cell)
    const cz0 = Math.floor(Math.min(e.az, e.bz) / cell), cz1 = Math.floor(Math.max(e.az, e.bz) / cell)
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const key = ckey(cx, cz)
      let arr = grid.get(key)
      if (!arr) { arr = []; grid.set(key, arr) }
      arr.push(k)
    }
  }

  const crossings = [], touches = [], overlaps = [], nearHits = [], approachPairs = []
  const bandMin = new Array(BAND_EDGES.length).fill(Infinity)
  const bandMinPair = new Array(BAND_EDGES.length).fill(null)
  const selfMin = { d: Infinity, k: -1, l: -1 }
  const sensitivityGaps = Array.from(new Set([minSgapM, 20, 50])).filter((x) => x >= 0).sort((a, b) => a - b)
  const sens = sensitivityGaps.map((g) => ({ gapM: g, d: Infinity, k: -1, l: -1 }))
  let gridCandidatePairs = 0, bboxPass = 0, distEvaluated = 0

  for (let k = 0; k < M; k++) {
    const e = edges[k]
    const cx0 = Math.floor(Math.min(e.ax, e.bx) / cell) - 1, cx1 = Math.floor(Math.max(e.ax, e.bx) / cell) + 1
    const cz0 = Math.floor(Math.min(e.az, e.bz) / cell) - 1, cz1 = Math.floor(Math.max(e.az, e.bz) / cell) + 1
    const seen = new Set()
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const arr = grid.get(ckey(cx, cz))
      if (!arr) continue
      for (const l of arr) {
        if (l <= k || l - k < 2 || seen.has(l)) continue
        seen.add(l)
        gridCandidatePairs++
        const f = edges[l]
        const gx = Math.max(0, Math.max(e.ax, e.bx) < Math.min(f.ax, f.bx) ? Math.min(f.ax, f.bx) - Math.max(e.ax, e.bx) : Math.max(f.ax, f.bx) < Math.min(e.ax, e.bx) ? Math.min(e.ax, e.bx) - Math.max(f.ax, f.bx) : 0)
        const gz = Math.max(0, Math.max(e.az, e.bz) < Math.min(f.az, f.bz) ? Math.min(f.az, f.bz) - Math.max(e.az, e.bz) : Math.max(f.az, f.bz) < Math.min(e.az, e.bz) ? Math.min(e.az, e.bz) - Math.max(f.az, f.bz) : 0)
        if (Math.hypot(gx, gz) > scanR) continue
        bboxPass++
        const rel = segmentRelation(e, f)
        distEvaluated++
        const gapM = f.s0 - e.s1
        if (rel.kind === 'cross') crossings.push({ i: e.i, j: f.i, sI: round(e.s0, 3), sJ: round(f.s0, 3), gapM: round(gapM, 3) })
        else if (rel.kind === 'overlap') overlaps.push({ i: e.i, j: f.i, sI: round(e.s0, 3), sJ: round(f.s0, 3), gapM: round(gapM, 3), overlapM: round(rel.overlapM, 3) })
        else if (rel.kind === 'touch') touches.push({ i: e.i, j: f.i, sI: round(e.s0, 3), sJ: round(f.s0, 3), gapM: round(gapM, 3) })

        // s-gap band minima (all non-adjacent pairs, local included)
        for (let b = 0; b < BAND_EDGES.length; b++) {
          const lo = BAND_EDGES[b]
          const hi = b + 1 < BAND_EDGES.length ? BAND_EDGES[b + 1] : Infinity
          if (gapM >= lo && gapM < hi) {
            if (rel.d < bandMin[b]) { bandMin[b] = rel.d; bandMinPair[b] = { i: e.i, j: f.i, sI: round(e.s0, 3), sJ: round(f.s0, 3), gapM: round(gapM, 3) } }
            break
          }
        }
        for (const s of sens) if (gapM >= s.gapM && rel.d < s.d) { s.d = rel.d; s.k = k; s.l = l }
        if (gapM >= minSgapM) {
          if (rel.d < selfMin.d) { selfMin.d = rel.d; selfMin.k = k; selfMin.l = l }
          if (rel.d <= nearM) nearHits.push({ i: e.i, j: f.i, sI: round(e.s0, 3), sJ: round(f.s0, 3), gapM: round(gapM, 3), dM: round(rel.d, 4) })
          if (rel.d <= APPROACH_COLLECT_R) approachPairs.push({ i: e.i, j: f.i, k: k, l: l, sI: e.s0, sJ: f.s0, gapM: gapM, dM: rel.d, dyM: round(0.5 * ((A.y[e.i] + A.y[e.i + 1]) - (A.y[f.i] + A.y[f.i + 1])), 2) })
        }
      }
    }
  }

  // closest distinct non-local approaches: sort by distance, greedy de-dup by row neighbourhood
  approachPairs.sort((a, b) => a.dM - b.dM || a.i - b.i || a.j - b.j)
  const selected = []
  for (const p of approachPairs) {
    if (selected.some((q) => Math.abs(q.i - p.i) <= APPROACH_CLUSTER_EDGES && Math.abs(q.j - p.j) <= APPROACH_CLUSTER_EDGES)) continue
    selected.push(p)
    if (selected.length >= APPROACH_LIST_N) break
  }
  const closestApproaches = selected.map((p) => ({ i: p.i, j: p.j, sI: round(p.sI, 2), sJ: round(p.sJ, 2), gapM: round(p.gapM, 2), dM: round(p.dM, 3), dyM: p.dyM }))
  const nearSensitivity = [2.3, 4.6, 7.0, 7.6, 8.0, 9.0, 10.0, 12.0, 15.0].map((t) => ({ thresholdM: t, pairs: approachPairs.filter((q) => q.dM <= t).length }))
  const selfPair = selfMin.k >= 0 ? { i: edges[selfMin.k].i, j: edges[selfMin.l].i, sI: round(edges[selfMin.k].s0, 3), sJ: round(edges[selfMin.l].s0, 3), gapM: round(edges[selfMin.l].s0 - edges[selfMin.k].s1, 3), dM: round(selfMin.d, 3), dyM: round(0.5 * ((A.y[edges[selfMin.k].i] + A.y[edges[selfMin.k].i + 1]) - (A.y[edges[selfMin.l].i] + A.y[edges[selfMin.l].i + 1])), 2) } : null

  return {
    rows: N,
    validEdges: M,
    zeroLengthSteps: zeroLengthSteps,
    scanRadiusM: scanR,
    scanCellM: cell,
    bboxSweep: bboxSweep,
    gridCandidatePairs: gridCandidatePairs,
    bboxPass: bboxPass,
    distEvaluated: distEvaluated,
    crossings: crossings,
    touches: touches,
    overlaps: overlaps,
    nearHits: nearHits,
    nearPairsTotal: nearHits.length,
    selfMin: { d: round(selfMin.d, 3), k: selfMin.k, l: selfMin.l },
    selfPair: selfPair,
    closestApproaches: closestApproaches,
    nearSensitivity: nearSensitivity,
    sensitivity: sens.map((s) => ({ minSgapM: s.gapM, minM: round(s.d, 3), i: s.k >= 0 ? edges[s.k].i : null, j: s.l >= 0 ? edges[s.l].i : null, sI: s.k >= 0 ? round(edges[s.k].s0, 3) : null, sJ: s.l >= 0 ? round(edges[s.l].s0, 3) : null })),
    byGapBand: BAND_EDGES.map((lo, b) => ({
      fromM: lo,
      toM: b + 1 < BAND_EDGES.length ? BAND_EDGES[b + 1] : null,
      minM: Number.isFinite(bandMin[b]) ? round(bandMin[b], 4) : null,
      minPair: bandMinPair[b],
    })),
  }
}


// --- endpoint tangent continuity ---------------------------------------------
function analyzeEndpointTangents(A, endpointTolDeg) {
  const N = A.s.length
  let kFirst = -1
  for (let i = 0; i < N - 1; i++) if (Math.hypot(A.x[i + 1] - A.x[i], A.z[i + 1] - A.z[i]) > TOUCH_EPS_M) { kFirst = i; break }
  let kLast = -1
  for (let i = N - 2; i >= 0; i--) if (Math.hypot(A.x[i + 1] - A.x[i], A.z[i + 1] - A.z[i]) > TOUCH_EPS_M) { kLast = i; break }
  if (kFirst < 0 || kLast < 0) return { available: false, reason: 'no valid edge' }

  const startVec = [A.x[kFirst + 1] - A.x[kFirst], A.z[kFirst + 1] - A.z[kFirst]]
  const endVec = [A.x[kLast + 1] - A.x[kLast], A.z[kLast + 1] - A.z[kLast]]
  const startDev = angleDeg(A.tx[0], A.tz[0], startVec[0], startVec[1])
  const endDev = angleDeg(A.tx[N - 1], A.tz[N - 1], endVec[0], endVec[1])
  const startTurn = turnAtRow(A, kFirst + 1)
  const endTurn = turnAtRow(A, kLast)

  // 2 m chord: robust endpoint heading for comparison with the 0.10 m last stub
  const sMax = A.s[N - 1]
  let iS2 = N - 1
  for (let i = 0; i < N; i++) if (A.s[i] >= 2) { iS2 = i; break }
  let iE2 = 0
  for (let i = 0; i < N; i++) if (A.s[i] >= sMax - 2) { iE2 = i; break }
  const startChordDev = angleDeg(A.tx[0], A.tz[0], A.x[iS2] - A.x[0], A.z[iS2] - A.z[0])
  const endChordDev = angleDeg(A.tx[N - 1], A.tz[N - 1], A.x[N - 1] - A.x[iE2], A.z[N - 1] - A.z[iE2])

  let maxNormErr = 0
  let rowsOverNormTol = 0
  for (let i = 0; i < N; i++) {
    const e = Math.abs(Math.hypot(A.tx[i], A.tz[i]) - 1)
    if (e > maxNormErr) maxNormErr = e
    if (e > 0.01) rowsOverNormTol++
  }
  const maxDev = Math.max(startDev, endDev)
  const maxTurn = Math.max(startTurn ?? 0, endTurn ?? 0)
  return {
    available: true,
    start: {
      row: 0, s: round(A.s[0], 3), storedTangent: [round(A.tx[0], 6), round(A.tz[0], 6)], tangentNorm: round(Math.hypot(A.tx[0], A.tz[0]), 6),
      incidentEdge: { fromRow: kFirst, toRow: kFirst + 1, hM: round(Math.hypot(startVec[0], startVec[1]), 4), dir: [round(startVec[0] / Math.hypot(startVec[0], startVec[1]), 6), round(startVec[1] / Math.hypot(startVec[0], startVec[1]), 6)] },
      deviationDeg: round(startDev, 3), chord2mDeviationDeg: round(startChordDev, 3), firstInteriorTurnDeg: round(startTurn ?? 0, 3),
    },
    end: {
      row: N - 1, s: round(A.s[N - 1], 3), storedTangent: [round(A.tx[N - 1], 6), round(A.tz[N - 1], 6)], tangentNorm: round(Math.hypot(A.tx[N - 1], A.tz[N - 1]), 6),
      incidentEdge: { fromRow: kLast, toRow: kLast + 1, hM: round(Math.hypot(endVec[0], endVec[1]), 4), dir: [round(endVec[0] / Math.hypot(endVec[0], endVec[1]), 6), round(endVec[1] / Math.hypot(endVec[0], endVec[1]), 6)] },
      deviationDeg: round(endDev, 3), chord2mDeviationDeg: round(endChordDev, 3), lastInteriorTurnDeg: round(endTurn ?? 0, 3),
    },
    maxDeviationDeg: round(maxDev, 3),
    maxInteriorTurnDeg: round(maxTurn, 3),
    thresholdDeg: endpointTolDeg,
    thresholdStatus: 'provisional-unsigned',
    thresholdBasis: 'endpoint tolerance is audit-provisional (not in W-R1); endpoint interior turns reuse the signed maxStepAngleDeg 30',
    pass: maxDev <= endpointTolDeg && maxTurn <= 30,
    tangentNorm: { maxAbsNormError: round(maxNormErr, 6), rowsOver0_01: rowsOverNormTol, pass: rowsOverNormTol === 0 },
  }
}

// --- candidate-window boundary tangent continuity ---------------------------
function analyzeBoundaries(A, stationDoc, fullSha, snapTolM) {
  const N = A.s.length
  const ub = stationDoc && stationDoc.sMapping && Array.isArray(stationDoc.sMapping.unionBoundaries) ? stationDoc.sMapping.unionBoundaries : null
  if (!ub || !ub.length) return { available: false, reason: 'route-stations.sMapping.unionBoundaries missing' }
  const snapSha = stationDoc.snapshot && stationDoc.snapshot.fullProfile ? stationDoc.snapshot.fullProfile.sha256 : null
  if (snapSha !== fullSha) return { available: false, reason: 'route-stations snapshot.fullProfile.sha256 does not match current full-profile sha', snapshotFullProfileSha256: snapSha, currentFullProfileSha256: fullSha }

  const items = []
  let maxSnapErr = 0
  for (const b of ub) {
    for (const side of ['fromS', 'toS']) {
      const target = b[side]
      if (typeof target !== 'number') continue
      const row = nearestRowByS(A, target)
      const err = Math.abs(A.s[row] - target)
      if (err > maxSnapErr) maxSnapErr = err
      const hPrev = row > 0 ? Math.hypot(A.x[row] - A.x[row - 1], A.z[row] - A.z[row - 1]) : 0
      const hNext = row < N - 1 ? Math.hypot(A.x[row + 1] - A.x[row], A.z[row + 1] - A.z[row]) : 0
      const zeroAdj = hPrev < TOUCH_EPS_M || hNext < TOUCH_EPS_M
      const turn = turnAtRow(A, row)
      let q = row
      while (q < N - 1 && Math.hypot(A.x[q + 1] - A.x[q], A.z[q + 1] - A.z[q]) < TOUCH_EPS_M) q++
      const storedDev = q < N - 1 ? angleDeg(A.tx[row], A.tz[row], A.x[q + 1] - A.x[q], A.z[q + 1] - A.z[q]) : null
      items.push({
        id: (b.ids || []).join('+'), side: side, arcS: round(target, 6), row: row, snapErrM: round(err, 6),
        turnDeg: turn === null ? null : round(turn, 3), zeroLengthAdjacent: zeroAdj,
        storedTangentDeviationDeg: storedDev === null ? null : round(storedDev, 3),
      })
    }
  }
  const turns = items.map((x) => x.turnDeg).filter((x) => x !== null).sort((a, b) => a - b)
  const over30 = turns.filter((t) => t > 30).length
  const maxItem = items.slice().sort((a, b) => (b.turnDeg ?? -1) - (a.turnDeg ?? -1))[0]
  const sortedByTurn = items.slice().sort((a, b) => (b.turnDeg ?? -1) - (a.turnDeg ?? -1))
  const storedDevs = items.map((x) => x.storedTangentDeviationDeg).filter((x) => x !== null).sort((a, b) => b - a)
  return {
    available: true,
    source: 'route-stations.sMapping.unionBoundaries (arc s) + snapshot.fullProfile.sha256 matches',
    unionWindows: ub.length,
    boundaryPoints: items.length,
    snapWithinTol: items.filter((x) => x.snapErrM <= snapTolM).length,
    snapTolM: snapTolM,
    maxSnapErrM: round(maxSnapErr, 6),
    zeroLengthAdjacentBoundaries: items.filter((x) => x.zeroLengthAdjacent).length,
    turnDeg: { min: turns.length ? turns[0] : null, median: turns.length ? turns[Math.floor(turns.length / 2)] : null, max: turns.length ? turns[turns.length - 1] : null },
    over30: over30,
    thresholdDeg: 30,
    thresholdStatus: 'owner-signed maxStepAngleDeg (W-R1) reused for the boundary turn',
    maxTurn: maxItem ? { id: maxItem.id, side: maxItem.side, row: maxItem.row, arcS: maxItem.arcS, turnDeg: maxItem.turnDeg } : null,
    top10: sortedByTurn.slice(0, 10).map((x) => ({ id: x.id, side: x.side, row: x.row, arcS: x.arcS, turnDeg: x.turnDeg })),
    storedTangentAdvisory: { maxDeg: storedDevs.length ? storedDevs[0] : null, over10: storedDevs.filter((x) => x > 10).length, note: 'stored (tx,tz) is a block heading; not the geometric tangent - advisory only, no gate criterion' },
    pass: turns.length === items.length && over30 === 0 && items.every((x) => x.snapErrM <= snapTolM),
    items: items.sort((a, b) => a.row - b.row || (a.side < b.side ? -1 : 1)),
  }
}

// --- selftest on synthetic geometry -----------------------------------------
function mkTestArrays(points) {
  const s = [], x = [], y = [], z = [], tx = [], tz = []
  let acc = 0
  for (let i = 0; i < points.length; i++) {
    if (i > 0) acc += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    s.push(acc); x.push(points[i][0]); z.push(points[i][1]); y.push(0)
  }
  for (let i = 0; i < points.length; i++) {
    const a = Math.max(0, i - 1), b = Math.min(points.length - 1, i + 1)
    const dx = points[b][0] - points[a][0], dz = points[b][1] - points[a][1]
    const l = Math.hypot(dx, dz) || 1
    tx.push(dx / l); tz.push(dz / l)
  }
  return { s: s, x: x, y: y, z: z, tx: tx, tz: tz }
}

function runSelfTest() {
  const checks = []
  const ck = (id, ok, detail) => checks.push({ id: id, ok: !!ok, detail: detail })
  const opts = { nearM: 2, minSgapM: 0.5 }
  const cr = analyzeGeometry(mkTestArrays([[0, 0], [4, 4], [4, 0], [0, 4]]), opts)
  ck('selftest.crossing', cr.crossings.length >= 1 && cr.overlaps.length === 0, 'proper crossing detected: ' + cr.crossings.length)
  const ov = analyzeGeometry(mkTestArrays([[0, 0], [4, 0], [4, 1], [1, 1], [1, 0], [0, 0]]), opts)
  ck('selftest.overlap', ov.overlaps.length >= 1 && ov.crossings.length === 0, 'collinear overlap detected: ' + ov.overlaps.length)
  const to = analyzeGeometry(mkTestArrays([[0, 0], [4, 0], [4, 4], [2, 4], [2, 0]]), opts)
  ck('selftest.touch', to.touches.length >= 1 && to.crossings.length === 0, 'endpoint touch detected: ' + to.touches.length)
  const ne = analyzeGeometry(mkTestArrays([[0, 0], [10, 0], [10, 1], [0, 1]]), opts)
  ck('selftest.near', ne.nearHits.length >= 1 && ne.crossings.length === 0 && ne.touches.length === 0, 'near approach detected: ' + ne.nearHits.length + ' d=' + ne.selfMin.d)
  const cl = analyzeGeometry(mkTestArrays([[0, 0], [3, 0], [6, 0], [9, 0]]), opts)
  ck('selftest.clean', cl.crossings.length === 0 && cl.touches.length === 0 && cl.overlaps.length === 0 && cl.nearHits.length === 0, 'clean polyline has no hits')
  const A = mkTestArrays([[0, 0], [10, 0], [10, 10]])
  ck('selftest.turnAtRow', Math.abs((turnAtRow(A, 1) ?? -1) - 90) < 1e-6, 'right-angle turn = ' + turnAtRow(A, 1))
  const ep = analyzeEndpointTangents(A, 5)
  ck('selftest.endpointTangent', ep.available && ep.maxDeviationDeg < 1e-6 && Math.abs(ep.maxInteriorTurnDeg - 90) < 1e-3, 'synthetic endpoint tangent + turn: ' + JSON.stringify({ dev: ep.maxDeviationDeg, turn: ep.maxInteriorTurnDeg }))
  return { passed: checks.filter((c) => c.ok).length, total: checks.length, pass: checks.every((c) => c.ok), checks: checks }
}


// --- report construction -----------------------------------------------------
function duplicateVertexInfo(A) {
  const seen = new Map()
  let dups = 0
  const examples = []
  for (let i = 0; i < A.x.length; i++) {
    const key = A.x[i].toFixed(6) + ',' + A.z[i].toFixed(6)
    let arr = seen.get(key)
    if (!arr) { arr = []; seen.set(key, arr) }
    arr.push(i)
  }
  for (const arr of seen.values()) {
    for (let a = 0; a < arr.length; a++) for (let b = a + 1; b < arr.length; b++) {
      if (arr[b] - arr[a] > 1) { dups++; if (examples.length < 5) examples.push([arr[a], arr[b]]) }
    }
  }
  return { nonAdjacentDuplicateXzVertices: dups, examples: examples }
}

function loadJsonFile(pathOrAbs) {
  try {
    const abs = resolve(ROOT, pathOrAbs)
    const buf = readFileSync(abs)
    return { ok: true, abs: abs, buf: buf, json: JSON.parse(buf.toString('utf8')) }
  } catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) } }
}

function buildReport(args) {
  const fullAbs = resolve(ROOT, args.full)
  const fullBuf = readFileSync(fullAbs)
  const full = JSON.parse(fullBuf.toString('utf8'))
  const A = full.arrays
  const N = Array.isArray(A && A.s) ? A.s.length : 0
  for (const k of ['x', 'y', 'z', 'tx', 'tz']) {
    if (!Array.isArray(A[k]) || A[k].length !== N) throw new Error('full-profile arrays.' + k + ' missing or length != arrays.s (' + N + ')')
  }
  const fullSha = sha256(fullBuf)
  const fullMtimeIso = new Date(statSync(fullAbs).mtimeMs).toISOString()

  const geo = analyzeGeometry(A, { nearM: args.near, minSgapM: args.minSgap })
  const endpoint = analyzeEndpointTangents(A, args.endpointTol)

  // boundary source (route-stations union boundaries; only if snapshot sha matches)
  let stationDoc = null
  let stationMeta = null
  if (!args.noBoundaries) {
    const sj = loadJsonFile(args.stations)
    if (sj.ok) { stationDoc = sj.json; stationMeta = { path: toPosix(args.stations), bytes: sj.buf.length, sha256: sha256(sj.buf) } }
  }
  const boundary = args.noBoundaries ? { available: false, reason: '--no-boundaries' } : analyzeBoundaries(A, stationDoc, fullSha, args.boundarySnap)

  const dupInfo = duplicateVertexInfo(A)
  const selftest = runSelfTest()
  const golden = GOLDENS.find((g) => g.fullProfileSha256 === fullSha) || null

  // snapshot copy (optional, for auditability if live state changes later)
  let snapshotCopy = { path: toPosix(args.snapshot), exists: false }
  try {
    const sb = readFileSync(resolve(ROOT, args.snapshot))
    snapshotCopy = { path: toPosix(args.snapshot), exists: true, bytes: sb.length, sha256: sha256(sb), matchesCurrent: sha256(sb) === fullSha }
  } catch {}

  const companions = {}
  for (const rel of COMPANIONS) companions[rel] = fileMeta(rel)

  const counts = {
    rows: N,
    validEdges: geo.validEdges,
    zeroLengthSteps: geo.zeroLengthSteps,
    nonAdjacentValidEdgePairs: (geo.validEdges * (geo.validEdges - 1)) / 2 - (geo.validEdges - 1),
    gridCandidatePairs: geo.gridCandidatePairs,
    bboxPass: geo.bboxPass,
    distEvaluated: geo.distEvaluated,
    crossings: geo.crossings.length,
    touches: geo.touches.length,
    overlaps: geo.overlaps.length,
    nearPairs: geo.nearPairsTotal,
  }
  const b = boundary.available ? boundary : null
  const summary = {
    rows: N,
    sMax: round(A.s[N - 1], 9),
    zeroLengthSteps: geo.zeroLengthSteps,
    validEdges: geo.validEdges,
    crossings: geo.crossings.length,
    touches: geo.touches.length,
    overlaps: geo.overlaps.length,
    nearPairs: geo.nearPairsTotal,
    minSelfDistanceM: geo.selfMin.d,
    minSelfDistanceI: geo.selfPair ? geo.selfPair.i : null,
    minSelfDistanceJ: geo.selfPair ? geo.selfPair.j : null,
    minSelfDistanceGapM: geo.selfPair ? geo.selfPair.gapM : null,
    boundaryPoints: b ? b.boundaryPoints : null,
    boundaryMaxTurnDeg: b && b.maxTurn ? b.maxTurn.turnDeg : null,
    boundaryMaxTurnRow: b && b.maxTurn ? b.maxTurn.row : null,
    boundaryOver30: b ? b.over30 : null,
    startTangentDeviationDeg: endpoint.available ? endpoint.start.deviationDeg : null,
    endTangentDeviationDeg: endpoint.available ? endpoint.end.deviationDeg : null,
    selftestPass: selftest.pass,
    selftestPassed: selftest.passed,
    selftestTotal: selftest.total,
  }

  const checks = []
  const add = (id, pass, detail, data) => checks.push(Object.assign({ id: id, pass: !!pass, detail: detail }, data || {}))
  add('g2.selfIntersection.crossings', geo.crossings.length === 0,
    'non-adjacent xz proper crossings = ' + geo.crossings.length + ' (evaluated ' + geo.distEvaluated + ' non-adjacent candidate pairs; adjacent edges + ' + geo.zeroLengthSteps + ' zero-length steps excluded)',
    { observed: geo.crossings.length, threshold: 0 })
  add('g2.selfIntersection.touches', geo.touches.length === 0,
    'non-adjacent xz endpoint touches (d <= ' + TOUCH_EPS_M + ' m, no proper crossing) = ' + geo.touches.length, { observed: geo.touches.length, threshold: 0 })
  add('g2.selfIntersection.overlaps', geo.overlaps.length === 0,
    'non-adjacent collinear overlaps (overlap length > ' + TOUCH_EPS_M + ' m) = ' + geo.overlaps.length, { observed: geo.overlaps.length, threshold: 0 })
  add('g2.selfDistance.minAboveNear', geo.selfMin.d > args.near,
    'min non-local (arc gap >= ' + args.minSgap + ' m) xz self-distance ' + geo.selfMin.d + ' m at rows ' + (geo.selfPair ? geo.selfPair.i + '<->' + geo.selfPair.j : 'n/a') + ' > near threshold ' + args.near + ' m',
    { observed: geo.selfMin.d, threshold: args.near, thresholdStatus: 'provisional-unsigned' })
  add('g2.nearApproach.count', geo.nearPairsTotal === 0,
    'non-local edge pairs with d <= nearM (' + args.near + ' m) = ' + geo.nearPairsTotal, { observed: geo.nearPairsTotal, threshold: 0 })
  add('g2.endpointTangent.routeEnds', endpoint.available && endpoint.pass,
    'route endpoint stored tangent vs incident edge: start ' + (endpoint.available ? endpoint.start.deviationDeg : null) + ' deg, end ' + (endpoint.available ? endpoint.end.deviationDeg : null) + ' deg (provisional tol ' + args.endpointTol + ' deg); endpoint-adjacent turns ' + (endpoint.available ? endpoint.start.firstInteriorTurnDeg + ' / ' + endpoint.end.lastInteriorTurnDeg : null) + ' deg <= 30 deg signed',
    { observed: endpoint.available ? endpoint.maxDeviationDeg : null, threshold: args.endpointTol, thresholdStatus: 'provisional-unsigned' })
  add('g2.endpointTangent.tangentUnit', endpoint.available && endpoint.tangentNorm.pass,
    'stored (tx,tz) unit norm: max |hypot-1| = ' + (endpoint.available ? endpoint.tangentNorm.maxAbsNormError : null) + '; rows over 0.01: ' + (endpoint.available ? endpoint.tangentNorm.rowsOver0_01 : null),
    { observed: endpoint.available ? endpoint.tangentNorm.maxAbsNormError : null })
  add('g2.endpointTangent.boundaryTurns', !!(boundary.available && boundary.pass),
    boundary.available
      ? 'candidate-window boundary turns: ' + boundary.boundaryPoints + ' points / ' + boundary.unionWindows + ' union windows; max ' + boundary.turnDeg.max + ' deg (row ' + (boundary.maxTurn ? boundary.maxTurn.row : '?') + '); median ' + boundary.turnDeg.median + ' deg; >30 deg: ' + boundary.over30
      : 'boundary turn check unavailable: ' + (boundary.reason || 'n/a'),
    boundary.available ? { observed: boundary.turnDeg.max, threshold: boundary.thresholdDeg, thresholdStatus: boundary.thresholdStatus } : {})
  add('g2.endpointTangent.boundarySnap', !!(boundary.available && boundary.snapWithinTol === boundary.boundaryPoints),
    boundary.available ? 'union boundary points snapped to a row within ' + boundary.snapTolM + ' m: ' + boundary.snapWithinTol + '/' + boundary.boundaryPoints + ' (max snap err ' + boundary.maxSnapErrM + ' m)' : 'boundary snap check unavailable',
    boundary.available ? { observed: boundary.maxSnapErrM, threshold: boundary.snapTolM } : {})
  add('g2.topology.duplicateVertices', dupInfo.nonAdjacentDuplicateXzVertices === 0,
    'non-adjacent duplicate xz vertices (rounded 1e-6) = ' + dupInfo.nonAdjacentDuplicateXzVertices, { observed: dupInfo.nonAdjacentDuplicateXzVertices })

  const allPass = checks.every((c) => c.pass)
  const passCount = checks.filter((c) => c.pass).length

  const report = {
    schemaVersion: 'b1-g2-topology-audit-1',
    generatedAt: new Date().toISOString(),
    task: 'task-28',
    author: 'b1-g2-topology',
    readOnly: true,
    scope: 'B1 G2 full-route xz topology: non-adjacent edge self-intersection / overlap / near-approach, self-distance, route-end and candidate-boundary tangent continuity (read-only audit, task-28)',
    snapshot: {
      key: golden ? golden.key : 'unregistered',
      registered: !!golden,
      fullProfileSha256: fullSha,
      shortSha: fullSha.slice(0, 16),
      bytes: fullBuf.length,
      rows: N,
      sMax: A.s[N - 1],
      mtimeIso: fullMtimeIso,
      lengthM: full.lengthM === undefined ? null : full.lengthM,
      stepM: full.stepM === undefined ? null : full.stepM,
      arcLengthSchemaVersion: full.arcLength ? full.arcLength.schemaVersion : null,
      arcLengthZeroLengthSteps: full.arcLength ? full.arcLength.zeroLengthSteps : null,
      arcLengthZeroLengthStepsMatches: full.arcLength ? full.arcLength.zeroLengthSteps === geo.zeroLengthSteps : null,
    },
    inputs: {
      fullProfile: { path: toPosix(args.full), bytes: fullBuf.length, sha256: fullSha, mtimeIso: fullMtimeIso },
      snapshotCopy: snapshotCopy,
      boundarySource: stationMeta,
      companions: companions,
    },
    thresholds: {
      ownerSigned: {
        maxStepAngleDeg: 30, maxSlopeDeg: 50, minTurnRadiusM: 1.5, arcLengthToleranceM: 1e-6,
        source: 'docs/gates/B1-owner-decision-2026-12-19.md (W-R1)',
      },
      auditProvisional: {
        nearThresholdM: args.near,
        nearThresholdBasis: '2 x collision-strip half-width 2.3 m (build-world fullLats [-2.3,0,2.3]) = 4.6 m; PROVISIONAL, not owner-signed',
        minSgapM: args.minSgap,
        minSgapBasis: 'non-local = arc gap >= 10 m; shorter gaps are the local turn neighbourhood (reported by byGapBand, not dropped)',
        endpointTangentTolDeg: args.endpointTol,
        boundarySnapTolM: args.boundarySnap,
        boundaryTurnThresholdDeg: 30,
        boundaryTurnThresholdBasis: 'owner-signed maxStepAngleDeg reused for the geometric boundary turn',
      },
      signedStatus: 'partly-unsigned: crossings/touches/overlaps and boundary turns use no threshold or the signed 30 deg; near threshold, min s-gap and endpoint tolerance are audit-provisional',
    },
    definitions: {
      validEdge: 'rows i -> i+1 with horizontal length h > 1e-6 m; zero-length stair-riser steps are not edges (counted only)',
      adjacent: 'valid edges k and k+1 (share a vertex) are skipped; non-adjacent = valid-edge index gap >= 2',
      crossing: 'strict proper xz intersection (orientation signs on both segments, |cross| > 1e-12 m^2)',
      touch: 'min xz edge-to-edge distance <= 1e-6 m without proper crossing and without overlap',
      overlap: 'collinear (both endpoints of one edge on the other line within 1e-6 m) with projection overlap > 1e-6 m',
      near: 'non-local pair (s-gap >= minSgapM) with min xz edge distance <= nearThresholdM',
      sGap: 's(edge_b start) - s(edge_a end) in arc-length metres (arrays.s)',
      selfDistance: 'min xz edge-to-edge distance over non-local non-adjacent pairs',
      endpointTangent: 'angle between stored (tx,tz) at row 0 / row N-1 and the incident valid edge direction; 2 m chord angle and first/last interior turn also reported',
      boundaryTurn: 'geometric polyline turn at the nearest row to route-stations.sMapping.unionBoundaries fromS/toS (arc s), stepping over zero-length stair steps',
    },
    summary: summary,
    counts: counts,
    selfIntersection: { counts: { crossings: geo.crossings.length, touches: geo.touches.length, overlaps: geo.overlaps.length }, bboxSweep: geo.bboxSweep, crossings: geo.crossings, touches: geo.touches, overlaps: geo.overlaps },
    nearApproach: { thresholdM: args.near, thresholdStatus: 'provisional-unsigned', minSgapM: args.minSgap, count: geo.nearPairsTotal, pairs: geo.nearHits.slice(0, 200), truncated: geo.nearPairsTotal > 200, sensitivity: geo.nearSensitivity, sensitivityNote: 'pairs with non-local gap >= minSgap and d <= threshold, from the same scan; reflects the audit-provisional threshold choice' },
    selfDistance: { minM: geo.selfMin.d, minPair: geo.selfPair, closestApproaches: geo.closestApproaches, sensitivity: geo.sensitivity, byGapBand: geo.byGapBand, scanRadiusM: geo.scanRadiusM, scanCellM: geo.scanCellM, closestApproachesNote: 'top distinct non-local approaches, greedy de-dup by row neighbourhood (|di|,|dj| <= 30 edges); dyM = midpoint-y difference' },
    endpointTangent: { routeEnds: endpoint, boundary: boundary, duplicateVertices: dupInfo },
    checks: checks,
    verdict: {
      computed: allPass ? 'PASS' : 'FAIL',
      gateItem: 'g2.selfIntersectionEndpoints',
      passCount: passCount,
      totalCount: checks.length,
      note: 'Read-only computation only; gate/validator/build/world were NOT edited. Whether g2.selfIntersectionEndpoints is marked PASS is the lead/owner decision. near threshold, min s-gap and endpoint tolerance are provisional-unsigned.',
    },
    limitations: [
      'xz only: y is reported (dyM) but never used to tune the topology criteria; 3D overpass clearance is the after-bypass audit territory.',
      'near threshold 4.6 m, min s-gap 10 m, endpoint tangent tolerance 5 deg are audit-provisional, not owner-signed; boundary turn threshold reuses signed maxStepAngleDeg 30.',
      'closest non-local approach 7.568 m is below 2 x profile lat half-width (13 m) and above 2 x collision-strip half-width (4.6 m); band overlap at switchbacks is not judged by G2 centreline topology.',
      'boundary turns use world-src/route-stations.json sMapping.unionBoundaries only when its snapshot.fullProfile.sha256 matches the audit snapshot; 4 stair boundaries snap 0.009-0.100 m from a row (nearest row used, snapTol 0.15 m).',
      '5 boundary rows are adjacent to a zero-length stair step; their turn is evaluated across the zero-length step using the nearest valid incoming/outgoing edges.',
      'stored (tx,tz) is a block heading (piecewise constant); boundary stored-tangent deviation is advisory only and not a G2 gate criterion.',
      'single snapshot binding: if the full-profile changes (station reroute task-27), rerun this audit; --check only knows the GOLDENS-registered sha.',
    ],
    selftest: selftest,
  }

  // golden check (--check)
  if (args.check) {
    const gchecks = []
    const gck = (id, ok, expected, actual) => gchecks.push({ id: id, ok: !!ok, expected: expected, actual: actual })
    if (golden) {
      for (const k of Object.keys(golden)) {
        if (k === 'key' || k === 'fullProfileSha256') continue
        gck(k, summary[k] === golden[k], golden[k], summary[k])
      }
      gck('snapshotSha', fullSha === golden.fullProfileSha256, golden.fullProfileSha256, fullSha)
    }
    gck('selftest', selftest.pass, 'all pass', selftest.passed + '/' + selftest.total)
    report.goldenCheck = {
      snapshot: golden ? golden.key : 'unregistered:' + fullSha.slice(0, 16),
      registered: !!golden,
      passed: gchecks.filter((c) => c.ok).length,
      total: gchecks.length,
      pass: gchecks.every((c) => c.ok),
      checks: gchecks,
    }
  }

  return report
}

// --- CLI ---------------------------------------------------------------------
function parseArgs(argv) {
  const o = { json: false, check: false, selftest: false, out: null, full: FULL_DEFAULT, stations: STATIONS_DEFAULT, snapshot: SNAPSHOT_DEFAULT, near: 4.6, minSgap: 10, boundarySnap: 0.15, endpointTol: 5, noBoundaries: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') o.json = true
    else if (a === '--check') o.check = true
    else if (a === '--selftest') o.selftest = true
    else if (a === '--no-boundaries') o.noBoundaries = true
    else if (a === '--out') o.out = argv[++i]
    else if (a === '--full') o.full = argv[++i]
    else if (a === '--stations') o.stations = argv[++i]
    else if (a === '--snapshot') o.snapshot = argv[++i]
    else if (a === '--near') o.near = Number(argv[++i])
    else if (a === '--min-sgap') o.minSgap = Number(argv[++i])
    else if (a === '--boundary-snap') o.boundarySnap = Number(argv[++i])
    else if (a === '--endpoint-tol') o.endpointTol = Number(argv[++i])
    else if (a === '--help' || a === '-h') { console.log('usage: node scripts/audit-g2-topology.mjs [--json] [--out <file>] [--check] [--selftest] [--full <path>] [--stations <path>] [--near 4.6] [--min-sgap 10] [--no-boundaries]'); process.exit(0) }
    else { console.error('unknown argument: ' + a); process.exit(2) }
  }
  return o
}

function printSummary(report) {
  const s = report.summary, e = report.endpointTangent.routeEnds, b = report.endpointTangent.boundary
  console.log('B1 G2 topology audit (read-only)')
  console.log('full-profile ' + report.snapshot.shortSha + '...  rows=' + s.rows + '  sMax=' + s.sMax + '  validEdges=' + s.validEdges + '  zeroLengthSteps=' + s.zeroLengthSteps)
  console.log('xz self-intersection: crossings=' + s.crossings + ' touches=' + s.touches + ' overlaps=' + s.overlaps)
  console.log('near (d <= ' + report.nearApproach.thresholdM + ' m, s-gap >= ' + report.nearApproach.minSgapM + ' m): ' + s.nearPairs + ' pairs')
  console.log('min non-local self-distance: ' + s.minSelfDistanceM + ' m @ rows ' + s.minSelfDistanceI + '<->' + s.minSelfDistanceJ + ' (s ' + report.selfDistance.minPair.sI + '<->' + report.selfDistance.minPair.sJ + ', gap ' + s.minSelfDistanceGapM + ' m)')
  console.log('endpoint tangent: start ' + s.startTangentDeviationDeg + ' deg, end ' + s.endTangentDeviationDeg + ' deg (2 m chord ' + e.end.chord2mDeviationDeg + ' deg); interior turns ' + e.start.firstInteriorTurnDeg + ' / ' + e.end.lastInteriorTurnDeg + ' deg')
  if (b.available) console.log('boundary turns: ' + b.boundaryPoints + ' pts / ' + b.unionWindows + ' union windows, max ' + b.turnDeg.max + ' deg @ row ' + b.maxTurn.row + ', median ' + b.turnDeg.median + ', >30: ' + b.over30 + '; snap ' + b.snapWithinTol + '/' + b.boundaryPoints + ' (max ' + b.maxSnapErrM + ' m)')
  else console.log('boundary turns: unavailable (' + (b.reason || '') + ')')
  console.log('verdict: ' + report.verdict.computed + '  (' + report.verdict.passCount + '/' + report.verdict.totalCount + ' checks)')
  for (const c of report.checks) console.log('  ' + (c.pass ? 'PASS' : 'FAIL') + '  ' + c.id + ' — ' + c.detail)
  console.log('')
  console.log('closest non-local approaches (top ' + report.selfDistance.closestApproaches.length + '):')
  for (const p of report.selfDistance.closestApproaches) console.log('  rows ' + p.i + '<->' + p.j + '  s ' + p.sI + '<->' + p.sJ + '  gap ' + p.gapM + ' m  d ' + p.dM + ' m  dy ' + p.dyM + ' m')
  console.log('')
  console.log('by s-gap band (min xz distance, all non-adjacent pairs):')
  for (const band of report.selfDistance.byGapBand) console.log('  ' + band.fromM + '-' + (band.toM === null ? 'inf' : band.toM) + ' m: ' + (band.minM === null ? '> scan radius' : band.minM) + ' m')
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.selftest) {
    const st = runSelfTest()
    for (const c of st.checks) console.log((c.ok ? 'PASS' : 'FAIL') + '  ' + c.id + '  ' + c.detail)
    console.log('selftest: ' + st.passed + '/' + st.total + ' ' + (st.pass ? 'PASS' : 'FAIL'))
    if (!st.pass) process.exitCode = 1
    return
  }
  const report = buildReport(args)
  if (args.out) writeFileSync(resolve(process.cwd(), args.out), JSON.stringify(report, null, 2) + '\n')
  if (args.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    if (args.check && report.goldenCheck && !report.goldenCheck.pass) process.exitCode = 1
    return
  }
  if (args.check) {
    const g = report.goldenCheck
    for (const c of g.checks) console.log((c.ok ? 'PASS' : 'FAIL') + '  ' + c.id + '  expected=' + JSON.stringify(c.expected) + ' actual=' + JSON.stringify(c.actual))
    console.log('golden check: ' + g.passed + '/' + g.total + ' ' + (g.pass ? 'PASS' : 'FAIL') + '  (' + g.snapshot + (g.registered ? '' : ', UNREGISTERED snapshot') + ')')
    if (!g.pass) process.exitCode = 1
    return
  }
  printSummary(report)
}

main()
