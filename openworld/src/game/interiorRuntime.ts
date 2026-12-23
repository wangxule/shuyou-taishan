/**
 * W37 (task-154) content-interiors — portal-lease interior cell runtime.
 *
 * The 6 W37 interior cells are registered in world.v4/v3/v2 as `world.interiors.cells`
 * (kind: 'interior', six layers, portal + anchors). They are NOT route cells and never enter a
 * route anchor window. Per the B3 streamer design (docs/plans/B3-streamer-v2.md §6.6, lease path):
 *
 *   - the route anchor is kept (host route cells keep streaming normally);
 *   - when the player is near an interior door (portal center) OR inside the room, the runtime
 *     calls the SAME WorldStreamer instance:  streamer.acquire(interiorId, 'w37-interior',
 *     { layers: ['gameplay','visual','audio','hlod'], priority: 'critical' })
 *     → WorldStreamer.closLayers adds the host route's required [collision, navigation];
 *     everything (fetch, sha/bytes verify, Havok collider, GLB, gameplay/audio/HLOD, retry,
 *     eviction, dispose) stays owned by WorldStreamer's loaders;
 *   - when the player leaves the room and is farther than unloadRadiusM the lease is released;
 *     the cell loses its demand → the normal evictGraceMs path evicts + disposes its six layers.
 *
 * This module owns only the tiny proximity/inside state machine + the inside-change callback;
 * it never loads or disposes assets itself.
 */
import type { CellLease, StreamLayer, WorldStreamer } from '../world/worldStreamer'

export interface InteriorAnchorLike {
  id?: string
  role?: string
  position: [number, number, number]
  yawRad?: number
}

export interface InteriorLocalFrame {
  origin: [number, number, number]
  ux: number
  uz: number
  vx: number
  vz: number
  yawRad: number
}

export interface InteriorRoomLocal {
  aMin: number
  aMax: number
  bMin: number
  bMax: number
  floorY: number
}

export interface InteriorCellLike {
  id: string
  title?: string
  kind?: string
  routeId: string
  s?: [number, number]
  bounds?: { min: [number, number, number]; max: [number, number, number] }
  localFrame?: InteriorLocalFrame
  roomLocal?: InteriorRoomLocal
  anchors?: { door?: InteriorAnchorLike; entry?: InteriorAnchorLike; exit?: InteriorAnchorLike; center?: InteriorAnchorLike }
  portal?: { id?: string; center?: [number, number, number]; clearWidthM?: number; clearHeightM?: number; passable?: boolean }
  streaming?: { loadRadiusM?: number; unloadRadiusM?: number; mode?: string; owner?: string }
}

export interface InteriorChangeEvent {
  insideId: string | null
  previousInsideId: string | null
  cell: InteriorCellLike | null
}

export type InteriorPhase = 'idle' | 'loading' | 'ready' | 'failed'

export interface InteriorStateView {
  id: string
  name: string | null
  title: string | null
  phase: InteriorPhase
  inside: boolean
  distanceM: number | null
  leaseActive: boolean
  attempts: number
  error: string | null
  loadedAt: number | null
  releasedAt: number | null
  layers: Record<StreamLayer, boolean>
  portal: { center: [number, number, number] | null; clearWidthM: number | null; clearHeightM: number | null; passable: boolean }
  anchors: { door: [number, number, number] | null; entry: [number, number, number] | null; exit: [number, number, number] | null }
}

export interface InteriorsSnapshot {
  enabled: boolean
  insideId: string | null
  interiorCount: number
  leaseOwner: string
  loadRadiusM: number
  unloadRadiusM: number
  loaded: string[]
  loading: string[]
  leasing: string[]
  interiors: InteriorStateView[]
}

interface InteriorState {
  cell: InteriorCellLike
  lease: CellLease | null
  phase: InteriorPhase
  attempts: number
  error: string | null
  loadedAt: number | null
  releasedAt: number | null
  retryAt: number
  distance: number | null
  inside: boolean
  insideId: string | null
}

export interface InteriorRuntimeOptions {
  streamer: WorldStreamer
  cells?: readonly InteriorCellLike[]
  onInsideChange?: (event: InteriorChangeEvent) => void
  loadRadiusM?: number
  unloadRadiusM?: number
}

const OWNER = 'w37-interior'
const LEASE_LAYERS: StreamLayer[] = ['gameplay', 'visual', 'audio', 'hlod']
// closureLayers() adds the host route's required layers (collision + navigation) automatically.
const ALL_LAYERS: StreamLayer[] = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']
const DEFAULT_LOAD_RADIUS_M = 16
const DEFAULT_UNLOAD_RADIUS_M = 24
const RETRY_BACKOFF_MS = 3000

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
}

