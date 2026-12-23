/**
 * Panorama P1 landmark runtime (task-94) — loads a world.v3 attraction's world-baked
 * landmark GLB LODs (daimiao: lod0 467,081 tris / lod1 5,056 tris) into a Babylon scene,
 * switches LOD by camera distance to the attraction anchor, and isolates failures.
 *
 * Scope of this P1 prototype:
 *   - lod0 / lod1 are ready in the staged world.v3 for daimiao (hlod + collision are
 *     missing in the manifest — no collision proxy is invented here).
 *   - LOD0 is shown inside lod0DistanceM (provisional 60 m, anchored on attraction.anchor);
 *     LOD1 beyond. A small hysteresis band prevents flicker at the threshold.
 *   - GLB bytes are NOT re-hashed at runtime: the stage/panorama gates hash-bound the files
 *     (sha256Full); the runtime trusts the verified world.v3 manifest.
 *   - load failures are recorded per slot and never throw out of the frame loop.
 */
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import type { AssetContainer } from '@babylonjs/core/assetContainer.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/loaders/glTF/2.0'
import type { WorldAttraction } from '../world/worldContract.ts'
import { pickSiteLod, SITE_LOD1_FACTOR } from './siteStream.ts'

export type LandmarkLodKey = 'lod0' | 'lod1' | 'hlod'
export type LandmarkSlotState = 'absent' | 'idle' | 'loading' | 'ready' | 'error'
export type LandmarkStationStatus = 'idle' | 'loading' | 'ready' | 'partial' | 'error' | 'unavailable'

export const DEFAULT_LANDMARK_LOD0_DISTANCE_M = 60
export const DEFAULT_LANDMARK_LOD_HYSTERESIS_M = 4

export interface LandmarkLodSlotView {
  state: LandmarkSlotState
  url: string | null
  /** State declared by the world.v3 manifest (missing / staged / ready). */
  manifestState: string
  declaredTriangles: number | null
  loadedTriangles: number | null
  bytes: number | null
  meshes: number
  error: string | null
  loadMs: number | null
}

export interface LandmarkStationView {
  stationId: string
  name: string
  status: LandmarkStationStatus
  lods: { lod0: LandmarkLodSlotView; lod1: LandmarkLodSlotView; hlod: LandmarkLodSlotView }
  collision: string
  activeLod: LandmarkLodKey | null
  distanceM: number | null
  /** Effective LOD0 threshold for this station: max(global setting, attraction.lod0DistanceM override). */
  lod0DistanceM: number
  /** W24: LOD1 -> HLOD boundary = lod0DistanceM * SITE_LOD1_FACTOR (default 2x). */
  lod1DistanceM: number
  /** True when there is at least one authored view in world.v3 for this attraction. */
  visitable: boolean
  loadedAt: number | null
  error: string | null
  meshes: number
  loadedTriangles: number
  bytes: number
}

export interface LandmarkRuntimeView {
  lod0DistanceM: number
  lodHysteresisM: number
  activeStationId: string | null
  stations: LandmarkStationView[]
  loadedStations: number
  errors: string[]
}

export interface LandmarkRuntimeOptions {
  baseUrl?: string
  lod0DistanceM?: number
  hysteresisM?: number
  /** W-06: cap resident stations (LRU eviction). Omitted/0 = unlimited (legacy/testing). */
  maxLoadedStations?: number
}

interface LandmarkEntry {
  attraction: WorldAttraction
  view: LandmarkStationView
  containers: Partial<Record<LandmarkLodKey, AssetContainer>>
  meshes: Partial<Record<LandmarkLodKey, AbstractMesh[]>>
  promise: Promise<LandmarkStationView> | null
  /** W-06: LRU touch counter (load / re-request order). */
  touch: number
}

const round1 = (v: number): number => Math.round(v * 10) / 10
const round3 = (v: number): number => Math.round(v * 1000) / 1000

function errText(error: unknown): string {
  if (error instanceof Error) return (error.message || String(error)).slice(0, 400)
  return String(error).slice(0, 400)
}

function emptySlot(rec: WorldAttraction['lods']['lod0'] | undefined | null): LandmarkLodSlotView {
  const manifestState = rec?.state ?? 'missing'
  const declaredTriangles = typeof rec?.triangles === 'number' ? rec.triangles : null
  const bytes = typeof rec?.bytes === 'number' ? rec.bytes : null
  return {
    state: 'absent',
    url: rec?.url ?? null,
    manifestState,
    declaredTriangles,
    loadedTriangles: null,
    bytes,
    meshes: 0,
    error: null,
    loadMs: null,
  }
}

