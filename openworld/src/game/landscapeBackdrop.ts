/**
 * PANORAMA P2 — 泰山大背景 / Taishan landscape backdrop (task-106).
 *
 * A single graded DEM mesh built from the legacy site's 512x512 SRTM raster
 * (../public/v2/terrain/heightmap.bin) and draped with the legacy satellite mosaic.
 * The grid is dense (45 m / 90 m) inside the route window (x -3800..1400, z -8400..1200)
 * and coarsens (280 m / 480 m) out to the full 23.7 x 23.6 km DEM frame, so the near valley
 * and the far massif are ONE seamless mesh.
 *
 * Near the route the baked heights are pulled toward (route y - 1.15 m) inside 7.6 m lateral
 * and smoothstep back to the raw DEM by 90 m — the paving corridor then sits ON the mountain
 * instead of floating in the sky / being buried under 40 m of terrain.
 *
 * Purely visual: no Havok bodies, no colliders, no navigation, no picking, no shadows.
 * It never mutates lights, clearColor or weather fog (weatherVisual owns those). When the
 * zone has no timeWeather / weatherVisual (e.g. ?panorama=1 without mainline) a static
 * atmospheric haze (EXP2) is applied so the far ridges still fade; it is recorded in the
 * snapshot and restored on dispose.
 *
 * Config (see resolveLandscapeConfig): default ON for the full route (zone === 'full') and
 * OFF for street / stairs so existing street baselines stay untouched. `?landscape=1`
 * force-enables on any zone, `?landscape=0` disables, `?landscapeTier=high|standard`
 * overrides the grid, `?landscapeDensity=0.25..1.5` scales the roadside vegetation.
 *
 * Data: public/data/landscape/landscape.json (+ terrain-high/standard.json,
 * satellite-2048/1024.jpg, vegetation/*), produced by scripts/build-landscape.mjs.
 */
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { Scene } from '@babylonjs/core/scene.js'

export const LANDSCAPE_SCHEMA = 'taishan-landscape-1'
export const LANDSCAPE_TERRAIN_SCHEMA = 'taishan-terrain-1'
export const LANDSCAPE_FAR_CLIP_M = 10000
export const LANDSCAPE_DENSITY_MIN = 0.25
export const LANDSCAPE_DENSITY_MAX = 1.5
/** Static haze used only when no weatherVisual owns scene.fog (panorama-only / plain full). */
export const LANDSCAPE_HAZE_DENSITY = 0.00028
export const LANDSCAPE_HAZE_COLOR: readonly [number, number, number] = [0.66, 0.71, 0.78]
export const LANDSCAPE_TERRAIN_MESH_NAME = 'landscape:terrain'

export type LandscapeTier = 'high' | 'standard'
export type LandscapeConfigSource = 'default' | 'query' | 'api'

export interface LandscapeConfig {
  enabled: boolean
  tier: LandscapeTier
  /** Roadside vegetation density multiplier (0.25..1.5). */
  density: number
  terrain: boolean
  vegetation: boolean
  farClipM: number
  source: LandscapeConfigSource
}

export interface LandscapeCorners {
  nw: [number, number]
  ne: [number, number]
  sw: [number, number]
  se: [number, number]
}

export interface LandscapeTierMeta {
  file: string
  cols: number
  rows: number
  vertexCount: number
  triangleCount: number
  heightMin: number
  heightMax: number
  denseStepM: number
  coarseStepM: number
  texture: string
}

export interface LandscapeManifest {
  schemaVersion: string
  generatedAt?: string
  generator?: string
  title?: string
  sources?: Record<string, { path?: string; bytes?: number; sha256?: string }>
  route: { sMin: number; sMax: number; rows: number; guide?: string }
  terrain: {
    schemaVersion: string
    denseWindow: { xMin: number; xMax: number; zMin: number; zMax: number }
    fullBounds: { xMin: number; xMax: number; zMin: number; zMax: number }
    cornersXZ: LandscapeCorners
    blend: { radiusFullM: number; radiusEndM: number; dropM: number; note?: string }
    tiers: Record<LandscapeTier, LandscapeTierMeta>
    raster?: { width: number; height: number; bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number } }
    farClipM?: number
    haze?: { whenNoWeatherVisual?: boolean; density?: number; color?: number[] }
  }
  vegetation: { manifest: string; zoneCount: number; totals: Record<string, number>; kindNames: string[]; zoneLengthM: number }
}

/** A 6 m switchback ("conflict zone") grid that replaces the main grid inside its x/z bbox. */
export interface TerrainZoneGrid {
  id: string
  s0: number
  s1: number
  /** 'minY' = lowest branch within R0 wins (switchback); 'nearest' = plain nearest (bake-time). */
  rule?: string
  x0: number
  x1: number
  z0: number
  z1: number
  cols: number
  rows: number
  stepM: number
  heights: number[]
}

