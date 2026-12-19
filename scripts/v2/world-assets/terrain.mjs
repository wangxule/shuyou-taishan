/**
 * Unified-terrain sampler for the M8 world assets.
 *
 * Mirrors src/v2/grand/terrain.ts exactly: local XZ -> inverse bilinear on the
 * four DEM corner coordinates -> raster (u,v) -> triangle-consistent bilinear
 * height. Using the same triangle split as the rendered terrain guarantees
 * trail vertices sit on the visible surface (not on the other diagonal).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DEG = Math.PI / 180

function inverseCornerUV(corners, x, z) {
  const [nw, ne, sw, se] = [corners.nw, corners.ne, corners.sw, corners.se]
  const bx = ne[0] - nw[0], bz = ne[1] - nw[1]
  const cx = sw[0] - nw[0], cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0]
  const dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 12; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v
    const pz = nw[1] + bz * u + cz * v + dz * u * v
    const ex = x - px, ez = z - pz
    const au = bx + dx * v, az = bz + dz * v
    const bu = cx + dx * u, bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-9) return null
    u += (ex * bz2 - bu * ez) / det
    v += (au * ez - ex * az) / det
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  }
  return [u, v]
}

/** Load the 512x512 DEM and return a sampler matching the rendered terrain triangles. */
export function loadTerrain(root) {
  const world = JSON.parse(readFileSync(join(root, 'data/v2/world.json'), 'utf8'))
  const cornersDoc = JSON.parse(readFileSync(join(root, 'data/v2/geo/terrain-corners.json'), 'utf8'))
  const corners = cornersDoc.cornersXZ ?? cornersDoc.corners ?? world.terrain.localMapping.cornersXZ
  const meta = JSON.parse(readFileSync(join(root, 'data/terrain/meta.json'), 'utf8'))
  const heightmap = join(root, 'data/terrain/heightmap.bin')
  const buf = readFileSync(heightmap)
  const width = meta.width ?? 512
  const height = meta.height ?? 512
  const heights = new Float32Array(width * height)
  for (let i = 0; i < width * height; i++) heights[i] = buf.readUInt16LE(i * 2)
  const bbox = meta.bbox ?? world.terrain.bbox

  function sample(x, z) {
    const uv = inverseCornerUV(corners, x, z)
    if (!uv) {
      // outside the corner quadrilateral: clamp to raster edges using approx local uv
      const lb = cornersDoc.localBbox
      const u = Math.min(1, Math.max(0, (x - lb.xMin) / (lb.xMax - lb.xMin)))
      const v = Math.min(1, Math.max(0, (z - lb.zMin) / (lb.zMax - lb.zMin)))
      return sampleUV(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)))
    }
    return sampleUV(Math.min(1, Math.max(0, uv[0])), Math.min(1, Math.max(0, uv[1])))
  }

  function sampleUV(u, v) {
    const ci = Math.min(width - 1, Math.max(0, u * width - 0.5))
    const cj = Math.min(height - 1, Math.max(0, v * height - 0.5))
    const i0 = Math.min(width - 2, Math.max(0, Math.floor(ci)))
    const j0 = Math.min(height - 2, Math.max(0, Math.floor(cj)))
    const fx = Math.min(1, Math.max(0, ci - i0))
    const fy = Math.min(1, Math.max(0, cj - j0))
    const h00 = heights[j0 * width + i0]
    const h10 = heights[j0 * width + i0 + 1]
    const h01 = heights[(j0 + 1) * width + i0]
    const h11 = heights[(j0 + 1) * width + i0 + 1]
    if (fx + fy <= 1) return h00 + fx * (h10 - h00) + fy * (h01 - h00)
    return h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11)
  }

  return { sample, width, height, heights, corners, world, bbox, heightmap }
}

/** Apply the placement transform to a local point: world = anchor + Ry(yaw) * local. */
export function localToWorld(anchor, yawDeg, x, y, z) {
  const t = (yawDeg * Math.PI) / 180
  const c = Math.cos(t), s = Math.sin(t)
  return [anchor.x + x * c + z * s, anchor.baseElevationM + y, anchor.z - x * s + z * c]
}

/**
 * Blend sampler identical to src/v2/grand/terrain.ts buildSatelliteTerrainGeometry():
 * w = 1 inside radiusHintM, smoothstep to 0 at 2*radiusHintM; weights of all hints summed
 * (weightSum clamped to 1), target = weighted mean of baseElevationM.
 */
