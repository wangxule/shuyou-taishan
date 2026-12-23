/**
 * AudioBus — engine-free Web Audio mix core for Phase C.
 *
 * Design notes, requirements mapping and the evidence matrix live in
 * docs/plans/C-audio-bus.md. This module owns ONLY mixer state: six buses
 * (master + five leaf buses), per-bus volume gain, ducking, pause/resume and
 * persisted volume settings. It has no engine, renderer, DOM-event or
 * wall-clock dependency of its own: every Web Audio object it needs is
 * described by the small structural interfaces below, so unit tests (and any
 * non-browser host) can inject a stub AudioContext.
 *
 * Graph created once by init()/start() (11 GainNodes):
 *
 *   music    -> [volume] -> [duck] ┐
 *   ambience -> [volume] -> [duck] │
 *   sfx      -> [volume] -> [duck] ├-> [master] -> destination
 *   voice    -> [volume] -> [duck] │
 *   ui       -> [volume] -> [duck] ┘
 *
 *   [volume] = user volume setting for that bus (AudioVolumeSettings)
 *   [duck]   = duck envelope, 1 when no duck applies (min of active duck factors)
 *   [master] = master volume, multiplied by 0 while muted
 *
 * All envelope automation is scheduled against AudioContext.currentTime, so
 * suspending the context freezes it too. The only wall-clock use is the
 * optional auto-release timer for duck({ holdMs }) (injectable via `timer`).
 *
 * Scope boundary: this file deliberately does not load/decode assets, create
 * PannerNodes, own zone ambience or persist to IndexedDB. Those consumers attach
 * their own source graph to the input node returned by getInput(bus).
 */

// ---------------------------------------------------------------------------
// Bus ids
// ---------------------------------------------------------------------------

/** Master + the five leaf buses. Order is also the canonical settings order. */
export const BUS_IDS = ['master', 'music', 'ambience', 'sfx', 'voice', 'ui'] as const
export type BusId = (typeof BUS_IDS)[number]

/** Leaf buses that accept sources and can be ducked. Master is the final stage. */
export const LEAF_BUS_IDS = ['music', 'ambience', 'sfx', 'voice', 'ui'] as const
export type LeafBusId = (typeof LEAF_BUS_IDS)[number]

export type DuckTarget = LeafBusId

/** A voice line / UI prompt / dialogue should duck music and ambience by default. */
export const DEFAULT_DUCK_TARGETS: readonly DuckTarget[] = ['music', 'ambience']

// ---------------------------------------------------------------------------
// Volume settings (persisted, schema v1, storage key shuyou-ts.audio.v1)
// ---------------------------------------------------------------------------

export const AUDIO_VOLUME_STORAGE_KEY = 'shuyou-ts.audio.v1'
export const AUDIO_VOLUME_SCHEMA_VERSION = 1

/** Minimal localStorage-like surface; keeps this module usable outside a browser. */
export interface AudioStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Volume settings for all six buses + a global mute flag. All volumes are 0..1. */
export interface AudioVolumeSettings {
  schemaVersion: typeof AUDIO_VOLUME_SCHEMA_VERSION
  master: number
  music: number
  ambience: number
  sfx: number
  voice: number
  ui: number
  muted: boolean
}

export type AudioVolumePatch = Partial<Record<BusId, number>> & { muted?: boolean }

/** Balanced starting mix. The master default leaves 20% headroom for mixing. */
export const DEFAULT_AUDIO_VOLUME_SETTINGS: Readonly<AudioVolumeSettings> = Object.freeze({
  schemaVersion: AUDIO_VOLUME_SCHEMA_VERSION,
  master: 0.8,
  music: 0.6,
  ambience: 0.8,
  sfx: 0.9,
  voice: 1,
  ui: 0.8,
  muted: false,
})

export function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value))
}

/** dB -> linear gain. 0 dB = 1, -6 dB ≈ 0.501, -12 dB ≈ 0.251. */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

/** Linear gain -> dB. Zero and negative gains map to -Infinity (silence). */
export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain)
}

/**
 * Coerce unknown persisted input into a safe AudioVolumeSettings value.
 * - finite numbers in range are clamped to 0..1
 * - missing / non-numeric / NaN values fall back to the default mix
 * - muted is true only when the stored value is literally true
 * Unknown schema versions are read tolerantly (field-by-field).
 */
