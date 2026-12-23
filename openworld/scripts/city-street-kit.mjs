/**
 * 泰安老街（岱庙—岱宗坊）city street kit — adapted from the v3 红门街 street kit.
 *
 * Source: shuyou-taishan/scripts/v3/street-kit.mjs (M11-C1 古风商铺街, procedural, original).
 * Re-used geometry language: bay-local frame (+X walking direction / +Y up / +Z right), plaster
 * walls, grey tile gable roofs, timber lattice shopfronts, plaque + vertical banner, lanterns,
 * awnings, stalls, gable ends, ridge ornaments. Retuned for the wider full-route corridor:
 *   facade at |lateral| = 7.2 m, clear lane half-width 4.6 m, shop ground = road edge crown −0.807 m.
 * The Tai'an-specific additions live at the bottom: stone lanterns (石灯), tree pits + 国槐
 * broadleaf crowns (树池), and the new 8-shop-type 泰安 menu (茶 / 香 / 客栈 / 煎饼 / 山货 / 朱砂 /
 * 石敢当 / 岱宗好物).
 */
export const FACADE_Z = 7.2
export const LANE_HALF = 4.6
export const STEP_TOP = 0.22
export const GROUND_DY = -0.807

/** sRGB hex -> linear RGB triple (glTF COLOR_0 is linear). */
export function col(hex) {
  const n = parseInt(hex.replace('#', ''), 16)
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]
}

