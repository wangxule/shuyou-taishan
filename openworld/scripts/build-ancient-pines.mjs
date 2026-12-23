/**
 * build-ancient-pines.mjs — W11 泰山古松精模（6 个 high-poly 古松）+ 名松点/沿路布置。
 *
 * 纯程序化、确定性（mulberry32，无 Math.random）：trunk（树皮纵脊/瘤节）· 板根 · 主枝 · 次级枝 ·
 * 针叶簇（真实 3D 针叶三角，不是 billboard / 不是贴图卡片）。输出：
 *   public/data/trees/assets/<id>.<tier>.bin   二进制（positions float32 / colours uint8 / indices uint32）
 *   public/data/trees/manifest.json            资产元数据 + 两档 tier + 布置 + low-poly 剔除圈
 *   evidence/pano-w11/pines-build.json         构建报告（计数 / 尺寸 / 校验 / 哈希）
 *
 * 尺寸/树龄依据（官方页面，见 manifest.sources）：
 *   望人松：树高 7.52 m，胸径 77.1 cm，基径 88.2 cm，冠幅 14.8×15 m，三主枝，招手枝微下垂，约 500 年。
 *   五大夫松：两株南北并列相距 9 m，南株 5.2 m / 北株 6.2 m，胸围 1.5 m，约 300 年。
 *   对松山：油松林 6–12 m，胸径 30–80 cm，树干多弯曲，树冠四面开展。
 * 几何是艺术化程序重建，不是测量级树木扫描；尺寸目标是尽量贴合公开数据。
 *
 * Run: node scripts/build-ancient-pines.mjs
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public/data/trees')
const ASSET_DIR = resolve(OUT, 'assets')
const EV = resolve(ROOT, 'evidence/pano-w11')
mkdirSync(ASSET_DIR, { recursive: true })
mkdirSync(EV, { recursive: true })

const TAU = Math.PI * 2
const DEG = Math.PI / 180
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000
const r1 = (v) => Math.round(v * 10) / 10
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// ---------------------------------------------------------------------------
// deterministic RNG + noise
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hash2(i, j, seed = 0) {
  const x = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453123
  return x - Math.floor(x)
}
function vnoise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed)
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function seedOf(...parts) {
  let h = 2166136261 >>> 0
  const s = parts.join('|')
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
  return h >>> 0
}

// ---------------------------------------------------------------------------
// tiny vector kit (plain arrays)
// ---------------------------------------------------------------------------
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const vlen = (a) => Math.hypot(a[0], a[1], a[2])
const vnorm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const clamp3 = (a) => [clamp(a[0], 0, 1), clamp(a[1], 0, 1), clamp(a[2], 0, 1)]

// ---------------------------------------------------------------------------
// palettes
// ---------------------------------------------------------------------------
const BARK = {
  furrow: [0.058, 0.045, 0.032],
  mid: [0.195, 0.155, 0.108],
  crest: [0.46, 0.38, 0.27],
  lichen: [0.36, 0.38, 0.30],
  moss: [0.15, 0.195, 0.095],
  dead: [0.29, 0.25, 0.185],
}
const NEEDLE = {
  base: [0.072, 0.128, 0.05],
  tipA: [0.155, 0.295, 0.088],
  tipB: [0.235, 0.395, 0.115],
  tipC: [0.365, 0.435, 0.13],
  coreDark: [0.05, 0.09, 0.038],
  coreLight: [0.12, 0.20, 0.075],
}

// ---------------------------------------------------------------------------
// geometry buffer (one per material: bark | needles)
// ---------------------------------------------------------------------------
class Geo {
  constructor() { this.p = []; this.c = []; this.i = [] }
  v(x, y, z, col) {
    const i = this.p.length / 3
    this.p.push(x, y, z)
    this.c.push(col[0], col[1], col[2], 1)
    return i
  }
  tri(a, b, c) { this.i.push(a, b, c) }
  get vertexCount() { return this.p.length / 3 }
  get triangleCount() { return this.i.length / 3 }
}

/** Add a swept tube along `pts`; radial modulation + per-vertex colour are callbacks. */
function addTube(g, pts, radii, sides, opts = {}) {
  const n = pts.length
  if (n < 2) return
  const tangents = new Array(n)
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
    let t = vnorm(vsub(b, a))
    if (!Number.isFinite(t[0]) || vlen(t) < 1e-6) t = [0, 1, 0]
    tangents[i] = t
  }
  let N = vnorm(vcross(tangents[0], Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
  const base = g.p.length / 3
  for (let i = 0; i < n; i++) {
    const T = tangents[i]
    if (i > 0) {
      N = vsub(N, vmul(T, vdot(N, T)))
      const l = vlen(N)
      if (l < 1e-5) N = vnorm(vcross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
      else N = vmul(N, 1 / l)
    }
    const B = vcross(N, T)
    const t = opts.tArr ? opts.tArr[i] : i / (n - 1)
    for (let j = 0; j < sides; j++) {
      const th = (j / sides) * TAU
      const rf = opts.ridge ? opts.ridge(t, th, i) : 1
      const rr = radii[i] * rf
      const cs = Math.cos(th), sn = Math.sin(th)
      const x = pts[i][0] + (N[0] * cs + B[0] * sn) * rr
      const y = pts[i][1] + (N[1] * cs + B[1] * sn) * rr
      const z = pts[i][2] + (N[2] * cs + B[2] * sn) * rr
      const col = opts.color ? opts.color(t, th, rf, i) : [0.2, 0.16, 0.1]
      g.v(x, y, z, col)
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const j1 = (j + 1) % sides
      const a = base + i * sides + j, b = base + i * sides + j1
      const c = base + (i + 1) * sides + j1, d = base + (i + 1) * sides + j
      g.tri(a, b, c); g.tri(a, c, d)
    }
  }
  if (opts.capEnd) {
    const last = n - 1
    const c = g.v(pts[last][0] + tangents[last][0] * 0.05, pts[last][1] + tangents[last][1] * 0.05, pts[last][2] + tangents[last][2] * 0.05, opts.capColor || [0.2, 0.16, 0.1])
    for (let j = 0; j < sides; j++) {
      const j1 = (j + 1) % sides
      g.tri(c, base + last * sides + j, base + last * sides + j1)
    }
  }
  if (opts.capStart) {
    const c = g.v(pts[0][0], pts[0][1], pts[0][2], opts.capColor || [0.12, 0.1, 0.07])
    for (let j = 0; j < sides; j++) {
      const j1 = (j + 1) % sides
      g.tri(c, base + j1, base + j)
    }
  }
}

// ---------------------------------------------------------------------------
// bark colouring (shared by trunk / roots / branches)
// ---------------------------------------------------------------------------
function barkColour(t, th, rf, seed, opts = {}) {
  const crest = smoothstep(0.86, 1.13, rf)
  let c = mix3(BARK.furrow, BARK.mid, smoothstep(0.80, 1.02, rf))
  c = mix3(c, BARK.crest, crest * 0.78)
  const grain = vnoise2((th / TAU) * 34 + 3, t * 68 + 1, seed + 9)
  c = mul3(c, 0.82 + 0.36 * grain)
  const lic = smoothstep(0.61, 0.83, vnoise2((th / TAU) * 5.2 + 2, t * 10 + 1, seed + 21))
  c = mix3(c, BARK.lichen, lic * 0.42)
  const moss = Math.exp(-t * 7.5) * smoothstep(0.42, 0.78, vnoise2((th / TAU) * 6 + 1, t * 15 + 7, seed + 31))
  c = mix3(c, BARK.moss, moss * 0.72)
  if (opts.dead) c = mix3(c, BARK.dead, 0.55)
  if (opts.dark) c = mul3(c, opts.dark)
  return clamp3(c)
}

// ---------------------------------------------------------------------------
// icosphere core blob for a needle pad (gives the cloud volume, dark interior)
// ---------------------------------------------------------------------------
const ICO_T = (1 + Math.sqrt(5)) / 2
const ICO_BASE = [
  [-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0],
  [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T],
  [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1],
]
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]
const ICO_VERTS0 = ICO_BASE.map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l] })
function icoGeometry(subdiv) {
  let verts = ICO_VERTS0.map((v) => v.slice())
  let faces = ICO_FACES.map((f) => f.slice())
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map()
    const next = []
    const mid = (a, b) => {
      const key = a < b ? a + '|' + b : b + '|' + a
      if (cache.has(key)) return cache.get(key)
      const v = vnorm(vadd(verts[a], verts[b]))
      verts.push(v)
      const idx = verts.length - 1
      cache.set(key, idx)
      return idx
    }
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
    }
    faces = next
  }
  return { verts, faces }
}
const icoCache = new Map()
function getIco(subdiv) { if (!icoCache.has(subdiv)) icoCache.set(subdiv, icoGeometry(subdiv)); return icoCache.get(subdiv) }

function addCoreBlob(g, c, rx, ry, rz, seed, detail) {
  const ico = getIco(detail.coreSubdiv)
  const base = g.p.length / 3
  for (let k = 0; k < ico.verts.length; k++) {
    const d = ico.verts[k]
    const lump = 1 + 0.24 * Math.sin(d[0] * 4.3 + seed * 0.013) + 0.17 * Math.sin(d[1] * 5.7 + seed * 0.021) + 0.13 * Math.sin(d[2] * 4.9 + seed * 0.017)
    const x = c[0] + d[0] * rx * lump, y = c[1] + d[1] * ry * lump, z = c[2] + d[2] * rz * lump
    const up = d[1] * 0.5 + 0.5
    const fc = 0.72 + 0.35 * up + 0.16 * Math.sin(k * 2.3 + seed)
    g.v(x, y, z, clamp3(mix3(NEEDLE.coreDark, NEEDLE.coreLight, up * 0.9).map((v) => v * fc)))
  }
  for (const f of ico.faces) {
    const A = ico.verts[f[0]], Bv = ico.verts[f[1]], Cv = ico.verts[f[2]]
    const n = vcross(vsub(Bv, A), vsub(Cv, A))
    const outward = n[0] * (A[0] + Bv[0] + Cv[0]) + n[1] * (A[1] + Bv[1] + Cv[1]) + n[2] * (A[2] + Bv[2] + Cv[2]) > 0
    if (outward) g.tri(base + f[0], base + f[2], base + f[1])
    else g.tri(base + f[0], base + f[1], base + f[2])
  }
}

