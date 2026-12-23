/**
 * avatarFootsteps — procedural footstep SFX for the 泰山行者 avatar.
 *
 * The shared animationState machine already raises `footstep` events at the exact
 * foot-plant phase (walk / jog / run / sprint × terrain, with a per-gait intensity).
 * This module turns those events into short terrain-flavoured Web Audio impacts —
 * no audio assets: a low body thump (sine sweep) + a band-passed noise click/scuff.
 *
 *   stone  — 青石板: bright short click, tight thump
 *   stairs — 石阶: brighter/longer ring + sharper click
 *   earth  — 土路: low muffled thud, little click
 *
 * Loudness follows the event's intensity (walk 0.45 → sprint 1.0) and the gait; the
 * class applies the user's sfx × master volume (muted → 0). It is wired from app.ts:
 * `avatarFootsteps.handleEvents(avatarVisual.drainAnimationEvents())`.
 */
import type { AnimationEvent, AnimationFootstepEvent, MovingState, TerrainKind } from './animationState.ts'

export const FOOTSTEP_SURFACES = ['stone', 'stairs', 'earth'] as const
export type FootstepSurface = (typeof FOOTSTEP_SURFACES)[number]

export const FOOTSTEP_SURFACE_LABELS: Readonly<Record<FootstepSurface, string>> = Object.freeze({
  stone: '青石板', stairs: '石阶', earth: '土路',
})

/** Animation-state terrain → footstep material. */
export function footstepSurfaceForTerrain(terrain: TerrainKind): FootstepSurface {
  switch (terrain) {
    case 'stairsUp':
    case 'stairsDown':
      return 'stairs'
    case 'uphill':
    case 'downhill':
      return 'earth'
    default:
      return 'stone'
  }
}

/** App-side material pick: terrain wins; flat ground falls back to the zone's paving. */
export function footstepSurfaceForContext(terrain: TerrainKind, zoneId?: string | null): FootstepSurface {
  if (terrain !== 'flat') return footstepSurfaceForTerrain(terrain)
  return zoneId === 'stairs' ? 'stairs' : 'stone'
}

/** Gait → loudness curve (final gain is further scaled by the event intensity). */
export const FOOTSTEP_GAIT_GAIN: Readonly<Record<MovingState, number>> = Object.freeze({
  walk: 0.5, jog: 0.66, run: 0.84, sprint: 1,
})

export interface FootstepVoiceSpec {
  surface: FootstepSurface
  state: MovingState
  foot: 'left' | 'right'
  /** Peak envelope gain (0..1) for this step (already includes gait + intensity). */
  gain: number
  durationSec: number
  /** Low body thump (Hz) at the attack; sweeps down ~45% over the envelope. */
  bodyHz: number
  bodyGain: number
  /** Band-passed noise click/scuff centre frequency (Hz) and Q. */
  clickHz: number
  clickGain: number
  noiseQ: number
  noiseGain: number
  /** Small deterministic pitch variance (0.94..1.06) from stepIndex + foot. */
  pitch: number
}

interface SurfaceVoice {
  bodyHz: number
  bodyGain: number
  clickHz: number
  clickGain: number
  noiseQ: number
  noiseGain: number
  durationSec: number
}

