/**
 * audioExperience — the app-level Taishan audio experience (task-111).
 *
 * Built on the existing AudioBus (six-bus mix) and AudioDirector (short cues).
 * This class adds the three new content layers:
 *   1. MUSIC     6 movement loops, selected by route+s (musicScore.ts), 1.4 s crossfade
 *   2. AMBIENCE  8 ambience loops mixed by computeSoundscape() (wind/birds/insects/
 *                stream/waterfall/market/temple/rain), smoothed per-layer gain
 *   3. GUIDE     26 station narrations: load mp3 → play on the voice bus → duck
 *                music+ambience −9 dB → expose subtitle cue state for the UI
 *   + askGuide(): offline retrieval answer / optional OpenAI-compatible AI.
 *
 * All playback is routed through AudioBus leaf inputs, so the settings volume
 * sliders, mute and ducking continue to apply. Audio clips are fetched and
 * decoded lazily after start(); any failure is recorded in status().errors and
 * never breaks walking (all calls are best-effort / never throw from update).
 *
 * No DOM / engine import: pure Web Audio structural interfaces + fetch seam.
 */

import {
  type AudioBus,
  type AudioBusSnapshot,
  type AudioContextLike,
  type AudioParamLike,
  type GainNodeLike,
  type DuckHandle,
} from './audioBus.ts'
import {
  MUSIC_CROSSFADE_MS,
  MUSIC_SECTIONS,
  musicSectionById,
  musicSectionFor,
  type MusicSection,
  type MusicSectionId,
} from './musicScore.ts'
import {
  SOUNDSCAPE_LAYERS,
  SOUNDSCAPE_LAYER_IDS,
  computeSoundscape,
  soundscapeFromView,
  type SoundscapeContext,
  type SoundscapeLayerId,
  type SoundscapeMix,
  type TimeWeatherAudioView,
} from './soundscape.ts'
import {
  askAiGuide,
  type AiGuideConfig,
  type GuideAnswer,
  type GuideHistory,
  type GuidePoi,
  type GuideStation,
  type TaishanGuide,
} from './aiGuide.ts'
import {
  AutoGuideController,
  autoGuideOptionsFrom,
  buildAutoGuideTriggers,
  type AutoGuideTrigger,
} from './autoGuide.ts'

// ---------------------------------------------------------------------------
// structural Web Audio seams for buffer playback
// ---------------------------------------------------------------------------

export interface AudioBufferSourceLike {
  buffer: unknown
  loop: boolean
  onended?: (() => void) | null
  connect(destination: GainNodeLike): unknown
  start(when?: number): void
  stop(when?: number): void
}

export interface BufferAudioContextLike extends AudioContextLike {
  createBufferSource(): AudioBufferSourceLike
  decodeAudioData(data: ArrayBuffer): Promise<unknown>
}

/** Minimal fetch surface (a real fetch satisfies it). */
export type FetchLike = (url: string, init?: RequestInit) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
  arrayBuffer(): Promise<ArrayBuffer>
}>

// ---------------------------------------------------------------------------
// public state shapes
// ---------------------------------------------------------------------------

export interface AudioScene {
  routeId?: string | null
  s?: number
  timeWeather?: TimeWeatherAudioView | null
  /** Audio-v2: player world x/z (metres) for proximity auto-guide triggers. */
  x?: number | null
  z?: number | null
  /** Audio-v2: true only while the gameplay screen is 'playing' (auto narration pauses otherwise). */
  playing?: boolean
  /** W37: interior cell id while the player is inside a W37 interior (indoor soundscape attenuation). */
  interiorId?: string | null
  /** W42: optional music plan consumed from the loaded cell-audio-v1 layer document (music movement).
   *  When present and valid, getSection() uses this section id; musicSectionFor(routeId,s) is the fallback. */
  layerPlan?: { cellId?: string; sectionId?: string | null } | null
}

export interface GuidePlaybackState {
  /** For a station entry: its id. For a POI: the parent station id. */
  stationId: string | null
  /** Audio-v2: actual narration entry id (station id or poi id). */
  entryId: string | null
  entryKind: 'station' | 'poi' | 'history' | null
  /** True while the narration was started by the auto-guide proximity trigger. */
  auto: boolean
  stationName: string | null
  title: string | null
  playing: boolean
  finished: boolean
  elapsedMs: number
  durationMs: number
  cueIndex: number
  cueText: string
}

