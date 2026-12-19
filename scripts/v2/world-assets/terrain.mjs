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
export function makeBlendSampler(terrain, hints) {
  const base = terrain.sample.bind(terrain)
  return function sampleUnified(x, z) {
    const y0 = base(x, z)
    let ws = 0, ts = 0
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
    }
    return ws > 0 ? y0 + (ts / ws - y0) * Math.min(1, ws) : y0
  }
}