/** A W9 terrain-fusion 'site bench' grid: the collision ground heightfield shifted down by dropM. */
export interface TerrainBenchGrid {
  id: string
  cluster?: string
  members?: string[]
  rect: [number, number, number, number]
  cols: number
  rows: number
  x0: number
  z0: number
  dx: number
  dz: number
  heights: number[]
  dropM?: number
  /** per-boundary-vertex rock rim depth (benchBoundaryLoop order) */
  rimDepths?: number[]
}

export interface TerrainTierData {
  tier: LandscapeTier
  cols: number
  rows: number
  us: number[]
  vs: number[]
  uvV: number[]
  heights: number[]
  /** main-grid index buffer; absent = full rectangle (bake-time conflict-zone hole). */
  indices?: number[]
  /** switchback grids (replace the main grid inside their bbox). */
  zones?: TerrainZoneGrid[]
  /** W9 terrain-fusion site benches (exact ground-aligned terrain patches, drawn over the DEM). */
  benches?: TerrainBenchGrid[]
  vertexCount: number
  triangleCount: number
  heightMin?: number
  heightMax?: number
  denseStepM?: number
  coarseStepM?: number
}

export interface TerrainMeshArrays {
  positions: Float32Array
  uvs: Float32Array
  indices: Uint32Array
}

// ---------------------------------------------------------------------------
// Pure config resolution
// ---------------------------------------------------------------------------

function clampNumber(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

/** Resolve ?landscape / ?landscapeTier / ?landscapeDensity / ?landscapeTerrain / ?landscapeVegetation. */
export function resolveLandscapeConfig(search: string | URLSearchParams, zoneId: string, rendererTier: LandscapeTier): LandscapeConfig {
  const q = typeof search === 'string' ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search) : search
  const tierFromRenderer: LandscapeTier = rendererTier === 'standard' ? 'standard' : 'high'
  const raw = (q.get('landscape') ?? '').trim().toLowerCase()
  // Default policy: the Taishan backdrop + roadside vegetation belong to the full route only.
  // street / stairs keep their exact previous pixels (existing e2e baselines are untouched).
  let enabled = zoneId === 'full'
  let source: LandscapeConfigSource = 'default'
  if (raw === '0' || raw === 'off' || raw === 'false' || raw === 'no' || raw === 'none') { enabled = false; source = 'query' }
  else if (raw === '1' || raw === 'on' || raw === 'true' || raw === 'yes' || raw === 'all') { enabled = true; source = 'query' }
  else if (raw === 'auto') { enabled = zoneId === 'full'; source = 'query' }

  const rawTier = (q.get('landscapeTier') ?? '').trim().toLowerCase()
  let tier: LandscapeTier = tierFromRenderer
  if (rawTier === 'high' || rawTier === 'standard') {
    tier = rawTier
    if (source === 'default') source = 'query'
  }

  const rawDensity = Number(q.get('landscapeDensity') ?? NaN)
  let density = 1
  if (Number.isFinite(rawDensity) && rawDensity > 0) {
    density = clampNumber(rawDensity, LANDSCAPE_DENSITY_MIN, LANDSCAPE_DENSITY_MAX)
    if (source === 'default') source = 'query'
  }

  const off = (key: string): boolean => {
    const v = (q.get(key) ?? '').trim().toLowerCase()
    return v === '0' || v === 'off' || v === 'false' || v === 'no' || v === 'none'
  }
  const terrain = !off('landscapeTerrain')
  const vegetation = !off('landscapeVegetation')
  if ((!terrain || !vegetation) && source === 'default') source = 'query'

  return { enabled, tier, density, terrain, vegetation, farClipM: LANDSCAPE_FAR_CLIP_M, source }
}

/** Convenience constructor for tests / runtime API. */
export function landscapeConfigFor(tier: LandscapeTier, patch: Partial<LandscapeConfig> = {}): LandscapeConfig {
  return { enabled: true, tier, density: 1, terrain: true, vegetation: true, farClipM: LANDSCAPE_FAR_CLIP_M, source: 'default', ...patch }
}

// ---------------------------------------------------------------------------
// Pure terrain geometry builder
// ---------------------------------------------------------------------------

/** Bilinear corner mapping (u = west->east, v = north->south) -> local world x,z. */
export function cornerXZ(corners: LandscapeCorners, u: number, v: number): [number, number] {
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v
  return [
    corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11,
    corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11,
  ]
}