export function mulberry32(a) {
  a = a >>> 0
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 16-cell 1024x1024 sign atlas: 0-7 horizontal plaques, 8-15 vertical banners. */
export function atlasUV(cell, pad = 0.012) {
  const c = cell % 4, r = Math.floor(cell / 4)
  return [c / 4 + pad, r / 4 + pad, (c + 1) / 4 - pad, (r + 1) / 4 - pad]
}

export const MATERIALS = [
  { key: 'paving', name: 'taian_street_paving', texture: 'paving.png', roughness: 0.96, metalness: 0 },
  { key: 'wood', name: 'taian_street_wood', texture: 'wood.png', roughness: 0.82, metalness: 0 },
  { key: 'plaster', name: 'taian_street_plaster', texture: 'plaster.png', roughness: 0.93, metalness: 0 },
  { key: 'roof', name: 'taian_street_roof_tile', texture: 'rooftile.png', roughness: 0.78, metalness: 0 },
  { key: 'sign', name: 'taian_street_sign_atlas', texture: 'signs-atlas.png', roughness: 0.68, metalness: 0 },
  { key: 'window', name: 'taian_street_lattice_window', texture: 'window.png', roughness: 0.74, metalness: 0, emissiveFactor: [0.42, 0.30, 0.16], emissiveTexture: 'window.png' },
  { key: 'flat', name: 'taian_street_flat_vertex', texture: null, roughness: 0.8, metalness: 0 },
  { key: 'cloth', name: 'taian_street_cloth', texture: null, roughness: 0.95, metalness: 0 },
  { key: 'warm', name: 'taian_street_lantern_emissive', texture: null, roughness: 0.55, metalness: 0, emissiveFactor: [0.9, 0.42, 0.18] },
]
export const MATERIAL_KEYS = MATERIALS.map((m) => m.key)

/** 8 Tai'an shop presets: 茶 / 香 / 客栈 / 煎饼 / 山货 / 朱砂 / 石敢当 / 岱宗好物. */
export const SHOP_TYPES = [
  { id: 'tea', name: '泰山女儿茶茶肆', storeys: 1, sign: 2, banner: 8, awning: true, stall: true },
  { id: 'inn', name: '岱宗客栈', storeys: 2, sign: 4, banner: 11, awning: false, stall: false },
  { id: 'jianbing', name: '泰山煎饼铺', storeys: 1, sign: 1, banner: 9, awning: true, stall: true },
  { id: 'shanhuo', name: '通天街山货铺', storeys: 1, sign: 0, banner: 12, awning: false, stall: true },
  { id: 'xianghuo', name: '东岳香烛铺', storeys: 1, sign: 3, banner: 10, awning: true, stall: true },
  { id: 'zhusha', name: '朱砂记文创', storeys: 2, sign: 5, banner: 13, awning: false, stall: false },
  { id: 'shigandang', name: '泰山石敢当·桃木', storeys: 1, sign: 6, banner: 14, awning: false, stall: true },
  { id: 'daizong', name: '岱宗好物', storeys: 2, sign: 7, banner: 15, awning: true, stall: false },
]

const MAT_UV = { paving: 1.5, wood: 0.92, plaster: 1.9, roof: 0.9, sign: 1, window: 1, flat: 1, cloth: 1, warm: 1 }
const DARK_WOOD = '#3c2a1d'
const BEAM_TEAL = '#2f4541'
const GOLD = '#c9a35a'
const RED_POST = '#7c3125'

export class StreetBuilder {
  constructor() {
    this.buckets = new Map()
    this.frame = { ox: 0, oy: 0, oz: 0, cos: 1, sin: 0, yaw: 0 }
    this.colliders = []
  }
  setFrame({ x = 0, y = 0, z = 0, yaw = 0 }) {
    this.frame = { ox: x, oy: y, oz: z, cos: Math.cos(yaw), sin: Math.sin(yaw), yaw }
  }
  _bucket(k) {
    let b = this.buckets.get(k)
    if (!b) { b = { pos: [], nrm: [], uv: [], colr: [], idx: [] }; this.buckets.set(k, b) }
    return b
  }
  _w(p) {
    const f = this.frame
    return [f.ox + p[0] * f.cos + p[2] * f.sin, f.oy + p[1], f.oz - p[0] * f.sin + p[2] * f.cos]
  }
  /** world-space point to local-frame coords (inverse of _w) */
  w2l(p) {
    const f = this.frame
    const dx = p[0] - f.ox, dz = p[2] - f.oz
    return [dx * f.cos - dz * f.sin, p[1] - f.oy, dx * f.sin + dz * f.cos]
  }
  /** Add a quad: pts = 4 local points, uvs = 4 [u,v], color = linear rgb triple. */
  quad(pts, uvs, color, mat) {
    const bk = this._bucket(mat)
    const w = pts.map((p) => this._w(p))
    const e1 = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]]
    const e2 = [w[3][0] - w[0][0], w[3][1] - w[0][1], w[3][2] - w[0][2]]
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl
    const base = bk.pos.length / 3
    for (let i = 0; i < 4; i++) {
      bk.pos.push(w[i][0], w[i][1], w[i][2])
      bk.nrm.push(nx, ny, nz)
      bk.uv.push(uvs[i][0], uvs[i][1])
      bk.colr.push(color[0], color[1], color[2])
    }
    bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  tri(pts, uvs, color, mat) {
    const bk = this._bucket(mat)
    const w = pts.map((p) => this._w(p))
    const e1 = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]]
    const e2 = [w[2][0] - w[0][0], w[2][1] - w[0][1], w[2][2] - w[0][2]]
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl
    const base = bk.pos.length / 3
    for (let i = 0; i < 3; i++) {
      bk.pos.push(w[i][0], w[i][1], w[i][2]); bk.nrm.push(nx, ny, nz)
      bk.uv.push(uvs[i][0], uvs[i][1]); bk.colr.push(color[0], color[1], color[2])
    }
    bk.idx.push(base, base + 1, base + 2)
  }
  /** Axis-aligned box in the current local frame. x,y,z = centre; w,h,d = full size. */
  box({ x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, mat = 'flat', color = [1, 1, 1], uvScale = null, noBottom = true }) {
    const s = uvScale != null ? uvScale : (MAT_UV[mat] || 1)
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2
    const uv = (a, b) => [a / s, b / s]
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [uv(x0, y0), uv(x1, y0), uv(x1, y1), uv(x0, y1)], color, mat)
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [uv(x1, y0), uv(x0, y0), uv(x0, y1), uv(x1, y1)], color, mat)
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [uv(z1, y0), uv(z0, y0), uv(z0, y1), uv(z1, y1)], color, mat)
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [uv(z0, y0), uv(z1, y0), uv(z1, y1), uv(z0, y1)], color, mat)
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [uv(x0, z1), uv(x1, z1), uv(x1, z0), uv(x0, z0)], color, mat)
    if (!noBottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [uv(x0, z0), uv(x1, z0), uv(x1, z1), uv(x0, z1)], color, mat)
  }
  /**
   * Register an oriented collision box in the current local frame.
   * centre (x,y,z) and full size (w,h,d) are local; world centre/yaw/AABB are stored.
   */
  collider(kind, bayId, side, x, y, z, w, h, d, extra = {}) {
    const f = this.frame
    const wc = this._w([x, y, z])
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw)
    let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = sx * w / 2, lz = sz * d / 2
      const wx = wc[0] + lx * c + lz * s, wz = wc[2] - lx * s + lz * c
      mnx = Math.min(mnx, wx); mxx = Math.max(mxx, wx); mnz = Math.min(mnz, wz); mxz = Math.max(mxz, wz)
    }
    this.colliders.push({
      id: kind + '-' + (extra.suffix || bayId),
      kind, bayId, side,
      center: [+wc[0].toFixed(3), +wc[1].toFixed(3), +wc[2].toFixed(3)],
      halfExtents: [+(w / 2).toFixed(3), +(h / 2).toFixed(3), +(d / 2).toFixed(3)],
      yawRad: +f.yaw.toFixed(6),
      aabb: { min: [+mnx.toFixed(3), +(wc[1] - h / 2).toFixed(3), +mnz.toFixed(3)], max: [+mxx.toFixed(3), +(wc[1] + h / 2).toFixed(3), +mxz.toFixed(3)] },
      ...extra,
    })
  }
  triCounts() {
    const out = {}
    for (const [k, b] of this.buckets) out[k] = b.idx.length / 3
    return out
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function eaveLift(x, x1, lift) {
  const t = Math.min(1, Math.abs(x) / x1)
  return lift * Math.pow(t, 4.2)
}
function roofStations(x0, x1) {
  const mid = (x0 + x1) / 2
  return [x0, x0 + 0.2, x0 + 0.55, x0 + (x1 - x0) * 0.3, mid, x1 - (x1 - x0) * 0.3, x1 - 0.55, x1 - 0.2, x1]
}

/** One roof slope (eave edge -> top edge), with optional upturned eave corners and raised tile ribs. */
function addRoofSlope(b, { x0, x1, zEave, zTop, yEave, yTop, lift = 0, ribs = 0, color = [1, 1, 1], ribColor = [0.82, 0.84, 0.86] }) {
  const xs = roofStations(x0, x1)
  const slopeLen = Math.hypot(zTop - zEave, yTop - yEave)
  const zA = zEave, zB = zTop
  for (let i = 0; i < xs.length - 1; i++) {
    const xa = xs[i], xb = xs[i + 1]
    const ya = yEave + eaveLift(xa, x1, lift), yb = yEave + eaveLift(xb, x1, lift)
    const ua = xa / 0.9, ub = xb / 0.9
    b.quad([[xa, ya, zA], [xb, yb, zA], [xb, yTop, zB], [xa, yTop, zB]],
      [[ua, 0], [ub, 0], [ub, slopeLen / 0.9], [ua, slopeLen / 0.9]], color, 'roof')
  }
  for (let i = 0; i < xs.length - 1; i++) {
    const xa = xs[i], xb = xs[i + 1]
    const ya = yEave + eaveLift(xa, x1, lift), yb = yEave + eaveLift(xb, x1, lift)
    b.quad([[xa, ya - 0.01, zA], [xb, yb - 0.01, zA], [xb, yb - 0.14, zA], [xa, ya - 0.14, zA]],
      [[0, 0], [1, 0], [1, 1], [0, 1]], col('#392a1f'), 'flat')
  }
  if (ribs > 0) {
    const span = x1 - x0
    for (let k = 0; k < ribs; k++) {
      const xc = x0 + (k + 0.5) * span / ribs
      const w = 0.042
      const ye = yEave + eaveLift(xc, x1, lift) + 0.035
      const zt = zEave + (zTop - zEave) / slopeLen * 0.02
      const yt = yTop + 0.035
      b.quad([[xc - w, ye, zt], [xc + w, ye, zt], [xc + w, yt, zTop], [xc - w, yt, zTop]],
        [[0, 0], [1, 0], [1, 1], [0, 1]], ribColor, 'roof')
      b.quad([[xc + w, ye, zt], [xc + w, yt, zTop], [xc + w, yt - 0.045, zTop], [xc + w, ye - 0.03, zt]],
        [[0, 0], [1, 0], [1, 1], [0, 1]], [0.62, 0.65, 0.68], 'flat')
    }
  }
  return { xs, slopeLen }
}

/** Full gable roof: two slopes + gable ends + ridge + finials. */
function addGableRoof(b, { x0, x1, zEaveFront, zEaveBack, zRidge, yEave, yRidge, lift = 0.36, color = [1, 1, 1] }) {
  const nRibs = Math.max(5, Math.round((x1 - x0) / 0.46))
  addRoofSlope(b, { x0, x1, zEave: zEaveFront, zTop: zRidge, yEave, yTop: yRidge, lift, ribs: nRibs, color })
  addRoofSlope(b, { x0, x1, zEave: zEaveBack, zTop: zRidge, yEave: yEave - 0.06, yTop: yRidge, lift: 0, ribs: 0, color: [0.9, 0.92, 0.94] })
  for (const gx of [x0 + 0.08, x1 - 0.08]) {
    b.tri([[gx, yEave - 0.18, zEaveFront + (zRidge - zEaveFront) * 0.1], [gx, yEave - 0.18, zEaveBack - (zEaveBack - zRidge) * 0.1], [gx, yRidge - 0.05, zRidge]],
      [[0, 0], [1, 0], [0.5, 1]], [0.92, 0.89, 0.82], 'plaster')
  }
  const rx = (x0 + x1) / 2, rw = x1 - x0 + 0.16
  b.box({ x: rx, y: yRidge + 0.09, z: zRidge, w: rw, h: 0.2, d: 0.2, mat: 'flat', color: col('#4a4f55') })
  for (const fx of [x0 + 0.16, x1 - 0.16]) {
    b.box({ x: fx, y: yRidge + 0.26, z: zRidge, w: 0.2, h: 0.28, d: 0.32, mat: 'flat', color: col('#3f454b') })
    b.box({ x: fx + (fx < rx ? -0.14 : 0.14), y: yRidge + 0.43, z: zRidge, w: 0.16, h: 0.26, d: 0.22, mat: 'flat', color: col('#454b52') })
  }
  b.box({ x: rx, y: yRidge + 0.3, z: zRidge, w: 0.16, h: 0.22, d: 0.22, mat: 'flat', color: col('#4a4f55') })
}

/** Traditional red lantern (ellipsoid body + gold caps + tassel) hung from (x,yTop,z). */
function addLantern(b, x, yTop, z, r = 0.16) {
  const str = 0.2
  b.box({ x, y: yTop - str / 2, z, w: 0.018, h: str, d: 0.018, mat: 'flat', color: col('#2a211a') })
  const cy = yTop - str - r * 1.05
  const ry = r * 1.08
  const seg = 8, rings = 4
  const ring = (i) => {
    const lat = -Math.PI / 2 + Math.PI * (i + 0.5) / rings
    return { rr: r * Math.cos(lat), yy: cy + ry * Math.sin(lat) }
  }
  for (let i = 0; i < rings - 1; i++) {
    const a = ring(i), c = ring(i + 1)
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2
      const p0 = [x + Math.cos(a0) * a.rr, a.yy, z + Math.sin(a0) * a.rr]
      const p1 = [x + Math.cos(a1) * a.rr, a.yy, z + Math.sin(a1) * a.rr]
      const p2 = [x + Math.cos(a1) * c.rr, c.yy, z + Math.sin(a1) * c.rr]
      const p3 = [x + Math.cos(a0) * c.rr, c.yy, z + Math.sin(a0) * c.rr]
      const shade = i === 0 ? 0.9 : 1
      b.quad([p0, p1, p2, p3], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.92 * shade, 0.32 * shade, 0.22 * shade], 'warm')
    }
  }
  b.box({ x, y: cy + ry + 0.025, z, w: 0.16, h: 0.05, d: 0.16, mat: 'flat', color: col('#c49a4e') })
  b.box({ x, y: cy - ry - 0.025, z, w: 0.15, h: 0.05, d: 0.15, mat: 'flat', color: col('#c49a4e') })
  b.box({ x, y: cy - ry - 0.12, z, w: 0.04, h: 0.18, d: 0.04, mat: 'flat', color: col('#b83a27') })
}