const SURFACE_VOICE: Readonly<Record<FootstepSurface, SurfaceVoice>> = Object.freeze({
  stone: { bodyHz: 104, bodyGain: 0.58, clickHz: 2050, clickGain: 0.5, noiseQ: 1.5, noiseGain: 0.42, durationSec: 0.105 },
  stairs: { bodyHz: 126, bodyGain: 0.52, clickHz: 2750, clickGain: 0.6, noiseQ: 2.4, noiseGain: 0.36, durationSec: 0.085 },
  earth: { bodyHz: 74, bodyGain: 0.72, clickHz: 520, clickGain: 0.22, noiseQ: 0.7, noiseGain: 0.5, durationSec: 0.15 },
})

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Pure: animation footstep event → synthesis recipe (unit-testable, deterministic). */
export function footstepVoiceSpec(event: AnimationFootstepEvent, surfaceOverride?: FootstepSurface): FootstepVoiceSpec {
  const surface = surfaceOverride ?? footstepSurfaceForTerrain(event.terrain)
  const v = SURFACE_VOICE[surface]
  const intensity = clamp01(Number.isFinite(event.intensity) ? event.intensity : 0.5)
  const gait = FOOTSTEP_GAIT_GAIN[event.state] ?? 0.5
  const gain = clamp01(gait * (0.45 + 0.55 * intensity))
  const pitchJitter = 0.94 + hash01(event.stepIndex * 7.13 + (event.foot === 'right' ? 3.7 : 0) + 1.3) * 0.12
  const footBias = event.foot === 'right' ? 1.035 : 0.97
  // Heavier gaits land a touch shorter/tighter; walking has a slightly longer scuff.
  const durationSec = v.durationSec * (0.86 + 0.28 * (1 - intensity))
  return {
    surface, state: event.state, foot: event.foot, gain, durationSec,
    bodyHz: v.bodyHz, bodyGain: v.bodyGain,
    clickHz: v.clickHz, clickGain: v.clickGain,
    noiseQ: v.noiseQ, noiseGain: v.noiseGain,
    pitch: pitchJitter * footBias,
  }
}

/** Minimal sink contract (Web Audio in production, a spy in unit tests). */
export interface FootstepSink {
  play(spec: FootstepVoiceSpec): void
  audioState?(): string | null
  dispose?(): void
}

/** GA-05: minimal shared-mix surface satisfied by the app's AudioBus (getContext + sfx input). */
export interface FootstepAudioBusLike {
  getContext(): unknown
  getInput(bus: 'sfx'): unknown
}

export interface WebAudioFootstepSinkOptions {
  /** Factory for an own AudioContext (standalone / tests). */
  factory?: () => AudioContextLike | null
  /** Shared AudioBus: reuse its AudioContext and route through its sfx leaf input. */
  bus?: FootstepAudioBusLike | null
}

function defaultAudioContextFactory(): AudioContextLike | null {
  const g = globalThis as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike }
  const Ctor = g.AudioContext ?? g.webkitAudioContext
  if (!Ctor) return null
  try { return new Ctor() } catch { return null }
}

interface AudioParamLike {
  value: number
  setValueAtTime(v: number, t: number): unknown
  linearRampToValueAtTime(v: number, t: number): unknown
  exponentialRampToValueAtTime(v: number, t: number): unknown
}
interface AudioNodeLike {
  connect(dest: unknown): unknown
}
interface GainNodeLike extends AudioNodeLike { gain: AudioParamLike }
interface SourceNodeLike extends AudioNodeLike {
  buffer?: unknown
  loop?: boolean
  start(t?: number): void
  stop(t?: number): void
}
interface FilterNodeLike extends AudioNodeLike {
  type: string
  frequency: AudioParamLike
  Q: AudioParamLike
}
interface OscillatorLike extends SourceNodeLike { frequency: AudioParamLike; type: string }
interface AudioContextLike {
  currentTime: number
  state?: string
  sampleRate: number
  destination: unknown
  createGain(): GainNodeLike
  createBufferSource(): SourceNodeLike
  createBiquadFilter(): FilterNodeLike
  createOscillator(): OscillatorLike
  createBuffer(channels: number, length: number, rate: number): { getChannelData(c: number): Float32Array }
  resume?(): Promise<unknown>
  close?(): Promise<unknown>
}

/** Web Audio implementation: one noise click + one sine thump per footstep event. */
export class WebAudioFootstepSink implements FootstepSink {
  private ctx: AudioContextLike | null = null
  private noise: { getChannelData(c: number): Float32Array } | null = null
  private failed = false
  private readonly factory: () => AudioContextLike | null
  private readonly bus: FootstepAudioBusLike | null
  private destination: unknown = null
  /** False when the context belongs to the shared AudioBus (never close it here). */
  private ownsContext = true

