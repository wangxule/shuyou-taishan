/**
 * WorldStreamer v2 - engine-free streaming core (B3, docs/plans/B3-streamer-v2.md).
 *
 * This module owns ALL streaming state: anchor -> desired window -> layer demand ->
 * queued / loading / backoff / ready / failed -> commit / evict. It imports no
 * renderer/physics package and no DOM API, and has no wall-clock dependency: time
 * only advances through tick(dtMs), jitter only through the injected random().
 *
 * Scope of this file (task-8): the pure core plus its public contract types. The
 * B3 plan names streamerContract.ts as a future split; while only new files are
 * allowed this module keeps the types exported from one place so the later split
 * is a mechanical move.
 *
 * Implementation notes (B3 M2 core):
 * - Time is logical: tick(dtMs) clamps to 0..250 ms and is the only clock. jitter
 *   comes only from the injected random(). tickBudgetMs is carried for config
 *   compatibility but is NOT enforced (a unit clock cannot measure wall time).
 * - WorldFetch / JSON LRU is a separate module in the plan; snapshot.cache is
 *   reported as zeros here (no JSON cache is owned by this file).
 * - Budget eviction only targets non-anchor-window cells without a hard protection
 *   (lease, ensure/request ticket, hold, deps, current gate cell). Required layers
 *   always dispatch; going over maxTotalBytes is reported via stream.budget.
 * - preload is a soft demand: budget pressure drops it first (settled resolves).
 * - A required layer terminal failure halts the cell (no new work) until
 *   retry(cellId) clears the failure and re-queues demanded layers.
 * - The EventBus-like `events` is listener-isolated: a throwing subscriber is
 *   reported as stream.error and never breaks later listeners or scheduling.
 */

import type { WorldLayer, WorldLayerRecord } from './worldContract.ts'

// ---------------------------------------------------------------------------
// Layers, bands, priorities
// ---------------------------------------------------------------------------

export const STREAM_LAYERS = ['gameplay', 'collision', 'navigation', 'visual', 'audio', 'hlod'] as const
export type StreamLayer = (typeof STREAM_LAYERS)[number]

/** The default complete gate triad (B3 acceptance fixture). */
export const GATE_LAYERS: readonly StreamLayer[] = ['gameplay', 'collision', 'navigation']

export const LAYER_RANK: Record<StreamLayer, number> = {
  gameplay: 0,
  collision: 1,
  navigation: 2,
  visual: 3,
  audio: 4,
  hlod: 5,
}

/** Fixed dispose order required by the plan: presentation first, collision last. */
export const EVICT_DISPOSE_ORDER: readonly StreamLayer[] = [
  'hlod', 'audio', 'visual', 'gameplay', 'navigation', 'collision',
]

export const STREAM_BANDS = ['gate', 'ahead-gate', 'current-visual', 'ahead-visual', 'preload', 'idle'] as const
export type LoadBand = (typeof STREAM_BANDS)[number]

const BAND_RANK: Record<LoadBand, number> = {
  gate: 0,
  'ahead-gate': 1,
  'current-visual': 2,
  'ahead-visual': 3,
  preload: 4,
  idle: 5,
}

export const DEMAND_PRIORITIES = ['critical', 'high', 'normal', 'low'] as const
export type DemandPriority = (typeof DEMAND_PRIORITIES)[number]

/** priority -> scheduling band for explicit demand (ensure/acquire default critical). */
const PRIORITY_BAND: Record<DemandPriority, LoadBand> = {
  critical: 'gate',
  high: 'ahead-gate',
  normal: 'ahead-visual',
  low: 'preload',
}

export type CellKind = 'route' | 'plaza' | 'interior' | 'hlod'
export type EvictReason = 'behind' | 'far' | 'budget' | 'route-switch' | 'dispose' | 'teleport'
export type LayerStatus = 'idle' | 'queued' | 'loading' | 'backoff' | 'ready' | 'failed'

export const EVICT_REASONS: readonly EvictReason[] = ['behind', 'far', 'budget', 'route-switch', 'dispose', 'teleport']

// ---------------------------------------------------------------------------
// Manifest shapes consumed by the streamer (B3 additive fields are optional)
// ---------------------------------------------------------------------------

export interface WorldBounds {
  min: [number, number, number]
  max: [number, number, number]
}

export interface CellPrefetch {
  aheadM?: number
  keepBehindM?: number
}

export interface CellBudget {
  maxVisualBytes?: number
  maxTotalBytes?: number
}

/**
 * Structural superset of worldContract.WorldCell. The optional fields are the B3
 * additive contract (§4): kind / bounds / deps / prefetch / budgets.
 */
export interface StreamCell {
  id: string
  routeId: string
  title?: string
  s?: [number, number]
  contentHash?: string
  kind?: CellKind
  bounds?: WorldBounds
  deps?: string[]
  prefetch?: CellPrefetch
  budgets?: CellBudget
  layers: Partial<Record<StreamLayer, WorldLayer | null>>
  stats?: { visualBytes?: number; triangles?: number; [key: string]: unknown }
}

export interface StreamRouteStreaming {
  lookaheadM?: number
  unloadBehindM?: number
  keepBehindM?: number
  groundOverlapM?: number
  maxConcurrent?: number
  requiredLayers?: StreamLayer[]
  visualLookaheadM?: number
  layerTimeoutMs?: number
  stallAfterMs?: number
  evictGraceMs?: number
  teleportHoldMs?: number
  retry?: { maxAttempts?: number; baseMs?: number; maxMs?: number; jitter?: number }
  budgets?: { maxVisualBytes?: number; maxTotalBytes?: number }
}

export interface StreamRoute {
  id: string
  title?: string
  kind?: string
  sMin: number
  sMax: number
  spawn?: { s: number }
  streaming?: StreamRouteStreaming | null
  cells: StreamCell[]
}

/**
 * What WorldStreamer needs from WorldDatabase. The current WorldDatabase
 * (route/cell + manifest) is structurally assignable to this; the optional
 * resolveLayerUrl is used when WorldDatabase grows it in M1.
 */
export interface StreamerDatabase {
  route(id: string): StreamRoute
  cell(id: string): StreamCell
  manifest?: { routes?: readonly StreamRoute[] }
  resolveLayerUrl?(record: WorldLayerRecord): string
}

// ---------------------------------------------------------------------------
// Anchors
// ---------------------------------------------------------------------------

export type RouteAnchor = { kind: 'route'; routeId: string; s: number; dirSign?: 1 | -1 }
export type PointAnchor = { kind: 'point'; routeId?: string; x: number; z: number; radiusM?: number }
export type CellsAnchor = { kind: 'cells'; routeId?: string; cellIds: string[] }
export type Anchor = RouteAnchor | PointAnchor | CellsAnchor

export type SetAnchorOptions = { teleport?: boolean; holdPreviousMs?: number }
export type TeleportOptions = { holdPreviousMs?: number }
export type AbortTarget = 'all' | string | StreamRequest

// ---------------------------------------------------------------------------
// Loader protocol
// ---------------------------------------------------------------------------

export interface ResolvedWorldLayerRecord extends WorldLayerRecord {
  resolvedUrl: string
}

export interface LayerLoadInput {
  cell: StreamCell
  layer: StreamLayer
  format: string
  records: ReadonlyArray<ResolvedWorldLayerRecord>
  /** 1-based attempt number for this cell x layer cycle. */
  attempt: number
  signal: AbortSignal
  onProgress(loadedBytes: number, totalBytes: number): void
}

export interface LayerLoader<R = unknown> {
  load(input: LayerLoadInput): Promise<R> | R
  dispose(resource: R, info: { cellId: string; layer: StreamLayer }): void | Promise<void>
  /** Optional post-load validation (schema / record ids). Throw to fail the attempt. */
  validate?(resource: R, input: LayerLoadInput): void
}

export type LayerLoaderMap = Partial<Record<StreamLayer, LayerLoader<any>>>

// ---------------------------------------------------------------------------
// Config and defaults (§8.3 starting values; override via constructor config)
// ---------------------------------------------------------------------------

export interface StreamerConfig {
  lookaheadM: number
  keepBehindM: number
  visualLookaheadM: number
  maxConcurrent: number
  maxAttempts: number
  retryBaseMs: number
  retryMaxMs: number
  retryJitter: number
  layerTimeoutMs: number
  stallAfterMs: number
  evictGraceMs: number
  teleportHoldMs: number
  anchorEpsilonM: number
  tickBudgetMs: number
  maxVisualBytes: number
  maxTotalBytes: number
  jsonCacheBytes: number
  eventRing: number
  disposeWaitMs: number
}

export const DEFAULT_STREAMER_CONFIG: StreamerConfig = {
  lookaheadM: 150,
  keepBehindM: 75,
  visualLookaheadM: 150,
  maxConcurrent: 2,
  maxAttempts: 3,
  retryBaseMs: 400,
  retryMaxMs: 8000,
  retryJitter: 0.2,
  layerTimeoutMs: 15000,
  stallAfterMs: 3000,
  evictGraceMs: 2000,
  teleportHoldMs: 5000,
  anchorEpsilonM: 2,
  tickBudgetMs: 4,
  maxVisualBytes: 32 * 1024 * 1024,
  maxTotalBytes: 48 * 1024 * 1024,
  jsonCacheBytes: 8 * 1024 * 1024,
  eventRing: 200,
  disposeWaitMs: 2000,
}

export interface StreamerOptions {
  db: StreamerDatabase
  loaders: LayerLoaderMap
  config?: Partial<StreamerConfig>
  /** Jitter-only randomness in [0,1). Injected for deterministic tests. */
  random?: () => number
}

// ---------------------------------------------------------------------------
// Tickets and errors
// ---------------------------------------------------------------------------

export interface CellReady {
  cellId: string
  layers: readonly StreamLayer[]
  bytes: number
  ms: number
}

export interface CellLease {
  readonly id: number
  readonly cellId: string
  readonly owner: string
  readonly layers: readonly StreamLayer[]
  readonly ready: Promise<CellReady>
  readonly released: boolean
  readonly stale: boolean
  release(): void
}

export interface StreamRequest {
  readonly id: number
  readonly cellId: string
  readonly layers: readonly StreamLayer[]
  readonly promise: Promise<CellReady>
  cancel(reason?: string): void
  /** Optional diagnostic: 'request' | 'ensure' | 'lease' | 'expedition'. */
  readonly kind?: string
}

export interface PreloadTicket {
  readonly cells: readonly string[]
  readonly settled: Promise<void>
  cancel(): void
}

export type PreloadItem = string | { cellId: string; layers?: StreamLayer[] }

export type StreamErrorCode =
  | 'http'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'cancelled'
  | 'superseded'
  | 'hash-mismatch'
  | 'schema'
  | 'loader'
  | 'missing-layer'
  | 'route-changed'
  | 'disposed'

export const STREAM_ERROR_CODES: readonly StreamErrorCode[] = [
  'http', 'network', 'timeout', 'aborted', 'cancelled', 'superseded', 'hash-mismatch',
  'schema', 'loader', 'missing-layer', 'route-changed', 'disposed',
]

export function isStreamErrorCode(value: unknown): value is StreamErrorCode {
  return typeof value === 'string' && (STREAM_ERROR_CODES as readonly string[]).includes(value)
}

export interface StreamErrorOptions {
  cellId?: string
  layer?: StreamLayer
  attempt?: number
  retryable?: boolean
  status?: number
  url?: string
  cause?: unknown
}

export function defaultRetryable(code: StreamErrorCode, status?: number): boolean {
  if (code === 'http') return status === undefined ? true : status === 408 || status === 429 || status >= 500
  if (code === 'network' || code === 'timeout' || code === 'loader') return true
  if (code === 'hash-mismatch' || code === 'schema') return true
  return false
}

export class StreamError extends Error {
  readonly code: StreamErrorCode
  readonly cellId?: string
  readonly layer?: StreamLayer
  readonly attempt?: number
  readonly retryable: boolean
  readonly status?: number
  readonly url?: string

  constructor(code: StreamErrorCode, message?: string, options: StreamErrorOptions = {}) {
    super(message ?? code)
    this.name = 'StreamError'
    this.code = code
    this.cellId = options.cellId
    this.layer = options.layer
    this.attempt = options.attempt
    this.retryable = options.retryable ?? defaultRetryable(code, options.status)
    this.status = options.status
    this.url = options.url
    if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause
  }
}

// ---------------------------------------------------------------------------
// Events (§5.2) - every event carries a monotonically increasing seq + internal at.
// ---------------------------------------------------------------------------

export interface StreamEventBase {
  seq: number
  at: number
}

export interface CellRequestedEvent extends StreamEventBase {
  type: 'cell.requested'
  cellId: string
  layers: StreamLayer[]
  cause: string
}

export interface LayerStartEvent extends StreamEventBase {
  type: 'layer.start'
  cellId: string
  layer: StreamLayer
  attempt: number
  band: LoadBand
  bytes: number
}

export interface LayerReadyEvent extends StreamEventBase {
  type: 'layer.ready'
  cellId: string
  layer: StreamLayer
  attempt: number
  ms: number
  bytes: number
}

export interface LayerFailedEvent extends StreamEventBase {
  type: 'layer.failed'
  cellId: string
  layer: StreamLayer
  attempt: number
  code: StreamErrorCode
  terminal: boolean
  retryInMs?: number
  message?: string
}

export interface CellLoadedEvent extends StreamEventBase {
  type: 'cell.loaded'
  cellId: string
  requiredLayers: StreamLayer[]
  bytes: number
  ms: number
}

export interface CellVisualReadyEvent extends StreamEventBase {
  type: 'cell.visualReady'
  cellId: string
  ms: number
}

export interface CellFailedEvent extends StreamEventBase {
  type: 'cell.failed'
  cellId: string
  layer: StreamLayer
  code: StreamErrorCode
  attempts: number
  message: string
}

export interface CellCancelledEvent extends StreamEventBase {
  type: 'cell.cancelled'
  cellId: string
  layer?: StreamLayer
  reason: string
}

export interface CellEvictedEvent extends StreamEventBase {
  type: 'cell.evicted'
  cellId: string
  bytes: number
  reason: EvictReason
}

export interface StreamStalledEvent extends StreamEventBase {
  type: 'stream.stalled'
  anchor: Anchor
  waitingFor: Array<{ cellId: string; layer: StreamLayer }>
  waitedMs: number
}

