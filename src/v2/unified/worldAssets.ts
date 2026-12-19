/** M8 unified-world data: read public/v2/world/manifest.json (+ world-placement.json) and build placement-based anchors. */
import { asset } from '../../lib/asset'
import type { TerrainBlendRule } from '../grand/terrain'
import { grandSitesFromSeed, loadGrandLayout, localOffsetToWorld, type GrandAnchor, type GrandFocus } from '../grand/anchors'

type Rec = Record<string, unknown>

function rec(value: unknown): Rec | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null
}
function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}
function vec3(value: unknown): [number, number, number] | null {
  if (Array.isArray(value) && value.length >= 3) {
    const x = num(value[0])
    const y = num(value[1])
    const z = num(value[2])
    if (x !== null && y !== null && z !== null) return [x, y, z]
  }
  const r = rec(value)
  if (r) {
    const x = num(r.x)
    const y = num(r.y)
    const z = num(r.z)
    if (x !== null && y !== null && z !== null) return [x, y, z]
  }
  return null
}

export interface UnifiedLodRef {
  path: string
  triangles: number | null
  bytes: number | null
}

export interface UnifiedBounds {
  center: [number, number, number]
  radiusM: number
  min: [number, number, number] | null
  max: [number, number, number] | null
}

export interface UnifiedWorldPose {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

export interface UnifiedStopRecord {
  id: string
  order: number
  name: string
  chapter: string
  type: string
  pilot: boolean | null
  x: number | null
  z: number | null
  baseElevationM: number | null
  yawDeg: number
  lod0: UnifiedLodRef | null
  lod1: UnifiedLodRef | null
  bounds: UnifiedBounds | null
  focus: UnifiedWorldPose | null
  labelAnchor: [number, number, number] | null
  aliasOf: string | null
}

export interface UnifiedManifest {
  schemaVersion: string
  trailPath: string | null
  trailTriangles: number | null
  stops: UnifiedStopRecord[]
}

export interface UnifiedWorldAssets {
  manifest: UnifiedManifest
  anchors: GrandAnchor[]
  trailPath: string | null
  /** M8 terrain blend hints (terrain-anchors.json): smooth the rendered DEM toward each anchor base. */
  terrainAnchors: TerrainAnchorHint[]
  /** M10: blend rule from terrain-anchors.json top-level `blendRule` ('nearest' | 'mean', default 'mean'). */
  blendRule: TerrainBlendRule
}

export interface TerrainAnchorHint {
  id: string
  x: number
  z: number
  baseElevationM: number
  demAtAnchorM: number | null
  radiusHintM: number
}

function resolvePath(path: string, assetBase: string): string {
  const clean = path.replace(/^\/+/, '')
  if (clean.startsWith('v2/') || clean.startsWith('media/')) return clean
  if (assetBase) return (assetBase.replace(/^\/+/, '').replace(/\/+$/, '') + '/' + clean).replace(/^v2\/v2\//, 'v2/')
  // Placement-style `world/<id>.lod0.glb` → public/v2/world/<id>.lod0.glb; bare file → v2/world/.
  if (clean.startsWith('world/')) return 'v2/' + clean
  return 'v2/world/' + clean
}

function parseLodRef(value: unknown, assetBase: string): UnifiedLodRef | null {
  if (typeof value === 'string') return { path: resolvePath(value, assetBase), triangles: null, bytes: null }
  const r = rec(value)
  if (!r) return null
  const path = str(r.path) ?? str(r.file) ?? str(r.url) ?? str(r.glb)
  if (!path) return null
  return {
    path: resolvePath(path, assetBase),
    triangles: num(r.triangles) ?? num(r.tris) ?? null,
    bytes: num(r.bytes) ?? num(r.size) ?? null,
  }
}

function parseBounds(stop: Rec): UnifiedBounds | null {
  const b = rec(stop.bounds) ?? rec(stop.bboxWorld) ?? rec(stop.bbox) ?? rec(stop.aabb)
  let center = vec3(stop.center) ?? vec3(stop.centre) ?? (b ? vec3(b.center) ?? vec3(b.centre) : null)
  let radius = num(stop.radiusM) ?? num(stop.radius)
  let min: [number, number, number] | null = b ? vec3(b.min) : null
  let max: [number, number, number] | null = b ? vec3(b.max) : null
  if (b) {
    radius = radius ?? num(b.radiusM) ?? num(b.radius) ?? num(b.r)
    center = center ?? vec3(b.center) ?? vec3(b.centre)
  }
  if (!center && min && max) center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  if (radius === null && min && max) radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2
  if (!center && radius === null) return null
  if (!center) center = [0, 0, 0]
  return { center, radiusM: radius ?? 80, min, max }
}

function parsePose(value: unknown): UnifiedWorldPose | null {
  const r = rec(value)
  if (!r) return null
  const position = vec3(r.position) ?? vec3(r.pos) ?? vec3(r.camera)
  const target = vec3(r.target) ?? vec3(r.lookAt) ?? vec3(r.look_at)
  if (!position || !target) return null
  return { position, target, fov: num(r.fov) ?? num(r.fovDeg) ?? 45 }
}

function stopsArray(raw: unknown): Rec[] {
  const r = rec(raw)
  const stops = r?.stops
  if (Array.isArray(stops)) return stops.map((item) => rec(item)).filter((item): item is Rec => item !== null)
  const map = rec(stops)
  if (map) return Object.entries(map).map(([id, value]) => ({ id, ...(rec(value) ?? {}) }))
  return []
}

/** Tolerantly normalise the world-builder manifest. */
export function parseUnifiedManifest(raw: unknown): UnifiedManifest | null {
  const top = rec(raw)
  if (!top) return null
  const assetBase = str(top.assetBase) ?? ''
  const trailRec = rec(top.trail) ?? rec(top.trailMesh)
  const trailPathRaw = typeof top.trail === 'string' ? top.trail : trailRec ? (str(trailRec.path) ?? str(trailRec.file)) : null
  const trailPath = trailPathRaw ? resolvePath(trailPathRaw, assetBase) : null
  const trailTriangles = trailRec ? num(trailRec.triangles) ?? num(trailRec.tris) ?? null : null
  const stops: UnifiedStopRecord[] = []
  for (const s of stopsArray(top)) {
    const id = str(s.id)
    if (!id) continue
    const anchorRec = rec(s.anchor)
    const lod = rec(s.lod) ?? rec(s.lods)
    const lod0Raw = s.lod0 ?? s.lod0Path ?? (lod ? lod.lod0 ?? lod['0'] ?? lod.near : null)
    const lod1Raw = s.lod1 ?? s.lod1Path ?? (lod ? lod.lod1 ?? lod['1'] ?? lod.far : null)
    const bounds = parseBounds(s)
    const label = vec3(s.labelAnchor) ?? vec3(s.label)
    stops.push({
      id,
      order: num(s.order) ?? num(anchorRec?.order) ?? stops.length + 1,
      name: str(s.name) ?? str(anchorRec?.name) ?? id,
      chapter: str(s.chapter) ?? '',
      type: str(s.type) ?? '',
      pilot: typeof s.pilot === 'boolean' ? s.pilot : null,
      x: num(anchorRec?.x) ?? num(s.x),
      z: num(anchorRec?.z) ?? num(s.z),
      baseElevationM: num(anchorRec?.baseElevationM) ?? num(anchorRec?.baseElevation) ?? num(anchorRec?.base) ?? num(s.baseElevationM),
      yawDeg: num(anchorRec?.yawDeg) ?? num(anchorRec?.yaw) ?? num(s.yawDeg) ?? 0,
      lod0: parseLodRef(lod0Raw, assetBase),
      lod1: parseLodRef(lod1Raw, assetBase),
      bounds,
      focus: parsePose(s.focus) ?? parsePose(s.camera) ?? parsePose(s.cameraAnchor) ?? parsePose(s.focusWorld),
      labelAnchor: label,
      aliasOf: str(s.aliasOf),
    })
  }
  stops.sort((a, b) => a.order - b.order)
  return { schemaVersion: str(top.schemaVersion) ?? '', trailPath, trailTriangles, stops }
}

export interface PlacementAnchor { x: number | null; z: number | null; baseElevationM: number | null; yawDeg: number }

/** Read data/v2/world-placement.json (stops keyed by id or array) → per-id anchor fields. */
export function parseWorldPlacement(raw: unknown): Map<string, PlacementAnchor> {
  const out = new Map<string, PlacementAnchor>()
  for (const s of stopsArray(raw)) {
    const id = str(s.id)
    if (!id) continue
    const a = rec(s.anchor)
    out.set(id, {
      x: num(a?.x) ?? num(s.x),
      z: num(a?.z) ?? num(s.z),
      baseElevationM: num(a?.baseElevationM) ?? num(a?.baseElevation) ?? num(s.baseElevationM),
      yawDeg: num(a?.yawDeg) ?? num(s.yawDeg) ?? 0,
    })
  }
  return out
}

/** Build placement-based anchors from the manifest (placement fills any missing anchor field; seed fills taxonomy). */
export async function buildUnifiedAnchors(manifest: UnifiedManifest, placement: Map<string, PlacementAnchor>): Promise<GrandAnchor[]> {
  const seed = new Map(grandSitesFromSeed().map((site) => [site.id, site]))
  const anchors: GrandAnchor[] = []
  for (const stop of manifest.stops) {
    const seedSite = seed.get(stop.id)
    const pl = placement.get(stop.id)
    const x = stop.x ?? pl?.x ?? seedSite?.x
    const z = stop.z ?? pl?.z ?? seedSite?.z
    if (x === undefined || z === undefined) {
      console.warn('[unified] stop without anchor, skipped:', stop.id)
      continue
    }
    const base = stop.baseElevationM ?? pl?.baseElevationM ?? seedSite?.elevationM ?? 0
    const yaw = stop.yawDeg || pl?.yawDeg || 0
    const anchor: GrandAnchor = {
      id: stop.id,
      name: stop.name || seedSite?.name || stop.id,
      order: stop.order,
      chapter: stop.chapter || seedSite?.chapter || '',
      type: stop.type || seedSite?.type || '',
      pilot: stop.pilot ?? seedSite?.pilot ?? false,
      x,
      z,
      y: base,
      elevationM: seedSite?.elevationM ?? Math.round(base),
      demElevationM: base,
      modelPath: stop.lod0?.path ?? '',
      focus: null,
      spanM: stop.bounds ? Math.max(40, stop.bounds.radiusM * 2) : 100,
      yawDeg: yaw,
      lod0Path: stop.lod0?.path ?? null,
      lod1Path: stop.lod1?.path ?? null,
      worldBounds: stop.bounds,
      labelAnchor: stop.labelAnchor,
      aliasOf: stop.aliasOf ?? null,
    }
    let worldPose = stop.focus
    if (!worldPose) {
      // Derive from the layout default camera: rotate the local offset by yaw and add the base anchor.
      const info = await loadGrandLayout(stop.id)
      if (info?.focus) {
        const p = localOffsetToWorld(info.focus.position, yaw)
        const t = localOffsetToWorld(info.focus.target, yaw)
        worldPose = { position: [x + p[0], base + p[1], z + p[2]], target: [x + t[0], base + t[1], z + t[2]], fov: info.focus.fov }
      }
    }
    if (worldPose) {
      const focus: GrandFocus = {
        position: [worldPose.position[0] - x, worldPose.position[1] - base, worldPose.position[2] - z],
        target: [worldPose.target[0] - x, worldPose.target[1] - base, worldPose.target[2] - z],
        fov: worldPose.fov,
      }
      anchor.focus = focus
    }
    if (!anchor.labelAnchor) {
      const top = stop.bounds?.max ? stop.bounds.max[1] : base + 20
      anchor.labelAnchor = [x, Math.min(Math.max(top + 8, base + 16), base + 70), z]
    }
    anchors.push(anchor)
  }
  anchors.sort((a, b) => a.order - b.order)
  return anchors
}

let assetsPromise: Promise<UnifiedWorldAssets | null> | null = null

/** Fetch manifest + placement once (cached). Returns null when the manifest is not available → callers use legacy anchors. */
export function loadUnifiedWorldAssets(): Promise<UnifiedWorldAssets | null> {
  if (assetsPromise) return assetsPromise
  assetsPromise = (async () => {
    try {
      const [manifestResponse, placementResponse, hintsResponse] = await Promise.all([
        fetch(asset('v2/world/manifest.json'), { cache: 'no-store' }),
        fetch(asset('v2/data/world-placement.json'), { cache: 'no-store' }).catch(() => null),
        fetch(asset('v2/world/terrain-anchors.json'), { cache: 'no-store' }).catch(() => null),
      ])
      if (!manifestResponse.ok) {
        console.warn('[unified] manifest HTTP ' + manifestResponse.status + ' → legacy anchors')
        return null
      }
      const manifest = parseUnifiedManifest(await manifestResponse.json())
      if (!manifest || manifest.stops.length === 0) {
        console.warn('[unified] manifest empty → legacy anchors')
        return null
      }
      const placement = placementResponse && placementResponse.ok ? parseWorldPlacement(await placementResponse.json()) : new Map<string, PlacementAnchor>()
      const anchors = await buildUnifiedAnchors(manifest, placement)
      if (anchors.length === 0) return null
      if (anchors.length < 26) console.warn('[unified] manifest has ' + anchors.length + '/26 stops')
      const terrainAnchors: TerrainAnchorHint[] = []
      let blendRule: TerrainBlendRule = 'mean'
      if (hintsResponse && hintsResponse.ok) {
        try {
          const hintsRaw = (await hintsResponse.json()) as { anchors?: unknown; blendRule?: unknown }
          if (hintsRaw.blendRule === 'nearest') blendRule = 'nearest'
          if (Array.isArray(hintsRaw.anchors)) {
            for (const item of hintsRaw.anchors) {
              const r = rec(item)
              if (!r) continue
              const x = num(r.x)
              const z = num(r.z)
              const base = num(r.baseElevationM)
              if (x === null || z === null || base === null) continue
              terrainAnchors.push({
                id: typeof r.id === 'string' ? r.id : '',
                x,
                z,
                baseElevationM: base,
                demAtAnchorM: num(r.demAtAnchorM),
                radiusHintM: Math.max(1, Math.min(400, num(r.radiusHintM) ?? 60)),
              })
            }
          }
        } catch {
          // blend hints are optional
        }
      }
      return { manifest, anchors, trailPath: manifest.trailPath, terrainAnchors, blendRule }
    } catch (error) {
      console.warn('[unified] assets unavailable → legacy anchors:', error instanceof Error ? error.message : String(error))
      return null
    }
  })()
  return assetsPromise
}
 
 
 
 
 