export class LandmarkRuntime {
  readonly scene: Scene
  readonly baseUrl: string
  private lod0Distance: number
  readonly hysteresisM: number
  private entries = new Map<string, LandmarkEntry>()
  private activeStationId: string | null = null
  private lastCamera: { x: number; y: number; z: number } | null = null
  /** W-06: 0 = unlimited; app opts into a small LRU budget. */
  readonly maxLoadedStations: number
  private touchSeq = 0
  /** W11/W24: app-supplied predicate hiding legacy pine card meshes where high-poly ancient pines are active. */
  private meshSuppressor: ((stationId: string, meshName: string) => boolean) | null = null
  readonly errors: string[] = []

  constructor(scene: Scene, options: LandmarkRuntimeOptions = {}) {
    this.scene = scene
    this.baseUrl = options.baseUrl ?? './data/'
    const wanted = Number(options.lod0DistanceM ?? DEFAULT_LANDMARK_LOD0_DISTANCE_M)
    this.lod0Distance = Number.isFinite(wanted) && wanted > 0 ? wanted : DEFAULT_LANDMARK_LOD0_DISTANCE_M
    this.hysteresisM = options.hysteresisM ?? DEFAULT_LANDMARK_LOD_HYSTERESIS_M
    const cap = Number(options.maxLoadedStations)
    this.maxLoadedStations = Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : 0
  }

  /** Current LOD0 distance threshold (m). */
  get lod0DistanceM(): number { return this.lod0Distance }

  /**
   * task-99 panorama settings: retune the LOD0 threshold live (clamped 1–500 m).
   * Re-classifies against the last camera position immediately, keeping the hysteresis band.
   */
  setLod0DistanceM(distanceM: number): number {
    const n = Number(distanceM)
    if (!Number.isFinite(n) || n <= 0) return this.lod0Distance
    this.lod0Distance = Math.max(1, Math.min(500, n))
    // P1 batch2: re-derive each station's effective threshold (global vs per-attraction override).
    for (const entry of this.entries.values()) {
      const t = this.effectiveLod0Distance(entry.attraction)
      entry.view.lod0DistanceM = t
      entry.view.lod1DistanceM = t * SITE_LOD1_FACTOR
    }
    if (this.lastCamera) this.updateCamera(this.lastCamera)
    return this.lod0Distance
  }

  /**
   * P1 batch2: per-attraction LOD0 distance floor. Wide/long sites (e.g. shibapan, whose anchor is the
   * middle of a 500 m stairway) have authored views far from the anchor; the manifest carries
   * `lod0DistanceM` so the detailed LOD0 still shows at those viewpoints. Effective threshold =
   * max(global landmark LOD distance setting, attraction.lod0DistanceM override).
   */
  private effectiveLod0Distance(attraction: WorldAttraction): number {
    const own = Number((attraction as unknown as { lod0DistanceM?: unknown }).lod0DistanceM)
    return Number.isFinite(own) && own > 0 ? Math.max(this.lod0Distance, own) : this.lod0Distance
  }