export interface AudioExperienceStatus {
  started: boolean
  ready: boolean
  guideLoaded: boolean
  section: { id: MusicSectionId; title: string; chapter: number; mood: string }
  musicPlaying: MusicSectionId | null
  loadedMusic: MusicSectionId[]
  loadedAmbience: SoundscapeLayerId[]
  ambienceSummary: string
  soundscape: Record<SoundscapeLayerId, number>
  guide: GuidePlaybackState
  /** W37: interior cell id when the indoor soundscape attenuation is active (null outside). */
  interiorId?: string | null
  /** W42: loaded cell-audio-v1 layer plan actually consumed by getSection() (null before layer load). */
  layerPlan?: { cellId: string | null; sectionId: string | null; applied: boolean } | null
  /** Audio-v2: auto narration controller diagnostics. */
  autoGuide: { enabled: boolean; queue: string[]; inside: string[]; playingId: string | null; autoStartingId: string | null; triggerCount: number }
  /** AudioBus snapshot: volumes, ducks (count), effectiveGains, paused, contextState. */
  bus: AudioBusSnapshot
  errors: string[]
}

export interface AudioExperienceOptions {
  bus: AudioBus
  fetchImpl?: FetchLike
  /** Prefix for every asset URL (default '' → page root). */
  assetBase?: string
  /** Guide JSON url (default 'audio/guide.json'). */
  guideUrl?: string
  enableMusic?: boolean
  enableAmbience?: boolean
  guideDuckDb?: number
  musicFadeMs?: number
  soundscapeFadeMs?: number
  /** Audio-v2: proximity auto narration (default true; app applies settings.autoGuide via setAutoGuide). */
  autoGuide?: boolean
}

interface MusicVoice {
  id: MusicSectionId
  source: AudioBufferSourceLike
  gain: GainNodeLike
}

interface AmbienceVoice {
  source: AudioBufferSourceLike
  gain: GainNodeLike
  target: number
}

type GuideEntryLike = GuideStation | GuidePoi | GuideHistory

interface GuidePlay {
  entryId: string
  entryKind: 'station' | 'poi' | 'history'
  entry: GuideEntryLike
  stationId: string | null
  auto: boolean
  source: AudioBufferSourceLike
  gain: GainNodeLike
  duck: DuckHandle
  startCtxTime: number
  durationMs: number
  cueIndex: number
  cueText: string
}

