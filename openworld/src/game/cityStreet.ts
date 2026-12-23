/**
 * 泰安老街 · 岱庙—岱宗坊 city street runtime (task-113 / W4).
 *
 * Pure additive runtime for the full route: loads the 348 m street cluster built by
 * scripts/build-city-street.mjs (3 chunk GLBs + 3 solid-collider docs + 1 wide ground ramp),
 * streams chunks by route s, and owns its own Havok static collision bodies. It never edits
 * world.v2 / world.v3 / the guide — the street lives on s298–646 of the existing full route.
 *
 * App wiring (pano-travel-guard merges):
 *   import { createCityStreet, type CityStreetRuntime } from './cityStreet'
 *   this.cityStreet = await createCityStreet(this.scene)     // full route only, after initLandscape
 *   this.cityStreet?.tick(this.lastS)                        // every frame
 *   window.__openworld.cityStreet = () => this.cityStreet?.snapshot() ?? null
 *   window.__openworld.cityStreetSet = (on) => this.cityStreet?.setEnabled(on) ?? false
 *   this.cityStreet?.dispose()                               // on teardown
 *
 * Debug API: snapshot() is JSON-serialisable and used by tests/pano-street-city-e2e.mjs.
 * createCityStreet is async and rejects on a bad manifest/ground ramp; chunk load failures
 * are isolated into per-chunk state ('error') and never throw out of tick().
 */

import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import type { AssetContainer } from '@babylonjs/core/assetContainer.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/loaders/glTF/2.0'
import {
  instantiateCollisionDocument,
  disposeCollisionCellInstance,
  type CollisionCellInstance,
} from '../world/physicsWorld.ts'
import type { ColliderProxyDocument } from '../world/colliderProxy.ts'
import type { TimeWeatherView } from '../world/timeWeather.ts'
import { createRoadsideLife, type RoadsideLifeRuntime } from './roadsideLife.ts'
import {
  CITY_STREET_SCHEMA_VERSION,
  CITY_STREET_RUNTIME_VERSION,
  CITY_STREET_BASE_URL,
  CITY_STREET_MANIFEST_FILE,
  parseCityStreetManifest,
  cityStreetChunkWindow,
  cityStreetIsSInWindow,
  type CityStreetRange,
  type CityStreetRangeContract,
  type CityStreetChunkManifest,
  type CityStreetManifest,
  type CityStreetOptions,
  type CityStreetRuntime,
  type CityStreetSnapshot,
  type CityStreetChunkView,
  type CityStreetGroundView,
  type CityStreetChunkState,
} from './cityStreetContract.ts'

export * from './cityStreetContract.ts'
// ---------------------------------------------------------------------------------------------
// runtime
// ---------------------------------------------------------------------------------------------

interface ChunkRuntime {
  manifest: CityStreetChunkManifest
  state: CityStreetChunkState
  active: boolean
  error: string | null
  loadMs: number | null
  container: AssetContainer | null
  meshes: AbstractMesh[]
  collision: CollisionCellInstance | null
  triangles: number
  vertices: number
}

function errText(e: unknown): string { return e instanceof Error ? (e.stack || e.message) : String(e) }
function joinUrl(base: string, rel: string): string { return base.endsWith('/') ? base + rel : base + '/' + rel }
function round1(v: number): number { return Math.round(v * 10) / 10 }

class CityStreetRuntimeImpl implements CityStreetRuntime {
  readonly manifest: CityStreetManifest
  private readonly scene: Scene
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly chunks: ChunkRuntime[]
  private readonly createdAt: number
  private enabled = true
  private disposed = false
  private lastS: number | null = null
  private readonly errors: string[] = []
  private readonly lifeTier: 'high' | 'standard' = 'high'
  private life: RoadsideLifeRuntime | null = null
  private lifeError: string | null = null
  private ground: {
    state: 'idle' | 'loading' | 'loaded' | 'error'
    error: string | null
    fromS: number | null
    toS: number | null
    rows: number
    lats: number
    bodies: number
    instance: CollisionCellInstance | null
  } = { state: 'idle', error: null, fromS: null, toS: null, rows: 0, lats: 0, bodies: 0, instance: null }