/** Text plane as seen from the lane: screen-left depends on side. uv from sign atlas cell. */
function addSignQuad(b, { cx = 0, cy, w, h, z, cell, side, color = [1, 1, 1] }) {
  const u = atlasUV(cell)
  const xl = cx + side * w / 2, xr = cx - side * w / 2
  const top = cy + h / 2, bot = cy - h / 2
  // Babylon (left-handed) mirrors screen-x vs the three.js-authored original kit: swap U so the
  // sign text reads left→right from the lane on both sides (verified in harness screenshots).
  b.quad([[xl, top, z], [xr, top, z], [xr, bot, z], [xl, bot, z]],
    [[u[2], u[1]], [u[0], u[1]], [u[0], u[3]], [u[2], u[3]]], color, 'sign')
}

function addWindow(b, { cx, cy, w, h, z, side, frameZ, mullion = true }) {
  b.quad([[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]],
    [[0, 1], [1, 1], [1, 0], [0, 0]], [1, 1, 1], 'window')
  const fz = frameZ
  const dark = col(DARK_WOOD)
  const fw = 0.07
  b.box({ x: cx, y: cy + h / 2 + fw / 2, z: fz, w: w + fw * 2, h: fw, d: 0.07, mat: 'flat', color: dark })
  b.box({ x: cx, y: cy - h / 2 - fw / 2, z: fz, w: w + fw * 2, h: fw, d: 0.07, mat: 'flat', color: dark })
  b.box({ x: cx - w / 2 - fw / 2, y: cy, z: fz, w: fw, h: h, d: 0.07, mat: 'flat', color: dark })
  b.box({ x: cx + w / 2 + fw / 2, y: cy, z: fz, w: fw, h: h, d: 0.07, mat: 'flat', color: dark })
  if (mullion) b.box({ x: cx, y: cy, z: fz, w: 0.045, h: h, d: 0.05, mat: 'flat', color: dark })
}