// ---------------------------------------------------------------------------
// needle spray: a shoot along `dir` carrying N long needle blades (real triangles)
// ---------------------------------------------------------------------------
function addSpray(g, P, dir, len, rng, needleCount, detail, paletteShift = 0) {
  const d = vnorm(dir)
  const ref = Math.abs(d[1]) > 0.85 ? [1, 0, 0] : [0, 1, 0]
  const U = vnorm(vcross(d, ref))
  const W = vcross(d, U)
  const roll0 = rng() * TAU
  const grad = rng()
  const yellow = rng() < 0.13 ? 1 : 0
  for (let k = 0; k < needleCount; k++) {
    const f = needleCount === 1 ? 0.5 : k / (needleCount - 1)
    const along = (0.04 + 0.62 * f) * len
    const origin = [P[0] + d[0] * along, P[1] + d[1] * along, P[2] + d[2] * along]
    const roll = roll0 + k * 2.39996 + (rng() - 0.5) * 0.9
    const side = [U[0] * Math.cos(roll) + W[0] * Math.sin(roll), U[1] * Math.cos(roll) + W[1] * Math.sin(roll), U[2] * Math.cos(roll) + W[2] * Math.sin(roll)]
    const a = (0.48 + 0.5 * rng()) * (1 - 0.22 * f)
    const nd = vnorm([d[0] * Math.cos(a) + side[0] * Math.sin(a), d[1] * Math.cos(a) + side[1] * Math.sin(a), d[2] * Math.cos(a) + side[2] * Math.sin(a)])
    const nl = len * (0.55 + 0.5 * rng()) * (1 - 0.32 * f)
    const tip = [origin[0] + nd[0] * nl, origin[1] + nd[1] * nl - 0.028 * nl, origin[2] + nd[2] * nl]
    let wv = vcross(nd, [0, 1, 0])
    if (vlen(wv) < 1e-4) wv = U
    wv = vnorm(wv)
    const hw = detail.needleW * (0.7 + 0.65 * rng())
    const bc = NEEDLE.base
    let tipC
    if (yellow) tipC = mix3(NEEDLE.tipB, NEEDLE.tipC, 0.6 + 0.4 * grad)
    else tipC = mix3(NEEDLE.tipA, NEEDLE.tipB, clamp(grad + paletteShift * 0.05, 0, 1))
    tipC = mul3(tipC, 0.82 + 0.36 * rng())
    const i0 = g.v(origin[0] - wv[0] * hw, origin[1] - wv[1] * hw, origin[2] - wv[2] * hw, bc)
    const i1 = g.v(origin[0] + wv[0] * hw, origin[1] + wv[1] * hw, origin[2] + wv[2] * hw, bc)
    const i2 = g.v(tip[0], tip[1], tip[2], clamp3(tipC))
    g.tri(i0, i1, i2)
  }
}

/** A foliage pad: dark lumpy core + many needle shoots distributed over a flat-ish ellipsoid. */
function addPad(ctx, c, rx, ry, rz, opts = {}) {
  const { needles, detail } = ctx
  const seed = opts.seed ?? 1
  const rng = mulberry32(seed)
  const ryE = ry * 1.45
  addCoreBlob(needles, [c[0], c[1] + ryE * 0.1, c[2]], rx * 0.5, ryE * 0.5, rz * 0.5, seed, detail)
  const area = Math.PI * rx * rz
  let n = Math.round(area * detail.shootsPerM2)
  if (opts.shootScale) n = Math.round(n * opts.shootScale)
  n = Math.max(8, n)
  const lenBase = detail.shootLen * (0.85 + 0.25 * Math.min(1, (rx + rz) / 4))
  for (let s = 0; s < n; s++) {
    const u = Math.pow(rng(), 0.72)
    const phi = rng() * TAU
    const q = Math.sqrt(u)
    const sx = q * rx * Math.cos(phi)
    const sz = q * rz * Math.sin(phi)
    const dome = Math.sqrt(Math.max(0, 1 - u))
    const sy = ryE * (0.2 + 0.8 * dome) * (0.66 + 0.34 * rng())
    const P = [c[0] + sx, c[1] + sy, c[2] + sz]
    let nx = sx / (rx * rx), ny = sy / (ryE * ryE), nz = sz / (rz * rz)
    let dx = nx * 0.9 + (rng() - 0.5) * 0.7
    let dy = ny * 0.9 + 0.3 + (rng() - 0.5) * 0.45
    let dz = nz * 0.9 + (rng() - 0.5) * 0.7
    if (u > 0.78 && rng() < 0.45) dy -= 0.6
    if (u < 0.3) { dx *= 0.5; dz *= 0.5; dy += 0.5 }
    const dir = vnorm([dx, dy, dz])
    const len = lenBase * (0.62 + 0.6 * rng())
    addSpray(needles, P, dir, len, rng, detail.needles, detail, opts.paletteShift ?? 0)
  }
  // underside fringe: hanging needle sprays hide the dark core from below
  const underN = Math.max(4, Math.round(n * 0.2))
  for (let s = 0; s < underN; s++) {
    const u = 0.45 + 0.55 * rng()
    const phi = rng() * TAU
    const q = Math.sqrt(u)
    const sx = q * rx * Math.cos(phi) * 0.9
    const sz = q * rz * Math.sin(phi) * 0.9
    const dome = Math.sqrt(Math.max(0, 1 - u))
    const P = [c[0] + sx, c[1] - ryE * (0.05 + 0.22 * rng()) * (0.35 + dome), c[2] + sz]
    const dir = vnorm([sx * 0.55 + (rng() - 0.5) * 0.7, -0.38 - 0.3 * rng(), sz * 0.55 + (rng() - 0.5) * 0.7])
    addSpray(needles, P, dir, lenBase * (0.72 + 0.45 * rng()), rng, detail.needles, detail, opts.paletteShift ?? 0)
  }
}
// ---------------------------------------------------------------------------
// detail tiers (the same tree specs drive both; standard is a real LOD recipe)
// ---------------------------------------------------------------------------
const TIERS = {
  high: {
    trunkSides: 32, trunkRings: 88, rootSides: 10, rootRings: 20,
    limbSides: 12, limbSegPerM: 5.5, subSides: 8, subSegPerM: 4.5, twigSides: 5,
    shootsPerM2: 26, needles: 12, shootLen: 0.58, needleW: 0.0125,
    coreSubdiv: 1,
  },
  standard: {
    trunkSides: 14, trunkRings: 30, rootSides: 6, rootRings: 8,
    limbSides: 6, limbSegPerM: 2.4, subSides: 4, subSegPerM: 2.0, twigSides: 4,
    shootsPerM2: 7.0, needles: 7, shootLen: 0.84, needleW: 0.026,
    coreSubdiv: 0,
  },
}

// ---------------------------------------------------------------------------
// trunk: centreline, radius, bark ridges
// ---------------------------------------------------------------------------
function trunkCenter(spec, t) {
  const tr = spec.trunk
  let x = (tr.leanX || 0) * Math.pow(t, tr.leanPow || 1.6)
  let z = (tr.leanZ || 0) * Math.pow(t, tr.leanPow || 1.6)
  const bs = tr.bendScale ?? 1
  for (const b of tr.bends || []) {
    const s = Math.sin(t * Math.PI * b.f + b.ph) - Math.sin(b.ph)
    x += (b.x || 0) * s * bs
    z += (b.z || 0) * s * bs
  }
  return [x, tr.height * t, z]
}
function trunkRadius(spec, t) {
  const tr = spec.trunk
  let r = (tr.rTop + (tr.rBase - tr.rTop) * Math.pow(1 - t, tr.taperPow ?? 1.25)) * (tr.thickScale ?? 1)
  for (const b of tr.bulges || []) {
    const d = (t - b.t) / b.w
    r *= 1 + b.a * Math.exp(-d * d)
  }
  return r
}
function trunkRidge(spec, t, th) {
  const tr = spec.trunk
  const ph = tr.ph || [0.3, 1.7, 4.2, 0.8]
  const tw = tr.twist ?? 0.45
  const amp = tr.ridgeAmp ?? 1
  let v = 0.155 * Math.sin(5 * th + TAU * tw * t + ph[0])
        + 0.09 * Math.sin(9 * th - TAU * tw * 1.35 * t + ph[1])
        + 0.045 * Math.sin(14 * th + TAU * tw * 0.8 * t + ph[2])
  v += 0.13 * (vnoise2((th / TAU) * 9 + 0.5, t * 15 + 3, spec.seed) - 0.5)
  v += 0.065 * (vnoise2((th / TAU) * 24, t * 40 + 1, spec.seed + 4) - 0.5)
  const fl = Math.exp(-t * 16) * (tr.flare ?? 1)
  v += fl * (0.16 * Math.sin(4 * th + ph[3]) + 0.05 * Math.sin(7 * th + 2))
  return 1 + v * amp * (1 - 0.3 * smoothstep(0.8, 1, t))
}

