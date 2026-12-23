/**
 * B3/B4 LayerLoader adapters: visual (glb / glb-set), collision (collider-proxy-v1) and
 * navigation (nav-cell-v1 — implemented in the engine-free navigationLoader.ts and
 * re-exported here so routeRuntime imports every loader from one module).
 *
 * These closures only own resources + fetch/decode/dispose; scheduling, retry, abort,
 * budgets and gate order stay in WorldStreamer (src/world/worldStreamer.ts).
 * Visual loading uses Babylon AssetContainer so eviction disposes meshes, materials,
 * textures, skeletons and animation groups together (plan I-01).
 */
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import type { AssetContainer } from '@babylonjs/core/assetContainer.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/loaders/glTF/2.0'
import type { LayerLoadInput, LayerLoader, ResolvedWorldLayerRecord } from './worldStreamer'
import type { WorldCell, WorldRoute } from './worldContract'
import { loadCollisionCell } from './collisionLoader'
import type { CollisionCellInstance } from './physicsWorld'

function abortError(): Error {
  const err = new Error('layer load aborted')
  err.name = 'AbortError'
  return err
}

export interface VisualLayerResource {
  cellId: string
  containers: AssetContainer[]
  meshes: AbstractMesh[]
  triangles: number
  bytes: number
  records: number
}

export interface VisualLayerLoaderOptions {
  /** stairs/full v4 GLBs reference shared textures via `../textures/...`; resolve against page URL. */
  resolvePageRelativeUrls?: boolean
  /** Per-attempt progress sink (loaded bytes, total layer bytes). */
  onProgress?: (cellId: string, loaded: number, total: number) => void
}

function isAbortError(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { name?: unknown }).name === 'AbortError'
}