  constructor(scene: Scene, manifest: CityStreetManifest, baseUrl: string, fetchImpl: typeof fetch, tier: 'high' | 'standard' = 'high') {
    this.lifeTier = tier
    this.scene = scene
    this.manifest = manifest
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'
    this.fetchImpl = fetchImpl
    this.createdAt = performance.now()
    this.chunks = manifest.chunks.map((c) => ({ manifest: c, state: 'idle', active: false, error: null, loadMs: null, container: null, meshes: [], collision: null, triangles: 0, vertices: 0 }))
  }

  /** Load the 15-lat wide street ground ramp (owned for the life of the runtime). */
  async loadGround(): Promise<void> {
    const g = this.manifest.groundCollider
    this.ground.state = 'loading'
    try {
      const res = await this.fetchImpl(joinUrl(this.baseUrl, g.url))
      if (!res.ok) throw new Error('ground collider HTTP ' + res.status)
      const doc = (await res.json()) as ColliderProxyDocument
      if (!doc || doc.schemaVersion !== 'collider-proxy-v1' || !Array.isArray(doc.proxies)) throw new Error('ground collider doc schema invalid')
      const inst = instantiateCollisionDocument(this.scene, doc)
      if (this.disposed) { disposeCollisionCellInstance(inst); return }
      this.ground.instance = inst
      this.ground.state = 'loaded'
      this.ground.error = null
      this.ground.fromS = g.fromS
      this.ground.toS = g.toS
      this.ground.rows = g.rows
      this.ground.lats = g.lats
      this.ground.bodies = inst.bodies.length
    } catch (error) {
      this.ground.state = 'error'
      this.ground.error = errText(error)
      this.errors.push('ground: ' + this.ground.error)
      throw error
    }
  }

  private applyVisibility(): void {
    for (const ch of this.chunks) {
      const on = this.enabled && ch.active && ch.state === 'loaded' && !this.disposed
      for (const m of ch.meshes) { try { m.setEnabled(on) } catch { /* mesh already disposed */ } }
    }
  }

  tick(s: number): void {
    if (this.disposed) return
    this.lastS = s
    let activeIds: string[] = []
    try { activeIds = cityStreetChunkWindow(this.manifest, s) } catch { activeIds = [] }
    const want = new Set(activeIds)
    let changed = false
    for (const ch of this.chunks) {
      const on = want.has(ch.manifest.id)
      if (on !== ch.active) { ch.active = on; changed = true }
    }
    if (changed) this.applyVisibility()
    for (const ch of this.chunks) {
      if (ch.active && ch.state === 'idle') void this.loadChunk(ch)
    }
  }

