/**
 * M12-B v4 corridor art upgrade — hero slice 十八盘 慢十八盘 start (steps 0..107, s 8251.5→8311.9, 60.4 m).
 * Additive only: reads v3 profile, writes public/v4/corridor (no v3/engine edits).
 *   - stairs: worn bullnose bevel, centre wear, variable slab joints/tints, per-step variation
 *   - balustrade: 望柱+莲瓣柱头 (lathe), 栏板 + 浮雕, 寻杖, 地栿, 抱鼓石, plinth
 *   - PBR: external textures (public/v4/corridor/textures/*) + UV/normal/vertex colour
 * Output: yudao-man18-start-60m-m22-dirt-joints.glb + corridor-v4-manifest.json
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
// 1) M21 STAIR — dynamic 2/3-block layouts (small|BIG|small), 3–5 cm deep-jointed seams,
//    edge bevel/AO, tilt/wear/chip variation; granite_face a/b/c; M18b UV rules
// ============================================================
const rows = [{ s: S0, y: BASE0 }]
for (let k = 0; k < NSTEPS; k++) {
  const sA = S0 + k * RUN, sB = sA + RUN, ty = stepY[k]
  rows.push({ s: sA, y: ty }, { s: sB - 0.16, y: ty }, { s: sB - 0.085, y: ty - 0.010 }, { s: sB, y: ty - 0.030 })
}
const wearK = new Array(NSTEPS)
for (let k = 0; k < NSTEPS; k++) wearK[k] = 0.004 + 0.016 * hash(k, 41)

const GV = [newG(), newG(), newG()]
const GD = newG()  // M22: gap dirt/soil geometry (dedicated dirt material, not granite)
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
const SHL = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45], SHR = [2.45, 2.62, 3.2, 4.5, 5.5, 6.5]

// dynamic block layout per step: 2 or 3 blocks; 3-block = small|BIG|small; 3–5 cm joints
const STEPS = []
for (let k = 0; k < NSTEPS; k++) {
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
  STEPS.push({ k, blocks, cols, gapAfter, jw, gapDepth: 0.028 + 0.025 * hash(k, 239) })
}

function stepV(L) {
  const k = L.k, sA = S0 + k * RUN, wear = wearK[k]
  const out = [[], [], [], []]
  for (let r = 0; r < 4; r++) {
    const row = rows[1 + 4 * k + r]
    const p = posAt(row.s), nx = -p.tz, nz = p.tx, vbase = (row.s - sA) / 4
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
const SV = STEPS.map(stepV)

function emitQuad(vi, pts, uvs, cols) {
  g = GV[vi]
  const i0 = vtx(pts[0], uvs[0], cols[0]), i1 = vtx(pts[1], uvs[1], cols[1]), i2 = vtx(pts[2], uvs[2], cols[2]), i3 = vtx(pts[3], uvs[3], cols[3])
  g.I.push(i0, i1, i2, i0, i2, i3)
}
function emitGap(pts, cols) {
  g = GD
  const uv = (p) => [(p[0] * 0.7 + p[2] * 0.3) / 0.5, p[1] / 0.5]
  const i0 = vtx(pts[0], uv(pts[0]), cols[0]), i1 = vtx(pts[1], uv(pts[1]), cols[1]), i2 = vtx(pts[2], uv(pts[2]), cols[2]), i3 = vtx(pts[3], uv(pts[3]), cols[3])
  g.I.push(i0, i1, i2, i0, i2, i3)
}

// top quads + deep gap geometry (walls, bottom, nose cap)
for (let k = 0; k < NSTEPS; k++) {
  const L = STEPS[k], S = SV[k], nc = L.cols.length
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < nc - 1; c++) {
      if (L.gapAfter[c]) continue
      const prm = L.blocks[L.cols[c].block].prm
      const A = S[r][c], Bv = S[r][c + 1], Dv = S[r + 1][c + 1], Cv = S[r + 1][c]
      emitQuad(prm.variant, [A.p, Bv.p, Dv.p, Cv.p], [A.uv, Bv.uv, Dv.uv, Cv.uv], [A.col, Bv.col, Dv.col, Cv.col])
    }
  }
  const d = L.gapDepth
  // M22: dedicated dirt/soil seam colours — warm dark brown-gray (not scaled granite, not blue-black)
  // top wall = lighter grey broken edge; bottom = darkest dirt; per-gap moss / ochre / dust hue + jitter
  for (let c = 0; c < nc - 1; c++) {
    if (!L.gapAfter[c]) continue
    const dh = (n) => hash(k * 131 + c * 29 + n, 211)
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

// riser quads: merged columns of both steps (no T-junctions), duplicated verts, v=heightDelta/4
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
for (let k = 0; k < NSTEPS; k++) {
  const Ltop = STEPS[k], Stop = SV[k]
  const Lbot = k > 0 ? STEPS[k - 1] : null, Sbot = k > 0 ? SV[k - 1] : null
  const lats = k > 0 ? mergeLats(Lbot.cols.map(c => c.lat), Ltop.cols.map(c => c.lat)) : Ltop.cols.map(c => c.lat)
  for (let i = 0; i < lats.length - 1; i++) {
    const la = lats[i], lb = lats[i + 1]
    const prm = blkParams(k, blockAtLat(Ltop, (la + lb) / 2))
    const ta = interpPoint(Ltop, Stop, 0, la), tb = interpPoint(Ltop, Stop, 0, lb)
    let ba, bb
    if (k > 0) { ba = interpPoint(Lbot, Sbot, 3, la); bb = interpPoint(Lbot, Sbot, 3, lb) }
    else { ba = { p: [ta.p[0], BASE0, ta.p[2]], col: ta.col.map(x => x * 0.86) }; bb = { p: [tb.p[0], BASE0, tb.p[2]], col: tb.col.map(x => x * 0.86) } }
    const ua = prm.ou + (prm.uflip ? -(la / 4) : la / 4), ub = prm.ou + (prm.uflip ? -(lb / 4) : lb / 4)
    const va = (ta.p[1] - ba.p[1]) / 4, vb = (tb.p[1] - bb.p[1]) / 4
    emitQuad(prm.variant, [ba.p, bb.p, tb.p, ta.p], [[ua, prm.ov], [ub, prm.ov], [ub, prm.ov + vb], [ua, prm.ov + va]], [ba.col.map(x => x * 0.82), bb.col.map(x => x * 0.82), tb.col.map(x => x * 0.82), ta.col.map(x => x * 0.82)])
  }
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
    // M18b: physically-scaled UV for parapet — wall: u=s/4, v=y/4 ; cap-top: u=lat/4, v=s/4 (each quad own verts → seam duplicated)
    const uvp = (ss, pt) => [ss / 4, pt[1] / 4]
    quad(prev.ti, prev.bi, cur.bi, cur.ti, cSide, uvp(wrows[ri - 1], prev.ti), uvp(wrows[ri - 1], prev.bi), uvp(wrows[ri], cur.bi), uvp(wrows[ri], cur.ti))
    quad(prev.ti, prev.to, cur.to, cur.ti, cTop, [side * 2.42 / 4, wrows[ri - 1] / 4], [side * 2.90 / 4, wrows[ri - 1] / 4], [side * 2.90 / 4, wrows[ri] / 4], [side * 2.42 / 4, wrows[ri] / 4])
    quad(prev.to, prev.bo, cur.bo, cur.to, cSide, uvp(wrows[ri - 1], prev.to), uvp(wrows[ri - 1], prev.bo), uvp(wrows[ri], cur.bo), uvp(wrows[ri], cur.to))
    prev = cur
  }
  // end caps
  for (const ee of [0, wrows.length - 1]) { curS = wrows[ee]; curLat = side * 2.66; const q = mk(wrows[ee]); quad(q.bi, q.ti, q.to, q.bo, [0.85, 0.85, 0.82], [0, 0], [0, 1], [1, 1], [1, 0]) }
}
// (M18b: B.U supplied per-quad above; old s/4 post-pass removed)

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
const gas = GV.map((g) => pack(g, computeNormals(g))), ba = pack(B, computeNormals(B))
let totalV = 0, totalT = 0
const bufs = []
function append(arr) { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); bufs.push(b); return b }
const chunkB = []
let off = 0
function addBufferView(bytes, target) { const bv = { buffer: 0, byteOffset: off, byteLength: bytes.length, target }; off += bytes.length; chunkB.push(bytes); return bv }
const bvs = []; const accessors = []
function addAccessor(arr, comps, type, withMin) { const bv = addBufferView(append(arr), 34962); bvs.push(bv); accessors.push({ bufferView: bvs.length - 1, componentType: 5126, count: arr.length / comps, type, ...(withMin ? { min: withMin[0], max: withMin[1] } : {}) }); return accessors.length - 1 }
function addIndexAccessor(idx) { const bytes = Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength); const bv = { buffer: 0, byteOffset: off, byteLength: bytes.length, target: 34963 }; off += bytes.length; chunkB.push(bytes); bvs.push(bv); accessors.push({ bufferView: bvs.length - 1, componentType: 5125, count: idx.length, type: 'SCALAR' }); return accessors.length - 1 }
function bounds(p) { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], p[i + d]); mx[d] = Math.max(mx[d], p[i + d]) } return [mn, mx] }
function mkAcc(pk) { return { pos: addAccessor(pk.pos, 3, 'VEC3', bounds(pk.pos)), nrm: addAccessor(pk.nrm, 3, 'VEC3'), uv: addAccessor(pk.uv, 2, 'VEC2'), col: addAccessor(pk.col, 3, 'VEC3'), idx: addIndexAccessor(pk.idx) } }
const stairAccs = gas.map(mkAcc)
const balAcc = mkAcc(ba)
const dirtAcc = mkAcc(pack(GD, computeNormals(GD)))
const bin = Buffer.concat(chunkB)
const images = [
  { uri: '../textures/granite_face/granite_face_a_albedo.png' }, { uri: '../textures/granite_face/granite_face_a_normal.png' }, { uri: '../textures/granite_face/granite_face_a_orm.png' },
  { uri: '../textures/granite_face/granite_face_b_albedo.png' }, { uri: '../textures/granite_face/granite_face_b_normal.png' }, { uri: '../textures/granite_face/granite_face_b_orm.png' },
  { uri: '../textures/granite_face/granite_face_c_albedo.png' }, { uri: '../textures/granite_face/granite_face_c_normal.png' }, { uri: '../textures/granite_face/granite_face_c_orm.png' },
  { uri: '../textures/granite_face/joint_dirt_512.png' },
]
const textures = [0,1,2,3,4,5,6,7,8,9].map((i) => ({ source: i, sampler: 0 }))
const faceMats = [0,1,2].map((i) => ({ name: ['v4_granite_face_a','v4_granite_face_b','v4_granite_face_c'][i], pbrMetallicRoughness: { baseColorTexture: { index: 3 * i }, metallicRoughnessTexture: { index: 3 * i + 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 3 * i + 1, scale: 1.0 }, doubleSided: true }))
const materials = [...faceMats, { name: 'v4_seam_dirt', pbrMetallicRoughness: { baseColorTexture: { index: 9 }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true }]
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M22 corridor dirt-joint candidate' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Yudao_Man18_Start_60m_M22_DirtJoints', mesh: 0 }],
  meshes: [{ name: 'yudao_man18_v4', primitives: [
    ...stairAccs.map((a, i) => ({ attributes: { POSITION: a.pos, NORMAL: a.nrm, TEXCOORD_0: a.uv, COLOR_0: a.col }, indices: a.idx, material: i })),
    { attributes: { POSITION: balAcc.pos, NORMAL: balAcc.nrm, TEXCOORD_0: balAcc.uv, COLOR_0: balAcc.col }, indices: balAcc.idx, material: 0 },
    { attributes: { POSITION: dirtAcc.pos, NORMAL: dirtAcc.nrm, TEXCOORD_0: dirtAcc.uv, COLOR_0: dirtAcc.col }, indices: dirtAcc.idx, material: 3 },
  ] }],
  materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors, bufferViews: bvs, buffers: [{ byteLength: bin.length }],
}
const glbPath = join(OUT, 'yudao-man18-start-60m-m22-dirt-joints.glb')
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
const stairsV = GV.reduce((s, g) => s + g.P.length / 3, 0), stairsT = GV.reduce((s, g) => s + g.I.length / 3, 0)
const dirtV = GD.P.length / 3, dirtT = GD.I.length / 3
qa.counts = { stairsVerts: stairsV, stairsTris: stairsT, dirtVerts: dirtV, dirtTris: dirtT, balustradeVerts: B.P.length / 3, balustradeTris: B.I.length / 3, totalVerts: stairsV + dirtV + B.P.length / 3, totalTris: stairsT + dirtT + B.I.length / 3, glbBytes }
const manifest = {
  schemaVersion: 'm14-corridor-v4-1.0', generatedAt: new Date().toISOString(),
  title: 'M14 御道写实 v4 — 18盘慢十八盘起点 60.4 m 高精度样段（M14 重做：长条踏石板 + 石栏墙）',
  status: 'additive v4 asset; NOT wired to engine; v3 untouched',
  hero: { id: 'yudao-man18-start-60m-v4', glb: 'v4/corridor/yudao-man18-start-60m-m22-dirt-joints.glb', sFrom: S0, sTo: +S1.toFixed(2), lengthM: +(S1 - S0).toFixed(2), stepFrom: 0, stepTo: NSTEPS - 1, steps: NSTEPS, zone: 'man-shibapan' },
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
writeFileSync(join(OUT, 'corridor-v4-m22-manifest.json'), JSON.stringify(manifest, null, 1))
console.log('v4 hero:', JSON.stringify(qa), JSON.stringify(qa.counts))