export interface StreamBudgetEvent extends StreamEventBase {
  type: 'stream.budget'
  loadedBytes: number
  reservedBytes: number
  budgetBytes: number
  skipped: number
  reason?: string
}

export interface StreamIdleEvent extends StreamEventBase {
  type: 'stream.idle'
}

export interface StreamErrorEvent extends StreamEventBase {
  type: 'stream.error'
  phase: string
  message: string
  cellId?: string
  layer?: StreamLayer
}

export interface StreamerEventMap {
  'cell.requested': CellRequestedEvent
  'layer.start': LayerStartEvent
  'layer.ready': LayerReadyEvent
  'layer.failed': LayerFailedEvent
  'cell.loaded': CellLoadedEvent
  'cell.visualReady': CellVisualReadyEvent
  'cell.failed': CellFailedEvent
  'cell.cancelled': CellCancelledEvent
  'cell.evicted': CellEvictedEvent
  'stream.stalled': StreamStalledEvent
  'stream.budget': StreamBudgetEvent
  'stream.idle': StreamIdleEvent
  'stream.error': StreamErrorEvent
}

export type StreamerEvent = StreamerEventMap[keyof StreamerEventMap]
export type StreamerEventType = keyof StreamerEventMap

export const STREAMER_EVENT_TYPES: readonly StreamerEventType[] = [
  'cell.requested', 'layer.start', 'layer.ready', 'layer.failed', 'cell.loaded',
  'cell.visualReady', 'cell.failed', 'cell.cancelled', 'cell.evicted',
  'stream.stalled', 'stream.budget', 'stream.idle', 'stream.error',
]

/**
 * Listener-isolated typed bus with the same surface as core/eventBus.ts.
 * Unlike the minimal EventBus it catches each listener exception and reports it
 * (the streamer turns that into stream.error) so one bad subscriber can never
 * break scheduling or starve later listeners.
 */
export class StreamerEventBus<Events extends object> {
  private readonly listeners = new Map<keyof Events, Set<(payload: any) => void>>()
  private readonly onListenerError?: (type: keyof Events, error: unknown) => void

  constructor(onListenerError?: (type: keyof Events, error: unknown) => void) {
    this.onListenerError = onListenerError
  }

  on<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): () => void {
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    const wrapped = fn as (payload: any) => void
    set.add(wrapped)
    return () => { this.listeners.get(type)?.delete(wrapped) }
  }

  once<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): () => void {
    const off = this.on(type, (payload) => { off(); fn(payload) })
    return off
  }

  off<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): void {
    this.listeners.get(type)?.delete(fn as (payload: any) => void)
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.listeners.get(type)
    if (!set || set.size === 0) return
    for (const fn of [...set]) {
      try { fn(payload) } catch (err) {
        try { this.onListenerError?.(type, err) } catch { /* never let reporting break dispatch */ }
      }
    }
  }

  clear(): void { this.listeners.clear() }
}

// ---------------------------------------------------------------------------
// Snapshot / state read models (§6.5)
// ---------------------------------------------------------------------------

export interface StreamerCounters {
  attempts: number
  retries: number
  cancels: number
  evictions: number
  stalls: number
  dedupeHits: number
  budgetSkips: number
  preemptions: number
  acquires: number
  releases: number
  /** Extra diagnostics beyond the plan table (safe additive fields). */
  timeouts: number
  budgetOverruns: number
  listenerErrors: number
  staleDiscards: number
}

export interface StreamerSnapshot {
  anchor: Anchor | null
  epoch: number
  paused: boolean
  disposed: boolean
  loaded: string[]
  desired: string[]
  visualLoaded: string[]
  pending: Array<{ cellId: string; layer: StreamLayer; attempt: number; band: LoadBand }>
  failed: Array<{ cellId: string; layer: StreamLayer; code: StreamErrorCode; attempts: number }>
  leases: Array<{ leaseId: number; cellId: string; owner: string }>
  loadedBytes: number
  reservedBytes: number
  peakBytes: number
  budgetBytes: number
  active: number
  counters: StreamerCounters
  cache: { jsonBytes: number; hits: number; misses: number }
  events: StreamerEvent[]
}

export interface CellLayerSnapshot {
  layer: StreamLayer
  status: LayerStatus
  attempt: number
  bytes: number
  band: LoadBand
  readyAt?: number
  retryAt?: number
  error?: { code: StreamErrorCode; message: string; retryable: boolean; attempt?: number }
}

export interface CellSnapshot {
  cellId: string
  routeId: string
  kind: CellKind
  desired: boolean
  requested: boolean
  loaded: boolean
  visualReady: boolean
  halted: boolean
  requiredLayers: StreamLayer[]
  bytes: number
  leaseCount: number
  leftAt?: number
  holdUntil?: number
  layers: Partial<Record<StreamLayer, CellLayerSnapshot>>
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function num(value: unknown, fallback: number): number {
  return isFiniteNumber(value) ? value : fallback
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return typeof error === 'string' ? error : String(error)
}

function cloneData<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value)) as T
}

function uniqueLayers(layers: readonly StreamLayer[]): StreamLayer[] {
  const seen = new Set<StreamLayer>()
  const out: StreamLayer[] = []
  for (const layer of layers) {
    if (STREAM_LAYERS.includes(layer) && !seen.has(layer)) { seen.add(layer); out.push(layer) }
  }
  return out
}

function layerBytes(layer: WorldLayer | null | undefined): number {
  if (!layer) return 0
  const records = Array.isArray(layer.records) ? layer.records : []
  if (records.length) {
    let sum = 0
    for (const record of records) sum += num(record.bytes, 0)
    return sum
  }
  return num(layer.bytes, 0)
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  return (error as { name?: unknown }).name === 'AbortError'
}


function pointInBounds(x: number, z: number, bounds: WorldBounds): boolean {
  // Half-open on XZ per plan §6.2: min <= v < max.
  return bounds.min[0] <= x && x < bounds.max[0] && bounds.min[2] <= z && z < bounds.max[2]
}

function rectDistanceToPoint(x: number, z: number, bounds: WorldBounds): number {
  const dx = x < bounds.min[0] ? bounds.min[0] - x : (x > bounds.max[0] ? x - bounds.max[0] : 0)
  const dz = z < bounds.min[2] ? bounds.min[2] - z : (z > bounds.max[2] ? z - bounds.max[2] : 0)
  return Math.sqrt(dx * dx + dz * dz)
}

function intervalDistance(s: number, interval: [number, number]): number {
  if (s < interval[0]) return interval[0] - s
  if (s > interval[1]) return s - interval[1]
  return 0
}

/**
 * Strict route-cell lookup (§5.4):
 *   s < sMin || s > sMax -> null
 *   s === sMax           -> last route cell (closed endpoint)
 *   otherwise            -> unique route cell with s[0] <= s < s[1]
 * Never clamps. Only kind === 'route' (or kind omitted) is considered: a route
 * anchor must never auto-select interior/plaza/hlod cells.
 */
export function routeCellAtS(route: StreamRoute, s: number): StreamCell | null {
  if (!isFiniteNumber(s)) return null
  if (s < route.sMin || s > route.sMax) return null
  const routeCells = route.cells.filter((cell) => (cell.kind ?? 'route') === 'route' && Array.isArray(cell.s))
  if (routeCells.length === 0) return null
  if (s === route.sMax) {
    const ordered = [...routeCells].sort((a, b) => (a.s as [number, number])[0] - (b.s as [number, number])[0])
    return ordered[ordered.length - 1] ?? null
  }
  for (const cell of routeCells) {
    const interval = cell.s as [number, number]
    if (interval[0] <= s && s < interval[1]) return cell
  }
  return null
}

/** Route cells whose s interval intersects the open window (s0, s1). */
export function routeCellsInS(route: StreamRoute, s0: number, s1: number): StreamCell[] {
  const out: StreamCell[] = []
  for (const cell of route.cells) {
    if ((cell.kind ?? 'route') !== 'route') continue
    const interval = cell.s
    if (!Array.isArray(interval)) continue
    if (interval[1] > s0 && interval[0] < s1) out.push(cell)
  }
  return out
}

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

type TicketKind = 'request' | 'ensure' | 'lease' | 'expedition'

interface LayerSlot {
  layer: StreamLayer
  status: LayerStatus
  queuedSeq: number
  /** Failed attempts consumed in the current retry cycle (0 after success/cancel). */
  failures: number
  attemptNo: number
  attemptId: number
  queuedAt?: number
  startedAt?: number
  readyAt?: number
  retryAt?: number
  resource?: unknown
  bytes: number
  error?: StreamError
  band: LoadBand
  budgetBlocked: boolean
  overrunReported: boolean
  lastAttempt: number
}

interface CellState {
  id: string
  cell: StreamCell
  routeId: string
  layers: Record<StreamLayer, LayerSlot>
  desired: boolean
  requestedEmitted: boolean
  loaded: boolean
  loadedAt?: number
  loadStartAt?: number
  visualReady: boolean
  visualReadyAt?: number
  leftAt?: number
  leftReason: EvictReason
  holdUntil?: number
  holdReason?: string
  lastWantedAt: number
  /** A required layer reached terminal failure: stop new work for this cell until retry(). */
  halted: boolean
  evicting: boolean
}

interface Attempt {
  id: number
  cellId: string
  layer: StreamLayer
  attempt: number
  epoch: number
  band: LoadBand
  controller: AbortController
  startedAt: number
  timeoutAt: number
  bytes: number
  loader: LayerLoader<any>
  input: LayerLoadInput
  valid: boolean
  done: Promise<void>
}

interface TicketRecord {
  id: number
  cellId: string
  layers: StreamLayer[]
  priority: DemandPriority
  kind: TicketKind
  reason: string
  active: boolean
  settled: boolean
  startedAt: number
  ready: Promise<CellReady>
  resolveReady: (value: CellReady) => void
  rejectReady: (error: StreamError) => void
  request?: StreamRequest
  leaseId?: number
}

interface LeaseRecord {
  id: number
  cellId: string
  owner: string
  layers: StreamLayer[]
  ticketId: number
  handle: LeaseHandle
}

interface PreloadRecord {
  id: number
  cells: string[]
  layersByCell: Map<string, StreamLayer[]>
  active: boolean
  settled: boolean
  resolveSettled: () => void
  ticket: PreloadTicket
}

interface DemandEntry {
  cellId: string
  layer: StreamLayer
  band: LoadBand
  bandRank: number
  distance: number
  cause: string
}

interface AnchorPlan {
  kind: Anchor['kind']
  routeId: string | null
  dirSign: number
  plannedS: number | null
  plannedDir: number
  entries: Map<string, { distance: number; isCurrent: boolean }>
  visualAllowed: Set<string>
  currentCellId: string | null
  signature: string
  window: { ahead: number; behind: number; visualAhead: number }
}

interface QueuedTask {
  cellId: string
  layer: StreamLayer
  band: LoadBand
  bandRank: number
  layerRank: number
  distance: number
  seq: number
}

class LeaseHandle implements CellLease {
  readonly id: number
  readonly cellId: string
  readonly owner: string
  readonly layers: readonly StreamLayer[]
  readonly ready: Promise<CellReady>
  private _released = false
  private _stale = false
  private readonly onRelease: () => void

  constructor(id: number, cellId: string, owner: string, layers: StreamLayer[], ready: Promise<CellReady>, onRelease: () => void) {
    this.id = id
    this.cellId = cellId
    this.owner = owner
    this.layers = layers
    this.ready = ready
    this.onRelease = onRelease
  }

  get released(): boolean { return this._released || this._stale }
  get stale(): boolean { return this._stale }
  release(): void { this.onRelease() }
  markReleased(): void { this._released = true }
  markStale(): void { this._stale = true }
}

function emptyCounters(): StreamerCounters {
  return {
    attempts: 0, retries: 0, cancels: 0, evictions: 0, stalls: 0, dedupeHits: 0,
    budgetSkips: 0, preemptions: 0, acquires: 0, releases: 0,
    timeouts: 0, budgetOverruns: 0, listenerErrors: 0, staleDiscards: 0,
  }
}

function emptyLayerSlot(layer: StreamLayer): LayerSlot {
  return {
    layer, status: 'idle', queuedSeq: 0, failures: 0, attemptNo: 0, attemptId: 0,
    bytes: 0, band: 'idle', budgetBlocked: false, overrunReported: false, lastAttempt: 0,
  }
}

export class WorldStreamer {
  readonly events: StreamerEventBus<StreamerEventMap>

  private readonly db: StreamerDatabase
  private readonly loaders: LayerLoaderMap
  private readonly provided: Partial<StreamerConfig>
  private readonly random: () => number
  private readonly eventRingSize: number
  private readonly counters: StreamerCounters

  private clock = 0
  private epoch = 0
  private anchor: Anchor | null = null
  private activeRouteId: string | null = null
  private plan: AnchorPlan | null = null
  private demand = new Map<string, DemandEntry>()
  private readonly cells = new Map<string, CellState>()
  private readonly activeAttempts = new Map<number, Attempt>()
  private readonly tickets = new Map<number, TicketRecord>()
  private readonly leases = new Map<number, LeaseRecord>()
  private readonly preloads = new Map<number, PreloadRecord>()
  private readonly routeCache = new Map<string, StreamRoute | null>()

  private ticketSeq = 0
  private leaseSeq = 0
  private preloadSeq = 0
  private attemptSeq = 0
  private enqueueSeq = 0
  private eventSeq = 0
  private eventLog: StreamerEvent[] = []
  private peakBytes = 0

  private disposed = false
  private paused = false
  private pauseReason: string | null = null
  private disposePromise: Promise<void> | null = null

  private expeditionSeq = 0
  private expedition: { seq: number; ticketId: number } | null = null

  private stallCellId: string | null = null
  private uncoveredSince: number | null = null
  private stallEmitted = false

  private wasBusy = false
  private readonly idleWaiters: Array<() => void> = []
  private listenerErrorDepth = 0
  private readonly pendingDisposals: Promise<void>[] = []

