/**
 * terrain-fusion-lib.mjs — W9 / task-119: fuse the 25 landmark sites with the Taishan mountain.
 *
 * The P2 collision layer gives every non-daimiao station a walkable 'route-following
 * heightfield terrace' (h(x,z) = nearest centreline y, 2-2.75 m grid trimesh) plus boundary
 * walls. The rendered DEM (build-landscape) only blends to the route inside a narrow corridor
 * (main 42 m / conflict 10 m) and falls back to the raw 30 m DEM elsewhere, so in the 5
 * switchback conflict zones (and a few coarse-grid sites) the mountain rises metres to tens of
 * metres ABOVE the walkable terrace (grass/cave swallowing the site), or drops far below it
 * (floating stair/terrace).
 *
 * Fix: for each of the 20 ground clusters (25 stations), build an exact 'site bench' terrain
 * patch from the collision ground grid shifted down by dropM (default 1.15 m = the same drop
 * used by the route corridor). The bench is a first-class terrain mesh (same triangulation as
 * the collision ground), the main/6 m DEM is eroded below it where needed and blended from the
 * bench boundary out to the natural mountain over transitionM. A rock rim (retaining wall) is
 * generated in landscapeBackdrop around the bench boundary.
 *
 * Everything here is pure Node (no Babylon import) so build scripts / audits / unit tests can
 * share one sampler. The sampler is triangle-exact with the runtime terrain mesh.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const TERRAIN_FUSION_SCHEMA = 'taishan-terrain-fusion-1'
export const FUSION_DEFAULTS = Object.freeze({
  dropM: 1.15,           // bench top = walkable ground - dropM (same as the route corridor drop)
  transitionM: 24,       // horizontal band outside the bench rect that blends back to the natural DEM
  erosionMarginM: 0.18,  // hidden DEM must sit this far below the bench (anti poke-through margin)
  maxErosionIters: 18,
  sampleStepM: 1.6,      // erosion sampling spacing (triangle barycentric lattice)
})

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a || 1), 0, 1); return t * t * (3 - 2 * t) }
const r3 = (v) => Math.round(v * 1000) / 1000

// ---------------------------------------------------------------------------
// corner-bilinear mapping (same as landscapeBackdrop.ts / old terrain.ts)
// ---------------------------------------------------------------------------
export function cornerUVFromXZ(corners, x, z) {
  const nw = corners.nw, ne = corners.ne, sw = corners.sw, se = corners.se
  const bx = ne[0] - nw[0], bz = ne[1] - nw[1], cx = sw[0] - nw[0], cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0], dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 14; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v, pz = nw[1] + bz * u + cz * v + dz * u * v
    const ex = x - px, ez = z - pz
    const au = bx + dx * v, az = bz + dz * v, bu = cx + dx * u, bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-12) return null
    u += (ex * bz2 - bu * ez) / det
    v += (au * ez - ex * az) / det
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  }
  return [u, v]
}
export function xzAtUV(corners, u, v) {
  const nw = corners.nw, ne = corners.ne, sw = corners.sw, se = corners.se
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v
  return [nw[0] * w00 + ne[0] * w10 + sw[0] * w01 + se[0] * w11, nw[1] * w00 + ne[1] * w10 + sw[1] * w01 + se[1] * w11]
}

function bisectLE(arr, v) {
  let lo = 0, hi = arr.length - 1
  if (v <= arr[0]) return 0
  if (v >= arr[hi]) return hi - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m }
  return lo
}

/** point-in-triangle height (xz) — null when outside. Triangles use the runtime split. */
function triHeightXZ(x, z, ax, az, ay, bx, bz, by, cx, cz, cy) {
  const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
  if (Math.abs(den) < 1e-12) return null
  const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den
  const w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den
  const w2 = 1 - w0 - w1
  if (w0 < -1e-7 || w1 < -1e-7 || w2 < -1e-7) return null
  return w0 * ay + w1 * by + w2 * cy
}

// ---------------------------------------------------------------------------
// Terrain samplers (exact wrt the rendered triangle mesh)
// ---------------------------------------------------------------------------
export function sampleMainTier(tier, corners, x, z) {
  const uv = cornerUVFromXZ(corners, x, z)
  if (!uv) return null
  const u = uv[0], v = uv[1]
  if (u < 0 || u > 1 || v < 0 || v > 1) return null
  const us = tier.us, vs = tier.vs
  if (u < us[0] || u > us[us.length - 1] || v < vs[0] || v > vs[vs.length - 1]) return null
  const i = bisectLE(us, u), j = bisectLE(vs, v)
  const p00 = xzAtUV(corners, us[i], vs[j]), p10 = xzAtUV(corners, us[i + 1], vs[j])
  const p01 = xzAtUV(corners, us[i], vs[j + 1]), p11 = xzAtUV(corners, us[i + 1], vs[j + 1])
  const k00 = j * tier.cols + i, k10 = k00 + 1, k01 = (j + 1) * tier.cols + i, k11 = k01 + 1
  const h00 = tier.heights[k00], h10 = tier.heights[k10], h01 = tier.heights[k01], h11 = tier.heights[k11]
  let h = triHeightXZ(x, z, p00[0], p00[1], h00, p10[0], p10[1], h10, p01[0], p01[1], h01)
  if (h === null) h = triHeightXZ(x, z, p10[0], p10[1], h10, p11[0], p11[1], h11, p01[0], p01[1], h01)
  return h
}