  constructor(factoryOrOptions?: (() => AudioContextLike | null) | WebAudioFootstepSinkOptions) {
    if (typeof factoryOrOptions === 'function') {
      this.factory = factoryOrOptions
      this.bus = null
    } else {
      this.bus = factoryOrOptions?.bus ?? null
      this.factory = factoryOrOptions?.factory ?? defaultAudioContextFactory
    }
  }

  audioState(): string | null {
    return this.ctx && typeof this.ctx.state === 'string' ? this.ctx.state : this.ctx ? 'unknown' : null
  }

  private ensure(): AudioContextLike | null {
    if (this.ctx || this.failed) return this.ctx
    try {
      let ctx: AudioContextLike | null
      let destination: unknown
      if (this.bus) {
        // GA-05: share the AudioBus context + sfx leaf input, so master/sfx volume, mute,
        // pause and the duck envelope all apply. Never spin up a second AudioContext.
        const shared = this.bus.getContext() as AudioContextLike | null
        if (!shared) return null // bus not started yet — retry on a later footstep
        ctx = shared
        destination = this.bus.getInput('sfx')
        this.ownsContext = false
      } else {
        ctx = this.factory()
        if (!ctx) { this.failed = true; return null }
        destination = ctx.destination
        this.ownsContext = true
      }
      this.ctx = ctx
      this.destination = destination
      const seconds = 0.6
      const rate = typeof ctx.sampleRate === 'number' && ctx.sampleRate > 0 ? ctx.sampleRate : 48000
      const len = Math.max(64, Math.floor(rate * seconds))
      const buf = ctx.createBuffer(1, len, rate)
      const d = buf.getChannelData(0)
      let s = 0x9e3779b9
      for (let i = 0; i < len; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0
        d[i] = (s / 2147483648 - 1) * (1 - i / len) * 0.9
      }
      this.noise = buf
      return ctx
    } catch { this.failed = true; return null }
  }

  play(spec: FootstepVoiceSpec): void {
    const ctx = this.ensure()
    if (!ctx || !this.noise) return
    // GA-05: the shared AudioBus owns context lifecycle. Resuming from a fixed tick is exactly
    // what a bus pause() must prevent, so only a standalone (own-context) sink resumes.
    if (this.ownsContext) {
      try { if (ctx.state === 'suspended' && ctx.resume) void ctx.resume() } catch { /* ignore */ }
    }
    try {
      const t0 = ctx.currentTime + 0.008
      const dur = Math.max(0.04, spec.durationSec)
      const end = t0 + dur
      const master = ctx.createGain()
      const peak = Math.max(0.0002, clamp01(spec.gain))
      master.gain.setValueAtTime(0.0001, t0)
      master.gain.linearRampToValueAtTime(peak, t0 + 0.006)
      master.gain.exponentialRampToValueAtTime(0.0001, end)
      master.connect(this.destination ?? ctx.destination)

      const noise = ctx.createBufferSource()
      noise.buffer = this.noise
      noise.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(spec.clickHz * spec.pitch, t0)
      filter.Q.value = spec.noiseQ
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.0001, t0)
      ng.gain.linearRampToValueAtTime(Math.max(0.0001, peak * spec.noiseGain), t0 + 0.004)
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.72)
      noise.connect(filter); filter.connect(ng); ng.connect(master)
      noise.start(t0); noise.stop(end + 0.02)

      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(spec.bodyHz * spec.pitch, t0)
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, spec.bodyHz * spec.pitch * 0.55), end)
      const og = ctx.createGain()
      og.gain.setValueAtTime(0.0001, t0)
      og.gain.linearRampToValueAtTime(Math.max(0.0001, peak * spec.bodyGain), t0 + 0.008)
      og.gain.exponentialRampToValueAtTime(0.0001, end)
      osc.connect(og); og.connect(master)
      osc.start(t0); osc.stop(end + 0.02)
    } catch { /* audio is best-effort; never let a stepped sound break gameplay */ }
  }

  dispose(): void {
    // GA-05: never close the shared AudioBus context (AudioBus.dispose owns it).
    if (this.ownsContext) {
      try { if (this.ctx && this.ctx.close) void this.ctx.close() } catch { /* ignore */ }
    }
    this.ctx = null
    this.noise = null
    this.destination = null
  }
}