export function sanitizeAudioVolumeSettings(input: unknown): AudioVolumeSettings {
  const raw: Record<string, unknown> = input !== null && typeof input === 'object'
    ? (input as Record<string, unknown>)
    : {}
  const read = (bus: BusId): number => {
    const value = raw[bus]
    if (typeof value === 'number' && Number.isFinite(value)) return clamp(value, 0, 1)
    return DEFAULT_AUDIO_VOLUME_SETTINGS[bus]
  }
  return {
    schemaVersion: AUDIO_VOLUME_SCHEMA_VERSION,
    master: read('master'),
    music: read('music'),
    ambience: read('ambience'),
    sfx: read('sfx'),
    voice: read('voice'),
    ui: read('ui'),
    muted: raw.muted === true,
  }
}

function defaultAudioStorage(): AudioStorage | null {
  try {
    const storage = (globalThis as { localStorage?: AudioStorage }).localStorage
    return storage ?? null
  } catch {
    return null
  }
}

/** Read + sanitize the persisted mix. Missing/corrupt/throwing storage yields defaults. */
export function loadAudioVolumeSettings(storage: AudioStorage | null | undefined): AudioVolumeSettings {
  if (!storage) return { ...DEFAULT_AUDIO_VOLUME_SETTINGS }
  try {
    const raw = storage.getItem(AUDIO_VOLUME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AUDIO_VOLUME_SETTINGS }
    return sanitizeAudioVolumeSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_AUDIO_VOLUME_SETTINGS }
  }
}

/** Sanitize and persist the mix (best effort: quota / private-mode failures are swallowed). */
export function saveAudioVolumeSettings(
  storage: AudioStorage | null | undefined,
  settings: AudioVolumeSettings | AudioVolumePatch,
): AudioVolumeSettings {
  const clean = sanitizeAudioVolumeSettings(settings)
  if (storage) {
    try { storage.setItem(AUDIO_VOLUME_STORAGE_KEY, JSON.stringify(clean)) } catch { /* storage unavailable */ }
  }
  return clean
}

// ---------------------------------------------------------------------------
// Structural Web Audio seam (a real AudioContext satisfies AudioContextLike)
// ---------------------------------------------------------------------------

export interface AudioParamLike {
  value: number
  setValueAtTime(value: number, startTime: number): unknown
  linearRampToValueAtTime(value: number, endTime: number): unknown
  cancelScheduledValues(startTime: number): unknown
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown
  disconnect?(): void
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike
}

/** The subset of Web Audio AudioContext the bus uses. Pass a real one or a stub. */
export interface AudioContextLike {
  readonly currentTime: number
  readonly state: string
  readonly destination: AudioNodeLike
  createGain(): GainNodeLike
  suspend?(): Promise<void>
  resume?(): Promise<void>
  close?(): Promise<void>
}

export type AudioContextFactory = () => AudioContextLike

type AudioContextCtor = new () => AudioContextLike

/**
 * Use the platform AudioContext when present. App code should call this lazily
 * from a user gesture (see start()); unit tests never take this path.
 */
export function createBrowserAudioContext(): AudioContextLike {
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextCtor
    webkitAudioContext?: AudioContextCtor
  }
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext
  if (typeof Ctor !== 'function') {
    throw new Error('AudioBus: Web Audio AudioContext is unavailable; pass options.context or options.createContext')
  }
  return new Ctor()
}

// ---------------------------------------------------------------------------
// Ducking contract
// ---------------------------------------------------------------------------

export const DEFAULT_DUCK_FACTOR = 0.35
export const DEFAULT_DUCK_ATTACK_MS = 80
export const DEFAULT_DUCK_RELEASE_MS = 400

export type DuckPhase = 'active' | 'releasing'

export interface DuckOptions {
  /** Buses attenuated while this duck is active. Default: ['music', 'ambience']. 'master' is not allowed. */
  targets?: readonly DuckTarget[]
  /** Linear gain multiplier in 0..1 applied to targets. 0 = silence, 1 = no change. Default 0.35. */
  factor?: number
  /** Alternative to factor: attenuation in dB (<= 0). E.g. -12 -> 0.251. Takes precedence over factor. */
  depthDb?: number
  /** Ramp-from-current duration when the duck starts. Default 80 ms. */
  attackMs?: number
  /** Ramp-to-restore duration when the duck is released. Default 400 ms. */
  releaseMs?: number
  /** Auto-release after this many ms of hold. null/undefined = caller must call handle.release(). */
  holdMs?: number | null
  /** Explicit id, e.g. 'voice:line-42'. Must be unique among live ducks. Auto 'duck-N' when omitted. */
  id?: string
  /** Free-form owner for diagnostics / coordinated release. */
  owner?: string
}