function buildTrunk(ctx, spec) {
  const { bark, detail } = ctx
  const N = detail.trunkRings
  const pts = [], radii = [], tArr = []
  const c0 = trunkCenter(spec, 0)
  pts.push([c0[0], c0[1] - 0.55, c0[2]]); radii.push(trunkRadius(spec, 0) * 0.92); tArr.push(0)
  for (let i = 0; i <= N; i++) {
    const t = Math.pow(i / N, 1.05)
    pts.push(trunkCenter(spec, t)); radii.push(trunkRadius(spec, t)); tArr.push(t)
  }
  addTube(bark, pts, radii, detail.trunkSides, {
    tArr,
    ridge: (t, th) => trunkRidge(spec, t, th),
    color: (t, th, rf) => barkColour(t, th, rf, spec.seed),
    capEnd: true,
    capColor: [0.21, 0.17, 0.12],
  })
}

function buildRoots(ctx, spec) {
  const { bark, detail } = ctx
  const rt = spec.roots || {}
  const count = rt.count ?? 5
  const c0 = trunkCenter(spec, 0)
  for (let k = 0; k < count; k++) {
    const rng = mulberry32(seedOf(spec.id, 'root', k))
    const az0 = (k / count) * TAU + (rt.az0 ?? 0.4) + (rng() - 0.5) * 0.55
    const len = (rt.len ?? 2.4) * (0.72 + 0.6 * rng())
    const y0 = 0.52 + 0.38 * rng()
    const rStart = (rt.thick ?? 1) * (0.17 + 0.12 * rng())
    const ph = rng() * TAU
    const drift = (rng() - 0.5) * 0.9
    const n = detail.rootRings
    const pts = [], radii = [], tArr = []
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const az = az0 + drift * Math.sin(u * 2.1 + ph) + (rng() - 0.5) * 0.16
      const d = trunkRadius(spec, 0) * 0.42 + len * Math.pow(u, 0.82)
      const y = y0 * Math.pow(1 - u, 1.8) - 0.95 * Math.pow(u, 0.72) + 0.05 * Math.sin(u * 7 + ph)
      pts.push([c0[0] + Math.cos(az) * d, y, c0[2] + Math.sin(az) * d])
      radii.push(rStart * Math.pow(1 - u, 1.05) + 0.02)
      tArr.push(u)
    }
    addTube(bark, pts, radii, detail.rootSides, {
      tArr,
      ridge: (t, th) => 1 + 0.12 * Math.sin(3 * th + t * 5 + ph) + 0.06 * Math.sin(6 * th - t * 8 + ph * 2),
      color: (t, th, rf) => barkColour(0.06 + t * 0.14, th, rf, spec.seed + 77, { dark: 0.88 }),
      capEnd: true,
      capColor: [0.12, 0.095, 0.06],
    })
  }
}

// ---------------------------------------------------------------------------
// branches + pads
// ---------------------------------------------------------------------------
function samplePath(pts, f) {
  const x = clamp(f, 0, 1) * (pts.length - 1)
  const i = Math.min(pts.length - 2, Math.floor(x))
  return vlerp(pts[i], pts[i + 1], x - i)
}

function makeLimb(pts, spec, detail) {
  const r0 = spec.r0, rEnd = spec.rEnd ?? 0.026
  const radii = []
  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1)
    radii.push(rEnd + (r0 - rEnd) * Math.pow(1 - t, spec.taper ?? 0.8))
  }
  return radii
}

function buildLimbPath(start, spec, detail) {
  const n = Math.max(5, Math.round(spec.len * (spec.segPerM ?? detail.limbSegPerM))) + 1
  const pts = [start.slice()]
  const az = spec.az * DEG, elev = spec.elev * DEG
  const curl = (spec.curl ?? 0) * DEG, curlPow = spec.curlPow ?? 1.4
  const wave = (spec.wave ?? 0) * DEG, wf = spec.waveFreq ?? 1.35, wp = spec.wavePh ?? 0
  const azWave = (spec.azWave ?? 0) * DEG, af = spec.azFreq ?? 1.2, ap = spec.azPh ?? 0
  let p = start.slice()
  for (let i = 1; i < n; i++) {
    const t = (i - 0.5) / (n - 1)
    const el = elev + curl * Math.pow(t, curlPow) + wave * Math.sin(t * Math.PI * wf + wp) * Math.sin(t * Math.PI)
    const a = az + azWave * Math.sin(t * Math.PI * af + ap) * Math.sin(t * Math.PI)
    const d = [Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)]
    p = vadd(p, vmul(d, spec.len / (n - 1)))
    pts.push(p)
  }
  const radii = []
  const rEnd = spec.rEnd ?? 0.026
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    radii.push(rEnd + (spec.r0 - rEnd) * Math.pow(1 - t, spec.taper ?? 0.8))
  }
  return { pts, radii, n }
}

function buildLimb(ctx, start, spec, key) {
  const { bark, detail, specFor } = ctx
  const isSub = !!spec.sub
  const segPerM = isSub ? detail.subSegPerM : detail.limbSegPerM
  const sides = spec.sides ?? (isSub ? detail.subSides : detail.limbSides)
  const { pts, radii, n } = buildLimbPath(start, { ...spec, segPerM }, detail)
  const tArr = pts.map((_, i) => i / (n - 1))
  const ph = (seedOf(specFor.id, key) % 1000) / 1000 * TAU
  addTube(bark, pts, radii, sides, {
    tArr,
    ridge: (t, th) => 1 + 0.10 * Math.sin(3 * th + 5.5 * t + ph) + 0.05 * Math.sin(6 * th - 8.0 * t + ph * 2),
    color: (t, th, rf) => barkColour(0.02 + 0.55 * t, th, rf, specFor.seed + 13, { dead: !!spec.dead, dark: spec.dead ? 0.9 : 1 }),
    capEnd: true,
    capColor: spec.dead ? [0.24, 0.21, 0.16] : [0.20, 0.16, 0.11],
  })
  for (const pad of spec.pads || []) {
    const cp = samplePath(pts, pad.f)
    const c = [cp[0] + (pad.dx ?? 0), cp[1] + (pad.dy ?? 0.3), cp[2] + (pad.dz ?? 0)]
    addPad(ctx, c, pad.rx, pad.ry ?? 0.55, pad.rz, {
      seed: pad.seed ?? seedOf(specFor.id, key, 'pad', pad.f),
      shootScale: pad.shootScale,
      paletteShift: pad.paletteShift,
    })
  }
  for (let si = 0; si < (spec.subs || []).length; si++) {
    const sub = spec.subs[si]
    const cp = samplePath(pts, sub.f)
    buildLimb(ctx, cp, { ...sub, sub: true }, key + '.s' + si)
  }
  return pts
}

// ---------------------------------------------------------------------------
// tree specs (dimensions follow published facts; geometry is an artistic rebuild)
// ---------------------------------------------------------------------------
const pad = (f, rx, ry, rz, dy = 0.34, extra = {}) => ({ f, rx, ry, rz, dy, ...extra })

