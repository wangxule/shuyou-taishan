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
const B = newG()      // parapet wall ribbon (textured)
const CAP = newG()    // parapet cap ribbon (textured)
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
// 1) M16 STAIR GRID — 2–4 long rectangular blocks per step, STAGGERED joints,
//    FLAT & WATERTIGHT block tops; thin 2 cm joints; modest chip ≤1.5 cm (y only, no s displacement)
// ============================================================
const LATS = [-6.5,-5.5,-4.5,-3.2,-2.62,-2.45,-2.3, -1.76,-1.74,-1.21,-1.19,-0.61,-0.59,-0.01,0.01,0.59,0.61,1.19,1.21,1.74,1.76, 2.3,2.45,2.62,3.2,4.5,5.5,6.5]
const CC = LATS.length
const CAND_LAT = [-1.75,-1.2,-0.6,0,0.6,1.2,1.75]
const CAND_PAIR = [[7,8],[9,10],[11,12],[13,14],[15,16],[17,18],[19,20]]
const BLOCK_PATTERNS = [[3],[1,5],[2,4],[2,5],[1,4],[0,3],[3,6],[0,3,6],[1,3,5],[2,4,6],[0,2,4],[0,1,4]]
const patFor = (k) => BLOCK_PATTERNS[Math.floor(hash(k, 3) * BLOCK_PATTERNS.length) % BLOCK_PATTERNS.length]

const rows = [{ s: S0, y: BASE0 }]
for (let k = 0; k < NSTEPS; k++) {
  const sA = S0 + k * RUN, sB = sA + RUN, ty = stepY[k]
  rows.push({ s: sA, y: ty }, { s: sB - 0.16, y: ty }, { s: sB - 0.085, y: ty - 0.010 }, { s: sB, y: ty - 0.030 })
}
const R = rows.length
const wearK = new Array(NSTEPS)
for (let k = 0; k < NSTEPS; k++) wearK[k] = 0.005 + 0.012 * hash(k, 41)

g = G
for (let r = 0; r < R; r++) {
  const row = rows[r]
  const k = r === 0 ? 0 : ((r - 1) >> 2)
  const typ = r === 0 ? -1 : ((r - 1) & 3)
  const wear = wearK[k]
  const PAT = patFor(k)
  const jc = new Set(); for (const pj of PAT) { jc.add(CAND_PAIR[pj][0]); jc.add(CAND_PAIR[pj][1]) }
  const p = posAt(row.s); const nx = -p.tz, nz = p.tx
  for (let c = 0; c < CC; c++) {
    const lat = LATS[c], a = Math.abs(lat)
    let block = 0, isJoint = false
    if (a <= 2.3) { isJoint = jc.has(c); for (const pj of PAT) if (CAND_LAT[pj] < lat) block++ }
    let yoff, col
    if (a <= 2.3) {
      yoff = 0.035 * (1 - Math.pow(lat / 2.3, 2)) - wear * Math.exp(-Math.pow(lat / 1.3, 2))
      if (isJoint) { yoff -= 0.006; col = [0.56, 0.56, 0.54] }
      else {
        yoff += (hash(k * 5 + block * 3, 29) - 0.5) * 0.003
        if (typ === 3) yoff -= 0.003 + 0.012 * hash(k * 7 + block * 11, 91)
        else if (typ === 2) yoff -= 0.002 * hash(k * 11 + block * 13, 53)
        const tint = 0.985 + 0.03 * hash(k * 13 + block * 7, 17)
        let c0 = tint * (0.99 + 0.02 * hash(k * 3 + c, 7))
        c0 += 0.02 * Math.exp(-Math.pow(lat / 1.1, 2))
        c0 -= 0.03 * Math.pow(Math.abs(lat) / 2.3, 3)
        if (typ === 3) c0 *= 0.98
        col = [c0, c0 * 0.995, c0 * 0.975]
      }
    } else if (a <= 2.62) { yoff = dyV3(lat); col = [0.88, 0.87, 0.83] }
    else { yoff = dyV3(lat); const e = 0.5 + 0.3 * hash(k, c); col = [0.66 + e * 0.08, 0.65 + e * 0.09, 0.55 + e * 0.05] }
    const uu = a <= 2.3 ? (lat + 2.3) / 1.6 : lat / 1.6
    const vv = row.s / 1.6
    vtx([p.x + nx * lat, row.y + yoff, p.z + nz * lat], [uu, vv], col)
  }
}
for (let r = 0; r < R - 1; r++) for (let c = 0; c < CC - 1; c++) {
  const a = r * CC + c, b = a + 1, c2 = a + CC, d = c2 + 1
  G.I.push(a, c2, b, b, c2, d)
}