  constructor(options: StreamerOptions) {
    if (!options || !options.db) throw new TypeError('WorldStreamer needs { db, loaders }')
    this.db = options.db
    this.loaders = options.loaders ?? {}
    this.provided = options.config ? { ...options.config } : {}
    this.random = options.random ?? Math.random
    this.events = new StreamerEventBus<StreamerEventMap>((type, err) => this.reportListenerError('listener:' + String(type), err))
    this.eventRingSize = Math.max(1, Math.floor(num(this.provided.eventRing, DEFAULT_STREAMER_CONFIG.eventRing)))
    this.counters = emptyCounters()
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  on<K extends StreamerEventType>(type: K, fn: (event: StreamerEventMap[K]) => void): () => void {
    return this.events.on(type, fn)
  }

  private emit<K extends StreamerEventType>(
    type: K,
    payload: Omit<StreamerEventMap[K], keyof StreamEventBase | 'type'>,
  ): void {
    const event = { ...(payload as object), type, seq: ++this.eventSeq, at: this.clock } as unknown as StreamerEventMap[K]
    this.eventLog.push(event as StreamerEvent)
    while (this.eventLog.length > this.eventRingSize) this.eventLog.shift()
    this.events.emit(type, event)
  }

  private reportListenerError(phase: string, error: unknown): void {
    this.counters.listenerErrors += 1
    if (this.listenerErrorDepth >= 3) return
    this.listenerErrorDepth += 1
    try {
      this.emit('stream.error', { phase, message: errorMessage(error) })
    } finally {
      this.listenerErrorDepth -= 1
    }
  }

  private reportError(phase: string, error: unknown, cellId?: string, layer?: StreamLayer): void {
    const payload: { phase: string; message: string; cellId?: string; layer?: StreamLayer } = { phase, message: errorMessage(error) }
    if (cellId !== undefined) payload.cellId = cellId
    if (layer !== undefined) payload.layer = layer
    this.emit('stream.error', payload)
  }

  // -------------------------------------------------------------------------
  // Anchor / windows
  // -------------------------------------------------------------------------

  setAnchor(anchor: Anchor, options: SetAnchorOptions = {}): void {
    if (this.disposed) return
    const next = this.normalizeAnchor(anchor)
    const teleport = options.teleport === true
    if (teleport) {
      this.supersedeExpedition()
      this.epoch += 1
      const holdRoute = next.routeId ? this.tryRoute(next.routeId) : (this.activeRouteId ? this.tryRoute(this.activeRouteId) : null)
      const holdCfg = this.resolveRouteConfig(holdRoute ?? undefined)
      const holdMs = Math.max(0, options.holdPreviousMs ?? holdCfg.teleportHoldMs)
      for (const cs of this.cells.values()) {
        if (!this.isHoldable(cs)) continue
        cs.holdUntil = this.clock + holdMs
        cs.holdReason = 'teleport'
        cs.leftReason = 'teleport'
      }
    }
    this.anchor = next
    if (next.kind === 'route') this.activeRouteId = next.routeId
    else if (next.routeId) this.activeRouteId = next.routeId
    const changed = this.refreshPlan(teleport)
    if (changed) this.syncDemand()
    this.refreshIdle()
  }

  private normalizeAnchor(anchor: Anchor): Anchor {
    if (!anchor || typeof anchor !== 'object') throw new TypeError('anchor must be an object')
    if (anchor.kind === 'route') {
      if (typeof anchor.routeId !== 'string' || !anchor.routeId) throw new TypeError('route anchor needs routeId')
      const route = this.requireRoute(anchor.routeId)
      if (!isFiniteNumber(anchor.s)) throw new RangeError('route anchor s must be finite')
      if (anchor.s < route.sMin || anchor.s > route.sMax) {
        throw new RangeError('route anchor s out of range: ' + anchor.s + ' not in [' + route.sMin + ', ' + route.sMax + ']')
      }
      return { kind: 'route', routeId: anchor.routeId, s: anchor.s, dirSign: anchor.dirSign === -1 ? -1 : 1 }
    }
    if (anchor.kind === 'point') {
      if (!isFiniteNumber(anchor.x) || !isFiniteNumber(anchor.z)) throw new RangeError('point anchor needs finite x and z')
      if (anchor.routeId !== undefined) this.requireRoute(anchor.routeId)
      if (anchor.radiusM !== undefined && (!isFiniteNumber(anchor.radiusM) || anchor.radiusM < 0)) {
        throw new RangeError('point anchor radiusM must be a finite number >= 0')
      }
      const out: PointAnchor = { kind: 'point', x: anchor.x, z: anchor.z }
      if (anchor.routeId !== undefined) out.routeId = anchor.routeId
      if (anchor.radiusM !== undefined) out.radiusM = anchor.radiusM
      return out
    }
    if (anchor.kind === 'cells') {
      if (!Array.isArray(anchor.cellIds) || anchor.cellIds.length === 0) throw new RangeError('cells anchor needs at least one cell id')
      for (const id of anchor.cellIds) this.requireCell(id)
      if (anchor.routeId !== undefined) this.requireRoute(anchor.routeId)
      const out: CellsAnchor = { kind: 'cells', cellIds: [...anchor.cellIds] }
      if (anchor.routeId !== undefined) out.routeId = anchor.routeId
      return out
    }
    throw new TypeError('unknown anchor kind: ' + String((anchor as { kind?: unknown }).kind))
  }

  private isHoldable(cs: CellState): boolean {
    for (const layer of STREAM_LAYERS) {
      const status = cs.layers[layer].status
      if (status === 'ready' || status === 'loading' || status === 'queued' || status === 'backoff') return true
    }
    return false
  }

  // -------------------------------------------------------------------------
  // Demand tickets: request / ensure / acquire / release / preload
  // -------------------------------------------------------------------------

  request(
    cellId: string,
    options: { layers?: StreamLayer[]; priority?: DemandPriority; reason?: string } = {},
  ): StreamRequest {
    const priority = options.priority ?? 'normal'
    const reason = options.reason ?? 'request'
    if (this.disposed) {
      return this.rejectedRequest(cellId, options.layers ?? [], new StreamError('disposed', 'streamer disposed', { cellId }))
    }
    const cell = this.tryCell(cellId)
    if (!cell) return this.rejectedRequest(cellId, options.layers ?? [], new StreamError('schema', 'unknown cell: ' + cellId, { cellId }))
    const layers = this.closureLayers(cell, options.layers)
    const ticket = this.openTicket(cellId, layers, 'request', priority, reason)
    const publicTicket: StreamRequest = {
      id: ticket.id,
      cellId,
      layers,
      promise: ticket.ready,
      cancel: (cancelReason?: string) => this.cancelTicketById(ticket.id, cancelReason ?? reason),
      kind: 'request',
    }
    ticket.request = publicTicket
    return publicTicket
  }

  private rejectedRequest(cellId: string, requested: readonly StreamLayer[], error: StreamError): StreamRequest {
    const id = ++this.ticketSeq
    const promise = Promise.reject(error)
    promise.catch(() => { /* callers may ignore; internal catch prevents unhandled rejection */ })
    return { id, cellId, layers: uniqueLayers(requested), promise, cancel: () => {}, kind: 'rejected' }
  }

  ensure(
    cellId: string,
    layers?: StreamLayer[],
    options: { signal?: AbortSignal; priority?: DemandPriority } = {},
  ): Promise<CellReady> {
    if (this.disposed) return Promise.reject(new StreamError('disposed', 'streamer disposed', { cellId }))
    const cell = this.tryCell(cellId)
    if (!cell) return Promise.reject(new StreamError('schema', 'unknown cell: ' + cellId, { cellId }))
    const signal = options.signal
    if (signal?.aborted) return Promise.reject(new StreamError('aborted', 'ensure signal already aborted', { cellId }))
    const closed = this.closureLayers(cell, layers)
    const ticket = this.openTicket(cellId, closed, 'ensure', options.priority ?? 'critical', 'ensure')
    return new Promise<CellReady>((resolve, reject) => {
      let done = false
      const cleanup = () => { signal?.removeEventListener('abort', onAbort) }
      const onAbort = () => {
        if (done) return
        this.cancelTicketRecord(ticket, new StreamError('aborted', 'ensure aborted by caller signal', { cellId }))
        cleanup()
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true })
      ticket.ready.then(
        (value) => {
          if (done) return
          done = true
          cleanup()
          this.removeTicket(ticket.id)
          this.refreshIdle()
          resolve(value)
        },
        (error: unknown) => {
          if (done) return
          done = true
          cleanup()
          this.removeTicket(ticket.id)
          this.refreshIdle()
          reject(error)
        },
      )
    })
  }

  acquire(
    cellId: string,
    owner: string,
    options: { layers?: StreamLayer[]; priority?: DemandPriority } = {},
  ): CellLease {
    if (this.disposed) {
      return this.makeRejectedLease(cellId, owner, options.layers ?? [], new StreamError('disposed', 'streamer disposed', { cellId }))
    }
    const cell = this.tryCell(cellId)
    if (!cell) {
      return this.makeRejectedLease(cellId, owner, options.layers ?? [], new StreamError('schema', 'unknown cell: ' + cellId, { cellId }))
    }
    const closed = this.closureLayers(cell, options.layers)
    const ticket = this.openTicket(cellId, closed, 'lease', options.priority ?? 'critical', 'lease')
    const leaseId = ++this.leaseSeq
    const handle = new LeaseHandle(leaseId, cellId, owner, closed, ticket.ready, () => this.releaseLeaseById(leaseId))
    this.leases.set(leaseId, { id: leaseId, cellId, owner, layers: closed, ticketId: ticket.id, handle })
    ticket.leaseId = leaseId
    this.counters.acquires += 1
    return handle
  }

  private makeRejectedLease(cellId: string, owner: string, requested: readonly StreamLayer[], error: StreamError): CellLease {
    const id = ++this.leaseSeq
    const promise = Promise.reject(error)
    promise.catch(() => {})
    const handle = new LeaseHandle(id, cellId, owner, uniqueLayers(requested), promise, () => {})
    handle.markReleased()
    return handle
  }

  release(lease: CellLease | number): void {
    if (lease === null || lease === undefined) return
    if (typeof lease === 'number') { this.releaseLeaseById(lease); return }
    const id = (lease as { id?: unknown }).id
    if (typeof id !== 'number') return
    const rec = this.leases.get(id)
    if (!rec) return
    if (rec.handle !== lease) return
    this.releaseLeaseById(id)
  }

  private releaseLeaseById(id: number): void {
    const rec = this.leases.get(id)
    if (!rec) return
    if (rec.handle.released) { this.leases.delete(id); return }
    rec.handle.markReleased()
    this.leases.delete(id)
    this.counters.releases += 1
    const ticket = this.tickets.get(rec.ticketId)
    if (ticket && ticket.active) {
      if (!ticket.settled) {
        this.settleTicketError(ticket, new StreamError('cancelled', 'lease released before ready', { cellId: ticket.cellId }))
      }
      this.removeTicket(ticket.id)
    }
    this.syncDemand()
    this.refreshIdle()
  }

  preload(cells: PreloadItem[], options: { layers?: StreamLayer[] } = {}): PreloadTicket {
    if (this.disposed) {
      const ids = cells.map((item) => (typeof item === 'string' ? item : item.cellId))
      return { cells: ids, settled: Promise.resolve(), cancel: () => {} }
    }
    const id = ++this.preloadSeq
    const layersByCell = new Map<string, StreamLayer[]>()
    const ids: string[] = []
    for (const item of cells) {
      const cellId = typeof item === 'string' ? item : item.cellId
      if (typeof cellId !== 'string' || !cellId || layersByCell.has(cellId)) continue
      const cell = this.tryCell(cellId)
      if (!cell) continue
      const requested = typeof item === 'string' ? options.layers : (item.layers ?? options.layers)
      layersByCell.set(cellId, this.closureLayers(cell, requested))
      ids.push(cellId)
      this.ensureCellState(cellId)
    }
    let resolveSettled!: () => void
    const settled = new Promise<void>((resolve) => { resolveSettled = resolve })
    const ticket: PreloadTicket = {
      cells: ids,
      settled,
      cancel: () => this.cancelPreload(id),
    }
    const record: PreloadRecord = {
      id, cells: ids, layersByCell, active: true, settled: false, resolveSettled, ticket,
    }
    this.preloads.set(id, record)
    for (const [cellId, layers] of layersByCell) {
      for (const layer of layers) if (this.demandExistsFor(cellId, layer)) this.counters.dedupeHits += 1
    }
    this.syncDemand()
    this.settleTickets()
    this.refreshIdle()
    return ticket
  }

  private cancelPreload(id: number): void {
    const rec = this.preloads.get(id)
    if (!rec) return
    rec.active = false
    this.preloads.delete(id)
    if (!rec.settled) { rec.settled = true; rec.resolveSettled() }
    this.syncDemand()
    this.refreshIdle()
  }

  // -------------------------------------------------------------------------
  // Abort / retry / pause
  // -------------------------------------------------------------------------

  abort(target?: AbortTarget, reason = 'aborted'): void {
    if (this.disposed) return
    if (target && typeof target === 'object') {
      const t = this.tickets.get((target as StreamRequest).id)
      if (t && t.active && t.request === target) {
        this.cancelTicketRecord(t, new StreamError('cancelled', reason, { cellId: t.cellId }))
        this.syncDemand()
        this.refreshIdle()
      }
      return
    }
    const cellIds: string[] | null = target === undefined || target === 'all' ? null : [target]
    for (const ticket of [...this.tickets.values()]) {
      if (!ticket.active) continue
      if (ticket.kind === 'lease') continue
      if (cellIds && !cellIds.includes(ticket.cellId)) continue
      this.cancelTicketRecord(ticket, new StreamError('cancelled', reason, { cellId: ticket.cellId }))
    }
    for (const p of [...this.preloads.values()]) {
      if (cellIds === null || p.cells.some((id) => cellIds.includes(id))) this.cancelPreload(p.id)
    }
    const leased = new Set<string>()
    for (const rec of this.leases.values()) {
      if (rec.handle.released) continue
      for (const layer of rec.layers) leased.add(rec.cellId + '|' + layer)
    }
    const targetCells = cellIds === null ? [...this.cells.values()] : cellIds.map((id) => this.cells.get(id)).filter(Boolean) as CellState[]
    for (const cs of targetCells) {
      for (const layer of STREAM_LAYERS) {
        if (leased.has(cs.id + '|' + layer)) continue
        const slot = cs.layers[layer]
        if (slot.status === 'queued' || slot.status === 'backoff') {
          slot.status = 'idle'
          slot.failures = 0
          slot.retryAt = undefined
          slot.error = undefined
          slot.queuedSeq = 0
          this.counters.cancels += 1
          this.emit('cell.cancelled', { cellId: cs.id, layer, reason })
        } else if (slot.status === 'loading') {
          const attempt = slot.attemptId ? this.activeAttempts.get(slot.attemptId) : undefined
          if (attempt) this.cancelAttempt(attempt, reason)
        }
      }
    }
    this.syncDemand()
    this.refreshIdle()
  }

