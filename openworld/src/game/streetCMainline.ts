/**
 * W18 / task-127 — 关帝庙→红门 原古风商铺街回主线 (street-c-mainline) runtime.
 *
 * Loads the re-lofted original M11-C1 street built by scripts/build-street-c-mainline.mjs:
 * 3 chunk GLBs + 3 solid-collider docs + 1 wide ±5.5 m ground ramp over full arc s≈1677.7–1891.6.
 * Same additive contract as cityStreet.ts: only the full route, never edits world.v2/v3/guide.
 * Own Havok bodies are instantiated with world physicsWorld.instantiateCollisionDocument.
 *
 * app wiring: createStreetCMainline(scene) -> tick(lastS) -> snapshot(); setEnabled; dispose.
 * createStreetCMainline rejects on manifest/ground errors; chunk errors are isolated in state.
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
import {
  type CityStreetRange,
  type CityStreetRangeContract,
  type CityStreetChunkManifest,
  type CityStreetChunkView,
  type CityStreetGroundView,
  type CityStreetChunkState,
} from './cityStreetContract.ts'

export const STREET_C_MAINLINE_SCHEMA_VERSION = 'street-c-mainline-1'
export const STREET_C_MAINLINE_RUNTIME_VERSION = 'street-c-mainline-runtime-1'
export const STREET_C_MAINLINE_BASE_URL = './data/street-c-mainline/'
export const STREET_C_MAINLINE_MANIFEST_FILE = 'manifest.json'

export interface StreetCMainlineManifest {
  schemaVersion: string
  id: string
  title: string
  generatedAt?: string
  generator?: string
  routeId?: string
  range: CityStreetRange
  streetRange: CityStreetRangeContract
  streaming: { lookBehindM: number; lookAheadM: number; chunkCount: number }
  chunks: CityStreetChunkManifest[]
  groundCollider: { url: string; bytes: number; sha256: string; rows: number; lats: number; latsM: number[]; dys: number[]; fromS: number; toS: number }
  counts?: Record<string, unknown>
  portals?: unknown[]
  verification?: Record<string, unknown>
  vegetationExclusion?: Record<string, unknown>
  sources?: unknown[]
}

export interface StreetCMainlineSnapshot {
  schemaVersion: string
  id: string
  title: string
  enabled: boolean
  disposed: boolean
  lastS: number | null
  range: CityStreetRange
  streetRange: CityStreetRangeContract
  streaming: { lookBehindM: number; lookAheadM: number }
  chunkCount: number
  chunks: CityStreetChunkView[]
  activeChunks: string[]
  loadedChunks: string[]
  loadingChunks: string[]
  errorChunks: string[]
  meshCount: number
  visibleMeshCount: number
  triangleCount: number
  visibleTriangles: number
  colliderBodies: number
  loadMs: number
  ground: CityStreetGroundView
  errors: string[]
  source: string
}

export interface StreetCMainlineOptions { baseUrl?: string; fetchImpl?: typeof fetch }
export interface StreetCMainlineRuntime {
  readonly manifest: StreetCMainlineManifest
  tick(s: number): void
  setEnabled(enabled: boolean): boolean
  snapshot(): StreetCMainlineSnapshot
  dispose(): void
}

function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v) }
function num(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) }

/** Parse + validate the street-c-mainline manifest. */
export function parseStreetCMainlineManifest(raw: unknown): StreetCMainlineManifest {
  if (!isRecord(raw)) throw new Error('streetC: manifest is not an object')
  if (raw.schemaVersion !== STREET_C_MAINLINE_SCHEMA_VERSION) throw new Error('streetC: schemaVersion ' + JSON.stringify(raw.schemaVersion) + ' !== ' + STREET_C_MAINLINE_SCHEMA_VERSION)
  const range = raw.range as Record<string, unknown> | undefined
  if (!isRecord(range) || !num(range.fromS) || !num(range.toS) || !(range.toS > range.fromS)) throw new Error('streetC: manifest.range invalid')
  const sr = raw.streetRange
  if (!isRecord(sr)) throw new Error('streetC: manifest.streetRange missing')
  for (const k of ['fromS', 'toS', 'groundFromS', 'groundToS', 'laneHalfM', 'groundHalfM', 'facadeLateralM']) if (!num((sr as Record<string, unknown>)[k])) throw new Error('streetC: streetRange.' + k + ' missing')
  const streaming = raw.streaming
  if (!isRecord(streaming) || !num(streaming.lookBehindM) || !num(streaming.lookAheadM)) throw new Error('streetC: manifest.streaming invalid')
  const chunks = raw.chunks
  if (!Array.isArray(chunks) || chunks.length < 1) throw new Error('streetC: manifest.chunks missing')
  let cursor = range.fromS; const seen = new Set<string>()
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i] as Record<string, unknown>
    if (!isRecord(c) || typeof c.id !== 'string' || !c.id) throw new Error('streetC: chunk ' + i + ' id missing')
    if (seen.has(c.id)) throw new Error('streetC: duplicate chunk id ' + c.id); seen.add(c.id)
    if (!num(c.fromS) || !num(c.toS) || c.toS <= c.fromS) throw new Error('streetC: chunk ' + c.id + ' s-range invalid')
    if (Math.abs(c.fromS - cursor) > 0.01) throw new Error('streetC: chunk ' + c.id + ' not contiguous from ' + cursor + ' (got ' + c.fromS + ')')
    cursor = c.toS
    for (const k of ['glb', 'collider', 'glbSha256', 'colliderSha256']) if (typeof c[k] !== 'string' || !(c[k] as string)) throw new Error('streetC: chunk ' + c.id + ' missing ' + k)
    for (const k of ['glbBytes', 'triangles', 'vertices', 'colliderProxies']) if (!num(c[k])) throw new Error('streetC: chunk ' + c.id + ' missing ' + k)
  }
  if (Math.abs(cursor - range.toS) > 0.01) throw new Error('streetC: chunks end at ' + cursor + ', range.toS=' + range.toS)
  const gc = raw.groundCollider
  if (!isRecord(gc) || typeof gc.url !== 'string' || !num(gc.fromS) || !num(gc.toS)) throw new Error('streetC: manifest.groundCollider invalid')
  if (gc.fromS > range.fromS || gc.toS < range.toS) throw new Error('streetC: groundCollider must span at least the street range')
  return raw as unknown as StreetCMainlineManifest
}