export class InteriorRuntime {
  readonly loadRadiusM: number
  readonly unloadRadiusM: number
  private readonly streamer: WorldStreamer
  private readonly states = new Map<string, InteriorState>()
  private readonly order: string[] = []
  private readonly onInsideChange?: (event: InteriorChangeEvent) => void
  private insideId: string | null = null
  private lastPos: { x: number; y: number; z: number } | null = null
  private lastUpdateAt = 0
  private disposed = false
  /** Total inside transitions (enter+leave) since boot: tiny evidence counter. */
  private transitions = 0

  constructor(options: InteriorRuntimeOptions) {
    this.streamer = options.streamer
    this.onInsideChange = options.onInsideChange
    this.loadRadiusM = options.loadRadiusM ?? DEFAULT_LOAD_RADIUS_M
    this.unloadRadiusM = options.unloadRadiusM ?? DEFAULT_UNLOAD_RADIUS_M
    for (const c of options.cells ?? []) {
      this.states.set(c.id, { cell: c, lease: null, phase: 'idle', attempts: 0, error: null, loadedAt: null, releasedAt: null, retryAt: 0, distance: null, inside: false, insideId: null })
      this.order.push(c.id)
    }
  }

  /** Number of registered interior cells (0 when world.interiors is absent). */
  get count(): number { return this.order.length }

  /** Current interior id (null outside). */
  insideIdNow(): string | null { return this.insideId }

  isInside(id: string): boolean { return this.insideId === id }

  cellIds(): string[] { return [...this.order] }