const IDLE_GUIDE: GuidePlaybackState = {
  stationId: null,
  entryId: null,
  entryKind: null,
  auto: false,
  stationName: null,
  title: null,
  playing: false,
  finished: false,
  elapsedMs: 0,
  durationMs: 0,
  cueIndex: -1,
  cueText: '',
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function clampNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function cueAt(cues: Array<{ startMs: number; endMs: number; text: string }>, elapsedMs: number): number {
  let index = -1
  for (let i = 0; i < cues.length; i++) {
    if (elapsedMs >= cues[i].startMs) index = i
    else break
  }
  return index
}

export class AudioExperience {
  readonly bus: AudioBus
  readonly options: Required<Pick<AudioExperienceOptions, 'enableMusic' | 'enableAmbience' | 'guideDuckDb' | 'musicFadeMs' | 'soundscapeFadeMs'>> & AudioExperienceOptions

  private readonly _fetch: FetchLike
  private readonly _assetBase: string
  private readonly _guideUrl: string
  private readonly _ctxRef: () => BufferAudioContextLike | null

  private _scene: { routeId: string | null; s: number; timeWeather: TimeWeatherAudioView | null; x: number | null; z: number | null; playing: boolean; interiorId: string | null; layerPlan: { cellId?: string; sectionId?: string | null } | null } = { routeId: null, s: 0, timeWeather: null, x: null, z: null, playing: true, interiorId: null, layerPlan: null }
  private _started = false
  private _disposed = false
  private _loadPromise: Promise<void> | null = null
  private _guidePromise: Promise<TaishanGuide | null> | null = null
  private _guide: TaishanGuide | null = null
  private _guideLoaded = false
  private _musicLoaded = false
  private _ambienceLoaded = false
  private _ambienceStarted = false

  private _musicBuffers = new Map<MusicSectionId, unknown>()
  private _ambienceBuffers = new Map<SoundscapeLayerId, unknown>()
  private _guideBuffers = new Map<string, unknown>()
  private _musicVoice: MusicVoice | null = null
  private _ambienceVoices = new Map<SoundscapeLayerId, AmbienceVoice>()
  private _guidePlay: GuidePlay | null = null
  private _finishedGuide: GuidePlaybackState | null = null
  private _errors: string[] = []
  private _auto: AutoGuideController | null = null
  private _autoEnabled: boolean
  private _autoStartingId: string | null = null
  private _guideAuto = false
  /** GA-01: generation token — every playGuide()/stopGuide()/setAutoGuide(false)/dispose() bumps it. */
  private _guideRequestSeq = 0

  constructor(options: AudioExperienceOptions) {
    this.bus = options.bus
    this._autoEnabled = options.autoGuide !== false
    this.options = {
      enableMusic: true,
      enableAmbience: true,
      guideDuckDb: -9,
      musicFadeMs: MUSIC_CROSSFADE_MS,
      soundscapeFadeMs: 1200,
      ...options,
    }
    this._fetch = options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init) as unknown as ReturnType<FetchLike>)
    this._assetBase = options.assetBase ?? ''
    this._guideUrl = options.guideUrl ?? 'audio/guide.json'
    this._ctxRef = () => this.bus.getContext() as unknown as BufferAudioContextLike | null
  }

  // ---- lifecycle ---------------------------------------------------------

  get started(): boolean { return this._started }
  get disposed(): boolean { return this._disposed }
  get guideLoaded(): boolean { return this._guideLoaded }
  get ready(): boolean { return this._musicLoaded && this._ambienceLoaded }

  /**
   * Call from the user gesture (same place AudioDirector.start() is called).
   * Resumes the shared AudioBus, then starts loading guide + audio buffers in
   * the background (never blocks walking). Returns true when the context is up.
   */
  async start(): Promise<boolean> {
    if (this._disposed) return false
    if (this._started) return true
    try {
      await this.bus.start()
      this._started = true
    } catch (error) {
      this._pushError('start: ' + messageOf(error))
      return false
    }
    if (!this._loadPromise) this._loadPromise = this._loadAll()
    return true
  }

  /** Await guide + music + ambience loading (tests / status screens). */
  async whenReady(): Promise<void> {
    if (this._loadPromise) await this._loadPromise
  }

  async whenGuideReady(): Promise<TaishanGuide | null> {
    await this._ensureGuide()
    return this._guide
  }

  /** Pause/resume the shared AudioBus (same as AudioBus.pause/resume; idempotent). */
  async pause(): Promise<void> {
    if (this._disposed || !this._started) return
    try { await this.bus.pause() } catch (error) { this._pushError('pause: ' + messageOf(error)) }
  }

  async resume(): Promise<void> {
    if (this._disposed || !this._started) return
    try { await this.bus.resume() } catch (error) { this._pushError('resume: ' + messageOf(error)) }
  }

  /** Stop loops, release ducks, clear state. Does not dispose the shared AudioBus. */
  async dispose(): Promise<void> {
    if (this._disposed) return
    this._disposed = true
    this._started = false
    // GA-01: abort any in-flight playGuide await continuation.
    this._guideRequestSeq += 1
    this._stopGuideVoice(false)
    this._auto?.clearQueue()
    this._auto?.clearPlaying()
    this._auto = null
    this._autoStartingId = null
    const ctx = this._ctxRef()
    const now = ctx?.currentTime ?? 0
    for (const voice of this._ambienceVoices.values()) {
      try { voice.source.stop(now + 0.05) } catch { /* */ }
      try { voice.gain.disconnect?.() } catch { /* */ }
    }
    this._ambienceVoices.clear()
    if (this._musicVoice) {
      try { this._musicVoice.source.stop(now + 0.05) } catch { /* */ }
      try { this._musicVoice.gain.disconnect?.() } catch { /* */ }
      this._musicVoice = null
    }
    this._musicBuffers.clear()
    this._ambienceBuffers.clear()
    this._guideBuffers.clear()
  }

  // ---- scene / mix --------------------------------------------------------

  /** Update the scene from the app tick (cheap; only changes do audio work). */
  update(scene: AudioScene): void {
    if (this._disposed) return
    const s = clampNumber(scene.s, this._scene.s)
    this._scene = {
      routeId: scene.routeId ?? null,
      s,
      timeWeather: scene.timeWeather ?? null,
      x: typeof scene.x === 'number' && Number.isFinite(scene.x) ? scene.x : null,
      z: typeof scene.z === 'number' && Number.isFinite(scene.z) ? scene.z : null,
      playing: scene.playing !== false,
      interiorId: typeof scene.interiorId === 'string' && scene.interiorId ? scene.interiorId : null,
      layerPlan: scene.layerPlan && typeof scene.layerPlan.sectionId === 'string' ? { cellId: scene.layerPlan.cellId ?? '', sectionId: scene.layerPlan.sectionId } : null,
    }
    if (this._started) this._applyScene()
    this._syncGuide()
    this._observeAutoGuide()
  }

  /** Audio-v2: enable/disable proximity auto narration (settings toggle). */
  setAutoGuide(enabled: boolean): void {
    const next = enabled !== false
    if (this._autoEnabled === next) return
    this._autoEnabled = next
    this._auto?.setEnabled(next)
    if (!next) {
      // GA-01: also cancel an auto narration that is still loading (before _guideAuto is set).
      // A manual narration that is loading must survive the autoGuide toggle.
      if (this._autoStartingId !== null) this._guideRequestSeq += 1
      this._autoStartingId = null
      if (this._guideAuto) this.stopGuide(true)
      else this._auto?.clearQueue()
    }
  }

  isAutoGuideEnabled(): boolean { return this._autoEnabled }

  /** Audio-v2 diagnostics for tests / dev API. */
  getAutoGuideState(): { enabled: boolean; queue: string[]; inside: string[]; playingId: string | null; autoStartingId: string | null; triggerCount: number } {
    const st = this._auto?.state()
    return {
      enabled: this._autoEnabled,
      queue: st?.queue ?? [],
      inside: st?.inside ?? [],
      playingId: st?.playingId ?? null,
      autoStartingId: this._autoStartingId,
      triggerCount: this._auto?.triggerCount ?? 0,
    }
  }

  /** The movement for the current scene (also works before start). */
  getSection(): MusicSection {
    // W42: the loaded cell-audio-v1 layer document is the primary source of the movement; the
    // deterministic musicSectionFor(routeId, s) stays the fallback (e.g. before the layer arrives).
    const planId = this._scene.layerPlan?.sectionId
    if (planId && (MUSIC_SECTIONS as readonly MusicSection[]).some((x) => x.id === planId)) return musicSectionById(planId as MusicSectionId)
    return musicSectionFor(this._scene.routeId, this._scene.s)
  }

  /** The ambience mix for the current scene (also works before start). */
  getSoundscapeMix(): SoundscapeMix {
    const mix = computeSoundscape(soundscapeFromView(this._scene.routeId, this._scene.s, this._scene.timeWeather))
    if (!this._scene.interiorId) return mix
    // W37 interior cells (task-154): indoor soundscape — dampen the outdoor layers and lift the room tone.
    // Only active while inside a W37 interior; the default path above stays byte-identical to computeSoundscape().
    const layers = { ...mix.layers }
    for (const id of ['wind', 'birds', 'insects', 'stream', 'waterfall', 'market', 'rain'] as const) layers[id] = Math.round(layers[id] * 0.32 * 1000) / 1000
    layers.temple = Math.min(1, Math.round((layers.temple + 0.16) * 1000) / 1000)
    const active = SOUNDSCAPE_LAYER_IDS.filter((id) => layers[id] > 0.01)
    return { ...mix, layers, active, notes: [...(mix.notes ?? []), 'w37 indoor: ' + this._scene.interiorId] }
  }

  /** Expose the raw context for callers that build their own source graph. */
  getSoundscapeContext(): SoundscapeContext {
    return soundscapeFromView(this._scene.routeId, this._scene.s, this._scene.timeWeather)
  }

  // ---- guide narration ----------------------------------------------------

  /** The loaded guide data (null until guide.json is loaded). */
  getGuide(): TaishanGuide | null { return this._guide }

  getGuideStation(id: string): GuideStation | null {
    return this._guide?.stations.find((s) => s.id === id) ?? null
  }

  /** Audio-v2: any narration entry by id — station first, then POI. */
  getGuideEntry(id: string): GuideEntryLike | null {
    if (!this._guide) return null
    return this._guide.stations.find((s) => s.id === id) ?? (this._guide.pois ?? []).find((p) => p.id === id) ?? (this._guide.history ?? []).find((h) => h.id === id) ?? null
  }

  private _findGuideEntry(id: string): GuideEntryLike | null { return this.getGuideEntry(id) }

  /** Audio-v2: POIs belonging to a station (for the guide panel's 附近石刻/建筑 list). */
  getPoisForStation(stationId: string): GuidePoi[] {
    return (this._guide?.pois ?? []).filter((p) => p.stationId === stationId)
  }

  /** Nearest station to the current scene s (simple |s - station.s|). */
  getNearestStation(): GuideStation | null {
    if (!this._guide) return null
    let best: GuideStation | null = null
    let bestD = Number.POSITIVE_INFINITY
    for (const station of this._guide.stations) {
      const d = Math.abs(station.s - this._scene.s)
      if (d < bestD) { best = station; bestD = d }
    }
    return best
  }

  /**
   * Play a narration on the voice bus — a station id, auto-guide POI id, or Fengshan history chapter id.
   * Loads guide + mp3 + decodes on demand (cached). Ducks music+ambience by
   * guideDuckDb while it plays. Manual calls clear the auto-guide queue.
   * Returns false (with status().errors) when audio is not started / missing.
   */
  async playGuide(entryId: string, options: { auto?: boolean } = {}): Promise<boolean> {
    const auto = options.auto === true
    if (this._disposed || !this._started) { this._pushError('guide: audio not started'); return false }
    if (!auto) {
      this._autoStartingId = null
      this._auto?.clearQueue()
      this._auto?.clearPlaying()
    }
    // GA-01: every request gets a generation token. Any await below can be overtaken by a
    // newer playGuide(), stopGuide(), setAutoGuide(false) or dispose(); a stale request must
    // never start a source or create a duck (the abandoned duck used to leak forever).
    const seq = ++this._guideRequestSeq
    await this._ensureGuide()
    if (seq !== this._guideRequestSeq || this._disposed || !this._started) return false
    const entry = this._findGuideEntry(entryId)
    if (!entry || !entry.audio) { this._pushError('guide: unknown entry ' + entryId); return false }
    const ctx = this._ctxRef()
    if (!ctx) { this._pushError('guide: no audio context'); return false }
    const entryKind: 'station' | 'poi' | 'history' = this._guide?.stations.some((x) => x.id === entryId) ? 'station' : (this._guide?.pois ?? []).some((x) => x.id === entryId) ? 'poi' : 'history'
    const parentStationId = entryKind === 'station' ? entryId : entryKind === 'poi' ? ((entry as GuidePoi).stationId ?? null) : null

    // Switching narration: release the previous guide duck immediately so counts never stack.
    this._stopGuideVoice(false, true)
    let buffer = this._guideBuffers.get(entryId)
    if (buffer === undefined) {
      try {
        buffer = await this._loadClip(entry.audio)
        this._guideBuffers.set(entryId, buffer)
      } catch (error) {
        if (seq === this._guideRequestSeq) this._pushError('guide ' + entryId + ': ' + messageOf(error))
        return false
      }
    }

    // The clip load is the longest await: bail out if a newer request / stop / dispose
    // arrived while it was in flight (no source, no duck, no _guidePlay assignment).
    if (seq !== this._guideRequestSeq || this._disposed || !this._started) return false

    try {
      const now = ctx.currentTime
      const gain = ctx.createGain()
      gain.connect(this.bus.getInput('voice'))
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = false
      source.connect(gain)
      source.onended = () => {
        if (this._guidePlay && this._guidePlay.source === source) this._finishGuide()
      }
      source.start(now)
      const duck = this.bus.duck({ owner: 'guide:' + entryId, depthDb: this.options.guideDuckDb, attackMs: 60, releaseMs: 400 })
      const durationMs = Math.max(0, Math.round((entry.durationSec ?? 0) * 1000))
      this._guidePlay = {
        entryId,
        entryKind,
        entry,
        stationId: parentStationId,
        auto,
        source,
        gain,
        duck,
        startCtxTime: now,
        durationMs,
        cueIndex: -1,
        cueText: '',
      }
      this._guideAuto = auto
      this._finishedGuide = null
      return true
    } catch (error) {
      this._pushError('guide ' + entryId + ': ' + messageOf(error))
      this._stopGuideVoice(false)
      return false
    }
  }

  /** Stop the current narration (if any), release its duck and clear the auto queue. */
  stopGuide(immediate = false): void {
    // GA-01: invalidate any in-flight playGuide so a load that finishes after stop cannot start.
    this._guideRequestSeq += 1
    this._autoStartingId = null
    this._auto?.clearQueue()
    this._auto?.clearPlaying()
    this._stopGuideVoice(true, immediate)
  }

  /** Current narration + subtitle cue state. Pure read. */
  getGuideState(): GuidePlaybackState {
    const play = this._guidePlay
    if (play) {
      const ctx = this._ctxRef()
      const now = ctx ? ctx.currentTime : play.startCtxTime
      const elapsedMs = Math.max(0, Math.min(play.durationMs, (now - play.startCtxTime) * 1000))
      const cues = play.entry.cues ?? []
      const index = cueAt(cues, elapsedMs)
      return {
        stationId: play.stationId,
        entryId: play.entryId,
        entryKind: play.entryKind,
        auto: play.auto,
        stationName: play.entry.name,
        title: play.entry.title,
        playing: true,
        finished: false,
        elapsedMs: Math.round(elapsedMs),
        durationMs: play.durationMs,
        cueIndex: index,
        cueText: index >= 0 ? cues[index].text : '',
      }
    }
    if (this._finishedGuide) return { ...this._finishedGuide }
    return { ...IDLE_GUIDE }
  }

  /**
   * Ask the guide. Uses the configured AI endpoint when present; otherwise the
   * offline retrieval knowledge base. Station context defaults to the playing
   * narration or the nearest station.
   */
  async askGuide(
    question: string,
    config: AiGuideConfig,
    options: { stationId?: string | null; history?: Array<{ role: 'user' | 'assistant'; content: string }>; fetchImpl?: FetchLike } = {},
  ): Promise<GuideAnswer> {
    await this._ensureGuide()
    if (!this._guide) {
      return {
        ok: false, mode: 'offline', kind: 'fallback',
        text: '解说资料还没有加载完成，请稍后再试。',
        stationId: null, stationName: null, matchedQuestion: null, confidence: 0,
        suggestions: [], citations: [], error: 'guide data unavailable',
      }
    }
    const stationId = options.stationId !== undefined
      ? options.stationId
      : this._guidePlay?.stationId ?? this.getNearestStation()?.id ?? null
    return askAiGuide({
      guide: this._guide,
      question,
      stationId,
      config,
      fetchImpl: options.fetchImpl ?? this._fetch,
      history: options.history,
    })
  }

  // ---- status -------------------------------------------------------------

  status(): AudioExperienceStatus {
    const section = this.getSection()
    const mix = this.getSoundscapeMix()
    return {
      started: this._started,
      ready: this.ready,
      guideLoaded: this._guideLoaded,
      section: { id: section.id, title: section.title, chapter: section.chapter, mood: section.mood },
      musicPlaying: this._musicVoice?.id ?? null,
      loadedMusic: [...this._musicBuffers.keys()],
      loadedAmbience: [...this._ambienceBuffers.keys()],
      ambienceSummary: mix.summary,
      soundscape: { ...mix.layers },
      interiorId: this._scene.interiorId,
      layerPlan: this._scene.layerPlan ? { cellId: this._scene.layerPlan.cellId ?? null, sectionId: this._scene.layerPlan.sectionId ?? null, applied: this._scene.layerPlan.sectionId === section.id } : null,
      guide: this.getGuideState(),
      autoGuide: this.getAutoGuideState(),
      bus: this.bus.snapshot(),
      errors: [...this._errors],
    }
  }

  // ---- internals: loading --------------------------------------------------

  private _url(asset: string): string {
    if (!this._assetBase) return asset
    return this._assetBase.replace(/\/+$/, '') + '/' + asset.replace(/^\/+/, '')
  }

  private async _loadClip(asset: string): Promise<unknown> {
    const ctx = this._ctxRef()
    if (!ctx || typeof ctx.decodeAudioData !== 'function') throw new Error('audio context cannot decode')
    const response = await this._fetch(this._url(asset))
    if (!response || !response.ok) throw new Error('HTTP ' + (response?.status ?? '??'))
    const data = await response.arrayBuffer()
    return await ctx.decodeAudioData(data)
  }

  private _ensureGuide(): Promise<TaishanGuide | null> {
    if (!this._guidePromise) {
      this._guidePromise = (async () => {
        try {
          const response = await this._fetch(this._url(this._guideUrl))
          if (!response || !response.ok) throw new Error('HTTP ' + (response?.status ?? '??'))
          const data = (await response.json()) as TaishanGuide
          if (!data || !Array.isArray(data.stations) || data.stations.length === 0) throw new Error('guide.json has no stations')
          this._guide = data
          this._guideLoaded = true
          this._auto = new AutoGuideController(buildAutoGuideTriggers(data), autoGuideOptionsFrom(data))
          this._auto.setEnabled(this._autoEnabled)
          return data
        } catch (error) {
          this._pushError('guide: ' + messageOf(error))
          return null
        }
      })()
    }
    return this._guidePromise
  }

  private _loadAll(): Promise<void> {
    return (async () => {
      await this._ensureGuide()
      await Promise.all([this._loadMusic(), this._loadAmbience()])
      this._applyScene()
    })().catch((error) => { this._pushError('load: ' + messageOf(error)) })
  }

  private async _loadMusic(): Promise<void> {
    await Promise.all(MUSIC_SECTIONS.map(async (section) => {
      if (this._musicBuffers.has(section.id)) return
      try {
        this._musicBuffers.set(section.id, await this._loadClip(section.asset))
      } catch (error) {
        this._pushError('music ' + section.id + ': ' + messageOf(error))
      }
    }))
    this._musicLoaded = true
  }

  private async _loadAmbience(): Promise<void> {
    await Promise.all(SOUNDSCAPE_LAYERS.map(async (layer) => {
      if (this._ambienceBuffers.has(layer.id)) return
      try {
        this._ambienceBuffers.set(layer.id, await this._loadClip(layer.asset))
      } catch (error) {
        this._pushError('ambience ' + layer.id + ': ' + messageOf(error))
      }
    }))
    this._ambienceLoaded = true
  }

  // ---- internals: music + ambience -----------------------------------------

  private _applyScene(): void {
    if (!this._started || this._disposed) return
    try { this._applyMusic() } catch (error) { this._pushError('music: ' + messageOf(error)) }
    try { this._applyAmbience() } catch (error) { this._pushError('ambience: ' + messageOf(error)) }
  }

  private _applyMusic(): void {
    if (!this.options.enableMusic) return
    const ctx = this._ctxRef()
    if (!ctx) return
    const wanted = this.getSection()
    if (this._musicVoice?.id === wanted.id) return
    const buffer = this._musicBuffers.get(wanted.id)
    if (buffer === undefined) return // still loading / failed: retry on a later update

    const now = ctx.currentTime
    const fadeSec = Math.max(0, this.options.musicFadeMs) / 1000
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.connect(this.bus.getInput('music'))
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(gain)
    source.start(now)
    if (fadeSec > 0) gain.gain.linearRampToValueAtTime(1, now + fadeSec)
    else gain.gain.setValueAtTime(1, now)

    const old = this._musicVoice
    this._musicVoice = { id: wanted.id, source, gain }
    if (old) {
      this._rampTo(old.gain.gain, 0, fadeSec)
      try { old.source.stop(now + fadeSec + 0.05) } catch { /* */ }
    }
  }

  private _applyAmbience(): void {
    if (!this.options.enableAmbience) return
    const ctx = this._ctxRef()
    if (!ctx) return
    if (!this._ambienceStarted) {
      if (!this._ambienceLoaded) return
      const now = ctx.currentTime
      for (const layer of SOUNDSCAPE_LAYERS) {
        const buffer = this._ambienceBuffers.get(layer.id)
        if (buffer === undefined) continue
        try {
          const gain = ctx.createGain()
          gain.gain.setValueAtTime(0, now)
          gain.connect(this.bus.getInput('ambience'))
          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.loop = true
          source.connect(gain)
          source.start(now)
          this._ambienceVoices.set(layer.id, { source, gain, target: 0 })
        } catch (error) {
          this._pushError('ambience ' + layer.id + ': ' + messageOf(error))
        }
      }
      this._ambienceStarted = this._ambienceVoices.size > 0
    }
    let mix: SoundscapeMix
    try { mix = this.getSoundscapeMix() } catch { return }
    const fadeSec = Math.max(0, this.options.soundscapeFadeMs) / 1000
    for (const id of SOUNDSCAPE_LAYER_IDS) {
      const voice = this._ambienceVoices.get(id)
      if (!voice) continue
      const target = mix.layers[id]
      if (Math.abs(target - voice.target) < 0.005) continue
      this._rampTo(voice.gain.gain, target, fadeSec)
      voice.target = target
    }
  }

  /** Linear ramp from the AudioParam's current value to target over seconds. */
  private _rampTo(param: AudioParamLike, target: number, seconds: number): void {
    const ctx = this._ctxRef()
    if (!ctx) return
    const now = ctx.currentTime
    const current = typeof param.value === 'number' && Number.isFinite(param.value) ? param.value : target
    param.cancelScheduledValues(now)
    param.setValueAtTime(current, now)
    if (seconds > 0) param.linearRampToValueAtTime(target, now + seconds)
    else param.setValueAtTime(target, now)
  }

  // ---- internals: guide ----------------------------------------------------

  private _syncGuide(): void {
    const play = this._guidePlay
    if (!play) return
    const ctx = this._ctxRef()
    if (!ctx) return
    const elapsedMs = (ctx.currentTime - play.startCtxTime) * 1000
    if (elapsedMs >= play.durationMs + 250) this._finishGuide()
  }

  private _finishGuide(): void {
    const play = this._guidePlay
    if (!play) return
    this._guidePlay = null
    this._guideAuto = false
    try { play.source.stop() } catch { /* already ended */ }
    // Auto narrations release their duck immediately so chained POI narration never stacks ducks
    // (and an auto narration that ends just before dialogue cannot leave a releasing guide duck).
    try { play.duck.release(play.auto) } catch { /* */ }
    this._auto?.onFinished(play.entryId)
    const cues = play.entry.cues ?? []
    this._finishedGuide = {
      stationId: play.stationId,
      entryId: play.entryId,
      entryKind: play.entryKind,
      auto: play.auto,
      stationName: play.entry.name,
      title: play.entry.title,
      playing: false,
      finished: true,
      elapsedMs: play.durationMs,
      durationMs: play.durationMs,
      cueIndex: cues.length - 1,
      cueText: cues.length ? cues[cues.length - 1].text : '',
    }
  }

  private _stopGuideVoice(clearFinished: boolean, immediate = false): void {
    const play = this._guidePlay
    if (play) {
      this._guidePlay = null
      this._guideAuto = false
      try { play.source.stop() } catch { /* */ }
      try { play.duck.release(immediate) } catch { /* */ }
    }
    if (clearFinished) this._finishedGuide = null
  }

  /**
   * Audio-v2 proximity auto guide: observe the player's x/z, enqueue entered
   * station/POI triggers, and start the next one when the voice is idle.
   */
  private _observeAutoGuide(): void {
    const auto = this._auto
    if (!auto || !this._autoEnabled || !this._started || this._disposed || !this._guideLoaded) return
    const { x, z, playing } = this._scene
    if (x === null || z === null || !playing) return
    const ctx = this._ctxRef()
    const nowMs = (ctx ? ctx.currentTime : 0) * 1000
    auto.observe(x, z, nowMs)
    if (this._guidePlay || this._autoStartingId) return
    const next = auto.takeNext(nowMs)
    if (next) this._startAutoNarration(next)
  }

  private _startAutoNarration(trigger: AutoGuideTrigger): void {
    this._autoStartingId = trigger.id
    void this.playGuide(trigger.id, { auto: true }).then((ok) => {
      if (this._autoStartingId === trigger.id) this._autoStartingId = null
      if (!ok) this._auto?.onStartFailed(trigger.id)
    }).catch((error) => {
      if (this._autoStartingId === trigger.id) this._autoStartingId = null
      this._auto?.onStartFailed(trigger.id)
      this._pushError('auto-guide: ' + messageOf(error))
    })
  }

  private _pushError(message: string): void {
    if (!message) return
    if (!this._errors.includes(message)) this._errors.push(message)
    if (this._errors.length > 20) this._errors.splice(0, this._errors.length - 20)
  }
}