  retry(cellId: string, layer?: StreamLayer): void {
    if (this.disposed) return
    const cs = this.cells.get(cellId)
    if (!cs) return
    let changed = false
    for (const l of STREAM_LAYERS) {
      if (layer && l !== layer) continue
      const slot = cs.layers[l]
      if (slot.status === 'failed' || slot.status === 'backoff') {
        slot.status = 'idle'
        slot.failures = 0
        slot.attemptNo = 0
        slot.attemptId = 0
        slot.retryAt = undefined
        slot.error = undefined
        slot.budgetBlocked = false
        slot.overrunReported = false
        changed = true
      }
    }
    if (!changed) return
    if (cs.halted) {
      const req = this.requiredLayersForCell(cs.cell)
      if (!req.some((l) => cs.layers[l].status === 'failed')) cs.halted = false
    }
    this.syncDemand()
    this.refreshIdle()
  }

  pause(reason = 'paused'): void {
    if (this.disposed) return
    this.paused = true
    this.pauseReason = reason
  }

  resume(): void {
    if (this.disposed) return
    this.paused = false
    this.pauseReason = null
  }

  // -------------------------------------------------------------------------
  // Gate / reads
  // -------------------------------------------------------------------------

  isCovered(s: number): boolean {
    if (this.disposed || this.activeRouteId === null) return false
    const route = this.tryRoute(this.activeRouteId)
    if (!route) return false
    const cell = routeCellAtS(route, s)
    if (!cell) return false
    return this.isCellGateReady(cell)
  }

  isCoveredAt(x: number, z: number): boolean {
    if (this.disposed) return false
    const routes = this.allRoutes()
    for (const route of routes) {
      for (const cell of route.cells) {
        if ((cell.kind ?? 'route') !== 'plaza') continue
        if (!cell.bounds) continue
        if (!pointInBounds(x, z, cell.bounds)) continue
        return this.isCellGateReady(cell)
      }
    }
    return false
  }

  private isCellGateReady(cell: StreamCell): boolean {
    const cs = this.cells.get(cell.id)
    if (!cs) return false
    const req = this.requiredLayersForCell(cs.cell)
    if (req.length === 0) return false
    return req.every((layer) => cs.layers[layer].status === 'ready')
  }

  getLayer<T = unknown>(cellId: string, layer: StreamLayer): T | undefined {
    const slot = this.cells.get(cellId)?.layers[layer]
    if (!slot || slot.status !== 'ready') return undefined
    return slot.resource as T
  }

  getConfig(): StreamerConfig {
    const route = this.activeRouteId ? this.tryRoute(this.activeRouteId) : null
    const base = this.resolveRouteConfig(route ?? undefined)
    const current = this.plan?.currentCellId ? this.cells.get(this.plan.currentCellId)?.cell : undefined
    const w = this.windowFor(route ?? undefined, current)
    return { ...base, lookaheadM: w.ahead, keepBehindM: w.behind, visualLookaheadM: w.visualAhead }
  }

  state(cellId: string): CellSnapshot | undefined {
    const cs = this.cells.get(cellId)
    if (!cs) return undefined
    const req = this.requiredLayersForCell(cs.cell)
    const layers: Partial<Record<StreamLayer, CellLayerSnapshot>> = {}
    for (const layer of STREAM_LAYERS) {
      const slot = cs.layers[layer]
      if (slot.status === 'idle' && slot.lastAttempt === 0 && slot.bytes === 0) continue
      const snap: CellLayerSnapshot = {
        layer, status: slot.status,
        attempt: slot.status === 'loading' || slot.status === 'failed' ? slot.attemptNo : slot.failures + 1,
        bytes: slot.bytes, band: slot.band,
      }
      if (slot.readyAt !== undefined) snap.readyAt = slot.readyAt
      if (slot.retryAt !== undefined) snap.retryAt = slot.retryAt
      if (slot.error) snap.error = { code: slot.error.code, message: slot.error.message, retryable: slot.error.retryable, attempt: slot.error.attempt }
      layers[layer] = snap
    }
    const snap: CellSnapshot = {
      cellId: cs.id, routeId: cs.routeId, kind: cs.cell.kind ?? 'route',
      desired: cs.desired, requested: cs.requestedEmitted, loaded: cs.loaded, visualReady: cs.visualReady,
      halted: cs.halted, requiredLayers: [...req], bytes: this.cellReadyBytes(cs),
      leaseCount: this.leaseCountFor(cellId), layers,
    }
    if (cs.leftAt !== undefined) snap.leftAt = cs.leftAt
    if (cs.holdUntil !== undefined) snap.holdUntil = cs.holdUntil
    return snap
  }

  snapshot(): StreamerSnapshot {
    const loaded: string[] = []
    const desired: string[] = []
    const visualLoaded: string[] = []
    const pending: StreamerSnapshot['pending'] = []
    const failed: StreamerSnapshot['failed'] = []
    for (const cs of this.cells.values()) {
      if (cs.loaded) loaded.push(cs.id)
      if (cs.desired) desired.push(cs.id)
      if (cs.visualReady) visualLoaded.push(cs.id)
      for (const layer of STREAM_LAYERS) {
        const slot = cs.layers[layer]
        if (slot.status === 'queued' || slot.status === 'loading' || slot.status === 'backoff') {
          pending.push({
            cellId: cs.id, layer,
            attempt: slot.status === 'loading' ? slot.attemptNo : slot.failures + 1,
            band: this.demand.get(cs.id + '|' + layer)?.band ?? slot.band,
          })
        } else if (slot.status === 'failed' && slot.error) {
          failed.push({ cellId: cs.id, layer, code: slot.error.code, attempts: slot.lastAttempt || slot.failures || 1 })
        }
      }
    }
    const leases: StreamerSnapshot['leases'] = []
    for (const rec of this.leases.values()) {
      if (rec.handle.released) continue
      leases.push({ leaseId: rec.id, cellId: rec.cellId, owner: rec.owner })
    }
    const totals = this.bytesTotals()
    const cfg = this.getConfig()
    return {
      anchor: this.anchor ? cloneData(this.anchor) : null,
      epoch: this.epoch,
      paused: this.paused,
      disposed: this.disposed,
      loaded, desired, visualLoaded, pending, failed, leases,
      loadedBytes: totals.loaded,
      reservedBytes: totals.reserved,
      peakBytes: this.peakBytes,
      budgetBytes: cfg.maxTotalBytes,
      active: this.activeAttempts.size,
      counters: { ...this.counters },
      cache: { jsonBytes: 0, hits: 0, misses: 0 },
      events: this.eventLog.map((event) => cloneData(event)),
    }
  }

  whenIdle(): Promise<void> {
    if (this.disposed || !this.isBusyNow()) return Promise.resolve()
    return new Promise<void>((resolve) => { this.idleWaiters.push(resolve) })
  }

  // -------------------------------------------------------------------------
  // Tick
  // -------------------------------------------------------------------------

  tick(dtMs: number): void {
    if (this.disposed) return
    if (this.paused) return
    const dt = clampNumber(dtMs, 0, 250)
    this.clock += dt
    this.refreshPlan(false)
    const cfg = this.currentConfig()
    this.syncDemand()
    this.processTimeouts()
    this.processBackoffs()
    if (this.processEvictions(cfg)) this.syncDemand()
    this.updateStall()
    this.dispatchLoop()
    this.settleTickets()
    this.refreshIdle()
  }

  // -------------------------------------------------------------------------
  // Config resolution: defaults -> route.streaming -> cell.prefetch/budgets -> constructor
  // -------------------------------------------------------------------------

  private windowFor(route: StreamRoute | undefined, anchorCell: StreamCell | undefined): { ahead: number; behind: number; visualAhead: number } {
    const rs = route?.streaming ?? undefined
    const d = DEFAULT_STREAMER_CONFIG
    let ahead = Math.max(0, num(rs?.lookaheadM, d.lookaheadM))
    let behind = Math.max(0, num(rs?.keepBehindM !== undefined ? rs.keepBehindM : rs?.unloadBehindM, d.keepBehindM))
    let visualAhead = Math.max(0, num(rs?.visualLookaheadM, ahead))
    const cp = anchorCell?.prefetch
    if (cp && isFiniteNumber(cp.aheadM)) {
      ahead = Math.max(0, cp.aheadM)
      if (rs?.visualLookaheadM === undefined && this.provided.visualLookaheadM === undefined) visualAhead = ahead
    }
    if (cp && isFiniteNumber(cp.keepBehindM)) behind = Math.max(0, cp.keepBehindM)
    if (this.provided.lookaheadM !== undefined) {
      ahead = Math.max(0, num(this.provided.lookaheadM, ahead))
      if (rs?.visualLookaheadM === undefined && this.provided.visualLookaheadM === undefined) visualAhead = ahead
    }
    if (this.provided.keepBehindM !== undefined) behind = Math.max(0, num(this.provided.keepBehindM, behind))
    if (this.provided.visualLookaheadM !== undefined) visualAhead = Math.max(0, num(this.provided.visualLookaheadM, visualAhead))
    return { ahead, behind, visualAhead }
  }

  private resolveRouteConfig(route: StreamRoute | undefined): StreamerConfig {
    const d = DEFAULT_STREAMER_CONFIG
    const p = this.provided
    const rs: StreamRouteStreaming = route?.streaming ?? {}
    const r = rs.retry ?? {}
    const b = rs.budgets ?? {}
    const w = this.windowFor(route, undefined)
    return {
      lookaheadM: w.ahead,
      keepBehindM: w.behind,
      visualLookaheadM: w.visualAhead,
      maxConcurrent: Math.max(1, Math.min(3, Math.floor(num(p.maxConcurrent ?? rs.maxConcurrent, d.maxConcurrent)))),
      maxAttempts: Math.max(1, Math.min(5, Math.floor(num(p.maxAttempts ?? r.maxAttempts, d.maxAttempts)))),
      retryBaseMs: Math.max(0, num(p.retryBaseMs ?? r.baseMs, d.retryBaseMs)),
      retryMaxMs: Math.max(0, num(p.retryMaxMs ?? r.maxMs, d.retryMaxMs)),
      retryJitter: clampNumber(num(p.retryJitter ?? r.jitter, d.retryJitter), 0, 1),
      layerTimeoutMs: Math.max(0, num(p.layerTimeoutMs ?? rs.layerTimeoutMs, d.layerTimeoutMs)),
      stallAfterMs: Math.max(0, num(p.stallAfterMs ?? rs.stallAfterMs, d.stallAfterMs)),
      evictGraceMs: Math.max(0, num(p.evictGraceMs ?? rs.evictGraceMs, d.evictGraceMs)),
      teleportHoldMs: Math.max(0, num(p.teleportHoldMs ?? rs.teleportHoldMs, d.teleportHoldMs)),
      anchorEpsilonM: Math.max(0, num(p.anchorEpsilonM, d.anchorEpsilonM)),
      tickBudgetMs: Math.max(0, num(p.tickBudgetMs, d.tickBudgetMs)),
      maxVisualBytes: Math.max(0, num(p.maxVisualBytes ?? b.maxVisualBytes, d.maxVisualBytes)),
      maxTotalBytes: Math.max(0, num(p.maxTotalBytes ?? b.maxTotalBytes, d.maxTotalBytes)),
      jsonCacheBytes: Math.max(0, num(p.jsonCacheBytes, d.jsonCacheBytes)),
      eventRing: this.eventRingSize,
      disposeWaitMs: Math.max(0, num(p.disposeWaitMs, d.disposeWaitMs)),
    }
  }

  private currentConfig(): StreamerConfig {
    const route = this.activeRouteId ? this.tryRoute(this.activeRouteId) : null
    const base = this.resolveRouteConfig(route ?? undefined)
    const current = this.plan?.currentCellId ? this.cells.get(this.plan.currentCellId)?.cell : undefined
    const w = this.windowFor(route ?? undefined, current)
    return { ...base, lookaheadM: w.ahead, keepBehindM: w.behind, visualLookaheadM: w.visualAhead }
  }

  private requiredLayersForCell(cell: StreamCell): StreamLayer[] {
    const route = this.tryRoute(cell.routeId)
    const raw = route?.streaming?.requiredLayers
    if (Array.isArray(raw)) {
      const clean = uniqueLayers(raw)
      if (clean.length > 0) {
        // P2 B 岱庙去主路化: a full-route courtyard cell (s[1] <= courtyardSMax) had no route collision
        // layer (the landmark floor+wall collider owned that space) — do not gate on it.
        // W31 union: the combined walkable union owns the Daimiao courtyard too (full-000 union doc =
        // daimiao ground/shell + terrain), so when route.collisionUnion is present collision is required.
        const union = (route as unknown as { collisionUnion?: unknown }).collisionUnion
        const cut = (route as unknown as { courtyardSMax?: number }).courtyardSMax
        if (!union && typeof cut === 'number' && (cell.s?.[1] ?? Infinity) <= cut + 1e-9) return clean.filter((l) => l !== 'collision')
        return clean
      }
    }
    return [...GATE_LAYERS]
  }

  private closureLayers(cell: StreamCell, requested?: readonly StreamLayer[]): StreamLayer[] {
    const req = this.requiredLayersForCell(cell)
    if (!requested || requested.length === 0) return [...req]
    const clean = uniqueLayers(requested)
    const hasNonRequired = clean.some((layer) => !req.includes(layer))
    if (!hasNonRequired) return clean
    return uniqueLayers([...req, ...clean])
  }

  private tryRoute(id: string): StreamRoute | null {
    if (this.routeCache.has(id)) return this.routeCache.get(id) ?? null
    let route: StreamRoute | null = null
    try { route = this.db.route(id) as StreamRoute } catch { route = null }
    this.routeCache.set(id, route)
    return route
  }

  private requireRoute(id: string): StreamRoute {
    const route = this.tryRoute(id)
    if (!route) throw new RangeError('unknown route: ' + id)
    return route
  }

  private allRoutes(): readonly StreamRoute[] {
    const m = this.db.manifest
    if (m && Array.isArray(m.routes)) return m.routes
    const out: StreamRoute[] = []
    for (const route of this.routeCache.values()) if (route) out.push(route)
    return out
  }

  private tryCell(id: string): StreamCell | null {
    try { return this.db.cell(id) as StreamCell } catch { return null }
  }