export interface DuckHandle {
  readonly id: string
  readonly owner: string | null
  readonly targets: readonly DuckTarget[]
  /** Linear factor actually applied (after depthDb/factor/default resolution + clamp). */
  readonly factor: number
  /** Equivalent depth in dB (gainToDb(factor); -Infinity when factor is 0). */
  readonly depthDb: number
  /** Release this duck. Idempotent. `immediate` skips the release ramp. */
  release(immediate?: boolean): void
}

export interface DuckState {
  id: string
  owner: string | null
  targets: DuckTarget[]
  factor: number
  depthDb: number
  phase: DuckPhase
  startedAt: number
  holdMs: number | null
  attackMs: number
  releaseMs: number
}

// ---------------------------------------------------------------------------
// Small injectable timer seam (only used for duck hold auto-release)
// ---------------------------------------------------------------------------

export interface AudioBusTimer {
  setTimeout(handler: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

const SYSTEM_TIMER: AudioBusTimer = {
  setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as number),
}

// ---------------------------------------------------------------------------
// Public nodes + snapshot shapes
// ---------------------------------------------------------------------------

export interface BusNodePair {
  /** User volume gain: sources connect here (the bus input). */
  readonly volume: GainNodeLike
  /** Duck envelope gain: always sits between volume and master. */
  readonly duck: GainNodeLike
}

export interface AudioBusNodes {
  readonly master: GainNodeLike
  readonly buses: Record<LeafBusId, BusNodePair>
}

export interface AudioBusSnapshot {
  initialized: boolean
  paused: boolean
  closed: boolean
  contextState: string | null
  volumes: AudioVolumeSettings
  /** Steady-state product of master (0 while muted) x bus volume x active duck factor. */
  effectiveGains: Record<BusId, number>
  ducks: DuckState[]
}

export interface AudioBusOptions {
  /** Existing context (or stub). The graph is built immediately in the constructor. */
  context?: AudioContextLike
  /** Lazy context factory used by init()/start(). Defaults to the platform AudioContext. */
  createContext?: AudioContextFactory
  /** Storage for volume settings. undefined = try globalThis.localStorage; null = no persistence. */
  storage?: AudioStorage | null
  /** Initial volume override merged over persisted settings (not saved until a change). */
  settings?: AudioVolumePatch
  /** Persist every volume change (default: true when a storage is available). */
  autoPersist?: boolean
  /** Timer seam for duck hold auto-release. Defaults to globalThis.setTimeout. */
  timer?: AudioBusTimer
  /** Per-bus defaults merged under every duck() call. */
  duckDefaults?: Partial<DuckOptions>
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function stripUndefined<T extends object>(input: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(input) as (keyof T)[]) {
    if (input[key] !== undefined) out[key] = input[key]
  }
  return out
}

function isResumableState(state: string): boolean {
  return state === 'suspended' || state === 'interrupted'
}

function seedParam(param: AudioParamLike, value: number, now: number): void {
  param.cancelScheduledValues(now)
  param.setValueAtTime(value, now)
}

interface InternalDuck {
  id: string
  owner: string | null
  targets: DuckTarget[]
  factor: number
  attackMs: number
  releaseMs: number
  holdMs: number | null
  startedAt: number
  phase: DuckPhase
  holdTimer: unknown
  releaseTimer: unknown
}

// ---------------------------------------------------------------------------
// AudioBus
// ---------------------------------------------------------------------------

export class AudioBus {
  private readonly _storage: AudioStorage | null
  private readonly _autoPersist: boolean
  private readonly _createContext: AudioContextFactory
  private readonly _timer: AudioBusTimer
  private readonly _duckDefaults: DuckOptions
  private readonly _listeners = new Set<(snapshot: AudioBusSnapshot) => void>()

  private _context: AudioContextLike | null = null
  private _nodes: AudioBusNodes | null = null
  private _volumes: AudioVolumeSettings
  private _paused = false
  private _closed = false
  /** GA-02: generation for pause()/resume() reconciliation (superseded queued tasks no-op). */
  private _lifecycleSeq = 0
  private _lifecycleTail: Promise<void> = Promise.resolve()
  private _duckSeq = 0
  private readonly _activeDucks = new Map<string, InternalDuck>()
  private readonly _releasingDucks = new Map<string, InternalDuck>()

