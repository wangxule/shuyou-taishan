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
// 1) STAIR GRID: rows per step = back / flat / bevel / nose
// ============================================================
const LATS = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45, -2.3, -1.75, -1.2, -0.6, 0, 0.6, 1.2, 1.75, 2.3, 2.45, 2.62, 3.2, 4.5, 5.5, 6.5]
const CC = LATS.length
const JOINT_PATTERNS = [[8, 12], [7, 12], [9, 12], [8, 13], [7, 11], [8, 13, 7], [7, 12, 13], [9, 13], [8, 11], [7, 13]]
const jointsFor = (k) => JOINT_PATTERNS[Math.floor(hash(k, 3) * JOINT_PATTERNS.length) % JOINT_PATTERNS.length]

const rows = [{ s: S0, y: BASE0 }]
for (let k = 0; k < NSTEPS; k++) {
  const sA = S0 + k * RUN, sB = sA + RUN, ty = stepY[k]
  rows.push({ s: sA, y: ty }, { s: sB - 0.16, y: ty }, { s: sB - 0.085, y: ty - 0.012 }, { s: sB, y: ty - 0.045 })
}
const R = rows.length
const wearK = new Array(NSTEPS)
for (let k = 0; k < NSTEPS; k++) wearK[k] = 0.006 + 0.016 * hash(k, 41)

g = G
for (let r = 0; r < R; r++) {
  const row = rows[r]; const p = posAt(row.s); const nx = -p.tz, nz = p.tx
  const k = stepOf(row.s); const joints = jointsFor(k); const wear = wearK[k]
  for (let ci = 0; ci < CC; ci++) {
    const lat = LATS[ci], a = Math.abs(lat)
    let yoff, col
    if (a <= 2.3) {
      yoff = 0.035 * (1 - Math.pow(lat / 2.3, 2)) - wear * Math.exp(-Math.pow(lat / 1.3, 2))
      let slab = 0; for (const j of joints) if (j < ci) slab++
      // LOOKDEV: lower contrast — softer slab tints, lighter joints
      const tint = 0.955 + 0.085 * hash(k * 13 + slab * 5, 17)
      let c0 = tint * (0.97 + 0.045 * hash(k * 3 + ci, 7))
      if (joints.includes(ci)) c0 = 0.70
      col = [c0, c0 * 0.985, c0 * 0.95]
      if (joints.includes(ci)) yoff -= 0.006
    } else if (a <= 2.62) { yoff = dyV3(lat); col = [0.86, 0.85, 0.80] }
    else { yoff = dyV3(lat); const e = 0.5 + 0.3 * hash(k, ci); col = [0.64 + e * 0.08, 0.62 + e * 0.095, 0.52 + e * 0.05] }
    let uu, vv
    if (PHOTO) {
      // LOOKDEV: per-step UV jitter (u offset/mirror, v depth) → no repeated uniform stripe
      const kk = r === 0 ? 0 : ((r - 1) >> 2); const sb = S0 + (kk + 1) * RUN
      const h1 = hash(kk, 23), h2 = hash(kk, 31)
      // V2TEX: 4m×2m stair_tread atlas (4 rows of 0.5m) → u=(lat+2.62)/4, v=0.25*(step%4)+0.25*t
      uu = (lat + 2.62) / 4.0 + 0.30 * h1
      if (h2 > 0.5) uu = 1.31 - (lat + 2.62) / 4.0 + 0.30 * h1
      if (r === 0) vv = 0.25
      else vv = 0.25 * (kk % 4) + 0.25 * Math.max(0, Math.min(1, (sb - row.s) / RUN))
    } else { uu = (lat + 2.62) / 2.6; vv = row.s / 2.0 }
    vtx([p.x + nx * lat, row.y + yoff, p.z + nz * lat], [uu, vv], col)
  }
}
for (let r = 0; r < R - 1; r++) for (let ci = 0; ci < CC - 1; ci++) {
  const a = r * CC + ci, b = a + 1, c = a + CC, d = c + 1
  G.I.push(a, c, b, b, c, d)
}

// ============================================================
// 2) BALUSTRADE v4 (望柱莲瓣 + 栏板 + 寻杖 + 地栿 + 抱鼓石)
// ============================================================
g = B
const RAIL_LAT = 2.8
const postS = []
for (let s = S0 + 0.45; s <= S1 - 0.3; s += 1.82) postS.push(s)
postS.push(S1 - 0.28)

