/**
 * AudioDirector — app-level sound layer built on the C-stage AudioBus.
 *
 * The AudioBus owns the six-bus mix graph (master + music/ambience/sfx/voice/ui).
 * This layer only attaches *sources* to its leaf inputs and translates gameplay
 * events into cues:
 *   - two quiet procedural beds (ambience drone + music pad) created on start()
 *   - short oscillator envelopes for ui/select/deny/stamp/quest/dialogue/pickup
 *   - dialogueOpen() ducks music+ambience by -9 dB via bus.duck(); dialogueClose()
 *     releases the same handle.
 *
 * Everything is best-effort: if Web Audio is missing (Node tests, blocked autoplay,
 * no audio device) start() returns false / cue() is a no-op and the gameplay
 * slice keeps working. No layer here pushes into app.errors().
 *
 * Unit-testable without a browser: pass `bus` (or `createContext` + `storage`).
 */

import {
  AudioBus,
  type AudioBusSnapshot,
  type AudioContextFactory,
  type AudioStorage,
  type DuckHandle,
  type LeafBusId,
} from './audioBus.ts'

export type GameplayAudioCue =
  | 'ui'
  | 'select'
  | 'deny'
  | 'stamp'
  | 'quest'
  | 'questStep'
  | 'dialogue'
  | 'pickup'
  // W40 (task-157): 山事 living-world event cues (procedural: 晨钟 / 暮鼓 / 开市 / 收市 / 日出).
  | 'templeBell'
  | 'eveningDrum'
  | 'marketOpen'
  | 'marketClose'
  | 'sunriseChime'

export interface AudioDirectorOptions {
  /** Inject a pre-built AudioBus (tests). */
  bus?: AudioBus
  /** Passed to the default AudioBus: creates the real Web Audio context lazily in start(). */
  createContext?: AudioContextFactory
  /** Storage for AudioBus volume settings (undefined = localStorage, null = none). */
  storage?: AudioStorage | null
  /**
   * Legacy procedural beds (2 ambience drone + 3 music pad oscillators). Default true
   * (existing audioDirector tests rely on it). Task-111 app passes false because
   * AudioExperience supplies the six-movement score + eight ambience layers instead.
   */
  beds?: boolean
}

export interface AudioDirectorStatus {
  started: boolean
  initialized: boolean
  contextState: string | null
  paused: boolean
  beds: boolean
  duckActive: boolean
  ducks: number
  cueCounts: Record<string, number>
  lastError: string | null
  bus: AudioBusSnapshot
}

interface NoteSpec {
  hz: number
  at: number
  dur: number
  vol: number
  type: OscillatorType
  bus: LeafBusId
}