/** Active chunks for full route s: [fromS-lookBehind, toS+lookAhead]. */
export function streetCMainlineChunkWindow(m: Pick<StreetCMainlineManifest, 'chunks' | 'streaming'>, s: number): string[] {
  if (!Number.isFinite(s)) return []
  const behind = m.streaming?.lookBehindM ?? 30, ahead = m.streaming?.lookAheadM ?? 70
  return m.chunks.filter((c) => s >= c.fromS - behind && s <= c.toS + ahead).map((c) => c.id)
}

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

class StreetCMainlineRuntimeImpl implements StreetCMainlineRuntime {
  readonly manifest: StreetCMainlineManifest
  private readonly scene: Scene
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly chunks: ChunkRuntime[]
  private readonly createdAt: number
  private enabled = true
  private disposed = false
  private lastS: number | null = null
  private readonly errors: string[] = []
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

  constructor(scene: Scene, manifest: StreetCMainlineManifest, baseUrl: string, fetchImpl: typeof fetch) {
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
    try { activeIds = streetCMainlineChunkWindow(this.manifest, s) } catch { activeIds = [] }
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
        try { m.name = 'streetC:' + c.id + ':' + m.name } catch { /* name is readonly on some builds */ }
        try { m.metadata = { ...(m.metadata || {}), streetC: true, chunkId: c.id } } catch { /* metadata optional */ }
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

  setEnabled(enabled: boolean): boolean {
    this.enabled = !!enabled
    this.applyVisibility()
    return this.enabled
  }

  snapshot(): StreetCMainlineSnapshot {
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
      schemaVersion: STREET_C_MAINLINE_RUNTIME_VERSION,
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
      source: joinUrl(this.baseUrl, STREET_C_MAINLINE_MANIFEST_FILE),
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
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
export async function createStreetCMainline(scene: Scene, options: StreetCMainlineOptions = {}): Promise<StreetCMainlineRuntime> {
  if (!scene) throw new Error('streetC: a Babylon scene is required')
  const baseUrl = options.baseUrl ?? STREET_C_MAINLINE_BASE_URL
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init))
  const url = joinUrl(baseUrl, STREET_C_MAINLINE_MANIFEST_FILE)
  const res = await fetchImpl(url)
  if (!res.ok) throw new Error('streetC: manifest HTTP ' + res.status + ' for ' + url)
  let raw: unknown
  try { raw = await res.json() } catch (e) { throw new Error('streetC: manifest JSON invalid: ' + errText(e)) }
  const manifest = parseStreetCMainlineManifest(raw)
  const rt = new StreetCMainlineRuntimeImpl(scene, manifest, baseUrl, fetchImpl)
  await rt.loadGround()
  return rt
}