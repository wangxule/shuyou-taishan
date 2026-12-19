/** 26-station layer: lightweight 3D beacons for every anchor, and one lazily loaded detailed GLB
 * that fades in for the selected / nearest station (never all 26 at once). */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../../lib/asset'
import type { GrandAnchor } from './anchors'

export interface GrandStationStats {
  /** The station currently targeted for detailed display (null when only beacons show). */
  detailId: string | null
  detailState: 'idle' | 'loading' | 'ready' | 'error'
  /** Detailed stations still in the scene (one incoming + one fading out at most). */
  loadedIds: string[]
  /** Successful detailed GLB loads since the layer was created. */
  detailLoads: number
  requests: number
  errors: number
  /** M8 unified layer extras (absent for the legacy detail layer). */
  lod1Loaded?: number
  lod1Total?: number
  lod0Ids?: string[]
  lod0Loading?: number
}

export interface GrandStationLayer {
  group: THREE.Group
  anchors: GrandAnchor[]
  /** Advance beacons + fades. Pass preferredId=undefined to auto-pick the nearest anchor within detailRadius. */
  update(dt: number, cameraPosition: THREE.Vector3, selectedId: string | null, preferredId?: string | null): void
  stats(): GrandStationStats
  dispose(): void
}

export interface GrandStationLayerOptions {
  anchors: GrandAnchor[]
  /** Auto detail radius (m) used when neither selectedId nor preferredId is supplied. */
  detailRadius: number
}

interface MaterialRecord {
  material: THREE.Material & { opacity: number; transparent: boolean }
  baseOpacity: number
  baseTransparent: boolean
}

interface DetailEntry {
  id: string
  root: THREE.Group
  opacity: number
  materials: MaterialRecord[]
  restored: boolean
}