  private async loadChunk(ch: ChunkRuntime): Promise<void> {
    if (this.disposed || ch.state !== 'idle') return
    ch.state = 'loading'
    ch.error = null
    const t0 = performance.now()
    let container: AssetContainer | null = null
    let collision: CollisionCellInstance | null = null
    try {
      const c = ch.manifest
      const cr = await this.fetchImpl(joinUrl(this.baseUrl, c.collider))
      if (!cr.ok) throw new Error('collider HTTP ' + cr.status)
      const doc = (await cr.json()) as ColliderProxyDocument
      if (!doc || doc.schemaVersion !== 'collider-proxy-v1' || !Array.isArray(doc.proxies)) throw new Error('collider doc schema invalid')
      collision = instantiateCollisionDocument(this.scene, doc)
      container = await LoadAssetContainerAsync(joinUrl(this.baseUrl, c.glb), this.scene, { pluginExtension: '.glb' })
      if (this.disposed) {
        try { container.dispose() } catch { /* ignore */ }
        disposeCollisionCellInstance(collision)
        return
      }
      container.addAllToScene()
      // glTF is right-handed; Babylon's glTF loader wraps the scene in a __root__ node with
      // rotationY(π) + scaleZ(−1) (net: x -> −x). Our GLB is authored directly in the
      // left-handed full-route world coordinates (x = full-profile x, z = full-profile z),
      // so reset the loader wrapper to identity or the whole street mirrors to x = −x.
      for (const rootNode of container.rootNodes ?? []) {
        try {
          const rn = rootNode as unknown as {
            rotationQuaternion: unknown
            rotation: { set(x: number, y: number, z: number): void }
            position: { set(x: number, y: number, z: number): void }
            scaling: { set(x: number, y: number, z: number): void }
            computeWorldMatrix(force?: boolean): unknown
          }
          rn.rotationQuaternion = null
          rn.rotation.set(0, 0, 0)
          rn.position.set(0, 0, 0)
          rn.scaling.set(1, 1, 1)
          rn.computeWorldMatrix(true)
        } catch { /* best effort: a non-transform root is already identity */ }
      }
      const meshes: AbstractMesh[] = []
      let tris = 0
      for (const m of container.meshes) {
        if (!m || typeof m.getTotalIndices !== 'function') continue
        m.isPickable = false
        m.receiveShadows = true
        m.computeWorldMatrix(true)
        m.setEnabled(false)
        try { m.name = 'cityStreet:' + c.id + ':' + m.name } catch { /* name is readonly on some builds */ }
        try { m.metadata = { ...(m.metadata || {}), cityStreet: true, chunkId: c.id } } catch { /* metadata optional */ }
        tris += Math.floor(m.getTotalIndices() / 3)
        meshes.push(m)
      }
      if (!meshes.length) throw new Error('GLB has no renderable meshes')
      ch.container = container
      ch.collision = collision
      ch.meshes = meshes
      ch.triangles = tris
      ch.vertices = c.vertices || 0
      ch.loadMs = round1(performance.now() - t0)
      ch.state = 'loaded'
      ch.error = null
      this.applyVisibility()
    } catch (error) {
      ch.state = 'error'
      ch.error = errText(error).slice(0, 500)
      ch.loadMs = round1(performance.now() - t0)
      this.errors.push('chunk ' + ch.manifest.id + ': ' + ch.error)
      try { if (container) container.dispose() } catch { /* ignore */ }
      try { if (collision) disposeCollisionCellInstance(collision) } catch { /* ignore */ }
      ch.container = null
      ch.collision = null
      ch.meshes = []
    }
  }

  /** W18: load the natural-life layer (anchors + sprites + banner mesh); failure is isolated. */
  async initLife(): Promise<void> {
    try {
      this.life = await createRoadsideLife(this.scene, { tier: this.lifeTier })
      this.lifeError = null
    } catch (error) {
      this.lifeError = errText(error).slice(0, 500)
      this.errors.push('life: ' + this.lifeError)
      this.life = null
    }
  }

  tickLife(dt: number, s: number, view: TimeWeatherView | null): void {
    if (this.disposed || !this.life) return
    try { this.life.tick(dt, s, view) } catch (error) {
      this.lifeError = errText(error).slice(0, 500)
      if (this.errors.length < 20) this.errors.push('life-tick: ' + this.lifeError)
    }
  }

  setEnabled(enabled: boolean): boolean {
    this.enabled = !!enabled
    this.applyVisibility()
    try { this.life?.setEnabled(this.enabled) } catch { /* best effort */ }
    return this.enabled
  }