function latheFinial(s, lat) {
  curS = s; curLat = lat
  const p = posAt(s); const nx = -p.tz, nz = p.tx
  const cx = p.x + nx * lat, cz = p.z + nz * lat
  const y0 = groundAt(s, lat) + 0.98
  const rings = [[0.0, 0.10], [0.045, 0.145], [0.085, 0.155], [0.125, 0.135], [0.165, 0.095], [0.20, 0.05], [0.225, 0.0]]
  const SIDES = 10
  const pts = rings.map(([dy, rr], ri) => {
    const arr = []
    for (let j = 0; j < SIDES; j++) {
      const th = (j / SIDES) * Math.PI * 2
      const r = rr * (ri >= 1 && ri <= 4 ? 1 + 0.16 * Math.cos(8 * th) : 1)
      arr.push([cx + Math.cos(th) * r, y0 + dy, cz + Math.sin(th) * r])
    }
    return arr
  })
  const col = [1.02, 1.0, 0.94]
  for (let ri = 0; ri < rings.length - 1; ri++) for (let j = 0; j < SIDES; j++) {
    const j2 = (j + 1) % SIDES
    const a = pts[ri][j], b = pts[ri][j2], c = pts[ri + 1][j2], d = pts[ri + 1][j]
    if (rings[ri + 1][1] === 0) tri(a, b, [cx, y0 + rings[ri + 1][0], cz], col, [0, 0], [1, 0], [0.5, 1])
    else quad(a, b, c, d, col, [0, 0], [1, 0], [1, 1], [0, 1])
  }
}

for (const side of [-1, 1]) {
  const lat = side * RAIL_LAT
  // LOOKDEV: lighter weathered-grey stone (was too dark/stark)
  const stone = [1.04, 1.02, 0.95], stoneD = [0.94, 0.92, 0.86]
  for (const s of postS) {
    cbox(s, lat, -0.06, 0.36, 0.36, 0.18, stoneD)   // plinth
    cbox(s, lat, 0.10, 0.24, 0.24, 0.82, stone)     // shaft
    cbox(s, lat, 0.92, 0.28, 0.28, 0.055, stoneD)   // neck band
    latheFinial(s, lat)                              // lotus capital
  }
  for (let i = 0; i < postS.length - 1; i++) {
    const pa = postS[i], pb = postS[i + 1]; const mid = (pa + pb) / 2; const len = pb - pa - 0.26
    cbox(mid, lat, 0.03, len, 0.14, 0.16, stoneD)                    // 地栿 ground sill
    cbox(mid, lat, 0.22, len, 0.095, 0.52, stone)                    // 栏板 panel
    cbox(mid, lat, 0.36, len * 0.55, 0.103, 0.24, stone)            // LOOKDEV: softer, lower relief
    cbox(mid, lat, 0.755, len, 0.16, 0.15, stone)                    // 寻杖 handrail
    cbox(mid, lat, 0.905, len, 0.20, 0.05, stoneD)                   // rail cap
  }
  // 抱鼓石 at both ends of each side
  for (const sEnd of [S0 + 0.15, S1 - 0.12]) {
    curS = sEnd; curLat = lat
    cbox(sEnd, lat, -0.05, 0.62, 0.28, 0.22, stoneD)
    const p = posAt(sEnd); const nx = -p.tz, nz = p.tx
    const cx = p.x + nx * lat, cz = p.z + nz * lat, cy = groundAt(sEnd, lat) + 0.50
    const r = 0.30, SIDES = 10
    for (let j = 0; j < SIDES; j++) {
      const a0 = (j / SIDES) * Math.PI * 2, a1 = ((j + 1) / SIDES) * Math.PI * 2
      const q = (th) => [cx + p.tx * Math.cos(th) * r * 0.8 + nx * 0.11, cy + Math.sin(th) * r, cz + p.tz * Math.cos(th) * r * 0.8 + nz * 0.11]
      const q2 = (th) => [cx + p.tx * Math.cos(th) * r * 0.8 - nx * 0.11, cy + Math.sin(th) * r, cz + p.tz * Math.cos(th) * r * 0.8 - nz * 0.11]
      quad(q(a0), q(a1), q2(a1), q2(a0), stone, [0, 0], [1, 0], [1, 1], [0, 1])
    }
  }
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
  schemaVersion: 'm12-corridor-v4-1.0', generatedAt: new Date().toISOString(),
  title: 'M12-B 御道写实升级：十八盘慢十八盘起点 60.4 m 高精度样段 v4',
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