const FADE_IN_SEC = 0.6
const FADE_OUT_SEC = 0.35

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function makeStationGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    glow.addColorStop(0, 'rgba(255, 246, 220, 1)')
    glow.addColorStop(0.2, 'rgba(255, 218, 150, 0.85)')
    glow.addColorStop(0.5, 'rgba(244, 184, 98, 0.24)')
    glow.addColorStop(1, 'rgba(244, 184, 98, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 128, 128)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Dispose a loaded GLB subtree (geometry, materials, embedded textures). */
function disposeDetail(root: THREE.Object3D): void {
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

/** Create the station beacon + detail-LOD layer. */
export function createGrandStationLayer(options: GrandStationLayerOptions): GrandStationLayer {
  const { anchors, detailRadius } = options
  const group = new THREE.Group()
  group.name = 'GrandStations'
  const byId = new Map<string, GrandAnchor>()
  for (const anchor of anchors) byId.set(anchor.id, anchor)
  const anchorVec = new Map<string, THREE.Vector3>()
  for (const anchor of anchors) anchorVec.set(anchor.id, new THREE.Vector3(anchor.x, anchor.y, anchor.z))

  // ── lightweight beacons: one soft glow sprite for every anchor (no geometry, cheap at 24 km) ──
  const glowTexture = makeStationGlowTexture()
  const glowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffe6b4,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
  const sprites = new Map<string, THREE.Sprite>()
  for (const anchor of anchors) {
    const sprite = new THREE.Sprite(glowMaterial)
    sprite.position.set(anchor.x, anchor.y + 16, anchor.z)
    sprite.renderOrder = 5
    sprites.set(anchor.id, sprite)
    group.add(sprite)
  }

  // ── lazy detailed GLB state ──
  const entries = new Map<string, DetailEntry>()
  const loading = new Map<string, AbortController>()
  let desiredId: string | null = null
  let detailLoads = 0
  let requests = 0
  let errors = 0
  let errorId: string | null = null
  let disposed = false
  const loader = new GLTFLoader()
  const tmp = new THREE.Vector3()

  function applyOpacity(entry: DetailEntry): void {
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

  function disposeEntry(entry: DetailEntry): void {
    entries.delete(entry.id)
    entry.root.removeFromParent()
    disposeDetail(entry.root)
  }

  function attach(id: string, root: THREE.Group): void {
    const anchor = byId.get(id)
    if (!anchor) {
      disposeDetail(root)
      return
    }
    root.position.set(anchor.x, anchor.y, anchor.z)
    root.updateMatrixWorld(true)
    const seen = new Set<THREE.Material>()
    const materials: MaterialRecord[] = []
    root.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh || (node as THREE.Line).isLine || (node as THREE.Points).isPoints) {
        mesh.frustumCulled = false
        const material = mesh.material
        const list = Array.isArray(material) ? material : material ? [material] : []
        for (const item of list) {
          if (seen.has(item)) continue
          seen.add(item)
          const withOpacity = item as THREE.Material & { opacity: number; transparent: boolean }
          materials.push({
            material: withOpacity,
            baseOpacity: typeof withOpacity.opacity === 'number' ? withOpacity.opacity : 1,
            baseTransparent: Boolean(withOpacity.transparent),
          })
        }
      }
    })
    const entry: DetailEntry = { id, root, opacity: 0, materials, restored: false }
    entries.set(id, entry)
    group.add(root)
    applyOpacity(entry)
    detailLoads += 1
    errorId = null
  }

  function abortLoadingExcept(keep: string | null): void {
    for (const [id, controller] of [...loading]) {
      if (id === keep) continue
      controller.abort()
      loading.delete(id)
    }
  }

  function startLoad(id: string): void {
    if (entries.has(id) || loading.has(id) || disposed) return
    const anchor = byId.get(id)
    if (!anchor) return
    const controller = new AbortController()
    loading.set(id, controller)
    requests += 1
    errorId = null
    const run = async (): Promise<void> => {
      try {
        const response = await fetch(asset(anchor.modelPath), { signal: controller.signal })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const buffer = await response.arrayBuffer()
        const gltf = await loader.parseAsync(buffer, '')
        if (disposed || controller.signal.aborted) {
          disposeDetail(gltf.scene)
          return
        }
        attach(id, gltf.scene)
      } catch (error) {
        if (controller.signal.aborted || disposed) return
        errors += 1
        errorId = id
        console.warn('[grand] station detail failed:', id, error instanceof Error ? error.message : String(error))
      } finally {
        if (loading.get(id) === controller) loading.delete(id)
      }
    }
    void run()
  }

  function setDesired(next: string | null): void {
    desiredId = next
    abortLoadingExcept(next)
    if (next) startLoad(next)
  }

  function nearestWithin(cameraPosition: THREE.Vector3): string | null {
    let best: string | null = null
    let bestD = detailRadius
    for (const anchor of anchors) {
      const v = anchorVec.get(anchor.id)
      if (!v) continue
      tmp.copy(v)
      const d = tmp.sub(cameraPosition).length()
      if (d < bestD) {
        bestD = d
        best = anchor.id
      }
    }
    return best
  }

  const layer: GrandStationLayer = {
    group,
    anchors,
    update(dt: number, cameraPosition: THREE.Vector3, selectedId: string | null, preferredId?: string | null): void {
      if (disposed) return
      let desired: string | null
      if (selectedId && byId.has(selectedId)) desired = selectedId
      else if (preferredId !== undefined) desired = preferredId && byId.has(preferredId) ? preferredId : null
      else desired = nearestWithin(cameraPosition)
      if (desired !== desiredId) setDesired(desired)

      // Fade entries; the target may still be loading while the previous model fades out.
      for (const entry of [...entries.values()]) {
        const target = entry.id === desiredId ? 1 : 0
        if (target === 1) entry.opacity = clamp01(entry.opacity + dt / FADE_IN_SEC)
        else entry.opacity = clamp01(entry.opacity - dt / FADE_OUT_SEC)
        applyOpacity(entry)
        if (target === 0 && entry.opacity <= 0) disposeEntry(entry)
      }

      // Beacons: scale the glow with distance (roughly constant screen size) and hide it under the detail.
      for (const anchor of anchors) {
        const v = anchorVec.get(anchor.id)
        const sprite = sprites.get(anchor.id)
        if (!v || !sprite) continue
        const entry = entries.get(anchor.id)
        const detailed = Boolean(entry && entry.opacity > 0.35)
        const d = tmp.copy(v).sub(cameraPosition).length()
        sprite.visible = !detailed
        if (!detailed) {
          const size = Math.max(3, Math.min(150, d * 0.015))
          sprite.scale.set(size, size, 1)
        }
      }
    },
    stats(): GrandStationStats {
      let state: GrandStationStats['detailState'] = 'idle'
      if (desiredId) {
        const entry = entries.get(desiredId)
        if (entry && entry.opacity > 0.05) state = 'ready'
        else if (loading.has(desiredId)) state = 'loading'
        else if (errorId === desiredId) state = 'error'
        else state = 'loading'
      }
      return {
        detailId: desiredId,
        detailState: state,
        loadedIds: [...entries.keys()],
        detailLoads,
        requests,
        errors,
      }
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      for (const controller of loading.values()) controller.abort()
      loading.clear()
      for (const entry of [...entries.values()]) disposeEntry(entry)
      glowTexture.dispose()
      glowMaterial.dispose()
      group.removeFromParent()
      group.clear()
    },
  }
  return layer
}