  snapshot(): CityStreetSnapshot {
    const chunks: CityStreetChunkView[] = this.chunks.map((c) => ({
      id: c.manifest.id,
      fromS: c.manifest.fromS,
      toS: c.manifest.toS,
      state: c.state,
      active: c.active,
      error: c.error,
      loadMs: c.loadMs,
      meshes: c.meshes.length,
      triangles: c.state === 'loaded' ? c.triangles : 0,
      vertices: c.state === 'loaded' ? c.vertices : 0,
      colliderBodies: c.collision ? c.collision.bodies.length : 0,
      colliderProxies: c.manifest.colliderProxies,
    }))
    const loaded = this.chunks.filter((c) => c.state === 'loaded')
    const active = this.chunks.filter((c) => c.active && c.state === 'loaded')
    const visible = this.enabled && !this.disposed ? active : []
    return {
      schemaVersion: CITY_STREET_RUNTIME_VERSION,
      id: this.manifest.id,
      title: this.manifest.title,
      enabled: this.enabled,
      disposed: this.disposed,
      lastS: this.lastS,
      range: { ...this.manifest.range },
      streetRange: { ...this.manifest.streetRange },
      streaming: { lookBehindM: this.manifest.streaming.lookBehindM, lookAheadM: this.manifest.streaming.lookAheadM },
      chunkCount: this.chunks.length,
      chunks,
      activeChunks: this.chunks.filter((c) => c.active).map((c) => c.manifest.id),
      loadedChunks: loaded.map((c) => c.manifest.id),
      loadingChunks: this.chunks.filter((c) => c.state === 'loading').map((c) => c.manifest.id),
      errorChunks: this.chunks.filter((c) => c.state === 'error').map((c) => c.manifest.id),
      meshCount: loaded.reduce((n, c) => n + c.meshes.length, 0),
      visibleMeshCount: visible.reduce((n, c) => n + c.meshes.length, 0),
      triangleCount: loaded.reduce((n, c) => n + c.triangles, 0),
      visibleTriangles: visible.reduce((n, c) => n + c.triangles, 0),
      colliderBodies: (this.ground.instance ? this.ground.instance.bodies.length : 0) + this.chunks.reduce((n, c) => n + (c.collision ? c.collision.bodies.length : 0), 0),
      loadMs: round1(performance.now() - this.createdAt),
      ground: {
        state: this.ground.state,
        loaded: this.ground.state === 'loaded',
        error: this.ground.error,
        fromS: this.ground.fromS,
        toS: this.ground.toS,
        rows: this.ground.rows,
        lats: this.ground.lats,
        bodies: this.ground.bodies,
      },
      errors: this.errors.slice(),
      source: joinUrl(this.baseUrl, CITY_STREET_MANIFEST_FILE),
      life: this.life ? this.life.snapshot() : null,
      lifeError: this.lifeError,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { this.life?.dispose() } catch { /* best effort */ }
    this.life = null
    this.enabled = false
    for (const ch of this.chunks) {
      for (const m of ch.meshes) { try { m.setEnabled(false) } catch { /* ignore */ } }
      try { if (ch.container) ch.container.dispose() } catch (e) { this.errors.push('dispose ' + ch.manifest.id + ': ' + errText(e)) }
      try { if (ch.collision) disposeCollisionCellInstance(ch.collision) } catch (e) { this.errors.push('dispose-collider ' + ch.manifest.id + ': ' + errText(e)) }
      ch.container = null
      ch.collision = null
      ch.meshes = []
      ch.state = 'idle'
      ch.active = false
    }
    try { if (this.ground.instance) disposeCollisionCellInstance(this.ground.instance) } catch (e) { this.errors.push('dispose-ground: ' + errText(e)) }
    this.ground.instance = null
    this.ground.state = 'idle'
  }
}

/**
 * Create + initialise the city-street runtime. Fetches the manifest and loads the shared wide
 * ground ramp; chunk GLBs/colliders are loaded lazily by tick(s). Throws on manifest/ground errors
 * (the app must isolate that throw so the street can never block boot).
 */
export async function createCityStreet(scene: Scene, options: CityStreetOptions = {}): Promise<CityStreetRuntime> {
  if (!scene) throw new Error('cityStreet: a Babylon scene is required')
  const baseUrl = options.baseUrl ?? CITY_STREET_BASE_URL
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init))
  const url = joinUrl(baseUrl, CITY_STREET_MANIFEST_FILE)
  const res = await fetchImpl(url)
  if (!res.ok) throw new Error('cityStreet: manifest HTTP ' + res.status + ' for ' + url)
  let raw: unknown
  try { raw = await res.json() } catch (e) { throw new Error('cityStreet: manifest JSON invalid: ' + errText(e)) }
  const manifest = parseCityStreetManifest(raw)
  const rt = new CityStreetRuntimeImpl(scene, manifest, baseUrl, fetchImpl, options.tier)
  await rt.loadGround()
  await rt.initLife()
  return rt
}