  private resolveUrl(url: string): string {
    if (/^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return url
    return this.baseUrl + url.replace(/^\.\//, '')
  }

  private makeView(attraction: WorldAttraction): LandmarkStationView {
    return {
      stationId: attraction.stationId,
      name: attraction.name,
      status: 'idle',
      lods: { lod0: emptySlot(attraction.lods.lod0), lod1: emptySlot(attraction.lods.lod1), hlod: emptySlot(attraction.lods.hlod) },
      collision: attraction.collision?.state ?? 'missing',
      activeLod: null,
      distanceM: null,
      lod0DistanceM: this.effectiveLod0Distance(attraction),
      lod1DistanceM: this.effectiveLod0Distance(attraction) * SITE_LOD1_FACTOR,
      visitable: (attraction.views?.length ?? 0) > 0,
      loadedAt: null,
      error: null,
      meshes: 0,
      loadedTriangles: 0,
      bytes: 0,
    }
  }

  /** Cached station view (or null before loadAttraction). */
  getStation(stationId: string): LandmarkStationView | null {
    return this.entries.get(stationId)?.view ?? null
  }

  /** Load lod0/lod1 if needed; concurrent calls share one promise. Never rejects. */
  loadAttraction(attraction: WorldAttraction): Promise<LandmarkStationView> {
    let entry = this.entries.get(attraction.stationId)
    if (!entry) {
      entry = { attraction, view: this.makeView(attraction), containers: {}, meshes: {}, promise: null, touch: 0 }
      this.entries.set(attraction.stationId, entry)
    }
    entry.touch = ++this.touchSeq
    if (entry.promise) return entry.promise
    if (entry.view.status === 'ready' || entry.view.status === 'partial') return Promise.resolve(entry.view)
    // Fresh load or retry after a failed attempt: reset the view.
    entry.view = this.makeView(attraction)
    this._evictOverflow(entry.view.stationId)
    entry.promise = this.doLoad(entry).finally(() => { if (entry) entry.promise = null })
    return entry.promise
  }

  /** True while this exact entry is still the live entry for its station (not disposed/replaced). */
  private isEntryCurrent(entry: LandmarkEntry): boolean {
    return this.entries.get(entry.view.stationId) === entry
  }

  /** W-06: evict least-recently-used stations when the resident budget is exceeded. */
  private _evictOverflow(keepId: string): void {
    if (this.maxLoadedStations <= 0) return
    while (this.entries.size > this.maxLoadedStations) {
      let victim: LandmarkEntry | null = null
      for (const entry of this.entries.values()) {
        const id = entry.view.stationId
        if (id === keepId || id === this.activeStationId) continue
        if (entry.promise) continue // still loading — never cancel an in-flight requirement
        if (!victim || entry.touch < victim.touch) victim = entry
      }
      if (!victim) break
      this.disposeStation(victim.view.stationId)
    }
  }

  /** Alias used by the Tour API: load (or return cached) landmark assets for a station. */
  ensureStation(attraction: WorldAttraction): Promise<LandmarkStationView> {
    return this.loadAttraction(attraction)
  }

  private deriveStatus(entry: LandmarkEntry): void {
    const view = entry.view
    const slots: LandmarkSlotState[] = [view.lods.lod0.state, view.lods.lod1.state, view.lods.hlod.state]
    const ready = slots.filter((s) => s === 'ready').length
    const errored = slots.filter((s) => s === 'error').length
    view.meshes = 0
    view.loadedTriangles = 0
    view.bytes = 0
    for (const key of ['lod0', 'lod1', 'hlod'] as const) {
      view.meshes += view.lods[key].meshes
      view.loadedTriangles += view.lods[key].loadedTriangles ?? 0
      view.bytes += view.lods[key].bytes ?? 0
    }
    if (ready === 0 && errored === 0) view.status = 'unavailable'
    else if (ready === 0) view.status = 'error'
    else if (errored > 0) view.status = 'partial'
    else view.status = 'ready'
    view.error = errored > 0 ? view.lods.lod0.error ?? view.lods.lod1.error ?? view.lods.hlod.error ?? null : null
  }

  private async doLoad(entry: LandmarkEntry): Promise<LandmarkStationView> {
    const view = entry.view
    view.status = 'loading'
    const attr = entry.attraction
    for (const key of ['lod0', 'lod1', 'hlod'] as const) {
      if (!this.isEntryCurrent(entry)) return view
      const rec = attr.lods[key]
      const slot = view.lods[key]
      if (!rec || rec.state !== 'ready' || !rec.url) {
        slot.state = 'absent'
        continue
      }
      slot.state = 'loading'
      const t0 = performance.now()
      try {
        const url = this.resolveUrl(rec.url)
        const container = await LoadAssetContainerAsync(url, this.scene, { pluginExtension: '.glb' })
        // W-14: disposeStation()/disposeAll() may run while the GLB is loading — never attach
        // a zombie container to the scene or write it into an entry that is no longer live.
        if (!this.isEntryCurrent(entry)) {
          try { container.dispose() } catch { /* best-effort */ }
          return view
        }
        container.addAllToScene()
        const meshes: AbstractMesh[] = []
        let tris = 0
        for (const m of container.meshes) {
          if (!m || typeof m.getTotalIndices !== 'function') continue
          m.isPickable = false
          m.receiveShadows = true
          m.computeWorldMatrix(true)
          m.setEnabled(false)
          tris += Math.floor(m.getTotalIndices() / 3)
          meshes.push(m)
        }
        entry.containers[key] = container
        entry.meshes[key] = meshes
        slot.state = 'ready'
        slot.loadedTriangles = tris
        slot.meshes = meshes.length
        slot.loadMs = round1(performance.now() - t0)
        slot.error = null
      } catch (error) {
        if (!this.isEntryCurrent(entry)) return view
        slot.state = 'error'
        slot.error = errText(error)
        slot.loadMs = round1(performance.now() - t0)
        this.errors.push(key + '@' + view.stationId + ': ' + slot.error)
      }
    }
    if (!this.isEntryCurrent(entry)) return view
    view.loadedAt = Date.now()
    this.deriveStatus(entry)
    if (this.lastCamera) {
      const d = this.distanceToAnchor(entry, this.lastCamera)
      view.distanceM = round3(d)
      this.applyLod(entry, d)
    } else {
      this.applyLod(entry, 0)
    }
    return view
  }

  private distanceToAnchor(entry: LandmarkEntry, p: { x: number; y: number; z: number }): number {
    const a = entry.attraction.anchor
    return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z)
  }

  private availableLods(entry: LandmarkEntry): LandmarkLodKey[] {
    const out: LandmarkLodKey[] = []
    if (entry.view.lods.lod0.state === 'ready') out.push('lod0')
    if (entry.view.lods.lod1.state === 'ready') out.push('lod1')
    if (entry.view.lods.hlod.state === 'ready') out.push('hlod')
    return out
  }

  /** W11/W24: install/clear the legacy-pine mesh suppressor and re-apply visibility for loaded stations. */
  setMeshSuppressor(fn: ((stationId: string, meshName: string) => boolean) | null): void {
    this.meshSuppressor = fn
    for (const entry of this.entries.values()) {
      this.applyLod(entry, entry.view.distanceM ?? 0)
    }
  }

  private isMeshSuppressed(stationId: string, meshName: string): boolean {
    if (!this.meshSuppressor) return false
    try { return this.meshSuppressor(stationId, meshName) === true } catch { return false }
  }

  private applyLod(entry: LandmarkEntry, distanceM: number): void {
    const avail = this.availableLods(entry)
    const view = entry.view
    if (!avail.length) { view.activeLod = null; return }
    // W24: three tiers — lod0 <= threshold, lod1 <= threshold*2, hlod beyond; hysteresis at both borders.
    const want = pickSiteLod(distanceM, view.lod0DistanceM, avail, view.activeLod, this.hysteresisM)
    view.activeLod = want
    for (const key of ['lod0', 'lod1', 'hlod'] as const) {
      const meshes = entry.meshes[key]
      if (!meshes) continue
      for (const m of meshes) m.setEnabled(key === want && !this.isMeshSuppressed(view.stationId, m.name))
    }
  }

  /** Feed the live camera position (called per frame while landscape assets are loaded). */
  updateCamera(position: { x: number; y: number; z: number }): void {
    this.lastCamera = { x: position.x, y: position.y, z: position.z }
    for (const entry of this.entries.values()) {
      const v = entry.view
      if (v.status !== 'ready' && v.status !== 'partial' && v.status !== 'loading') continue
      const d = this.distanceToAnchor(entry, position)
      v.distanceM = round3(d)
      if (v.status !== 'loading') this.applyLod(entry, d)
    }
  }

  setActiveStation(stationId: string | null): void { this.activeStationId = stationId }

  disposeStation(stationId: string): void {
    const entry = this.entries.get(stationId)
    if (!entry) return
    for (const key of ['lod0', 'lod1', 'hlod'] as const) {
      const c = entry.containers[key]
      if (c) { try { c.dispose() } catch { /* best-effort */ } }
    }
    this.entries.delete(stationId)
    if (this.activeStationId === stationId) this.activeStationId = null
  }

  disposeAll(): void {
    for (const id of [...this.entries.keys()]) this.disposeStation(id)
  }

  debugView(): LandmarkRuntimeView {
    const stations = [...this.entries.values()].map((e) => e.view)
    return {
      lod0DistanceM: this.lod0DistanceM,
      lodHysteresisM: this.hysteresisM,
      activeStationId: this.activeStationId,
      stations,
      loadedStations: stations.filter((s) => s.status === 'ready' || s.status === 'partial').length,
      errors: this.errors.slice(),
    }
  }
}