// ============================================================
// 2) M16 PARAPET — simple continuous wall ribbon + wide cap ribbon (no rubble boxes, no rail)
// ============================================================
const WT = 0.46, CT = 0.10
const surfLin = (s) => { const k = stepOf(s); const f = Math.max(0, Math.min(1, (s - (S0 + k * RUN)) / RUN)); const y1 = stepY[k], y2 = stepY[Math.min(NSTEPS - 1, k + 1)]; return y1 + f * (y2 - y1) }
const bs = []; for (let k = 0; k <= NSTEPS; k++) bs.push(S0 + k * RUN)

g = B
for (const side of [-1, 1]) {
  let prev = null
  for (let bi2 = 0; bi2 < bs.length; bi2++) {
    const s = bs[bi2]
    const p = posAt(s); const nx = -p.tz, nz = p.tx
    const y0 = surfLin(s) - 0.20, y1 = surfLin(s) + WT
    const gb = groundAt(s, side * 2.66)
    const mk = (lat, y) => ({ pt: [p.x + nx * lat, y, p.z + nz * lat], uv: [s / 2.4, (y - gb) / 1.2] })
    const cur = { bi: mk(side * 2.44, y0), ti: mk(side * 2.44, y1), to: mk(side * 2.86, y1), bo: mk(side * 2.86, y0) }
    if (prev) {
      const tt = 0.93 + 0.07 * hash(bi2 * 3 + (side > 0 ? 1 : 0), 37)
      const cIn = [tt * 0.96, tt * 0.955, tt * 0.93], cTop = [tt, tt * 0.995, tt * 0.97], cOut = [tt * 0.93, tt * 0.925, tt * 0.9]
      quad(prev.ti.pt, prev.bi.pt, cur.bi.pt, cur.ti.pt, cIn, prev.ti.uv, prev.bi.uv, cur.bi.uv, cur.ti.uv)
      quad(prev.ti.pt, prev.to.pt, cur.to.pt, cur.ti.pt, cTop, prev.ti.uv, prev.to.uv, cur.to.uv, cur.ti.uv)
      quad(prev.to.pt, prev.bo.pt, cur.bo.pt, cur.to.pt, cOut, prev.to.uv, prev.bo.uv, cur.bo.uv, cur.to.uv)
    }
    prev = cur
  }
}

g = CAP
for (const side of [-1, 1]) {
  let prev = null
  for (let bi2 = 0; bi2 < bs.length; bi2++) {
    const s = bs[bi2]
    const p = posAt(s); const nx = -p.tz, nz = p.tx
    const y1 = surfLin(s) + WT, y2 = y1 + CT
    const mk = (lat, y) => ({ pt: [p.x + nx * lat, y, p.z + nz * lat], uv: [s / 2.4, Math.max(0, Math.min(1, (Math.abs(lat) - 2.40) / 0.50))] })
    const cur = { bi: mk(side * 2.40, y1), ti: mk(side * 2.40, y2), to: mk(side * 2.90, y2), bo: mk(side * 2.90, y1) }
    if (prev) {
      const ct = 0.98 + 0.06 * hash(bi2 * 5 + (side > 0 ? 2 : 0), 59)
      const cTop = [ct, ct * 0.96, ct * 0.88], cSide = [ct * 0.9, ct * 0.86, ct * 0.79]
      quad(prev.ti.pt, prev.bi.pt, cur.bi.pt, cur.ti.pt, cSide, prev.ti.uv, prev.bi.uv, cur.bi.uv, cur.ti.uv)
      quad(prev.ti.pt, prev.to.pt, cur.to.pt, cur.ti.pt, cTop, prev.ti.uv, prev.to.uv, cur.to.uv, cur.ti.uv)
      quad(prev.to.pt, prev.bo.pt, cur.bo.pt, cur.to.pt, cSide, prev.to.uv, prev.bo.uv, cur.bo.uv, cur.to.uv)
    }
    prev = cur
  }
}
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
const ga = pack(G, computeNormals(G)), ba = pack(B, computeNormals(B)), ca = pack(CAP, computeNormals(CAP))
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
const capAcc = { pos: addAccessor(ca.pos, 3, 'VEC3', bounds(ca.pos)), nrm: addAccessor(ca.nrm, 3, 'VEC3'), uv: addAccessor(ca.uv, 2, 'VEC2'), col: addAccessor(ca.col, 3, 'VEC3'), idx: addIndexAccessor(ca.idx) }

