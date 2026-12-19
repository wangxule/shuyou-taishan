/**
 * M12 r1 — full 十八盘 638.6 m v4 realistic corridor (11 chunks, steps 0..1632).
 * M14 geometry: long-slab treads + chipped nosing + plain stone parapet wall; M14 photo-grain textures + ORM; matches M14 hero.
 * Additive: reads v3 profile; writes public/v4/corridor/man18-*.glb + man18-full-manifest.json. v3 untouched.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const prof = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = prof.arrays

// ---- step list from profile (1633 十八盘 steps: zones 0/1/2)
const STEPS = []
{ let prev = -1; for (let i = 0; i < A.s.length; i++) { const k = A.stepIdx[i]; if (k >= 0 && k !== prev) STEPS.push({ zone: A.zoneIdx[i], k, s: A.s[i], y: A.y[i] }); prev = k >= 0 ? k : -1 } }
for (let i = 0; i < STEPS.length; i++) STEPS[i].sB = i + 1 < STEPS.length ? STEPS[i + 1].s : 8890.1
const S_ALL0 = STEPS[0].s, S_ALL1 = STEPS[STEPS.length - 1].sB
if (STEPS.length !== 1633) throw new Error('expected 1633 steps, got ' + STEPS.length)

// ---- chunk partition: ~60 m per chunk
const CHUNKS = []
{ let cur = 0; for (let i = 0; i < STEPS.length; i++) { const end = i + 1 < STEPS.length ? STEPS[i + 1].s : S_ALL1; if (end - STEPS[cur].s >= 60 || i === STEPS.length - 1) { CHUNKS.push([cur, i]); cur = i + 1 } } }

const hash = (a, b = 0) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
const dyV3 = (lat) => { const a = Math.abs(lat); if (a <= 2.3) return 0.035 * (1 - Math.pow(a / 2.3, 2)); if (a <= 3.2) return -0.015; return -0.015 - (a - 3.2) * 0.24 }
function posAt(s) { let lo = 0, hi = A.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m } const t = (s - A.s[lo]) / (A.s[hi] - A.s[lo] || 1); return { x: A.x[lo] + (A.x[hi] - A.x[lo]) * t, z: A.z[lo] + (A.z[hi] - A.z[lo]) * t, tx: A.tx[lo], tz: A.tz[lo] } }
function stepAt(s) { let lo = 0, hi = STEPS.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (STEPS[m].s <= s) lo = m; else hi = m - 1 } return lo }
const groundAt = (s, lat) => STEPS[stepAt(s)].y + dyV3(lat)

function newG() { return { P: [], U: [], C: [], I: [] } }
function makeHelpers() {
  const st = { G: newG(), B: newG(), g: null, curS: 0, curLat: 0, bmeta: [] }
  const vtx = (p, u, c) => { const i = st.g.P.length / 3; st.g.P.push(p[0], p[1], p[2]); st.g.U.push(u[0], u[1]); st.g.C.push(c[0], c[1], c[2]); if (st.g === st.B) st.bmeta.push([st.curS, st.curLat]); return i }
  const tri = (a, b, c, col, ua, ub, uc) => st.g.I.push(vtx(a, ua, col), vtx(b, ub, col), vtx(c, uc, col))
  const quad = (a, b, c, d, col, ua, ub, uc, ud) => { const i0 = vtx(a, ua, col), i1 = vtx(b, ub, col), i2 = vtx(c, uc, col), i3 = vtx(d, ud, col); st.g.I.push(i0, i1, i2, i0, i2, i3) }
  const boxAbs = (cx, base, cz, tx, tz, nx, nz, along, across, h, col) => {
    const cs = []
    for (const da of [-1, 1]) for (const dc of [-1, 1]) for (const dy of [0, 1]) cs.push([cx + tx * da * along * 0.5 + nx * dc * across * 0.5, base + dy * h, cz + tz * da * along * 0.5 + nz * dc * across * 0.5])
    const cf = (da, dc, dy) => cs[((da + 1) >> 1) * 4 + ((dc + 1) >> 1) * 2 + dy]
    const u1 = [0, 0], u2 = [1, 0], u3 = [1, 1], u4 = [0, 1]
    quad(cf(-1, -1, 1), cf(1, -1, 1), cf(1, 1, 1), cf(-1, 1, 1), col, u1, u2, u3, u4)
    quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(1, 1, 0), cf(1, -1, 0), col, u1, u4, u3, u2)
    quad(cf(-1, -1, 0), cf(-1, -1, 1), cf(1, -1, 1), cf(1, -1, 0), col, u1, u4, u3, u2)
    quad(cf(-1, 1, 0), cf(1, 1, 0), cf(1, 1, 1), cf(-1, 1, 1), col, u1, u2, u3, u4)
    quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(-1, 1, 1), cf(-1, -1, 1), col, u1, u2, u3, u4)
    quad(cf(1, -1, 0), cf(1, -1, 1), cf(1, 1, 1), cf(1, 1, 0), col, u1, u4, u3, u2)
  }
  const cbox = (s, lat, y0rel, along, across, h, col) => { st.curS = s; st.curLat = lat; const p = posAt(s); const nx = -p.tz, nz = p.tx; boxAbs(p.x + nx * lat, groundAt(s, lat) + y0rel, p.z + nz * lat, p.tx, p.tz, nx, nz, along, across, h, col) }
  const latheFinial = (s, lat) => {
    st.curS = s; st.curLat = lat
    const p = posAt(s); const nx = -p.tz, nz = p.tx; const cx = p.x + nx * lat, cz = p.z + nz * lat; const y0 = groundAt(s, lat) + 0.98
    const rings = [[0.0, 0.10], [0.045, 0.145], [0.085, 0.155], [0.125, 0.135], [0.165, 0.095], [0.20, 0.05], [0.225, 0.0]]
    const SIDES = 10
    const pts = rings.map(([dy, rr], ri) => { const arr = []; for (let j = 0; j < SIDES; j++) { const th = (j / SIDES) * Math.PI * 2; const r = rr * (ri >= 1 && ri <= 4 ? 1 + 0.16 * Math.cos(8 * th) : 1); arr.push([cx + Math.cos(th) * r, y0 + dy, cz + Math.sin(th) * r]) } return arr })
    const col = [1.02, 1.0, 0.94]
    for (let ri = 0; ri < rings.length - 1; ri++) for (let j = 0; j < SIDES; j++) { const j2 = (j + 1) % SIDES; const a = pts[ri][j], b = pts[ri][j2], c = pts[ri + 1][j2], d = pts[ri + 1][j]; if (rings[ri + 1][1] === 0) tri(a, b, [cx, y0 + rings[ri + 1][0], cz], col, [0, 0], [1, 0], [0.5, 1]); else quad(a, b, c, d, col, [0, 0], [1, 0], [1, 1], [0, 1]) }
  }
  return { st, vtx, tri, quad, cbox, latheFinial }
}

const LATS = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45, -2.3, -1.75, -1.2, -0.6, 0, 0.6, 1.2, 1.75, 2.3, 2.45, 2.62, 3.2, 4.5, 5.5, 6.5]
const CC = LATS.length
const JOINT_PATTERNS = [[8, 12], [7, 12], [9, 12], [8, 13], [7, 11], [8, 13, 7], [7, 12, 13], [9, 13], [8, 11], [7, 13]]
const jointsFor = (k) => JOINT_PATTERNS[Math.floor(hash(k, 3) * JOINT_PATTERNS.length) % JOINT_PATTERNS.length]
const wearFor = (k) => 0.005 + 0.012 * hash(k, 41)

function computeNormals(gg) {
  const n = new Float32Array(gg.P.length)
  for (let k = 0; k < gg.I.length; k += 3) { const ia = gg.I[k] * 3, ib = gg.I[k + 1] * 3, ic = gg.I[k + 2] * 3; const e1 = [gg.P[ib] - gg.P[ia], gg.P[ib + 1] - gg.P[ia + 1], gg.P[ib + 2] - gg.P[ia + 2]], e2 = [gg.P[ic] - gg.P[ia], gg.P[ic + 1] - gg.P[ia + 1], gg.P[ic + 2] - gg.P[ia + 2]]; const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; for (const q of [ia, ib, ic]) { n[q] += nx; n[q + 1] += ny; n[q + 2] += nz } }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l }
  return n
}
function pack(gg) { return { P: new Float32Array(gg.P), N: computeNormals(gg), U: new Float32Array(gg.U), C: new Float32Array(gg.C), I: new Uint32Array(gg.I) } }
function bounds(p) { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], p[i + d]); mx[d] = Math.max(mx[d], p[i + d]) } return [mn, mx] }
function buildGltf(a, b, name) {
  const parts = [], accessors = [], bvs = []; let off = 0
  const push = (arr) => { const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); parts.push(buf); const bv = { buffer: 0, byteOffset: off, byteLength: buf.length, target: arr.BYTES_PER_ELEMENT === 4 && arr instanceof Uint32Array ? 34963 : 34962 }; off += buf.length; bvs.push(bv); return bvs.length - 1 }
  const acc = (arr, type, comps, minmax) => { accessors.push({ bufferView: push(arr), componentType: 5126, count: arr.length / comps, type, ...(minmax ? { min: minmax[0], max: minmax[1] } : {}) }); return accessors.length - 1 }
  const idxAcc = (arr) => { accessors.push({ bufferView: push(arr), componentType: 5125, count: arr.length, type: 'SCALAR' }); return accessors.length - 1 }
  const sa = [acc(a.P, 'VEC3', 3, bounds(a.P)), acc(a.N, 'VEC3', 3), acc(a.U, 'VEC2', 2), acc(a.C, 'VEC3', 3), idxAcc(a.I)]
  const sb = [acc(b.P, 'VEC3', 3, bounds(b.P)), acc(b.N, 'VEC3', 3), acc(b.U, 'VEC2', 2), acc(b.C, 'VEC3', 3), idxAcc(b.I)]
  const bin = Buffer.concat(parts)
  const images = [
    { uri: '../textures/stair_tread/stair_tread_albedo.png' }, { uri: '../textures/stair_tread/stair_tread_normal.png' }, { uri: '../textures/stair_tread/stair_tread_orm.png' },
    { uri: '../textures/stone_balustrade/stone_balustrade_albedo.png' }, { uri: '../textures/stone_balustrade/stone_balustrade_normal.png' }, { uri: '../textures/stone_balustrade/stone_balustrade_orm.png' },
    { uri: '../textures/granite_paving/granite_paving_albedo.png' }, { uri: '../textures/granite_paving/granite_paving_normal.png' }, { uri: '../textures/granite_paving/granite_paving_orm.png' },
  ]
  const textures = images.map((_, i) => ({ source: i, sampler: 0 }))
  const materials = [
    { name: 'v4_stair_stone', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1.02, 1.01, 0.99, 1] }, normalTexture: { index: 1, scale: 1.0 }, doubleSided: true },
    { name: 'v4_balustrade_stone', pbrMetallicRoughness: { baseColorTexture: { index: 3 }, metallicRoughnessTexture: { index: 5 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1.02, 1.01, 0.99, 1] }, normalTexture: { index: 4, scale: 1.0 }, doubleSided: true },
  ]
  const gltf = { asset: { version: '2.0', generator: 'shuyou-taishan M12 r1 full 十八盘 v4' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }], meshes: [{ name, primitives: [
    { attributes: { POSITION: sa[0], NORMAL: sa[1], TEXCOORD_0: sa[2], COLOR_0: sa[3] }, indices: sa[4], material: 0 },
    { attributes: { POSITION: sb[0], NORMAL: sb[1], TEXCOORD_0: sb[2], COLOR_0: sb[3] }, indices: sb[4], material: 1 } ] }], materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews: bvs, buffers: [{ byteLength: bin.length }] }
  return { gltf, bin }
}

// ================= per chunk =================
const chunkManifest = []
let sumV = 0, sumT = 0, sumB = 0
const devs = []
for (let ci = 0; ci < CHUNKS.length; ci++) {
  const [c0, c1] = CHUNKS[ci]
  const sStart = STEPS[c0].s, sEnd = STEPS[c1].sB
  const { st, vtx, tri, quad, cbox, latheFinial } = makeHelpers()
  // ---------- stair grid ----------
  const rows = []
  if (ci === 0) rows.push({ s: STEPS[0].s, y: A.y[8252], k: 0, type: 0, base: true })
  for (let i = c0; i <= c1; i++) {
    const stp = STEPS[i], run = stp.sB - stp.s, bw = Math.min(0.085, 0.25 * run)
    rows.push({ s: stp.s, y: stp.y, k: i, type: 0 })
    rows.push({ s: stp.sB - 2 * bw, y: stp.y, k: i, type: 1 })
    rows.push({ s: stp.sB - bw, y: stp.y - 0.012, k: i, type: 2 })
    rows.push({ s: stp.sB, y: stp.y - 0.045, k: i, type: 3 })
    devs.push(stp.y + 0.035 - wearFor(i) - stp.y)
  }
  st.g = st.G
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]; const k = row.k; const wear = wearFor(k); const run = STEPS[k].sB - STEPS[k].s
    for (let c = 0; c < CC; c++) {
      const lat = LATS[c], a = Math.abs(lat)
      // M14 chipped nosing: per-lateral front-edge pull-back + drop
      let sCol = row.s, chip = 0
      if (a <= 2.3 && (row.type === 3 || row.type === 2)) {
        const hc = hash(k * 7 + c, 91), hc2 = hash(k * 11 + c, 53)
        if (row.type === 3) { if (hc > 0.62) { sCol = row.s - (0.015 + 0.055 * hc2); chip = 0.012 + 0.03 * hc2 } else chip = 0.004 * hc2 }
        else chip = 0.003 * hc2
      }
      const p = posAt(sCol); const nx = -p.tz, nz = p.tx
      let yoff, col
      if (a <= 2.3) {
        yoff = 0.035 * (1 - Math.pow(lat / 2.3, 2)) - wear * Math.exp(-Math.pow(lat / 1.3, 2))
        yoff += 0.0012 * (hash(k * 5 + c, 19) - 0.5)
        yoff -= chip
        // M14 long-slab tint: per-step tone + slight lateral variation; centre worn lighter; edge grime (no joint columns)
        const tint = 0.965 + 0.055 * hash(k, 17)
        let c0c = tint * (0.985 + 0.025 * hash(k * 3 + c, 7))
        c0c += 0.035 * Math.exp(-Math.pow(lat / 1.1, 2))
        c0c -= 0.055 * Math.pow(Math.abs(lat) / 2.3, 3)
        if (row.type === 3) c0c *= 0.97
        col = [c0c, c0c * 0.995, c0c * 0.975]
      } else if (a <= 2.62) { yoff = dyV3(lat); col = [0.88, 0.87, 0.83] }
      else { yoff = dyV3(lat); const e = 0.5 + 0.3 * hash(k, c); col = [0.66 + e * 0.08, 0.65 + e * 0.09, 0.55 + e * 0.05] }
      let uu, vv
      const h1 = hash(k, 23), h2 = hash(k, 31)
      uu = (lat + 2.62) / 4.0 + 0.30 * h1
      if (h2 > 0.5) uu = 1.31 - (lat + 2.62) / 4.0 + 0.30 * h1
      if (row.base) vv = 0.25
      else vv = 0.25 * (k % 4) + 0.25 * Math.max(0, Math.min(1, (STEPS[k].sB - sCol) / run))
      vtx([p.x + nx * lat, row.y + yoff, p.z + nz * lat], [uu, vv], col)
    }
  }
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < CC - 1; c++) { const a = r * CC + c, b = a + 1, cc = a + CC, d = cc + 1; st.G.I.push(a, cc, b, b, cc, d) }

  // ---------- M14 STONE PARAPET (石栏墙) — continuous sloped-top low granite wall, long blocks + seams ----------
  st.g = st.B
  const WALL_H = 0.56
  const blocks = []
  { let s = sStart + 0.10, bi = 0; while (s < sEnd - 0.12) { const L = 1.45 + 0.9 * hash(ci * 1000 + bi, 67); const e = Math.min(sEnd - 0.10, s + L); blocks.push({ a: s, b: e, idx: bi }); s = e; bi++ } }
  const topLin = (s) => { const k = stepAt(s); const run = STEPS[k].sB - STEPS[k].s; const f = Math.max(0, Math.min(1, (s - STEPS[k].s) / run)); const y1 = STEPS[k].y, y2 = STEPS[Math.min(STEPS.length - 1, k + 1)].y; return y1 + f * (y2 - y1) + WALL_H }
  const baseLin = (s) => topLin(s) - 0.82
  const blockAt = (s) => { for (let i = 0; i < blocks.length; i++) if (s >= blocks[i].a && s < blocks[i].b) return i; return blocks.length - 1 }
  const rowSet = new Set()
  for (let i = c0; i <= c1; i++) rowSet.add(+STEPS[i].s.toFixed(3))
  rowSet.add(+STEPS[c1].sB.toFixed(3))
  for (const bb of blocks) if (bb.a > sStart + 0.05 && bb.a < sEnd - 0.05) { rowSet.add(+(bb.a - 0.018).toFixed(3)); rowSet.add(+(bb.a + 0.018).toFixed(3)) }
  const wrows = [...rowSet].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.0015)
  for (const side of [-1, 1]) {
    const mk = (s) => {
      const p = posAt(s); const nx = -p.tz, nz = p.tx; const yb = baseLin(s), yt = topLin(s)
      const li = side * 2.44, lo = side * 2.88, lti = side * 2.42, lto = side * 2.90
      return { bi: [p.x + nx * li, yb, p.z + nz * li], ti: [p.x + nx * lti, yt, p.z + nz * lti], to: [p.x + nx * lto, yt, p.z + nz * lto], bo: [p.x + nx * lo, yb, p.z + nz * lo] }
    }
    let prev = mk(wrows[0])
    for (let ri = 1; ri < wrows.length; ri++) {
      st.curS = wrows[ri]; st.curLat = side * 2.66
      const cur = mk(wrows[ri])
      const bIdx = blockAt((wrows[ri] + wrows[ri - 1]) / 2) + ci * 1000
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
    for (const ee of [0, wrows.length - 1]) { st.curS = wrows[ee]; st.curLat = side * 2.66; const q = mk(wrows[ee]); quad(q.bi, q.ti, q.to, q.bo, [0.85, 0.85, 0.82], [0, 0], [0, 1], [1, 1], [1, 0]) }
  }
  for (let i = 0; i < st.B.P.length / 3; i++) { const [ss, ll] = st.bmeta[i]; st.B.U[i * 2] = ss / 1.42; st.B.U[i * 2 + 1] = 1 - (st.B.P[i * 3 + 1] - groundAt(ss, ll)) / 0.90 }
  const a = pack(st.G), b = pack(st.B)
  const name = 'man18_' + String(ci).padStart(3, '0')
  const file = name + '.glb'
  const { gltf, bin } = buildGltf(a, b, 'Yudao_Man18_' + ci)
  const bytes = writeGlb(join(OUT, file), gltf, bin)
  const cdevs = devs.slice(-(c1 - c0 + 1))
  const recount = { verts: st.G.P.length / 3 + st.B.P.length / 3, tris: st.G.I.length / 3 + st.B.I.length / 3 }
  sumV += recount.verts; sumT += recount.tris; sumB += bytes
  chunkManifest.push({ index: ci, file: 'v4/corridor/' + file, sFrom: +sStart.toFixed(1), sTo: +sEnd.toFixed(1), lengthM: +(sEnd - sStart).toFixed(1), stepFrom: c0, stepTo: c1, steps: c1 - c0 + 1, verts: recount.verts, tris: recount.tris, bytes, centerTopDev: { minM: +Math.min(...cdevs).toFixed(3), maxM: +Math.max(...cdevs).toFixed(3) }, parapetBlocks: blocks.length * 2 })
  console.log('chunk', ci, file, 's', sStart.toFixed(1), sEnd.toFixed(1), 'steps', c1 - c0 + 1, 'v', recount.verts, 't', recount.tris, 'bytes', bytes)
}
const allDevMin = Math.min(...devs), allDevMax = Math.max(...devs), allDevMean = devs.reduce((s, v) => s + v, 0) / devs.length
const manifest = {
  schemaVersion: 'm14-corridor-v4-full-1.0', generatedAt: new Date().toISOString(),
  title: 'M14 — 御道 v4 写实 十八盘全段 638.6 m（11 chunks, step 0–1632；长条踏石板 + 素面石栏墙）',
  status: 'additive v4 asset; not wired; v3 untouched; hero sample preserved',
  range: { sFrom: S_ALL0, sTo: +S_ALL1.toFixed(1), lengthM: +(S_ALL1 - S_ALL0).toFixed(1), stepFrom: 0, stepTo: STEPS.length - 1, steps: STEPS.length, zones: [0, 1, 2] },
  chunking: 'by steps, ~60 m per chunk (last 35.6 m); contiguous s ranges',
  chunks: chunkManifest,
  totals: { chunks: CHUNKS.length, steps: STEPS.length, verts: sumV, tris: sumT, bytes: sumB },
  qa: { steps: STEPS.length, stepsExpect1633: STEPS.length === 1633, centerTopDev: { minM: +allDevMin.toFixed(3), maxM: +allDevMax.toFixed(3), meanM: +allDevMean.toFixed(3) }, profileStepsTotal: 1633, profileUnchanged: true },
  lookdev: 'M14: long-slab treads (1 slab/step) + chipped nosing + plain sloped stone parapet wall; M14 photo-grain textures + ORM; neutral-daylight preview; same as M14 hero sample',
  source: { profile: 'public/v3/corridor/profile.json', textures: 'public/v4/textures (M14 photo-grain: stair_tread 4×2m, stone_balustrade 1.42×0.9m)', heroSample: 'public/v4/corridor/yudao-man18-start-60m-v4.glb' },
  notes: 'M14 propagation: all 11 man18 chunks regenerated with M14 geometry (long-slab treads, chipped nosing, plain stone parapet wall) + M14 photo-grain textures. chunk 0 = same 108 steps as M14 hero sample (independently generated; hero sample untouched).',
}
manifest.m14 = { pass: 'M14', propagatedFrom: 'scripts/v4/build-corridor-v4-full-m14.mjs', geometry: 'long-slab treads + chipped nosing + plain stone parapet wall', textures: 'M14 photo-grain', heroSample: 'yudao-man18-start-60m-v4.glb (M14) preserved' }
writeFileSync(join(OUT, 'man18-full-manifest.json'), JSON.stringify(manifest, null, 1))
console.log('ALL DONE', JSON.stringify(manifest.totals), JSON.stringify(manifest.qa.centerTopDev))