export interface AvatarFootstepsOptions {
  sink?: FootstepSink | null
  enabled?: boolean
  volume?: number
  /** GA-05: shared AudioBus — the default WebAudio sink then reuses its context + sfx input. */
  bus?: FootstepAudioBusLike | null
  /** Per-event material override (default: event.terrain → stone/stairs/earth). */
  surfaceFor?: (event: AnimationFootstepEvent) => FootstepSurface
}

export interface FootstepLastEvent {
  state: MovingState
  terrain: TerrainKind
  surface: FootstepSurface
  foot: 'left' | 'right'
  intensity: number
  gain: number
  stepIndex: number
}

export interface AvatarFootstepsSnapshot {
  enabled: boolean
  volume: number
  played: number
  dropped: number
  errors: number
  last: FootstepLastEvent | null
  audioState: string | null
  hasSink: boolean
}

/** Event → footstep audio router. One instance lives on OpenWorldApp. */
export class AvatarFootsteps {
  private readonly sink: FootstepSink | null
  private enabled: boolean
  private volume: number
  private readonly surfaceFor: ((event: AnimationFootstepEvent) => FootstepSurface) | null
  private played = 0
  private dropped = 0
  private errors = 0
  private last: FootstepLastEvent | null = null

  constructor(options: AvatarFootstepsOptions = {}) {
    this.sink = options.sink === undefined ? new WebAudioFootstepSink({ bus: options.bus ?? null }) : options.sink
    this.enabled = options.enabled !== false
    this.volume = clamp01(typeof options.volume === 'number' && Number.isFinite(options.volume) ? options.volume : 1)
    this.surfaceFor = options.surfaceFor ?? null
  }

  setEnabled(enabled: boolean): void { this.enabled = enabled !== false }
  setVolume(volume: number): void { this.volume = clamp01(Number.isFinite(volume) ? volume : 0) }
  getVolume(): number { return this.volume }
  isEnabled(): boolean { return this.enabled }

  /** Drain all AnimationEvents; only `footstep` events are played, others ignored. */
  handleEvents(events: readonly AnimationEvent[]): number {
    let n = 0
    for (const ev of events) {
      if (ev && ev.type === 'footstep' && this.handle(ev)) n += 1
    }
    return n
  }

  handle(event: AnimationFootstepEvent): boolean {
    if (!this.enabled || this.volume <= 0.0005 || !this.sink) { this.dropped += 1; return false }
    try {
      const surface = this.surfaceFor ? this.surfaceFor(event) : footstepSurfaceForTerrain(event.terrain)
      const base = footstepVoiceSpec(event, surface)
      const spec = { ...base, gain: clamp01(base.gain * this.volume) }
      this.sink.play(spec)
      this.played += 1
      this.last = { state: event.state, terrain: event.terrain, surface, foot: event.foot, intensity: event.intensity, gain: spec.gain, stepIndex: event.stepIndex }
      return true
    } catch { this.errors += 1; return false }
  }

  snapshot(): AvatarFootstepsSnapshot {
    let audioState: string | null = null
    try { audioState = this.sink && this.sink.audioState ? this.sink.audioState() : null } catch { audioState = null }
    return { enabled: this.enabled, volume: this.volume, played: this.played, dropped: this.dropped, errors: this.errors, last: this.last ? { ...this.last } : null, audioState, hasSink: !!this.sink }
  }

  dispose(): void {
    try { this.sink?.dispose?.() } catch { /* ignore */ }
  }
}
