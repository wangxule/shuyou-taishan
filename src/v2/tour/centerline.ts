/** Centerline loading, distance sampling and camera-ground profile for the walk camera. */
import { sampleTerrainAtXZ } from '../geo'
import type { TerrainCorners } from '../useV2Data'
import type { CenterlineRuntime, CenterlineSample } from './types'
import type { TerrainData, WorldData } from '../types'

const EYE_HEIGHT_M = 1.65
/** Extra clearance over the raster so the camera never clips a terrain triangle. */
const SURFACE_MARGIN_M = 0.55
const ENVELOPE_RADIUS = 5
const SMOOTH_RADIUS = 4

interface RawCenterline {
  points?: unknown
  cumulativeM?: unknown
  lengthM?: unknown
  officialLengthM?: unknown
  officialSteps?: unknown
}

/** Read the raw local-metre centerline points ([x, elevationM, z]) from hongmen-centerline.json. */
export function parseCenterlinePoints(raw: unknown): { points: number[][]; cumulative: number[]; lengthM: number } {
  const rec = (raw ?? {}) as RawCenterline
  const points: number[][] = []
  if (Array.isArray(rec.points)) {
    for (const item of rec.points) {
      if (!Array.isArray(item) || item.length < 3) continue
      const [x, y, z] = item
      if (typeof x === 'number' && typeof y === 'number' && typeof z === 'number' && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        points.push([x, y, z])
      }
    }
  }
  let cumulative: number[] = []
  if (Array.isArray(rec.cumulativeM) && rec.cumulativeM.length === points.length) {
    cumulative = rec.cumulativeM.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  }
  if (cumulative.length !== points.length) {
    cumulative = []
    let acc = 0
    for (let i = 0; i < points.length; i++) {
      if (i > 0) acc += Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2])
      cumulative.push(acc)
    }
  }
  const lengthM =
    typeof rec.lengthM === 'number' && Number.isFinite(rec.lengthM)
      ? rec.lengthM
      : cumulative.length
        ? cumulative[cumulative.length - 1]
        : 0
  return { points, cumulative, lengthM }
}

/** Inverse bilinear map from local XZ back to raster (u, v) for the four terrain corners. */
function inverseCornerUV(corners: TerrainCorners, x: number, z: number): [number, number] | null {
  const [nw, ne, sw, se] = [corners.nw, corners.ne, corners.sw, corners.se]
  const bx = ne[0] - nw[0]
  const bz = ne[1] - nw[1]
  const cx = sw[0] - nw[0]
  const cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0]
  const dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5
  let v = 0.5
  for (let k = 0; k < 12; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v
    const pz = nw[1] + bz * u + cz * v + dz * u * v
    const ex = x - px
    const ez = z - pz
    const au = bx + dx * v
    const az = bz + dz * v
    const bu = cx + dx * u
    const bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-9) return null
    u += (ex * bz2 - bu * ez) / det
    v += (au * ez - ex * az) / det
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  }
  return [u, v]
}

/** Height of the rendered terrain triangle at local XZ (matches buildTerrainGeometry's triangulation). */
function meshHeightAtXZ(terrain: TerrainData, world: WorldData, corners: TerrainCorners | null, x: number, z: number): number | null {
  if (!corners) return sampleTerrainAtXZ(terrain, world, x, z)
  const uv = inverseCornerUV(corners, x, z)
  if (!uv) return sampleTerrainAtXZ(terrain, world, x, z)
  const { width, height, heights } = terrain
  if (width < 2 || height < 2) return null
  const u = Math.min(1, Math.max(0, uv[0]))
  const v = Math.min(1, Math.max(0, uv[1]))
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

/** Build the lookup runtime: distance sampling plus a smoothed camera-ground elevation. */
export function buildCenterlineRuntime(
  raw: unknown,
  world: WorldData,
  terrain: TerrainData | null,
  corners: TerrainCorners | null,
): CenterlineRuntime {
  const { points, cumulative, lengthM } = parseCenterlinePoints(raw)
  const count = points.length
  let minElevationM = Infinity
  let maxElevationM = -Infinity
  for (const p of points) {
    if (p[1] < minElevationM) minElevationM = p[1]
    if (p[1] > maxElevationM) maxElevationM = p[1]
  }
  if (!Number.isFinite(minElevationM)) minElevationM = 0
  if (!Number.isFinite(maxElevationM)) maxElevationM = 0

  // max(centerline, DEM mesh) -> short max-envelope -> moving average. This keeps the
  // eye above the coarse raster where the DEM rises up to ~50 m over the route controls,
  // without the camera popping at every gap.
  const rawGround = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const meshY = terrain ? meshHeightAtXZ(terrain, world, corners, points[i][0], points[i][2]) : null
    rawGround[i] = Math.max(points[i][1], meshY ?? points[i][1])
  }
  const envelope = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let max = rawGround[i]
    for (let j = Math.max(0, i - ENVELOPE_RADIUS); j <= Math.min(count - 1, i + ENVELOPE_RADIUS); j++) {
      if (rawGround[j] > max) max = rawGround[j]
    }
    envelope[i] = max
  }
  const cameraY = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let sum = 0
    let n = 0
    for (let j = Math.max(0, i - SMOOTH_RADIUS); j <= Math.min(count - 1, i + SMOOTH_RADIUS); j++) {
      sum += envelope[j]
      n++
    }
    cameraY[i] = sum / n + EYE_HEIGHT_M + SURFACE_MARGIN_M
  }

  const findSegment = (distM: number): number => {
    let lo = 0
    let hi = count - 2
    let best = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (cumulative[mid] <= distM) {
        best = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    return Math.max(0, Math.min(count - 2, best))
  }

  const sample = (distM: number): CenterlineSample => {
    if (count === 0) return { x: 0, y: 0, z: 0, distM: 0 }
    const d = Math.min(lengthM, Math.max(0, distM))
    if (count === 1) return { x: points[0][0], y: points[0][1], z: points[0][2], distM: d }
    const i = findSegment(d)
    const span = cumulative[i + 1] - cumulative[i]
    const f = span > 0 ? Math.min(1, Math.max(0, (d - cumulative[i]) / span)) : 0
    return {
      x: points[i][0] + (points[i + 1][0] - points[i][0]) * f,
      y: points[i][1] + (points[i + 1][1] - points[i][1]) * f,
      z: points[i][2] + (points[i + 1][2] - points[i][2]) * f,
      distM: d,
    }
  }

  const cameraYAt = (distM: number): number => {
    if (count === 0) return 0
    const d = Math.min(lengthM, Math.max(0, distM))
    if (count === 1) return cameraY[0]
    const i = findSegment(d)
    const span = cumulative[i + 1] - cumulative[i]
    const f = span > 0 ? Math.min(1, Math.max(0, (d - cumulative[i]) / span)) : 0
    return cameraY[i] + (cameraY[i + 1] - cameraY[i]) * f
  }

  return { points, cumulative, totalM: lengthM, minElevationM, maxElevationM, cameraY, eyeHeightM: EYE_HEIGHT_M, sample, cameraYAt }
}