/** regular x/z-aligned grid sampler: heights indexed j*cols+i (same as tier zones). */
function sampleAlignedGrid(grid, x, z) {
  const { cols, rows, x0, z0 } = grid
  const dx = grid.dx ?? grid.stepM, dz = grid.dz ?? grid.stepM
  if (x < x0 || x > x0 + (cols - 1) * dx || z < z0 || z > z0 + (rows - 1) * dz) return null
  const fi = Math.min(cols - 1 - 1e-9, Math.max(0, (x - x0) / dx))
  const fj = Math.min(rows - 1 - 1e-9, Math.max(0, (z - z0) / dz))
  const i = Math.min(cols - 2, Math.floor(fi)), j = Math.min(rows - 2, Math.floor(fj))
  const fx = fi - i, fy = fj - j
  const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
  const ha = grid.heights[a], hb = grid.heights[b], hc = grid.heights[c], hd = grid.heights[d]
  if (fx + fy <= 1) return ha + fx * (hb - ha) + fy * (hc - ha)
  return hd + (1 - fy) * (hb - hd) + (1 - fx) * (hc - hd)
}

/** Visible terrain height including site benches (if present) and 6 m conflict zones. */
export function sampleTerrainTier(tier, corners, x, z) {
  for (const b of tier.benches ?? []) {
    const h = sampleAlignedGrid(b, x, z)
    if (h !== null) return h
  }
  for (const zn of tier.zones ?? []) {
    const h = sampleAlignedGrid(zn, x, z)
    if (h !== null) return h
  }
  return sampleMainTier(tier, corners, x, z)
}

/** Underlying DEM height (zones + main only, ignoring the bench overlay). */
export function sampleUnderTier(tier, corners, x, z) {
  for (const zn of tier.zones ?? []) {
    const h = sampleAlignedGrid(zn, x, z)
    if (h !== null) return h
  }
  return sampleMainTier(tier, corners, x, z)
}

// ---------------------------------------------------------------------------
// Ground clusters (from collision ground trimesh)
// ---------------------------------------------------------------------------
export function loadFusionClusters(root) {
  const w3 = JSON.parse(readFileSync(join(root, 'public/data/world.v3.json'), 'utf8'))
  const clusters = []
  const byRect = new Map()
  for (const a of w3.attractions ?? []) {
    if (a.stationId === 'daimiao') continue
    const g = a.collision?.ground
    if (!g || !Array.isArray(g.rect)) continue
    const key = JSON.stringify(g.rect)
    let c = byRect.get(key)
    if (!c) {
      const col = JSON.parse(readFileSync(join(root, 'public/data/landmarks', a.stationId, 'collision.json'), 'utf8'))
      c = buildClusterFromCollision(col, key)
      c.key = a.stationId
      byRect.set(key, c)
      clusters.push(c)
    }
    c.members.push(a.stationId)
  }
  for (const c of clusters) c.key = c.members.join('+')
  return clusters
}

function buildClusterFromCollision(col, key) {
  const gps = (col.proxies ?? []).filter((p) => p.kind && p.kind.includes('ground') && p.shape && p.shape.type === 'trimesh')
  if (!gps.length) throw new Error('collision cluster without ground trimesh: ' + key)
  const xsSet = new Set(), zsSet = new Set()
  for (const p of gps) for (const v of p.shape.vertices) { xsSet.add(v[0]); zsSet.add(v[2]) }
  const xs = [...xsSet].sort((a, b) => a - b), zs = [...zsSet].sort((a, b) => a - b)
  const cols = xs.length, rows = zs.length
  const xi = new Map(xs.map((x, i) => [x, i])), zi = new Map(zs.map((z, j) => [z, j]))
  const heights = new Float64Array(cols * rows).fill(NaN)
  for (const p of gps) for (const v of p.shape.vertices) {
    const i = xi.get(v[0]), j = zi.get(v[2])
    if (i === undefined || j === undefined) throw new Error('ground vertex off grid')
    heights[j * cols + i] = v[1]
  }
  for (let k = 0; k < heights.length; k++) if (!Number.isFinite(heights[k])) throw new Error('ground heightfield hole at ' + k + ' (' + key + ')')
  // sanity: grid must be near-uniform (round3 coordinates)
  const dx = (xs[cols - 1] - xs[0]) / (cols - 1), dz = (zs[rows - 1] - zs[0]) / (rows - 1)
  let maxDev = 0
  for (let i = 0; i < cols; i++) maxDev = Math.max(maxDev, Math.abs(xs[i] - (xs[0] + i * dx)))
  for (let j = 0; j < rows; j++) maxDev = Math.max(maxDev, Math.abs(zs[j] - (zs[0] + j * dz)))
  if (maxDev > 0.002) throw new Error('ground grid not uniform: ' + key + ' maxDev=' + maxDev)
  const c = {
    key, members: [], rect: [xs[0], xs[cols - 1], zs[0], zs[rows - 1]],
    cols, rows, x0: xs[0], z0: zs[0], dx, dz, heights,
    xs, zs,
  }
  c.groundAt = (x, z) => groundAtCluster(c, x, z)
  c.groundAtClamped = (x, z) => groundAtCluster(c, clamp(x, c.rect[0], c.rect[1]), clamp(z, c.rect[2], c.rect[3]))
  return c
}

