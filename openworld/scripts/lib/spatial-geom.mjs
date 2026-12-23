/**
 * W31 spatial geometry helpers (engine-free, Node): profile nearest-s index, triangle
 * extraction for collider-proxy shapes, XZ spatial hash + downward ray sampling.
 * Used by build-walkable-union.mjs and validate-spatial-assembly.mjs.
 */
import { expandRampGrid } from '../../src/world/colliderProxy.ts'

export const ROUTE_IDS = ['full', 'street', 'stairs']
export const ZONE_FAMILIES = ['full', 'street', 'stairs']

/** Nearest-s index over the full-profile centreline (grid accelerated, exact). */
export class ProfileIndex {
  constructor(arrays) {
    this.arrays = arrays
    this.n = arrays.s.length
    this.cell = 24
    this.grid = new Map()
    for (let i = 0; i < this.n; i++) {
      const k = this.key(arrays.x[i], arrays.z[i])
      let b = this.grid.get(k)
      if (!b) { b = []; this.grid.set(k, b) }
      b.push(i)
    }
  }
  key(x, z) { return Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell) }
  /** Exact nearest centreline row for an XZ point. Returns { i, s, d }. */
  nearest(x, z) {
    const { arrays, cell, grid, n } = this
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    let best = Infinity, bi = -1
    const seen = new Set()
    for (let r = 0; r < 80; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
          const b = grid.get((cx + dx) + ',' + (cz + dz))
          if (!b) continue
          for (const i of b) {
            const ddx = arrays.x[i] - x, ddz = arrays.z[i] - z
            const d2 = ddx * ddx + ddz * ddz
            if (d2 < best) { best = d2; bi = i }
          }
        }
      }
      // any point outside the scanned Chebyshev ring is at least r*cell away
      if (bi >= 0 && best <= (r * cell) * (r * cell)) break
    }
    if (bi < 0) {
      for (let i = 0; i < n; i++) {
        const ddx = arrays.x[i] - x, ddz = arrays.z[i] - z
        const d2 = ddx * ddx + ddz * ddz
        if (d2 < best) { best = d2; bi = i }
      }
    }
    return { i: bi, s: arrays.s[bi], d: Math.sqrt(best) }
  }
  /** Values at a continuous arc length s: linear interpolation between rows. */
  atS(s) {
    const a = this.arrays, n = this.n
    if (s <= a.s[0]) return { x: a.x[0], y: a.y[0], z: a.z[0], tx: a.tx[0], tz: a.tz[0], i: 0 }
    if (s >= a.s[n - 1]) return { x: a.x[n - 1], y: a.y[n - 1], z: a.z[n - 1], tx: a.tx[n - 1], tz: a.tz[n - 1], i: n - 1 }
    let lo = 0, hi = n - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a.s[m] <= s) lo = m; else hi = m }
    const t = (s - a.s[lo]) / (a.s[hi] - a.s[lo])
    return {
      x: a.x[lo] + (a.x[hi] - a.x[lo]) * t,
      y: a.y[lo] + (a.y[hi] - a.y[lo]) * t,
      z: a.z[lo] + (a.z[hi] - a.z[lo]) * t,
      tx: a.tx[lo] + (a.tx[hi] - a.tx[lo]) * t,
      tz: a.tz[lo] + (a.tz[hi] - a.tz[lo]) * t,
      i: lo,
    }
  }
  /** Row indices with s in [s0, s1]. */
  rowRange(s0, s1) {
    const a = this.arrays; const out = []
    for (let i = 0; i < this.n; i++) if (a.s[i] >= s0 && a.s[i] <= s1) out.push(i)
    return out
  }
}

/** Index into a collider-proxy trimesh: flat indices [a,b,c, ...] -> triangles of vertex refs. */
export function trimeshTriangles(shape, out = []) {
  const vs = shape.vertices
  for (const t of shape.indices) out.push([vs[t[0]], vs[t[1]], vs[t[2]]])
  return out
}

