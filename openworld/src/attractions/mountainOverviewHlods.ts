/**
 * W34 (task-151) — 泰山全景飞览 · 26 站 HLOD 远景层.
 *
 * The site stream only keeps the ~4 stations around the player's route s loaded (LOD0/LOD1/
 * HLOD via LandmarkRuntime). A 9.9 km flyover needs all 26 station massings ahead of the
 * camera, so this layer loads ONLY the small hlod.glb of every attraction (26 files ≈ 5.6 MB,
 * ≤2k triangles each) and swaps them in while the cine is active. It is hidden at all other
 * times (landmarkRuntime + site stream own the normal close-up visuals).
 *
 * Stations whose landmark is already resident in LandmarkRuntime are NOT shown by this layer
 * (the app passes them as `suppressed`); they would otherwise double-render the same massing.
 */
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import '@babylonjs/loaders/glTF/2.0'
import type { AssetContainer } from '@babylonjs/core/assetContainer.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { WorldAttraction } from '../world/worldContract.ts'

export type OverviewHlodStationState = 'idle' | 'loading' | 'ready' | 'error' | 'missing'

export interface OverviewHlodStationView {
  stationId: string
  state: OverviewHlodStationState
  meshes: number
  triangles: number
  bytes: number
  error: string | null
}

export interface OverviewHlodsSnapshot {
  ready: boolean
  loading: boolean
  active: boolean
  total: number
  readyCount: number
  errorCount: number
  missingCount: number
  meshes: number
  triangles: number
  bytes: number
  visibleStations: number
  suppressedStations: number
  loadMs: number | null
  errors: string[]
  stations: OverviewHlodStationView[]
}

interface HlodEntry {
  stationId: string
  state: OverviewHlodStationState
  container: AssetContainer | null
  meshes: AbstractMesh[]
  triangles: number
  bytes: number
  error: string | null
}

function errorText(error: unknown): string {
  return error instanceof Error ? (error.message || String(error)).slice(0, 300) : String(error).slice(0, 300)
}

export class MountainOverviewHlods {
  private readonly scene: Scene
  private readonly baseUrl: string
  private readonly entries = new Map<string, HlodEntry>()
  private loadPromise: Promise<void> | null = null
  private _loading = false
  private _ready = false
  private _active = false
  private suppressed = new Set<string>()
  private loadStartAt: number | null = null
  private loadMs: number | null = null
  private errors: string[] = []

  constructor(scene: Scene, options: { baseUrl?: string } = {}) {
    this.scene = scene
    this.baseUrl = options.baseUrl ?? './data/'
  }

  get loading(): boolean { return this._loading }
  get ready(): boolean { return this._ready }
  get active(): boolean { return this._active }

  private resolveUrl(url: string): string {
    if (/^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return url
    return this.baseUrl + url.replace(/^\.\//, '')
  }

  /** Load every attraction's hlod.glb (idempotent; a failed GLB only drops that one station). */
  load(attractions: readonly WorldAttraction[]): Promise<void> {
    if (this.loadPromise) return this.loadPromise
    this.loadPromise = this.doLoad(attractions)
    return this.loadPromise
  }

  private async doLoad(attractions: readonly WorldAttraction[]): Promise<void> {
    this._loading = true
    this.loadStartAt = performance.now()
    for (const a of attractions) {
      this.entries.set(a.stationId, { stationId: a.stationId, state: 'idle', container: null, meshes: [], triangles: 0, bytes: 0, error: null })
    }
    await Promise.all(attractions.map(async (a) => {
      const entry = this.entries.get(a.stationId)!
      const rec = a.lods?.hlod
      if (!rec || rec.state !== 'ready' || !rec.url) {
        entry.state = 'missing'
        return
      }
      entry.state = 'loading'
      try {
        const container = await LoadAssetContainerAsync(this.resolveUrl(rec.url), this.scene, { pluginExtension: '.glb' })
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
        entry.container = container
        entry.meshes = meshes
        entry.triangles = tris
        entry.bytes = typeof rec.bytes === 'number' ? rec.bytes : 0
        entry.state = 'ready'
        entry.error = null
      } catch (error) {
        entry.state = 'error'
        entry.error = errorText(error)
        this.errors.push('hlod@' + a.stationId + ': ' + entry.error)
      }
    }))
    this._loading = false
    this._ready = true
    this.loadMs = this.loadStartAt != null ? Math.round(performance.now() - this.loadStartAt) : null
    this.applyVisibility()
  }

  /** Show the HLOD layer while the cine is active. `suppressed` = stations LandmarkRuntime already shows. */
  setActive(active: boolean, suppressed?: Iterable<string>): void {
    const next = new Set<string>(suppressed ?? [])
    const same = active === this._active && next.size === this.suppressed.size && [...next].every((id) => this.suppressed.has(id))
    this._active = active
    this.suppressed = next
    if (!same) this.applyVisibility()
  }

  private applyVisibility(): void {
    for (const entry of this.entries.values()) {
      const on = this._active && !this.suppressed.has(entry.stationId)
      for (const m of entry.meshes) m.setEnabled(on)
    }
  }

  snapshot(): OverviewHlodsSnapshot {
    const stations: OverviewHlodStationView[] = []
    let readyCount = 0, errorCount = 0, missingCount = 0, meshes = 0, triangles = 0, bytes = 0, visible = 0
    for (const e of this.entries.values()) {
      if (e.state === 'ready') { readyCount++; meshes += e.meshes.length; triangles += e.triangles; bytes += e.bytes; if (this._active && !this.suppressed.has(e.stationId)) visible++ }
      else if (e.state === 'error') errorCount++
      else if (e.state === 'missing') missingCount++
      stations.push({ stationId: e.stationId, state: e.state, meshes: e.meshes.length, triangles: e.triangles, bytes: e.bytes, error: e.error })
    }
    return {
      ready: this._ready,
      loading: this._loading,
      active: this._active,
      total: this.entries.size,
      readyCount,
      errorCount,
      missingCount,
      meshes,
      triangles,
      bytes,
      visibleStations: visible,
      suppressedStations: this.suppressed.size,
      loadMs: this.loadMs,
      errors: this.errors.slice(0, 12),
      stations,
    }
  }

  dispose(): void {
    for (const e of this.entries.values()) {
      try { e.container?.dispose() } catch { /* best effort */ }
    }
    this.entries.clear()
    this._active = false
    this._ready = false
    this.loadPromise = null
  }
}