// ---------------------------------------------------------------------------
// one shop bay
// ---------------------------------------------------------------------------

/**
 * Build one two-sided street bay. bay comes from build-street.mjs:
 * { id, side (+1 right / -1 left), width, depth, groundY, center:[x,z], yaw,
 *   typeIndex, seed, storeys }.
 */
export function addBay(b, bay) {
  const { width: W, side, depth: D } = bay
  const T = SHOP_TYPES[bay.typeIndex % SHOP_TYPES.length]
  const rng = mulberry32((bay.seed || 1) >>> 0)
  b.setFrame({ x: bay.center[0], y: bay.groundY, z: bay.center[1], yaw: bay.yaw })
  const hw = W / 2
  const zl = (d) => side * (FACADE_Z - d)
  const zo = (d) => side * (FACADE_Z + d)
  const two = T.storeys === 2
  const wallTop1 = 3.12
  const eave1 = 3.2
  const eave2 = 5.55
  const ridge1 = eave1 + 1.55 + rng() * 0.22
  const ridge2 = eave2 + 1.62 + rng() * 0.2
  const zRidge = zo(D * 0.5)
  const zEaveF = zl(0.68)
  const zEaveB = zo(D + 0.55)

  // plinth, steps, kerb
  b.box({ x: 0, y: -0.12, z: zo(D / 2), w: W - 0.1, h: 0.68, d: D, mat: 'paving', color: [0.93, 0.92, 0.88] })
  b.box({ x: 0, y: -0.1, z: zl(0.36), w: W - 0.3, h: 0.4, d: 0.72, mat: 'paving', color: [0.97, 0.96, 0.93] })
  b.box({ x: 0, y: -0.04, z: zl(0.2), w: W - 0.3, h: 0.52, d: 0.4, mat: 'paving', color: [1.0, 0.99, 0.96] })
  b.collider('step', bay.id, side, 0, -0.10, zl(0.36), W - 0.3, 0.4, 0.72, { suffix: bay.id + '-step-lo' })
  b.collider('step', bay.id, side, 0, -0.04, zl(0.2), W - 0.3, 0.52, 0.4, { suffix: bay.id + '-step-hi' })
  b.box({ x: 0, y: 0.03, z: side * 2.86, w: W - 0.02, h: 0.16, d: 0.16, mat: 'paving', color: [0.88, 0.87, 0.84] })

  // main envelope
  b.box({ x: 0, y: (0.22 + wallTop1) / 2, z: zo(0.17), w: W - 0.14, h: wallTop1 - 0.22, d: 0.34, mat: 'plaster', color: [1, 0.985, 0.95] })
  const bodyTop = two ? 5.45 : 3.0
  b.box({ x: 0, y: (0.22 + bodyTop) / 2, z: zo(0.34 + (D - 0.34) / 2), w: W - 0.16, h: bodyTop - 0.22, d: D - 0.34, mat: 'plaster', color: [0.96, 0.94, 0.89] })
  b.collider('bay', bay.id, side, 0, (0.22 + (two ? 5.55 : 3.2)) / 2, zo(D / 2), W - 0.08, (two ? 5.55 : 3.2) - 0.22, D, { type: T.id, storeys: T.storeys })

  // ground-floor shopfront
  const woodTint = [0.96 + rng() * 0.08, 0.94 + rng() * 0.07, 0.9 + rng() * 0.06]
  b.quad([[-hw + 0.12, 0.22, zl(0.035)], [hw - 0.12, 0.22, zl(0.035)], [hw - 0.12, 1.04, zl(0.035)], [-hw + 0.12, 1.04, zl(0.035)]],
    [[-hw / 0.9, 0.22 / 0.9], [hw / 0.9, 0.22 / 0.9], [hw / 0.9, 1.04 / 0.9], [-hw / 0.9, 1.04 / 0.9]], woodTint, 'wood')
  b.box({ x: 0, y: 1.07, z: zl(0.055), w: W - 0.2, h: 0.07, d: 0.06, mat: 'flat', color: col(DARK_WOOD) })
  // door (lattice double leaf)
  b.quad([[-0.64, 0.26, zl(0.052)], [0.64, 0.26, zl(0.052)], [0.64, 2.3, zl(0.052)], [-0.64, 2.3, zl(0.052)]],
    [[0, 1], [1, 1], [1, 0], [0, 0]], [1, 1, 1], 'window')
  b.box({ x: 0, y: 1.28, z: zl(0.085), w: 0.055, h: 2.04, d: 0.06, mat: 'flat', color: col(DARK_WOOD) })
  for (const sx of [-1, 1]) b.box({ x: sx * 0.69, y: 1.3, z: zl(0.075), w: 0.11, h: 2.2, d: 0.1, mat: 'flat', color: col(DARK_WOOD) })
  b.box({ x: 0, y: 2.36, z: zl(0.075), w: 1.5, h: 0.13, d: 0.11, mat: 'flat', color: col(DARK_WOOD) })
  b.box({ x: 0, y: 0.245, z: zl(0.17), w: 1.38, h: 0.07, d: 0.14, mat: 'paving', color: [0.88, 0.86, 0.82] })
  // two lattice windows
  const wy0 = 1.16, wy1 = 2.36
  for (const sx of [-1, 1]) {
    addWindow(b, { cx: sx * (W * 0.305 + 0.02), cy: (wy0 + wy1) / 2, w: 0.92, h: wy1 - wy0, z: zl(0.052), frameZ: zl(0.075), side })
  }
  // horizontal shop plaque
  const signW = Math.min(2.0, W - 1.7)
  const signY = 2.68
  b.box({ x: 0, y: signY, z: zl(0.085), w: signW + 0.14, h: 0.56, d: 0.09, mat: 'flat', color: col('#2e1e14') })
  addSignQuad(b, { cx: 0, cy: signY, w: signW, h: 0.46, z: zl(0.135), cell: T.sign, side })
  for (const [bx, by, bw, bh] of [[0, signY + 0.27, signW + 0.14, 0.045], [0, signY - 0.27, signW + 0.14, 0.045], [-signW / 2 - 0.05, signY, 0.05, 0.56], [signW / 2 + 0.05, signY, 0.05, 0.56]]) {
    b.box({ x: bx, y: by, z: zl(0.14), w: bw, h: bh, d: 0.05, mat: 'flat', color: col(GOLD) })
  }
  // lintel + gold line + brackets
  b.box({ x: 0, y: 3.02, z: zl(0.1), w: W - 0.12, h: 0.18, d: 0.28, mat: 'flat', color: col(BEAM_TEAL) })
  b.box({ x: 0, y: 2.915, z: zl(0.115), w: W - 0.22, h: 0.028, d: 0.27, mat: 'flat', color: col(GOLD) })
  for (let i = 0; i < 5; i++) {
    const bx = -hw + 0.45 + i * (W - 0.9) / 4
    b.box({ x: bx, y: 3.05, z: zl(0.2), w: 0.17, h: 0.15, d: 0.3, mat: 'flat', color: col(i % 2 ? '#354c47' : '#2b3f3b') })
    b.box({ x: bx, y: 3.11, z: zl(0.27), w: 0.25, h: 0.08, d: 0.2, mat: 'flat', color: col('#8a6a35') })
  }
  // red columns + stone bases
  for (const sx of [-1, 1]) {
    const px = sx * (hw - 0.18)
    b.box({ x: px, y: 0.3, z: zl(0.1), w: 0.34, h: 0.17, d: 0.34, mat: 'paving', color: [0.84, 0.82, 0.78] })
    b.box({ x: px, y: 1.72, z: zl(0.1), w: 0.21, h: 2.82, d: 0.21, mat: 'flat', color: col(RED_POST) })
    b.box({ x: px, y: 2.98, z: zl(0.1), w: 0.27, h: 0.1, d: 0.27, mat: 'flat', color: col('#a17b40') })
  }
  // eave soffit
  b.box({ x: 0, y: 3.15, z: zl(0.34), w: W - 0.08, h: 0.07, d: 0.68, mat: 'flat', color: col('#3a2a1e') })

  // hanging goods: vertical banner, lanterns
  const bx = (bay.index % 2 ? 1 : -1) * (hw - 0.52)
  const bannerTop = 2.86
  b.box({ x: bx, y: bannerTop + 0.03, z: zl(0.24), w: 0.05, h: 0.05, d: 0.56, mat: 'flat', color: col(DARK_WOOD) })
  addSignQuad(b, { cx: bx, cy: bannerTop - 0.8, w: 0.44, h: 1.56, z: zl(0.45), cell: T.banner, side })
  b.box({ x: bx, y: bannerTop - 1.68, z: zl(0.45), w: 0.06, h: 0.2, d: 0.04, mat: 'flat', color: col('#c8a25a') })
  const lanternTop = 2.98
  for (const sx of [-1, 1]) addLantern(b, sx * (hw - 0.62), lanternTop, zl(0.42), 0.155 + rng() * 0.02)

  // awning + stall
  const stallZ = zl(1.62)
  if (T.awning && !bay.noAwning) {
    const ax0 = -hw + 0.22, ax1 = hw - 0.22
    const zBack = zl(0.05), zFront = zl(1.02)
    const yBack = 2.78, yFront = 2.14
    const stripes = 9
    const palette = bay.typeIndex % 2 === 0 ? ['#e6d4ac', '#506b62'] : ['#e6d4ac', '#8a3a2c']
    for (let i = 0; i < stripes; i++) {
      const xa = ax0 + (ax1 - ax0) * i / stripes, xb = ax0 + (ax1 - ax0) * (i + 1) / stripes
      const c = col(palette[i % 2])
      b.quad([[xa, yBack, zBack], [xb, yBack, zBack], [xb, yFront, zFront], [xa, yFront, zFront]], [[0, 0], [1, 0], [1, 1], [0, 1]], c, 'cloth')
      b.quad([[xa, yFront, zFront], [xb, yFront, zFront], [xb, yFront - 0.14, zFront], [xa, yFront - 0.14, zFront]], [[0, 0], [1, 0], [1, 1], [0, 1]], c, 'cloth')
    }
    for (const sx of [-1, 1]) {
      const px = sx * (ax1 - 0.05)
      b.box({ x: px, y: 1.08, z: zFront, w: 0.065, h: 2.1, d: 0.065, mat: 'flat', color: col('#4b3422') })
      b.collider('post', bay.id, side, px, 1.08, zFront, 0.12, 2.16, 0.12, { suffix: bay.id + '-awning-' + (sx < 0 ? 'L' : 'R') })
    }
  }
  if (T.stall && !bay.noStall) {
    const sw = 1.72, sd = 0.62, sy = 0.82
    b.box({ x: 0, y: sy, z: stallZ, w: sw, h: 0.07, d: sd, mat: 'wood', color: [1, 0.95, 0.86], uvScale: 0.8 })
    b.box({ x: 0, y: sy - 0.09, z: stallZ, w: sw - 0.1, h: 0.09, d: sd - 0.08, mat: 'flat', color: col('#5a3a25') })
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box({ x: sx * (sw / 2 - 0.07), y: sy / 2 - 0.05, z: stallZ + sz * (sd / 2 - 0.06), w: 0.07, h: sy + 0.08, d: 0.07, mat: 'flat', color: col('#4b3322') })
    }
    const goodsCols = ['#c4583a', '#d8b45f', '#6e8b5a', '#9a6a3f', '#cfd2c0', '#8a3f52']
    for (let g = 0; g < 6; g++) {
      const gx = -0.62 + g * 0.24 + (rng() - 0.5) * 0.05
      const gz = stallZ + (rng() - 0.5) * 0.28
      const gh = 0.12 + rng() * 0.16
      const gw = 0.16 + rng() * 0.08
      b.box({ x: gx, y: sy + 0.035 + gh / 2, z: gz, w: gw, h: gh, d: gw * 0.8, mat: 'flat', color: col(goodsCols[g % goodsCols.length]) })
    }
    const cw = 2.06, cd = 1.05, cy0 = 2.03, cy1 = 2.2
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box({ x: sx * (cw / 2 - 0.08), y: cy1 / 2, z: stallZ + sz * (cd / 2 - 0.08), w: 0.055, h: cy1, d: 0.055, mat: 'flat', color: col('#4b3322') })
    }
    const cpal = bay.typeIndex % 2 === 0 ? ['#d8573a', '#f0dfba'] : ['#3f6173', '#f0dfba']
    for (let i = 0; i < 6; i++) {
      const xa = -cw / 2 + cw * i / 6, xb = -cw / 2 + cw * (i + 1) / 6
      const zf2 = stallZ - cd / 2, zb2 = stallZ + cd / 2
      b.quad([[xa, cy0, zf2], [xb, cy0, zf2], [xb, cy1, zb2], [xa, cy1, zb2]], [[0, 0], [1, 0], [1, 1], [0, 1]], col(cpal[i % 2]), 'cloth')
    }
    b.collider('stall', bay.id, side, 0, 0.55, stallZ, sw + 0.08, 1.1, sd + 0.16, { type: T.id })
  }

  // second storey
  if (two) {
    const zEave = zl(0.64), zTop = zl(0.02)
    addRoofSlope(b, { x0: -hw - 0.26, x1: hw + 0.26, zEave, zTop, yEave: 3.26, yTop: 3.8, lift: 0.26, ribs: Math.round((W + 0.5) / 0.46), color: [0.98, 1, 1.02] })
    b.box({ x: 0, y: 3.17, z: zl(0.32), w: W - 0.08, h: 0.08, d: 0.64, mat: 'flat', color: col('#3a2a1e') })
    b.box({ x: 0, y: (3.72 + 5.5) / 2, z: zo(0.15), w: W - 0.14, h: 5.5 - 3.72, d: 0.3, mat: 'plaster', color: [0.98, 0.96, 0.91] })
    b.quad([[-hw + 0.11, 3.7, zl(0.035)], [hw - 0.11, 3.7, zl(0.035)], [hw - 0.11, 3.96, zl(0.035)], [-hw + 0.11, 3.96, zl(0.035)]],
      [[-hw / 0.9, 0], [hw / 0.9, 0], [hw / 0.9, 0.3], [-hw / 0.9, 0.3]], woodTint, 'wood')
    for (const cx of [-W * 0.3, 0, W * 0.3]) {
      addWindow(b, { cx, cy: 4.58, w: 0.78, h: 0.95, z: zl(0.05), frameZ: zl(0.07), side, mullion: false })
    }
    const rz = zl(0.32), ry0 = 3.76, ry1 = 4.18
    b.box({ x: 0, y: ry1, z: rz, w: W - 0.3, h: 0.075, d: 0.09, mat: 'flat', color: col('#713025') })
    b.box({ x: 0, y: ry0 + 0.04, z: rz, w: W - 0.3, h: 0.065, d: 0.07, mat: 'flat', color: col(DARK_WOOD) })
    for (let i = 0; i < 9; i++) {
      const px = -(W - 0.45) / 2 + i * (W - 0.45) / 8
      b.box({ x: px, y: (ry0 + ry1) / 2, z: rz, w: 0.055, h: ry1 - ry0, d: 0.055, mat: 'flat', color: col('#713025') })
    }
    for (const sx of [-1, 1]) b.box({ x: sx * (W / 2 - 0.22), y: (ry0 + ry1) / 2, z: rz, w: 0.09, h: ry1 - ry0 + 0.08, d: 0.09, mat: 'flat', color: col(DARK_WOOD) })
    b.box({ x: 0, y: 5.49, z: zl(0.34), w: W - 0.08, h: 0.07, d: 0.68, mat: 'flat', color: col('#3a2a1e') })
  }

  // roof
  const roofY = two ? eave2 : eave1
  const ridgeY = two ? ridge2 : ridge1
  addGableRoof(b, { x0: -hw - 0.26, x1: hw + 0.26, zEaveFront: zEaveF, zEaveBack: zEaveB, zRidge, yEave: roofY, yRidge: ridgeY, lift: 0.36 })

  return {
    id: bay.id, side, storeys: T.storeys, typeId: T.id, typeName: T.name,
    eaveY: roofY, ridgeY, depth: D, width: W, signCell: T.sign, bannerCell: T.banner,
    awning: T.awning, stall: T.stall,
  }
}