export function groundAtCluster(c, x, z) {
  if (x < c.xs[0] || x > c.xs[c.cols - 1] || z < c.zs[0] || z > c.zs[c.rows - 1]) return null
  const i = Math.min(c.cols - 2, Math.max(0, bisectLE(c.xs, x))), j = Math.min(c.rows - 2, Math.max(0, bisectLE(c.zs, z)))
  const fx = clamp((x - c.xs[i]) / (c.xs[i + 1] - c.xs[i]), 0, 1)
  const fy = clamp((z - c.zs[j]) / (c.zs[j + 1] - c.zs[j]), 0, 1)
  const a = j * c.cols + i, b = a + 1, c2 = a + c.cols, d = c2 + 1
  const ha = c.heights[a], hb = c.heights[b], hc = c.heights[c2], hd = c.heights[d]
  if (fx + fy <= 1) return ha + fx * (hb - ha) + fy * (hc - ha)
  return hd + (1 - fy) * (hb - hd) + (1 - fx) * (hc - hd)
}

export function clusterRectDistance(c, x, z) {
  const [x0, x1, z0, z1] = c.rect
  const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0
  const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0
  return Math.hypot(dx, dz)
}

export const __internal = { sampleAlignedGrid, triHeightXZ, bisectLE, collectBenchOverlapTriangles }

// ---------------------------------------------------------------------------
// Terrain fusion: bench overlay + DEM erosion + boundary blend
// ---------------------------------------------------------------------------
export function benchGridFromCluster(c, dropM) {
  return {
    id: 'bench-' + c.members[0],
    cluster: c.key,
    members: [...c.members],
    rect: [...c.rect],
    cols: c.cols,
    rows: c.rows,
    x0: r3(c.x0),
    z0: r3(c.z0),
    dx: Math.round(c.dx * 1e6) / 1e6,
    dz: Math.round(c.dz * 1e6) / 1e6,
    heights: Array.from(c.heights, (h) => r3(h - dropM)),
    dropM,
  }
}