  private requireCell(id: string): StreamCell {
    const cell = this.tryCell(id)
    if (!cell) throw new RangeError('unknown cell: ' + id)
    return cell
  }

  private ensureCellState(cellId: string): CellState {
    const existing = this.cells.get(cellId)
    if (existing) return existing
    return this.createCellState(this.requireCell(cellId))
  }

  private createCellState(cell: StreamCell): CellState {
    const layers = {} as Record<StreamLayer, LayerSlot>
    for (const layer of STREAM_LAYERS) layers[layer] = emptyLayerSlot(layer)
    const cs: CellState = {
      id: cell.id, cell, routeId: cell.routeId, layers,
      desired: false, requestedEmitted: false, loaded: false, visualReady: false,
      leftReason: 'behind', lastWantedAt: this.clock, halted: false, evicting: false,
    }
    this.cells.set(cell.id, cs)
    return cs
  }

  // -------------------------------------------------------------------------
  // Anchor planning (§6.2)
  // -------------------------------------------------------------------------

  private refreshPlan(force: boolean): boolean {
    const a = this.anchor
    if (!a) {
      if (this.plan) { this.plan = null; this.applyDesired(); return true }
      return false
    }
    if (a.kind === 'route') {
      const dir = a.dirSign === -1 ? -1 : 1
      const eps = Math.max(0, num(this.provided.anchorEpsilonM, DEFAULT_STREAMER_CONFIG.anchorEpsilonM))
      if (!force && this.plan && this.plan.kind === 'route' && this.plan.routeId === a.routeId && this.plan.plannedDir === dir
        && this.plan.plannedS !== null && Math.abs(this.plan.plannedS - a.s) < eps) return false
      const route = this.requireRoute(a.routeId)
      const current = routeCellAtS(route, a.s)
      const w = this.windowFor(route, current ?? undefined)
      const w0 = dir >= 0 ? a.s - w.behind : a.s - w.ahead
      const w1 = dir >= 0 ? a.s + w.ahead : a.s + w.behind
      const entries = new Map<string, { distance: number; isCurrent: boolean }>()
      const visualAllowed = new Set<string>()
      for (const cell of route.cells) {
        const kind = cell.kind ?? 'route'
        if (kind === 'route') {
          const interval = Array.isArray(cell.s) ? cell.s as [number, number] : null
          if (!interval) continue
          const hit = interval[1] > w0 && interval[0] < w1
          if (!hit && cell.id !== current?.id) continue
          entries.set(cell.id, { distance: intervalDistance(a.s, interval), isCurrent: cell.id === current?.id })
          const vis = dir >= 0 ? interval[0] <= a.s + w.visualAhead : interval[1] >= a.s - w.visualAhead
          if (vis) visualAllowed.add(cell.id)
        } else if (kind === 'hlod') {
          const interval = Array.isArray(cell.s) ? cell.s as [number, number] : null
          const hit = interval ? (interval[1] > w0 && interval[0] < w1) : false
          if (!hit && cell.id !== current?.id) continue
          entries.set(cell.id, { distance: interval ? intervalDistance(a.s, interval) : 0, isCurrent: cell.id === current?.id })
          visualAllowed.add(cell.id)
        }
      }
      if (current) {
        const existing = entries.get(current.id)
        if (existing) existing.isCurrent = true
        else entries.set(current.id, { distance: 0, isCurrent: true })
        visualAllowed.add(current.id)
      }
      this.plan = {
        kind: 'route', routeId: a.routeId, dirSign: dir, plannedS: a.s, plannedDir: dir,
        entries, visualAllowed, currentCellId: current?.id ?? null,
        signature: 'route:' + a.routeId + ':' + a.s + ':' + dir, window: w,
      }
      this.applyDesired()
      return true
    }
    if (a.kind === 'point') {
      const signature = 'point:' + String(a.routeId ?? '') + ':' + a.x + ':' + a.z + ':' + String(a.radiusM ?? '')
      if (!force && this.plan && this.plan.signature === signature) return false
      const candidateRoutes: StreamRoute[] = a.routeId ? [this.requireRoute(a.routeId)] : [...this.allRoutes()]
      let currentId: string | null = null
      let currentCell: StreamCell | undefined
      let currentRoute: StreamRoute | undefined
      for (const route of candidateRoutes) {
        for (const cell of route.cells) {
          if ((cell.kind ?? 'route') !== 'plaza' || !cell.bounds) continue
          if (pointInBounds(a.x, a.z, cell.bounds)) { currentId = cell.id; currentCell = cell; currentRoute = route; break }
        }
        if (currentId) break
      }
      const w = this.windowFor(currentRoute, currentCell)
      const radius = a.radiusM ?? Math.max(w.ahead, w.behind)
      const entries = new Map<string, { distance: number; isCurrent: boolean }>()
      const visualAllowed = new Set<string>()
      for (const route of candidateRoutes) {
        for (const cell of route.cells) {
          const kind = cell.kind ?? 'route'
          if (kind !== 'plaza' && kind !== 'hlod') continue
          if (!cell.bounds) continue
          const contains = pointInBounds(a.x, a.z, cell.bounds)
          const intersects = cell.bounds.max[0] > a.x - radius && cell.bounds.min[0] < a.x + radius
            && cell.bounds.max[2] > a.z - radius && cell.bounds.min[2] < a.z + radius
          if (!contains && !intersects) continue
          entries.set(cell.id, { distance: contains ? 0 : rectDistanceToPoint(a.x, a.z, cell.bounds), isCurrent: contains })
          if (kind === 'plaza' || kind === 'hlod') visualAllowed.add(cell.id)
        }
      }
      if (currentId && entries.has(currentId)) entries.get(currentId)!.isCurrent = true
      this.plan = {
        kind: 'point', routeId: a.routeId ?? null, dirSign: 1, plannedS: null, plannedDir: 1,
        entries, visualAllowed, currentCellId: currentId,
        signature, window: { ahead: radius, behind: radius, visualAhead: radius },
      }
      this.applyDesired()
      return true
    }
    if (a.kind === 'cells') {
      const signature = 'cells:' + a.cellIds.join(',')
      if (!force && this.plan && this.plan.signature === signature) return false
      const entries = new Map<string, { distance: number; isCurrent: boolean }>()
      const visualAllowed = new Set<string>()
      for (let i = 0; i < a.cellIds.length; i++) {
        const id = a.cellIds[i]
        const cell = this.ensureCellState(id).cell
        entries.set(id, { distance: 0, isCurrent: i === 0 })
        visualAllowed.add(id)
      }
      const first = a.cellIds[0] ? this.cells.get(a.cellIds[0])?.cell : undefined
      const route = first ? this.tryRoute(first.routeId) : null
      const w = this.windowFor(route ?? undefined, first)
      this.plan = {
        kind: 'cells', routeId: a.routeId ?? first?.routeId ?? null, dirSign: 1, plannedS: null, plannedDir: 1,
        entries, visualAllowed, currentCellId: a.cellIds[0] ?? null,
        signature, window: w,
      }
      this.applyDesired()
      return true
    }
    return false
  }