// ---------------------------------------------------------------------------
// street-wide surface + decor
// ---------------------------------------------------------------------------

/** Paving ribbon following the centerline elevation; includes lane crown + apron + kerb strips. */
export function addPaving(b, centerAt, s0, s1, step = 0.7) {
  b.setFrame({ x: 0, y: 0, z: 0, yaw: 0 })
  const lats = [-FACADE_Z, -4.3, -2.98, -LANE_HALF, -1.35, 0, 1.35, LANE_HALF, 2.98, 4.3, FACADE_Z]
  const rows = []
  for (let s = s0; s <= s1 + 1e-6; s += step) rows.push(Math.min(s, s1))
  if (rows[rows.length - 1] < s1 - 1e-6) rows.push(s1)
  const pt = (s, lat) => {
    const c = centerAt(s)
    const nx = c.tz, nz = -c.tx
    const a = Math.abs(lat)
    const y = a <= LANE_HALF ? c.y + 0.045 * (1 - (a / LANE_HALF) * (a / LANE_HALF)) : c.y + 0.02 + Math.min(0.05, (a - LANE_HALF) * 0.012)
    return [c.x + nx * lat, y, c.z + nz * lat]
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const sa = rows[i], sb = rows[i + 1]
    for (let j = 0; j < lats.length - 1; j++) {
      const la = lats[j], lb = lats[j + 1]
      const a = pt(sa, la), bb = pt(sb, la), c = pt(sb, lb), d = pt(sa, lb)
      const mid = (la + lb) / 2
      const shade = Math.abs(mid) < LANE_HALF ? 1 : Math.abs(mid) < 3.0 ? 0.82 : 0.94
      const colr = [shade, shade, shade * 0.98]
      b.quad([a, bb, c, d], [[sa / 3, la / 3], [sb / 3, la / 3], [sb / 3, lb / 3], [sa / 3, lb / 3]], colr, 'paving')
    }
  }
  return rows.length
}

