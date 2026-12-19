/** M8 unified site layer: all 26 world LOD1 proxies loaded up-front + nearby/selected cleaned LOD0 with crossfade. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../../lib/asset'
import type { GrandAnchor } from '../grand/anchors'
import type { GrandStationLayer, GrandStationStats } from '../grand/stations'

export interface UnifiedSiteLayerOptions {
  anchors: GrandAnchor[]
  /** Anchors closer than this (3D, metres) get their LOD0 loaded. */
  lod0Radius?: number
  /** Max simultaneous LOD0 targets (selected/forced station always included). */
  maxLod0?: number
  /** Parallel LOD1 fetches at start. */
  lod1Concurrency?: number
  /** M8 fallback: hide LOD1 proxies closer than this to the camera (walk chase camera avoids bright ground pads). 0 = off. */
  lod1NearHideRadius?: number
}

interface MaterialRecord {
  material: THREE.Material & { opacity: number; transparent: boolean }
  baseOpacity: number
  baseTransparent: boolean
}

interface FadeEntry {
  id: string
  root: THREE.Object3D
  materials: MaterialRecord[]
  opacity: number
  target: number
  restored: boolean
}

export interface UnifiedSiteStats extends GrandStationStats {
  lod1Loaded: number
  lod1Total: number
  lod0Ids: string[]
  lod0Loading: number
}

const FADE_IN_SEC = 0.55
const FADE_OUT_SEC = 0.35
const LOD1_FADE_SEC = 0.4

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function disposeRoot(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>()
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    const material = mesh.material
    const list = Array.isArray(material) ? material : material ? [material] : []
    for (const item of list) {
      for (const value of Object.values(item)) {
        if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture)
      }
      item.dispose()
    }
  })
  for (const texture of textures) texture.dispose()
}

function collectMaterials(root: THREE.Object3D): MaterialRecord[] {
  const seen = new Set<THREE.Material>()
  const records: MaterialRecord[] = []
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.frustumCulled = false
    const material = mesh.material
    const list = Array.isArray(material) ? material : material ? [material] : []
    for (const item of list) {
      if (seen.has(item)) continue
      seen.add(item)
      const withOpacity = item as THREE.Material & { opacity: number; transparent: boolean }
      records.push({
        material: withOpacity,
        baseOpacity: typeof withOpacity.opacity === 'number' ? withOpacity.opacity : 1,
        baseTransparent: Boolean(withOpacity.transparent),
      })
    }
  })
  return records
}

function applyFade(entry: FadeEntry): void {
  const t = entry.opacity
  if (t >= 0.999) {
    if (!entry.restored) {
      for (const record of entry.materials) {
        record.material.opacity = record.baseOpacity
        record.material.transparent = record.baseTransparent
      }
      entry.restored = true
    }
    entry.root.visible = true
    return
  }
  entry.restored = false
  entry.root.visible = t > 0.001
  for (const record of entry.materials) {
    record.material.transparent = true
    record.material.opacity = record.baseOpacity * t
  }
}