/** Inverse corner-bilinear local world x,z -> raster (u,v) (14 Newton iterations, same as old terrain.ts). */
export function cornerUVFromXZ(corners: LandscapeCorners, x: number, z: number): [number, number] | null {
  const nw = corners.nw, ne = corners.ne, sw = corners.sw, se = corners.se
  const bx = ne[0] - nw[0], bz = ne[1] - nw[1], cx = sw[0] - nw[0], cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0], dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 14; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v
    const pz = nw[1] + bz * u + cz * v + dz * u * v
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

/** Satellite UV (Babylon: invertY=true -> v=1 at north) for a local world x,z. */
export function terrainUvAtXZ(corners: LandscapeCorners, rasterBbox: { latMin: number; latMax: number }, x: number, z: number): [number, number] | null {
  const uv = cornerUVFromXZ(corners, x, z)
  if (!uv) return null
  const u = Math.min(1, Math.max(0, uv[0]))
  const v = Math.min(1, Math.max(0, uv[1]))
  const DEG = Math.PI / 180
  const lat = rasterBbox.latMax - v * (rasterBbox.latMax - rasterBbox.latMin)
  const top = Math.asinh(Math.tan(rasterBbox.latMax * DEG))
  const bottom = Math.asinh(Math.tan(rasterBbox.latMin * DEG))
  const mercV = (top - Math.asinh(Math.tan(lat * DEG))) / (top - bottom)
  return [u, 1 - mercV]
}

/**
 * Build the graded terrain mesh arrays from a baked tier grid.
 * Order: row-major (j outer / v north->south, i inner / u west->east); indices wind so the
 * computed vertex normals point +Y (up). UVs: u = us[i], v = uvV[j] (Web-Mercator flipped).
 */
export function buildTerrainMeshArrays(tier: TerrainTierData, corners: LandscapeCorners): TerrainMeshArrays {
  const { cols, rows, us, vs, uvV, heights } = tier
  const count = cols * rows
  if (heights.length !== count) throw new Error('terrain grid mismatch: heights=' + heights.length + ' expected ' + count)
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  for (let j = 0; j < rows; j++) {
    const v = vs[j]
    const rowUvV = uvV[j]
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      const [x, z] = cornerXZ(corners, us[i], v)
      positions[k * 3] = x
      positions[k * 3 + 1] = heights[k]
      positions[k * 3 + 2] = z
      uvs[k * 2] = us[i]
      uvs[k * 2 + 1] = rowUvV
    }
  }
  // quads whose centre falls inside a conflict-zone bbox are skipped (the 6 m zone mesh fills it)
  const zones = tier.zones ?? []
  const inZone = (x: number, z: number): boolean => {
    for (const zn of zones) if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) return true
    return false
  }
  const kept: number[] = []
  for (let j = 0; j < rows - 1; j++) {
    const mv = (vs[j] + vs[j + 1]) / 2
    for (let i = 0; i < cols - 1; i++) {
      if (zones.length > 0) {
        const mu = (us[i] + us[i + 1]) / 2
        const mc = cornerXZ(corners, mu, mv)
        if (inZone(mc[0], mc[1])) continue
      }
      kept.push(j * cols + i)
    }
  }
  const indices = new Uint32Array(kept.length * 6)
  let p = 0
  for (const a of kept) {
    const b = a + 1, c = a + cols, d = c + 1
    indices[p++] = a; indices[p++] = b; indices[p++] = c
    indices[p++] = b; indices[p++] = d; indices[p++] = c
  }
  return { positions, uvs, indices }
}

/** Build the mesh arrays of a 6 m switchback conflict-zone grid (x/z aligned; UVs from world x,z). */
export function buildTerrainZoneMeshArrays(zone: TerrainZoneGrid, corners: LandscapeCorners, rasterBbox: { latMin: number; latMax: number }): TerrainMeshArrays {
  const { cols, rows, x0, z0, stepM, heights } = zone
  const count = cols * rows
  if (heights.length !== count) throw new Error('terrain zone ' + zone.id + ' heights mismatch: ' + heights.length + ' != ' + count)
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      const x = x0 + i * stepM, z = z0 + j * stepM
      positions[k * 3] = x
      positions[k * 3 + 1] = heights[k]
      positions[k * 3 + 2] = z
      const uv = terrainUvAtXZ(corners, rasterBbox, x, z)
      uvs[k * 2] = uv ? uv[0] : 0
      uvs[k * 2 + 1] = uv ? uv[1] : 1
    }
  }
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6)
  let p = 0
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
      indices[p++] = a; indices[p++] = b; indices[p++] = c
      indices[p++] = b; indices[p++] = d; indices[p++] = c
    }
  }
  return { positions, uvs, indices }
}

