/**
 * autoGuide — proximity narration trigger/queue core for the Taishan audio-v2 (task-112).
 *
 * Pure state machine: no Web Audio, no DOM, no clock of its own. The caller
 * (AudioExperience.update via the app tick) feeds the player's world x/z; the
 * controller decides which station/POI narration to start next.
 *
 * Rules:
 *  - Enter a trigger when distance <= radiusM; leave only when
 *    distance > radiusM + hysteresisM (so jitter at the rim cannot retrigger).
 *  - Leaving resets the trigger; coming back later enters again (after cooldown).
 *  - Entering enqueues the trigger (dedupe, cap queueMax). Queue is ordered by
 *    priority (station 0 before POI 1), then by distance to the player.
 *  - takeNext(nowMs) is called only when narration is idle: it drops queued
 *    triggers the player has already left, respects cooldownMs, marks the
 *    trigger playing (one narration at a time).
 *  - onFinished(id) clears the playing marker; onStartFailed(id) rolls back the
 *    cooldown so a later entry can retry.
 *
 * Coordinates: station x/z = route-stations anchor; POI x/z = legacyViews
 * lookAt (design-level approximation, see PANORAMA-AUDIO.md §13).
 */

import type { GuidePoi, TaishanGuide } from './aiGuide.ts'

export type AutoGuideTriggerKind = 'station' | 'poi'

export interface AutoGuideTrigger {
  id: string
  kind: AutoGuideTriggerKind
  name: string
  title: string
  x: number
  z: number
  /** Enter radius (metres). Exit uses radius + hysteresis. */
  radiusM: number
  stationId: string | null
  /** Lower runs first (station 0, POI 1). */
  priority: number
}

export interface AutoGuideOptions {
  hysteresisM: number
  queueMax: number
  cooldownMs: number
}

export const AUTO_GUIDE_DEFAULTS: Readonly<AutoGuideOptions> = Object.freeze({
  hysteresisM: 12,
  queueMax: 4,
  cooldownMs: 15000,
})

export function autoGuideOptionsFrom(guide: TaishanGuide | null | undefined): AutoGuideOptions {
  const raw = guide?.autoGuide ?? {}
  const num = (v: unknown, fallback: number, lo: number, hi: number): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
    return Math.max(lo, Math.min(hi, v))
  }
  return {
    hysteresisM: num(raw.hysteresisM, AUTO_GUIDE_DEFAULTS.hysteresisM, 0, 80),
    queueMax: Math.round(num(raw.queueMax, AUTO_GUIDE_DEFAULTS.queueMax, 1, 12)),
    cooldownMs: num(raw.cooldownMs, AUTO_GUIDE_DEFAULTS.cooldownMs, 0, 600000),
  }
}

/**
 * Build the trigger table from the loaded guide: 26 station anchors + POIs.
 * Entries with non-finite x/z are skipped (never throw on bad data).
 */
export function buildAutoGuideTriggers(guide: TaishanGuide | null | undefined): AutoGuideTrigger[] {
  if (!guide) return []
  const out: AutoGuideTrigger[] = []
  const seen = new Set<string>()
  const stationRadius = typeof guide.autoGuide?.stationRadiusM === 'number' && Number.isFinite(guide.autoGuide.stationRadiusM)
    ? guide.autoGuide.stationRadiusM
    : 30
  for (const st of guide.stations ?? []) {
    if (!Number.isFinite(st.x) || !Number.isFinite(st.z)) continue
    if (seen.has(st.id)) continue
    seen.add(st.id)
    out.push({
      id: st.id,
      kind: 'station',
      name: st.name,
      title: st.title || st.name,
      x: st.x as number,
      z: st.z as number,
      radiusM: typeof st.triggerRadiusM === 'number' && st.triggerRadiusM > 0 ? st.triggerRadiusM : stationRadius,
      stationId: st.id,
      priority: 0,
    })
  }
  for (const poi of (guide.pois ?? []) as GuidePoi[]) {
    if (!Number.isFinite(poi.x) || !Number.isFinite(poi.z)) continue
    if (seen.has(poi.id)) continue
    seen.add(poi.id)
    out.push({
      id: poi.id,
      kind: 'poi',
      name: poi.name,
      title: poi.title || poi.name,
      x: poi.x,
      z: poi.z,
      radiusM: typeof poi.radiusM === 'number' && poi.radiusM > 0 ? poi.radiusM : 28,
      stationId: poi.stationId ?? null,
      priority: 1,
    })
  }
  return out
}

export interface AutoGuideObservation {
  entered: AutoGuideTrigger[]
  exited: string[]
}

export interface AutoGuideControllerState {
  enabled: boolean
  queue: string[]
  inside: string[]
  playingId: string | null
}