function buildSpecs() {
  return [
    {
      id: 'wangren-song', name: '望人松', nameEn: 'Wangren Pine', aliases: ['迎客松', '泰山迎客松'],
      ageYears: 500, heightM: 7.52, crownEWM: 14.8, crownNSM: 15.0, breastDiameterM: 0.771, baseDiameterM: 0.882,
      blurb: '泰山三大标志之一；主干略向东南倾斜，三个主枝，树冠华盖状伞形，招手枝微下垂。',
      sourceRefs: ['https://tsgw.taian.gov.cn/art/2026/1/21/art_363606_10320228.html'],
      seed: 0x51a1e1,
      trunk: {
        height: 4.95, rBase: 0.441, rTop: 0.17, taperPow: 1.25, thickScale: 1.08, bendScale: 0.62,
        leanX: 0.75, leanZ: -0.25, leanPow: 1.55,
        bends: [ { x: 0.34, z: 0.16, f: 1.4, ph: 0.4 }, { x: -0.2, z: -0.2, f: 2.2, ph: 1.2 } ],
        twist: 0.34, ridgeAmp: 0.95, ph: [0.3, 1.9, 4.2, 0.8],
        bulges: [ { t: 0.2, a: 0.055, w: 0.05 }, { t: 0.55, a: 0.085, w: 0.06 } ],
      },
      roots: { count: 6, len: 2.5, thick: 1.0, az0: 0.3 },
      limbs: [
        { // 招手枝：臂状横伸，中段微垂，梢头再起
          key: 'arm', at: 0.64, az: 0, elev: 3, len: 5.25, r0: 0.245, curl: -8, curlPow: 1.3,
          wave: 4.5, waveFreq: 1.4, azWave: 7, azFreq: 1.2,
          pads: [ pad(0.34, 1.75, 0.5, 1.5, 0.3), pad(0.56, 1.95, 0.56, 1.65, 0.32), pad(0.78, 2.0, 0.58, 1.65, 0.34), pad(0.97, 1.7, 0.52, 1.4, 0.34) ],
          subs: [
            { f: 0.6, az: 27, elev: 25, len: 2.1, r0: 0.105, curl: 9, pads: [ pad(0.7, 1.4, 0.45, 1.2, 0.26), pad(1.0, 1.25, 0.42, 1.1, 0.3) ] },
            { f: 0.86, az: -34, elev: 22, len: 2.2, r0: 0.105, curl: 8, pads: [ pad(0.55, 1.3, 0.43, 1.15, 0.26), pad(1.0, 1.2, 0.42, 1.05, 0.28) ] },
            { f: 0.95, az: 22, elev: 38, len: 1.75, r0: 0.09, curl: 12, pads: [ pad(1.0, 1.2, 0.42, 1.05, 0.26) ] },
          ],
        },
        {
          key: 'north', at: 0.72, az: 98, elev: 20, len: 5.9, r0: 0.225, curl: 8,
          wave: 3.5, azWave: 6,
          pads: [ pad(0.3, 1.75, 0.52, 1.55), pad(0.52, 1.95, 0.56, 1.7), pad(0.74, 2.0, 0.58, 1.7), pad(0.95, 1.65, 0.5, 1.4) ],
          subs: [ { f: 0.42, az: 68, elev: 28, len: 1.95, r0: 0.095, curl: 8, pads: [ pad(0.7, 1.35, 0.44, 1.15, 0.26), pad(1.0, 1.2, 0.42, 1.05, 0.28) ] }, { f: 0.66, az: 127, elev: 24, len: 1.9, r0: 0.09, curl: 8, pads: [ pad(1.0, 1.2, 0.42, 1.05, 0.26) ] } ],
        },
        {
          key: 'southwest', at: 0.82, az: 236, elev: 15, len: 5.8, r0: 0.215, curl: 8,
          wave: 3.5, azWave: 6,
          pads: [ pad(0.32, 1.8, 0.52, 1.5), pad(0.54, 1.85, 0.54, 1.55), pad(0.76, 1.85, 0.55, 1.55), pad(0.96, 1.45, 0.46, 1.3) ],
          subs: [ { f: 0.58, az: 270, elev: 26, len: 1.85, r0: 0.09, curl: 8, pads: [ pad(0.7, 1.3, 0.42, 1.1, 0.26), pad(1.0, 1.15, 0.4, 1.05, 0.28) ] } ],
        },
        {
          key: 'west', at: 0.78, az: 178, elev: 19, len: 4.2, r0: 0.16, curl: 8,
          pads: [ pad(0.5, 1.45, 0.46, 1.25), pad(0.78, 1.5, 0.48, 1.28), pad(0.97, 1.25, 0.4, 1.05) ],
        },
        {
          key: 'back', at: 0.92, az: 305, elev: 26, len: 3.2, r0: 0.15, curl: 8,
          pads: [ pad(0.6, 1.4, 0.45, 1.2), pad(1.0, 1.35, 0.44, 1.15) ],
        },
        {
          key: 'leader', at: 1.0, az: 34, elev: 66, len: 1.45, r0: 0.12, curl: 8, segPerM: 5,
          pads: [ pad(0.55, 1.3, 0.44, 1.15, 0.25), pad(0.95, 1.35, 0.44, 1.15, 0.3) ],
        },
      ],
    },
    {
      id: 'wudaifu-song-a', name: '五大夫松·南株', nameEn: 'Wudaifu Pine (South)', aliases: ['秦松挺秀·南株'],
      ageYears: 300, heightM: 5.2, crownEWM: 15.0, crownNSM: 10.3, breastDiameterM: 0.48, baseDiameterM: 0.58,
      blurb: '五大夫松南株：约 3 米处分三枝，一枝平伸；冠幅东西约 15 m、南北约 10.3 m。',
      sourceRefs: ['http://lyj.taian.gov.cn/art/2016/12/23/art_47485_3423545.html', 'http://tsgw.taian.gov.cn/art/2021/6/17/art_162237_10286454.html'],
      seed: 0x51a2e2,
      trunk: {
        height: 3.05, rBase: 0.30, rTop: 0.165, taperPow: 1.15, thickScale: 1.06, bendScale: 0.62,
        leanX: 0.3, leanZ: -0.14, leanPow: 1.5,
        bends: [ { x: 0.2, z: 0.12, f: 1.8, ph: 0.5 }, { x: -0.14, z: 0.12, f: 2.6, ph: 1.4 } ],
        twist: 0.42, ridgeAmp: 1.0, ph: [1.1, 2.4, 5.0, 0.2],
        bulges: [ { t: 0.36, a: 0.09, w: 0.06 }, { t: 0.7, a: 0.07, w: 0.05 } ],
      },
      roots: { count: 5, len: 2.2, thick: 1.05, az0: 0.8 },
      limbs: [
        {
          key: 'east', at: 0.9, az: 0, elev: 1, len: 6.35, r0: 0.195, curl: -3, curlPow: 1.3,
          wave: 4, azWave: 5,
          pads: [ pad(0.28, 1.7, 0.48, 1.45, 0.3), pad(0.48, 1.9, 0.52, 1.6, 0.32), pad(0.68, 2.0, 0.55, 1.65, 0.34), pad(0.86, 1.85, 0.52, 1.5, 0.34), pad(1.0, 1.5, 0.46, 1.3, 0.36) ],
          subs: [
            { f: 0.4, az: 32, elev: 22, len: 2.15, r0: 0.09, curl: 9, pads: [ pad(0.7, 1.35, 0.42, 1.15, 0.26), pad(1.0, 1.25, 0.4, 1.05, 0.28) ] },
            { f: 0.64, az: -34, elev: 22, len: 2.05, r0: 0.09, curl: 9, pads: [ pad(0.7, 1.3, 0.42, 1.1, 0.26), pad(1.0, 1.2, 0.4, 1.05, 0.28) ] },
          ],
        },
        {
          key: 'west', at: 0.97, az: 172, elev: 12, len: 5.1, r0: 0.16, curl: 8,
          pads: [ pad(0.42, 1.6, 0.46, 1.4), pad(0.72, 1.7, 0.48, 1.45), pad(0.98, 1.4, 0.42, 1.2) ],
          subs: [ { f: 0.55, az: 204, elev: 24, len: 1.7, r0: 0.075, curl: 8, pads: [ pad(1.0, 1.15, 0.38, 1.0, 0.25) ] } ],
        },
        {
          key: 'south', at: 1.0, az: 252, elev: 14, len: 4.4, r0: 0.15, curl: 9,
          pads: [ pad(0.45, 1.55, 0.46, 1.35), pad(0.74, 1.65, 0.48, 1.4), pad(1.0, 1.35, 0.42, 1.15) ],
        },
        {
          key: 'north', at: 0.96, az: 108, elev: 12, len: 3.5, r0: 0.13, curl: 9,
          pads: [ pad(0.5, 1.45, 0.42, 1.2), pad(0.8, 1.5, 0.44, 1.2), pad(1.0, 1.15, 0.38, 1.0) ],
        },
        { key: 'leader', at: 1.0, az: 38, elev: 58, len: 1.15, r0: 0.095, curl: 6, pads: [ pad(0.6, 1.05, 0.36, 0.92, 0.22), pad(0.98, 1.05, 0.36, 0.92, 0.26) ] },
      ],
    },
    {
      id: 'wudaifu-song-b', name: '五大夫松·北株', nameEn: 'Wudaifu Pine (North)', aliases: ['秦松挺秀·北株'],
      ageYears: 300, heightM: 6.2, crownEWM: 13.0, crownNSM: 10.3, breastDiameterM: 0.484, baseDiameterM: 0.60,
      blurb: '五大夫松北株：约 3.2 米处分三枝（南、东、西北）；与南株南北并列、相距约 9 m。',
      sourceRefs: ['http://lyj.taian.gov.cn/art/2016/12/23/art_47485_3423545.html', 'http://tsgw.taian.gov.cn/art/2021/6/17/art_162237_10286454.html'],
      seed: 0x51a3e3,
      trunk: {
        height: 3.3, rBase: 0.305, rTop: 0.17, taperPow: 1.15, thickScale: 1.06, bendScale: 0.62,
        leanX: -0.22, leanZ: 0.2, leanPow: 1.5,
        bends: [ { x: -0.22, z: 0.12, f: 1.7, ph: 0.8 }, { x: 0.15, z: -0.14, f: 2.4, ph: 0.2 } ],
        twist: -0.4, ridgeAmp: 1.0, ph: [2.0, 0.8, 3.3, 1.5],
        bulges: [ { t: 0.42, a: 0.08, w: 0.06 }, { t: 0.72, a: 0.06, w: 0.05 } ],
      },
      roots: { count: 5, len: 2.3, thick: 1.05, az0: 2.1 },
      limbs: [
        {
          key: 'south', at: 0.9, az: 86, elev: 5, len: 5.6, r0: 0.19, curl: 2, curlPow: 1.3,
          pads: [ pad(0.32, 1.65, 0.47, 1.4, 0.3), pad(0.55, 1.8, 0.5, 1.5, 0.32), pad(0.78, 1.8, 0.52, 1.5, 0.34), pad(0.97, 1.45, 0.45, 1.25, 0.34) ],
          subs: [
            { f: 0.48, az: 60, elev: 22, len: 1.95, r0: 0.085, curl: 8, pads: [ pad(0.7, 1.3, 0.4, 1.1, 0.26), pad(1.0, 1.2, 0.4, 1.05, 0.28) ] },
            { f: 0.8, az: 124, elev: 18, len: 1.8, r0: 0.08, curl: 8, pads: [ pad(1.0, 1.15, 0.38, 1.0, 0.25) ] },
          ],
        },
        {
          key: 'east', at: 0.97, az: 2, elev: 12, len: 4.7, r0: 0.155, curl: 8,
          pads: [ pad(0.46, 1.6, 0.46, 1.4), pad(0.74, 1.7, 0.48, 1.4), pad(1.0, 1.35, 0.42, 1.15) ],
        },
        {
          key: 'northwest', at: 1.0, az: 215, elev: 16, len: 4.95, r0: 0.16, curl: 8,
          pads: [ pad(0.42, 1.65, 0.46, 1.4), pad(0.72, 1.7, 0.48, 1.45), pad(0.98, 1.35, 0.42, 1.2) ],
          subs: [ { f: 0.58, az: 245, elev: 24, len: 1.7, r0: 0.075, curl: 8, pads: [ pad(1.0, 1.1, 0.36, 0.95, 0.25) ] } ],
        },
        { key: 'leader', at: 1.0, az: 140, elev: 64, len: 1.65, r0: 0.11, curl: 6, pads: [ pad(0.55, 1.2, 0.42, 1.05, 0.24), pad(0.98, 1.25, 0.43, 1.05, 0.28) ] },
      ],
    },
    {
      id: 'duisong-song-tall', name: '对松山·云端高松', nameEn: 'Duisong Pine (Tall)', aliases: ['对松山油松'],
      ageYears: 260, heightM: 11.2, crownEWM: 9.4, crownNSM: 9.0, breastDiameterM: 0.62, baseDiameterM: 0.74,
      blurb: '对松山天然油松林：树高 6–12 m、树干多弯曲、树冠四面开展；此株取高直形态，轮生层叠。',
      sourceRefs: ['https://wapbaike.baidu.com/item/%E5%AF%B9%E6%9D%BE%E5%B1%B1/1976369'],
      seed: 0x51a4e4,
      trunk: {
        height: 8.9, rBase: 0.37, rTop: 0.085, taperPow: 1.3, thickScale: 1.05, bendScale: 0.62,
        leanX: 0.35, leanZ: -0.2, leanPow: 1.7,
        bends: [ { x: 0.42, z: 0.25, f: 1.5, ph: 0.3 }, { x: -0.25, z: -0.18, f: 2.6, ph: 1.1 } ],
        twist: 0.3, ridgeAmp: 0.95, ph: [0.7, 2.2, 4.6, 0.3],
        bulges: [ { t: 0.24, a: 0.06, w: 0.05 }, { t: 0.6, a: 0.05, w: 0.06 } ],
      },
      roots: { count: 6, len: 2.1, thick: 0.9, az0: 0.2 },
      limbs: [
        { key: 'w1a', at: 0.44, az: 22, elev: 16, len: 3.25, r0: 0.145, curl: 9, pads: [ pad(0.5, 1.35, 0.44, 1.2, 0.28), pad(0.82, 1.45, 0.46, 1.25, 0.3), pad(1.0, 1.2, 0.42, 1.05, 0.3) ] },
        { key: 'w1b', at: 0.46, az: 204, elev: 18, len: 3.15, r0: 0.14, curl: 9, pads: [ pad(0.52, 1.3, 0.43, 1.15, 0.28), pad(0.84, 1.4, 0.45, 1.2, 0.3), pad(1.0, 1.15, 0.4, 1.0, 0.3) ] },
        { key: 'w2a', at: 0.585, az: 96, elev: 15, len: 3.0, r0: 0.13, curl: 8, pads: [ pad(0.55, 1.3, 0.42, 1.15, 0.28), pad(0.86, 1.35, 0.44, 1.2, 0.3), pad(1.0, 1.1, 0.4, 1.0, 0.3) ] },
        { key: 'w2b', at: 0.6, az: 286, elev: 14, len: 2.95, r0: 0.125, curl: 8, pads: [ pad(0.55, 1.28, 0.42, 1.12, 0.28), pad(0.85, 1.33, 0.44, 1.18, 0.3), pad(1.0, 1.1, 0.4, 0.98, 0.3) ] },
        { key: 'w3a', at: 0.72, az: 152, elev: 15, len: 2.55, r0: 0.11, curl: 8, pads: [ pad(0.6, 1.22, 0.4, 1.05, 0.26), pad(0.9, 1.2, 0.41, 1.05, 0.28), pad(1.0, 1.0, 0.38, 0.9, 0.28) ] },
        { key: 'w3b', at: 0.74, az: 330, elev: 14, len: 2.5, r0: 0.108, curl: 8, pads: [ pad(0.6, 1.2, 0.4, 1.05, 0.26), pad(0.9, 1.18, 0.4, 1.02, 0.28), pad(1.0, 0.95, 0.36, 0.88, 0.28) ] },
        { key: 'w4a', at: 0.845, az: 48, elev: 18, len: 2.0, r0: 0.085, curl: 8, pads: [ pad(0.62, 1.05, 0.38, 0.92, 0.25), pad(1.0, 0.95, 0.36, 0.85, 0.27) ] },
        { key: 'w4b', at: 0.86, az: 226, elev: 18, len: 1.95, r0: 0.082, curl: 8, pads: [ pad(0.62, 1.0, 0.36, 0.9, 0.25), pad(1.0, 0.9, 0.35, 0.82, 0.27) ] },
        { key: 'w5a', at: 0.945, az: 120, elev: 24, len: 1.4, r0: 0.06, curl: 8, pads: [ pad(0.68, 0.9, 0.34, 0.8, 0.24), pad(1.0, 0.8, 0.32, 0.72, 0.25) ] },
        { key: 'w5b', at: 0.955, az: 282, elev: 24, len: 1.35, r0: 0.058, curl: 8, pads: [ pad(0.68, 0.88, 0.33, 0.78, 0.24), pad(1.0, 0.78, 0.31, 0.7, 0.25) ] },
        { key: 'leader', at: 1.0, az: 8, elev: 78, len: 1.15, r0: 0.06, curl: 5, pads: [ pad(0.62, 0.85, 0.33, 0.75, 0.22), pad(0.98, 0.85, 0.34, 0.75, 0.25) ] },
      ],
    },
    {
      id: 'duisong-song-spread', name: '对松山·崖畔卧松', nameEn: 'Duisong Pine (Spreading)', aliases: ['对松山斜松'],
      ageYears: 380, heightM: 8.4, crownEWM: 10.2, crownNSM: 9.8, breastDiameterM: 0.7, baseDiameterM: 0.86,
      blurb: '对松山崖畔斜干古松：树干多弯曲，枝向四面开展，冠幅约 10 m。',
      sourceRefs: ['https://wapbaike.baidu.com/item/%E5%AF%B9%E6%9D%BE%E5%B1%B1/1976369'],
      seed: 0x51a5e5,
      trunk: {
        height: 5.15, rBase: 0.42, rTop: 0.17, taperPow: 1.2, thickScale: 1.05, bendScale: 0.62,
        leanX: 0.9, leanZ: -0.45, leanPow: 1.6,
        bends: [ { x: 0.42, z: 0.24, f: 1.5, ph: 0.2 }, { x: -0.3, z: 0.2, f: 2.5, ph: 1.3 } ],
        twist: 0.36, ridgeAmp: 1.0, ph: [1.4, 2.7, 4.9, 0.5],
        bulges: [ { t: 0.3, a: 0.07, w: 0.06 }, { t: 0.62, a: 0.06, w: 0.05 } ],
      },
      roots: { count: 6, len: 2.4, thick: 1.0, az0: 1.3 },
      limbs: [
        { key: 'l1', at: 0.68, az: 6, elev: 5, len: 3.9, r0: 0.2, curl: 4, pads: [ pad(0.42, 1.5, 0.45, 1.3, 0.3), pad(0.7, 1.65, 0.48, 1.4, 0.32), pad(0.96, 1.45, 0.44, 1.22, 0.34) ], subs: [ { f: 0.56, az: 32, elev: 22, len: 1.8, r0: 0.08, curl: 8, pads: [ pad(1.0, 1.15, 0.38, 1.0, 0.25) ] } ] },
        { key: 'l2', at: 0.8, az: 100, elev: 13, len: 3.8, r0: 0.19, curl: 8, pads: [ pad(0.45, 1.5, 0.45, 1.3, 0.3), pad(0.72, 1.6, 0.48, 1.35, 0.32), pad(0.98, 1.35, 0.43, 1.18, 0.32) ] },
        { key: 'l3', at: 0.9, az: 190, elev: 8, len: 3.95, r0: 0.18, curl: 5, pads: [ pad(0.45, 1.5, 0.45, 1.3, 0.3), pad(0.72, 1.62, 0.48, 1.35, 0.32), pad(0.98, 1.4, 0.43, 1.2, 0.32) ] },
        { key: 'l4', at: 0.98, az: 282, elev: 15, len: 3.35, r0: 0.16, curl: 9, pads: [ pad(0.5, 1.45, 0.43, 1.25, 0.3), pad(0.78, 1.5, 0.45, 1.25, 0.32), pad(1.0, 1.2, 0.4, 1.05, 0.3) ] },
        { key: 'leader', at: 1.0, az: 45, elev: 68, len: 1.75, r0: 0.115, curl: 6, pads: [ pad(0.55, 1.2, 0.42, 1.05, 0.24), pad(0.98, 1.25, 0.43, 1.05, 0.27) ] },
      ],
    },
    {
      id: 'ancient-pine', name: '岱宗古松', nameEn: 'Ancient Taishan Pine', aliases: ['百年古松'],
      ageYears: 600, heightM: 9.4, crownEWM: 11.8, crownNSM: 11.2, breastDiameterM: 1.05, baseDiameterM: 1.34,
      blurb: '程序化艺术化古松：粗壮扭干、板根外露、虬枝横探，作沿路百年古松的通用精模（不对应某一株实名古树）。',
      sourceRefs: ['http://tsgw.taian.gov.cn/art/2021/6/17/art_162237_10286454.html'],
      seed: 0x51a6e6,
      trunk: {
        height: 6.05, rBase: 0.62, rTop: 0.2, taperPow: 1.15, thickScale: 1.07, bendScale: 0.66,
        leanX: 0.7, leanZ: 0.45, leanPow: 1.6,
        bends: [ { x: 0.55, z: -0.3, f: 1.3, ph: 0.5 }, { x: -0.35, z: 0.3, f: 2.4, ph: 1.3 } ],
        twist: 0.52, ridgeAmp: 1.15, ph: [0.2, 1.1, 3.4, 2.0],
        bulges: [ { t: 0.18, a: 0.15, w: 0.055 }, { t: 0.46, a: 0.1, w: 0.05 }, { t: 0.74, a: 0.08, w: 0.045 } ],
      },
      roots: { count: 7, len: 3.0, thick: 1.35, az0: 0.9 },
      limbs: [
        {
          key: 'arm', at: 0.6, az: 8, elev: 1, len: 4.75, r0: 0.27, curl: -3, curlPow: 1.3,
          wave: 4, azWave: 5,
          pads: [ pad(0.36, 1.8, 0.5, 1.55, 0.3), pad(0.58, 1.95, 0.54, 1.65, 0.32), pad(0.8, 1.85, 0.54, 1.55, 0.34), pad(0.98, 1.5, 0.48, 1.3, 0.34) ],
          subs: [ { f: 0.58, az: 34, elev: 24, len: 2.15, r0: 0.1, curl: 8, pads: [ pad(0.7, 1.35, 0.44, 1.15, 0.26), pad(1.0, 1.25, 0.42, 1.05, 0.28) ] }, { f: 0.82, az: -28, elev: 22, len: 1.95, r0: 0.095, curl: 8, pads: [ pad(1.0, 1.2, 0.4, 1.0, 0.26) ] } ],
        },
        {
          key: 'southwest', at: 0.74, az: 162, elev: 18, len: 4.0, r0: 0.22, curl: 9,
          pads: [ pad(0.44, 1.7, 0.48, 1.45), pad(0.72, 1.75, 0.5, 1.45), pad(0.98, 1.4, 0.44, 1.2) ],
          subs: [ { f: 0.58, az: 196, elev: 25, len: 1.8, r0: 0.085, curl: 8, pads: [ pad(1.0, 1.15, 0.38, 1.0, 0.25) ] } ],
        },
        {
          key: 'west', at: 0.86, az: 255, elev: 22, len: 4.35, r0: 0.2, curl: 8,
          pads: [ pad(0.48, 1.6, 0.46, 1.36), pad(0.75, 1.65, 0.48, 1.36), pad(1.0, 1.3, 0.42, 1.12) ],
        },
        {
          key: 'north', at: 0.95, az: 78, elev: 18, len: 4.0, r0: 0.17, curl: 8,
          pads: [ pad(0.55, 1.45, 0.44, 1.25), pad(0.95, 1.3, 0.42, 1.12) ],
        },
        { key: 'leader', at: 1.0, az: 70, elev: 66, len: 1.75, r0: 0.155, curl: 6, pads: [ pad(0.5, 1.3, 0.44, 1.15, 0.24), pad(0.95, 1.4, 0.46, 1.2, 0.28) ] },
        { key: 'snag', at: 0.9, az: 128, elev: 56, len: 1.9, r0: 0.11, curl: 4, dead: true, pads: [] },
      ],
    },
  ]
}