export function applyTerrainFusion(tier, corners, clusters, opts = {}) {
  const o = { ...FUSION_DEFAULTS, ...opts }
  const dropM = o.dropM, T = o.transitionM
  const beforeMin = tier.heightMin, beforeMax = tier.heightMax
  let changedMain = 0, changedZones = 0, minDelta = 0, maxDelta = 0
  const bump = (d) => { if (d < minDelta) minDelta = d; if (d > maxDelta) maxDelta = d }

  // 1) per-vertex: inside a bench rect -> clamp to ground - drop; within transitionM -> blend to
  //    the bench boundary height (ground at the nearest boundary point - drop).
  const applyVertex = (x, z, h) => {
    let out = h
    for (const c of clusters) {
      const d = clusterRectDistance(c, x, z)
      if (d > T) continue
      if (d === 0) {
        const g = c.groundAt(x, z)
        if (g === null) continue
        const t = g - dropM
        if (t < out) out = t
      } else {
        const qx = clamp(x, c.rect[0], c.rect[1]), qz = clamp(z, c.rect[2], c.rect[3])
        const gq = c.groundAt(qx, qz)
        if (gq === null) continue
        const t = gq - dropM
        const w = 1 - smoothstep(0, T, d)
        // W23 note: stairs re-profile the route (row y changes at stair risers). In switchbacks
        // (huimaling s5650-5678) the bench-boundary ground is ~4 m above the nearby route; raising
        // the transition band to it lifted DEM +2.9 m over the route. Transition blending is now
        // CUT-ONLY: it may lower terrain toward the bench edge but never raise it above the
        // pre-fusion corridor terrain (which the main/conflict-zone blend already keeps clear).
        const blended = out + (t - out) * w
        if (blended < out) out = blended
      }
    }
    return out
  }

  for (const zn of tier.zones ?? []) {
    for (let j = 0; j < zn.rows; j++) for (let i = 0; i < zn.cols; i++) {
      const k = j * zn.cols + i
      const x = zn.x0 + i * zn.stepM, z = zn.z0 + j * zn.stepM
      const h = zn.heights[k]
      const nh = applyVertex(x, z, h)
      if (nh !== h) { zn.heights[k] = nh; changedZones++; bump(nh - h) }
    }
  }
  for (let j = 0; j < tier.rows; j++) for (let i = 0; i < tier.cols; i++) {
    const k = j * tier.cols + i
    const [x, z] = xzAtUV(corners, tier.us[i], tier.vs[j])
    const h = tier.heights[k]
    const nh = applyVertex(x, z, h)
    if (nh !== h) { tier.heights[k] = nh; changedMain++; bump(nh - h) }
  }

  // 2) Erosion: the 6 m zone grid (and the 30 m main grid) cannot follow the 2 m ground grid
  //    on switchback Voronoi cliffs (cliffs up to 75 m in wangrensong). Sample every terrain
  //    triangle that overlaps a bench, and lower its vertices until the hidden DEM is safely
  //    below the exact bench surface everywhere (bench overlay is drawn on top).
  const triList = collectBenchOverlapTriangles(tier, corners, clusters)
  let erosionIters = 0, residualViolation = -Infinity
  const adjMain = new Float64Array(tier.heights.length)
  const adjZones = new Map()
  for (const zn of tier.zones ?? []) adjZones.set(zn, new Float64Array(zn.heights.length))
  for (let iter = 0; iter < o.maxErosionIters; iter++) {
    for (let k = 0; k < adjMain.length; k++) adjMain[k] = 0
    for (const a of adjZones.values()) a.fill(0)
    let worst = -Infinity, nViol = 0
    for (const tr of triList) {
      const hArr = tr.heights
      const ha = hArr[tr.ia], hb = hArr[tr.ib], hc = hArr[tr.ic]
      let tv = -Infinity
      for (const s of tr.samples) {
        const ht = s.w0 * ha + s.w1 * hb + s.w2 * hc
        const v = ht - (s.ground - dropM)
        if (v > tv) tv = v
      }
      if (tv > -o.erosionMarginM + 1e-6) {
        nViol++
        if (tv > worst) worst = tv
        const delta = tv + o.erosionMarginM
        const adj = tr.kind === 'main' ? adjMain : adjZones.get(tr.zone)
        if (delta > adj[tr.ia]) adj[tr.ia] = delta
        if (delta > adj[tr.ib]) adj[tr.ib] = delta
        if (delta > adj[tr.ic]) adj[tr.ic] = delta
      }
    }
    residualViolation = worst
    if (o.trace) console.log('[erosion] iter', iter, 'worst', worst.toFixed(3), 'nViol', nViol)
    if (worst <= -o.erosionMarginM + 1e-6) break
    erosionIters = iter + 1
    let n = 0
    for (let k = 0; k < adjMain.length; k++) if (adjMain[k] > 0) { tier.heights[k] -= adjMain[k]; n++ }
    for (const zn of tier.zones ?? []) {
      const adj = adjZones.get(zn)
      for (let k = 0; k < adj.length; k++) if (adj[k] > 0) { zn.heights[k] -= adj[k]; n++ }
    }
    if (n === 0) break
  }

  // 3) attach bench grids + refresh derived counts / ranges
  tier.benches = clusters.map((c) => benchGridFromCluster(c, dropM))
  tier.benchVertexCount = tier.benches.reduce((n, b) => n + b.cols * b.rows, 0)
  tier.benchTriangleCount = tier.benches.reduce((n, b) => n + (b.cols - 1) * (b.rows - 1) * 2, 0)
  let mn = Infinity, mx = -Infinity
  for (const h of tier.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const z of tier.zones ?? []) for (const h of z.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const b of tier.benches) for (const h of b.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  tier.heightMin = Math.round(mn * 100) / 100
  tier.heightMax = Math.round(mx * 100) / 100
  attachBenchRimDepths(tier, corners)

  return {
    schemaVersion: TERRAIN_FUSION_SCHEMA,
    benchCount: tier.benches.length,
    benchVertexCount: tier.benchVertexCount,
    benchTriangleCount: tier.benchTriangleCount,
    changedMainVertices: changedMain,
    changedZoneVertices: changedZones,
    minDeltaM: Math.round(minDelta * 1000) / 1000,
    maxDeltaM: Math.round(maxDelta * 1000) / 1000,
    erosionIters,
    residualViolationM: Number.isFinite(residualViolation) ? Math.round(residualViolation * 1000) / 1000 : null,
    beforeHeightMin: beforeMin, beforeHeightMax: beforeMax,
    heightMin: tier.heightMin, heightMax: tier.heightMax,
    params: { dropM, transitionM: T, erosionMarginM: o.erosionMarginM, maxErosionIters: o.maxErosionIters, sampleStepM: o.sampleStepM },
  }
}

function baryWeights(x, z, p0, p1, p2) {
  const den = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
  if (Math.abs(den) < 1e-12) return null
  const w0 = ((p1[1] - p2[1]) * (x - p2[0]) + (p2[0] - p1[0]) * (z - p2[1])) / den
  const w1 = ((p2[1] - p0[1]) * (x - p2[0]) + (p0[0] - p2[0]) * (z - p2[1])) / den
  const w2 = 1 - w0 - w1
  if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) return null
  return [w0, w1, w2]
}

function buildGroundVertexBuckets(clusters) {
  const cell = 6
  const out = new Map()
  for (const c of clusters) {
    const m = new Map()
    for (let j = 0; j < c.rows; j++) for (let i = 0; i < c.cols; i++) {
      const x = c.xs[i], z = c.zs[j], g = c.heights[j * c.cols + i]
      const k = Math.floor(x / cell) * 100003 + Math.floor(z / cell)
      let b = m.get(k); if (!b) { b = []; m.set(k, b) }
      b.push(x, z, g)
    }
    out.set(c, m)
  }
  return out
}