export class AutoGuideController {
  private readonly _triggers = new Map<string, AutoGuideTrigger>()
  private readonly _order: AutoGuideTrigger[] = []
  private readonly _opts: AutoGuideOptions
  private _enabled = true
  private readonly _inside = new Set<string>()
  private _queue: string[] = []
  private readonly _distances = new Map<string, number>()
  private readonly _lastStarted = new Map<string, number>()
  private _playingId: string | null = null

  constructor(triggers: readonly AutoGuideTrigger[], options: Partial<AutoGuideOptions> = {}) {
    this._opts = { ...AUTO_GUIDE_DEFAULTS, ...options }
    for (const t of triggers) {
      if (!t || typeof t.id !== 'string' || !Number.isFinite(t.x) || !Number.isFinite(t.z)) continue
      if (this._triggers.has(t.id)) continue
      this._triggers.set(t.id, t)
      this._order.push(t)
    }
  }

  get enabled(): boolean { return this._enabled }
  get options(): AutoGuideOptions { return { ...this._opts } }
  get triggerCount(): number { return this._order.length }

  /** Enable/disable. Disabling clears the queue and inside state; re-enabling rediscovers entered zones. */
  setEnabled(enabled: boolean): void {
    if (this._enabled === enabled) return
    this._enabled = enabled
    this._queue = []
    this._inside.clear()
    this._distances.clear()
    this._lastStarted.clear()
    this._playingId = null
  }

  getTrigger(id: string): AutoGuideTrigger | null { return this._triggers.get(id) ?? null }
  isInside(id: string): boolean { return this._inside.has(id) }
  get playingId(): string | null { return this._playingId }
  get queue(): string[] { return [...this._queue] }
  get insideIds(): string[] { return [...this._inside] }

  state(): AutoGuideControllerState {
    return { enabled: this._enabled, queue: [...this._queue], inside: [...this._inside], playingId: this._playingId }
  }

  /**
   * Feed the player's world x/z. Returns newly entered triggers (already
   * enqueued when enabled) and exited ids. No-op when disabled.
   */
  observe(x: number, z: number, nowMs: number): AutoGuideObservation {
    const entered: AutoGuideTrigger[] = []
    const exited: string[] = []
    if (!this._enabled) return { entered, exited }
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { entered, exited }
    for (const t of this._order) {
      const d = Math.hypot(x - t.x, z - t.z)
      if (this._inside.has(t.id)) {
        if (d > t.radiusM + this._opts.hysteresisM) {
          this._inside.delete(t.id)
          this._distances.delete(t.id)
          exited.push(t.id)
        } else {
          this._distances.set(t.id, d)
        }
      } else if (d <= t.radiusM) {
        this._inside.add(t.id)
        this._distances.set(t.id, d)
        entered.push(t)
      }
    }
    for (const t of entered) this._enqueue(t, nowMs)
    return { entered, exited }
  }

  private _enqueue(t: AutoGuideTrigger, nowMs: number): void {
    if (this._playingId === t.id) return
    if (this._queue.includes(t.id)) return
    const last = this._lastStarted.get(t.id)
    if (last !== undefined && nowMs - last < this._opts.cooldownMs) return
    this._queue.push(t.id)
    this._sortQueue()
    while (this._queue.length > this._opts.queueMax) this._queue.pop()
  }

  private _sortQueue(): void {
    this._queue.sort((a, b) => {
      const ta = this._triggers.get(a)
      const tb = this._triggers.get(b)
      if (!ta || !tb) return 0
      if (ta.priority !== tb.priority) return ta.priority - tb.priority
      return (this._distances.get(a) ?? Number.POSITIVE_INFINITY) - (this._distances.get(b) ?? Number.POSITIVE_INFINITY)
    })
  }

  /**
   * Pop the next trigger to start, or null when idle. Drops entries the player
   * has left or that are still cooling down. Marks the chosen trigger playing
   * and stamps its cooldown.
   */
  takeNext(nowMs: number): AutoGuideTrigger | null {
    if (!this._enabled || this._playingId !== null) return null
    while (this._queue.length > 0) {
      const id = this._queue.shift() as string
      if (this._playingId === id) continue
      if (!this._inside.has(id)) continue
      const last = this._lastStarted.get(id)
      if (last !== undefined && nowMs - last < this._opts.cooldownMs) continue
      const t = this._triggers.get(id)
      if (!t) continue
      this._playingId = id
      this._lastStarted.set(id, nowMs)
      return t
    }
    return null
  }

  onFinished(id: string): void {
    if (this._playingId === id) this._playingId = null
  }

  /** Narration failed to start (e.g. missing mp3): clear playing + cooldown so a later entry can retry. */
  onStartFailed(id: string): void {
    if (this._playingId === id) this._playingId = null
    this._lastStarted.delete(id)
  }

  clearQueue(): void { this._queue = [] }
  clearPlaying(): void { this._playingId = null }

  reset(): void {
    this._inside.clear()
    this._queue = []
    this._distances.clear()
    this._lastStarted.clear()
    this._playingId = null
  }
}