/** LOD1 (all 26) + LOD0 (near/selected) layer. Implements the GrandStationLayer contract consumed by stage/GrandWorld. */
export function createUnifiedSiteLayer(options: UnifiedSiteLayerOptions): GrandStationLayer & { stats(): UnifiedSiteStats } {
  const { anchors } = options
  const lod0Radius = options.lod0Radius ?? 700
  const maxLod0 = Math.max(1, options.maxLod0 ?? 3)
  const lod1Concurrency = Math.max(1, options.lod1Concurrency ?? 6)
  const lod1NearHideRadius = Math.max(0, options.lod1NearHideRadius ?? 0)
  const group = new THREE.Group()
  group.name = 'UnifiedSites'
  const byId = new Map<string, GrandAnchor>()
  for (const anchor of anchors) byId.set(anchor.id, anchor)
  const anchorVec = new Map<string, THREE.Vector3>()
  for (const anchor of anchors) anchorVec.set(anchor.id, new THREE.Vector3(anchor.x, anchor.y, anchor.z))

  const loader = new GLTFLoader()
  let disposed = false
  let requests = 0
  let errors = 0
  let lod0Loads = 0

  const fetchBuffer = (path: string): Promise<ArrayBuffer> =>
    fetch(asset(path)).then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status)
      return response.arrayBuffer()
    })

  // ── LOD1: all 26 world proxies, loaded in a small worker pool ──
  const lod1 = new Map<string, FadeEntry | { state: 'loading' } | { state: 'error' }>()
  const lod1Queue: string[] = []
  let activeLod1 = 0
  let lod1Loaded = 0
  let lod1Total = 0
  for (const anchor of anchors) {
    if (anchor.lod1Path) {
      lod1Total += 1
      lod1Queue.push(anchor.id)
    }
  }

  const pumpLod1 = () => {
    while (activeLod1 < lod1Concurrency && lod1Queue.length > 0 && !disposed) {
      const id = lod1Queue.shift() as string
      const anchor = byId.get(id)
      if (!anchor || !anchor.lod1Path) continue
      activeLod1 += 1
      requests += 1
      lod1.set(id, { state: 'loading' })
      void fetchBuffer(anchor.lod1Path)
        .then((buffer) => loader.parseAsync(buffer, ''))
        .then((gltf) => {
          if (disposed) {
            disposeRoot(gltf.scene)
            return
          }
          const root = gltf.scene
          group.add(root)
          const entry: FadeEntry = {
            id,
            root,
            materials: collectMaterials(root),
            opacity: 1,
            target: 1,
            restored: true,
          }
          lod1.set(id, entry)
          lod1Loaded += 1
        })
        .catch((error: unknown) => {
          if (!disposed) {
            errors += 1
            lod1.set(id, { state: 'error' })
            console.warn('[unified] LOD1 failed:', id, error instanceof Error ? error.message : String(error))
          }
        })
        .finally(() => {
          activeLod1 -= 1
          pumpLod1()
        })
    }
  }

  // ── LOD0: cleaned core, loaded for nearby / selected stations only ──
  const lod0 = new Map<string, FadeEntry>()
  const lod0Loading = new Map<string, true>()
  const wanted = new Set<string>()
  let primaryId: string | null = null
  let lod0State: GrandStationStats['detailState'] = 'idle'

  const startLod0 = (id: string) => {
    const anchor = byId.get(id)
    if (!anchor || !anchor.lod0Path || lod0.has(id) || lod0Loading.has(id) || disposed) return
    lod0Loading.set(id, true)
    requests += 1
    fetch(asset(anchor.lod0Path))
      .then(async (response) => {
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const buffer = await response.arrayBuffer()
        return loader.parseAsync(buffer, '')
      })
      .then((gltf) => {
        if (disposed || !wanted.has(id)) {
          disposeRoot(gltf.scene)
          return
        }
        const root = gltf.scene
        group.add(root)
        const entry: FadeEntry = { id, root, materials: collectMaterials(root), opacity: 0, target: 1, restored: false }
        lod0.set(id, entry)
        applyFade(entry)
        lod0Loads += 1
      })
      .catch((error: unknown) => {
        if (disposed) return
        errors += 1
        console.warn('[unified] LOD0 failed:', id, error instanceof Error ? error.message : String(error))
      })
      .finally(() => {
        lod0Loading.delete(id)
      })
  }

  // NOTE: in-flight LOD0 loads are intentionally not aborted on target change; their result is
  // discarded if they are no longer wanted (avoids browser ERR_CONNECTION_RESET console noise).
  const dropLod0 = (id: string) => {
    if (lod0Loading.has(id)) {
      // keep the fetch alive; when it resolves `wanted.has(id)` is false → it disposes itself
    }
  }


  pumpLod1()

  const stats = (): UnifiedSiteStats => {
    const lod0Ids = [...lod0.keys()]
    return {
      detailId: primaryId,
      detailState: lod0State,
      loadedIds: lod0Ids,
      detailLoads: lod0Loads,
      requests,
      errors,
      lod1Loaded,
      lod1Total,
      lod0Ids,
      lod0Loading: lod0Loading.size,
    }
  }

  const layer: GrandStationLayer & { stats(): UnifiedSiteStats } = {
    group,
    anchors,
    update(dt: number, cameraPosition: THREE.Vector3, selectedId: string | null, preferredId?: string | null): void {
      if (disposed) return
      const rawForced = selectedId && byId.has(selectedId) ? selectedId : preferredId && byId.has(preferredId) ? preferredId : null
      // Alias stops (shengxianfang/nantianmen → shibapan, yitianmen → hongmengong) have no own GLB;
      // selecting one focuses the owner zone's LOD0 instead.
      let forced: string | null = rawForced ? byId.get(rawForced)?.aliasOf ?? rawForced : null
      if (forced && !byId.get(forced)?.lod0Path) forced = null
      // Choose LOD0 targets: forced station first, then nearest anchors within lod0Radius.
      const nextWanted = new Set<string>()
      if (forced) nextWanted.add(forced)
      const candidates: Array<{ id: string; d: number }> = []
      for (const anchor of anchors) {
        if (nextWanted.has(anchor.id)) continue
        if (!anchor.lod0Path || anchor.aliasOf) continue
        const d = anchorVec.get(anchor.id)!.distanceTo(cameraPosition)
        if (d <= lod0Radius) candidates.push({ id: anchor.id, d })
      }
      candidates.sort((a, b) => a.d - b.d)
      for (const candidate of candidates) {
        if (nextWanted.size >= maxLod0) break
        nextWanted.add(candidate.id)
      }
      for (const id of nextWanted) if (!wanted.has(id)) startLod0(id)
      for (const id of [...wanted]) {
        if (!nextWanted.has(id)) {
          dropLod0(id)
          if (!lod0.has(id)) wanted.delete(id)
        }
      }
      wanted.clear()
      for (const id of nextWanted) wanted.add(id)

      // Fade LOD0 entries in/out; dispose once faded out.
      for (const [id, entry] of [...lod0]) {
        const target = wanted.has(id) ? 1 : 0
        entry.target = target
        if (target === 1) entry.opacity = clamp01(entry.opacity + dt / FADE_IN_SEC)
        else entry.opacity = clamp01(entry.opacity - dt / FADE_OUT_SEC)
        applyFade(entry)
        if (target === 0 && entry.opacity <= 0) {
          lod0.delete(id)
          entry.root.removeFromParent()
          disposeRoot(entry.root)
        }
      }

      // Crossfade: hide each LOD1 while its LOD0 is visible; bring it back when LOD0 leaves.
      for (const anchor of anchors) {
        const entry = lod1.get(anchor.id)
        if (!entry || !('root' in entry)) continue
        const detailed = lod0.get(anchor.id)
        const nearHidden = lod1NearHideRadius > 0 && anchorVec.get(anchor.id)!.distanceTo(cameraPosition) < lod1NearHideRadius
        const target = (detailed && detailed.opacity > 0.25) || nearHidden ? 0 : 1
        entry.target = target
        if (target === 0) entry.opacity = clamp01(entry.opacity - dt / LOD1_FADE_SEC)
        else entry.opacity = clamp01(entry.opacity + dt / LOD1_FADE_SEC)
        applyFade(entry)
      }

      // Stats summary for QA / datasets.
      // Prefer the id the caller actually selected (alias stops report their own id; lod0Ids shows the owner).
      primaryId = rawForced ?? forced ?? [...lod0.values()].sort((a, b) => b.opacity - a.opacity)[0]?.id ?? null
      if (wanted.size === 0) lod0State = 'idle'
      else if (lod0Loading.size > 0 && lod0.size === 0) lod0State = 'loading'
      else if (lod0.size > 0) lod0State = 'ready'
      else lod0State = 'loading'
    },
    stats,
    dispose(): void {
      if (disposed) return
      disposed = true
      lod0Loading.clear()
      for (const entry of lod1.values()) if ('root' in entry) { entry.root.removeFromParent(); disposeRoot(entry.root) }
      lod1.clear()
      for (const entry of lod0.values()) { entry.root.removeFromParent(); disposeRoot(entry.root) }
      lod0.clear()
      wanted.clear()
      group.removeFromParent()
      group.clear()
    },
  }
  return layer
}
 
 
 