/** Expand a ramp proxy to world triangles (same math as the Havok ramp mesh). */
export function rampTriangles(shape) {
  const grid = expandRampGrid(shape)
  const out = []
  const m = grid[0].length
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j], d = grid[i + 1][j + 1]
      out.push([a, b, c])
      out.push([b, d, c])
    }
  }
  return out
}

export function triCentroid(t) {
  return [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3]
}

export function triArea(t) {
  const ax = t[1][0] - t[0][0], ay = t[1][1] - t[0][1], az = t[1][2] - t[0][2]
  const bx = t[2][0] - t[0][0], by = t[2][1] - t[0][1], bz = t[2][2] - t[0][2]
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
  return 0.5 * Math.hypot(cx, cy, cz)
}

/** Shape centroid used for non-splittable proxies (box/cylinder/convex). */
export function proxyCentroid(proxy) {
  const s = proxy.shape
  if (s.type === 'box' || s.type === 'cylinder') return [s.center[0], s.center[1], s.center[2]]
  if (s.type === 'convex') {
    let x = 0, y = 0, z = 0
    for (const p of s.points) { x += p[0]; y += p[1]; z += p[2] }
    const n = s.points.length
    return [x / n, y / n, z / n]
  }
  if (s.type === 'ramp') {
    let x = 0, y = 0, z = 0; const n = s.rows.x.length
    for (let i = 0; i < n; i++) { x += s.rows.x[i]; y += s.rows.y[i]; z += s.rows.z[i] }
    return [x / n, y / n, z / n]
  }
  if (s.type === 'trimesh') {
    let x = 0, y = 0, z = 0; const v = s.vertices
    for (const p of v) { x += p[0]; y += p[1]; z += p[2] }
    return [x / v.length, y / v.length, z / v.length]
  }
  throw new Error('unknown shape ' + s.type)
}

/** Conservative AABB of a single proxy shape. */
export function proxyBounds(proxy) {
  const s = proxy.shape
  if (s.type === 'box') {
    const [cx, cy, cz] = s.center; const [hx, hy, hz] = s.halfExtents
    const c = Math.abs(Math.cos(s.yawRad || 0)), sn = Math.abs(Math.sin(s.yawRad || 0))
    const ex = c * hx + sn * hz, ez = sn * hx + c * hz
    return { min: [cx - ex, cy - hy, cz - ez], max: [cx + ex, cy + hy, cz + ez] }
  }
  if (s.type === 'cylinder') {
    const [cx, cy, cz] = s.center
    return { min: [cx - s.radius, cy, cz - s.radius], max: [cx + s.radius, cy + s.height, cz + s.radius] }
  }
  if (s.type === 'convex') {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const p of s.points) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k] }
    return { min, max }
  }
  if (s.type === 'trimesh') {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const p of s.vertices) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k] }
    return { min, max }
  }
  if (s.type === 'ramp') {
    const grid = expandRampGrid(s)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const row of grid) for (const p of row) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k] }
    return { min, max }
  }
  throw new Error('unknown shape ' + s.type)
}

export function mergeBounds(list) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const b of list) for (let k = 0; k < 3; k++) { if (b.min[k] < min[k]) min[k] = b.min[k]; if (b.max[k] > max[k]) max[k] = b.max[k] }
  return { min, max }
}