/** Earth/grass skirt behind the shops; quads that would sweep over the walk lane are dropped. */
export function addGroundSkirt(b, centerAt, s0, s1, step = 2.4, latMax = 26) {
  b.setFrame({ x: 0, y: 0, z: 0, yaw: 0 })
  const latsL = [FACADE_Z, 8.5, 12.5, 18, latMax]
  const rows = []
  for (let s = s0; s <= s1 + 1e-6; s += step) rows.push(Math.min(s, s1))
  const samples = []
  for (let s = s0 - 12; s <= s1 + 12; s += 2) samples.push(centerAt(s))
  const laneDist = (x, z) => {
    let m = 1e9
    for (const q of samples) { const d = (x - q.x) * (x - q.x) + (z - q.z) * (z - q.z); if (d < m) m = d }
    return Math.sqrt(m)
  }
  const pt = (s, lat) => {
    const c = centerAt(s)
    const y = c.y - 0.16 + (Math.abs(lat) - FACADE_Z) * 0.035
    return [c.x + c.tz * lat, y, c.z - c.tx * lat]
  }
  let kept = 0, dropped = 0
  for (let i = 0; i < rows.length - 1; i++) {
    for (const sgn of [-1, 1]) {
      for (let j = 0; j < latsL.length - 1; j++) {
        const la = sgn * latsL[j], lb = sgn * latsL[j + 1]
        const a = pt(rows[i], la), bb = pt(rows[i + 1], la), c = pt(rows[i + 1], lb), d = pt(rows[i], lb)
        // reject any quad whose surface (sampled bilinearly) swings within 3.4 m of any centreline point
        let md = 1e9
        for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) {
          const fu = u / 4, fv = v / 4
          const x = (a[0] * (1 - fu) + bb[0] * fu) * (1 - fv) + (d[0] * (1 - fu) + c[0] * fu) * fv
          const z = (a[2] * (1 - fu) + bb[2] * fu) * (1 - fv) + (d[2] * (1 - fu) + c[2] * fu) * fv
          const dd = laneDist(x, z); if (dd < md) md = dd
        }
        if (md < 3.4) { dropped++; continue }
        kept++
        const g = 0.75 + 0.2 * Math.sin(rows[i] * 0.21 + j) + (j % 2) * 0.05
        b.quad([a, bb, c, d], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.33 * g, 0.4 * g, 0.2 * g], 'flat')
      }
    }
  }
  return { kept, dropped }
}

