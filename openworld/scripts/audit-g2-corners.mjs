#!/usr/bin/env node
/**
 * B1 G2 corner audit (task-21) — read-only.
 *
 * Lists every >30 deg single-step heading change in the current full-profile and
 * attributes it to the raw centreline or to a candidate decision window seam.
 * Reproduces the G2 headline numbers after the arc-length reparameterization:
 *   maxStep 88.86 deg at arc s 6602.258 (source s 7468, row i=7469), 77 steps >30 deg,
 *   after excluding the zero-length/tiny stair-riser steps (both adjacent horizontal
 *   lengths must be >= hmin, default 0.05 m). Without that filter the count is 1725
 *   and is dominated by the 90 deg riser artifacts; do not use it as a G2 metric.
 *
 * Attribution (all in the *source-s* domain, because decisions.fromS/toS are source-s):
 *   - raw              : none of rows {i-1,i,i+1} falls inside an active decision window
 *   - candidate-seam   : at least one of those rows is in a window (incl. its endpoint)
 *   - candidate-interior: all three rows strictly inside the same window
 *   `rawRelation` compares the corner with the nearest raw-profile corner (>30 deg) at
 *   the same source-s: same-as-raw | reduced-from-raw | new.
 *
 * The source-s array is not stored in the post-arc full-profile. We take it from the
 * pre-arc-reparam snapshot (rows are 1:1: x/y/z must be identical row-for-row), default
 *   .tmp/b1-arc-reparam/baseline/public/data/generated/full-profile.json
 * Pass --source-map <pre-arc full-profile> to override, or --source-map none to skip
 * attribution (geometry-only audit still works).
 *
 * Usage:
 *   node scripts/audit-g2-corners.mjs                 # human summary
 *   node scripts/audit-g2-corners.mjs --json          # machine-readable report
 *   node scripts/audit-g2-corners.mjs --out report.json
 *   node scripts/audit-g2-corners.mjs --check         # golden-number regression check
 *   node scripts/audit-g2-corners.mjs --prescreen     # + in-memory Hermite fillet pre-screen
 *   node scripts/audit-g2-corners.mjs --check --prescreen
 * Options: --full <path> --decisions <path> --raw <path> --source-map <path|none>
 *          --threshold <deg=30> --hmin <m=0.05> --gap <m=30>
 *
 * This script writes nothing unless --out is given; it never edits the full-profile,
 * decisions or build.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FULL_DEFAULT = 'public/data/generated/full-profile.json'
const DECISIONS_DEFAULT = 'world-src/decisions/data-repairs.json'
const RAW_DEFAULT = 'public/data/corridor/profile.json'
const SOURCE_MAP_DEFAULT = '.tmp/b1-arc-reparam/baseline/public/data/generated/full-profile.json'

// --- golden snapshots (--check) -------------------------------------------
// S0 = state at task assignment (pre-stair-redrape, 17:37:30), S1 = current after
// b1-stair-redrape applied 3 fullStairBypasses (17:53:28). The 77-corner set is
// identical in arc-s/deg/source-s; only rows, zero-length counts and row indices
// change. Both snapshots are accepted by --check; any other sha is rejected.
const GOLDENS = [
  { key: 'S0-pre-redrape-b1c0a9e9', fullProfileSha256: 'b1c0a9e9ada4eb9a01e038abf4874edfef3f4757748bd191851bb7afa9154283', rows: 11700, sMax: 8902.465390980335, hLt1e6: 824, hLtHmin: 825, unfilteredOver30: 1725 },
  { key: 'S1-post-redrape-08e43c31', fullProfileSha256: '08e43c315811cee9238ea78b439d1a64f5eca7c1f718dd8a9b17863523932d52', rows: 13043, sMax: 8902.46495118527, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3343 },
  // S2 = post G2 fillet state (task-23, T1+T2+T3 rev2): 33 fullCurve hermite-fillets appended.
  // 77 -> 14 corners, 34 -> 3 clusters (the former T4 clusters C21/C24/C34), seam 0, max 88.86.
  {
    key: 'S2-post-g2-fillet-5c771414', fullProfileSha256: '5c771414a5ae006e7e1aeb77776d9bd0570a05aeeef50269b1cdab17e3607f75',
    rows: 13042, sMax: 8880.762113218037, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3280,
    shared: {
      over30: 14, maxStepDeg: 88.86, maxStepRow: 7468, maxStepArcS: 6583.437, maxStepSourceS: 7468,
      origin: { raw: 14, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 14, 'reduced-from-raw': 0, new: 0 },
      clusters: 3, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },
  // S3 = post T4 wide-fillet state (task-24, F34-F36): 3 more fullCurve hermite-fillets appended.
  // 14 -> 0 corners over 30 deg; max eligible step 29.59 deg (row 11689, arc 8015.750, source 9061.1); stepAngle PASS.
  {
    key: 'S3-post-g2-t4-fillet-8bf1613c', fullProfileSha256: '8bf1613c7a7286c0cabbf1d0a819bcd1021eda629ced7d96128fab63ec3d41e0',
    rows: 13042, sMax: 8857.009334686632, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3266,
    shared: {
      over30: 0, maxStepDeg: 29.59, maxStepRow: 11689, maxStepArcS: 8015.75, maxStepSourceS: 9061.1,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },
  // S4 = post G2 minTurnRadius attempt (task-25): 9 radius fillets (b1-g2-radius-01..09) +
  // widened 8356 stair centerline smooth (8335-8375, 40 iters). 170 -> 109 R<4 samples,
  // minR 1.259 -> 1.609 m @ arc 93; over30 still 0 (max 29.59), clusters 0.
  {
    key: 'S4-post-g2-radius-4e013c96', fullProfileSha256: '4e013c96c7c8668b518e7b4f55b1d2116587d8eaa3a62770abbf1ad302797896',
    rows: 13042, sMax: 8821.601574565528, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3266,
    shared: {
      over30: 0, maxStepDeg: 29.59, maxStepRow: 11689, maxStepArcS: 7985.399, maxStepSourceS: 9061.1,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },
  // S5 = post B1 G5 station reroute (task-27, 2026-12-19): 5 fullDetours replace the
  // 5 candidate windows that cut the 7 low stations; after-bypass 0, bidirectional walk passes.
  // over30 0; max eligible step 29.59 deg @ row 11689 (arc 8639.576, source 9061.1).
  {
    key: 'S5-post-station-reroute-f3e1fc83', fullProfileSha256: 'f3e1fc83b92845dafc95ae1890eba3ed6653f28f9a4a190a7c91e58f197349ee',
    rows: 13042, sMax: 9869.632718558894, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3266,
    shared: {
      over30: 0, maxStepDeg: 29.59, maxStepRow: 11689, maxStepArcS: 8639.576, maxStepSourceS: 9061.1,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },
  {
    key: 'S15-post-turn-smooth-43661388', fullProfileSha256: '436613883dd5ce55e6032da2457b6a2f7737a9388968f7d91cd26926d65c8989',
    rows: 13042, sMax: 9887.018595794769, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3266,
    shared: {
      over30: 0, maxStepDeg: 20.54, maxStepRow: 254, maxStepArcS: 279.76, maxStepSourceS: 254,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },  {
    key: 'S16-w8-w16-2d09eb06', fullProfileSha256: '2d09eb0687e58b2852094e019bc75d2ceb8249b6efb78133c71b9dc5a497c143',
    rows: 13042, sMax: 9887.018595794769, hLt1e6: 1633, hLtHmin: 1633, unfilteredOver30: 3266,
    shared: {
      over30: 0, maxStepDeg: 20.54, maxStepRow: 254, maxStepArcS: 279.76, maxStepSourceS: 254,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  }, {
    key: 'S17-w23-stair-route-e73bd7d4', fullProfileSha256: 'e73bd7d488dae4cc200446cfc3368d7e56a1b47891fa09f836c2aad1f4504cef',
    rows: 22246, sMax: 9887.018595794769, hLt1e6: 6249, hLtHmin: 6743, unfilteredOver30: 12498,
    shared: {
      over30: 0, maxStepDeg: 20.54, maxStepRow: 254, maxStepArcS: 279.76, maxStepSourceS: null,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  }, {
    key: 'S18-w41-world-4b4daf39-2ad6f730', fullProfileSha256: '2ad6f730da7c47acd60d9c71b2e78f45b7c91f717ffee3d4204a6ef395ac59cd',
    rows: 22246, sMax: 9887.018595794769, hLt1e6: 6249, hLtHmin: 6743, unfilteredOver30: 12498,
    shared: {
      over30: 0, maxStepDeg: 20.54, maxStepRow: 254, maxStepArcS: 279.76, maxStepSourceS: null,
      origin: { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 },
      rawRelation: { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0 },
      clusters: 0, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
    },
  },
]
const GOLDEN_SHARED = {
  over30: 77, maxStepDeg: 88.86, maxStepRow: 7469, maxStepArcS: 6602.258, maxStepSourceS: 7468,
  origin: { raw: 67, 'candidate-seam': 10, 'candidate-interior': 0 },
  rawRelation: { 'same-as-raw': 74, 'reduced-from-raw': 2, new: 1 },
  clusters: 34, rawOver30: 239, rawMaxStepDeg: 179.43, rawMaxStepSourceS: 10118.1,
}

// --- in-memory Hermite fillet pre-screen (source-s windows, symmetric pull) --
// Same construction as build-world.mjs fullCurves(tangentMode:'geometric'):
// endpoints are current rows, tangents from the adjacent rows, n=round(toS-fromS),
// p1=p0+t0*pull, p2=p3-t3*pull, cubic Bezier, y linear. NOT applied to any file.
// T1 = seam-fix priority, T2 = raw local fillet (small displacement),
// T3 = raw local fillet (larger displacement), T4 = no single-fillet candidate here
// (C21, C24, C34) -> waiver / route-level rework candidate.
const PRESCREEN_FIXES = [
  ['F01', 'T1', 'C06', 1874, 1878.6, 1],
  ['F02', 'T1', 'C06', 1913.6, 1916, 0.5],
  ['F03', 'T1', 'C09', 5604, 5626, 6],
  ['F04', 'T1', 'C12', 6294, 6302, 3],
  ['F05', 'T1', 'C28', 9093.1, 9104.1, 5],
  ['F06', 'T1', 'C30', 9577.1, 9583.1, 2],
  ['F07', 'T1', 'C31', 9757.1, 9760.1, 1],
  ['F08', 'T1', 'C32', 9856.1, 9865.1, 4],
  ['F09', 'T1', 'C32', 9894.1, 9899.1, 1.5],
  ['F10', 'T2', 'C01', 28, 43, 6],
  ['F11', 'T2', 'C02', 92, 99, 3],
  ['F12', 'T2', 'C03', 126, 134, 3],
  ['F13', 'T2', 'C04', 1428, 1440, 5],
  ['F14', 'T2', 'C07', 4444, 4472, 10],
  ['F15', 'T2', 'C10', 5771, 5783, 3],
  ['F16', 'T2', 'C11', 6075, 6078, 1.25],
  ['F17', 'T2', 'C13', 6338, 6340, 1],
  ['F18', 'T2', 'C14', 6461, 6474, 4],
  ['F19', 'T2', 'C16', 6619, 6625, 2.5],
  ['F20', 'T2', 'C17', 6733, 6741, 3],
  ['F21', 'T2', 'C18', 6801, 6805, 2],
  ['F22', 'T2', 'C19', 6836, 6847, 4],
  ['F23', 'T2', 'C22', 7272, 7275, 1.25],
  ['F24', 'T2', 'C23', 7305, 7311, 1],
  ['F25', 'T2', 'C25', 8121, 8123, 1],
  ['F26', 'T2', 'C26', 8945.1, 8957.1, 2.5],
  ['F27', 'T2', 'C27', 9015.1, 9021.1, 1],
  ['F28', 'T2', 'C29', 9510.1, 9515.1, 2],
  ['F29', 'T2', 'C33', 10271.1, 10282.1, 5],
  ['F30', 'T3', 'C05', 1796, 1814, 6],
  ['F31', 'T3', 'C15', 6534, 6561, 1],
  ['F32', 'T3', 'C20', 6983, 7016, 3],
  ['F33', 'T3', 'C08', 4649, 4687, 20],
]
const PRESCREEN_TIERS = ['T1', 'T1', 'T1', 'T1', 'T1', 'T1', 'T1', 'T1', 'T1', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T2', 'T3', 'T3', 'T3', 'T3']
const PRESCREEN_NOTES = [
  'T1 = candidate-seam clusters (7 clusters, 10 seam corners + 4 raw co-corners); fix first.',
  'T2 = raw clusters whose single local Hermite fillet moves the path <=1.0 m (20 clusters, 33 corners).',
  'T3 = raw clusters whose fillet moves the path 1.0-2.3 m (4 clusters, 16 corners); higher clearance risk.',
  'T4 = C21, C24, C34 (14 corners) have no low-displacement single-fillet candidate in the searched box -> waiver / route-level rework candidate.',
  'Pre-screen is geometry-only (step angle, local slope, max horizontal deviation from the current path).',
  'It is NOT a build, NOT an after-bypass scan, NOT a walk probe, NOT a visual check. Every fix needs rebuild -> after-bypass=0 -> bidirectional probe before it can be claimed.',
  'Windows are source-s and must be appended to decisions.fullCurves AFTER the existing curves; endpoint rows must exist in the current snapshot.',
]

// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--check') out.check = true
    else if (a === '--prescreen') out.prescreen = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a.startsWith('--')) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
      out[key] = argv[++i]
    } else out._.push(a)
  }
  return out
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const round = (x, n = 2) => (Number.isFinite(x) ? +x.toFixed(n) : null)
const rel = (p) => relative(ROOT, p).split('\\').join('/')

function readJson(path, label) {
  if (!existsSync(path)) throw new Error(`${label} not found: ${path}`)
  const buf = readFileSync(path)
  return { path, buf, bytes: buf.length, sha256: sha256(buf), json: JSON.parse(buf.toString('utf8')) }
}

function activeWindows(decisions) {
  const wins = []
  const add = (kind, x) => wins.push({ kind, id: x.id, fromS: x.fromS, toS: x.toS, declaredToS: x.toS })
  for (const x of decisions.fullBypasses ?? []) if (x.status === 'candidate-pending-field-validation') add('fullBypass', x)
  for (const x of decisions.fullCurves ?? []) if (x.status === 'candidate-pending-field-validation') add('fullCurve', x)
  for (const x of decisions.fullStairSmooths ?? []) if (x.status === 'candidate-pending-field-validation') add('fullStairSmooth', x)
  for (const x of decisions.fullStairBypasses ?? []) if (x.status === 'candidate-pending-field-validation') add('fullStairBypass', x)
  // hairpin repair replaces the lane up to fullExtensionToS (build-world fullChordEndS)
  for (const x of decisions.repairs ?? []) {
    if (x.status !== 'candidate-pending-field-validation') continue
    if (x.type !== 'route-lane-replacement') continue
    wins.push({ kind: 'repair', id: x.id, fromS: x.fromS, toS: x.fullExtensionToS ?? x.toS, declaredToS: x.toS, note: 'effective window end = fullExtensionToS' })
  }
  return wins.sort((a, b) => a.fromS - b.fromS)
}

// When fullStairBypasses (task-20) re-draped/requantized stair rows, the row count and
// geometry changed after the pre-arc source-s snapshot was taken. Those windows keep
// raw rows (only x/z move), so their source-s values are the raw-profile s values.
// Rebuild the current source-s array by replacing the old window slices with the raw slice:
function reconstructSourceSFromStairRedrape(oldS, rawS, stairBypasses) {
  let arr = oldS.slice()
  const used = []
  for (const sb of [...stairBypasses].sort((a, b) => a.fromS - b.fromS)) {
    let a0 = -1, a1 = -1
    for (let i = 0; i < arr.length; i++) if (arr[i] >= sb.fromS - 1e-6 && arr[i] <= sb.toS + 1e-6) { if (a0 < 0) a0 = i; a1 = i }
    let r0 = -1, r1 = -1
    for (let i = 0; i < rawS.length; i++) if (rawS[i] >= sb.fromS - 1e-6 && rawS[i] <= sb.toS + 1e-6) { if (r0 < 0) r0 = i; r1 = i }
    if (a0 < 0 || r0 < 0) return null
    arr.splice(a0, a1 - a0 + 1, ...rawS.slice(r0, r1 + 1))
    used.push({ id: sb.id, fromS: sb.fromS, toS: sb.toS, oldRows: a1 - a0 + 1, rawRows: r1 - r0 + 1 })
  }
  for (let i = 1; i < arr.length; i++) if (!(arr[i] >= arr[i - 1] - 1e-9)) return null
  return { arr, used }
}

function angleAt(A, i) {
  const ax = A.x[i] - A.x[i - 1], az = A.z[i] - A.z[i - 1]
  const bx = A.x[i + 1] - A.x[i], bz = A.z[i + 1] - A.z[i]
  const h1 = Math.hypot(ax, az), h2 = Math.hypot(bx, bz)
  const deg = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / ((h1 || 1) * (h2 || 1))))) * 180 / Math.PI
  return { h1, h2, deg }
}

function stepStats(A, threshold, hmin) {
  const N = A.s.length
  let hLt1e6 = 0, hLtHmin = 0, unfilteredOver = 0, eligible = 0
  let maxEligibleDeg = 0, maxEligibleI = -1
  const out = []
  for (let i = 0; i < N - 1; i++) {
    const h = Math.hypot(A.x[i + 1] - A.x[i], A.z[i + 1] - A.z[i])
    if (h < 1e-6) hLt1e6++
    if (h < hmin) hLtHmin++
  }
  for (let i = 1; i < N - 1; i++) {
    const { h1, h2, deg } = angleAt(A, i)
    if (deg > threshold) unfilteredOver++
    if (h1 >= hmin && h2 >= hmin) {
      eligible++
      if (deg > maxEligibleDeg) { maxEligibleDeg = deg; maxEligibleI = i }
      if (deg > threshold) out.push({ i, deg, h1, h2 })
    }
  }
  out.sort((a, b) => a.i - b.i)
  return { N, hLt1e6, hLtHmin, unfilteredOver, eligible, corners: out, maxEligibleDeg, maxEligibleI }
}

function rawCorners(raw, threshold, hmin) {
  const A = raw.arrays, N = A.s.length, out = []
  for (let i = 1; i < N - 1; i++) {
    const { h1, h2, deg } = angleAt(A, i)
    if (h1 >= hmin && h2 >= hmin && deg > threshold) out.push({ i, s: A.s[i], deg })
  }
  return out
}

function classify(corner, sourceS, A, sourceOK, windows, rawCors, threshold) {
  const { i } = corner
  const arcS = A.s[i], src = sourceS ? sourceS[i] : null
  const W = { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 }
  let origin = 'unknown', wids = [], boundary = null, rawAngle = null, rawAngleAtS = null, rawRelation = 'unknown'
  if (sourceOK) {
    const hits = [i - 1, i, i + 1].map((k) => windows.find((w) => sourceS[k] >= w.fromS - 1e-6 && sourceS[k] <= w.toS + 1e-6) || null)
    wids = [...new Set(hits.filter(Boolean).map((w) => w.id))]
    const same = hits[0] && hits[1] && hits[2] && hits[0].id === hits[1].id && hits[1].id === hits[2].id
    if (same && src > hits[1].fromS + 1e-6 && src < hits[1].toS - 1e-6) origin = 'candidate-interior'
    else if (wids.length) origin = 'candidate-seam'
    else origin = 'raw'
    if (origin === 'candidate-seam') {
      const hasStart = wids.some((id) => { const w = windows.find((q) => q.id === id); return [i - 1, i, i + 1].some((k) => Math.abs(sourceS[k] - w.fromS) < 1e-6) })
      const hasEnd = wids.some((id) => { const w = windows.find((q) => q.id === id); return [i - 1, i, i + 1].some((k) => Math.abs(sourceS[k] - w.toS) < 1e-6) })
      boundary = hasStart && hasEnd ? 'junction' : hasStart ? 'start' : hasEnd ? 'end' : 'straddle'
    }
    const near = rawCors.filter((c) => Math.abs(c.s - src) <= 3).sort((a, b) => Math.abs(a.s - src) - Math.abs(b.s - src))[0] || null
    if (near) { rawAngle = near.deg; rawAngleAtS = near.s }
    if (!near) rawRelation = 'new'
    else if (Math.abs(near.deg - corner.deg) <= 0.5) rawRelation = 'same-as-raw'
    else if (near.deg > corner.deg + 0.5) rawRelation = 'reduced-from-raw'
    else rawRelation = 'new'
  }
  return { arcS, sourceS: src, origin, windows: wids, boundary, rawAngle, rawAngleAtS, rawRelation }
}

// ---- in-memory fillet pre-screen helpers ----------------------------------

function cloneGeom(A) {
  return { x: Float64Array.from(A.x), y: Float64Array.from(A.y), z: Float64Array.from(A.z), s: Float64Array.from(A.s), src: Float64Array.from(A.src) }
}

function applyHermiteFillet(A, fromS, toS, pull) {
  let i0 = -1, i1 = -1
  for (let i = 0; i < A.x.length; i++) {
    if (Math.abs(A.src[i] - fromS) < 1e-3) i0 = i
    if (Math.abs(A.src[i] - toS) < 1e-3) i1 = i
  }
  if (i0 < 0 || i1 < 0 || i1 <= i0) return null
  const p0 = { x: A.x[i0], y: A.y[i0], z: A.z[i0] }, p3 = { x: A.x[i1], y: A.y[i1], z: A.z[i1] }
  const t0x = A.x[i0 + 1] - p0.x, t0z = A.z[i0 + 1] - p0.z, l0 = Math.hypot(t0x, t0z) || 1
  const t3x = p3.x - A.x[i1 - 1], t3z = p3.z - A.z[i1 - 1], l3 = Math.hypot(t3x, t3z) || 1
  const p1 = { x: p0.x + (t0x / l0) * pull, z: p0.z + (t0z / l0) * pull }
  const p2 = { x: p3.x - (t3x / l3) * pull, z: p3.z - (t3z / l3) * pull }
  const n = Math.round(toS - fromS)
  const xs = [], ys = [], zs = [], ss = []
  for (let k = 0; k < i0; k++) { xs.push(A.x[k]); ys.push(A.y[k]); zs.push(A.z[k]); ss.push(A.src[k]) }
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = 1 - t
    xs.push(u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x)
    zs.push(u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z)
    ys.push(p0.y + (p3.y - p0.y) * t)
    ss.push(fromS + (toS - fromS) * t)
  }
  for (let k = i1 + 1; k < A.x.length; k++) { xs.push(A.x[k]); ys.push(A.y[k]); zs.push(A.z[k]); ss.push(A.src[k]) }
  let arc = 0; const sa = [0]
  for (let k = 1; k < xs.length; k++) { arc += Math.hypot(xs[k] - xs[k - 1], zs[k] - zs[k - 1]); sa.push(arc) }
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), z: Float64Array.from(zs), s: Float64Array.from(sa), src: Float64Array.from(ss) }
}

function localAngleMaxAfter(A, fromS, toS, threshold, hmin) {
  let max = 0
  for (let i = 1; i < A.x.length - 1; i++) {
    if (A.src[i] < fromS - 3 || A.src[i] > toS + 3) continue
    const { h1, h2, deg } = angleAt(A, i)
    if (h1 >= hmin && h2 >= hmin && deg > max) max = deg
  }
  return max
}

function localSlopeMax(A, fromS, toS, hmin) {
  let max = 0
  for (let i = 0; i < A.x.length - 1; i++) {
    if (A.src[i] < fromS || A.src[i] > toS) continue
    const h = Math.hypot(A.x[i + 1] - A.x[i], A.z[i + 1] - A.z[i])
    if (h < hmin) continue
    const sl = Math.atan2(Math.abs(A.y[i + 1] - A.y[i]), h) * 180 / Math.PI
    if (sl > max) max = sl
  }
  return max
}

function pathDeviation(orig, mod, fromS, toS) {
  let m = 0
  for (let i = 0; i < mod.x.length; i++) {
    if (mod.src[i] < fromS - 1 || mod.src[i] > toS + 1) continue
    let lo = 0, hi = orig.src.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (orig.src[mid] < mod.src[i]) lo = mid + 1; else hi = mid }
    const j = Math.max(0, lo - 1), k = Math.min(orig.src.length - 1, lo)
    const t = (mod.src[i] - orig.src[j]) / Math.max(1e-9, orig.src[k] - orig.src[j])
    const X = orig.x[j] + (orig.x[k] - orig.x[j]) * t, Z = orig.z[j] + (orig.z[k] - orig.z[j]) * t
    const d = Math.hypot(mod.x[i] - X, mod.z[i] - Z)
    if (d > m) m = d
  }
  return m
}

function prescreen(snapA, sourceS, threshold, hmin) {
  const A0 = { x: snapA.x, y: snapA.y, z: snapA.z, s: snapA.s, src: sourceS }
  const fixes = []
  for (const [fid, tier, cid, fromS, toS, pull] of PRESCREEN_FIXES) {
    const B = applyHermiteFillet(A0, fromS, toS, pull)
    if (!B) { fixes.push({ fid, tier, cluster: cid, fromS, toS, pull, error: 'endpoint row not found (snapshot changed?)' }); continue }
    fixes.push({
      fid, tier, cluster: cid, fromS, toS, pull,
      postMaxDeg: round(localAngleMaxAfter(B, fromS, toS, threshold, hmin)),
      postMaxSlopeDeg: round(localSlopeMax(B, fromS, toS, hmin)),
      maxDeviationM: round(pathDeviation(A0, B, fromS, toS)),
    })
  }
  let W = A0
  for (const [fid, tier, cid, fromS, toS, pull] of PRESCREEN_FIXES) {
    const B = applyHermiteFillet(W, fromS, toS, pull)
    if (!B) throw new Error(`prescreen combined: endpoint missing for ${fid} (${fromS}->${toS})`)
    W = B
  }
  const st = stepStats(W, threshold, hmin)
  let maxSlope = 0
  for (let i = 0; i < W.x.length - 1; i++) {
    const h = Math.hypot(W.x[i + 1] - W.x[i], W.z[i + 1] - W.z[i])
    if (h < hmin) continue
    const sl = Math.atan2(Math.abs(W.y[i + 1] - W.y[i]), h) * 180 / Math.PI
    if (sl > maxSlope) maxSlope = sl
  }
  let mi = -1, mv = 0
  for (let i = 1; i < W.x.length - 1; i++) { const a = angleAt(W, i); if (a.h1 >= hmin && a.h2 >= hmin && a.deg > mv) { mv = a.deg; mi = i } }
  return {
    method: 'in-memory geometric Hermite fillet pre-screen; identical math to build-world fullCurves(tangentMode:geometric); no file was changed',
    tiers: PRESCREEN_TIERS,
    notes: PRESCREEN_NOTES,
    fixes,
    combined: {
      fixesApplied: PRESCREEN_FIXES.length,
      rowsBefore: A0.x.length, rowsAfter: W.x.length,
      sMaxBefore: round(A0.s[A0.s.length - 1], 6), sMaxAfter: round(W.s[W.s.length - 1], 3),
      over30After: st.corners.length,
      maxStepDegAfter: round(mv),
      maxStepAtArcSAfter: round(W.s[mi], 3),
      maxStepAtSourceSAfter: round(W.src[mi], 1),
      maxSlopeDegAfter: round(maxSlope),
      remaining: st.corners.map((c) => ({ arcS: round(W.s[c.i], 1), sourceS: round(W.src[c.i], 1), deg: round(c.deg) })),
    },
    caveats: [
      'Pre-screen is geometry only. It is NOT a build, NOT an after-bypass scan, NOT a walk probe, NOT a visual check.',
      'after-bypass was 0/0 before these edits; any applied fix invalidates that evidence until rebuilt and rescanned.',
      'T4 clusters (C21, C24, C34 = 14 corners) are left unfixed here; after T1-T3 the global max is still 88.86 deg (C24).',
    ],
  }
}

// ---- main -----------------------------------------------------------------

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0] + '*/'); return }
  const threshold = args.threshold !== undefined ? Number(args.threshold) : 30
  const hmin = args.hmin !== undefined ? Number(args.hmin) : 0.05
  const gapM = args.gap !== undefined ? Number(args.gap) : 30
  const fullPath = resolve(process.cwd(), args.full ?? resolve(ROOT, FULL_DEFAULT))
  const decPath = resolve(process.cwd(), args.decisions ?? resolve(ROOT, DECISIONS_DEFAULT))
  const rawPath = resolve(process.cwd(), args.raw ?? resolve(ROOT, RAW_DEFAULT))

  const fullRec = readJson(fullPath, 'full-profile')
  const decRec = readJson(decPath, 'decisions')
  const rawRec = readJson(rawPath, 'raw profile')
  const full = fullRec.json, raw = rawRec.json
  const A = full.arrays, N = A.s.length
  if (N !== full.rows || N !== A.x.length || N !== A.y.length || N !== A.z.length) throw new Error('full-profile arrays are inconsistent')

  // source-s mapping: pre-arc snapshot (same rows / same xyz), or reconstructed after
  // fullStairBypasses (task-20) restored stair rows in the middle of the profile.
  let sourceS = null, sourceMap = null
  let smArg = args.sourceMap ?? SOURCE_MAP_DEFAULT
  if (smArg !== 'none' && smArg !== 'false') {
    const smPath = resolve(process.cwd(), smArg)
    if (existsSync(smPath)) {
      const smRec = readJson(smPath, 'source-map')
      const b = smRec.json.arrays
      let same = b.s.length === N && b.x.length === N
      if (same) for (let i = 0; i < N; i++) { if (b.x[i] !== A.x[i] || b.y[i] !== A.y[i] || b.z[i] !== A.z[i]) { same = false; break } }
      sourceMap = { path: rel(smPath), bytes: smRec.bytes, sha256: smRec.sha256, rows: b.s.length, valid: same, note: 'pre-arc-reparam full-profile: arrays.s = source-s; x/y/z must equal current rows (checked)' }
      if (same) sourceS = b.s
      else {
        const sbs = (decRec.json.fullStairBypasses ?? []).filter((x) => x.status === 'candidate-pending-field-validation')
        const rec = sbs.length ? reconstructSourceSFromStairRedrape(b.s, raw.arrays.s, sbs) : null
        let recon = rec && rec.arr.length === N ? rec.arr : null
        let filletReplay = null
        // B1 G2 fillet replay (task-23): a fullCurve tagged prescreenFix replaces all rows
        // in its source-s window with n+1 uniform source-s samples (build-world), so the
        // stair-restored source-s must drop that window's old entries and insert the new
        // sample positions in the same order. Without this the row count no longer matches.
        if (!recon && rec) {
          const fl = (decRec.json.fullCurves ?? []).filter((x) => x.status === 'candidate-pending-field-validation' && x.prescreenFix)
          if (fl.length) {
            const arr2 = rec.arr.slice()
            let ok = true
            for (const f of fl) {
              let a0 = -1
              for (let i = 0; i < arr2.length; i++) if (arr2[i] >= f.fromS - 1e-6) { a0 = i; break }
              let a1 = -1
              for (let i = arr2.length - 1; i >= 0; i--) if (arr2[i] <= f.toS + 1e-6) { a1 = i; break }
              if (a0 < 0 || a1 < a0 || arr2[a0] > f.toS + 1e-6) { ok = false; break }
              const n = Math.max(1, Math.round(f.toS - f.fromS))
              const rep = Array.from({ length: n + 1 }, (_, i) => f.fromS + (f.toS - f.fromS) * (i / n))
              arr2.splice(a0, a1 - a0 + 1, ...rep)
            }
            if (ok && arr2.length === N) {
              let mono = true
              for (let i = 1; i < arr2.length; i++) if (arr2[i] < arr2[i - 1] - 1e-9) { mono = false; break }
              if (mono) { recon = arr2; filletReplay = fl.map((f) => ({ id: f.id, fromS: f.fromS, toS: f.toS, prescreenFix: f.prescreenFix })) }
            }
          }
        }
        if (recon) {
          sourceS = recon
          sourceMap.valid = true
          sourceMap.reconstructed = true
          sourceMap.reconstruction = { method: 'pre-arc source-s with active fullStairBypasses windows replaced by the raw-profile s slice (those windows keep the raw rows; only x/z move)', windows: rec.used }
          if (filletReplay) sourceMap.reconstruction.filletReplay = filletReplay
          sourceMap.note += ' | RECONSTRUCTED after fullStairBypasses: rows changed; source-s rebuilt from raw slices' + (filletReplay ? ' | fillet replay: ' + filletReplay.length + ' prescreenFix fullCurves replace their window source-s with n+1 uniform samples' : '')
        } else sourceMap.reason = 'row count or x/y/z differs from current full-profile; no fullStairBypasses reconstruction possible; source-s attribution skipped'
      }
    } else sourceMap = { path: rel(smPath), valid: false, reason: 'not found; source-s attribution skipped' }
  }
  const sourceOK = Array.isArray(sourceS)

  const windows = activeWindows(decRec.json)
  const st = stepStats(A, threshold, hmin)
  const rawCors = rawCorners(raw, threshold, hmin)

  // raw profile headline numbers (same filter)
  let rawMax = 0, rawMaxS = null
  for (const c of rawCors) if (c.deg > rawMax) { rawMax = c.deg; rawMaxS = c.s }

  // maxStep over the filtered corners
  let maxDeg = 0, maxI = -1
  // task-24: maxDeg is the true max over ALL eligible steps (not only >threshold corners),
  // so a clean state reports its real max (29.59 deg) instead of 0 when corners.length == 0.
  maxDeg = st.maxEligibleDeg; maxI = st.maxEligibleI

  // build corner records (sorted by arc s ascending -> idx 1..n)
  const corners = st.corners.map((c, k) => {
    const info = classify(c, sourceS, A, sourceOK, windows, rawCors, threshold)
    const headingIn = Math.atan2(A.x[c.i] - A.x[c.i - 1], A.z[c.i] - A.z[c.i - 1]) * 180 / Math.PI
    const headingOut = Math.atan2(A.x[c.i + 1] - A.x[c.i], A.z[c.i + 1] - A.z[c.i]) * 180 / Math.PI
    const cross = (A.x[c.i] - A.x[c.i - 1]) * (A.z[c.i + 1] - A.z[c.i]) - (A.z[c.i] - A.z[c.i - 1]) * (A.x[c.i + 1] - A.x[c.i])
    return {
      idx: k + 1, i: c.i,
      arcS: round(c.arcS ?? info.arcS, 3), sourceS: info.sourceS === null ? null : round(info.sourceS, 2),
      deg: round(c.deg, 2), hPrev: round(c.h1, 3), hNext: round(c.h2, 3),
      headingInDeg: round(headingIn, 1), headingOutDeg: round(headingOut, 1), turnSign: cross > 0 ? 'L' : cross < 0 ? 'R' : null,
      origin: info.origin, windows: info.windows, boundary: info.boundary,
      rawAngleDeg: info.rawAngle === null ? null : round(info.rawAngle, 1), rawAngleAtSourceS: info.rawAngleAtS === null ? null : round(info.rawAngleAtS, 1),
      rawRelation: info.rawRelation,
      cluster: null, degRank: null,
    }
  })
  // arcS was read from c.arcS? stepStats corners has i/deg/h1/h2 only -> use A.s
  for (const c of corners) c.arcS = round(A.s[c.i], 3)
  for (const [k, c] of [...corners].sort((a, b) => b.deg - a.deg || a.arcS - b.arcS).entries()) c.degRank = k + 1

  // clusters: consecutive corners in arc-s order whose arc-s gap <= gapM
  const clusters = []
  for (const c of corners) {
    let cl = clusters[clusters.length - 1]
    if (!cl || c.arcS - cl.arcS1 > gapM) { cl = { id: `C${String(clusters.length + 1).padStart(2, '0')}`, cornerIdxs: [], arcS0: c.arcS, arcS1: c.arcS, sourceS0: c.sourceS, sourceS1: c.sourceS } ; clusters.push(cl) }
    cl.cornerIdxs.push(c.idx); cl.arcS1 = c.arcS; cl.sourceS1 = c.sourceS; c.cluster = cl.id
  }
  for (const cl of clusters) {
    const mem = cl.cornerIdxs.map((i) => corners[i - 1])
    cl.count = mem.length; cl.maxDeg = Math.max(...mem.map((c) => c.deg)); cl.maxDegIdx = mem.find((c) => c.deg === cl.maxDeg).idx
    cl.origins = { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0, unknown: 0 }
    cl.rawRelations = { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0, unknown: 0 }
    for (const c of mem) { cl.origins[c.origin] = (cl.origins[c.origin] || 0) + 1; cl.rawRelations[c.rawRelation] = (cl.rawRelations[c.rawRelation] || 0) + 1 }
    cl.seamWindows = [...new Set(mem.flatMap((c) => c.windows))]
  }

  // summary
  const byOrigin = { raw: 0, 'candidate-seam': 0, 'candidate-interior': 0 }
  for (const c of corners) byOrigin[c.origin] = (byOrigin[c.origin] || 0) + 1
  const byRelation = { 'same-as-raw': 0, 'reduced-from-raw': 0, new: 0, unknown: 0 }
  for (const c of corners) byRelation[c.rawRelation] = (byRelation[c.rawRelation] || 0) + 1
  const hist = {}
  for (const t of [threshold, 40, 45, 50, 60, 70, 80]) if (t >= threshold) hist[`>${t}`] = st.corners.filter((c) => c.deg > t).length
  const seamCorners = corners.filter((c) => c.origin === 'candidate-seam')

  const report = {
    schemaVersion: 'b1-g2-corners-1',
    generatedAt: new Date().toISOString(),
    readOnly: true,
    scope: 'B1 G2 residue: single-step heading change >30 deg in the current full-profile (arc-length s), attributed to raw vs candidate windows; read-only audit (task-21)',
    inputs: {
      fullProfile: { path: rel(fullPath), bytes: fullRec.bytes, sha256: fullRec.sha256 },
      decisions: { path: rel(decPath), bytes: decRec.bytes, sha256: decRec.sha256 },
      rawProfile: { path: rel(rawPath), bytes: rawRec.bytes, sha256: rawRec.sha256 },
      sourceMap,
    },
    snapshot: {
      rows: N, sMax: round(A.s[N - 1], 6), lengthM: full.lengthM,
      arcLength: full.arcLength ?? null,
      sourceSMax: sourceOK ? sourceS[N - 1] : null,
    },
    definition: {
      stepAngle: 'angle at row i between horizontal vectors (i-1 -> i) and (i -> i+1); same formula as scripts/audit-after-bypass.mjs badAngles',
      eligibleStep: `hPrev >= hmin && hNext >= hmin (${hmin} m); excludes the 824 zero-length stair-riser repeats and their 90 deg artifacts`,
      thresholdDeg: threshold, hminM: hmin, clusterGapM: gapM,
      origin: 'candidate-seam = row i-1, i or i+1 is inside an active decision window (source-s); candidate-interior = all three strictly inside one window; raw = none; source-s from pre-arc snapshot',
      rawRelation: 'nearest raw-profile corner >threshold within +-3 source-s: same-as-raw (|d|<=0.5 deg) | reduced-from-raw (raw angle higher) | new',
    },
    summary: {
      steps: N - 1,
      hLt1e6: st.hLt1e6, hLtHmin: st.hLtHmin, eligibleSteps: st.eligible,
      overThreshold: corners.length,
      unfilteredOverThreshold: st.unfilteredOver,
      maxStepDeg: round(maxDeg),
      maxStepAt: { i: maxI, arcS: round(A.s[maxI], 3), sourceS: sourceOK ? round(sourceS[maxI], 1) : null },
      byThreshold: hist,
      origin: byOrigin,
      rawRelation: byRelation,
      clusters: clusters.length,
      seamClusters: [...new Set(seamCorners.map((c) => c.cluster))],
      rawProfile: { rows: raw.arrays.s.length, sMax: raw.arrays.s[raw.arrays.s.length - 1], overThreshold: rawCors.length, maxStepDeg: round(rawMax), maxAtSourceS: rawMaxS },
      windowsActive: windows.length,
    },
    clusters,
    corners,
  }

  if (args.prescreen) report.prescreen = prescreen(A, sourceS, threshold, hmin)

  // golden check -----------------------------------------------------------
  const checks = []
  const golden = args.check ? GOLDENS.find((g) => g.fullProfileSha256 === fullRec.sha256) : null
  if (args.check) {
    const ck = (id, ok, expected, actual) => checks.push({ id, ok: !!ok, expected, actual })
    if (golden) {
      ck('snapshot', true, golden.key, golden.key)
      ck('rows', N === golden.rows, golden.rows, N)
      ck('sMax', Math.abs(A.s[N - 1] - golden.sMax) < 1e-6, golden.sMax, A.s[N - 1])
      ck('unfilteredOver30', st.unfilteredOver === golden.unfilteredOver30, golden.unfilteredOver30, st.unfilteredOver)
      ck('hLt1e6', st.hLt1e6 === golden.hLt1e6, golden.hLt1e6, st.hLt1e6)
      ck('hLtHmin', st.hLtHmin === golden.hLtHmin, golden.hLtHmin, st.hLtHmin)
    }
    const G = golden && golden.shared ? golden.shared : GOLDEN_SHARED
    ck('over30', corners.length === G.over30, G.over30, corners.length)
    ck('maxStepDeg', round(maxDeg) === G.maxStepDeg, G.maxStepDeg, round(maxDeg))
    ck('maxStepRow', maxI === G.maxStepRow, G.maxStepRow, maxI)
    ck('maxStepArcS', Math.abs(A.s[maxI] - G.maxStepArcS) < 0.002, G.maxStepArcS, round(A.s[maxI], 3))
    // W23: the source-s mapping was removed (sourceOK=false, sourceS null); the S17 golden records maxStepSourceS: null.
    ck('maxStepSourceS', G.maxStepSourceS === null ? !sourceOK : (sourceOK && Math.abs(sourceS[maxI] - G.maxStepSourceS) < 0.01), G.maxStepSourceS, sourceOK ? round(sourceS[maxI], 1) : null)
    ck('origin.raw', byOrigin.raw === G.origin.raw, G.origin.raw, byOrigin.raw)
    ck('origin.candidate-seam', byOrigin['candidate-seam'] === G.origin['candidate-seam'], G.origin['candidate-seam'], byOrigin['candidate-seam'])
    ck('origin.candidate-interior', byOrigin['candidate-interior'] === G.origin['candidate-interior'], G.origin['candidate-interior'], byOrigin['candidate-interior'])
    ck('rawRelation.same-as-raw', byRelation['same-as-raw'] === G.rawRelation['same-as-raw'], G.rawRelation['same-as-raw'], byRelation['same-as-raw'])
    ck('rawRelation.reduced-from-raw', byRelation['reduced-from-raw'] === G.rawRelation['reduced-from-raw'], G.rawRelation['reduced-from-raw'], byRelation['reduced-from-raw'])
    ck('rawRelation.new', byRelation.new === G.rawRelation.new, G.rawRelation.new, byRelation.new)
    ck('clusters', clusters.length === G.clusters, G.clusters, clusters.length)
    ck('rawProfile.over30', rawCors.length === G.rawOver30, G.rawOver30, rawCors.length)
    ck('rawProfile.maxStepDeg', round(rawMax) === G.rawMaxStepDeg, G.rawMaxStepDeg, round(rawMax))
    ck('rawProfile.maxAtSourceS', rawMaxS === G.rawMaxStepSourceS, G.rawMaxStepSourceS, rawMaxS)
    report.goldenCheck = { snapshot: golden ? golden.key : 'unregistered:' + fullRec.sha256.slice(0, 16), registered: !!golden, passed: checks.filter((c) => c.ok).length, total: checks.length, checks }
    if (!golden) console.error(`note: snapshot sha256 ${fullRec.sha256.slice(0, 16)}... is not registered (${GOLDENS.map((g) => g.key).join(', ')}); checked snapshot-independent invariants only (rows/sMax/counters NOT validated).`)
  }

  if (args.out) {
    writeFileSync(resolve(process.cwd(), args.out), JSON.stringify(report, null, 2) + '\n')
  }

  // output -----------------------------------------------------------------
  if (args.json) { process.stdout.write(JSON.stringify(report, null, 2) + '\n'); return }

  if (args.check) {
    let pass = 0
    for (const c of checks) { if (c.ok) pass++; console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.id}  expected=${JSON.stringify(c.expected)} actual=${JSON.stringify(c.actual)}`) }
    console.log(`golden check: ${pass}/${checks.length} ${pass === checks.length ? 'PASS' : 'FAIL'}  (${report.goldenCheck.snapshot}${report.goldenCheck.registered ? '' : ', UNREGISTERED snapshot: invariants only'})`)
    if (pass !== checks.length) process.exitCode = 1
    return
  }

  const rels = report.summary.rawRelation, orig = report.summary.origin
  console.log('B1 G2 corner audit (read-only)')
  console.log(`full-profile ${report.inputs.fullProfile.sha256.slice(0, 16)}...  rows=${N}  sMax=${round(A.s[N - 1], 3)}` )
  console.log(`definition: threshold >${threshold} deg, hPrev/hNext >= ${hmin} m (eligible steps ${st.eligible})`)
  console.log(`over ${threshold} deg: ${corners.length}   max ${round(maxDeg)} deg @ arc s ${round(A.s[maxI], 3)} (row i=${maxI}${sourceOK ? ', source s ' + round(sourceS[maxI], 1) : ''})`)
  console.log(`unfiltered (incl. zero-length riser artifacts): ${st.unfilteredOver}; h<1e-6 steps=${st.hLt1e6}; h<${hmin} steps=${st.hLtHmin}`)
  console.log(`origin: raw=${orig.raw} candidate-seam=${orig['candidate-seam']} candidate-interior=${orig['candidate-interior']}`)
  console.log(`rawRelation: same-as-raw=${rels['same-as-raw']} reduced-from-raw=${rels['reduced-from-raw']} new=${rels.new}`)
  console.log(`clusters (arc gap >${gapM} m): ${clusters.length}`)
  console.log('')
  console.log('top 15 by degree:  arcS  sourceS  deg  row  origin/window  rawRelation  cluster')
  for (const c of [...corners].sort((a, b) => b.deg - a.deg).slice(0, 15)) {
    console.log(`  ${String(c.arcS).padStart(8)}  ${String(c.sourceS ?? '-').padStart(8)}  ${String(c.deg).padStart(5)}  ${String(c.i).padStart(5)}  ${c.origin}${c.windows.length ? ':' + c.windows.join(',') : ''}  ${c.rawRelation}  ${c.cluster}`)
  }
  console.log('')
  console.log('clusters:  id  arcS-range  n  maxDeg  origins  seam windows')
  for (const cl of clusters) {
    console.log(`  ${cl.id}  ${cl.arcS0}-${cl.arcS1}  n=${cl.count}  max=${cl.maxDeg}  ${JSON.stringify(cl.origins)}  ${cl.seamWindows.join(',') || '-'}`)
  }
  if (report.prescreen) {
    console.log('')
    console.log('pre-screen (in-memory geometric Hermite fillets, NOT applied):')
    for (const f of report.prescreen.fixes) console.log(`  ${f.fid} ${f.tier} ${f.cluster} ${f.fromS}->${f.toS} pull=${f.pull} -> max ${f.postMaxDeg} deg, slope ${f.postMaxSlopeDeg}, dev ${f.maxDeviationM} m`)
    console.log('  combined:', JSON.stringify(report.prescreen.combined))
  }
  console.log('')
  console.log('flags: --json full report | --out <file> | --check golden numbers | --prescreen fillet pre-screen')
}

main()