  constructor(options: AudioBusOptions = {}) {
    this._storage = options.storage === undefined ? defaultAudioStorage() : options.storage
    this._autoPersist = options.autoPersist ?? this._storage !== null
    this._createContext = options.createContext ?? (() => createBrowserAudioContext())
    this._timer = options.timer ?? SYSTEM_TIMER
    this._duckDefaults = options.duckDefaults ?? {}

    const persisted = loadAudioVolumeSettings(this._storage)
    const merged = options.settings
      ? { ...persisted, ...stripUndefined(options.settings) }
      : persisted
    this._volumes = sanitizeAudioVolumeSettings(merged)

    // An injected context means the caller already owns a live graph; wire it now.
    if (options.context) this._attachContext(options.context)
  }

  // ---- lifecycle ---------------------------------------------------------

  get initialized(): boolean { return this._nodes !== null }
  get paused(): boolean { return this._paused }
  get closed(): boolean { return this._closed }
  get contextState(): string | null { return this._context?.state ?? null }

  getContext(): AudioContextLike | null { return this._context }

  /** The live gain nodes (diagnostics/tests). Null until init()/start(). */
  getNodes(): AudioBusNodes | null { return this._nodes }

  /**
   * Create the context + 11-node graph once. Idempotent. Does NOT resume the
   * context: call start() from the user gesture, or resume() after a pause.
   */
  init(): AudioContextLike {
    this._assertUsable()
    if (this._context && this._nodes) return this._context
    const ctx = this._createContext()
    this._attachContext(ctx)
    this._emitChange()
    return ctx
  }

  /**
   * User-gesture unlock: create the graph if needed, then resume the context
   * unless the bus was explicitly paused. Idempotent; never overrides pause().
   */
  async start(): Promise<void> {
    this._assertUsable()
    const ctx = this.init()
    if (!this._paused && isResumableState(ctx.state) && typeof ctx.resume === 'function') {
      await ctx.resume()
      this._emitChange()
    }
  }

  /**
   * Pause the whole mix by suspending the AudioContext (freezes all automation).
   * Safe before init(): the flag is remembered and start() will not resume the
   * context until resume() is called. Idempotent. If suspend() rejects, the
   * paused flag is rolled back and the error is re-thrown.
   */
  async pause(): Promise<void> {
    this._assertUsable()
    if (this._paused) return
    this._paused = true
    const seq = ++this._lifecycleSeq
    await this._enqueueLifecycle(async () => {
      // GA-02: a newer resume() superseded this task while it waited in the queue.
      if (seq !== this._lifecycleSeq) return
      const ctx = this._context
      if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
        try {
          await ctx.suspend()
        } catch (error) {
          if (seq === this._lifecycleSeq) this._paused = false
          throw error
        }
      }
    })
    await this._whenLifecycleIdle()
    this._emitChange()
  }

  /**
   * Clear the paused flag and resume a suspended/interrupted context.
   * Does not create a context (resume must not unlock audio before a gesture).
   * Idempotent; on resume() rejection the paused flag is rolled back.
   */
  async resume(): Promise<void> {
    this._assertUsable()
    this._paused = false
    const seq = ++this._lifecycleSeq
    await this._enqueueLifecycle(async () => {
      // GA-02: a newer pause() superseded this task while it waited in the queue.
      if (seq !== this._lifecycleSeq) return
      const ctx = this._context
      if (ctx && isResumableState(ctx.state) && typeof ctx.resume === 'function') {
        try {
          await ctx.resume()
        } catch (error) {
          if (seq === this._lifecycleSeq) this._paused = true
          throw error
        }
      }
    })
    await this._whenLifecycleIdle()
    this._emitChange()
  }

  /**
   * GA-02: pause()/resume() are serialised. A rapid pause→resume used to see
   * ctx.state still "running" (suspend pending), skip ctx.resume(), and end with
   * paused=false while the context stayed suspended (or the mirror case). Each
   * queued task re-checks the latest desired state; the calls share the tail so
   * every caller only resolves after the context has caught up with the latest
   * request.
   */
  private _enqueueLifecycle(task: () => Promise<void>): Promise<void> {
    const run = this._lifecycleTail.then(task, task)
    this._lifecycleTail = run.then(() => undefined, () => undefined)
    return run
  }

  /** Wait until all lifecycle tasks queued so far (including ones queued while waiting) settle. */
  private async _whenLifecycleIdle(): Promise<void> {
    for (;;) {
      const tail = this._lifecycleTail
      await tail
      if (tail === this._lifecycleTail) return
    }
  }