/** Rope + red lanterns slung across the lane (decor only, no collision, min clearance >= 3.2 m). */
export function addLanternString(b, centerAt, s, eaveYLeft, eaveYRight) {
  const c = centerAt(s)
  const yaw = Math.atan2(-c.tz, c.tx)
  b.setFrame({ x: c.x, y: c.y, z: c.z, yaw })
  const zL = -6.45, zR = 6.45
  const yL = eaveYLeft + 0.05, yR = eaveYRight + 0.05
  const sag = 0.35
  const N = 16
  const at = (t) => [0, yL + (yR - yL) * t - sag * 4 * t * (1 - t), zL + (zR - zL) * t]
  for (let i = 0; i < N; i++) {
    const a = at(i / N), bb = at((i + 1) / N)
    b.quad([[-0.025, a[1], a[2]], [0.025, a[1], a[2]], [0.025, bb[1], bb[2]], [-0.025, bb[1], bb[2]]],
      [[0, 0], [1, 0], [1, 1], [0, 1]], col('#2a221c'), 'flat')
  }
  for (const t of [0.16, 0.32, 0.5, 0.68, 0.84]) {
    const p = at(t)
    addLantern(b, 0, p[1] - 0.02, p[2], 0.15)
  }
}

/** Low-poly background tree (cypress-ish cones) placed behind the shop rows. */
export function addTree(b, x, y, z, height, seed = 1) {
  const rng = mulberry32(seed)
  b.setFrame({ x, y, z, yaw: rng() * 6.28 })
  const th = height * 0.38
  b.box({ x: 0, y: th / 2, z: 0, w: 0.32, h: th, d: 0.32, mat: 'flat', color: col('#4a3624') })
  const layers = 3
  for (let l = 0; l < layers; l++) {
    const base = th * 0.72 + l * height * 0.2
    const rad = height * (0.28 - l * 0.055)
    const hh = height * 0.34
    const seg = 7
    const top = base + hh
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2
      b.tri([[Math.cos(a0) * rad, base, Math.sin(a0) * rad], [Math.cos(a1) * rad, base, Math.sin(a1) * rad], [0, top, 0]],
        [[0, 0], [1, 0], [0.5, 1]], [0.11 + l * 0.015, 0.2 + l * 0.02, 0.11], 'flat')
    }
  }
}

/** Stone bollard at a portal clearance corner (marks the opening; never in the lane). */
export function addBollard(b, x, y, z, yaw = 0) {
  b.setFrame({ x, y, z, yaw })
  b.box({ x: 0, y: 0.1, z: 0, w: 0.44, h: 0.2, d: 0.44, mat: 'paving', color: [0.82, 0.8, 0.76] })
  b.box({ x: 0, y: 0.56, z: 0, w: 0.3, h: 0.75, d: 0.3, mat: 'paving', color: [0.9, 0.88, 0.84] })
  b.box({ x: 0, y: 0.98, z: 0, w: 0.4, h: 0.14, d: 0.4, mat: 'flat', color: col('#7c7366') })
  b.box({ x: 0, y: 1.12, z: 0, w: 0.22, h: 0.18, d: 0.22, mat: 'paving', color: [0.86, 0.84, 0.8] })
  return { w: 0.44, h: 1.2, d: 0.44 }
}
// ---------------------------------------------------------------------------
// Tai'an city-street additions (task-113, W4): 石灯 / 国槐树池 / 石敢当石
// ---------------------------------------------------------------------------