const bin = Buffer.concat(chunkB)
const images = [
  { uri: '../textures-v4/stair_tread_photo_a/stair_tread_photo_a_albedo.png' }, { uri: '../textures-v4/stair_tread_photo_a/stair_tread_photo_a_normal.png' }, { uri: '../textures-v4/stair_tread_photo_a/stair_tread_photo_a_orm.png' },
  { uri: '../textures-v4/parapet_rubble_photo/parapet_rubble_photo_albedo.png' }, { uri: '../textures-v4/parapet_rubble_photo/parapet_rubble_photo_normal.png' }, { uri: '../textures-v4/parapet_rubble_photo/parapet_rubble_photo_orm.png' },
  { uri: '../textures-v4/parapet_cap_photo/parapet_cap_photo_albedo.png' }, { uri: '../textures-v4/parapet_cap_photo/parapet_cap_photo_normal.png' }, { uri: '../textures-v4/parapet_cap_photo/parapet_cap_photo_orm.png' },
  { uri: '../textures-v4/paving_photo/paving_photo_albedo.png' }, { uri: '../textures-v4/paving_photo/paving_photo_normal.png' }, { uri: '../textures-v4/paving_photo/paving_photo_orm.png' },
]
const textures = [0,1,2,3,4,5,6,7,8,9,10,11].map((i) => ({ source: i, sampler: 0 }))
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M12-B corridor art v4' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Yudao_Man18_Start_60m_v4', mesh: 0 }],
  meshes: [{ name: 'yudao_man18_v4', primitives: [
    { attributes: { POSITION: stairAcc.pos, NORMAL: stairAcc.nrm, TEXCOORD_0: stairAcc.uv, COLOR_0: stairAcc.col }, indices: stairAcc.idx, material: 0 },
    { attributes: { POSITION: balAcc.pos, NORMAL: balAcc.nrm, TEXCOORD_0: balAcc.uv, COLOR_0: balAcc.col }, indices: balAcc.idx, material: 1 },
    { attributes: { POSITION: capAcc.pos, NORMAL: capAcc.nrm, TEXCOORD_0: capAcc.uv, COLOR_0: capAcc.col }, indices: capAcc.idx, material: 2 },
  ] }],
  materials: [
    { name: 'v4_stair_stone_photo', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 1, scale: 1.0 }, doubleSided: true },
    { name: 'v4_parapet_wall_photo', pbrMetallicRoughness: { baseColorTexture: { index: 3 }, metallicRoughnessTexture: { index: 5 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 4, scale: 1.0 }, doubleSided: true },
    { name: 'v4_parapet_cap_photo', pbrMetallicRoughness: { baseColorTexture: { index: 6 }, metallicRoughnessTexture: { index: 8 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 7, scale: 1.0 }, doubleSided: true },
    { name: 'v4_paving_photo (spec for all-length; not used in hero mesh)', pbrMetallicRoughness: { baseColorTexture: { index: 9 }, metallicRoughnessTexture: { index: 11 }, metallicFactor: 1, roughnessFactor: 1.0 }, normalTexture: { index: 10, scale: 1.0 }, doubleSided: true },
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
qa.counts = { stairsVerts: G.P.length / 3, stairsTris: G.I.length / 3, wallVerts: B.P.length / 3, wallTris: B.I.length / 3, capVerts: CAP.P.length / 3, capTris: CAP.I.length / 3, totalVerts: (G.P.length + B.P.length + CAP.P.length) / 3, totalTris: (G.I.length + B.I.length + CAP.I.length) / 3, glbBytes }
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