/** Bounds of a terrain tier grid in local world XZ (for diagnostics + e2e). */
/** Perimeter loop (i,j grid indices) of a bench grid: east -> south -> west -> north (outward on the right). */
export function benchBoundaryLoop(bench: TerrainBenchGrid): [number, number][] {
  const pts: [number, number][] = []
  for (let i = 0; i < bench.cols - 1; i++) pts.push([i, 0])
  for (let j = 0; j < bench.rows - 1; j++) pts.push([bench.cols - 1, j])
  for (let i = bench.cols - 1; i > 0; i--) pts.push([i, bench.rows - 1])
  for (let j = bench.rows - 1; j > 0; j--) pts.push([0, j])
  return pts
}

/** Build the W9 terrain-fusion bench mesh: same grid + triangulation as the collision ground. */
export function buildTerrainBenchMeshArrays(bench: TerrainBenchGrid, corners: LandscapeCorners, rasterBbox: { latMin: number; latMax: number }): TerrainMeshArrays {
  const { cols, rows, x0, z0, dx, dz, heights } = bench
  const count = cols * rows
  if (heights.length !== count) throw new Error('terrain bench ' + bench.id + ' heights mismatch: ' + heights.length + ' != ' + count)
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i
    const x = x0 + i * dx, z = z0 + j * dz
    positions[k * 3] = x; positions[k * 3 + 1] = heights[k]; positions[k * 3 + 2] = z
    const uv = terrainUvAtXZ(corners, rasterBbox, x, z)
    uvs[k * 2] = uv ? uv[0] : 0; uvs[k * 2 + 1] = uv ? uv[1] : 1
  }
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6)
  let p = 0
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
    indices[p++] = a; indices[p++] = b; indices[p++] = c
    indices[p++] = b; indices[p++] = d; indices[p++] = c
  }
  return { positions, uvs, indices }
}

/** Rock rim (retaining wall) hanging from the bench boundary: hides the seam to the surrounding DEM. */
export function buildTerrainBenchRimArrays(bench: TerrainBenchGrid, rimDepth = 2.5): { positions: Float32Array; indices: Uint32Array } {
  const loop = benchBoundaryLoop(bench)
  const n = loop.length
  const positions = new Float32Array(n * 2 * 3)
  for (let k = 0; k < n; k++) {
    const [i, j] = loop[k]
    const x = bench.x0 + i * bench.dx, z = bench.z0 + j * bench.dz
    const y = bench.heights[j * bench.cols + i]
    const d = bench.rimDepths && Number.isFinite(bench.rimDepths[k]) ? bench.rimDepths[k] : rimDepth
    positions[k * 6] = x; positions[k * 6 + 1] = y; positions[k * 6 + 2] = z
    positions[k * 6 + 3] = x; positions[k * 6 + 4] = y - d; positions[k * 6 + 5] = z
  }
  // outward-facing winding (see benchBoundaryLoop order): (top p, top q, bottom p) / (top q, bottom q, bottom p)
  const indices = new Uint32Array(n * 6)
  let p = 0
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n
    const pt = k * 2, pb = pt + 1, qt = k1 * 2, qb = qt + 1
    indices[p++] = pt; indices[p++] = qt; indices[p++] = pb
    indices[p++] = qt; indices[p++] = qb; indices[p++] = pb
  }
  return { positions, indices }
}

export function terrainGridBounds(tier: TerrainTierData, corners: LandscapeCorners): { xMin: number; xMax: number; zMin: number; zMax: number } {
  const c00 = cornerXZ(corners, tier.us[0], tier.vs[0])
  const c10 = cornerXZ(corners, tier.us[tier.us.length - 1], tier.vs[0])
  const c01 = cornerXZ(corners, tier.us[0], tier.vs[tier.vs.length - 1])
  const c11 = cornerXZ(corners, tier.us[tier.us.length - 1], tier.vs[tier.vs.length - 1])
  return {
    xMin: Math.min(c00[0], c10[0], c01[0], c11[0]),
    xMax: Math.max(c00[0], c10[0], c01[0], c11[0]),
    zMin: Math.min(c00[1], c10[1], c01[1], c11[1]),
    zMax: Math.max(c00[1], c10[1], c01[1], c11[1]),
  }
}

// ---------------------------------------------------------------------------
// Snapshot shapes
// ---------------------------------------------------------------------------

export interface LandscapeHazeSnapshot {
  applied: boolean
  /** 'weather-visual' when weatherVisual already owns fog; 'landscape-fallback' when we set it; 'none'. */
  owner: 'weather-visual' | 'landscape-fallback' | 'none' | 'unknown'
  fogMode: number
  fogDensity: number
  fogColor: [number, number, number]
  restoredOnDispose: boolean
}