  /**
   * Terminal teardown: clear duck timers, disconnect all 11 gain nodes and close
   * the context (if it exposes close()). Idempotent. Voice/ambience owners should
   * stop their sources before calling this. Throws afterwards on mutators.
   */
  async dispose(): Promise<void> {
    if (this._closed) return
    this._closed = true
    // GA-02: invalidate queued / in-flight lifecycle tasks (a late suspend rejection must not
    // roll the paused flag back after dispose).
    this._lifecycleSeq += 1
    for (const record of [...this._activeDucks.values(), ...this._releasingDucks.values()]) {
      this._clearDuckTimers(record)
    }
    this._activeDucks.clear()
    this._releasingDucks.clear()
    const ctx = this._context
    const nodes = this._nodes
    this._context = null
    this._nodes = null
    if (nodes) {
      for (const id of LEAF_BUS_IDS) {
        const pair = nodes.buses[id]
        safeDisconnect(pair.volume)
        safeDisconnect(pair.duck)
      }
      safeDisconnect(nodes.master)
    }
    if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
      try { await ctx.close() } catch { /* closing an already-dead context is not fatal */ }
    }
    this._emitChange()
  }

  // ---- graph access -----------------------------------------------------

  /**
   * Input gain node for a leaf bus. Connect source graphs to this node: the bus
   * volume, duck envelope and master stage all follow. Throws before init().
   */
  getInput(bus: BusId): GainNodeLike {
    this._assertUsable()
    this._assertBus(bus)
    if (bus === 'master') {
      throw new RangeError('AudioBus.getInput: master has no source input; connect sources to a leaf bus')
    }
    if (!this._nodes) throw new Error('AudioBus is not initialized; call init() or start() first')
    return this._nodes.buses[bus].volume
  }

  // ---- volumes -----------------------------------------------------------

  getVolume(bus: BusId): number {
    this._assertBus(bus)
    return this._volumes[bus]
  }

  getVolumes(): AudioVolumeSettings { return { ...this._volumes } }

  isMuted(): boolean { return this._volumes.muted }

  /**
   * Set one bus volume (0..1, clamped). `rampMs` > 0 smooths the change with a
   * linear ramp from the node's current value. Persists + notifies when changed.
   */
  setVolume(bus: BusId, value: number, rampMs = 0): void {
    this._assertUsable()
    this._assertBus(bus)
    const next = this._requireUnit(value, `setVolume(${bus})`)
    const seconds = this._requireMs(rampMs, 'setVolume(rampMs)') / 1000
    if (this._volumes[bus] === next) return
    this._volumes = { ...this._volumes, [bus]: next }
    this._applyVolumeNode(bus, seconds * 1000)
    this._persist()
    this._emitChange()
  }

  /**
   * Apply several volume/mute changes at once (one notification, one persist).
   * Same validation/clamping as setVolume; undefined fields are left untouched.
   */
  setVolumes(patch: AudioVolumePatch, rampMs = 0): void {
    this._assertUsable()
    const seconds = this._requireMs(rampMs, 'setVolumes(rampMs)') / 1000
    let changed = false
    for (const bus of BUS_IDS) {
      const value = patch[bus]
      if (value === undefined) continue
      const next = this._requireUnit(value, `setVolumes(${bus})`)
      if (this._volumes[bus] === next) continue
      this._volumes = { ...this._volumes, [bus]: next }
      changed = true
      this._applyVolumeNode(bus, seconds * 1000)
    }
    if (typeof patch.muted === 'boolean' && patch.muted !== this._volumes.muted) {
      this._volumes = { ...this._volumes, muted: patch.muted }
      changed = true
      this._applyVolumeNode('master', seconds * 1000)
    }
    if (!changed) return
    this._persist()
    this._emitChange()
  }

  /** Mute/unmute at the master stage; bus volumes are preserved and restored. */
  setMuted(muted: boolean, rampMs = 0): void {
    this._assertUsable()
    if (this._volumes.muted === muted) return
    const seconds = this._requireMs(rampMs, 'setMuted(rampMs)') / 1000
    this._volumes = { ...this._volumes, muted }
    this._applyVolumeNode('master', seconds * 1000)
    this._persist()
    this._emitChange()
  }

  toggleMuted(rampMs = 0): boolean {
    this.setMuted(!this._volumes.muted, rampMs)
    return this._volumes.muted
  }

  /** Restore the default mix (and muted=false), applying it to live nodes. */
  resetVolumes(rampMs = 0): void {
    this._assertUsable()
    const seconds = this._requireMs(rampMs, 'resetVolumes(rampMs)') / 1000
    this._volumes = { ...DEFAULT_AUDIO_VOLUME_SETTINGS }
    if (this._nodes) {
      for (const bus of BUS_IDS) this._applyVolumeNode(bus, seconds * 1000)
    }
    this._persist()
    this._emitChange()
  }

  /** Re-read persisted settings and apply them to the graph. Returns the new mix. */
  reloadVolumes(rampMs = 0): AudioVolumeSettings {
    this._assertUsable()
    const seconds = this._requireMs(rampMs, 'reloadVolumes(rampMs)') / 1000
    this._volumes = loadAudioVolumeSettings(this._storage)
    if (this._nodes) {
      for (const bus of BUS_IDS) this._applyVolumeNode(bus, seconds * 1000)
    }
    this._emitChange()
    return this.getVolumes()
  }

  /** Force-persist the current volumes (no-op without storage / autoPersist). */
  persistVolumes(): AudioVolumeSettings {
    const clean = saveAudioVolumeSettings(this._autoPersist ? this._storage : null, this._volumes)
    this._volumes = clean
    return { ...clean }
  }

  // ---- ducking -----------------------------------------------------------

  /**
   * Start a duck (by default music + ambience -> factor 0.35, 80 ms attack).
   * Overlapping ducks combine by taking the DEEPEST factor per target; when a
   * duck is released the target ramps back to the next-deepest still-active
   * duck (or 1). With `holdMs` the duck auto-releases after that many ms; without
   * it the caller owns the returned handle and calls handle.release().
   *
   * Throws before init()/after dispose(), or for invalid targets/options.
   */
  duck(options: DuckOptions = {}): DuckHandle {
    this._assertUsable()
    const ctx = this._context
    if (!ctx || !this._nodes) {
      throw new Error('AudioBus is not initialized; call init() or start() before duck()')
    }
    const merged: DuckOptions = { ...this._duckDefaults, ...stripUndefined(options) }
    const targets = this._normalizeDuckTargets(merged.targets)
    const factor = this._resolveDuckFactor(merged)
    const attackMs = this._requireMs(merged.attackMs, 'duck(attackMs)', DEFAULT_DUCK_ATTACK_MS)
    const releaseMs = this._requireMs(merged.releaseMs, 'duck(releaseMs)', DEFAULT_DUCK_RELEASE_MS)
    const holdMs = merged.holdMs === undefined || merged.holdMs === null
      ? null
      : this._requireMs(merged.holdMs, 'duck(holdMs)')
    const id = merged.id ?? `duck-${++this._duckSeq}`
    if (this._activeDucks.has(id) || this._releasingDucks.has(id)) {
      throw new Error(`AudioBus.duck: duck id "${id}" is already in use`)
    }
    const before = new Map<DuckTarget, number>()
    for (const target of targets) before.set(target, this._effectiveDuckFactor(target))
    const record: InternalDuck = {
      id,
      owner: merged.owner ?? null,
      targets,
      factor,
      attackMs,
      releaseMs,
      holdMs,
      startedAt: ctx.currentTime,
      phase: 'active',
      holdTimer: null,
      releaseTimer: null,
    }
    this._activeDucks.set(id, record)
    for (const target of targets) {
      const after = this._effectiveDuckFactor(target)
      if (after !== before.get(target)) this._rampDuck(target, after, attackMs / 1000)
    }
    if (holdMs !== null) {
      record.holdTimer = this._timer.setTimeout(() => {
        record.holdTimer = null
        this._releaseDuck(id, false)
      }, holdMs)
    }
    this._emitChange()
    return {
      id,
      owner: record.owner,
      targets: Object.freeze([...targets]),
      factor,
      depthDb: gainToDb(factor),
      release: (immediate?: boolean) => { this._releaseDuck(id, immediate === true) },
    }
  }

  /** Snapshot of active and still-releasing ducks (for diagnostics / tests). */
  getDucks(): DuckState[] {
    const out: DuckState[] = []
    for (const record of [...this._activeDucks.values(), ...this._releasingDucks.values()]) {
      out.push({
        id: record.id,
        owner: record.owner,
        targets: [...record.targets],
        factor: record.factor,
        depthDb: gainToDb(record.factor),
        phase: record.phase,
        startedAt: record.startedAt,
        holdMs: record.holdMs,
        attackMs: record.attackMs,
        releaseMs: record.releaseMs,
      })
    }
    return out
  }

  /** Release every live duck (releasing ones are also snapped if immediate=true). */
  releaseAllDucks(immediate = false): void {
    if (this._closed) return
    const ids = [...this._activeDucks.keys(), ...this._releasingDucks.keys()]
    for (const id of ids) this._releaseDuck(id, immediate)
  }

  // ---- introspection -----------------------------------------------------

  /** Steady-state mix coefficient for a bus (ignores in-flight ramps). */
  getEffectiveGain(bus: BusId): number {
    this._assertBus(bus)
    const master = this._volumes.muted ? 0 : this._volumes.master
    if (bus === 'master') return master
    return master * this._volumes[bus] * this._effectiveDuckFactor(bus)
  }

  snapshot(): AudioBusSnapshot {
    const effectiveGains = {} as Record<BusId, number>
    for (const bus of BUS_IDS) effectiveGains[bus] = this.getEffectiveGain(bus)
    return {
      initialized: this.initialized,
      paused: this._paused,
      closed: this._closed,
      contextState: this.contextState,
      volumes: this.getVolumes(),
      effectiveGains,
      ducks: this.getDucks(),
    }
  }

  /**
   * Subscribe to mixer changes (volume, mute, pause/resume, duck, init, dispose).
   * Listener errors are isolated: a throwing subscriber cannot break audio state.
   */
  onChange(listener: (snapshot: AudioBusSnapshot) => void): () => void {
    this._listeners.add(listener)
    return () => { this._listeners.delete(listener) }
  }

  // ---- internals: graph --------------------------------------------------

  private _assertUsable(): void {
    if (this._closed) throw new Error('AudioBus is disposed; create a new AudioBus to use audio again')
  }

  private _assertBus(bus: BusId): void {
    if (!(BUS_IDS as readonly string[]).includes(bus)) {
      throw new RangeError(`AudioBus: unknown bus "${String(bus)}" (expected one of ${BUS_IDS.join(', ')})`)
    }
  }

  private _requireUnit(value: number, label: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new RangeError(`AudioBus.${label}: expected a finite number in 0..1`)
    }
    return clamp(value, 0, 1)
  }

  private _requireMs(value: number | undefined, label: string, fallback = 0): number {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new RangeError(`AudioBus.${label}: expected a finite number of milliseconds`)
    }
    return Math.max(0, value)
  }

  private _attachContext(ctx: AudioContextLike): void {
    const master = ctx.createGain()
    const buses = {} as Record<LeafBusId, BusNodePair>
    for (const id of LEAF_BUS_IDS) {
      const volume = ctx.createGain()
      const duck = ctx.createGain()
      volume.connect(duck)
      duck.connect(master)
      buses[id] = { volume, duck }
    }
    master.connect(ctx.destination)
    const now = ctx.currentTime
    seedParam(master.gain, this._masterGainTarget(), now)
    for (const id of LEAF_BUS_IDS) {
      seedParam(buses[id].volume.gain, this._volumes[id], now)
      seedParam(buses[id].duck.gain, 1, now)
    }
    this._context = ctx
    this._nodes = { master, buses }
  }

  private _masterGainTarget(): number {
    return this._volumes.muted ? 0 : this._volumes.master
  }

  private _volumeNodeParam(bus: BusId): AudioParamLike | null {
    const nodes = this._nodes
    if (!nodes) return null
    return bus === 'master' ? nodes.master.gain : nodes.buses[bus].volume.gain
  }

  private _applyVolumeNode(bus: BusId, rampMs: number): void {
    const param = this._volumeNodeParam(bus)
    if (!param) return
    const target = bus === 'master' ? this._masterGainTarget() : this._volumes[bus]
    this._rampParam(param, target, Math.max(0, rampMs) / 1000)
  }

  private _rampDuck(target: DuckTarget, factor: number, seconds: number): void {
    const nodes = this._nodes
    if (!nodes) return
    this._rampParam(nodes.buses[target].duck.gain, factor, seconds)
  }

  /**
   * Schedule an AudioParam ramp from the value it has RIGHT NOW to `target`.
   * Reading .value before cancelScheduledValues(now) anchors mid-ramp changes;
   * cancel + setValueAtTime(current, now) + linearRamp is the portable pattern.
   */
  private _rampParam(param: AudioParamLike, target: number, seconds: number): void {
    const ctx = this._context
    if (!ctx) return
    const now = ctx.currentTime
    if (!(seconds > 0)) {
      param.cancelScheduledValues(now)
      param.setValueAtTime(target, now)
      return
    }
    const current = param.value
    param.cancelScheduledValues(now)
    param.setValueAtTime(current, now)
    param.linearRampToValueAtTime(target, now + seconds)
  }

  // ---- internals: duck state ---------------------------------------------

  private _effectiveDuckFactor(target: DuckTarget): number {
    let factor = 1
    for (const record of this._activeDucks.values()) {
      if (record.targets.includes(target) && record.factor < factor) factor = record.factor
    }
    return factor
  }

  private _normalizeDuckTargets(input: readonly DuckTarget[] | undefined): DuckTarget[] {
    const list = input === undefined ? DEFAULT_DUCK_TARGETS : input
    if (!Array.isArray(list) || list.length === 0) {
      throw new RangeError('AudioBus.duck: targets must be a non-empty array of leaf buses')
    }
    const out: DuckTarget[] = []
    for (const target of list) {
      if (target === 'master') {
        throw new RangeError('AudioBus.duck: master cannot be a duck target; duck leaf buses instead')
      }
      if (!(LEAF_BUS_IDS as readonly string[]).includes(target as string)) {
        throw new RangeError(`AudioBus.duck: unknown duck target "${String(target)}"`)
      }
      if (!out.includes(target)) out.push(target)
    }
    return out
  }

  private _resolveDuckFactor(options: DuckOptions): number {
    if (options.depthDb !== undefined) {
      if (typeof options.depthDb !== 'number' || !Number.isFinite(options.depthDb)) {
        throw new RangeError('AudioBus.duck: depthDb must be a finite number <= 0')
      }
      // Ducking only attenuates: positive dB is clamped to unity (no boost).
      return clamp(dbToGain(options.depthDb), 0, 1)
    }
    if (options.factor !== undefined) {
      if (typeof options.factor !== 'number' || !Number.isFinite(options.factor)) {
        throw new RangeError('AudioBus.duck: factor must be a finite number in 0..1')
      }
      return clamp(options.factor, 0, 1)
    }
    return DEFAULT_DUCK_FACTOR
  }

  private _clearDuckTimers(record: InternalDuck): void {
    if (record.holdTimer !== null && record.holdTimer !== undefined) this._timer.clearTimeout(record.holdTimer)
    record.holdTimer = null
    if (record.releaseTimer !== null && record.releaseTimer !== undefined) this._timer.clearTimeout(record.releaseTimer)
    record.releaseTimer = null
  }

  private _releaseDuck(id: string, immediate: boolean): void {
    if (this._closed) return
    const record = this._activeDucks.get(id)
    if (!record) {
      // Already releasing: a second release() is a no-op unless we were asked to snap.
      const releasing = this._releasingDucks.get(id)
      if (releasing && immediate) {
        this._clearDuckTimers(releasing)
        this._releasingDucks.delete(id)
        for (const target of releasing.targets) {
          this._rampDuck(target, this._effectiveDuckFactor(target), 0)
        }
        this._emitChange()
      }
      return
    }
    this._clearDuckTimers(record)
    const before = new Map<DuckTarget, number>()
    for (const target of record.targets) before.set(target, this._effectiveDuckFactor(target))
    this._activeDucks.delete(id)
    for (const target of record.targets) {
      const after = this._effectiveDuckFactor(target)
      if (after !== before.get(target)) {
        this._rampDuck(target, after, immediate ? 0 : record.releaseMs / 1000)
      }
    }
    if (!immediate && record.releaseMs > 0) {
      record.phase = 'releasing'
      this._releasingDucks.set(id, record)
      record.releaseTimer = this._timer.setTimeout(() => {
        record.releaseTimer = null
        if (this._releasingDucks.get(id) === record) {
          this._releasingDucks.delete(id)
          this._emitChange()
        }
      }, record.releaseMs)
    }
    this._emitChange()
  }

  // ---- internals: persistence + listeners --------------------------------

  private _persist(): void {
    if (!this._autoPersist || !this._storage) return
    try { this._storage.setItem(AUDIO_VOLUME_STORAGE_KEY, JSON.stringify(this._volumes)) } catch { /* best effort */ }
  }

  private _emitChange(): void {
    if (this._listeners.size === 0) return
    const snap = this.snapshot()
    for (const listener of [...this._listeners]) {
      try { listener(snap) } catch { /* a subscriber must never break the audio graph */ }
    }
  }
}

function safeDisconnect(node: AudioNodeLike): void {
  try { node.disconnect?.() } catch { /* already disconnected */ }
}