// ---------------------------------------------------------------------------
// build one tree for one tier
// ---------------------------------------------------------------------------
function buildTree(spec, tier) {
  const detail = TIERS[tier]
  const bark = new Geo(), needles = new Geo()
  const ctx = { bark, needles, detail, specFor: spec }
  buildTrunk(ctx, spec)
  buildRoots(ctx, spec)
  for (const limb of spec.limbs) {
    const start = trunkCenter(spec, limb.at ?? 1)
    buildLimb(ctx, start, limb, limb.key || ('limb' + spec.limbs.indexOf(limb)))
  }
  return { bark, needles }
}

function boundsOf(geo) {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < geo.p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (geo.p[i + k] < min[k]) min[k] = geo.p[i + k]
      if (geo.p[i + k] > max[k]) max[k] = geo.p[i + k]
    }
  }
  return { min, max }
}
// ---------------------------------------------------------------------------
// terrain sampler (identical to the rendered baked height field) + route helpers
// ---------------------------------------------------------------------------
const LAND = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/landscape.json'), 'utf8'))
const HIGH = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/terrain-high.json'), 'utf8'))
const PROFILE = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const WORLD = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const VEG_MANIFEST = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/vegetation/manifest.json'), 'utf8'))
const VEG_ZONE_FILES = VEG_MANIFEST.zones.map((z) => JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape', z.file), 'utf8')))
const C = LAND.terrain.cornersXZ
const NW = C.nw, NE = C.ne, SW = C.sw, SE = C.se
function uvAtXZ(x, z) {
  const bx = NE[0] - NW[0], bz = NE[1] - NW[1], cx = SW[0] - NW[0], cz = SW[1] - NW[1]
  const dx = NW[0] - NE[0] - SW[0] + SE[0], dz = NW[1] - NE[1] - SW[1] + SE[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 14; k++) {
    const px = NW[0] + bx * u + cx * v + dx * u * v, pz = NW[1] + bz * u + cz * v + dz * u * v
    const ex = x - px, ez = z - pz
    const au = bx + dx * v, az = bz + dz * v, bu = cx + dx * u, bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-12) return null
    u += (ex * bz2 - bu * ez) / det; v += (au * ez - ex * az) / det
  }
  return [u, v]
}
function zoneTerrainH(zone, x, z) {
  if (x < zone.x0 || x > zone.x1 || z < zone.z0 || z > zone.z1) return null
  const fi = (x - zone.x0) / zone.stepM, fj = (z - zone.z0) / zone.stepM
  const i = Math.min(zone.cols - 2, Math.max(0, Math.floor(fi))), j = Math.min(zone.rows - 2, Math.max(0, Math.floor(fj)))
  const fx = fi - i, fy = fj - j
  const h00 = zone.heights[j * zone.cols + i], h10 = zone.heights[j * zone.cols + i + 1]
  const h01 = zone.heights[(j + 1) * zone.cols + i], h11 = zone.heights[(j + 1) * zone.cols + i + 1]
  return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fy)
}
/** W9 terrain-fusion benches: same triangulated aligned-grid sampler as scripts/terrain-fusion-lib.mjs. */
function alignedGridH(grid, x, z) {
  const dx = grid.dx ?? grid.stepM, dz = grid.dz ?? grid.stepM
  if (x < grid.x0 || x > grid.x0 + (grid.cols - 1) * dx || z < grid.z0 || z > grid.z0 + (grid.rows - 1) * dz) return null
  const fi = Math.min(grid.cols - 1 - 1e-9, Math.max(0, (x - grid.x0) / dx))
  const fj = Math.min(grid.rows - 1 - 1e-9, Math.max(0, (z - grid.z0) / dz))
  const i = Math.min(grid.cols - 2, Math.floor(fi)), j = Math.min(grid.rows - 2, Math.floor(fj))
  const fx = fi - i, fy = fj - j
  const a = j * grid.cols + i, bb = a + 1, c = a + grid.cols, d = c + 1
  const ha = grid.heights[a], hb = grid.heights[bb], hc = grid.heights[c], hd = grid.heights[d]
  if (fx + fy <= 1) return ha + fx * (hb - ha) + fy * (hc - ha)
  return hd + (1 - fy) * (hb - hd) + (1 - fx) * (hc - hd)
}