  private applyDesired(): void {
    const wanted = new Set(this.plan?.entries.keys() ?? [])
    for (const cs of this.cells.values()) {
      const was = cs.desired
      cs.desired = wanted.has(cs.id)
      if (cs.desired && !was) cs.lastWantedAt = this.clock
      if (!cs.desired && was && cs.leftReason !== 'teleport') cs.leftReason = 'behind'
    }
    for (const id of wanted) {
      let cs = this.cells.get(id)
      if (!cs) cs = this.ensureCellState(id)
      if (!cs.desired) { cs.desired = true; cs.lastWantedAt = this.clock }
    }
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) cs.layers[layer].budgetBlocked = false
    }
  }

  // -------------------------------------------------------------------------
  // Demand aggregation and state reconciliation
  // -------------------------------------------------------------------------

  private computeDemand(): Map<string, DemandEntry> {
    const demand = new Map<string, DemandEntry>()
    const add = (cellId: string, layer: StreamLayer, band: LoadBand, distance: number, cause: string): void => {
      const key = cellId + '|' + layer
      const rank = BAND_RANK[band]
      const prev = demand.get(key)
      if (!prev) {
        demand.set(key, { cellId, layer, band, bandRank: rank, distance, cause })
      } else if (rank < prev.bandRank) {
        prev.band = band; prev.bandRank = rank; prev.distance = distance; prev.cause = cause
      }
    }
    const plan = this.plan
    if (plan) {
      for (const [cellId, info] of plan.entries) {
        const cs = this.cells.get(cellId) ?? this.ensureCellState(cellId)
        const cell = cs.cell
        const kind = cell.kind ?? 'route'
        if (kind === 'hlod') {
          for (const layer of ['hlod', 'visual'] as StreamLayer[]) {
            if (cell.layers[layer] && this.loaders[layer]) {
              add(cellId, layer, info.isCurrent ? 'current-visual' : 'ahead-visual', info.distance, 'anchor')
            }
          }
          continue
        }
        const req = this.requiredLayersForCell(cell)
        for (const layer of req) add(cellId, layer, info.isCurrent ? 'gate' : 'ahead-gate', info.distance, 'anchor')
        if (cell.layers.visual && this.loaders.visual && plan.visualAllowed.has(cellId)) {
          add(cellId, 'visual', info.isCurrent ? 'current-visual' : 'ahead-visual', info.distance, 'anchor')
        }
        if (cell.layers.audio && this.loaders.audio && info.isCurrent) add(cellId, 'audio', 'ahead-visual', info.distance, 'anchor')
        if (cell.layers.hlod && this.loaders.hlod) add(cellId, 'hlod', info.isCurrent ? 'current-visual' : 'preload', info.distance, 'anchor')
      }
    }
    for (const t of this.tickets.values()) {
      if (!t.active) continue
      const band = PRIORITY_BAND[t.priority]
      const distance = plan?.entries.get(t.cellId)?.distance ?? 0
      const cause = t.kind === 'lease' ? 'acquire' : (t.kind === 'ensure' ? 'ensure' : t.reason)
      for (const layer of t.layers) add(t.cellId, layer, band, distance, cause)
    }
    for (const p of this.preloads.values()) {
      if (!p.active) continue
      for (const [cellId, layers] of p.layersByCell) {
        for (const layer of layers) add(cellId, layer, 'preload', plan?.entries.get(cellId)?.distance ?? 0, 'preload')
      }
    }
    // deps: a demanded cell pulls in its deps' required layers and strengthens bands.
    const queue: DemandEntry[] = [...demand.values()]
    while (queue.length > 0) {
      const entry = queue.shift() as DemandEntry
      const cs = this.cells.get(entry.cellId)
      if (!cs) continue
      const deps = cs.cell.deps
      if (!Array.isArray(deps) || deps.length === 0) continue
      for (const depId of deps) {
        if (depId === entry.cellId) continue
        let dep = this.cells.get(depId)
        if (!dep) {
          const depCell = this.tryCell(depId)
          if (!depCell) continue
          dep = this.createCellState(depCell)
        }
        const depReq = this.requiredLayersForCell(dep.cell)
        for (const layer of depReq) {
          const key = depId + '|' + layer
          const existing = demand.get(key)
          if (!existing) {
            const next: DemandEntry = { cellId: depId, layer, band: entry.band, bandRank: entry.bandRank, distance: entry.distance, cause: 'dep' }
            demand.set(key, next)
            queue.push(next)
          } else if (existing.bandRank > entry.bandRank) {
            existing.band = entry.band
            existing.bandRank = entry.bandRank
            existing.distance = Math.min(existing.distance, entry.distance)
            queue.push(existing)
          }
        }
      }
    }
    return demand
  }

  private demandExistsFor(cellId: string, layer: StreamLayer): boolean {
    if (this.demand.has(cellId + '|' + layer)) return true
    const slot = this.cells.get(cellId)?.layers[layer]
    if (!slot) return false
    return slot.status !== 'idle'
  }

  private syncDemand(): void {
    if (this.disposed) return
    const demand = this.computeDemand()
    this.demand = demand
    for (const entry of demand.values()) {
      if (!this.cells.has(entry.cellId)) {
        const cell = this.tryCell(entry.cellId)
        if (cell) this.createCellState(cell)
      }
    }
    for (const cs of [...this.cells.values()]) {
      for (const layer of STREAM_LAYERS) {
        const d = demand.get(cs.id + '|' + layer)
        const slot = cs.layers[layer]
        if (cs.halted) {
          if (slot.status === 'queued' || slot.status === 'backoff') {
            slot.status = 'idle'; slot.failures = 0; slot.retryAt = undefined; slot.error = undefined; slot.queuedSeq = 0
          } else if (slot.status === 'loading') {
            const att = slot.attemptId ? this.activeAttempts.get(slot.attemptId) : undefined
            if (att) this.cancelAttempt(att, 'cell-halted')
          }
          continue
        }
        if (d) {
          slot.band = d.band
          if (slot.status === 'idle') {
            slot.status = 'queued'
            slot.queuedSeq = ++this.enqueueSeq
            slot.queuedAt = this.clock
            if (cs.loadStartAt === undefined) cs.loadStartAt = this.clock
          }
        } else {
          if (slot.status === 'queued') {
            slot.status = 'idle'; slot.failures = 0; slot.queuedSeq = 0
            this.counters.cancels += 1
            this.emit('cell.cancelled', { cellId: cs.id, layer, reason: 'demand-lost' })
          } else if (slot.status === 'loading') {
            const att = slot.attemptId ? this.activeAttempts.get(slot.attemptId) : undefined
            if (att) this.cancelAttempt(att, 'demand-lost')
          } else if (slot.status === 'backoff') {
            slot.status = 'idle'; slot.failures = 0; slot.retryAt = undefined; slot.error = undefined; slot.queuedSeq = 0
          }
        }
      }
    }
    const layersByCell = new Map<string, StreamLayer[]>()
    for (const d of demand.values()) {
      let arr = layersByCell.get(d.cellId)
      if (!arr) { arr = []; layersByCell.set(d.cellId, arr) }
      arr.push(d.layer)
    }
    for (const [cellId, layers] of layersByCell) {
      const cs = this.cells.get(cellId)
      if (!cs || cs.requestedEmitted) continue
      cs.requestedEmitted = true
      if (cs.loadStartAt === undefined) cs.loadStartAt = this.clock
      let cause = 'request'
      let best = Number.POSITIVE_INFINITY
      for (const l of layers) {
        const e = demand.get(cellId + '|' + l)
        if (e && e.bandRank < best) { best = e.bandRank; cause = e.cause }
      }
      if (this.plan?.entries.has(cellId)) cause = 'anchor'
      const sorted = [...layers].sort((x, y) => LAYER_RANK[x] - LAYER_RANK[y])
      this.emit('cell.requested', { cellId, layers: sorted, cause })
    }
    this.refreshIdle()
  }

  // -------------------------------------------------------------------------
  // Ticket settlement / cancellation plumbing
  // -------------------------------------------------------------------------

  private openTicket(cellId: string, layers: StreamLayer[], kind: TicketKind, priority: DemandPriority, reason: string): TicketRecord {
    const id = ++this.ticketSeq
    let resolveReady!: (value: CellReady) => void
    let rejectReady!: (error: StreamError) => void
    const ready = new Promise<CellReady>((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
    ready.catch(() => { /* callers may ignore the promise; never leave an unhandled rejection */ })
    const ticket: TicketRecord = {
      id, cellId, layers: [...layers], priority, kind, reason,
      active: true, settled: false, startedAt: this.clock, ready, resolveReady, rejectReady,
    }
    for (const layer of ticket.layers) if (this.demandExistsFor(cellId, layer)) this.counters.dedupeHits += 1
    this.tickets.set(id, ticket)
    this.syncDemand()
    this.settleTickets()
    return ticket
  }

  private settleTicketError(ticket: TicketRecord, error: StreamError): void {
    if (ticket.settled) return
    ticket.settled = true
    ticket.rejectReady(error)
  }

  private removeTicket(id: number): void {
    const ticket = this.tickets.get(id)
    if (!ticket) return
    ticket.active = false
    this.tickets.delete(id)
  }

  private cancelTicketRecord(ticket: TicketRecord, error: StreamError): void {
    if (!ticket.active) return
    ticket.active = false
    this.tickets.delete(ticket.id)
    this.settleTicketError(ticket, error)
  }

  private cancelTicketById(ticketId: number, reason: string): void {
    const ticket = this.tickets.get(ticketId)
    if (!ticket || !ticket.active) return
    this.cancelTicketRecord(ticket, new StreamError('cancelled', reason || 'request cancelled', { cellId: ticket.cellId }))
    this.syncDemand()
    this.refreshIdle()
  }

  private settleTickets(): void {
    if (this.tickets.size > 0) {
      for (const ticket of [...this.tickets.values()]) {
        if (!ticket.active || ticket.settled) continue
        this.trySettleTicket(ticket)
      }
    }
    this.settlePreloads()
  }

  private trySettleTicket(ticket: TicketRecord): void {
    const cs = this.cells.get(ticket.cellId)
    if (!cs) return
    for (const layer of ticket.layers) {
      const slot = cs.layers[layer]
      if (slot.status === 'failed' && slot.error) {
        this.settleTicketError(ticket, slot.error)
        return
      }
    }
    let bytes = 0
    for (const layer of ticket.layers) {
      const slot = cs.layers[layer]
      if (slot.status !== 'ready') return
      bytes += slot.bytes
    }
    ticket.settled = true
    ticket.resolveReady({ cellId: ticket.cellId, layers: [...ticket.layers], bytes, ms: this.clock - ticket.startedAt })
  }

  private settlePreloads(): void {
    for (const p of [...this.preloads.values()]) {
      if (!p.active || p.settled) continue
      let allSettled = true
      for (const [cellId, layers] of p.layersByCell) {
        const cs = this.cells.get(cellId)
        if (!cs) continue
        for (const layer of layers) {
          const slot = cs.layers[layer]
          if (slot.status === 'ready' || slot.status === 'failed' || cs.halted) continue
          allSettled = false
        }
      }
      if (allSettled) { p.settled = true; p.resolveSettled() }
    }
  }

  // -------------------------------------------------------------------------
  // Timers: timeout, backoff, eviction grace, stall
  // -------------------------------------------------------------------------

  private processTimeouts(): void {
    for (const attempt of [...this.activeAttempts.values()]) {
      if (this.clock < attempt.timeoutAt) continue
      if (this.activeAttempts.get(attempt.id) !== attempt) continue
      this.activeAttempts.delete(attempt.id)
      attempt.valid = false
      try { attempt.controller.abort('timeout') } catch { /* ignore */ }
      this.counters.timeouts += 1
      const timeoutMs = attempt.timeoutAt - attempt.startedAt
      const err = new StreamError('timeout', 'layer attempt timed out after ' + timeoutMs + 'ms', {
        cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt, retryable: true,
      })
      this.applyAttemptFailure(attempt, err)
    }
  }

  private processBackoffs(): void {
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) {
        const slot = cs.layers[layer]
        if (slot.status === 'backoff' && slot.retryAt !== undefined && this.clock >= slot.retryAt) {
          slot.status = 'queued'
          slot.queuedSeq = ++this.enqueueSeq
          slot.queuedAt = this.clock
          slot.retryAt = undefined
          slot.error = undefined
        }
      }
    }
  }

  private processEvictions(cfg: StreamerConfig): boolean {
    let evicted = false
    const protectedIds = this.computeWindowProtectedSet()
    for (const cs of [...this.cells.values()]) {
      if (cs.holdUntil !== undefined && this.clock >= cs.holdUntil) {
        cs.holdUntil = undefined
        cs.holdReason = undefined
      }
      const protectedNow = cs.desired || protectedIds.has(cs.id)
      if (protectedNow) { cs.leftAt = undefined; continue }
      if (cs.leftAt === undefined) cs.leftAt = this.clock
      const grace = Math.max(0, cfg.evictGraceMs)
      if (this.clock - cs.leftAt >= grace) {
        const reason: EvictReason = cs.leftReason === 'teleport' ? 'teleport' : cs.leftReason
        if (this.evictCell(cs.id, reason, false)) evicted = true
      }
    }
    return evicted
  }

  private computeWindowProtectedSet(): Set<string> {
    const out = new Set<string>()
    for (const t of this.tickets.values()) if (t.active) out.add(t.cellId)
    for (const rec of this.leases.values()) if (!rec.handle.released) out.add(rec.cellId)
    for (const p of this.preloads.values()) if (p.active) for (const id of p.cells) out.add(id)
    for (const cs of this.cells.values()) {
      if (cs.holdUntil !== undefined && this.clock < cs.holdUntil) out.add(cs.id)
    }
    if (this.plan?.currentCellId) out.add(this.plan.currentCellId)
    for (const cs of this.cells.values()) {
      if (!this.isAliveForDeps(cs)) continue
      for (const dep of cs.cell.deps ?? []) out.add(dep)
    }
    return out
  }

  private isAliveForDeps(cs: CellState): boolean {
    if (cs.desired) return true
    for (const layer of STREAM_LAYERS) {
      const s = cs.layers[layer].status
      if (s === 'ready' || s === 'loading' || s === 'queued' || s === 'backoff') return true
    }
    return false
  }

  private isDepProtected(cellId: string): boolean {
    for (const cs of this.cells.values()) {
      if (cs.id === cellId) continue
      if (!cs.cell.deps || !cs.cell.deps.includes(cellId)) continue
      if (this.isAliveForDeps(cs)) return true
    }
    return false
  }

  private leaseCountFor(cellId: string): number {
    let count = 0
    for (const rec of this.leases.values()) if (rec.cellId === cellId && !rec.handle.released) count += 1
    return count
  }

  private hasAnyActiveTicketFor(cellId: string): boolean {
    for (const t of this.tickets.values()) if (t.active && t.cellId === cellId) return true
    return false
  }

  private hasActivePreloadFor(cellId: string): boolean {
    for (const p of this.preloads.values()) if (p.active && p.layersByCell.has(cellId)) return true
    return false
  }

  private updateStall(): void {
    if (this.disposed) return
    const cellId = this.plan?.currentCellId ?? null
    let waiting: Array<{ cellId: string; layer: StreamLayer }> = []
    let terminal = false
    if (cellId) {
      const cs = this.cells.get(cellId)
      if (cs) {
        const req = this.requiredLayersForCell(cs.cell)
        waiting = req.filter((layer) => cs.layers[layer].status !== 'ready').map((layer) => ({ cellId, layer }))
        terminal = waiting.some((w) => cs.layers[w.layer].status === 'failed')
      }
    }
    if (!cellId || waiting.length === 0 || terminal) {
      this.uncoveredSince = null
      this.stallEmitted = false
      this.stallCellId = null
      return
    }
    if (this.stallCellId !== cellId) {
      this.stallCellId = cellId
      this.uncoveredSince = this.clock
      this.stallEmitted = false
    }
    if (this.uncoveredSince === null) this.uncoveredSince = this.clock
    const cfg = this.currentConfig()
    const waited = this.clock - this.uncoveredSince
    if (!this.stallEmitted && waited >= cfg.stallAfterMs) {
      this.stallEmitted = true
      this.counters.stalls += 1
      this.emit('stream.stalled', {
        anchor: this.anchor ? cloneData(this.anchor) : ({ kind: 'cells', cellIds: [] } as Anchor),
        waitingFor: waiting,
        waitedMs: waited,
      })
    }
  }

  // -------------------------------------------------------------------------
  // Dispatch loop (§6.1)
  // -------------------------------------------------------------------------

  private collectQueued(): QueuedTask[] {
    const out: QueuedTask[] = []
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) {
        const slot = cs.layers[layer]
        if (slot.status !== 'queued') continue
        const entry = this.demand.get(cs.id + '|' + layer)
        const band = entry?.band ?? slot.band
        out.push({
          cellId: cs.id, layer, band, bandRank: BAND_RANK[band], layerRank: LAYER_RANK[layer],
          distance: entry?.distance ?? 0, seq: slot.queuedSeq,
        })
      }
    }
    out.sort((a, b) => (a.bandRank - b.bandRank) || (a.layerRank - b.layerRank) || (a.distance - b.distance) || (a.seq - b.seq))
    return out
  }

  private gateBlocked(task: QueuedTask): boolean {
    const cs = this.cells.get(task.cellId)
    if (!cs) return true
    if (cs.halted) return true
    const req = this.requiredLayersForCell(cs.cell)
    const isRequired = req.includes(task.layer)
    if (isRequired) {
      const deps = cs.cell.deps
      if (Array.isArray(deps)) {
        for (const depId of deps) {
          const dep = this.cells.get(depId)
          if (!dep) return true
          const depReq = this.requiredLayersForCell(dep.cell)
          if (!depReq.every((l) => dep.layers[l].status === 'ready')) return true
        }
      }
      return false
    }
    const isHlodKind = (cs.cell.kind ?? 'route') === 'hlod'
    if (!isHlodKind && (req.length === 0 || !req.every((l) => cs.layers[l].status === 'ready'))) return true
    // gate-first: no visual/audio/hlod while any gate-band required layer is unfinished.
    for (const entry of this.demand.values()) {
      if (entry.bandRank > 1) continue
      const ecs = this.cells.get(entry.cellId)
      if (!ecs) continue
      const ereq = this.requiredLayersForCell(ecs.cell)
      if (!ereq.includes(entry.layer)) continue
      if (ecs.layers[entry.layer].status !== 'ready') return true
    }
    return false
  }

  private budgetLimitsFor(cell: StreamCell, cfg: StreamerConfig): { visual: number; total: number } {
    let visual = cfg.maxVisualBytes
    let total = cfg.maxTotalBytes
    if (this.provided.maxVisualBytes === undefined && cell.budgets && isFiniteNumber(cell.budgets.maxVisualBytes)) {
      visual = Math.max(0, cell.budgets.maxVisualBytes)
    }
    if (this.provided.maxTotalBytes === undefined && cell.budgets && isFiniteNumber(cell.budgets.maxTotalBytes)) {
      total = Math.max(0, cell.budgets.maxTotalBytes)
    }
    return { visual, total }
  }

  private layerBytesFor(cell: StreamCell, layer: StreamLayer): number {
    return layerBytes(cell.layers[layer])
  }

  private tryAdmitBudget(task: QueuedTask): boolean {
    const cs = this.cells.get(task.cellId)
    if (!cs) return false
    const slot = cs.layers[task.layer]
    if (slot.status !== 'queued') return false
    const cfg = this.resolveRouteConfig(this.tryRoute(cs.routeId) ?? undefined)
    const req = this.requiredLayersForCell(cs.cell)
    const isRequired = req.includes(task.layer)
    const bytes = this.layerBytesFor(cs.cell, task.layer)
    const limits = this.budgetLimitsFor(cs.cell, cfg)
    const totals = this.bytesTotals()
    if (isRequired) {
      if (totals.loaded + totals.reserved + bytes > limits.total && !slot.overrunReported) {
        slot.overrunReported = true
        this.counters.budgetOverruns += 1
        this.emit('stream.budget', {
          loadedBytes: totals.loaded, reservedBytes: totals.reserved, budgetBytes: limits.total,
          skipped: 0, reason: 'required-overrun',
        })
      }
      return true
    }
    for (let i = 0; i < 24; i++) {
      const t = this.bytesTotals()
      const fitsVisual = task.layer !== 'visual' || t.loadedVisual + t.reservedVisual + bytes <= limits.visual
      const fitsTotal = t.loaded + t.reserved + bytes <= limits.total
      if (fitsVisual && fitsTotal) { slot.budgetBlocked = false; return true }
      // Soft preload demand is dropped before any committed cell is evicted.
      if (this.dropPreloadForBudget(limits)) {
        if (slot.status !== 'queued' || !this.demand.has(task.cellId + '|' + task.layer)) return false
        continue
      }
      if (!this.budgetEvictOne(task, limits)) break
    }
    const t = this.bytesTotals()
    if (!slot.budgetBlocked) {
      slot.budgetBlocked = true
      this.counters.budgetSkips += 1
      this.emit('stream.budget', {
        loadedBytes: t.loaded, reservedBytes: t.reserved, budgetBytes: limits.total,
        skipped: 1, reason: 'skip:' + task.layer,
      })
    }
    return false
  }

  /** Budget pressure drops speculative preload demand first (soft demand, settled resolves). */
  private dropPreloadForBudget(limits: { visual: number; total: number }): boolean {
    for (const p of this.preloads.values()) {
      if (!p.active) continue
      let droppable = false
      for (const cellId of p.cells) {
        if (this.plan?.entries.has(cellId)) continue
        if (this.hasAnyActiveTicketFor(cellId)) continue
        droppable = true
        break
      }
      if (!droppable) continue
      const id = p.id
      this.cancelPreload(id)
      this.counters.budgetSkips += 1
      const t = this.bytesTotals()
      this.emit('stream.budget', {
        loadedBytes: t.loaded, reservedBytes: t.reserved, budgetBytes: limits.total,
        skipped: 1, reason: 'drop-preload:' + id,
      })
      return true
    }
    return false
  }

  private budgetEvictOne(task: QueuedTask, limits: { visual: number; total: number }): boolean {
    const candidates: CellState[] = []
    for (const cs of this.cells.values()) {
      if (cs.id === task.cellId) continue
      if (cs.desired) continue // anchor window cells are not budget-evicted (avoid gate thrash)
      if (this.plan?.currentCellId === cs.id) continue
      if (this.leaseCountFor(cs.id) > 0) continue
      if (this.hasAnyActiveTicketFor(cs.id)) continue
      if (this.hasActivePreloadFor(cs.id)) continue
      if (cs.holdUntil !== undefined && this.clock < cs.holdUntil) continue
      if (this.isDepProtected(cs.id)) continue
      if (this.cellReadyBytes(cs) <= 0) continue
      candidates.push(cs)
    }
    if (candidates.length === 0) return false
    candidates.sort((a, b) => (a.lastWantedAt - b.lastWantedAt) || (a.id < b.id ? -1 : 1))
    const victim = candidates[0]
    if (!this.evictCell(victim.id, 'budget', false)) return false
    const after = this.bytesTotals()
    this.emit('stream.budget', {
      loadedBytes: after.loaded, reservedBytes: after.reserved, budgetBytes: limits.total,
      skipped: 0, reason: 'evict:' + victim.id,
    })
    return true
  }

  private pickPreemptVictim(): Attempt | null {
    let best: Attempt | null = null
    for (const attempt of this.activeAttempts.values()) {
      const rank = BAND_RANK[attempt.band]
      if (rank < 3) continue // gate, ahead-gate, current-visual are never preempted
      if (!best) { best = attempt; continue }
      const bestRank = BAND_RANK[best.band]
      if (rank > bestRank || (rank === bestRank && attempt.startedAt < best.startedAt)) best = attempt
    }
    return best
  }

  private preemptAttempt(attempt: Attempt): void {
    if (this.activeAttempts.get(attempt.id) !== attempt) return
    this.counters.preemptions += 1
    this.cancelAttempt(attempt, 'preempted')
  }

  private dispatchLoop(): void {
    if (this.paused || this.disposed) return
    const cfg = this.currentConfig()
    let guard = 0
    while (guard++ < 1000) {
      const queued = this.collectQueued()
      if (queued.length === 0) break
      let picked: QueuedTask | null = null
      if (this.activeAttempts.size < cfg.maxConcurrent) {
        for (const task of queued) {
          if (this.gateBlocked(task)) continue
          if (this.tryAdmitBudget(task)) { picked = task; break }
        }
      }
      if (picked) { this.dispatchTask(picked); continue }
      if (this.activeAttempts.size >= cfg.maxConcurrent) {
        const urgent = queued.some((t) => t.bandRank <= 1 && !this.gateBlocked(t))
        if (urgent) {
          const victim = this.pickPreemptVictim()
          if (victim) { this.preemptAttempt(victim); continue }
        }
      }
      break
    }
  }

  private buildResolvedRecord(record: WorldLayerRecord, cell: StreamCell): ResolvedWorldLayerRecord {
    let resolvedUrl = typeof record.url === 'string' ? record.url : ''
    if (this.db.resolveLayerUrl) {
      try { resolvedUrl = this.db.resolveLayerUrl(record) } catch { /* keep record.url fallback */ }
    }
    return { ...record, resolvedUrl }
  }

  private dispatchTask(task: QueuedTask): boolean {
    const cs = this.cells.get(task.cellId)
    if (!cs) return false
    const slot = cs.layers[task.layer]
    if (slot.status !== 'queued') return false
    const layerData = cs.cell.layers[task.layer] ?? null
    const loader = this.loaders[task.layer]
    if (!layerData || !Array.isArray(layerData.records) || layerData.records.length === 0) {
      this.failBeforeAttempt(cs, task.layer, new StreamError('missing-layer', 'no manifest layer data for ' + task.cellId + '/' + task.layer, { cellId: cs.id, layer: task.layer }))
      return false
    }
    if (!loader) {
      this.failBeforeAttempt(cs, task.layer, new StreamError('missing-layer', 'no loader registered for layer ' + task.layer, { cellId: cs.id, layer: task.layer }))
      return false
    }
    const cfg = this.resolveRouteConfig(this.tryRoute(cs.routeId) ?? undefined)
    const attemptNo = slot.failures + 1
    const id = ++this.attemptSeq
    const controller = new AbortController()
    const bytes = this.layerBytesFor(cs.cell, task.layer)
    const records = layerData.records.map((r) => this.buildResolvedRecord(r, cs.cell))
    const input: LayerLoadInput = {
      cell: cs.cell, layer: task.layer, format: layerData.format ?? 'unknown', records,
      attempt: attemptNo, signal: controller.signal, onProgress: () => {},
    }
    const attempt: Attempt = {
      id, cellId: cs.id, layer: task.layer, attempt: attemptNo, epoch: this.epoch, band: task.band,
      controller, startedAt: this.clock, timeoutAt: this.clock + cfg.layerTimeoutMs,
      bytes, loader, input, valid: true, done: Promise.resolve(),
    }
    slot.status = 'loading'
    slot.attemptId = id
    slot.attemptNo = attemptNo
    slot.startedAt = this.clock
    slot.band = task.band
    slot.retryAt = undefined
    slot.error = undefined
    slot.budgetBlocked = false
    slot.queuedSeq = 0
    this.activeAttempts.set(id, attempt)
    this.counters.attempts += 1
    this.updatePeak()
    this.emit('layer.start', { cellId: cs.id, layer: task.layer, attempt: attemptNo, band: task.band, bytes })
    let raw: Promise<unknown>
    try {
      raw = Promise.resolve(loader.load(input))
    } catch (error) {
      raw = Promise.reject(error)
    }
    const done = raw.then(
      (resource) => { this.handleAttemptSuccess(attempt, resource) },
      (error) => { this.handleAttemptFailure(attempt, error) },
    ).catch((error) => { this.reportError('attempt-handler', error, cs.id, task.layer) })
    attempt.done = done
    return true
  }

  // -------------------------------------------------------------------------
  // Attempt lifecycle: success / failure / cancel / late results
  // -------------------------------------------------------------------------

  private isAttemptCurrent(attempt: Attempt): boolean {
    if (this.disposed) return false
    if (this.activeAttempts.get(attempt.id) !== attempt) return false
    if (!attempt.valid) return false
    const cs = this.cells.get(attempt.cellId)
    if (!cs) return false
    const slot = cs.layers[attempt.layer]
    return slot.status === 'loading' && slot.attemptId === attempt.id
  }

  private backoffDelay(k: number, cfg: StreamerConfig): number {
    const base = Math.min(Math.max(0, cfg.retryMaxMs), Math.max(0, cfg.retryBaseMs) * Math.pow(2, Math.max(0, k - 1)))
    const jitter = clampNumber(cfg.retryJitter, 0, 1)
    if (jitter <= 0) return Math.max(0, base)
    const r = clampNumber(this.random(), 0, 1)
    return Math.max(0, base * (1 + jitter * (2 * r - 1)))
  }

  private handleAttemptSuccess(attempt: Attempt, resource: unknown): void {
    if (!this.isAttemptCurrent(attempt)) { this.discardLateResource(attempt, resource); return }
    const cs = this.cells.get(attempt.cellId)
    if (!cs) {
      this.activeAttempts.delete(attempt.id)
      attempt.valid = false
      this.discardLateResource(attempt, resource)
      return
    }
    const slot = cs.layers[attempt.layer]
    if (attempt.loader.validate) {
      try {
        attempt.loader.validate(resource, attempt.input)
      } catch (error) {
        this.safeDisposeResource(attempt, resource, 'dispose-validate')
        this.handleAttemptFailure(attempt, error)
        return
      }
    }
    this.activeAttempts.delete(attempt.id)
    attempt.valid = false
    slot.status = 'ready'
    slot.resource = resource
    slot.attemptId = 0
    slot.attemptNo = attempt.attempt
    slot.lastAttempt = attempt.attempt
    slot.failures = 0
    slot.error = undefined
    slot.retryAt = undefined
    slot.bytes = attempt.bytes
    slot.readyAt = this.clock
    slot.budgetBlocked = false
    const ms = this.clock - attempt.startedAt
    this.updatePeak()
    this.emit('layer.ready', { cellId: cs.id, layer: attempt.layer, attempt: attempt.attempt, ms, bytes: attempt.bytes })
    const req = this.requiredLayersForCell(cs.cell)
    if (!cs.loaded && req.length > 0 && req.every((l) => cs.layers[l].status === 'ready')) {
      cs.loaded = true
      cs.loadedAt = this.clock
      let bytes = 0
      for (const layer of req) bytes += cs.layers[layer].bytes
      this.emit('cell.loaded', {
        cellId: cs.id, requiredLayers: [...req], bytes, ms: this.clock - (cs.loadStartAt ?? this.clock),
      })
    }
    if (attempt.layer === 'visual' && !cs.visualReady) {
      cs.visualReady = true
      cs.visualReadyAt = this.clock
      this.emit('cell.visualReady', { cellId: cs.id, ms })
    }
    this.settleTickets()
    this.refreshIdle()
  }

  private handleAttemptFailure(attempt: Attempt, rawError: unknown): void {
    if (!this.isAttemptCurrent(attempt)) return
    this.applyAttemptFailure(attempt, this.normalizeAttemptError(attempt, rawError))
  }

  private normalizeAttemptError(attempt: Attempt, raw: unknown): StreamError {
    if (raw instanceof StreamError) {
      if (raw.cellId === attempt.cellId && raw.layer === attempt.layer && raw.attempt === attempt.attempt) return raw
      return new StreamError(raw.code, raw.message, {
        cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt,
        retryable: raw.retryable, status: raw.status, url: raw.url, cause: raw,
      })
    }
    if (isAbortError(raw)) {
      if (attempt.controller.signal.aborted) {
        return new StreamError('aborted', 'attempt aborted', { cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt, retryable: false })
      }
      return new StreamError('loader', errorMessage(raw) || 'loader aborted unexpectedly', { cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt, retryable: true })
    }
    const obj = (raw && typeof raw === 'object' ? raw : {}) as { code?: unknown; status?: unknown; retryable?: unknown; url?: unknown; message?: unknown }
    const code: StreamErrorCode = isStreamErrorCode(obj.code) ? obj.code : (typeof obj.status === 'number' ? 'http' : 'loader')
    const status = typeof obj.status === 'number' ? obj.status : undefined
    const retryable = typeof obj.retryable === 'boolean' ? obj.retryable : defaultRetryable(code, status)
    const message = typeof obj.message === 'string' ? obj.message : errorMessage(raw)
    return new StreamError(code, message || code, {
      cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt, retryable, status,
      url: typeof obj.url === 'string' ? obj.url : undefined, cause: raw,
    })
  }

  private applyAttemptFailure(attempt: Attempt, error: StreamError): void {
    this.activeAttempts.delete(attempt.id)
    attempt.valid = false
    const cs = this.cells.get(attempt.cellId)
    if (!cs) return
    const slot = cs.layers[attempt.layer]
    if (slot.status !== 'loading' || slot.attemptId !== attempt.id) return
    slot.attemptId = 0
    slot.attemptNo = attempt.attempt
    slot.lastAttempt = attempt.attempt
    slot.failures = attempt.attempt
    slot.startedAt = undefined
    slot.error = error
    const cfg = this.resolveRouteConfig(this.tryRoute(cs.routeId) ?? undefined)
    const limit = (error.code === 'hash-mismatch' || error.code === 'schema') ? Math.min(2, cfg.maxAttempts) : cfg.maxAttempts
    const canRetry = error.retryable && attempt.attempt < limit
    if (canRetry) {
      const delay = this.backoffDelay(attempt.attempt, cfg)
      slot.status = 'backoff'
      slot.retryAt = this.clock + delay
      this.counters.retries += 1
      this.emit('layer.failed', {
        cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt,
        code: error.code, terminal: false, retryInMs: delay, message: error.message,
      })
    } else {
      slot.status = 'failed'
      slot.retryAt = undefined
      this.emit('layer.failed', {
        cellId: attempt.cellId, layer: attempt.layer, attempt: attempt.attempt,
        code: error.code, terminal: true, message: error.message,
      })
      const req = this.requiredLayersForCell(cs.cell)
      if (req.includes(attempt.layer)) {
        this.emit('cell.failed', {
          cellId: cs.id, layer: attempt.layer, code: error.code, attempts: attempt.attempt, message: error.message,
        })
        this.stopCellAfterTerminal(cs, attempt.layer)
      }
      this.settleTickets()
    }
    this.updatePeak()
    this.refreshIdle()
  }

  private cancelAttempt(attempt: Attempt, reason: string): void {
    if (this.activeAttempts.get(attempt.id) !== attempt) return
    this.activeAttempts.delete(attempt.id)
    attempt.valid = false
    const cs = this.cells.get(attempt.cellId)
    const slot = cs?.layers[attempt.layer]
    if (cs && slot && slot.status === 'loading' && slot.attemptId === attempt.id) {
      slot.status = 'idle'
      slot.attemptId = 0
      slot.attemptNo = 0
      slot.failures = 0
      slot.retryAt = undefined
      slot.startedAt = undefined
      slot.error = undefined
      slot.band = 'idle'
      slot.queuedSeq = 0
    }
    this.counters.cancels += 1
    try { attempt.controller.abort(reason) } catch { /* ignore */ }
    this.emit('cell.cancelled', { cellId: attempt.cellId, layer: attempt.layer, reason })
    this.updatePeak()
  }

  private stopCellAfterTerminal(cs: CellState, failedLayer: StreamLayer): void {
    cs.halted = true
    for (const layer of STREAM_LAYERS) {
      if (layer === failedLayer) continue
      const slot = cs.layers[layer]
      if (slot.status === 'queued' || slot.status === 'backoff') {
        slot.status = 'idle'
        slot.failures = 0
        slot.retryAt = undefined
        slot.error = undefined
        slot.queuedSeq = 0
        this.counters.cancels += 1
        this.emit('cell.cancelled', { cellId: cs.id, layer, reason: 'cell-failed' })
      } else if (slot.status === 'loading') {
        const att = slot.attemptId ? this.activeAttempts.get(slot.attemptId) : undefined
        if (att) this.cancelAttempt(att, 'cell-failed')
      }
    }
  }

  private failBeforeAttempt(cs: CellState, layer: StreamLayer, error: StreamError): void {
    const slot = cs.layers[layer]
    if (slot.status !== 'queued') return
    const attemptNo = Math.max(1, slot.failures + 1)
    slot.status = 'failed'
    slot.attemptId = 0
    slot.attemptNo = attemptNo
    slot.lastAttempt = attemptNo
    slot.failures = attemptNo
    slot.error = error
    slot.retryAt = undefined
    this.emit('layer.failed', { cellId: cs.id, layer, attempt: attemptNo, code: error.code, terminal: true, message: error.message })
    const req = this.requiredLayersForCell(cs.cell)
    if (req.includes(layer)) {
      this.emit('cell.failed', { cellId: cs.id, layer, code: error.code, attempts: attemptNo, message: error.message })
      this.stopCellAfterTerminal(cs, layer)
    }
    this.settleTickets()
    this.refreshIdle()
  }

  private invokeDispose(loader: LayerLoader<any>, resource: unknown, cellId: string, layer: StreamLayer, phase: string): void {
    try {
      const result = loader.dispose(resource, { cellId, layer })
      if (result && typeof (result as Promise<void>).then === 'function') {
        const p = Promise.resolve(result).catch((error) => { this.reportError(phase, error, cellId, layer) })
        this.pendingDisposals.push(p)
      }
    } catch (error) {
      this.reportError(phase, error, cellId, layer)
    }
  }

  private safeDisposeResource(attempt: Attempt, resource: unknown, phase: string): void {
    this.invokeDispose(attempt.loader, resource, attempt.cellId, attempt.layer, phase)
  }

  private discardLateResource(attempt: Attempt, resource: unknown): void {
    this.counters.staleDiscards += 1
    this.safeDisposeResource(attempt, resource, 'dispose-late')
  }

  // -------------------------------------------------------------------------
  // Eviction (§6.4)
  // -------------------------------------------------------------------------

  private cellReadyBytes(cs: CellState): number {
    let total = 0
    for (const layer of STREAM_LAYERS) if (cs.layers[layer].status === 'ready') total += cs.layers[layer].bytes
    return total
  }

  private bytesTotals(): { loaded: number; loadedVisual: number; reserved: number; reservedVisual: number } {
    let loaded = 0
    let loadedVisual = 0
    let reserved = 0
    let reservedVisual = 0
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) {
        const slot = cs.layers[layer]
        if (slot.status === 'ready') {
          loaded += slot.bytes
          if (layer === 'visual') loadedVisual += slot.bytes
        }
      }
    }
    for (const attempt of this.activeAttempts.values()) {
      reserved += attempt.bytes
      if (attempt.layer === 'visual') reservedVisual += attempt.bytes
    }
    return { loaded, loadedVisual, reserved, reservedVisual }
  }

  private updatePeak(): void {
    const totals = this.bytesTotals()
    const peak = totals.loaded + totals.reserved
    if (peak > this.peakBytes) this.peakBytes = peak
  }

  private evictCell(cellId: string, reason: EvictReason, force = false): boolean {
    const cs = this.cells.get(cellId)
    if (!cs || cs.evicting) return false
    if (!force) {
      if (cs.desired) return false
      if (this.plan?.currentCellId === cellId) return false
      if (this.leaseCountFor(cellId) > 0) return false
      if (this.hasAnyActiveTicketFor(cellId)) return false
      if (cs.holdUntil !== undefined && this.clock < cs.holdUntil) return false
      if (this.isDepProtected(cellId)) return false
    }
    cs.evicting = true
    for (const attempt of [...this.activeAttempts.values()]) {
      if (attempt.cellId !== cellId) continue
      this.activeAttempts.delete(attempt.id)
      attempt.valid = false
      try { attempt.controller.abort(reason) } catch { /* ignore */ }
    }
    const bytes = this.cellReadyBytes(cs)
    for (const layer of EVICT_DISPOSE_ORDER) {
      const slot = cs.layers[layer]
      if (slot.status === 'ready' && slot.resource !== undefined) {
        const loader = this.loaders[layer]
        if (loader) this.invokeDispose(loader, slot.resource, cellId, layer, 'dispose')
      }
      cs.layers[layer] = emptyLayerSlot(layer)
    }
    this.cells.delete(cellId)
    this.counters.evictions += 1
    this.updatePeak()
    this.emit('cell.evicted', { cellId, bytes, reason })
    if (reason === 'budget') {
      for (const other of this.cells.values()) {
        for (const layer of STREAM_LAYERS) other.layers[layer].budgetBlocked = false
      }
    }
    this.refreshIdle()
    return true
  }

  // -------------------------------------------------------------------------
  // teleport / switchRoute (§6.6)
  // -------------------------------------------------------------------------

  private supersedeExpedition(): void {
    this.expeditionSeq += 1
    const previous = this.expedition
    this.expedition = null
    if (!previous) return
    const ticket = this.tickets.get(previous.ticketId)
    if (!ticket || !ticket.active) return
    if (!ticket.settled) this.cancelTicketRecord(ticket, new StreamError('cancelled', 'superseded', { cellId: ticket.cellId }))
    else this.removeTicket(ticket.id)
  }

  private releaseTeleportHolds(): void {
    for (const cs of this.cells.values()) {
      if (cs.holdReason !== 'teleport') continue
      cs.holdUntil = undefined
      cs.holdReason = undefined
      if (!cs.desired) cs.leftReason = 'teleport'
    }
  }

  private releaseSwitchHolds(): void {
    for (const cs of this.cells.values()) {
      if (cs.holdReason !== 'switch') continue
      cs.holdUntil = undefined
      cs.holdReason = undefined
      if (!cs.desired) cs.leftReason = 'behind'
    }
  }

  async teleport(anchor: Anchor, options: TeleportOptions = {}): Promise<CellReady> {
    if (this.disposed) throw new StreamError('disposed', 'streamer disposed')
    this.setAnchor(anchor, { teleport: true, holdPreviousMs: options.holdPreviousMs })
    const seq = this.expeditionSeq
    const cellId = this.plan?.currentCellId ?? null
    if (!cellId) {
      this.releaseTeleportHolds()
      throw new StreamError('schema', 'teleport anchor has no current cell')
    }
    const cs = this.cells.get(cellId) ?? this.ensureCellState(cellId)
    const req = this.requiredLayersForCell(cs.cell)
    const layers = req.length ? [...req] : [...GATE_LAYERS]
    const ticket = this.openTicket(cellId, layers, 'expedition', 'critical', 'teleport')
    this.expedition = { seq, ticketId: ticket.id }
    try {
      const ready = await ticket.ready
      if (this.expeditionSeq !== seq || this.disposed) {
        throw new StreamError(this.disposed ? 'disposed' : 'superseded', 'teleport superseded', { cellId })
      }
      if (this.expedition?.seq === seq) this.expedition = null
      this.removeTicket(ticket.id)
      this.releaseTeleportHolds()
      this.syncDemand()
      this.refreshIdle()
      return ready
    } catch (error) {
      if (this.expedition?.seq === seq) this.expedition = null
      this.removeTicket(ticket.id)
      if (this.disposed) throw new StreamError('disposed', 'streamer disposed', { cellId })
      if (this.expeditionSeq !== seq) throw new StreamError('superseded', 'teleport superseded', { cellId })
      throw error
    }
  }

  private invalidateOldRouteDemand(newRouteId: string): void {
    for (const ticket of [...this.tickets.values()]) {
      if (!ticket.active) continue
      const cs = this.cells.get(ticket.cellId)
      if (cs && cs.routeId === newRouteId) continue
      if (!ticket.settled) {
        this.settleTicketError(ticket, new StreamError('route-changed', 'route changed before ticket settled: ' + ticket.cellId, { cellId: ticket.cellId }))
      }
      ticket.active = false
      this.tickets.delete(ticket.id)
      if (ticket.leaseId !== undefined) {
        const rec = this.leases.get(ticket.leaseId)
        if (rec) { rec.handle.markStale(); this.leases.delete(ticket.leaseId) }
      }
    }
    for (const [id, rec] of [...this.leases]) {
      if (this.cells.get(rec.cellId)?.routeId === newRouteId) continue
      rec.handle.markStale()
      this.leases.delete(id)
    }
    for (const p of [...this.preloads.values()]) {
      if (!p.active) continue
      if (p.cells.some((id) => (this.cells.get(id)?.routeId ?? null) !== newRouteId)) this.cancelPreload(p.id)
    }
  }

  async switchRoute(routeId: string, anchor?: Anchor): Promise<CellReady> {
    if (this.disposed) throw new StreamError('disposed', 'streamer disposed')
    const route = this.tryRoute(routeId)
    if (!route) throw new StreamError('schema', 'unknown route: ' + routeId)
    const oldAnchor = this.anchor
    const target: Anchor = anchor ?? { kind: 'route', routeId, s: route.spawn?.s ?? route.sMin, dirSign: 1 }
    this.normalizeAnchor(target)
    const newRouteId = target.routeId ?? routeId
    this.setAnchor(target, { teleport: true, holdPreviousMs: Number.POSITIVE_INFINITY })
    for (const cs of this.cells.values()) if (cs.holdReason === 'teleport') cs.holdReason = 'switch'
    if (target.kind !== 'route' && target.routeId === undefined) this.activeRouteId = routeId
    const seq = this.expeditionSeq
    const cellId = this.plan?.currentCellId ?? null
    if (!cellId) {
      this.releaseSwitchHolds()
      throw new StreamError('schema', 'switchRoute anchor has no current cell')
    }
    const cs = this.cells.get(cellId) ?? this.ensureCellState(cellId)
    const req = this.requiredLayersForCell(cs.cell)
    const layers = req.length ? [...req] : [...GATE_LAYERS]
    const ticket = this.openTicket(cellId, layers, 'expedition', 'critical', 'switchRoute')
    this.expedition = { seq, ticketId: ticket.id }
    let ready: CellReady
    try {
      ready = await ticket.ready
      if (this.expeditionSeq !== seq || this.disposed) {
        throw new StreamError(this.disposed ? 'disposed' : 'superseded', 'switchRoute superseded', { cellId })
      }
    } catch (error) {
      if (this.expedition?.seq === seq) this.expedition = null
      this.removeTicket(ticket.id)
      if (this.disposed) throw new StreamError('disposed', 'streamer disposed', { cellId })
      if (this.expeditionSeq !== seq) throw new StreamError('superseded', 'switchRoute superseded', { cellId })
      if (oldAnchor) this.setAnchor(oldAnchor, {})
      this.releaseSwitchHolds()
      this.syncDemand()
      this.refreshIdle()
      throw error
    }
    if (this.expedition?.seq === seq) this.expedition = null
    this.removeTicket(ticket.id)
    this.releaseSwitchHolds()
    this.invalidateOldRouteDemand(newRouteId)
    for (const oldCell of [...this.cells.values()]) {
      if (oldCell.routeId === newRouteId) continue
      this.evictCell(oldCell.id, 'route-switch', true)
    }
    this.syncDemand()
    this.refreshIdle()
    return ready
  }

  // -------------------------------------------------------------------------
  // Idle bookkeeping
  // -------------------------------------------------------------------------

  private isBusyNow(): boolean {
    if (this.activeAttempts.size > 0) return true
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) {
        const status = cs.layers[layer].status
        if (status === 'queued' || status === 'loading' || status === 'backoff') return true
      }
    }
    return false
  }

  private refreshIdle(): void {
    if (this.disposed) {
      for (const waiter of this.idleWaiters.splice(0)) waiter()
      return
    }
    if (this.isBusyNow()) { this.wasBusy = true; return }
    if (this.wasBusy) {
      this.wasBusy = false
      this.emit('stream.idle', {})
    }
    for (const waiter of this.idleWaiters.splice(0)) waiter()
  }

  // -------------------------------------------------------------------------
  // dispose (§5.3, §7.1)
  // -------------------------------------------------------------------------

  dispose(): Promise<void> {
    if (!this.disposePromise) this.disposePromise = this.performDispose()
    return this.disposePromise
  }

  private async performDispose(): Promise<void> {
    this.disposed = true
    this.paused = true
    this.epoch += 1
    this.supersedeExpedition()
    for (const ticket of [...this.tickets.values()]) {
      if (!ticket.active) continue
      if (!ticket.settled) this.settleTicketError(ticket, new StreamError('disposed', 'streamer disposed', { cellId: ticket.cellId }))
      ticket.active = false
    }
    this.tickets.clear()
    for (const rec of this.leases.values()) rec.handle.markStale()
    this.leases.clear()
    for (const p of [...this.preloads.values()]) {
      p.active = false
      if (!p.settled) { p.settled = true; p.resolveSettled() }
    }
    this.preloads.clear()
    const attempts = [...this.activeAttempts.values()]
    this.activeAttempts.clear()
    for (const attempt of attempts) {
      attempt.valid = false
      try { attempt.controller.abort('disposed') } catch { /* ignore */ }
    }
    for (const cs of this.cells.values()) {
      for (const layer of STREAM_LAYERS) {
        const slot = cs.layers[layer]
        if (slot.status === 'loading') { slot.attemptId = 0; slot.status = 'idle' }
        else if (slot.status === 'queued' || slot.status === 'backoff') { slot.status = 'idle'; slot.retryAt = undefined }
      }
    }
    const waitMs = Math.max(0, num(this.provided.disposeWaitMs, DEFAULT_STREAMER_CONFIG.disposeWaitMs))
    if (attempts.length > 0) await this.boundedWait(Promise.allSettled(attempts.map((a) => a.done)), waitMs)
    for (const cellId of [...this.cells.keys()]) this.evictCell(cellId, 'dispose', true)
    this.plan = null
    this.demand.clear()
    this.uncoveredSince = null
    this.stallEmitted = false
    this.stallCellId = null
    if (this.pendingDisposals.length > 0) await this.boundedWait(Promise.allSettled([...this.pendingDisposals]), waitMs)
    for (const waiter of this.idleWaiters.splice(0)) waiter()
    this.events.clear()
    this.updatePeak()
  }

  private async boundedWait(promise: Promise<unknown>, ms: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        promise.then(() => undefined, () => undefined),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, ms) }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }
}