export function createVisualLayerLoader(scene: Scene, options: VisualLayerLoaderOptions = {}): LayerLoader<VisualLayerResource> {
  return {
    async load(input) {
      const { cell, records, signal } = input
      if (signal.aborted) throw abortError()
      const total = records.reduce((sum, r) => sum + (Number(r.bytes) || 0), 0) || 1
      const containers: AssetContainer[] = []
      const meshes: AbstractMesh[] = []
      let triangles = 0
      let before = 0
      try {
        for (const record of records) {
          if (signal.aborted) throw abortError()
          const url = record.resolvedUrl || record.url
          const recordBytes = Number(record.bytes) || 0
          // W46: a merged static cell chunk is a .gltf whose shared textures/ resolve relative to the
          // gltf's own directory → pluginExtension '.gltf' and NO page-relative URL preprocess (that
          // preprocess would turn 'textures/x.png' into root/textures → 404).
          const mergedRecord = (record as { merged?: unknown }).merged === true
            || (input.cell.layers.visual as { merged?: unknown } | null)?.merged === true
          // W46 pilot: merged records can be .gltf (shared textures/) OR embedded .glb — pick by URL.
          const mergedExt = mergedRecord && /\.gltf(?:[?#]|$)/.test(url) ? '.gltf' : '.glb'
          const container = await LoadAssetContainerAsync(url, scene, {
            pluginExtension: mergedExt,
            onProgress: (ev: { loaded: number; total: number }) => {
              const part = ev.total > 0 ? recordBytes * Math.min(1, ev.loaded / ev.total) : 0
              input.onProgress(before + part, total)
              options.onProgress?.(cell.id, before + part, total)
            },
            ...(!mergedRecord && options.resolvePageRelativeUrls
              ? { pluginOptions: { gltf: { preprocessUrlAsync: async (u: string) => new URL(u, document.baseURI).href } } }
              : {}),
          })
          if (signal.aborted) { try { container.dispose() } catch { /* ignore */ } throw abortError() }
          container.addAllToScene()
          containers.push(container)
          for (const mesh of container.meshes) {
            if (!mesh || typeof mesh.getTotalIndices !== 'function') continue
            mesh.isPickable = false
            mesh.receiveShadows = true
            mesh.computeWorldMatrix(true)
            triangles += Math.floor(mesh.getTotalIndices() / 3)
            meshes.push(mesh)
          }
          before += recordBytes
          input.onProgress(before, total)
          options.onProgress?.(cell.id, before, total)
        }
        if (signal.aborted) throw abortError()
        return { cellId: cell.id, containers, meshes, triangles, bytes: total, records: records.length }
      } catch (error) {
        for (const c of containers.reverse()) { try { c.dispose() } catch { /* best-effort partial cleanup */ } }
        if (signal.aborted) throw abortError()
        if (isAbortError(error)) throw error
        throw error
      }
    },
    validate(resource, input) {
      if (resource.containers.length !== input.records.length) throw new Error('visual container count mismatch')
      if (!resource.meshes.length) throw new Error('visual layer loaded no meshes')
    },
    dispose(resource) {
      for (const container of resource.containers) container.dispose()
      resource.containers.length = 0
      resource.meshes.length = 0
    },
  }
}

export interface CollisionLayerLoaderOptions {
  /** Verify fetched bytes + sha256 against the manifest record (B3 AC-12). */
  verifyRecord?: boolean
}

export function createCollisionLayerLoader(scene: Scene, db: { route(id: string): WorldRoute }, options: CollisionLayerLoaderOptions = {}): LayerLoader<CollisionCellInstance> {
  return {
    async load(input) {
      if (input.signal.aborted) throw abortError()
      const route = db.route(input.cell.routeId)
      const instance = await loadCollisionCell(scene, input.cell as unknown as WorldCell, route, {
        signal: input.signal,
        verifyRecord: options.verifyRecord !== false,
      })
      if (input.signal.aborted) { instance.dispose(); throw abortError() }
      return instance
    },
    validate(resource, input) {
      if (resource.cellId !== input.cell.id) throw new Error('collision instance cellId mismatch')
    },
    dispose(resource) {
      resource.dispose()
    },
  }
}


// ===========================================================================
// W39 (task-156) optional layer loaders: gameplay / audio / hlod.
// They implement the same LayerLoader protocol as visual/collision/navigation; the
// WorldStreamer keeps owning scheduling, retries, abort, budgets and gate order.
//   - gameplay: fetch + schema/cellId check of the cell-gameplay-v1 node index (small JSON).
//   - audio:    fetch + schema/cellId check of the cell-audio-v1 plan (music/ambience/guide refs).
//   - hlod:     load 1..N GLB records (cell massing ribbon + ready landmark HLODs) into the scene,
//               HIDDEN by default; verify loaded triangles == manifest triangles; expose the
//               loaded count + setHlodVisible() so the far-view massing can be shown on demand.
//               hlod never gates the streamer (requiredLayers does not include hlod).
// Debug hook: globalThis.__w39LayerRuntime.snapshot()/setHlodVisible() (used by the W39 e2e).
// ===========================================================================

async function sha256Hex(buf: ArrayBuffer): Promise<string | null> {
  const subtle = (globalThis as unknown as { crypto?: { subtle?: { digest: (alg: string, data: ArrayBuffer) => Promise<ArrayBuffer> } } }).crypto?.subtle
  if (!subtle || typeof subtle.digest !== 'function') return null
  try {
    const d = await subtle.digest('SHA-256', buf)
    return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch { return null }
}

async function fetchW39Json(input: LayerLoadInput, record: ResolvedWorldLayerRecord): Promise<Record<string, unknown>> {
  const res = await fetch(record.resolvedUrl || record.url, { signal: input.signal })
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + record.url)
  const buf = await res.arrayBuffer()
  if (typeof record.bytes === 'number' && buf.byteLength !== record.bytes) throw new Error('layer record bytes ' + buf.byteLength + ' != ' + record.bytes + ' (' + record.url + ')')
  if (typeof record.sha256 === 'string') {
    const got = await sha256Hex(buf)
    if (got && !got.startsWith(record.sha256)) throw new Error('layer record sha256 mismatch (' + record.url + ')')
  }
  return JSON.parse(new TextDecoder().decode(buf)) as Record<string, unknown>
}

export interface GameplayLayerResource { cellId: string; doc: Record<string, unknown>; nodes: number }
export interface AudioLayerResource { cellId: string; doc: Record<string, unknown>; musicSection: string; guideStations: number }
export interface HlodLayerResource {
  cellId: string; routeId: string; containers: AssetContainer[]; meshes: AbstractMesh[];
  triangles: number; ribbonTriangles: number; landmarkTriangles: number; records: number; bytes: number; loadMs: number;
}

interface W39RecordedHlod { cellId: string; routeId: string; triangles: number; ribbonTriangles: number; landmarkTriangles: number; meshes: number; records: number; bytes: number; loadMs: number }
const w39State = {
  hlod: new Map<string, W39RecordedHlod>(),
  hlodMeshes: new Map<string, AbstractMesh[]>(),
  gameplay: new Map<string, { cellId: string; nodes: number }>(),
  audio: new Map<string, { cellId: string; musicSection: string; guideStations: number }>(),
  hlodVisible: false,
  hlodCellVisible: new Set<string>(),
}

/** W42: emitted on WorldStreamer layer.ready / layer.dispose so a runtime consumer can use loaded docs. */
export interface W39LayerEvent {
  type: 'layer.ready' | 'layer.dispose'
  layer: 'gameplay' | 'audio' | 'hlod'
  cellId: string
  routeId?: string
  doc?: Record<string, unknown>
  info?: Record<string, unknown>
}
const w39LayerListeners = new Set<(ev: W39LayerEvent) => void>()
export function onW39LayerEvent(cb: (ev: W39LayerEvent) => void): () => void {
  w39LayerListeners.add(cb)
  return () => { w39LayerListeners.delete(cb) }
}
function emitW39LayerEvent(ev: W39LayerEvent): void {
  for (const cb of [...w39LayerListeners]) { try { cb(ev) } catch { /* a consumer error must never break a layer load */ } }
}

export function w39SetHlodVisible(visible: boolean): boolean {
  w39State.hlodVisible = !!visible
  for (const [cellId, meshes] of w39State.hlodMeshes) for (const m of meshes) m.setEnabled(w39State.hlodVisible || w39State.hlodCellVisible.has(cellId))
  return w39State.hlodVisible
}

/** W42: per-cell HLOD display (used by the app's visual-fallback consumer: show the massing GLB
 *  for a cell whose visual layer has not loaded). `w39SetHlodVisible(true)` still force-shows all. */
export function w39SetHlodCellVisible(cellId: string, visible: boolean): boolean {
  if (visible) w39State.hlodCellVisible.add(cellId); else w39State.hlodCellVisible.delete(cellId)
  const meshes = w39State.hlodMeshes.get(cellId)
  if (meshes) for (const m of meshes) m.setEnabled(w39State.hlodVisible || w39State.hlodCellVisible.has(cellId))
  return w39State.hlodCellVisible.has(cellId)
}

export function w39LayerRuntimeSnapshot(): Record<string, unknown> {
  return {
    hlodVisible: w39State.hlodVisible,
    hlodAutoVisible: [...w39State.hlodCellVisible],
    hlod: [...w39State.hlod.values()],
    gameplay: [...w39State.gameplay.values()],
    audio: [...w39State.audio.values()],
    totals: {
      hlodCells: w39State.hlod.size,
      hlodTriangles: [...w39State.hlod.values()].reduce((n, x) => n + x.triangles, 0),
      hlodBytes: [...w39State.hlod.values()].reduce((n, x) => n + x.bytes, 0),
      gameplayCells: w39State.gameplay.size,
      audioCells: w39State.audio.size,
      hlodEnabledMeshes: [...w39State.hlodMeshes.values()].reduce((n, ms) => n + ms.filter((m) => m.isEnabled()).length, 0),
      hlodTotalMeshes: [...w39State.hlodMeshes.values()].reduce((n, ms) => n + ms.length, 0),
      hlodAutoVisibleCells: w39State.hlodCellVisible.size,
    },
  }
}

;(globalThis as unknown as { __w39LayerRuntime?: unknown }).__w39LayerRuntime = {
  snapshot: w39LayerRuntimeSnapshot,
  setHlodVisible: w39SetHlodVisible,
  setHlodCellVisible: w39SetHlodCellVisible,
}

export function createGameplayLayerLoader(): LayerLoader<GameplayLayerResource> {
  return {
    async load(input) {
      if (input.signal.aborted) throw abortError()
      const rec = input.records[0]
      if (!rec) throw new Error('gameplay layer has no record')
      const doc = await fetchW39Json(input, rec)
      if (doc.schemaVersion !== 'cell-gameplay-v1') throw new Error('gameplay layer schemaVersion != cell-gameplay-v1')
      if (doc.cellId !== input.cell.id) throw new Error('gameplay layer cellId ' + String(doc.cellId) + ' != ' + input.cell.id)
      const nodes = Array.isArray(doc.nodes) ? doc.nodes.length : 0
      if (!nodes) throw new Error('gameplay layer has no nodes')
      w39State.gameplay.set(input.cell.id, { cellId: input.cell.id, nodes })
      emitW39LayerEvent({ type: 'layer.ready', layer: 'gameplay', cellId: input.cell.id, routeId: input.cell.routeId, doc, info: { nodes } })
      return { cellId: input.cell.id, doc, nodes }
    },
    validate(resource, input) { if (resource.cellId !== input.cell.id) throw new Error('gameplay resource cellId mismatch') },
    dispose(resource) { w39State.gameplay.delete(resource.cellId); emitW39LayerEvent({ type: 'layer.dispose', layer: 'gameplay', cellId: resource.cellId }) },
  }
}

export function createAudioLayerLoader(): LayerLoader<AudioLayerResource> {
  return {
    async load(input) {
      if (input.signal.aborted) throw abortError()
      const rec = input.records[0]
      if (!rec) throw new Error('audio layer has no record')
      const doc = await fetchW39Json(input, rec)
      if (doc.schemaVersion !== 'cell-audio-v1') throw new Error('audio layer schemaVersion != cell-audio-v1')
      if (doc.cellId !== input.cell.id) throw new Error('audio layer cellId ' + String(doc.cellId) + ' != ' + input.cell.id)
      const music = doc.music as { sectionId?: string } | undefined
      const guide = doc.guide as { stations?: unknown[] } | undefined
      const musicSection = String(music?.sectionId ?? '')
      const guideStations = Array.isArray(guide?.stations) ? guide.stations.length : 0
      if (!musicSection) throw new Error('audio layer has no music.sectionId')
      w39State.audio.set(input.cell.id, { cellId: input.cell.id, musicSection, guideStations })
      emitW39LayerEvent({ type: 'layer.ready', layer: 'audio', cellId: input.cell.id, routeId: input.cell.routeId, doc, info: { musicSection, guideStations } })
      return { cellId: input.cell.id, doc, musicSection, guideStations }
    },
    validate(resource, input) { if (resource.cellId !== input.cell.id) throw new Error('audio resource cellId mismatch') },
    dispose(resource) { w39State.audio.delete(resource.cellId); emitW39LayerEvent({ type: 'layer.dispose', layer: 'audio', cellId: resource.cellId }) },
  }
}

export function createHlodLayerLoader(scene: Scene): LayerLoader<HlodLayerResource> {
  return {
    async load(input) {
      if (input.signal.aborted) throw abortError()
      const t0 = performance.now()
      const containers: AssetContainer[] = []
      const meshes: AbstractMesh[] = []
      let triangles = 0, ribbonTriangles = 0, landmarkTriangles = 0
      try {
        for (const record of input.records) {
          if (input.signal.aborted) throw abortError()
          const url = record.resolvedUrl || record.url
          const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
          if (input.signal.aborted) { try { container.dispose() } catch { /* ignore */ } throw abortError() }
          container.addAllToScene()
          containers.push(container)
          let recTris = 0
          for (const m of container.meshes) {
            if (!m || typeof m.getTotalIndices !== 'function') continue
            m.isPickable = false
            m.receiveShadows = true
            m.computeWorldMatrix(true)
            m.setEnabled(false)
            recTris += Math.floor(m.getTotalIndices() / 3)
            meshes.push(m)
          }
          const declared = typeof (record as { triangles?: unknown }).triangles === 'number' ? Number((record as { triangles?: unknown }).triangles) : null
          if (declared !== null && Math.abs(recTris - declared) > 0) throw new Error('hlod triangle count ' + recTris + ' != manifest ' + declared + ' (' + record.url + ')')
          triangles += recTris
          if ((record as { role?: unknown }).role === 'cell-massing') ribbonTriangles += recTris
          else landmarkTriangles += recTris
        }
        if (!meshes.length) throw new Error('hlod layer loaded no meshes')
        const resource: HlodLayerResource = {
          cellId: input.cell.id, routeId: input.cell.routeId, containers, meshes, triangles, ribbonTriangles, landmarkTriangles,
          records: input.records.length, bytes: input.records.reduce((n, r) => n + (Number(r.bytes) || 0), 0),
          loadMs: Math.round((performance.now() - t0) * 10) / 10,
        }
        w39State.hlod.set(input.cell.id, { cellId: input.cell.id, routeId: input.cell.routeId, triangles, ribbonTriangles, landmarkTriangles, meshes: meshes.length, records: resource.records, bytes: resource.bytes, loadMs: resource.loadMs })
        w39State.hlodMeshes.set(input.cell.id, meshes)
        if (w39State.hlodVisible || w39State.hlodCellVisible.has(input.cell.id)) for (const m of meshes) m.setEnabled(true)
        emitW39LayerEvent({ type: 'layer.ready', layer: 'hlod', cellId: input.cell.id, routeId: input.cell.routeId, info: { triangles, ribbonTriangles, landmarkTriangles, records: resource.records, bytes: resource.bytes, meshes: meshes.length } })
        return resource
      } catch (error) {
        for (const c of containers.reverse()) { try { c.dispose() } catch { /* ignore */ } }
        if (input.signal.aborted) throw abortError()
        throw error
      }
    },
    validate(resource, input) {
      if (resource.cellId !== input.cell.id) throw new Error('hlod resource cellId mismatch')
      if (!resource.meshes.length || resource.triangles <= 0) throw new Error('hlod resource has no geometry')
    },
    dispose(resource) {
      for (const c of resource.containers) { try { c.dispose() } catch { /* ignore */ } }
      resource.containers.length = 0; resource.meshes.length = 0
      w39State.hlod.delete(resource.cellId); w39State.hlodMeshes.delete(resource.cellId)
      w39State.hlodCellVisible.delete(resource.cellId)
      emitW39LayerEvent({ type: 'layer.dispose', layer: 'hlod', cellId: resource.cellId })
    },
  }
}

// B4 navigation layer loader (engine-free; no Babylon/DOM deps) + nav manifest reader.
export {
  createNavigationLayerLoader,
  loadNavigationManifest,
  type NavigationLayerLoaderOptions,
  type NavigationLayerResource,
  type NavigationManifestResource,
} from './navigationLoader'