function terrainH(x, z) {
  // W9 precedence: site bench overlay → 6 m conflict zone → main graded grid (same as landscapeBackdrop)
  for (const bench of HIGH.benches || []) { const h = alignedGridH(bench, x, z); if (h != null) return h }
  for (const zone of HIGH.zones) { const h = zoneTerrainH(zone, x, z); if (h != null) return h }
  const uv = uvAtXZ(x, z); if (!uv) return null
  const u = clamp(uv[0], 0, 1), v = clamp(uv[1], 0, 1)
  const us = HIGH.us, vs = HIGH.vs
  const ile = (arr, x) => { let lo = 0, hi = arr.length - 1; while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) lo = m; else hi = m } return lo }
  const i = ile(us, u), j = ile(vs, v)
  const fx = (u - us[i]) / (us[i + 1] - us[i]), fy = (v - vs[j]) / (vs[j + 1] - vs[j])
  const W = HIGH.cols, Hh = HIGH.heights
  return lerp(lerp(Hh[j * W + i], Hh[j * W + i + 1], fx), lerp(Hh[(j + 1) * W + i], Hh[(j + 1) * W + i + 1], fx), fy)
}
function slopeAt(x, z) {
  const e = 2.5
  const a = terrainH(x - e, z), b = terrainH(x + e, z), c = terrainH(x, z - e), d = terrainH(x, z + e)
  if (a == null || b == null || c == null || d == null) return 9
  return Math.hypot((b - a) / (2 * e), (d - c) / (2 * e))
}
function interpRoute(s) {
  const a = PROFILE; const ss = clamp(s, a.s[0], a.s[a.s.length - 1])
  let lo = 0, hi = a.s.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (a.s[m] <= ss) lo = m; else hi = m }
  const t = (ss - a.s[lo]) / ((a.s[hi] - a.s[lo]) || 1)
  return { s: ss, x: lerp(a.x[lo], a.x[hi], t), y: lerp(a.y[lo], a.y[hi], t), z: lerp(a.z[lo], a.z[hi], t), tx: lerp(a.tx[lo], a.tx[hi], t), tz: lerp(a.tz[lo], a.tz[hi], t) }
}
function nearestRoute(x, z) {
  let bd = Infinity, bi = -1
  for (let i = 0; i < PROFILE.s.length; i += 2) {
    const dx = PROFILE.x[i] - x, dz = PROFILE.z[i] - z; const d = dx * dx + dz * dz
    if (d < bd) { bd = d; bi = i }
  }
  return { d: Math.sqrt(bd), i: bi }
}
function inAttraction(x, z) {
  for (const a of WORLD.attractions) {
    const b = a.bounds || {}
    if (Array.isArray(b.min) && Array.isArray(b.max) && x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2]) return a.stationId
  }
  return null
}
const obstacleCache = new Map()
function obstaclesOf(stationId) {
  if (obstacleCache.has(stationId)) return obstacleCache.get(stationId)
  let out = []
  try {
    const p = resolve(ROOT, 'public/data/landmarks', stationId, 'collision.json')
    const c = JSON.parse(readFileSync(p, 'utf8'))
    out = (c.proxies || []).filter((q) => q.kind === 'landmark-obstacle').map((q) => ({ c: q.shape.center, h: q.shape.halfExtents, y: q.shape.yawRad || 0 }))
  } catch { out = [] }
  obstacleCache.set(stationId, out)
  return out
}
function inObstacle(stationId, x, z, pad = 1.2) {
  for (const o of obstaclesOf(stationId)) {
    const dx = x - o.c[0], dz = z - o.c[2]
    const ca = Math.cos(-o.y), sa = Math.sin(-o.y)
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca
    if (Math.abs(lx) <= o.h[0] + pad && Math.abs(lz) <= o.h[2] + pad) return true
  }
  return false
}