export interface LandscapeTerrainSnapshot {
  loaded: boolean
  tier: LandscapeTier
  meshName: string
  meshCount: number
  vertexCount: number
  triangleCount: number
  materialCount: number
  textureCount: number
  textureUrl: string
  textureWidth: number
  textureHeight: number
  textureReady: boolean
  bounds: { xMin: number; xMax: number; zMin: number; zMax: number }
  heightMin: number
  heightMax: number
  zoneMeshCount: number
  zoneVertexCount: number
  /** W9 terrain-fusion bench meshes (drawn on top of the DEM; not part of meshCount/vertexCount). */
  benchMeshCount: number
  benchVertexCount: number
  benchTriangleCount: number
  rimMeshCount: number
  visible: boolean
  buildMs: number
  drawMs: number
}

export interface LandscapeBackdropSnapshot {
  version: 1
  enabled: boolean
  active: boolean
  config: LandscapeConfig
  tier: LandscapeTier
  terrain: LandscapeTerrainSnapshot | null
  haze: LandscapeHazeSnapshot
  buildMs: number
  error: string | null
}

// ---------------------------------------------------------------------------
// Data loading helpers
// ---------------------------------------------------------------------------

export interface LoadedLandscapeData {
  manifest: LandscapeManifest
  tier: LandscapeTier
  tierData: TerrainTierData
  manifestBytes: number
  tierBytes: number
}

async function fetchJsonWithBytes<T>(url: string): Promise<{ value: T; bytes: number }> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url)
  const text = await res.text()
  return { value: JSON.parse(text) as T, bytes: text.length }
}

/** Load the manifest + the baked tier grid for a resolved config. */
export async function loadLandscapeData(config: LandscapeConfig, opts: { baseUrl?: string } = {}): Promise<LoadedLandscapeData> {
  const base = (opts.baseUrl ?? './data/landscape/').replace(/\/?$/, '/')
  const m = await fetchJsonWithBytes<LandscapeManifest>(base + 'landscape.json')
  const manifest = m.value
  if (manifest.schemaVersion !== LANDSCAPE_SCHEMA) throw new Error('unexpected landscape schemaVersion: ' + String(manifest.schemaVersion))
  const tier: LandscapeTier = config.tier === 'standard' ? 'standard' : 'high'
  const meta = manifest.terrain.tiers[tier]
  if (!meta) throw new Error('landscape manifest has no tier ' + tier)
  const t = await fetchJsonWithBytes<TerrainTierData>(base + meta.file)
  const tierData = t.value
  if (tierData.cols !== meta.cols || tierData.rows !== meta.rows) throw new Error('terrain tier ' + tier + ' dims mismatch')
  if (tierData.heights.length !== meta.cols * meta.rows) throw new Error('terrain tier ' + tier + ' heights length mismatch')
  return { manifest, tier, tierData, manifestBytes: m.bytes, tierBytes: t.bytes }
}

// ---------------------------------------------------------------------------
// LandscapeBackdrop — stateful Babylon binding
// ---------------------------------------------------------------------------

export interface LandscapeBackdropOptions {
  /** Base URL for the landscape data files (default './data/landscape/'). */
  baseUrl?: string
  /** Skip awaiting the satellite texture (tests / rapid boot). */
  skipTextureAwait?: boolean
}

export class LandscapeBackdrop {
  readonly scene: Scene
  readonly config: LandscapeConfig
  readonly manifest: LandscapeManifest
  readonly tier: LandscapeTier
  readonly tierMeta: LandscapeTierMeta
  readonly mesh: Mesh
  /** 6 m switchback conflict-zone meshes (share material + texture with the main terrain). */
  readonly zoneMeshes: Mesh[] = []
  /** W9 terrain-fusion: site bench meshes (exact ground-aligned terrain patches) + rock rims. */
  readonly benchMeshes: Mesh[] = []
  readonly rimMeshes: Mesh[] = []
  readonly rimMaterial: StandardMaterial
  readonly material: StandardMaterial
  readonly texture: Texture

  private disposed = false
  private visible = true
  private textureReady = false
  private buildMs = 0
  private drawMs = 0
  private error: string | null = null
  private hazeApplied = false
  private hazeOwner: LandscapeHazeSnapshot['owner'] = 'none'
  private hazeBefore: { fogMode: number; fogDensity: number; fogColor: [number, number, number] } | null = null
  private hazeRestored = false
  private readonly gridBounds: { xMin: number; xMax: number; zMin: number; zMax: number }

