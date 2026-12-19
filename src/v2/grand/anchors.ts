/** The 26 station anchors of the grand world: seed local x/z, terrain-adjusted y, model path and layout hero camera. */
import seedRaw from '../../../data/v2/landmarks.seed.json'
import { asset } from '../../lib/asset'
import { lonLatToLocal, resolveOrigin } from '../geo'
import { sampleGrandTerrainHeight } from './terrain'
import type { TerrainCorners } from '../useV2Data'
import type { CenterlineRuntime, TourStop } from '../tour/types'
import type { Landmark, TerrainData, WorldData } from '../types'

interface SeedLandmark {
  id: string
  order: number
  name: string
  chapter?: string
  type?: string
  lat: number
  lon: number
  elevationM?: number
  altitude_m?: number
  local?: { x: number; y?: number; z: number }
  pilot?: boolean
}

const SEED_LANDMARKS = seedRaw as SeedLandmark[]

/** A station site before terrain + layout hydration. */
export interface GrandSite {
  id: string
  name: string
  order: number
  chapter: string
  type: string
  pilot: boolean
  x: number
  z: number
  elevationM: number
}

/** A layout camera, expressed relative to the station anchor (model local metres). */
export interface GrandFocus {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

/** One of the 26 stations in world coordinates. */
export interface GrandAnchor {
  id: string
  name: string
  order: number
  chapter: string
  type: string
  pilot: boolean
  /** World x (east) from the seed local frame. */
  x: number
  /** World z (south) from the seed local frame. */
  z: number
  /** Terrain-adjusted world elevation (m): the rendered DEM triangle under the anchor. */
  y: number
  /** Official seed elevation (m), shown in the UI. */
  elevationM: number
  /** DEM mesh elevation at the same x/z (m). */
  demElevationM: number
  /** App-facing GLB path (layout.glb when hydrated). */
  modelPath: string
  /** Default focus camera from the station layout, when loaded. */
  focus: GrandFocus | null
  /** Approximate footprint span (m) from layout dimensionsM. */
  spanM: number
  /** M8: model-local → world rotation around +Y (degrees, Three.js convention). 0 for legacy anchors. */
  yawDeg?: number
  /** M8: world-coordinate cleaned LOD GLBs (public-root-relative paths); null for legacy anchors. */
  lod0Path?: string | null
  lod1Path?: string | null
  /** M8: world-space bounds of the cleaned station (for LOD0 proximity + label height). */
  worldBounds?: { center: [number, number, number]; radiusM: number; min: [number, number, number] | null; max: [number, number, number] | null } | null
  /** M8: world point used to project the DOM marker (defaults to y + 16). */
  labelAnchor?: [number, number, number] | null
  /** M8: alias stops (no own geometry) point at the owner zone whose LOD0/LOD1 is used instead. */
  aliasOf?: string | null
}

/** Rotate a model-local offset around +Y into world axes (Three.js rotation.y convention). */
export function localOffsetToWorld(offset: [number, number, number], yawDeg: number): [number, number, number] {
  const r = (yawDeg * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return [offset[0] * c + offset[2] * s, offset[1], -offset[0] * s + offset[2] * c]
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function defaultModelPath(id: string, pilot: boolean): string {
  return pilot ? 'v2/models/pilots/' + id + '.glb' : 'v2/models/landmarks/' + id + '.glb'
}

/** Build sites from the landmark list supplied by useV2Data(). */
export function grandSitesFromLandmarks(landmarks: Landmark[], world: WorldData): GrandSite[] {
  const origin = resolveOrigin(world)
  return landmarks.map((landmark) => {
    let x = landmark.local?.x
    let z = landmark.local?.z
    if (x === undefined || z === undefined) {
      const pair = lonLatToLocal(landmark.lat, landmark.lon, origin)
      if (x === undefined) x = pair[0]
      if (z === undefined) z = pair[1]
    }
    return {
      id: landmark.id,
      name: landmark.name,
      order: landmark.order,
      chapter: landmark.chapter ?? '',
      type: landmark.type ?? '',
      pilot: Boolean(landmark.pilot),
      x,
      z,
      elevationM: landmark.elevationM ?? landmark.altitude_m ?? 0,
    }
  })
}

/** The bundled seed landmark list (used by WalkWorld, which does not take landmarks as a prop). */
export function grandSitesFromSeed(): GrandSite[] {
  return SEED_LANDMARKS.map((landmark) => ({
    id: landmark.id,
    name: landmark.name,
    order: landmark.order,
    chapter: landmark.chapter ?? '',
    type: landmark.type ?? '',
    pilot: Boolean(landmark.pilot),
    x: landmark.local?.x ?? 0,
    z: landmark.local?.z ?? 0,
    elevationM: landmark.elevationM ?? landmark.altitude_m ?? 0,
  }))
}

/** Fallback sites built from tour stops when the seed list is unavailable. */
export function grandSitesFromStops(stops: TourStop[], centerline: CenterlineRuntime): GrandSite[] {
  return stops.map((stop) => {
    const sample = centerline.sample(stop.distM)
    return {
      id: stop.id,
      name: stop.name,
      order: stop.order,
      chapter: stop.chapter,
      type: stop.type ?? '',
      pilot: stop.id === 'daimiao' || stop.id === 'hongmengong' || stop.id === 'shibapan',
      x: stop.x ?? sample.x,
      z: stop.z ?? sample.z,
      elevationM: stop.elevationM,
    }
  })
}

/** Attach the terrain-adjusted y and the default GLB path to every site. */
export function buildGrandAnchors(sites: GrandSite[], terrain: TerrainData, world: WorldData, corners: TerrainCorners | null): GrandAnchor[] {
  return [...sites]
    .sort((a, b) => a.order - b.order)
    .map((site) => {
      const dem = sampleGrandTerrainHeight(terrain, world, corners, site.x, site.z)
      return {
        id: site.id,
        name: site.name,
        order: site.order,
        chapter: site.chapter,
        type: site.type,
        pilot: site.pilot,
        x: site.x,
        z: site.z,
        y: dem,
        elevationM: site.elevationM,
        demElevationM: dem,
        modelPath: defaultModelPath(site.id, site.pilot),
        focus: null,
        spanM: 100,
      }
    })
}

export interface GrandLayoutInfo {
  glb: string | null
  focus: GrandFocus | null
  spanM: number
}

const layoutCache = new Map<string, Promise<GrandLayoutInfo | null>>()

function parseLayout(raw: unknown): GrandLayoutInfo | null {
  if (raw === null || typeof raw !== 'object') return null
  const doc = raw as {
    glb?: unknown
    defaultCamera?: unknown
    cameras?: unknown
    dimensionsM?: unknown
  }
  const cameras: Array<{ id?: unknown; position?: unknown; target?: unknown; fov?: unknown }> = Array.isArray(doc.cameras) ? (doc.cameras as Array<{ id?: unknown; position?: unknown; target?: unknown; fov?: unknown }>) : []
  const pick = (id: unknown) => cameras.find((camera) => camera.id === id)
  const chosen =
    pick(doc.defaultCamera) ??
    pick('hero') ??
    cameras.find((camera) => Array.isArray(camera.position) && Array.isArray(camera.target)) ??
    null
  let focus: GrandFocus | null = null
  if (chosen && Array.isArray(chosen.position) && Array.isArray(chosen.target)) {
    const p = chosen.position
    const t = chosen.target
    if (p.length >= 3 && t.length >= 3) {
      const px = num(p[0])
      const py = num(p[1])
      const pz = num(p[2])
      const tx = num(t[0])
      const ty = num(t[1])
      const tz = num(t[2])
      if (px !== null && py !== null && pz !== null && tx !== null && ty !== null && tz !== null) {
        focus = { position: [px, py, pz], target: [tx, ty, tz], fov: num(chosen.fov) ?? 45 }
      }
    }
  }
  const dims = (doc.dimensionsM ?? null) as { x?: unknown; z?: unknown } | null
  const dx = dims ? num(dims.x) : null
  const dz = dims ? num(dims.z) : null
  const spanM = Math.max(dx ?? 0, dz ?? 0) > 0 ? Math.max(dx ?? 0, dz ?? 0) : 100
  return { glb: typeof doc.glb === 'string' ? doc.glb : null, focus, spanM }
}

/** Load (and cache) v2/layout/<id>.json: glb path, default camera and footprint span. Never throws. */
export function loadGrandLayout(id: string): Promise<GrandLayoutInfo | null> {
  const cached = layoutCache.get(id)
  if (cached) return cached
  const pending = fetch(asset('v2/layout/' + id + '.json'))
    .then(async (response) => (response.ok ? parseLayout((await response.json()) as unknown) : null))
    .catch(() => null)
  layoutCache.set(id, pending)
  return pending
}

/** Fill modelPath / focus / spanM from each station's layout JSON. Returns new anchor objects. */
export async function hydrateGrandAnchors(anchors: GrandAnchor[]): Promise<GrandAnchor[]> {
  const infos = await Promise.all(anchors.map((anchor) => loadGrandLayout(anchor.id)))
  return anchors.map((anchor, index) => {
    const info = infos[index]
    if (!info) return anchor
    return {
      ...anchor,
      modelPath: info.glb ? info.glb.replace(/^\/+/, '') : anchor.modelPath,
      focus: info.focus ?? anchor.focus,
      spanM: info.spanM > 0 ? info.spanM : anchor.spanM,
    }
  })
}

/** World-space camera pose for focusing a station (layout default camera offset by the anchor). */
export function stationFocusPose(anchor: GrandAnchor): { position: [number, number, number]; target: [number, number, number]; fov: number } {
  if (anchor.focus) {
    return {
      position: [anchor.x + anchor.focus.position[0], anchor.y + anchor.focus.position[1], anchor.z + anchor.focus.position[2]],
      target: [anchor.x + anchor.focus.target[0], anchor.y + anchor.focus.target[1], anchor.z + anchor.focus.target[2]],
      fov: anchor.focus.fov,
    }
  }
  const d = Math.max(140, Math.min(700, anchor.spanM * 1.15 + 40))
  return {
    position: [anchor.x + d * 0.62, anchor.y + d * 0.52, anchor.z + d * 0.82],
    target: [anchor.x, anchor.y + Math.min(30, anchor.spanM * 0.1), anchor.z],
    fov: 42,
  }
}
 