/** One cue = one chord / arpeggio of short oscillator notes. Small design-level cue set. */
const CUES: Record<GameplayAudioCue, NoteSpec[]> = {
  ui: [{ hz: 720, at: 0, dur: 0.07, vol: 0.045, type: 'triangle', bus: 'ui' }],
  select: [
    { hz: 660, at: 0, dur: 0.11, vol: 0.05, type: 'triangle', bus: 'ui' },
    { hz: 990, at: 0, dur: 0.11, vol: 0.03, type: 'sine', bus: 'ui' },
  ],
  deny: [{ hz: 196, at: 0, dur: 0.16, vol: 0.055, type: 'square', bus: 'ui' }],
  stamp: [
    { hz: 523.25, at: 0, dur: 0.45, vol: 0.085, type: 'triangle', bus: 'sfx' },
    { hz: 659.25, at: 0.02, dur: 0.45, vol: 0.07, type: 'triangle', bus: 'sfx' },
    { hz: 783.99, at: 0.04, dur: 0.5, vol: 0.06, type: 'sine', bus: 'sfx' },
  ],
  quest: [
    { hz: 523.25, at: 0, dur: 0.26, vol: 0.07, type: 'triangle', bus: 'ui' },
    { hz: 659.25, at: 0.11, dur: 0.26, vol: 0.07, type: 'triangle', bus: 'ui' },
    { hz: 783.99, at: 0.22, dur: 0.26, vol: 0.07, type: 'triangle', bus: 'ui' },
    { hz: 1046.5, at: 0.33, dur: 0.36, vol: 0.06, type: 'sine', bus: 'ui' },
  ],
  questStep: [
    { hz: 587.33, at: 0, dur: 0.16, vol: 0.05, type: 'triangle', bus: 'ui' },
    { hz: 880, at: 0.07, dur: 0.2, vol: 0.04, type: 'triangle', bus: 'ui' },
  ],
  dialogue: [{ hz: 294, at: 0, dur: 0.08, vol: 0.03, type: 'triangle', bus: 'voice' }],
  pickup: [
    { hz: 880, at: 0, dur: 0.12, vol: 0.05, type: 'sine', bus: 'sfx' },
    { hz: 1174.66, at: 0.07, dur: 0.18, vol: 0.045, type: 'sine', bus: 'sfx' },
  ],
  // ---- W40 (task-157): 山事 — synthesized bell / drum / market / sunrise cues. ----
  // 晨钟: a bronze bell — low hum + inharmonic partials, long decay (~4.2 s).
  templeBell: [
    { hz: 130.81, at: 0, dur: 4.2, vol: 0.085, type: 'sine', bus: 'sfx' },
    { hz: 196, at: 0, dur: 3.6, vol: 0.05, type: 'sine', bus: 'sfx' },
    { hz: 261.63, at: 0, dur: 3.1, vol: 0.042, type: 'sine', bus: 'sfx' },
    { hz: 392, at: 0, dur: 2.5, vol: 0.03, type: 'triangle', bus: 'sfx' },
    { hz: 523.25, at: 0, dur: 1.9, vol: 0.02, type: 'triangle', bus: 'sfx' },
    { hz: 1046.5, at: 0, dur: 1.1, vol: 0.012, type: 'sine', bus: 'sfx' },
    { hz: 1480, at: 0, dur: 0.12, vol: 0.018, type: 'triangle', bus: 'sfx' },
  ],
  // 暮鼓: three low drum strokes (三通), each a pitched thump with a short skin slap.
  eveningDrum: [
    { hz: 72, at: 0, dur: 0.8, vol: 0.09, type: 'sine', bus: 'sfx' },
    { hz: 48, at: 0, dur: 0.9, vol: 0.06, type: 'sine', bus: 'sfx' },
    { hz: 138, at: 0, dur: 0.28, vol: 0.03, type: 'triangle', bus: 'sfx' },
    { hz: 72, at: 0.82, dur: 0.8, vol: 0.082, type: 'sine', bus: 'sfx' },
    { hz: 48, at: 0.82, dur: 0.9, vol: 0.055, type: 'sine', bus: 'sfx' },
    { hz: 138, at: 0.82, dur: 0.28, vol: 0.028, type: 'triangle', bus: 'sfx' },
    { hz: 72, at: 1.64, dur: 0.9, vol: 0.075, type: 'sine', bus: 'sfx' },
    { hz: 48, at: 1.64, dur: 1.0, vol: 0.05, type: 'sine', bus: 'sfx' },
    { hz: 138, at: 1.64, dur: 0.3, vol: 0.025, type: 'triangle', bus: 'sfx' },
  ],
  // 开市: a rising street gong-chime (sunrise-coloured, 0.9 s).
  marketOpen: [
    { hz: 392, at: 0, dur: 0.5, vol: 0.05, type: 'triangle', bus: 'sfx' },
    { hz: 523.25, at: 0.14, dur: 0.55, vol: 0.052, type: 'triangle', bus: 'sfx' },
    { hz: 659.25, at: 0.28, dur: 0.7, vol: 0.05, type: 'sine', bus: 'sfx' },
    { hz: 783.99, at: 0.42, dur: 0.8, vol: 0.045, type: 'sine', bus: 'sfx' },
  ],
  // 收市: the same gong-chime falling, softer and slower.
  marketClose: [
    { hz: 659.25, at: 0, dur: 0.55, vol: 0.04, type: 'sine', bus: 'sfx' },
    { hz: 523.25, at: 0.18, dur: 0.6, vol: 0.038, type: 'triangle', bus: 'sfx' },
    { hz: 392, at: 0.36, dur: 0.9, vol: 0.036, type: 'triangle', bus: 'sfx' },
    { hz: 261.63, at: 0.58, dur: 1.2, vol: 0.032, type: 'sine', bus: 'sfx' },
  ],
  // 日出: bright, airy pentatonic chime (C-D-E-G-A) — the 金边 moment at 日观峰.
  sunriseChime: [
    { hz: 523.25, at: 0, dur: 1.6, vol: 0.045, type: 'sine', bus: 'sfx' },
    { hz: 659.25, at: 0.16, dur: 1.7, vol: 0.045, type: 'sine', bus: 'sfx' },
    { hz: 783.99, at: 0.32, dur: 1.9, vol: 0.042, type: 'sine', bus: 'sfx' },
    { hz: 880, at: 0.5, dur: 2.0, vol: 0.038, type: 'sine', bus: 'sfx' },
    { hz: 1046.5, at: 0.7, dur: 2.4, vol: 0.04, type: 'sine', bus: 'sfx' },
  ],
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class AudioDirector {
  readonly bus: AudioBus
  private isStarted = false
  private bedsStarted = false
  private dialogueDuck: DuckHandle | null = null
  private cueCounts: Record<string, number> = {}
  private lastError: string | null = null
  private readonly keepAlive: Array<{ stop?: (when?: number) => void }> = []
  private readonly bedsEnabled: boolean

  constructor(options: AudioDirectorOptions = {}) {
    this.bedsEnabled = options.beds !== false
    if (options.bus) this.bus = options.bus
    else if (options.createContext || options.storage !== undefined) {
      this.bus = new AudioBus({ createContext: options.createContext, storage: options.storage })
    } else this.bus = new AudioBus()
  }

  /** Call from a user gesture (the Start button). Returns true when the context is live. */
  async start(): Promise<boolean> {
    if (this.isStarted) return true
    try {
      await this.bus.start()
      this.isStarted = true
      this.startBeds()
      return true
    } catch (error) {
      this.lastError = messageOf(error)
      return false
    }
  }

  pause(): void {
    if (!this.isStarted) return
    void this.bus.pause().catch((error: unknown) => { this.lastError = messageOf(error) })
  }

  resume(): void {
    if (!this.isStarted) return
    void this.bus.resume().catch((error: unknown) => { this.lastError = messageOf(error) })
  }

  /** Dialogue opened: one voice blip + duck music+ambience by -9 dB (released by dialogueClose). */
  dialogueOpen(): void {
    this.cue('dialogue')
    if (!this.isStarted) return
    try {
      this.dialogueDuck?.release()
      this.dialogueDuck = this.bus.duck({ owner: 'gameplay:dialogue', depthDb: -9, attackMs: 60, releaseMs: 350 })
    } catch (error) {
      this.lastError = messageOf(error)
    }
  }

  dialogueClose(): void {
    if (!this.dialogueDuck) return
    try { this.dialogueDuck.release() } catch (error) { this.lastError = messageOf(error) }
    this.dialogueDuck = null
  }

  /** Play a named cue on the right leaf bus. Safe before start() / without Web Audio. */
  cue(name: GameplayAudioCue): void {
    this.cueCounts[name] = (this.cueCounts[name] ?? 0) + 1
    if (!this.isStarted) return
    const ctx = this.audioContext()
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return
    try {
      const now = ctx.currentTime
      for (const note of CUES[name]) this.playNote(ctx, now, note)
    } catch (error) {
      this.lastError = messageOf(error)
    }
  }

  async dispose(): Promise<void> {
    try {
      for (const node of this.keepAlive.splice(0)) {
        try { node.stop?.() } catch { /* already stopped */ }
      }
      this.dialogueDuck = null
      await this.bus.dispose()
    } catch (error) {
      this.lastError = messageOf(error)
    }
    this.isStarted = false
  }

  status(): AudioDirectorStatus {
    let bus: AudioBusSnapshot
    try { bus = this.bus.snapshot() } catch { bus = null as unknown as AudioBusSnapshot }
    return {
      started: this.isStarted,
      initialized: this.bus.initialized,
      contextState: this.bus.contextState,
      paused: this.bus.paused,
      beds: this.bedsStarted,
      duckActive: this.dialogueDuck !== null,
      ducks: bus ? bus.ducks.length : 0,
      cueCounts: { ...this.cueCounts },
      lastError: this.lastError,
      bus,
    }
  }

  // ---- internals -----------------------------------------------------------

  private audioContext(): AudioContext | null {
    const ctx = this.bus.getContext() as unknown as AudioContext | null
    return ctx ?? null
  }

  private startBeds(): void {
    if (!this.bedsEnabled) return
    const ctx = this.audioContext()
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return
    try {
      const now = ctx.currentTime
      const ambience = this.bus.getInput('ambience') as unknown as AudioNode
      const music = this.bus.getInput('music') as unknown as AudioNode
      this.attachDrone(ctx, ambience, now, [
        { hz: 110, vol: 0.05, type: 'sine' },
        { hz: 165, vol: 0.028, type: 'sine' },
      ])
      this.attachDrone(ctx, music, now, [
        { hz: 196, vol: 0.022, type: 'sine' },
        { hz: 293.66, vol: 0.014, type: 'sine' },
        { hz: 392, vol: 0.008, type: 'triangle' },
      ])
      this.bedsStarted = true
    } catch (error) {
      this.lastError = messageOf(error)
    }
  }

  private attachDrone(ctx: AudioContext, target: AudioNode, now: number, tones: Array<{ hz: number; vol: number; type: OscillatorType }>): void {
    for (const tone of tones) {
      const osc = ctx.createOscillator()
      osc.type = tone.type
      osc.frequency.value = tone.hz
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(tone.vol, now)
      osc.connect(gain)
      gain.connect(target)
      osc.start(now)
      this.keepAlive.push(osc)
    }
  }

  private playNote(ctx: AudioContext, now: number, note: NoteSpec): void {
    const target = this.bus.getInput(note.bus) as unknown as AudioNode
    const t0 = now + note.at
    const osc = ctx.createOscillator()
    osc.type = note.type
    osc.frequency.value = note.hz
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, note.vol), t0 + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur)
    osc.connect(gain)
    gain.connect(target)
    osc.start(t0)
    osc.stop(t0 + note.dur + 0.03)
  }
}