/** Stone lantern (石灯) standing on the pavement edge. (x,y,z) = base at ground; yaw aligns to bay frame. */
export function addStoneLantern(b, x, y, z, yaw = 0, seed = 1) {
  b.setFrame({ x, y, z, yaw })
  const stone = [0.84, 0.82, 0.77]
  const stoneDark = col('#6d6a61')
  b.box({ x: 0, y: 0.10, z: 0, w: 0.62, h: 0.20, d: 0.62, mat: 'paving', color: [0.82, 0.8, 0.76] })
  b.box({ x: 0, y: 0.26, z: 0, w: 0.46, h: 0.14, d: 0.46, mat: 'paving', color: [0.88, 0.86, 0.81] })
  b.box({ x: 0, y: 0.66, z: 0, w: 0.24, h: 0.68, d: 0.24, mat: 'paving', color: stone })
  b.box({ x: 0, y: 1.02, z: 0, w: 0.5, h: 0.08, d: 0.5, mat: 'flat', color: stoneDark })
  // lamp chamber: warm emissive core + four stone corner posts
  b.box({ x: 0, y: 1.28, z: 0, w: 0.31, h: 0.36, d: 0.31, mat: 'warm', color: [1, 0.82, 0.55] })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box({ x: sx * 0.205, y: 1.28, z: sz * 0.205, w: 0.075, h: 0.4, d: 0.075, mat: 'flat', color: stoneDark })
  }
  b.box({ x: 0, y: 1.5, z: 0, w: 0.6, h: 0.09, d: 0.6, mat: 'flat', color: col('#7a766c') })
  b.box({ x: 0, y: 1.575, z: 0, w: 0.42, h: 0.07, d: 0.42, mat: 'paving', color: [0.9, 0.88, 0.83] })
  b.box({ x: 0, y: 1.66, z: 0, w: 0.2, h: 0.12, d: 0.2, mat: 'flat', color: stoneDark })
  b.box({ x: 0, y: 1.78, z: 0, w: 0.11, h: 0.15, d: 0.11, mat: 'paving', color: [0.86, 0.84, 0.79] })
  return { heightM: 1.85, warm: seed % 2 === 0 }
}

/** Low-poly broadleaf crown clump (octahedral blob, 12 tris) with outward normals. */
function addCrownBlob(b, cx, cy, cz, r, rng, ySquash = 0.78) {
  const palette = ['#2e4725', '#38552b', '#263f1f', '#416032', '#324d27']
  const color = col(palette[Math.floor(rng() * palette.length) % palette.length])
  const rot = rng() * Math.PI * 2
  const ring = []
  const n = 6
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2
    const rr = r * (0.86 + rng() * 0.22)
    ring.push([cx + Math.cos(a) * rr, cy, cz + Math.sin(a) * rr])
  }
  const top = [cx, cy + r * ySquash, cz]
  const bot = [cx, cy - r * ySquash, cz]
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n]
    b.tri([top, c, a], [[0.5, 1], [1, 0.5], [0, 0.5]], color, 'flat')
    b.tri([bot, a, c], [[0.5, 0], [0, 0.5], [1, 0.5]], color, 'flat')
  }
}

/** 国槐 (Chinese scholar tree): trunk + 6-7 broadleaf crown clumps; returns top height. */
export function addBroadleafTree(b, { x, y, z, height = 5.8, seed = 1 }) {
  const rng = mulberry32(seed >>> 0)
  b.setFrame({ x, y, z, yaw: rng() * 6.28 })
  const th = height * 0.48
  b.box({ x: 0, y: th / 2, z: 0, w: 0.3, h: th, d: 0.3, mat: 'flat', color: col('#493626') })
  b.box({ x: 0.1, y: th * 0.9, z: 0.08, w: 0.5, h: 0.18, d: 0.5, mat: 'flat', color: col('#3d2d20') })
  const crownY = th + height * 0.2
  addCrownBlob(b, 0, crownY, 0, height * 0.3, rng)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng() * 0.5
    const rr = height * (0.16 + rng() * 0.1)
    addCrownBlob(b, Math.cos(a) * rr, crownY + (rng() - 0.45) * height * 0.26, Math.sin(a) * rr, height * (0.19 + rng() * 0.07), rng)
  }
  return height + 0.6
}

/** 国槐 tree pit (树池): stone rim + soil + tree. Origin = pit centre on the pavement (y = ground). */
export function addTreePit(b, { x, y, z, yaw = 0, seed = 1, height = 5.8 }) {
  b.setFrame({ x, y, z, yaw })
  for (const sz of [-1, 1]) b.box({ x: 0, y: 0.17, z: sz * 0.68, w: 1.52, h: 0.34, d: 0.16, mat: 'paving', color: [0.86, 0.84, 0.79] })
  for (const sx of [-1, 1]) b.box({ x: sx * 0.68, y: 0.17, z: 0, w: 0.16, h: 0.34, d: 1.2, mat: 'paving', color: [0.84, 0.82, 0.77] })
  b.box({ x: 0, y: 0.25, z: 0, w: 1.2, h: 0.1, d: 1.2, mat: 'flat', color: col('#3a2c1c') })
  addBroadleafTree(b, { x, y: y + 0.28, z, height, seed })
  return { rimW: 1.52, rimH: 0.34, height }
}

/** Small 泰山石敢当 stone stele beside a shopfront (visual + optional collider by caller). */
export function addShigandangStone(b, x, y, z, yaw = 0) {
  b.setFrame({ x, y, z, yaw })
  b.box({ x: 0, y: 0.08, z: 0, w: 0.64, h: 0.16, d: 0.46, mat: 'paving', color: [0.82, 0.8, 0.75] })
  b.box({ x: 0, y: 0.55, z: 0, w: 0.46, h: 0.86, d: 0.3, mat: 'paving', color: [0.83, 0.8, 0.72] })
  b.box({ x: 0, y: 0.96, z: 0, w: 0.5, h: 0.1, d: 0.34, mat: 'flat', color: col('#6b665a') })
  return { heightM: 1.02 }
}
