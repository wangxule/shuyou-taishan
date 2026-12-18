/** WGS84 / UTM 50N forward projection, exactly the formula in scripts/v2/build-world-seed.mjs. */
import type { TerrainData, WorldBBox, WorldData } from './types'

const DEG = Math.PI / 180
const A = 6378137
const F = 1 / 298.257223563
const E2 = F * (2 - F)
const K0 = 0.9996
const LON0 = 117 * DEG

export interface LocalOrigin {
  easting: number
  northing: number
  lat: number
  lon: number
}

/** Project WGS84 lat/lon to UTM zone 50N easting/northing in metres. */
export function utm50n(lat: number, lon: number): [number, number] {
  const phi = lat * DEG
  const lam = lon * DEG
  const N = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2)
  const T = Math.tan(phi) ** 2
  const C = (E2 / (1 - E2)) * Math.cos(phi) ** 2
  const Aa = (lam - LON0) * Math.cos(phi)
  const e4 = E2 * E2
  const e6 = e4 * E2
  const M =
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  const x =
    K0 *
    N *
    (Aa + ((1 - T + C) * Aa ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * E2) * Aa ** 5) / 120)
  const y =
    K0 *
    (M +
      N *
        Math.tan(phi) *
        (Aa * Aa / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * E2) * Aa ** 6) / 720))
  return [x + 500000, y]
}

/** Resolve the world origin in UTM metres; falls back to projecting its lat/lon. */
export function resolveOrigin(world: WorldData): LocalOrigin {
  const origin = world.origin
  const e = Number.isFinite(origin.easting) ? (origin.easting as number) : null
  const n = Number.isFinite(origin.northing) ? (origin.northing as number) : null
  if (e !== null && n !== null) {
    return { easting: e, northing: n, lat: origin.lat, lon: origin.lon }
  }
  const [easting, northing] = utm50n(origin.lat, origin.lon)
  return { easting, northing, lat: origin.lat, lon: origin.lon }
}

/** Local world x (east) / z (south) for a WGS84 coordinate. */
export function lonLatToLocal(lat: number, lon: number, origin: LocalOrigin): [number, number] {
  const [easting, northing] = utm50n(lat, lon)
  return [easting - origin.easting, -(northing - origin.northing)]
}

export interface TerrainFrame {
  bbox: WorldBBox
  xMin: number
  xMax: number
  zMin: number
  zMax: number
  spanX: number
  spanZ: number
  centerX: number
  centerZ: number
}

/** Geographic extent of the raster projected into local metres (four UTM corners). */
export function terrainFrame(world: WorldData): TerrainFrame {
  const bbox = world.terrain?.bbox ?? world.bbox
  if (!bbox) throw new Error('world.json has no terrain bbox')
  const origin = resolveOrigin(world)
  const sw = lonLatToLocal(bbox.latMin, bbox.lonMin, origin)
  const se = lonLatToLocal(bbox.latMin, bbox.lonMax, origin)
  const nw = lonLatToLocal(bbox.latMax, bbox.lonMin, origin)
  const ne = lonLatToLocal(bbox.latMax, bbox.lonMax, origin)
  const xMin = Math.min(sw[0], se[0], nw[0], ne[0])
  const xMax = Math.max(sw[0], se[0], nw[0], ne[0])
  const zMin = Math.min(sw[1], se[1], nw[1], ne[1])
  const zMax = Math.max(sw[1], se[1], nw[1], ne[1])
  return {
    bbox,
    xMin,
    xMax,
    zMin,
    zMax,
    spanX: xMax - xMin,
    spanZ: zMax - zMin,
    centerX: (xMin + xMax) / 2,
    centerZ: (zMin + zMax) / 2,
  }
}

/** Bilinear DEM sample at WGS84 lat/lon (pixel-centre convention from data/terrain/meta.json). */
export function sampleTerrainAtLonLat(terrain: TerrainData, lat: number, lon: number): number | null {
  const { bbox, width, height, heights } = terrain
  const u = (lon - bbox.lonMin) / (bbox.lonMax - bbox.lonMin)
  const v = (bbox.latMax - lat) / (bbox.latMax - bbox.latMin)
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  const cu = Math.min(1, Math.max(0, u)) * width - 0.5
  const cv = Math.min(1, Math.max(0, v)) * height - 0.5
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(cu)))
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(cv)))
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const fx = Math.min(1, Math.max(0, cu - x0))
  const fy = Math.min(1, Math.max(0, cv - y0))
  const h00 = heights[y0 * width + x0]
  const h10 = heights[y0 * width + x1]
  const h01 = heights[y1 * width + x0]
  const h11 = heights[y1 * width + x1]
  return (1 - fx) * (1 - fy) * h00 + fx * (1 - fy) * h10 + (1 - fx) * fy * h01 + fx * fy * h11
}

/** Approximate DEM sample for local x/z metres (inverse of the projected bbox). */
export function sampleTerrainAtXZ(terrain: TerrainData, world: WorldData, x: number, z: number): number | null {
  const frame = terrainFrame(world)
  const { bbox } = frame
  const lon = bbox.lonMin + ((x - frame.xMin) / (frame.xMax - frame.xMin)) * (bbox.lonMax - bbox.lonMin)
  const lat = bbox.latMax - ((z - frame.zMin) / (frame.zMax - frame.zMin)) * (bbox.latMax - bbox.latMin)
  return sampleTerrainAtLonLat(terrain, lat, lon)
}