  constructor(scene: Scene, config: LandscapeConfig, manifest: LandscapeManifest, tier: LandscapeTier, tierData: TerrainTierData, opts: { textureUrl?: string } = {}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    this.scene = scene
    this.config = config
    this.manifest = manifest
    this.tier = tier
    this.tierMeta = manifest.terrain.tiers[tier]
    const corners = manifest.terrain.cornersXZ
    this.gridBounds = terrainGridBounds(tierData, corners)

    const arrays = buildTerrainMeshArrays(tierData, corners)
    const normals = new Float32Array(arrays.positions.length)
    VertexData.ComputeNormals(arrays.positions, arrays.indices, normals)
    const vd = new VertexData()
    vd.positions = arrays.positions
    vd.indices = arrays.indices
    vd.normals = normals
    vd.uvs = arrays.uvs

    const mesh = new Mesh(LANDSCAPE_TERRAIN_MESH_NAME, scene)
    vd.applyToMesh(mesh, false)
    mesh.isPickable = false
    mesh.checkCollisions = false
    mesh.receiveShadows = false
    mesh.alwaysSelectAsActiveMesh = true
    mesh.metadata = { landscape: true, role: 'terrain', tier, vertexCount: tierData.vertexCount, triangleCount: tierData.triangleCount }
    this.mesh = mesh

    // One material, one texture. The satellite mosaic is a sun-lit orthophoto; keep it matte and
    // tint it down a little so the scene's directional sun (weatherVisual, intensity ~2.5) does
    // not blow the slopes out.
    const mat = new StandardMaterial('landscape:terrain-material', scene)
    mat.name = 'landscape:terrain-material'
    mat.diffuseColor = new Color3(0.78, 0.8, 0.76)
    mat.specularColor = new Color3(0.02, 0.022, 0.02)
    mat.specularPower = 6
    mat.ambientColor = new Color3(0.05, 0.06, 0.06)
    mat.emissiveColor = new Color3(0, 0, 0)
    mat.backFaceCulling = false
    mat.fogEnabled = true
    mat.disableLighting = false
    mat.maxSimultaneousLights = 4
    this.material = mat

    // ?landscapeTier override or the standard tier: attach the tier's texture.
    const texUrl = opts.textureUrl ?? this.tierMeta.texture
    const tex = new Texture(texUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, () => { this.textureReady = true }, () => { this.error = 'texture-load-failed: ' + texUrl })
    tex.name = 'landscape:terrain-texture'
    tex.wrapU = Texture.CLAMP_ADDRESSMODE
    tex.wrapV = Texture.CLAMP_ADDRESSMODE
    tex.anisotropicFilteringLevel = 4
    this.texture = tex
    mat.diffuseTexture = tex
    mesh.material = mat

    // 6 m switchback grids: fill the hole left by the main grid inside each conflict-zone bbox.
    const rasterBbox = manifest.terrain.raster?.bbox
    for (const zone of tierData.zones ?? []) {
      if (!rasterBbox) throw new Error('landscape manifest is missing terrain.raster.bbox (required for conflict-zone UVs)')
      const za = buildTerrainZoneMeshArrays(zone, corners, rasterBbox)
      const zn = new Float32Array(za.positions.length)
      VertexData.ComputeNormals(za.positions, za.indices, zn)
      const zvd = new VertexData()
      zvd.positions = za.positions
      zvd.indices = za.indices
      zvd.normals = zn
      zvd.uvs = za.uvs
      const zm = new Mesh('landscape:terrain-zone:' + zone.id, scene)
      zvd.applyToMesh(zm, false)
      zm.material = mat
      zm.isPickable = false
      zm.checkCollisions = false
      zm.receiveShadows = false
      zm.alwaysSelectAsActiveMesh = true
      zm.metadata = { landscape: true, role: 'terrain-zone', zoneId: zone.id }
      this.zoneMeshes.push(zm)
    }


    // W9 terrain-fusion: site benches. The 25 non-daimiao stations share their walkable ground
    // with the collision 'route-following heightfield terrace'; the DEM alone cannot follow the
    // 2 m ground (switchback cliffs up to 75 m). The bench grid is the exact ground grid shifted
    // down by dropM (1.15 m, same as the route corridor drop), so the visible mountain meets the
    // walkable ground. A rock rim hangs from the boundary to hide the seam to the DEM.
    const rimMat = new StandardMaterial('terrain-fusion:rim-material', scene)
    rimMat.name = 'terrain-fusion:rim-material'
    rimMat.diffuseColor = new Color3(0.36, 0.34, 0.31)
    rimMat.specularColor = new Color3(0.02, 0.02, 0.02)
    rimMat.specularPower = 4
    rimMat.ambientColor = new Color3(0.04, 0.04, 0.04)
    rimMat.backFaceCulling = false
    rimMat.fogEnabled = true
    this.rimMaterial = rimMat
    for (const bench of tierData.benches ?? []) {
      if (!rasterBbox) throw new Error('landscape manifest is missing terrain.raster.bbox (required for bench UVs)')
      const ba = buildTerrainBenchMeshArrays(bench, corners, rasterBbox)
      const bn = new Float32Array(ba.positions.length)
      VertexData.ComputeNormals(ba.positions, ba.indices, bn)
      const bvd = new VertexData()
      bvd.positions = ba.positions
      bvd.indices = ba.indices
      bvd.normals = bn
      bvd.uvs = ba.uvs
      const bm = new Mesh('terrain-fusion:bench:' + bench.id, scene)
      bvd.applyToMesh(bm, false)
      bm.material = mat
      bm.isPickable = false
      bm.checkCollisions = false
      bm.receiveShadows = false
      bm.alwaysSelectAsActiveMesh = true
      bm.metadata = { landscape: true, role: 'terrain-bench', benchId: bench.id, fusion: true }
      this.benchMeshes.push(bm)
      const ra = buildTerrainBenchRimArrays(bench, 2.5)
      const rn = new Float32Array(ra.positions.length)
      VertexData.ComputeNormals(ra.positions, ra.indices, rn)
      const rvd = new VertexData()
      rvd.positions = ra.positions
      rvd.indices = ra.indices
      rvd.normals = rn
      const rm = new Mesh('terrain-fusion:rim:' + bench.id, scene)
      rvd.applyToMesh(rm, false)
      rm.material = rimMat
      rm.isPickable = false
      rm.checkCollisions = false
      rm.receiveShadows = false
      rm.alwaysSelectAsActiveMesh = true
      rm.metadata = { landscape: true, role: 'terrain-bench-rim', benchId: bench.id, fusion: true }
      this.rimMeshes.push(rm)
    }

    this.buildMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 100) / 100
  }

  get isDisposed(): boolean { return this.disposed }
  get isVisible(): boolean { return this.visible }

  /** Await the satellite texture (bounded). Resolves true when the texture is ready. */
  async whenTextureReady(timeoutMs = 15000): Promise<boolean> {
    if (this.textureReady || this.texture.isReady()) { this.textureReady = true; return true }
    if (this.disposed) return false
    return new Promise<boolean>((resolve) => {
      let done = false
      const finish = (ok: boolean) => { if (done) return; done = true; clearTimeout(timer); try { this.texture.onLoadObservable.remove(cb) } catch { /* noop */ } resolve(ok) }
      const cb = this.texture.onLoadObservable.add(() => finish(true))
      const timer = setTimeout(() => finish(this.textureReady || this.texture.isReady()), Math.max(100, timeoutMs))
    })
  }

  /**
   * Static-haze fallback: only when the scene has no fog at all (no weatherVisual). It makes the
   * far ridges fade into the sky in ?panorama=1 / plain ?zone=full. When weatherVisual exists it
   * sets fogMode EXP2 on every apply and we leave it alone.
   */
  ensureHazeFallback(): void {
    if (this.disposed) return
    const fogMode = this.scene.fogMode
    if (fogMode !== Scene.FOGMODE_NONE) {
      this.hazeOwner = 'weather-visual'
      return
    }
    this.hazeBefore = {
      fogMode: this.scene.fogMode,
      fogDensity: this.scene.fogDensity,
      fogColor: [this.scene.fogColor.r, this.scene.fogColor.g, this.scene.fogColor.b],
    }
    const haze = this.manifest.terrain.haze
    this.scene.fogMode = Scene.FOGMODE_EXP2
    this.scene.fogDensity = typeof haze?.density === 'number' ? haze.density : LANDSCAPE_HAZE_DENSITY
    const c = haze?.color ?? LANDSCAPE_HAZE_COLOR
    this.scene.fogColor = new Color3(c[0], c[1], c[2])
    this.scene.fogEnabled = true
    this.hazeApplied = true
    this.hazeOwner = 'landscape-fallback'
  }

  /** Toggle all landscape terrain visibility (pixel-compare e2e / runtime setting). */
  setEnabled(enabled: boolean): void {
    if (this.disposed) return
    this.visible = !!enabled
    this.mesh.setEnabled(this.visible)
    for (const zm of this.zoneMeshes) zm.setEnabled(this.visible)
    for (const bm of this.benchMeshes) bm.setEnabled(this.visible)
    for (const rm of this.rimMeshes) rm.setEnabled(this.visible)
  }

  /** Per-frame hook (currently a no-op: terrain is static). Kept for symmetry + timing probes. */
  tick(_dtSec: number): void {
    if (this.disposed) return
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0
    this.drawMs = Math.round((this.drawMs * 0.9 + (typeof performance !== 'undefined' ? performance.now() - t0 : 0)) * 1000) / 1000
  }

  snapshot(): LandscapeBackdropSnapshot {
    const haze: LandscapeHazeSnapshot = {
      applied: this.hazeApplied,
      owner: this.hazeOwner,
      fogMode: this.scene.fogMode,
      fogDensity: Math.round(this.scene.fogDensity * 1e6) / 1e6,
      fogColor: [this.scene.fogColor.r, this.scene.fogColor.g, this.scene.fogColor.b].map((v) => Math.round(v * 1000) / 1000) as [number, number, number],
      restoredOnDispose: this.hazeRestored,
    }
    const terrain: LandscapeTerrainSnapshot = {
      loaded: !this.disposed && !!this.mesh,
      tier: this.tier,
      meshName: this.mesh.name,
      meshCount: this.scene.meshes.filter((m) => m.name === LANDSCAPE_TERRAIN_MESH_NAME || (m.metadata && (m.metadata as { landscape?: boolean }).landscape && (m.metadata as { role?: string }).role === 'terrain-zone')).length,
      vertexCount: this.mesh.getTotalVertices() + this.zoneMeshes.reduce((n, m) => n + m.getTotalVertices(), 0),
      triangleCount: this.tierMeta.triangleCount,
      materialCount: this.scene.materials.filter((m) => m.name.startsWith('landscape:terrain')).length,
      textureCount: this.scene.textures.filter((t) => t.name === 'landscape:terrain-texture').length,
      textureUrl: this.tierMeta.texture,
      textureWidth: this.texture.getSize().width,
      textureHeight: this.texture.getSize().height,
      textureReady: this.textureReady || this.texture.isReady(),
      bounds: this.gridBounds,
      heightMin: this.tierMeta.heightMin,
      heightMax: this.tierMeta.heightMax,
      zoneMeshCount: this.zoneMeshes.length,
      zoneVertexCount: this.zoneMeshes.reduce((n, m) => n + m.getTotalVertices(), 0),
      benchMeshCount: this.benchMeshes.length,
      benchVertexCount: this.benchMeshes.reduce((n, m) => n + m.getTotalVertices(), 0),
      benchTriangleCount: this.benchMeshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0),
      rimMeshCount: this.rimMeshes.length,
      visible: this.visible && this.mesh.isEnabled(),
      buildMs: this.buildMs,
      drawMs: this.drawMs,
    }
    return {
      version: 1,
      enabled: this.config.enabled,
      active: !this.disposed,
      config: { ...this.config },
      tier: this.tier,
      terrain,
      haze,
      buildMs: this.buildMs,
      error: this.error,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    // restore the haze we applied (only when we were the owner)
    if (this.hazeApplied && this.hazeBefore) {
      this.scene.fogMode = this.hazeBefore.fogMode
      this.scene.fogDensity = this.hazeBefore.fogDensity
      this.scene.fogColor = new Color3(...this.hazeBefore.fogColor)
      this.hazeRestored = true
      this.hazeApplied = false
      this.hazeOwner = 'none'
    }
    for (const zm of this.zoneMeshes) { try { zm.dispose(false, false) } catch { /* best effort */ } }
    this.zoneMeshes.length = 0
    for (const bm of this.benchMeshes) { try { bm.dispose(false, false) } catch { /* best effort */ } }
    this.benchMeshes.length = 0
    for (const rm of this.rimMeshes) { try { rm.dispose(false, false) } catch { /* best effort */ } }
    this.rimMeshes.length = 0
    try { this.rimMaterial.dispose(false, false) } catch { /* best effort */ }
    try { this.mesh.dispose(false, false) } catch { /* best effort */ }
    try { this.material.dispose(false, false) } catch { /* best effort */ }
    try { this.texture.dispose() } catch { /* best effort */ }
  }
}

/**
 * Load the landscape data for a resolved config and build the Babylon binding.
 * Throws on any data/schema error; the caller isolates it (record -> keep booting).
 */
export async function createLandscapeBackdrop(scene: Scene, config: LandscapeConfig, opts: LandscapeBackdropOptions = {}): Promise<LandscapeBackdrop> {
  const base = (opts.baseUrl ?? './data/landscape/').replace(/\/?$/, '/')
  const loaded = await loadLandscapeData(config, { baseUrl: base })
  const backdrop = new LandscapeBackdrop(scene, config, loaded.manifest, loaded.tier, loaded.tierData, { textureUrl: base + loaded.manifest.terrain.tiers[loaded.tier].texture })
  if (!opts.skipTextureAwait) await backdrop.whenTextureReady()
  backdrop.ensureHazeFallback()
  return backdrop
}

/** Turn a resolved config's far clip into the camera clip distance. */
export function landscapeCameraMaxZ(config: LandscapeConfig, viewDistanceM: number): number {
  if (!config.enabled) return viewDistanceM
  return Math.max(viewDistanceM, config.farClipM)
}