// ---------------------------------------------------------------------------
// W11 placement design: named-pine spots + a few roadside landmarks
// ---------------------------------------------------------------------------
const SINK_M = 0.28
const WINDOW_M = 80
const LEAD_AZ = { 'wangren-song': 0, 'wudaifu-song-a': 100, 'wudaifu-song-b': 86, 'duisong-song-tall': 22, 'duisong-song-spread': 6, 'ancient-pine': 8 }
const EXCLUSION_RADIUS = { 'wangren-song': 26.0, 'wudaifu-song-a': 30.0, 'wudaifu-song-b': 30.0, 'duisong-song-tall': 18.0, 'duisong-song-spread': 17.0, 'ancient-pine': 20.0 }
const SPOTS = [
  { id: 'wudafusong', name: '五大夫松', stationId: 'wudafusong', s: 7077.475871, area: '中天云梯', note: '五大夫松石坊 / 五松亭前，两株古松南北并列' },
  { id: 'wangrensong', name: '望人松', stationId: 'wangrensong', s: 7197.691641, area: '中天云梯', note: '望人松（迎客松）· 华盖伞形树冠与招手枝' },
  { id: 'duisongshan', name: '对松山', stationId: 'duisongshan', s: 7721.935997, area: '中天云梯', note: '对松山 / 万松山 · 松海，两侧崖畔古松群' },
  { id: 'kuaihuosanli', name: '快活三里', stationId: 'kuaihuosanli', s: 6572.488604, area: '中天云梯', note: '快活三里 · 平路旁高松' },
  { id: 'zhongtianmen', name: '中天门', stationId: 'zhongtianmen', s: 6018.695241, area: '中天云梯', note: '中天门 · 站前古松' },
  { id: 'yunbuqiao', name: '云步桥', stationId: 'yunbuqiao', s: 7038.378522, area: '中天云梯', note: '云步桥 · 桥畔古松' },
  { id: 'shibapan', name: '十八盘', stationId: 'shibapan', s: 8090.27433, area: '云梯', note: '十八盘 · 盘道边古松' },
]
const PLACEMENT_SPECS = [
  { id: 'wudafusong-south', assetId: 'wudaifu-song-a', spotId: 'wudafusong', role: 'hero', s: 7106.0, lat: 13.0, aim: 0, scale: 1.0, label: '五大夫松·南株' },
  { id: 'wudafusong-north', assetId: 'wudaifu-song-b', spotId: 'wudafusong', role: 'hero', s: 7114.0, lat: 11.5, aim: -10, scale: 1.0, label: '五大夫松·北株' },
  { id: 'wudafusong-old', assetId: 'ancient-pine', spotId: 'wudafusong', role: 'companion', s: 7138.0, lat: -12.0, aim: 0, scale: 0.9, label: '五松亭古松' },
  { id: 'wangrensong-hero', assetId: 'wangren-song', spotId: 'wangrensong', role: 'hero', s: 7196.0, lat: -12.0, aim: 0, scale: 1.0, label: '望人松（招手枝）' },
  { id: 'wangrensong-old', assetId: 'ancient-pine', spotId: 'wangrensong', role: 'companion', s: 7152.0, lat: 12.0, aim: 18, scale: 0.78, label: '望人松道旁古松' },
  { id: 'duisong-tall-01', assetId: 'duisong-song-tall', spotId: 'duisongshan', role: 'hero', s: 7709.0, lat: -11.0, aim: 0, scale: 1.0, label: '对松山·高松 1' },
  { id: 'duisong-spread-01', assetId: 'duisong-song-spread', spotId: 'duisongshan', role: 'hero', s: 7713.0, lat: 10.3, aim: 0, scale: 0.95, label: '对松山·卧松 1' },
  { id: 'duisong-tall-02', assetId: 'duisong-song-tall', spotId: 'duisongshan', role: 'hero', s: 7693.0, lat: 13.5, aim: 24, scale: 1.05, label: '对松山·高松 2' },
  { id: 'duisong-spread-02', assetId: 'duisong-song-spread', spotId: 'duisongshan', role: 'hero', s: 7693.0, lat: -12.0, aim: 0, scale: 1.0, label: '对松山·卧松 2' },
  { id: 'duisong-tall-03', assetId: 'duisong-song-tall', spotId: 'duisongshan', role: 'hero', s: 7753.0, lat: 16.5, aim: -20, scale: 0.92, label: '对松山·高松 3' },
  { id: 'duisong-spread-03', assetId: 'duisong-song-spread', spotId: 'duisongshan', role: 'hero', s: 7718.0, lat: 19.5, aim: 20, scale: 1.02, label: '对松山·卧松 3' },
  { id: 'kuaihuosanli-pine', assetId: 'duisong-song-tall', spotId: 'kuaihuosanli', role: 'roadside', s: 6574.0, lat: 13.5, aim: 10, scale: 0.95, label: '快活三里古松' },
  { id: 'zhongtianmen-pine', assetId: 'duisong-song-spread', spotId: 'zhongtianmen', role: 'roadside', s: 6021.0, lat: 14.8, aim: -10, scale: 0.92, label: '中天门古松' },
  { id: 'yunbuqiao-pine', assetId: 'ancient-pine', spotId: 'yunbuqiao', role: 'roadside', s: 7011.0, lat: 12.5, aim: 0, scale: 0.82, label: '云步桥古松' },
  { id: 'shibapan-pine', assetId: 'ancient-pine', spotId: 'shibapan', role: 'roadside', s: 8098.0, lat: 13.3, aim: 0, scale: 0.85, label: '十八盘古松' },
]