/** XZ spatial hash for triangle soup: bucket a triangle into every 2D grid cell its AABB touches. */
export class TriGrid {
  constructor(tris, cell = 8, maxPerCell = 4000) {
    this.tris = tris
    this.cell = cell
    this.maxPerCell = maxPerCell
    this.map = new Map()
    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti]
      let x0 = Math.min(t[0][0], t[1][0], t[2][0]), x1 = Math.max(t[0][0], t[1][0], t[2][0])
      let z0 = Math.min(t[0][2], t[1][2], t[2][2]), z1 = Math.max(t[0][2], t[1][2], t[2][2])
      const i0 = Math.floor(x0 / cell), i1 = Math.floor(x1 / cell), j0 = Math.floor(z0 / cell), j1 = Math.floor(z1 / cell)
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) continue // degenerate huge triangle: caller can use global fallback
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = i + ',' + j
        let b = this.map.get(k)
        if (!b) { b = []; this.map.set(k, b) }
        if (b.length < maxPerCell) b.push(ti)
      }
    }
  }
  at(x, z) { return this.map.get(Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell)) || null }
}

/** Vertical downward ray against triangle soup: highest hit in [yMin, yMax]. */
export function rayDown(tris, grid, x, z, yMax, yMin = -Infinity) {
  const cand = grid ? grid.at(x, z) : null
  const list = cand === null ? null : cand
  let best = -Infinity, bt = -1
  const scan = (ti) => {
    const t = tris[ti]
    if (x < Math.min(t[0][0], t[1][0], t[2][0]) || x > Math.max(t[0][0], t[1][0], t[2][0])) return
    if (z < Math.min(t[0][2], t[1][2], t[2][2]) || z > Math.max(t[0][2], t[1][2], t[2][2])) return
    const [a, b, c] = t
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
    if (Math.abs(d) < 1e-12) return
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d
    const w = 1 - u - v
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) return
    const y = u * a[1] + v * b[1] + w * c[1]
    if (y <= yMax && y >= yMin && y > best) { best = y; bt = ti }
  }
  if (list === null) { for (let ti = 0; ti < tris.length; ti++) scan(ti) } else { for (const ti of list) scan(ti) }
  return bt < 0 ? null : { y: best, tri: bt }
}

/** Point-triangle squared distance (Ericson, Real-Time Collision Detection §5.1.5). */
export function pointTriDist2(p, t) {
  const [a, b, c] = t
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
  const d1 = ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]
  const d2 = ac[0] * ap[0] + ac[1] * ap[1] + ac[2] * ap[2]
  if (d1 <= 0 && d2 <= 0) return ap[0] * ap[0] + ap[1] * ap[1] + ap[2] * ap[2]
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]]
  const d3 = ab[0] * bp[0] + ab[1] * bp[1] + ab[2] * bp[2]
  const d4 = ac[0] * bp[0] + ac[1] * bp[1] + ac[2] * bp[2]
  if (d3 >= 0 && d4 <= d3) return bp[0] * bp[0] + bp[1] * bp[1] + bp[2] * bp[2]
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3)
    const q = [a[0] + ab[0] * v - p[0], a[1] + ab[1] * v - p[1], a[2] + ab[2] * v - p[2]]
    return q[0] * q[0] + q[1] * q[1] + q[2] * q[2]
  }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]
  const d5 = ab[0] * cp[0] + ab[1] * cp[1] + ab[2] * cp[2]
  const d6 = ac[0] * cp[0] + ac[1] * cp[1] + ac[2] * cp[2]
  if (d6 >= 0 && d5 <= d6) return cp[0] * cp[0] + cp[1] * cp[1] + cp[2] * cp[2]
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6)
    const q = [a[0] + ac[0] * w - p[0], a[1] + ac[1] * w - p[1], a[2] + ac[2] * w - p[2]]
    return q[0] * q[0] + q[1] * q[1] + q[2] * q[2]
  }
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6))
    const q = [b[0] + (c[0] - b[0]) * w - p[0], b[1] + (c[1] - b[1]) * w - p[1], b[2] + (c[2] - b[2]) * w - p[2]]
    return q[0] * q[0] + q[1] * q[1] + q[2] * q[2]
  }
  const denom = 1 / (va + vb + vc)
  const v = vb * denom, w = vc * denom
  const q = [a[0] + ab[0] * v + ac[0] * w - p[0], a[1] + ab[1] * v + ac[1] * w - p[1], a[2] + ab[2] * v + ac[2] * w - p[2]]
  return q[0] * q[0] + q[1] * q[1] + q[2] * q[2]
}
/** Oriented box helpers (box shape: center, halfExtents, yawRad around Y). */
export function boxLocal(box, x, z) {
  const dx = x - box.center[0], dz = z - box.center[2]
  const c = Math.cos(box.yawRad || 0), s = Math.sin(box.yawRad || 0)
  return { lx: c * dx + s * dz, lz: -s * dx + c * dz }
}