function collectBenchOverlapTriangles(tier, corners, clusters) {
  const out = []
  const vbuckets = buildGroundVertexBuckets(clusters)
  const gvInTri = (c, x0, x1, z0, z1, p) => {
    const m = vbuckets.get(c); if (!m) return []
    const cell = 6; const seen = new Set(); const res = []
    for (let a = Math.floor(x0 / cell); a <= Math.floor(x1 / cell); a++) for (let b = Math.floor(z0 / cell); b <= Math.floor(z1 / cell); b++) {
      const arr = m.get(a * 100003 + b); if (!arr) continue
      for (let k = 0; k < arr.length; k += 3) {
        const x = arr[k], z = arr[k + 1]
        if (x < x0 - 1e-6 || x > x1 + 1e-6 || z < z0 - 1e-6 || z > z1 + 1e-6) continue
        const w = baryWeights(x, z, p[0], p[1], p[2]); if (!w) continue
        const key = x + ',' + z; if (seen.has(key)) continue; seen.add(key)
        res.push({ w0: w[0], w1: w[1], w2: w[2], ground: arr[k + 2] })
      }
    }
    return res
  }
  const inZone = (x, z) => { for (const zn of tier.zones ?? []) if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) return true; return false }
  const overlap = (x0, x1, z0, z1) => { for (const c of clusters) if (x1 >= c.rect[0] && x0 <= c.rect[1] && z1 >= c.rect[2] && z0 <= c.rect[3]) return true; return false }
  const clusterFor = (x, z) => { for (const c of clusters) if (x >= c.rect[0] && x <= c.rect[1] && z >= c.rect[2] && z <= c.rect[3]) return c; return null }
  const addTriangle = (heights, kind, zone, ia, ib, ic, p) => {
    const xs = [p[0][0], p[1][0], p[2][0]], zs = [p[0][1], p[1][1], p[2][1]]
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    if (!overlap(x0, x1, z0, z1)) return
    // cluster lookup by triangle centroid (all points of an overlapping tri belong to the same bench rect)
    const cx = (xs[0] + xs[1] + xs[2]) / 3, cz = (zs[0] + zs[1] + zs[2]) / 3
    let c = clusterFor(cx, cz)
    if (!c) { for (const cc of clusters) if (x1 >= cc.rect[0] && x0 <= cc.rect[1] && z1 >= cc.rect[2] && z0 <= cc.rect[3]) { c = cc; break } }
    if (!c) return
    const maxEdge = Math.max(Math.hypot(xs[0] - xs[1], zs[0] - zs[1]), Math.hypot(xs[1] - xs[2], zs[1] - zs[2]), Math.hypot(xs[2] - xs[0], zs[2] - zs[0]))
    const K = clamp(Math.ceil(maxEdge / 1.0), 2, 30)
    const samples = []
    for (let a = 0; a <= K; a++) for (let b = 0; b <= K - a; b++) {
      const cw = K - a - b
      const sx = (a * xs[0] + b * xs[1] + cw * xs[2]) / K
      const sz = (a * zs[0] + b * zs[1] + cw * zs[2]) / K
      const g = c.groundAt(sx, sz)
      if (g === null) continue
      samples.push({ w0: a / K, w1: b / K, w2: cw / K, ground: g })
    }
    // also sample every collision-ground GRID VERTEX inside the triangle: cliff vertices are
    // narrow spikes that a 1 m lattice can miss (ground rows/cols are 2-2.75 m apart).
    for (const s of gvInTri(c, x0, x1, z0, z1, p)) samples.push(s)
    if (!samples.length) return
    out.push({ heights, kind, zone, ia, ib, ic, samples })
  }
  // main grid quads (skip the same quads runtime skips: centre inside a conflict zone bbox)
  for (let j = 0; j < tier.rows - 1; j++) for (let i = 0; i < tier.cols - 1; i++) {
    // NOTE: main quads whose centre is inside a conflict-zone bbox are not rendered (they are
    // replaced by the zone grid). We still erode main heights inside bench rects so the hidden
    // DEM never pokes through the bench at the zone-filter boundary (the zone skip is a quad-centre
    // rule, not a geometric hole).
    const a = j * tier.cols + i, b = a + 1, c = a + tier.cols, d = c + 1
    const pa = xzAtUV(corners, tier.us[i], tier.vs[j]), pb = xzAtUV(corners, tier.us[i + 1], tier.vs[j])
    const pc = xzAtUV(corners, tier.us[i], tier.vs[j + 1]), pd = xzAtUV(corners, tier.us[i + 1], tier.vs[j + 1])
    addTriangle(tier.heights, 'main', null, a, b, c, [pa, pb, pc])
    addTriangle(tier.heights, 'main', null, b, d, c, [pb, pd, pc])
  }
  for (const zn of tier.zones ?? []) {
    for (let j = 0; j < zn.rows - 1; j++) for (let i = 0; i < zn.cols - 1; i++) {
      const a = j * zn.cols + i, b = a + 1, c = a + zn.cols, d = c + 1
      const xa = zn.x0 + i * zn.stepM, xb = xa + zn.stepM, za = zn.z0 + j * zn.stepM, zb = za + zn.stepM
      addTriangle(zn.heights, 'zone', zn, a, b, c, [[xa, za], [xb, za], [xa, zb]])
      addTriangle(zn.heights, 'zone', zn, b, d, c, [[xb, za], [xb, zb], [xa, zb]])
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Audit: terrain vs walkable ground stats
// ---------------------------------------------------------------------------
function stats(arr) {
  if (!arr.length) return null
  const s = Float64Array.from(arr).sort()
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]
  let over = 0, over05 = 0
  for (const d of s) { if (d > 0) over++; if (d > 0.05) over05++ }
  return { n: s.length, min: +s[0].toFixed(3), p50: +q(0.5).toFixed(3), p95: +q(0.95).toFixed(3), max: +s[s.length - 1].toFixed(3), over0: over, over05, overFrac: +(over05 / s.length).toFixed(4) }
}

/**
 * Per-cluster before/after stats: terrain height minus walkable-ground height at every 3 m
 * sample of the collision ground rect. Before = plain tier (zones+main), after = with benches.
 */
export function auditTerrainFusion(tierBefore, tierAfter, corners, clusters, opts = {}) {
  const step = opts.stepM ?? 3
  const perCluster = []
  for (const c of clusters) {
    const before = [], after = [], under = []
    for (let x = c.rect[0] + 0.01; x <= c.rect[1]; x += step) for (let z = c.rect[2] + 0.01; z <= c.rect[3]; z += step) {
      const g = c.groundAt(x, z)
      if (g === null) continue
      const hb = tierBefore ? sampleTerrainTier(tierBefore, corners, x, z) : null
      const ha = sampleTerrainTier(tierAfter, corners, x, z)
      const hu = sampleUnderTier(tierAfter, corners, x, z)
      if (hb !== null) before.push(hb - g)
      if (ha !== null) after.push(ha - g)
      if (hu !== null) under.push(hu - g)
    }
    perCluster.push({ cluster: c.key, members: c.members, rect: c.rect, before: stats(before), after: stats(after), under: stats(under) })
  }
  // aggregate
  const agg = (key) => {
    const arr = []
    for (const pc of perCluster) if (pc[key]) for (let i = 0; i < pc[key].n; i++) arr.push(0) // placeholder
    return perCluster.reduce((a, pc) => a + (pc[key]?.over05 ?? 0), 0)
  }
  const sum = (key, field) => perCluster.reduce((a, pc) => a + (pc[key]?.[field] ?? 0), 0)
  const worst = (key, field) => Math.max(...perCluster.map((pc) => pc[key]?.[field] ?? -Infinity))
  return {
    schemaVersion: TERRAIN_FUSION_SCHEMA,
    generatedAt: new Date().toISOString(),
    stepM: step,
    clusters: perCluster,
    aggregate: {
      n: perCluster.reduce((a, pc) => a + (pc.after?.n ?? 0), 0),
      beforeOver05: sum('before', 'over05'), beforeWorstOver: worst('before', 'max'), beforeWorstGap: Math.min(...perCluster.map((pc) => pc.before?.min ?? Infinity)),
      afterOver05: sum('after', 'over05'), afterWorstOver: worst('after', 'max'), afterWorstGap: Math.min(...perCluster.map((pc) => pc.after?.min ?? Infinity)),
      underOver05: sum('under', 'over05'), underWorstOver: worst('under', 'max'), underWorstGap: Math.min(...perCluster.map((pc) => pc.under?.min ?? Infinity)),
    },
  }
}

export function benchBoundaryPoints(c) {
  // closed loop around the bench rect in grid order (clockwise in x->z), used for rim + seam audit
  const pts = []
  for (let i = 0; i < c.cols - 1; i++) pts.push([i, 0])
  for (let j = 0; j < c.rows - 1; j++) pts.push([c.cols - 1, j])
  for (let i = c.cols - 1; i > 0; i--) pts.push([i, c.rows - 1])
  for (let j = c.rows - 1; j > 0; j--) pts.push([0, j])
  return pts
}

/**
 * Adaptive rock-rim depth (W9): for every bench-boundary vertex, look at the terrain just outside
 * the bench (1 / 2.5 / 4 m along the outward normal). If the DEM falls below the boundary edge
 * (switchback cliffs / blend band), the rim extends down to 1 m below that terrain so no air gap
 * remains. Where the DEM is above the edge (cut wall) the default 2.5 m rim is simply buried.
 */
export function attachBenchRimDepths(tier, corners, opts = {}) {
  const minDepth = opts.minDepth ?? 2.5, maxDepth = opts.maxDepth ?? 50, pad = opts.pad ?? 1.0
  for (const b of tier.benches ?? []) {
    const loop = benchBoundaryPoints(b)
    const n = loop.length
    const pts = loop.map(([i, j]) => [b.x0 + i * b.dx, b.z0 + j * b.dz, b.heights[j * b.cols + i]])
    const depths = new Array(n)
    for (let k = 0; k < n; k++) {
      const p = pts[(k - 1 + n) % n], q = pts[(k + 1) % n], me = pts[k]
      let ex = q[0] - p[0], ez = q[1] - p[1]
      const el = Math.hypot(ex, ez) || 1
      ex /= el; ez /= el
      const ox = ez, oz = -ex // outward (loop is east -> south -> west -> north)
      let minOut = Infinity
      for (const d of [1, 2.5, 4]) {
        const h = sampleTerrainTier(tier, corners, me[0] + ox * d, me[1] + oz * d)
        if (h !== null && h < minOut) minOut = h
      }
      const need = Number.isFinite(minOut) ? me[2] - minOut + pad : minDepth
      depths[k] = Math.round(clamp(Math.max(minDepth, need), minDepth, maxDepth) * 100) / 100
    }
    b.rimDepths = depths
  }
  return tier.benches?.length ?? 0
}

/**
 * W23 route-corridor clearance clamp (W9): after W23 re-profiled the stairs, the P2 corridor blend
 * (main 42 m nearest / conflict-zone 10 m minY) leaves a few 30 m main-grid triangles / stale
 * huimaling ground-terrace vertices up to +2.9 m ABOVE the route at |lat| <= 3 m
 * (s 1684.7 guandimiao, s 7779-7784 duisongshan, s 5650-5660 huimaling).
 *
 * Same principle as the collision-ground repair (TASK-109 corridor clamp): every terrain vertex
 * within D of the centreline gets capped to (lowest centreline y within D) - margin, so any
 * route point q is covered by vertices that all saw q -> interpolated terrain <= y(q) - margin.
 * D is the covering-triangle radius: main 30 m grid -> 45 m, 6 m zone -> 12 m, 2.5 m bench -> 6 m.
 */
export function makeRouteIndex(route, cell = 24) {
  const n = route.x.length
  const grid = new Map()
  for (let i = 0; i < n; i++) {
    const k = Math.floor(route.x[i] / cell) * 100003 + Math.floor(route.z[i] / cell)
    let b = grid.get(k); if (!b) { b = []; grid.set(k, b) }
    b.push(i)
  }
  return {
    n, cell,
    minYWithin(x, z, D) {
      const c = Math.ceil(D / cell)
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
      let mn = Infinity
      const d2max = D * D
      for (let a = cx - c; a <= cx + c; a++) for (let b = cz - c; b <= cz + c; b++) {
        const arr = grid.get(a * 100003 + b); if (!arr) continue
        for (const i of arr) {
          const dx = route.x[i] - x, dz = route.z[i] - z
          if (dx * dx + dz * dz <= d2max) { const y = route.y[i]; if (y < mn) mn = y }
        }
      }
      return mn
    },
  }
}

export function applyRouteCorridorClamp(tier, corners, routeIndex, opts = {}) {
  const margin = opts.margin ?? 0.2
  const Dmain = opts.mainD ?? 45, Dzone = opts.zoneD ?? 12, Dbench = opts.benchD ?? 6
  let mainChanged = 0, zoneChanged = 0, benchChanged = 0
  let maxDrop = 0
  const r3 = (v) => Math.round(v * 1000) / 1000
  for (let j = 0; j < tier.rows; j++) for (let i = 0; i < tier.cols; i++) {
    const k = j * tier.cols + i
    const [x, z] = xzAtUV(corners, tier.us[i], tier.vs[j])
    const my = routeIndex.minYWithin(x, z, Dmain)
    if (my === Infinity) continue
    const cap = my - margin
    if (tier.heights[k] > cap) { maxDrop = Math.max(maxDrop, tier.heights[k] - cap); tier.heights[k] = r3(cap); mainChanged++ }
  }
  for (const zn of tier.zones ?? []) {
    for (let j = 0; j < zn.rows; j++) for (let i = 0; i < zn.cols; i++) {
      const k = j * zn.cols + i
      const x = zn.x0 + i * zn.stepM, z = zn.z0 + j * zn.stepM
      const my = routeIndex.minYWithin(x, z, Dzone)
      if (my === Infinity) continue
      const cap = my - margin
      if (zn.heights[k] > cap) { maxDrop = Math.max(maxDrop, zn.heights[k] - cap); zn.heights[k] = r3(cap); zoneChanged++ }
    }
  }
  for (const b of tier.benches ?? []) {
    for (let j = 0; j < b.rows; j++) for (let i = 0; i < b.cols; i++) {
      const k = j * b.cols + i
      const x = b.x0 + i * b.dx, z = b.z0 + j * b.dz
      const my = routeIndex.minYWithin(x, z, Dbench)
      if (my === Infinity) continue
      const cap = my - margin
      if (b.heights[k] > cap) { maxDrop = Math.max(maxDrop, b.heights[k] - cap); b.heights[k] = r3(cap); benchChanged++ }
    }
  }
  let mn = Infinity, mx = -Infinity
  for (const h of tier.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const z of tier.zones ?? []) for (const h of z.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const b of tier.benches ?? []) for (const h of b.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  tier.heightMin = Math.round(mn * 100) / 100; tier.heightMax = Math.round(mx * 100) / 100
  return { margin, mainD: Dmain, zoneD: Dzone, benchD: Dbench, mainChanged, zoneChanged, benchChanged, maxDropM: Math.round(maxDrop * 1000) / 1000, heightMin: tier.heightMin, heightMax: tier.heightMax }
}

/**
 * Locate the terrain triangle that covers (x,z) using the same precedence as sampleTerrainTier:
 * bench -> zone -> main. Returns the heights array + 3 vertex indices + barycentric weights.
 */
export function locateTerrainSample(tier, corners, x, z) {
  const pickAligned = (g, x0, z0, dx, dz) => {
    if (x < x0 || x > x0 + (g.cols - 1) * dx || z < z0 || z > z0 + (g.rows - 1) * dz) return null
    const fi = Math.min(g.cols - 1 - 1e-9, Math.max(0, (x - x0) / dx))
    const fj = Math.min(g.rows - 1 - 1e-9, Math.max(0, (z - z0) / dz))
    const i = Math.min(g.cols - 2, Math.floor(fi)), j = Math.min(g.rows - 2, Math.floor(fj))
    const fx = fi - i, fy = fj - j
    const a = j * g.cols + i, b = a + 1, c = a + g.cols, d = c + 1
    if (fx + fy <= 1) return { arr: g.heights, idx: [a, b, c], w: [1 - fx - fy, fx, fy] }
    return { arr: g.heights, idx: [b, d, c], w: [1 - fy, fx + fy - 1, 1 - fx] }
  }
  for (const b of tier.benches ?? []) { const r = pickAligned(b, b.x0, b.z0, b.dx, b.dz); if (r) return r }
  for (const zn of tier.zones ?? []) { const r = pickAligned(zn, zn.x0, zn.z0, zn.stepM, zn.stepM); if (r) return r }
  const uv = cornerUVFromXZ(corners, x, z); if (!uv) return null
  const u = uv[0], v = uv[1]; if (u < 0 || u > 1 || v < 0 || v > 1) return null
  const us = tier.us, vs = tier.vs
  if (u < us[0] || u > us[us.length - 1] || v < vs[0] || v > vs[vs.length - 1]) return null
  const i = bisectLE(us, u), j = bisectLE(vs, v)
  const p00 = xzAtUV(corners, us[i], vs[j]), p10 = xzAtUV(corners, us[i + 1], vs[j])
  const p01 = xzAtUV(corners, us[i], vs[j + 1]), p11 = xzAtUV(corners, us[i + 1], vs[j + 1])
  const k00 = j * tier.cols + i, k10 = k00 + 1, k01 = (j + 1) * tier.cols + i, k11 = k01 + 1
  let w = baryWeights(x, z, p00, p10, p01)
  if (w) return { arr: tier.heights, idx: [k00, k10, k01], w }
  w = baryWeights(x, z, p10, p11, p01)
  if (w) return { arr: tier.heights, idx: [k10, k11, k01], w }
  return null
}

/**
 * W23 route-corridor clearance erosion (W9): after W23 re-profiled the stairs, a few 30 m main-grid
 * triangles / stale huimaling ground-terrace vertices sit up to +2.9 m ABOVE the route at |lat|<=3
 * (s 1684.7 guandimiao, s 7779-7784 duisongshan, s 5650-5660 huimaling). Lower ONLY the terrain
 * triangles that actually violate `terrain(q) <= routeY(q) + target` at route samples (lats 0,±1,±2,±3).
 * Surgical counterpart of the TASK-109 corridor clamp; much gentler than a broad minY cap.
 */
export function applyRouteClearanceErosion(tier, corners, route, opts = {}) {
  const lats = opts.lats ?? [0, 1, -1, 2, -2, 3, -3]
  const step = opts.step ?? 2
  const tol = opts.tol ?? -0.15
  const maxIter = opts.maxIter ?? 12
  const locs = []
  for (let k = 0; k < route.s.length; k += step) for (const lat of lats) {
    const x = route.x[k] - route.tz[k] * lat, z = route.z[k] + route.tx[k] * lat
    const loc = locateTerrainSample(tier, corners, x, z); if (loc) locs.push({ arr: loc.arr, idx: loc.idx, w: loc.w, y: route.y[k] })
  }
  const adjMain = new Float64Array(tier.heights.length)
  const adjZones = new Map(); for (const zn of tier.zones ?? []) adjZones.set(zn.heights, new Float64Array(zn.heights.length))
  const adjBenches = new Map(); for (const b of tier.benches ?? []) adjBenches.set(b.heights, new Float64Array(b.heights.length))
  const adjFor = (arr) => arr === tier.heights ? adjMain : (adjZones.get(arr) ?? adjBenches.get(arr))
  let iters = 0, nViol = 0, worst = -Infinity, loweredVerts = 0
  for (let it = 0; it < maxIter; it++) {
    adjMain.fill(0); for (const a of adjZones.values()) a.fill(0); for (const a of adjBenches.values()) a.fill(0)
    nViol = 0; worst = -Infinity
    for (const s of locs) {
      const h = s.w[0] * s.arr[s.idx[0]] + s.w[1] * s.arr[s.idx[1]] + s.w[2] * s.arr[s.idx[2]]
      const v = h - (s.y + tol)
      if (v <= 1e-6) continue
      nViol++; if (v > worst) worst = v
      const adj = adjFor(s.arr)
      for (let j = 0; j < 3; j++) if (v + 0.02 > adj[s.idx[j]]) adj[s.idx[j]] = v + 0.02
    }
    if (!nViol) break
    iters++; loweredVerts = 0
    for (let k = 0; k < adjMain.length; k++) if (adjMain[k] > 0) { tier.heights[k] -= adjMain[k]; loweredVerts++ }
    for (const zn of tier.zones ?? []) { const a = adjZones.get(zn.heights); for (let k = 0; k < a.length; k++) if (a[k] > 0) { zn.heights[k] -= a[k]; loweredVerts++ } }
    for (const b of tier.benches ?? []) { const a = adjBenches.get(b.heights); for (let k = 0; k < a.length; k++) if (a[k] > 0) { b.heights[k] -= a[k]; loweredVerts++ } }
  }
  let mn = Infinity, mx = -Infinity
  for (const h of tier.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const z of tier.zones ?? []) for (const h of z.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  for (const b of tier.benches ?? []) for (const h of b.heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  tier.heightMin = Math.round(mn * 100) / 100; tier.heightMax = Math.round(mx * 100) / 100
  return { samples: locs.length, iters, residualViolations: nViol, residualWorstM: nViol ? Math.round(worst * 1000) / 1000 : null, loweredVerts, tol, lats, step, heightMin: tier.heightMin, heightMax: tier.heightMax }
}

export default { TERRAIN_FUSION_SCHEMA, FUSION_DEFAULTS, loadFusionClusters, applyTerrainFusion, auditTerrainFusion, sampleTerrainTier, sampleUnderTier, sampleMainTier, cornerUVFromXZ, xzAtUV, benchBoundaryPoints }