export function makeBlendSampler(terrain, hints, rule = 'mean') {
  const base = terrain.sample.bind(terrain)
  return function sampleUnified(x, z) {
    const y0 = base(x, z)
    let ws = 0, ts = 0
    let best = null, bestD = Infinity, bestW = 0
    for (const h of hints) {
      const r = h.radiusHintM
      if (!(r > 0)) continue
      const dx = x - h.x, dz = z - h.z
      if (Math.abs(dx) >= 2 * r || Math.abs(dz) >= 2 * r) continue
      const d = Math.hypot(dx, dz)
      if (d >= 2 * r) continue
      let w
      if (d <= r) w = 1
      else { const t = (d - r) / r; w = 1 - t * t * (3 - 2 * t) }
      if (w <= 0) continue
      ws += w; ts += w * h.baseElevationM
      // M10 'nearest' rule: the hint whose centre is closest wins (min d; tie -> larger w), its own w(d,r) blends.
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && w > bestW)) { best = h; bestD = d; bestW = w }
    }
    if (rule === 'nearest') return best ? y0 + (best.baseElevationM - y0) * Math.min(1, bestW) : y0
    return ws > 0 ? y0 + (ts / ws - y0) * Math.min(1, ws) : y0
  }
}

/**
 * M10: sampler that matches the RENDERED terrain mesh exactly (src/v2/grand/terrain.ts
 * buildSatelliteTerrainGeometry): the blend rule is evaluated at the 512x512 DEM grid VERTICES
 * (x,z from corner bilinear, u=(col+.5)/width) and the surface is the triangle-consistent
 * interpolation of those modified vertex heights. Under 'nearest' the blend has hard edges, so the
 * pointwise analytic sampler and the rendered mesh differ by metres; build QA/trail use this one.
 */
export function makeMeshBlendSampler(terrain, hints, rule = 'mean') {
  const { width, height, heights, corners } = terrain
  const h2 = Float32Array.from(heights)
  if (hints && hints.length && corners) {
    // 64 m spatial buckets (same as runtime); 920 hints x 262k vertices would be too slow otherwise.
    const CELL = 64
    const buckets = new Map()
    for (const h of hints) {
      const reach = h.radiusHintM * 2
      const cx0 = Math.floor((h.x - reach) / CELL), cx1 = Math.floor((h.x + reach) / CELL)
      const cz0 = Math.floor((h.z - reach) / CELL), cz1 = Math.floor((h.z + reach) / CELL)
      for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
        const k = cx * 1000000 + cz
        let b = buckets.get(k); if (!b) { b = []; buckets.set(k, b) }
        b.push(h)
      }
    }
    for (let row = 0; row < height; row++) {
      const v = (row + 0.5) / height
      for (let col = 0; col < width; col++) {
        const u = (col + 0.5) / width
        const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v
        const x = corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11
        const z = corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11
        const i = row * width + col
        const y0 = h2[i]
        const hb = buckets.get(Math.floor(x / CELL) * 1000000 + Math.floor(z / CELL))
        if (!hb) continue
        let ws = 0, ts = 0, bestD = Infinity, bestW = 0, bestBase = 0
        for (const h of hb) {
          const r = h.radiusHintM
          if (!(r > 0)) continue
          const dx = x - h.x, dz = z - h.z
          if (Math.abs(dx) >= 2 * r || Math.abs(dz) >= 2 * r) continue
          const d = Math.hypot(dx, dz)
          if (d >= 2 * r) continue
          let w
          if (d <= r) w = 1
          else { const t = (d - r) / r; w = 1 - t * t * (3 - 2 * t) }
          if (w <= 0) continue
          if (rule === 'nearest') { if (d < bestD || (d === bestD && w > bestW)) { bestD = d; bestW = w; bestBase = h.baseElevationM } }
          else { ws += w; ts += w * h.baseElevationM }
        }
        if (rule === 'nearest') { if (bestW > 0) h2[i] = y0 + (bestBase - y0) * Math.min(1, bestW) }
        else if (ws > 0) h2[i] = y0 + (ts / ws - y0) * Math.min(1, ws)
      }
    }
  }
  function sampleUV(u, v) {
    const ci = Math.min(width - 1, Math.max(0, u * width - 0.5))
    const cj = Math.min(height - 1, Math.max(0, v * height - 0.5))
    const i0 = Math.min(width - 2, Math.max(0, Math.floor(ci)))
    const j0 = Math.min(height - 2, Math.max(0, Math.floor(cj)))
    const fx = Math.min(1, Math.max(0, ci - i0))
    const fy = Math.min(1, Math.max(0, cj - j0))
    const h00 = h2[j0 * width + i0], h10 = h2[j0 * width + i0 + 1]
    const h01 = h2[(j0 + 1) * width + i0], h11 = h2[(j0 + 1) * width + i0 + 1]
    if (fx + fy <= 1) return h00 + fx * (h10 - h00) + fy * (h01 - h00)
    return h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11)
  }
  return function sampleMesh(x, z) {
    const uv = inverseCornerUV(corners, x, z)
    if (!uv) return terrain.sample(x, z)
    return sampleUV(Math.min(1, Math.max(0, uv[0])), Math.min(1, Math.max(0, uv[1])))
  }
}