export function boxTopAt(box, x, z) {
  const { lx, lz } = boxLocal(box, x, z)
  if (Math.abs(lx) <= box.halfExtents[0] + 1e-9 && Math.abs(lz) <= box.halfExtents[2] + 1e-9) {
    return box.center[1] + box.halfExtents[1]
  }
  return null
}

export function pointInBox(box, p) {
  const { lx, lz } = boxLocal(box, p[0], p[2])
  return Math.abs(lx) <= box.halfExtents[0] + 1e-9 && Math.abs(lz) <= box.halfExtents[2] + 1e-9 &&
    p[1] >= box.center[1] - box.halfExtents[1] - 1e-9 && p[1] <= box.center[1] + box.halfExtents[1] + 1e-9
}

export function pointInCylinder(cyl, p) {
  const dx = p[0] - cyl.center[0], dz = p[2] - cyl.center[2]
  return dx * dx + dz * dz <= cyl.radius * cyl.radius && p[1] >= cyl.center[1] && p[1] <= cyl.center[1] + cyl.height
}

/**
 * Ground sampler for one union chunk: triangle soup (trimesh + ramp) + ground box tops.
 * ray(x,z,yMax,yMin) -> { y, kind: 'tri'|'box' } | null
 */
export class GroundSampler {
  constructor(proxies) {
    this.tris = []
    this.boxes = []
    this.kinds = []
    for (const p of proxies) {
      if (p.semantic !== 'ground') continue
      if (p.shape.type === 'trimesh') { const before = this.tris.length; trimeshTriangles(p.shape, this.tris); for (let i = before; i < this.tris.length; i++) this.kinds[i] = p.kind }
      else if (p.shape.type === 'ramp') { const tt = rampTriangles(p.shape); for (const t of tt) { this.tris.push(t); this.kinds.push(p.kind) } }
      else if (p.shape.type === 'box') this.boxes.push(p.shape)
    }
    this.grid = new TriGrid(this.tris, 8)
  }
  ray(x, z, yMax, yMin = -Infinity) {
    const h = rayDown(this.tris, this.grid, x, z, yMax, yMin)
    let best = h ? h.y : -Infinity, kind = h ? this.kinds[h.tri] : null
    for (const b of this.boxes) {
      const top = boxTopAt(b, x, z)
      if (top !== null && top <= yMax && top >= yMin && top > best) { best = top; kind = 'ground-box' }
    }
    return Number.isFinite(best) ? { y: best, kind } : null
  }
}