  private portalCenter(cell: InteriorCellLike): [number, number, number] {
    const c = cell.portal?.center ?? cell.anchors?.door?.position
    if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[2])) return [c[0], c[1], c[2]]
    if (cell.bounds) return [(cell.bounds.min[0] + cell.bounds.max[0]) / 2, (cell.bounds.min[1] + cell.bounds.max[1]) / 2, (cell.bounds.min[2] + cell.bounds.max[2]) / 2]
    return [0, 0, 0]
  }

  private isInsideCell(cell: InteriorCellLike, x: number, z: number): boolean {
    const lf = cell.localFrame, rl = cell.roomLocal
    if (lf && rl) {
      const dx = x - lf.origin[0], dz = z - lf.origin[2]
      const a = dx * lf.ux + dz * lf.uz
      const b = dx * lf.vx + dz * lf.vz
      const margin = 0.08
      return a >= rl.aMin - margin && a <= rl.aMax + margin && b >= rl.bMin - margin && b <= rl.bMax + margin
    }
    const bb = cell.bounds
    return !!bb && x >= bb.min[0] && x <= bb.max[0] && z >= bb.min[2] && z <= bb.max[2]
  }

  /** Per-tick proximity driver. Called from the route runtime (frame tick, fixed tick, simulate pump). */
  update(pos: { x: number; y?: number; z: number } | null | undefined, now = nowMs()): void {
    if (this.disposed) return
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) this.lastPos = { x: pos.x, y: pos.y ?? 0, z: pos.z }
    const p = this.lastPos
    if (!p) return
    this.lastUpdateAt = now
    let newInside: string | null = null
    for (const id of this.order) {
      const st = this.states.get(id) as InteriorState
      const c = st.cell
      const pc = this.portalCenter(c)
      const d = Math.hypot(p.x - pc[0], p.z - pc[2])
      st.distance = Math.round(d * 100) / 100
      const wasInside = st.inside
      st.inside = this.isInsideCell(c, p.x, p.z)
      if (st.inside && newInside === null) newInside = id
      if (st.inside !== wasInside) this.transitions += 1
      const loadR = c.streaming?.loadRadiusM ?? this.loadRadiusM
      const unloadR = c.streaming?.unloadRadiusM ?? this.unloadRadiusM
      const wanted = st.inside || d <= loadR
      if (st.lease && st.lease.released) st.lease = null
      if (wanted && !st.lease) {
        if (now >= st.retryAt && (st.phase !== 'failed' || st.attempts < 4)) this.acquire(st)
      } else if (!wanted && st.lease && !st.inside && d > unloadR) {
        this.release(st)
      }
    }
    if (newInside !== this.insideId) {
      const previous = this.insideId
      this.insideId = newInside
      this.transitions += 1
      try {
        this.onInsideChange?.({ insideId: newInside, previousInsideId: previous, cell: newInside ? (this.states.get(newInside)?.cell ?? null) : null })
      } catch { /* listener errors must not break the tick */ }
    }
  }

  private acquire(st: InteriorState): void {
    st.attempts += 1
    st.error = null
    st.phase = 'loading'
    let lease: CellLease
    try {
      lease = this.streamer.acquire(st.cell.id, OWNER, { layers: LEASE_LAYERS, priority: 'critical' })
    } catch (error) {
      st.phase = 'failed'
      st.error = error instanceof Error ? error.message : String(error)
      st.retryAt = nowMs() + RETRY_BACKOFF_MS
      return
    }
    st.lease = lease
    lease.ready.then(
      () => {
        if (st.lease !== lease) return
        st.phase = 'ready'
        st.loadedAt = nowMs()
        st.error = null
      },
      (error: unknown) => {
        if (st.lease !== lease) return
        st.phase = 'failed'
        st.error = error instanceof Error ? error.message : String(error)
        st.retryAt = nowMs() + RETRY_BACKOFF_MS
        st.lease = null
      },
    )
  }

  private release(st: InteriorState): void {
    const lease = st.lease
    st.lease = null
    st.phase = 'idle'
    st.releasedAt = nowMs()
    st.inside = false
    try { lease?.release() } catch { /* best effort */ }
  }

  /** Explicit release (e.g. leaving the zone) — normal eviction grace then unloads the cell. */
  releaseAll(): void {
    for (const id of this.order) {
      const st = this.states.get(id)
      if (st?.lease) this.release(st)
    }
  }

  /**
   * Test/dev helper: make sure the interior cell is fully loaded through the streamer lease.
   * Resolves true when the 6 layers of the interior are ready (streamer.getLayer collision+visual...).
   */
  async ensureLoaded(id: string, timeoutMs = 20000): Promise<boolean> {
    const st = this.states.get(id)
    if (!st) return false
    if (!st.lease) this.acquire(st)
    const t0 = nowMs()
    while (nowMs() - t0 < timeoutMs) {
      if (this.isLoaded(id)) return true
      if (st.phase === 'failed') return false
      await new Promise((r) => setTimeout(r, 30))
      // keep the streamer pump moving: the caller's frame loop / awaitTicket usually does this,
      // but ensureLoaded() may be called from a bare page.evaluate await.
      try { this.streamer.tick(30) } catch { /* disposed */ }
    }
    return false
  }

  isLoaded(id: string): boolean {
    for (const layer of ALL_LAYERS) if (!this.streamer.getLayer(id, layer)) return false
    return true
  }

  snapshot(): InteriorsSnapshot {
    const interiors: InteriorStateView[] = []
    const loaded: string[] = [], loading: string[] = [], leasing: string[] = []
    for (const id of this.order) {
      const st = this.states.get(id) as InteriorState
      const layers = {} as Record<StreamLayer, boolean>
      for (const layer of ALL_LAYERS) layers[layer] = !!this.streamer.getLayer(id, layer)
      if (ALL_LAYERS.every((l) => layers[l])) loaded.push(id)
      if (st.phase === 'loading') loading.push(id)
      if (st.lease && !st.lease.released) leasing.push(id)
      const a = st.cell.anchors
      interiors.push({
        id,
        name: st.cell.title ?? st.cell.id,
        title: st.cell.title ?? null,
        phase: st.phase,
        inside: st.inside,
        distanceM: st.distance,
        leaseActive: !!st.lease && !st.lease.released,
        attempts: st.attempts,
        error: st.error,
        loadedAt: st.loadedAt === null ? null : Math.round(st.loadedAt),
        releasedAt: st.releasedAt === null ? null : Math.round(st.releasedAt),
        layers,
        portal: {
          center: st.cell.portal?.center ?? null,
          clearWidthM: st.cell.portal?.clearWidthM ?? null,
          clearHeightM: st.cell.portal?.clearHeightM ?? null,
          passable: st.cell.portal?.passable !== false,
        },
        anchors: { door: a?.door?.position ?? null, entry: a?.entry?.position ?? null, exit: a?.exit?.position ?? null },
      })
    }
    return {
      enabled: this.order.length > 0,
      insideId: this.insideId,
      interiorCount: this.order.length,
      leaseOwner: OWNER,
      loadRadiusM: this.loadRadiusM,
      unloadRadiusM: this.unloadRadiusM,
      loaded, loading, leasing, interiors,
    }
  }

  /** compact counters for e2e evidence. */
  stats(): { insideId: string | null; transitions: number; loaded: number; leasing: number; lastUpdateAt: number } {
    let loaded = 0, leasing = 0
    for (const id of this.order) { if (this.isLoaded(id)) loaded++; const st = this.states.get(id); if (st?.lease && !st.lease.released) leasing++ }
    return { insideId: this.insideId, transitions: this.transitions, loaded, leasing, lastUpdateAt: Math.round(this.lastUpdateAt) }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.releaseAll()
    this.insideId = null
  }
}

export function interiorCellListFromManifest(manifest: unknown): InteriorCellLike[] {
  const m = manifest as { interiors?: { cells?: InteriorCellLike[] } } | null | undefined
  return Array.isArray(m?.interiors?.cells) ? m!.interiors!.cells! : []
}