function buildPlacements() {
  const out = []
  for (const p of PLACEMENT_SPECS) {
    const rp = interpRoute(p.s)
    const x = rp.x - rp.tz * p.lat
    const z = rp.z + rp.tx * p.lat
    const h = terrainH(x, z)
    if (h == null) throw new Error('no terrain for ' + p.id)
    // aim the asset's lead branch at the route centreline
    const side = Math.sign(p.lat) || 1
    const dirX = side * rp.tz, dirZ = -side * rp.tx
    const targetAz = Math.atan2(dirZ, dirX) / DEG
    const yawDeg = LEAD_AZ[p.assetId] - targetAz + p.aim
    out.push({
      ...p,
      x: r2(x), z: r2(z), groundY: r2(h), y: r2(h - SINK_M), yawDeg: r2(yawDeg),
      slope: r2(slopeAt(x, z)), nearestRouteM: r2(nearestRoute(x, z).d),
      insideAttraction: inAttraction(x, z), windowM: WINDOW_M,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// binary + manifest emission
// ---------------------------------------------------------------------------
function packTier(bark, needles) {
  const vb = bark.vertexCount, vn = needles.vertexCount
  const ib = bark.i.length, inn = needles.i.length
  const vc = vb + vn
  const pos = new Float32Array(vc * 3)
  pos.set(bark.p, 0); pos.set(needles.p, vb * 3)
  const col = new Uint8Array(vc * 4)
  for (let i = 0; i < vc; i++) {
    const s = i * 4
    const c = i < vb ? [bark.c[s], bark.c[s + 1], bark.c[s + 2]] : [needles.c[(i - vb) * 4], needles.c[(i - vb) * 4 + 1], needles.c[(i - vb) * 4 + 2]]
    col[s] = Math.round(clamp(c[0], 0, 1) * 255); col[s + 1] = Math.round(clamp(c[1], 0, 1) * 255); col[s + 2] = Math.round(clamp(c[2], 0, 1) * 255); col[s + 3] = 255
  }
  const idx = new Uint32Array(ib + inn)
  idx.set(bark.i, 0)
  for (let k = 0; k < inn; k++) idx[ib + k] = needles.i[k] + vb
  const posBytes = pos.byteLength, colBytes = col.byteLength, idxBytes = idx.byteLength
  const buf = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(col.buffer), Buffer.from(idx.buffer)])
  return {
    buf,
    layout: { positionByte: 0, colorByte: posBytes, indexByte: posBytes + colBytes },
    vertexCount: vc, triangleCount: (ib + inn) / 3,
    parts: [
      { name: 'bark', material: 'bark', vertexStart: 0, vertexCount: vb, indexStart: 0, indexCount: ib },
      { name: 'needles', material: 'needles', vertexStart: vb, vertexCount: vn, indexStart: ib, indexCount: inn },
    ],
  }
}

const specs = buildSpecs()
const placements = buildPlacements()
const assets = []
const buildLog = []
for (const spec of specs) {
  const entry = {
    id: spec.id, name: spec.name, nameEn: spec.nameEn, aliases: spec.aliases, ageYears: spec.ageYears,
    heightM: spec.heightM, crownEWM: spec.crownEWM, crownNSM: spec.crownNSM,
    breastDiameterM: spec.breastDiameterM, baseDiameterM: spec.baseDiameterM,
    blurb: spec.blurb, sourceRefs: spec.sourceRefs, leadAzDeg: LEAD_AZ[spec.id],
    tiers: {},
  }
  for (const tier of ['high', 'standard']) {
    const t0 = performance.now()
    const { bark, needles } = buildTree(spec, tier)
    const packed = packTier(bark, needles)
    const file = 'assets/' + spec.id + '.' + tier + '.bin'
    writeFileSync(resolve(OUT, file), packed.buf)
    const b = boundsOf({ p: [...bark.p, ...needles.p], c: [], i: [] })
    const tb = boundsOf(bark), tn = boundsOf(needles)
    const min = [Math.min(tb.min[0], tn.min[0]), Math.min(tb.min[1], tn.min[1]), Math.min(tb.min[2], tn.min[2])]
    const max = [Math.max(tb.max[0], tn.max[0]), Math.max(tb.max[1], tn.max[1]), Math.max(tb.max[2], tn.max[2])]
    entry.tiers[tier] = {
      file, bytes: packed.buf.length, sha256: sha256(packed.buf),
      vertexCount: packed.vertexCount, triangleCount: packed.triangleCount,
      layout: packed.layout, parts: packed.parts,
      barkTriangles: bark.triangleCount, needleTriangles: needles.triangleCount,
      bounds: { min: min.map(r3), max: max.map(r3) },
      height: r2(max[1]), widthX: r2(max[0] - min[0]), widthZ: r2(max[2] - min[2]),
      buildMs: r2(performance.now() - t0),
    }
    buildLog.push({ id: spec.id, tier, triangles: packed.triangleCount, vertices: packed.vertexCount, bytes: packed.buf.length, barkTri: bark.triangleCount, needleTri: needles.triangleCount, height: r2(max[1]), widthX: r2(max[0] - min[0]), widthZ: r2(max[2] - min[2]), ms: r2(performance.now() - t0) })
  }
  assets.push(entry)
}

// ---- low-poly exclusions: remove terrain-cone pines / broadleaf near hero trees ----
const exclusions = []
for (const p of placements) {
  const asset = assets.find((a) => a.id === p.assetId)
  const r = (EXCLUSION_RADIUS[p.assetId] ?? 5) * p.scale
  exclusions.push({ placementId: p.id, x: p.x, z: p.z, r: r2(r) })
}
const EXCLUDED_KINDS = new Set(['pine', 'broadleaf'])
let excludedLowPoly = { pine: 0, broadleaf: 0 }
const excludedIds = []
for (let zi = 0; zi < VEG_ZONE_FILES.length; zi++) {
  const z = VEG_ZONE_FILES[zi]
  for (let k = 0; k < z.items.length; k++) {
    const row = z.items[k]
    const kind = VEG_MANIFEST.kindNames[row[0]]
    if (!EXCLUDED_KINDS.has(kind)) continue
    for (const e of exclusions) {
      if (Math.hypot(row[2] - e.x, row[4] - e.z) <= e.r) { excludedLowPoly[kind]++; excludedIds.push({ zone: zi, idx: k, kind, placement: e.placementId }); break }
    }
  }
}

// ---- placement validation ----
const placementAudit = []
let auditOk = true
for (const p of placements) {
  const problems = []
  const h = terrainH(p.x, p.z)
  if (h == null || Math.abs(h - (p.y + SINK_M)) > 0.06) problems.push('terrain-y')
  if (p.nearestRouteM < 8.8) problems.push('corridor:' + p.nearestRouteM)
  if (p.slope > 0.42) problems.push('slope:' + p.slope)
  const spot = SPOTS.find((s) => s.id === p.spotId)
  if (spot && inObstacle(spot.stationId, p.x, p.z, 1.2)) problems.push('landmark-obstacle')
  const own = obstaclesOf(p.spotId)
  if (inObstacle(p.spotId, p.x, p.z, 1.2)) problems.push('own-site-obstacle')
  if (problems.length) auditOk = false
  placementAudit.push({ id: p.id, assetId: p.assetId, spotId: p.spotId, s: p.s, lat: p.lat, x: p.x, z: p.z, groundY: p.groundY, y: p.y, yawDeg: p.yawDeg, slope: p.slope, nearestRouteM: p.nearestRouteM, insideAttraction: p.insideAttraction, problems })
}
const pairAudit = []
for (let i = 0; i < placements.length; i++) for (let j = i + 1; j < placements.length; j++) {
  const a = placements[i], b = placements[j]; const d = Math.hypot(a.x - b.x, a.z - b.z)
  if (d < 16) pairAudit.push({ a: a.id, b: b.id, distanceM: r2(d) })
}
const tooClose = pairAudit.filter((x) => x.distanceM < 5.5)
if (tooClose.length) auditOk = false

// ---- totals ----
const totals = { placements: placements.length, spots: SPOTS.length, highTrianglesAllAssets: 0, standardTrianglesAllAssets: 0, highBytes: 0, standardBytes: 0 }
for (const a of assets) {
  totals.highTrianglesAllAssets += a.tiers.high.triangleCount
  totals.standardTrianglesAllAssets += a.tiers.standard.triangleCount
  totals.highBytes += a.tiers.high.bytes
  totals.standardBytes += a.tiers.standard.bytes
}

const manifest = {
  schemaVersion: 'taishan-ancient-pines-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-ancient-pines.mjs',
  title: '泰山古松精模 · 6 个 high-poly 古松 + 名松点/沿路布置（W11）',
  description: '真实 3D 几何古松（trunk/roots/bark ridges/main limbs/needle sprays），非 billboard；high / standard 两档 LOD。',
  sinkM: SINK_M,
  windowM: WINDOW_M,
  tierPolicy: { high: 'full detail (trunk 32 sides/88 rings, 12-needle sprays)', standard: 'LOD: trunk 14 sides/30 rings, 7-needle sprays (~20-30% tris)' },
  assets, placements, spots: SPOTS, exclusions,
  exclusionKinds: [...EXCLUDED_KINDS],
  totals: { ...totals, excludedLowPolyPines: excludedLowPoly.pine, excludedLowPolyBroadleaf: excludedLowPoly.broadleaf },
  sources: [
    { id: 'wangrensong', url: 'https://tsgw.taian.gov.cn/art/2026/1/21/art_363606_10320228.html', title: '泰山风景名胜区管理委员会 · 古树名木 · 泰山望人松', facts: '树高 7.52 m，胸径 77.1 cm，胸围 242 cm，基径 88.2 cm，冠幅 14.8×15 m，树冠华盖状伞形，三个主枝，招手枝微下垂' },
    { id: 'wudaifusong', url: 'http://lyj.taian.gov.cn/art/2016/12/23/art_47485_3423545.html', title: '泰安市林业局 · 泰山五大夫松', facts: '两株南北并列相距 9 m；南株高 5.2 m、胸围 1.5 m，3 m 处分三枝；北株高 6.2 m、胸围 1.52 m；近 300 年' },
    { id: 'wudaifusong-2', url: 'http://tsgw.taian.gov.cn/art/2021/6/17/art_162237_10286454.html', title: '泰山风景名胜区管理委员会 · 泰山古松', facts: '五大夫松两株南北并列，距 9 米；南株于 3 m 处分 3 枝，北株于 3.2 m 处分 3 枝' },
    { id: 'duisongshan', url: 'https://wapbaike.baidu.com/item/%E5%AF%B9%E6%9D%BE%E5%B1%B1/1976369', title: '对松山 · 自然资源', facts: '天然油松林：树高 6–12 m，胸径 30–80 cm，树干多弯曲，树冠向四面开展，树龄 100–500 年' },
  ],
}
writeFileSync(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))

const report = {
  generatedAt: new Date().toISOString(),
  ok: auditOk,
  totals,
  assets: assets.map((a) => ({ id: a.id, name: a.name, ageYears: a.ageYears, heightM: a.heightM, crownEWM: a.crownEWM, crownNSM: a.crownNSM, high: { triangles: a.tiers.high.triangleCount, vertices: a.tiers.high.vertexCount, bytes: a.tiers.high.bytes, sha256: a.tiers.high.sha256, height: a.tiers.high.height, widthX: a.tiers.high.widthX, widthZ: a.tiers.high.widthZ }, standard: { triangles: a.tiers.standard.triangleCount, vertices: a.tiers.standard.vertexCount, bytes: a.tiers.standard.bytes, sha256: a.tiers.standard.sha256 } })),
  tierRatio: r2(totals.standardTrianglesAllAssets / totals.highTrianglesAllAssets),
  placements: placementAudit,
  pairsUnder16m: pairAudit,
  tooClose,
  excluded: { ...excludedLowPoly, total: excludedIds.length, sample: excludedIds.slice(0, 40) },
  build: buildLog,
  checks: { auditOk, corridorMinM: Math.min(...placements.map((p) => p.nearestRouteM)), slopeMax: Math.max(...placements.map((p) => p.slope)), highMinTriangles: Math.min(...assets.map((a) => a.tiers.high.triangleCount)), highMaxTriangles: Math.max(...assets.map((a) => a.tiers.high.triangleCount)) },
}
writeFileSync(resolve(EV, 'pines-build.json'), JSON.stringify(report, null, 1))

console.log('W11 ancient pines built: ' + assets.length + ' assets / ' + placements.length + ' placements / ' + SPOTS.length + ' spots')
for (const a of report.assets) console.log('  ' + a.id.padEnd(20) + ' high ' + String(a.high.triangles).padStart(7) + ' tri ' + String((a.high.bytes / 1024).toFixed(0)).padStart(5) + ' KB  | standard ' + String(a.standard.triangles).padStart(6) + ' tri  | h=' + a.high.height + ' wx=' + a.high.widthX + ' wz=' + a.high.widthZ)
console.log('  totals high ' + totals.highTrianglesAllAssets + ' tri / ' + (totals.highBytes / 1048576).toFixed(2) + ' MB ; standard ' + totals.standardTrianglesAllAssets + ' tri / ' + (totals.standardBytes / 1048576).toFixed(2) + ' MB ; tierRatio ' + report.tierRatio)
console.log('  excluded low-poly: ' + JSON.stringify(excludedLowPoly))
console.log('  auditOk=' + auditOk + '  corridorMin=' + report.checks.corridorMinM + '  slopeMax=' + report.checks.slopeMax)
if (!auditOk) { console.log('  placement problems:'); for (const p of placementAudit) if (p.problems.length) console.log('   ', p.id, p.problems); if (tooClose.length) console.log('   tooClose', tooClose); process.exitCode = 1 }