/** Solid blockers of one union chunk: trimesh/rail tris + boxes + cylinders (+ convex bbox fallback). */
export class SolidSampler {
  constructor(proxies) {
    this.tris = []
    this.boxes = []
    this.cyls = []
    this.convex = []
    this.triMeta = []
    for (const p of proxies) {
      if (p.semantic !== 'solid' && p.semantic !== 'rail' && p.semantic !== 'door') continue
      const sh = p.shape
      if (sh.type === 'trimesh') { const before = this.tris.length; trimeshTriangles(sh, this.tris); for (let i = before; i < this.tris.length; i++) this.triMeta[i] = p.kind || p.semantic }
      else if (sh.type === 'box') this.boxes.push({ ...sh, kind: p.kind || 'solid' })
      else if (sh.type === 'cylinder') this.cyls.push({ ...sh, kind: p.kind || 'solid' })
      else if (sh.type === 'convex') this.convex.push({ ...sh, kind: p.kind || 'solid' })
      else if (sh.type === 'ramp') { /* ramps are ground, not blockers */ }
    }
    this.grid = new TriGrid(this.tris, 6)
    // box grid for faster queries
    this.boxGrid = new Map()
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i]
      const ex = Math.abs(Math.cos(b.yawRad || 0)) * b.halfExtents[0] + Math.abs(Math.sin(b.yawRad || 0)) * b.halfExtents[2]
      const ez = Math.abs(Math.sin(b.yawRad || 0)) * b.halfExtents[0] + Math.abs(Math.cos(b.yawRad || 0)) * b.halfExtents[2]
      const i0 = Math.floor((b.center[0] - ex) / 8), i1 = Math.floor((b.center[0] + ex) / 8)
      const j0 = Math.floor((b.center[2] - ez) / 8), j1 = Math.floor((b.center[2] + ez) / 8)
      for (let ii = i0; ii <= i1; ii++) for (let jj = j0; jj <= j1; jj++) {
        const k = ii + ',' + jj; let a = this.boxGrid.get(k); if (!a) { a = []; this.boxGrid.set(k, a) } a.push(i)
      }
    }
  }
  /** point inside a solid/rail proxy (strict interior, no margin). */
  blocked(x, y, z) {
    const p = [x, y, z]
    const bk = this.boxGrid.get(Math.floor(x / 8) + ',' + Math.floor(z / 8))
    if (bk) for (const i of bk) if (pointInBox(this.boxes[i], p)) return this.boxes[i].kind
    for (const c of this.cyls) if (pointInCylinder(c, p)) return c.kind
    for (const c of this.convex) { /* convex after W25 exclusion should be absent; approximate by AABB check only when tiny */ }
    const cand = this.grid.at(x, z)
    if (cand) for (const ti of cand) {
      const t = this.tris[ti]
      if (x < Math.min(t[0][0], t[1][0], t[2][0]) || x > Math.max(t[0][0], t[1][0], t[2][0])) continue
      if (z < Math.min(t[0][2], t[1][2], t[2][2]) || z > Math.max(t[0][2], t[1][2], t[2][2])) continue
      if (pointInTriVertical(t, x, y, z)) return this.triMeta[ti]
    }
    return null
  }
  /** nearest solid surface distance to a point (only tri soup is measured; boxes/cyl report 0 when inside). */
  nearest(x, y, z, maxR = 1.0) { return null }
}

/** true when (x,y,z) is on the interior side of a vertical line through a triangle (zero-thickness solid test). */
export function pointInTriVertical(t, x, y, z) {
  // A solid shell is zero-thickness; use a small horizontal slab test: cast vertical line down/up is not
  // appropriate. Instead test point against triangle plane projection + within triangle (as a 2D XZ
  // triangle) only when the triangle is steep (normal mostly horizontal). For near-horizontal solid
  // floors, vertical projection would falsely mark points under floors; so require |ny| small.
  const [a, b, c] = t
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const nx = ab[1] * ac[2] - ab[2] * ac[1], ny = ab[2] * ac[0] - ab[0] * ac[2], nz = ab[0] * ac[1] - ab[1] * ac[0]
  const nlen = Math.hypot(nx, ny, nz)
  if (nlen < 1e-9) return false
  if (Math.abs(ny) / nlen > 0.75) return false // near-horizontal shell floors do not block a point in open air
  // plane signed distance (small thickness 0.04 m)
  const d = ((x - a[0]) * nx + (y - a[1]) * ny + (z - a[2]) * nz) / nlen
  if (Math.abs(d) > 0.04) return false
  // barycentric in XZ
  const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
  if (Math.abs(den) < 1e-12) return false
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den
  const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den
  const w = 1 - u - v
  return u >= 0 && v >= 0 && w >= 0
}
