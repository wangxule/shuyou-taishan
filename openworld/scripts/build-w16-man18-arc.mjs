/**
 * W16 — full-route 十八盘 man18-arc (17 chunks, steps 0..1632), adapted from build-corridor-v4-full-m22.mjs.
 * Reads the CURRENT full-profile arc-s geometry (post arc-reparam + fullStairBypasses + W8 y) and
 * re-generates the same M22 man18 look (granite_face a/b/c + seam_dirt + stone parapet wall)
 * for the full mainline stair cells full-041..full-057. Original man18_*.glb stay untouched
 * (they are raw source-s geometry for the legacy `stairs` route).
 *
 * Output: public/data/v4/corridor/man18arc_000..016.glb + man18arc-full-manifest.json
 * NOTE: generator only writes GLBs/manifest; scripts/w16-stairs-visual.mjs patches world.v2/v3.
 * Run: node scripts/build-w16-man18-arc.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../../scripts/v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'data', 'v4', 'corridor')
const PROF_PATH = join(ROOT, 'public', 'data', 'generated', 'full-profile.json')
const profBuf = readFileSync(PROF_PATH)
const prof = JSON.parse(profBuf.toString('utf8'))
const profileSha256 = createHash('sha256').update(profBuf).digest('hex')
const worldV2 = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'world.v2.json'), 'utf8'))
const A = prof.arrays

// ---- step list from profile (1633 十八盘 steps: zones 0/1/2)
const STEPS = []
{ let prev = -1; for (let i = 0; i < A.s.length; i++) { const k = A.stepIdx[i]; if (k >= 0 && k !== prev) STEPS.push({ zone: A.zoneIdx[i], k, s: A.s[i], y: A.y[i] }); prev = k >= 0 ? k : -1 } }
let LAST_STAIR_ROW = 0
for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) LAST_STAIR_ROW = i
for (let i = 0; i < STEPS.length; i++) STEPS[i].sB = i + 1 < STEPS.length ? STEPS[i + 1].s : A.s[LAST_STAIR_ROW]
const S_ALL0 = STEPS[0].s, S_ALL1 = STEPS[STEPS.length - 1].sB
if (STEPS.length !== 1633) throw new Error('expected 1633 steps, got ' + STEPS.length)

// ---- W16 chunk partition: one chunk per full-route cell (full-041..full-057), steps by arc s.
const CHUNKS = []
const CHUNK_CELLS = []
{
  const full = worldV2.routes.find((r) => r.id === 'full')
  if (!full) throw new Error('W16: world.v2 has no full route')
  for (const cell of full.cells) {
    const gs = []
    for (let g = 0; g < STEPS.length; g++) if (STEPS[g].s >= cell.s[0] - 1e-6 && STEPS[g].s < cell.s[1] - 1e-6) gs.push(g)
    if (!gs.length) continue
    const expectFirst = CHUNKS.length ? CHUNKS[CHUNKS.length - 1][1] + 1 : 0
    if (gs[0] !== expectFirst) throw new Error('W16: step partition not contiguous at ' + cell.id + ': got ' + gs[0] + ' expected ' + expectFirst)
    CHUNKS.push([gs[0], gs[gs.length - 1]])
    CHUNK_CELLS.push(cell.id)
  }
  if (CHUNKS.length !== 17) throw new Error('W16: expected 17 stair full-cells, got ' + CHUNKS.length + ' (' + CHUNK_CELLS.join(',') + ')')
  if (CHUNKS[0][0] !== 0 || CHUNKS[CHUNKS.length - 1][1] !== STEPS.length - 1) throw new Error('W16: step coverage incomplete')
  console.log('W16 chunk cells:', CHUNK_CELLS.join(','))
}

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
// ============ M22 full-man18: M21 block geometry + M22 dirt joints + granite_face textures ============
const SHL = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45], SHR = [2.45, 2.62, 3.2, 4.5, 5.5, 6.5]
function blkParams(k, b) {
  const variant = Math.floor(hash(k * 13 + b * 7 + 3, 101) * 3) % 3
  const uflip = hash(k * 5 + b * 11, 43) > 0.5
  const vflip = hash(k * 7 + b * 13, 47) > 0.5
  const ou = 0.9 * hash(k * 17 + b * 3, 59)
  const ov = hash(k * 19 + b * 5, 61)
  const bt = 0.78 + 0.44 * hash(k * 23 + b * 9, 67)
  const tilt = (hash(k * 29 + b * 3, 73) - 0.5) * 0.024
  return { variant, uflip, vflip, ou, ov, bt, tilt }
}
function layoutFor(k) {
  const nBlk = hash(k, 211) < 0.45 ? 2 : 3
  const jw = 0.03 + 0.02 * hash(k, 223)
  let bounds
  if (nBlk === 2) bounds = [-2.3 + (0.35 + 0.30 * hash(k, 227)) * 4.6]
  else {
    const w1 = 0.18 + 0.08 * hash(k, 229), w3 = 0.18 + 0.08 * hash(k, 233)
    bounds = [-2.3 + w1 * 4.6, 2.3 - w3 * 4.6]
  }
  const blocks = []
  let a = -2.3
  for (let i = 0; i <= bounds.length; i++) {
    const be = i < bounds.length ? bounds[i] - jw / 2 : 2.3
    blocks.push({ a, b: be, prm: blkParams(k, i), bevel: 0.008 + 0.012 * hash(k * 31 + i * 7, 61), chip: 0.003 + 0.011 * hash(k * 37 + i * 5, 67), bigChip: hash(k * 41 + i * 3, 71) < 0.22 ? 0.018 + 0.022 * hash(k * 43 + i * 9, 79) : 0 })
    a = i < bounds.length ? bounds[i] + jw / 2 : 2.3
  }
  const cols = [], gapAfter = []
  for (const l of SHL) cols.push({ lat: l, block: 0, edge: false, sh: true })
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i], bl = b.b - b.a
    const inset = Math.min(0.045, bl * 0.2)
    const nm = Math.max(0, Math.round((bl - 2 * inset) / 0.34) - 1)
    cols.push({ lat: b.a, block: i, edge: true, sh: false })
    cols.push({ lat: b.a + inset, block: i, edge: false, sh: false })
    for (let j = 0; j < nm; j++) cols.push({ lat: b.a + inset + (bl - 2 * inset) * (j + 1) / (nm + 1), block: i, edge: false, sh: false })
    cols.push({ lat: b.b - inset, block: i, edge: false, sh: false })
    cols.push({ lat: b.b, block: i, edge: true, sh: false })
  }
  for (const l of SHR) cols.push({ lat: l, block: blocks.length - 1, edge: false, sh: true })
  for (let c = 0; c < cols.length - 1; c++) gapAfter.push(!cols[c].sh && !cols[c + 1].sh && cols[c].block !== cols[c + 1].block)
  return { k, blocks, cols, gapAfter, jw, gapDepth: 0.028 + 0.025 * hash(k, 239) }
}

function stepVFor(k, L) {
  const stp = STEPS[k], run = stp.sB - stp.s, bw = Math.min(0.085, 0.25 * run)
  const RW = [{ s: stp.s, y: stp.y }, { s: stp.sB - 2 * bw, y: stp.y }, { s: stp.sB - bw, y: stp.y - 0.010 }, { s: stp.sB, y: stp.y - 0.030 }]
  const wear = wearFor(k)
  const out = [[], [], [], []]
  for (let r = 0; r < 4; r++) {
    const row = RW[r]
    const p = posAt(row.s), nx = -p.tz, nz = p.tx, vbase = (row.s - stp.s) / 4
    for (let c = 0; c < L.cols.length; c++) {
      const cc = L.cols[c], lat = cc.lat, aa = Math.abs(lat), b = L.blocks[cc.block], prm = b.prm
      let yoff, col
      if (aa <= 2.3) {
        yoff = 0.035 * (1 - Math.pow(lat / 2.3, 2)) - wear * Math.exp(-Math.pow(lat / 1.3, 2))
        yoff += 0.0035 * (hash(k * 5 + cc.block * 3 + r, 29) - 0.5)
        const mid = (b.a + b.b) / 2, half = (b.b - b.a) / 2
        yoff += prm.tilt * ((lat - mid) / half)
        if (r === 3) yoff -= b.chip + (cc.edge ? b.chip * 0.9 + b.bigChip * 0.6 : 0)
        else if (r === 2) yoff -= 0.002 * hash(k * 11 + cc.block * 13, 53)
        else if (r === 1) yoff -= 0.0008 * hash(k * 13 + cc.block, 59)
        if (cc.edge) yoff -= b.bevel
        let c0 = prm.bt * (0.97 + 0.05 * hash(k * 3 + cc.block * 5 + r, 7))
        c0 += 0.02 * Math.exp(-Math.pow(lat / 1.1, 2))
        c0 -= 0.03 * Math.pow(aa / 2.3, 3)
        if (r === 3) c0 *= 0.985
        if (cc.edge) c0 *= 0.78
        else if (c > 0 && L.cols[c - 1].edge) c0 *= 0.93
        else if (c + 1 < L.cols.length && L.cols[c + 1].edge) c0 *= 0.93
        col = [c0 * 2.8, c0 * 0.995 * 2.8, c0 * 0.975 * 2.8]
      } else {
        yoff = dyV3(lat)
        if (aa <= 2.62) col = [0.88, 0.87, 0.83]
        else { const e = 0.5 + 0.3 * hash(k, c); col = [0.66 + e * 0.08, 0.65 + e * 0.09, 0.55 + e * 0.05] }
      }
      const u0 = lat / 4
      const uu = prm.ou + (prm.uflip ? -u0 : u0)
      let vv = prm.vflip ? 0.14 - vbase : vbase
      vv += prm.ov
      out[r].push({ p: [p.x + nx * lat, row.y + yoff, p.z + nz * lat], uv: [uu, vv], col })
    }
  }
  return out
}
function interpPoint(L, S, r, lat) {
  const cs = L.cols
  let i = 0
  while (i < cs.length - 2 && cs[i + 1].lat < lat) i++
  const l0 = cs[i].lat, l1 = cs[i + 1].lat, t = Math.max(0, Math.min(1, (lat - l0) / (l1 - l0 || 1)))
  const a = S[r][i], b = S[r][i + 1]
  return { p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t], col: [a.col[0] + (b.col[0] - a.col[0]) * t, a.col[1] + (b.col[1] - a.col[1]) * t, a.col[2] + (b.col[2] - a.col[2]) * t] }
}
function blockAtLat(L, lat) { let bi = 0; for (let i = 0; i < L.blocks.length; i++) if (lat >= L.blocks[i].a - 0.001) bi = i; return bi }
function mergeLats(a, b) { const arr = [...a, ...b].sort((x, y) => x - y), out = []; for (const v of arr) if (!out.length || Math.abs(v - out[out.length - 1]) > 0.0015) out.push(v); return out }

function buildGltfFull(gas, ba, da, name) {
  const parts = [], accessors = [], bvs = []; let off = 0
  const push = (arr) => { const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); parts.push(buf); const bv = { buffer: 0, byteOffset: off, byteLength: buf.length, target: arr.BYTES_PER_ELEMENT === 4 && arr instanceof Uint32Array ? 34963 : 34962 }; off += buf.length; bvs.push(bv); return bvs.length - 1 }
  const acc = (arr, type, comps, minmax) => { accessors.push({ bufferView: push(arr), componentType: 5126, count: arr.length / comps, type, ...(minmax ? { min: minmax[0], max: minmax[1] } : {}) }); return accessors.length - 1 }
  const idxAcc = (arr) => { accessors.push({ bufferView: push(arr), componentType: 5125, count: arr.length, type: 'SCALAR' }); return accessors.length - 1 }
  const mkPrim = (pk) => [acc(pk.P, 'VEC3', 3, bounds(pk.P)), acc(pk.N, 'VEC3', 3), acc(pk.U, 'VEC2', 2), acc(pk.C, 'VEC3', 3), idxAcc(pk.I)]
  const sa = gas.map(mkPrim), sb = mkPrim(ba), sd = mkPrim(da)
  const bin = Buffer.concat(parts)
  const images = [
    { uri: '../textures/granite_face/granite_face_a_albedo.png' }, { uri: '../textures/granite_face/granite_face_a_normal.png' }, { uri: '../textures/granite_face/granite_face_a_orm.png' },
    { uri: '../textures/granite_face/granite_face_b_albedo.png' }, { uri: '../textures/granite_face/granite_face_b_normal.png' }, { uri: '../textures/granite_face/granite_face_b_orm.png' },
    { uri: '../textures/granite_face/granite_face_c_albedo.png' }, { uri: '../textures/granite_face/granite_face_c_normal.png' }, { uri: '../textures/granite_face/granite_face_c_orm.png' },
    { uri: '../textures/granite_face/joint_dirt_512.png' },
  ]
  const textures = images.map((_, i) => ({ source: i, sampler: 0 }))
  const materials = [0, 1, 2].map((i) => ({ name: ['v4_granite_face_a', 'v4_granite_face_b', 'v4_granite_face_c'][i], pbrMetallicRoughness: { baseColorTexture: { index: 3 * i }, metallicRoughnessTexture: { index: 3 * i + 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 3 * i + 1, scale: 1.0 }, doubleSided: true }))
  materials.push({ name: 'v4_seam_dirt', pbrMetallicRoughness: { baseColorTexture: { index: 9 }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true })
  const gltf = {
    asset: { version: '2.0', generator: 'shuyou-taishan M22 full man18 v4' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [
      ...sa.map((s, i) => ({ attributes: { POSITION: s[0], NORMAL: s[1], TEXCOORD_0: s[2], COLOR_0: s[3] }, indices: s[4], material: i })),
      { attributes: { POSITION: sb[0], NORMAL: sb[1], TEXCOORD_0: sb[2], COLOR_0: sb[3] }, indices: sb[4], material: 0 },
      { attributes: { POSITION: sd[0], NORMAL: sd[1], TEXCOORD_0: sd[2], COLOR_0: sd[3] }, indices: sd[4], material: 3 },
    ] }],
    materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews: bvs, buffers: [{ byteLength: bin.length }],
  }
  return { gltf, bin }
}

// ================= per chunk =================
const chunkManifest = []
let sumV = 0, sumT = 0, sumB = 0
const devs = []
let FIRST_STEP_ROW = 0
for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) { FIRST_STEP_ROW = i; break }
const BASE0 = A.y[FIRST_STEP_ROW - 1]
for (let ci = 0; ci < CHUNKS.length; ci++) {
  const [c0, c1] = CHUNKS[ci]
  const sStart = STEPS[c0].s, sEnd = STEPS[c1].sB
  const i0 = c0 > 0 ? c0 - 1 : c0
  const LAYS = [], SV = []
  for (let i = i0; i <= c1; i++) { const L = layoutFor(i); LAYS.push(L); SV.push(stepVFor(i, L)) }
  const idx = (i) => i - i0
  const GV = [newG(), newG(), newG()], GD = newG(), GB = newG()
  let CUR = null
  const vtx = (p, u, c) => { const i = CUR.P.length / 3; CUR.P.push(p[0], p[1], p[2]); CUR.U.push(u[0], u[1]); CUR.C.push(c[0], c[1], c[2]); return i }
  const emitQuad = (vi, pts, uvs, cols) => { CUR = GV[vi]; const i0v = vtx(pts[0], uvs[0], cols[0]), i1v = vtx(pts[1], uvs[1], cols[1]), i2v = vtx(pts[2], uvs[2], cols[2]), i3v = vtx(pts[3], uvs[3], cols[3]); CUR.I.push(i0v, i1v, i2v, i0v, i2v, i3v) }
  const emitGap = (pts, cols) => { CUR = GD; const uv = (p) => [(p[0] * 0.7 + p[2] * 0.3) / 0.5, p[1] / 0.5]; const i0v = vtx(pts[0], uv(pts[0]), cols[0]), i1v = vtx(pts[1], uv(pts[1]), cols[1]), i2v = vtx(pts[2], uv(pts[2]), cols[2]), i3v = vtx(pts[3], uv(pts[3]), cols[3]); CUR.I.push(i0v, i1v, i2v, i0v, i2v, i3v) }
  const emitPar = (pts, uvs, cols) => { CUR = GB; const i0v = vtx(pts[0], uvs[0], cols[0]), i1v = vtx(pts[1], uvs[1], cols[1]), i2v = vtx(pts[2], uvs[2], cols[2]), i3v = vtx(pts[3], uvs[3], cols[3]); CUR.I.push(i0v, i1v, i2v, i0v, i2v, i3v) }

  // ---- stair top quads + deep dirt gaps
  for (let j = idx(c0); j <= idx(c1); j++) {
    const L = LAYS[j], S = SV[j], nc = L.cols.length
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < nc - 1; c++) {
        if (L.gapAfter[c]) continue
        const prm = L.blocks[L.cols[c].block].prm
        const A = S[r][c], Bv = S[r][c + 1], Dv = S[r + 1][c + 1], Cv = S[r + 1][c]
        emitQuad(prm.variant, [A.p, Bv.p, Dv.p, Cv.p], [A.uv, Bv.uv, Dv.uv, Cv.uv], [A.col, Bv.col, Dv.col, Cv.col])
      }
    }
    const d = L.gapDepth
    for (let c = 0; c < nc - 1; c++) {
      if (!L.gapAfter[c]) continue
      const dh = (n) => hash(L.k * 131 + c * 29 + n, 211)
      const dtype = Math.floor(dh(3) * 4) % 4
      const hue = [[0.90, 1.03, 0.72], [1.14, 1.00, 0.72], [1.0, 1.0, 1.0], [0.98, 0.97, 0.93]][dtype]
      const vj = (n) => 0.82 + 0.36 * dh(n)
      const dc = (lvl, n) => [hue[0] * lvl * vj(n) * 3.2, hue[1] * lvl * vj(n) * 3.2, hue[2] * lvl * vj(n) * 3.2]
      for (let r = 0; r < 3; r++) {
        const A = S[r][c], B = S[r][c + 1], A2 = S[r + 1][c], B2 = S[r + 1][c + 1]
        const AL = [A.p[0], A.p[1] - d, A.p[2]], AL2 = [A2.p[0], A2.p[1] - d, A2.p[2]]
        const BR = [B.p[0], B.p[1] - d, B.p[2]], BR2 = [B2.p[0], B2.p[1] - d, B2.p[2]]
        emitGap([A.p, A2.p, AL2, AL], [dc(1.70, r * 8 + 1), dc(1.70, r * 8 + 2), dc(0.62, r * 8 + 3), dc(0.62, r * 8 + 4)])
        emitGap([AL, AL2, BR2, BR], [dc(0.58, r * 8 + 5), dc(0.58, r * 8 + 6), dc(0.58, r * 8 + 7), dc(0.58, r * 8 + 8)])
        emitGap([B.p, BR, BR2, B2.p], [dc(1.65, r * 8 + 11), dc(0.60, r * 8 + 12), dc(0.60, r * 8 + 13), dc(1.65, r * 8 + 14)])
      }
      const A = S[3][c], B = S[3][c + 1]
      const AL = [A.p[0], A.p[1] - d, A.p[2]], BR = [B.p[0], B.p[1] - d, B.p[2]]
      emitGap([A.p, B.p, BR, AL], [dc(1.50, 91), dc(1.50, 92), dc(0.55, 93), dc(0.55, 94)])
    }
  }
  // ---- risers: merged columns of both steps (no T-junction)
  for (let k = c0; k <= c1; k++) {
    const j = idx(k), Ltop = LAYS[j], Stop = SV[j]
    const hasBot = k > 0
    const jb = hasBot ? idx(k - 1) : -1
    const Lbot = hasBot ? LAYS[jb] : null, Sbot = hasBot ? SV[jb] : null
    const lats = hasBot ? mergeLats(Lbot.cols.map((c) => c.lat), Ltop.cols.map((c) => c.lat)) : Ltop.cols.map((c) => c.lat)
    for (let i = 0; i < lats.length - 1; i++) {
      const la = lats[i], lb = lats[i + 1]
      const prm = blkParams(k, blockAtLat(Ltop, (la + lb) / 2))
      const ta = interpPoint(Ltop, Stop, 0, la), tb = interpPoint(Ltop, Stop, 0, lb)
      let ba, bb
      if (hasBot) { ba = interpPoint(Lbot, Sbot, 3, la); bb = interpPoint(Lbot, Sbot, 3, lb) }
      else { ba = { p: [ta.p[0], BASE0, ta.p[2]], col: ta.col.map((x) => x * 0.86) }; bb = { p: [tb.p[0], BASE0, tb.p[2]], col: tb.col.map((x) => x * 0.86) } }
      const ua = prm.ou + (prm.uflip ? -(la / 4) : la / 4), ub = prm.ou + (prm.uflip ? -(lb / 4) : lb / 4)
      const va = (ta.p[1] - ba.p[1]) / 4, vb = (tb.p[1] - bb.p[1]) / 4
      emitQuad(prm.variant, [ba.p, bb.p, tb.p, ta.p], [[ua, prm.ov], [ub, prm.ov], [ub, prm.ov + vb], [ua, prm.ov + va]], [ba.col.map((x) => x * 0.82), bb.col.map((x) => x * 0.82), tb.col.map((x) => x * 0.82), ta.col.map((x) => x * 0.82)])
    }
  }

  // ---- parapet wall (same as M14 full geometry; M18b physical UV + granite_face a material)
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
      const cur = mk(wrows[ri])
      const bIdx = blockAt((wrows[ri] + wrows[ri - 1]) / 2) + ci * 1000
      const tt = 0.92 + 0.10 * hash(bIdx * 3 + (side > 0 ? 1 : 0), 37)
      const isSeam = (wrows[ri] - wrows[ri - 1]) < 0.045
      const cTop = isSeam ? [0.70, 0.70, 0.70] : [tt, tt * 0.995, tt * 0.97]
      const cSide = isSeam ? [0.68, 0.68, 0.68] : [tt * 0.92, tt * 0.92, tt * 0.9]
      const sp = wrows[ri - 1], sc = wrows[ri]
      const uvp = (ss, pt) => [ss / 4, pt[1] / 4]
      emitPar([prev.ti, prev.bi, cur.bi, cur.ti], [uvp(sp, prev.ti), uvp(sp, prev.bi), uvp(sc, cur.bi), uvp(sc, cur.ti)], [cSide, cSide, cSide, cSide])
      emitPar([prev.ti, prev.to, cur.to, cur.ti], [[side * 2.42 / 4, sp / 4], [side * 2.90 / 4, sp / 4], [side * 2.90 / 4, sc / 4], [side * 2.42 / 4, sc / 4]], [cTop, cTop, cTop, cTop])
      emitPar([prev.to, prev.bo, cur.bo, cur.to], [uvp(sp, prev.to), uvp(sp, prev.bo), uvp(sc, cur.bo), uvp(sc, cur.to)], [cSide, cSide, cSide, cSide])
      prev = cur
    }
    for (const ee of [0, wrows.length - 1]) { const q = mk(wrows[ee]); emitPar([q.bi, q.ti, q.to, q.bo], [[0, 0], [0, 1], [1, 1], [1, 0]], [[0.85, 0.85, 0.82], [0.85, 0.85, 0.82], [0.85, 0.85, 0.82], [0.85, 0.85, 0.82]]) }
  }

  for (let i = c0; i <= c1; i++) devs.push(0.035 - wearFor(i))
  const gas = GV.map((g) => pack(g)), ba = pack(GB), da = pack(GD)
  const name = 'man18arc_' + String(ci).padStart(3, '0')
  const file = name + '.glb'
  const { gltf, bin } = buildGltfFull(gas, ba, da, 'Yudao_Man18Arc_' + ci)
  const bytes = writeGlb(join(OUT, file), gltf, bin)
  const sha256 = createHash('sha256').update(readFileSync(join(OUT, file))).digest('hex')
  const vCount = gas.reduce((s, g) => s + g.P.length / 3, 0) + ba.P.length / 3 + da.P.length / 3
  const tCount = gas.reduce((s, g) => s + g.I.length / 3, 0) + ba.I.length / 3 + da.I.length / 3
  const cdevs = devs.slice(-(c1 - c0 + 1))
  sumV += vCount; sumT += tCount; sumB += bytes
  chunkManifest.push({ index: ci, cellId: CHUNK_CELLS[ci], file: 'v4/corridor/' + file, sFrom: +sStart.toFixed(3), sTo: +sEnd.toFixed(3), lengthM: +(sEnd - sStart).toFixed(3), stepFrom: c0, stepTo: c1, steps: c1 - c0 + 1, verts: vCount, tris: tCount, bytes, sha256, centerTopDev: { minM: +Math.min(...cdevs).toFixed(3), maxM: +Math.max(...cdevs).toFixed(3) } })
  console.log('chunk', ci, file, 's', sStart.toFixed(1), sEnd.toFixed(1), 'steps', c1 - c0 + 1, 'v', vCount, 't', tCount, 'bytes', bytes)
}
const allDevMin = Math.min(...devs), allDevMax = Math.max(...devs), allDevMean = devs.reduce((s, v) => s + v, 0) / devs.length
const manifest = {
  schemaVersion: 'w16-man18-arc-full-1.0', generatedAt: new Date().toISOString(),
  title: 'W16 — full 主线十八盘 man18-arc（17 chunks / 1633 步，按 full-041..057 cell 边界切；current full-profile arc-s 几何）',
  status: 'W16 mainline stair visual: man18 M22 look re-fit to post-reparam full-profile geometry; original man18 for stairs route untouched',
  range: { sFrom: +S_ALL0.toFixed(3), sTo: +S_ALL1.toFixed(3), lengthM: +(S_ALL1 - S_ALL0).toFixed(3), stepFrom: 0, stepTo: STEPS.length - 1, steps: STEPS.length, zones: [0, 1, 2] },
  chunking: 'by full-route cell full-041..full-057 (17 chunks), contiguous arc-s; steps 0..1632 fully covered (preceding step included for riser merge, same as M22)',
  chunks: chunkManifest,
  totals: { chunks: CHUNKS.length, steps: STEPS.length, verts: sumV, tris: sumT, bytes: sumB },
  qa: { steps: STEPS.length, stepsExpect1633: STEPS.length === 1633, centerTopDev: { minM: +allDevMin.toFixed(3), maxM: +allDevMax.toFixed(3), meanM: +allDevMean.toFixed(3) }, profileStepsTotal: 1633, profileSha256, profileUnchanged: true },
  materials: ['v4_granite_face_a', 'v4_granite_face_b', 'v4_granite_face_c', 'v4_seam_dirt'],
  textures: 'granite_face a/b/c (2048², 4m) + joint_dirt_512 (seam dirt albedo)',
  source: { profile: 'public/data/generated/full-profile.json', profileSha256, generator: 'scripts/build-w16-man18-arc.mjs', adaptedFrom: 'scripts/v4/build-corridor-v4-full-m22.mjs (repo root)', originalMan18Manifest: 'v4/corridor/man18-full-manifest.json' },
  notes: 'W16: same M22 geometry/material recipe as original man18 but generated from the CURRENT full-profile arc-s rows (differs from raw source-s geometry by up to 26.25 m after fullStairBypasses). Chunks align to full cells full-041..full-057 so each full cell gets one visual record. Original 11 man18 chunks (raw source-s) remain untouched for the legacy stairs route.',
  w16: { pass: 'W16', mainlineArc: true, sourceGen: 'build-corridor-v4-full-m22.mjs', chunks: CHUNKS.length, cells: CHUNK_CELLS },
}
writeFileSync(join(OUT, 'man18arc-full-manifest.json'), JSON.stringify(manifest, null, 1))
console.log('ALL DONE', JSON.stringify(manifest.totals), JSON.stringify(manifest.qa.centerTopDev))
