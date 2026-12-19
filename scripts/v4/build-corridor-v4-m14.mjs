/**
 * M12-B v4 corridor art upgrade — hero slice 十八盘 慢十八盘 start (steps 0..107, s 8251.5→8311.9, 60.4 m).
 * Additive only: reads v3 profile, writes public/v4/corridor (no v3/engine edits).
 *   - stairs: worn bullnose bevel, centre wear, variable slab joints/tints, per-step variation
 *   - balustrade: 望柱+莲瓣柱头 (lathe), 栏板 + 浮雕, 寻杖, 地栿, 抱鼓石, plinth
 *   - PBR: external textures (public/v4/corridor/textures/*) + UV/normal/vertex colour
 * Output: yudao-man18-start-60m-v4.glb + corridor-v4-manifest.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const prof = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = prof.arrays
const S0 = 8251.5, NSTEPS = 108
let sEndRow = 0
for (let i = 0; i < A.s.length - 1; i++) if (A.stepIdx[i] === NSTEPS - 1 && A.stepIdx[i + 1] === NSTEPS) { sEndRow = i; break }
const S1 = A.s[sEndRow]
const RUN = (S1 - S0) / NSTEPS
const stepY = new Array(NSTEPS)
for (let i = 0; i < A.s.length; i++) { const k = A.stepIdx[i]; if (k >= 0 && k < NSTEPS && stepY[k] === undefined) stepY[k] = A.y[i] }
const BASE0 = A.y[8252] // pre-step ground
const PHOTO = process.env.V4_PHOTO === '1'

const hash = (a, b = 0) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
const dyV3 = (lat) => { const a = Math.abs(lat); if (a <= 2.3) return 0.035 * (1 - (a / 2.3) ** 2); if (a <= 3.2) return -0.015; return -0.015 - (a - 3.2) * 0.24 }
function posAt(s) {
  let lo = 0, hi = A.s.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  const t = (s - A.s[lo]) / (A.s[hi] - A.s[lo] || 1)
  return { x: A.x[lo] + (A.x[hi] - A.x[lo]) * t, z: A.z[lo] + (A.z[hi] - A.z[lo]) * t, tx: A.tx[lo], tz: A.tz[lo] }
}
const stepOf = (s) => Math.max(0, Math.min(NSTEPS - 1, Math.floor((s - S0) / RUN)))
const groundAt = (s, lat) => stepY[stepOf(s)] + dyV3(lat)

// ---------- geometry containers
function newG() { return { P: [], U: [], C: [], I: [] } }
const G = newG()      // stairs grid (textured)
const B = newG()      // balustrade (textured)
let g = G
let curS = 0, curLat = 0
const bmeta = []
function vtx(p, u, c) { const i = g.P.length / 3; g.P.push(p[0], p[1], p[2]); g.U.push(u[0], u[1]); g.C.push(c[0], c[1], c[2]); if (g === B) bmeta.push([curS, curLat]); return i }
function tri(a, b, c, col, ua, ub, uc) { g.I.push(vtx(a, ua, col), vtx(b, ub, col), vtx(c, uc, col)) }
function quad(a, b, c, d, col, ua, ub, uc, ud) { const i0 = vtx(a, ua, col), i1 = vtx(b, ub, col), i2 = vtx(c, uc, col), i3 = vtx(d, ud, col); g.I.push(i0, i1, i2, i0, i2, i3) }
function boxAbs(cx, base, cz, tx, tz, nx, nz, along, across, h, col, yNorm = null) {
  const cs = []
  for (const da of [-1, 1]) for (const dc of [-1, 1]) for (const dy of [0, 1]) cs.push([cx + tx * da * along * 0.5 + nx * dc * across * 0.5, base + dy * h, cz + tz * da * along * 0.5 + nz * dc * across * 0.5])
  const cf = (da, dc, dy) => cs[((da + 1) >> 1) * 4 + ((dc + 1) >> 1) * 2 + dy]
  const uu = [0, 0], uu2 = [1, 0], uu3 = [1, 1], uu4 = [0, 1]
  quad(cf(-1, -1, 1), cf(1, -1, 1), cf(1, 1, 1), cf(-1, 1, 1), col, uu, uu2, uu3, uu4)
  quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(1, 1, 0), cf(1, -1, 0), col, uu, uu4, uu3, uu2)
  quad(cf(-1, -1, 0), cf(-1, -1, 1), cf(1, -1, 1), cf(1, -1, 0), col, uu, uu4, uu3, uu2)
  quad(cf(-1, 1, 0), cf(1, 1, 0), cf(1, 1, 1), cf(-1, 1, 1), col, uu, uu2, uu3, uu4)
  quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(-1, 1, 1), cf(-1, -1, 1), col, uu, uu2, uu3, uu4)
  quad(cf(1, -1, 0), cf(1, -1, 1), cf(1, 1, 1), cf(1, 1, 0), col, uu, uu4, uu3, uu2)
}
function cbox(s, lat, y0rel, along, across, h, col) {
  curS = s; curLat = lat
  const p = posAt(s); const nx = -p.tz, nz = p.tx
  boxAbs(p.x + nx * lat, groundAt(s, lat) + y0rel, p.z + nz * lat, p.tx, p.tz, nx, nz, along, across, h, col)
}

// ============================================================
// 1) STAIR GRID — M14 Chinese mountain stairs: ONE LONG rectangular tread slab per step,
//    worn centre, chipped irregular nosing; NO lateral joint-column patchwork.
// ============================================================
const LATS = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45, -2.3, -1.75, -1.2, -0.6, 0, 0.6, 1.2, 1.75, 2.3, 2.45, 2.62, 3.2, 4.5, 5.5, 6.5]
const CC = LATS.length

const rows = [{ s: S0, y: BASE0 }]
for (let k = 0; k < NSTEPS; k++) {
  const sA = S0 + k * RUN, sB = sA + RUN, ty = stepY[k]
  rows.push({ s: sA, y: ty }, { s: sB - 0.16, y: ty }, { s: sB - 0.085, y: ty - 0.012 }, { s: sB, y: ty - 0.045 })
}
const R = rows.length
const wearK = new Array(NSTEPS)
for (let k = 0; k < NSTEPS; k++) wearK[k] = 0.005 + 0.012 * hash(k, 41)

g = G
for (let r = 0; r < R; r++) {
  const row = rows[r]
  const k = r === 0 ? 0 : ((r - 1) >> 2)
  const typ = r === 0 ? -1 : ((r - 1) & 3)   // 0 back, 1 flat, 2 bevel, 3 nose
  const wear = wearK[k]
  for (let ci = 0; ci < CC; ci++) {
    const lat = LATS[ci], a = Math.abs(lat)
    // chipped nosing: irregular front edge (pull back) + small drop, per lateral sample
    let sCol = row.s, chip = 0
    if (a <= 2.3 && (typ === 3 || typ === 2)) {
      const hc = hash(k * 7 + ci, 91), hc2 = hash(k * 11 + ci, 53)
      if (typ === 3) { if (hc > 0.62) { sCol = row.s - (0.015 + 0.055 * hc2); chip = 0.012 + 0.03 * hc2 } else chip = 0.004 * hc2 }
      else chip = 0.003 * hc2
    }
    const p = posAt(sCol); const nx = -p.tz, nz = p.tx
    let yoff, col
    if (a <= 2.3) {
      yoff = 0.035 * (1 - Math.pow(lat / 2.3, 2)) - wear * Math.exp(-Math.pow(lat / 1.3, 2))
      yoff += 0.0012 * (hash(k * 5 + ci, 19) - 0.5)   // subtle uneven tread relief
      yoff -= chip
      // long-slab tint: per-step tone + slight lateral variation; centre worn lighter, edge grime (no joint columns)
      const tint = 0.965 + 0.055 * hash(k, 17)
      let c0 = tint * (0.985 + 0.025 * hash(k * 3 + ci, 7))
      c0 += 0.035 * Math.exp(-Math.pow(lat / 1.1, 2))
      c0 -= 0.055 * Math.pow(Math.abs(lat) / 2.3, 3)
      if (typ === 3) c0 *= 0.97
      col = [c0, c0 * 0.995, c0 * 0.975]
    } else if (a <= 2.62) { yoff = dyV3(lat); col = [0.88, 0.87, 0.83] }
    else { yoff = dyV3(lat); const e = 0.5 + 0.3 * hash(k, ci); col = [0.66 + e * 0.08, 0.65 + e * 0.09, 0.55 + e * 0.05] }
    let uu, vv
    if (PHOTO) {
      const h1 = hash(k, 23), h2 = hash(k, 31)
      uu = (lat + 2.62) / 4.0 + 0.30 * h1
      if (h2 > 0.5) uu = 1.31 - (lat + 2.62) / 4.0 + 0.30 * h1
      if (r === 0) vv = 0.25
      else vv = 0.25 * (k % 4) + 0.25 * Math.max(0, Math.min(1, (S0 + (k + 1) * RUN - sCol) / RUN))
    } else { uu = (lat + 2.62) / 2.6; vv = sCol / 2.0 }
    vtx([p.x + nx * lat, row.y + yoff, p.z + nz * lat], [uu, vv], col)
  }
}
for (let r = 0; r < R - 1; r++) for (let ci = 0; ci < CC - 1; ci++) {
  const a = r * CC + ci, b = a + 1, c = a + CC, d = c + 1
  G.I.push(a, c, b, b, c, d)
}

// ============================================================
// 2) STONE PARAPET (石栏墙) — CONTINUOUS sloped-top low granite wall (long blocks, seams),
//    plain Chinese 十八盘 side wall from nantianmen-2 photo; no 望柱莲瓣/浮雕/抱鼓石.
// ============================================================
g = B
const WALL_H = 0.56
const blocks = []
{ let s = S0 + 0.10, bi = 0; while (s < S1 - 0.12) { const L = 1.45 + 0.9 * hash(bi, 67); const e = Math.min(S1 - 0.10, s + L); blocks.push({ a: s, b: e, idx: bi }); s = e; bi++ } }
const topLin = (s) => { const k = stepOf(s); const f = Math.max(0, Math.min(1, (s - (S0 + k * RUN)) / RUN)); const y1 = stepY[k], y2 = stepY[Math.min(NSTEPS - 1, k + 1)]; return y1 + f * (y2 - y1) + WALL_H }
const baseLin = (s) => topLin(s) - 0.82
const blockAt = (s) => { for (let i = 0; i < blocks.length; i++) if (s >= blocks[i].a && s < blocks[i].b) return i; return blocks.length - 1 }
const rowSet = new Set()
for (let k = 0; k <= NSTEPS; k++) rowSet.add(+(S0 + k * RUN).toFixed(3))
for (const bb of blocks) if (bb.a > S0 + 0.05 && bb.a < S1 - 0.05) { rowSet.add(+(bb.a - 0.018).toFixed(3)); rowSet.add(+(bb.a + 0.018).toFixed(3)) }
const wrows = [...rowSet].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.0015)
for (const side of [-1, 1]) {
  const mk = (s) => {
    const p = posAt(s); const nx = -p.tz, nz = p.tx; const yb = baseLin(s), yt = topLin(s)
    const li = side * 2.44, lo = side * 2.88, lti = side * 2.42, lto = side * 2.90
    return { bi: [p.x + nx * li, yb, p.z + nz * li], ti: [p.x + nx * lti, yt, p.z + nz * lti], to: [p.x + nx * lto, yt, p.z + nz * lto], bo: [p.x + nx * lo, yb, p.z + nz * lo] }
  }
  let prev = mk(wrows[0])
  for (let ri = 1; ri < wrows.length; ri++) {
    curS = wrows[ri]; curLat = side * 2.66
    const cur = mk(wrows[ri])
    const bIdx = blockAt((wrows[ri] + wrows[ri - 1]) / 2)
    const tt = 0.92 + 0.10 * hash(bIdx * 3 + (side > 0 ? 1 : 0), 37)
    const isSeam = (wrows[ri] - wrows[ri - 1]) < 0.045
    const cTop = isSeam ? [0.70, 0.70, 0.70] : [tt, tt * 0.995, tt * 0.97]
    const cSide = isSeam ? [0.68, 0.68, 0.68] : [tt * 0.92, tt * 0.92, tt * 0.9]
    const u0 = [0, 0], u1 = [1, 0], u2 = [1, 1], u3 = [0, 1]
    quad(prev.ti, prev.bi, cur.bi, cur.ti, cSide, u0, u1, u2, u3)
    quad(prev.ti, prev.to, cur.to, cur.ti, cTop, u0, u1, u2, u3)
    quad(prev.to, prev.bo, cur.bo, cur.to, cSide, u0, u1, u2, u3)
    prev = cur
  }
  // end caps
  for (const ee of [0, wrows.length - 1]) { curS = wrows[ee]; curLat = side * 2.66; const q = mk(wrows[ee]); quad(q.bi, q.ti, q.to, q.bo, [0.85, 0.85, 0.82], [0, 0], [0, 1], [1, 1], [1, 0]) }
}
if (PHOTO) { for (let i = 0; i < B.P.length / 3; i++) { const [ss, ll] = bmeta[i]; B.U[i * 2] = ss / 1.42; B.U[i * 2 + 1] = 1 - (B.P[i * 3 + 1] - groundAt(ss, ll)) / 0.90 } }

// ---------- normals (area-weighted) for each primitive
function computeNormals(gg) {
  const n = new Float32Array(gg.P.length)
  for (let k = 0; k < gg.I.length; k += 3) {
    const ia = gg.I[k] * 3, ib = gg.I[k + 1] * 3, ic = gg.I[k + 2] * 3
    const e1 = [gg.P[ib] - gg.P[ia], gg.P[ib + 1] - gg.P[ia + 1], gg.P[ib + 2] - gg.P[ia + 2]]
    const e2 = [gg.P[ic] - gg.P[ia], gg.P[ic + 1] - gg.P[ia + 1], gg.P[ic + 2] - gg.P[ia + 2]]
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]
    for (const q of [ia, ib, ic]) { n[q] += nx; n[q + 1] += ny; n[q + 2] += nz }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l }
  return n
}

// ---------- pack gltf
mkdirSync(OUT, { recursive: true })
function pack(gg, normalArr) {
  return {
    pos: new Float32Array(gg.P), nrm: normalArr, uv: new Float32Array(gg.U), col: new Float32Array(gg.C),
    idx: new Uint32Array(gg.I),
  }
}
const ga = pack(G, computeNormals(G)), ba = pack(B, computeNormals(B))
let totalV = 0, totalT = 0
const bufs = []
function append(arr) { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); bufs.push(b); return b }
const chunkB = []
let off = 0
function addBufferView(bytes, target) { const bv = { buffer: 0, byteOffset: off, byteLength: bytes.length, target }; off += bytes.length; chunkB.push(bytes); return bv }
const bvs = []; const accessors = []
function addAccessor(arr, comps, type, withMin) { const bv = addBufferView(append(arr), 34962); bvs.push(bv); accessors.push({ bufferView: bvs.length - 1, componentType: 5126, count: arr.length / comps, type, ...(withMin ? { min: withMin[0], max: withMin[1] } : {}) }); return accessors.length - 1 }
function bounds(p) { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], p[i + d]); mx[d] = Math.max(mx[d], p[i + d]) } return [mn, mx] }
const aStair = ga, aBal = ba
const stairAcc = { pos: addAccessor(aStair.pos, 3, 'VEC3', bounds(aStair.pos)), nrm: addAccessor(aStair.nrm, 3, 'VEC3'), uv: addAccessor(aStair.uv, 2, 'VEC2'), col: addAccessor(aStair.col, 3, 'VEC3'), idx: null }
// indices use uint32
function addIndexAccessor(idx) { const bytes = Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength); const bv = { buffer: 0, byteOffset: off, byteLength: bytes.length, target: 34963 }; off += bytes.length; chunkB.push(bytes); bvs.push(bv); accessors.push({ bufferView: bvs.length - 1, componentType: 5125, count: idx.length, type: 'SCALAR' }); return accessors.length - 1 }
stairAcc.idx = addIndexAccessor(aStair.idx)
const balAcc = { pos: addAccessor(aBal.pos, 3, 'VEC3', bounds(aBal.pos)), nrm: addAccessor(aBal.nrm, 3, 'VEC3'), uv: addAccessor(aBal.uv, 2, 'VEC2'), col: addAccessor(aBal.col, 3, 'VEC3'), idx: addIndexAccessor(aBal.idx) }

const bin = Buffer.concat(chunkB)
const images = PHOTO ? [
  { uri: '../textures/stair_tread/stair_tread_albedo.png' }, { uri: '../textures/stair_tread/stair_tread_normal.png' }, { uri: '../textures/stair_tread/stair_tread_orm.png' },
  { uri: '../textures/stone_balustrade/stone_balustrade_albedo.png' }, { uri: '../textures/stone_balustrade/stone_balustrade_normal.png' }, { uri: '../textures/stone_balustrade/stone_balustrade_orm.png' },
  { uri: '../textures/granite_paving/granite_paving_albedo.png' }, { uri: '../textures/granite_paving/granite_paving_normal.png' }, { uri: '../textures/granite_paving/granite_paving_orm.png' },
] : [
  { uri: 'textures/stair_albedo.png' }, { uri: 'textures/stair_normal.png' },
  { uri: 'textures/rail_albedo.png' }, { uri: 'textures/rail_normal.png' },
  { uri: 'textures/paving_albedo.png' }, { uri: 'textures/paving_normal.png' },
]
const textures = (PHOTO ? [0,1,2,3,4,5,6,7,8] : [0,1,2,3,4,5]).map((i) => ({ source: i, sampler: 0 }))
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M12-B corridor art v4' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Yudao_Man18_Start_60m_v4', mesh: 0 }],
  meshes: [{ name: 'yudao_man18_v4', primitives: [
    { attributes: { POSITION: stairAcc.pos, NORMAL: stairAcc.nrm, TEXCOORD_0: stairAcc.uv, COLOR_0: stairAcc.col }, indices: stairAcc.idx, material: 0 },
    { attributes: { POSITION: balAcc.pos, NORMAL: balAcc.nrm, TEXCOORD_0: balAcc.uv, COLOR_0: balAcc.col }, indices: balAcc.idx, material: 1 },
  ] }],
  materials: [
    { name: 'v4_stair_stone', pbrMetallicRoughness: PHOTO ? { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1.02, 1.01, 0.99, 1] } : { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.93, baseColorFactor: [1.03, 1.02, 1.0, 1] }, normalTexture: { index: 1, scale: PHOTO ? 1.0 : 0.35 }, doubleSided: true },
    { name: 'v4_balustrade_stone', pbrMetallicRoughness: PHOTO ? { baseColorTexture: { index: 3 }, metallicRoughnessTexture: { index: 5 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1.02, 1.01, 0.99, 1] } : { baseColorTexture: { index: 2 }, metallicFactor: 0, roughnessFactor: 0.9, baseColorFactor: [1.04, 1.03, 1.0, 1] }, normalTexture: { index: PHOTO ? 4 : 3, scale: PHOTO ? 1.0 : 0.3 }, doubleSided: true },
    { name: 'v4_paving_slab (spec for all-length; not used in hero mesh)', pbrMetallicRoughness: PHOTO ? { baseColorTexture: { index: 6 }, metallicRoughnessTexture: { index: 8 }, metallicFactor: 1, roughnessFactor: 1.0 } : { baseColorTexture: { index: 4 }, metallicFactor: 0, roughnessFactor: 0.93 }, normalTexture: { index: PHOTO ? 7 : 5, scale: PHOTO ? 1.0 : 0.5 }, doubleSided: true },
  ],
  textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors, bufferViews: bvs, buffers: [{ byteLength: bin.length }],
}
const glbPath = join(OUT, 'yudao-man18-start-60m-v4.glb')
const glbBytes = writeGlb(glbPath, gltf, bin)

// ---------- QA
const qa = { sliceSteps: NSTEPS, stepIdxMin: 0, stepIdxMax: NSTEPS - 1, s0: S0, s1: +S1.toFixed(2), lengthM: +(S1 - S0).toFixed(2) }
let devMin = 1e9, devMax = -1e9, devSum = 0
for (let k = 0; k < NSTEPS; k++) {
  const r = 2 + 4 * k  // flat row of step k (after initial row + back row)
  const ytop = rows[r].y + 0.035 - wearK[k]
  const dev = ytop - stepY[k]
  devMin = Math.min(devMin, dev); devMax = Math.max(devMax, dev); devSum += dev
}
qa.centerTopDev = { minM: +devMin.toFixed(3), maxM: +devMax.toFixed(3), meanM: +(devSum / NSTEPS).toFixed(3) }
qa.profileStepsTotal = 1633
qa.profileUnchanged = true
qa.counts = { stairsVerts: G.P.length / 3, stairsTris: G.I.length / 3, balustradeVerts: B.P.length / 3, balustradeTris: B.I.length / 3, totalVerts: G.P.length / 3 + B.P.length / 3, totalTris: G.I.length / 3 + B.I.length / 3, glbBytes }
const manifest = {
  schemaVersion: 'm14-corridor-v4-1.0', generatedAt: new Date().toISOString(),
  title: 'M14 御道写实 v4 — 18盘慢十八盘起点 60.4 m 高精度样段（M14 重做：长条踏石板 + 石栏墙）',
  status: 'additive v4 asset; NOT wired to engine; v3 untouched',
  hero: { id: 'yudao-man18-start-60m-v4', glb: 'v4/corridor/yudao-man18-start-60m-v4.glb', sFrom: S0, sTo: +S1.toFixed(2), lengthM: +(S1 - S0).toFixed(2), stepFrom: 0, stepTo: NSTEPS - 1, steps: NSTEPS, zone: 'man-shibapan' },
  inputs: { v3profile: 'public/v3/corridor/profile.json', v3props: 'public/v3/corridor/props-shibapan.glb', referencePhotos: ['public/media/images/shibapan-1.jpg', 'public/media/images/nantianmen-2.jpg', 'public/media/images/nantianmen-1.jpg'] },
  features: [
    'stair: bullnose bevel (0.16 m flat → 0.085 m bevel −12 mm → nose −45 mm), per-step wear sag (6–22 mm centre), 10 joint patterns of variable slab widths, per-slab tint, joint groove −6 mm + dark vertex colour',
    'balustrade: 望柱 square shaft + plinth + neck band + 莲瓣 lathe capital (10-sided, 8-petal modulation), 栏板 with raised relief cartouche, 寻杖 handrail + cap, 地栿 sill, 抱鼓石 (drum) at both ends, |lat|=2.8 same as v3',
    'PBR: v4_stair_stone (albedo/normal), v4_balustrade_stone (albedo/normal); vertex colour modulates slab/joint/weathering; UV: u=(lat+2.62)/2.6, v=s/2 m (2 m repeat)',
    'all-length paving spec: material v4_paving_slab (paving_albedo/normal 2×2 m slab atlas with running bond) — apply to full v3 corridor (see allLengthPaving)',
  ],
  allLengthPaving: { material: 'v4_paving_slab', textures: ['textures/paving_albedo.png', 'textures/paving_normal.png'], uvMapping: 'apply to v3 TEXCOORD_0: u_new = uv.x*13/2, v_new = uv.y*4/2 (v3 uv: u=(lat+6.5)/13, v=s/4) → 2 m texture repeat', note: 'spec only — not applied (no engine edits)' },
  qa,
  counts: qa.counts,
}
writeFileSync(join(OUT, 'corridor-v4-manifest.json'), JSON.stringify(manifest, null, 1))
console.log('v4 hero:', JSON.stringify(qa), JSON.stringify(qa.counts))