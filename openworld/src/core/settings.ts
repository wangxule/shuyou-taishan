import { DEFAULT_KEYBINDS, sanitizeKeybinds, type KeybindMap } from '../ui/keybindings.ts'

export type SettingsQuality = 'auto' | 'high' | 'standard'
export type SettingsViewMode = 'first' | 'third'
export type SettingsTextSize = 'normal' | 'large'
export type QualityPresetName = 'cinematic' | 'balanced' | 'performance'
export type QualityPresetId = QualityPresetName | 'custom'

/** The five scalar fields a panorama quality preset bundles (quality itself still needs a reload). */
export interface QualityPresetFields {
  quality: SettingsQuality
  renderScale: number
  viewDistanceM: number
  landmarkLodDistanceM: number
  npcViewDistanceM: number
}

export interface QualityPresetDef {
  id: QualityPresetName
  label: string
  hint: string
  fields: QualityPresetFields
}

/** Volume mix kept inside GameSettings (same six buses as AudioBus + mute). */
export interface AudioMixSettings {
  master: number
  music: number
  ambience: number
  sfx: number
  voice: number
  ui: number
  muted: boolean
}

export interface GameSettings {
  schemaVersion: 2
  sensitivity: number
  fov: number
  viewMode: SettingsViewMode
  invertY: boolean
  reducedMotion: boolean
  showSubtitle: boolean
  textSize: SettingsTextSize
  highContrast: boolean
  quality: SettingsQuality
  /** Panorama experience (task-99): render-scale multiplier on top of the tier DPR cap (0.5–1.5). */
  renderScale: number
  /** Camera far clip (m): 300–1400. Streaming lookahead stays route-defined. */
  viewDistanceM: number
  /** Landmark LOD0 (high-detail) distance to the attraction anchor (m): 20–120. */
  landmarkLodDistanceM: number
  /** Street NPC population LOD view distance (m): 40–120 (roster billboard tier ceiling is 120 m). */
  npcViewDistanceM: number
  /** Show the gameplay HUD time · weather strip. */
  showTimeWeatherHud: boolean
  /** Night/moonlight feedback (2026-12-20): day-night cycle on/off; off pins the clock to 10:00 daylight. */
  timeCycleEnabled: boolean
  /** Weather transitions on/off; off pins weather to clear (恒晴). */
  weatherEnabled: boolean
  /** Moonlight + readable night ambient floor (weatherVisual); off restores the old dark night. */
  moonlightEnabled: boolean
  /** Audio-v2: play station/POI narration automatically when the player enters its trigger zone. */
  autoGuide: boolean
  /** Audio-v2: show the non-modal subtitle strip while narration plays during walking. */
  guideSubtitles: boolean
  volume: AudioMixSettings
  /** C keybinds (task-73): physical KeyboardEvent.code per action; defaults mirror the pre-rebind keys. */
  keybinds: KeybindMap
}

export const SETTINGS_SCHEMA_VERSION = 2 as const
export const SETTINGS_STORAGE_KEY = 'shuyou-ts.settings.v1'

export const DEFAULT_VOLUME_SETTINGS: Readonly<AudioMixSettings> = Object.freeze({
  master: 0.8, music: 0.6, ambience: 0.8, sfx: 0.9, voice: 1, ui: 0.8, muted: false,
})

/**
 * Panorama quality presets (task-99). A preset is a named bundle of the five runtime
 * scalar fields; the settings panel derives 'custom' whenever the live values no longer
 * match a preset exactly. 'balanced' is defined to equal the schema defaults.
 */
export const QUALITY_PRESETS: readonly QualityPresetDef[] = [
  {
    id: 'cinematic', label: '电影级全景',
    hint: '优先画质 · 高画质后端 · 100% 渲染 · 视距 1400m · 地标 LOD0 90m · NPC 视距 120m',
    fields: { quality: 'high', renderScale: 1, viewDistanceM: 1400, landmarkLodDistanceM: 90, npcViewDistanceM: 120 },
  },
  {
    id: 'balanced', label: '均衡（默认）',
    hint: '默认均衡 · 自动画质 · 100% 渲染 · 视距 1400m · 地标 LOD0 60m · NPC 视距 120m',
    fields: { quality: 'auto', renderScale: 1, viewDistanceM: 1400, landmarkLodDistanceM: 60, npcViewDistanceM: 120 },
  },
  {
    id: 'performance', label: '流畅优先',
    hint: '节约 GPU · 标准画质 · 70% 渲染 · 视距 600m · 地标 LOD0 30m · NPC 视距 70m',
    fields: { quality: 'standard', renderScale: 0.7, viewDistanceM: 600, landmarkLodDistanceM: 30, npcViewDistanceM: 70 },
  },
]

export function qualityPresetDef(id: string): QualityPresetDef | null {
  return QUALITY_PRESETS.find((p) => p.id === id) ?? null
}

/** Patch for the preset select: the bundled fields only (volume/keybinds untouched). */
export function qualityPresetPatch(id: string): SettingsPatch | null {
  const def = qualityPresetDef(id)
  return def ? { ...def.fields } : null
}

/** True when all five preset-bound fields match the given preset exactly. */
export function matchesQualityPreset(settings: QualityPresetFields, id: QualityPresetName): boolean {
  const def = qualityPresetDef(id)
  if (!def) return false
  return settings.quality === def.fields.quality
    && settings.renderScale === def.fields.renderScale
    && settings.viewDistanceM === def.fields.viewDistanceM
    && settings.landmarkLodDistanceM === def.fields.landmarkLodDistanceM
    && settings.npcViewDistanceM === def.fields.npcViewDistanceM
}

/** Which preset the current scalar values equal, or 'custom'. */
export function deriveQualityPreset(settings: QualityPresetFields): QualityPresetId {
  for (const def of QUALITY_PRESETS) if (matchesQualityPreset(settings, def.id)) return def.id
  return 'custom'
}

/** Defaults mirror the AudioBus mix defaults so the settings panel and audio start in sync. */
export const DEFAULT_SETTINGS: GameSettings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  sensitivity: 1,
  fov: 1.18,
  viewMode: 'first',
  invertY: false,
  reducedMotion: false,
  showSubtitle: true,
  textSize: 'normal',
  highContrast: false,
  quality: 'auto',
  renderScale: 1,
  viewDistanceM: 1400,
  landmarkLodDistanceM: 60,
  npcViewDistanceM: 120,
  showTimeWeatherHud: true,
  timeCycleEnabled: true,
  weatherEnabled: true,
  moonlightEnabled: true,
  autoGuide: true,
  guideSubtitles: true,
  volume: { ...DEFAULT_VOLUME_SETTINGS },
  keybinds: { ...DEFAULT_KEYBINDS },
}

export const SETTINGS_LIMITS = Object.freeze({
  sensitivity: [0.2, 3] as const,
  fov: [0.7, 1.5] as const,
  renderScale: [0.5, 1.5] as const,
  viewDistanceM: [300, 1400] as const,
  landmarkLodDistanceM: [20, 120] as const,
  npcViewDistanceM: [40, 120] as const,
  volume: [0, 1] as const,
})

/** A partial settings update (volume may be a partial mix, everything else a top-level field). */
export interface SettingsPatch {
  sensitivity?: number
  fov?: number
  viewMode?: SettingsViewMode
  invertY?: boolean
  reducedMotion?: boolean
  showSubtitle?: boolean
  textSize?: SettingsTextSize
  highContrast?: boolean
  quality?: SettingsQuality
  renderScale?: number
  viewDistanceM?: number
  landmarkLodDistanceM?: number
  npcViewDistanceM?: number
  showTimeWeatherHud?: boolean
  timeCycleEnabled?: boolean
  weatherEnabled?: boolean
  moonlightEnabled?: boolean
  autoGuide?: boolean
  guideSubtitles?: boolean
  volume?: Partial<AudioMixSettings>
  keybinds?: Partial<KeybindMap>
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Fresh copy (volume is nested, so a shallow spread would share it). */
export function freshSettings(): GameSettings {
  return { ...DEFAULT_SETTINGS, volume: { ...DEFAULT_SETTINGS.volume }, keybinds: { ...DEFAULT_SETTINGS.keybinds } }
}

function unit(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return clamp(raw, 0, 1)
}

export function sanitizeVolumeSettings(input: unknown): AudioMixSettings {
  const raw = (input !== null && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return {
    master: unit(raw.master, DEFAULT_VOLUME_SETTINGS.master),
    music: unit(raw.music, DEFAULT_VOLUME_SETTINGS.music),
    ambience: unit(raw.ambience, DEFAULT_VOLUME_SETTINGS.ambience),
    sfx: unit(raw.sfx, DEFAULT_VOLUME_SETTINGS.sfx),
    voice: unit(raw.voice, DEFAULT_VOLUME_SETTINGS.voice),
    ui: unit(raw.ui, DEFAULT_VOLUME_SETTINGS.ui),
    muted: raw.muted === true,
  }
}

/**
 * Coerce persisted/unknown input into a safe GameSettings value.
 * Missing or invalid fields fall back to defaults. v1 records (pre task-66: no invertY,
 * textSize, highContrast, volume) migrate field-by-field with the new defaults filled in.
 */
export function sanitizeSettings(input: unknown): GameSettings {
  const raw = (input ?? {}) as Partial<GameSettings> & Record<string, unknown>
  const sensitivityRaw = Number(raw.sensitivity)
  const fovRaw = Number(raw.fov)
  const numberOr = (rawValue: unknown, fallback: number, [lo, hi]: readonly [number, number]): number => {
    const n = Number(rawValue)
    return clamp(Number.isFinite(n) && n !== 0 ? n : fallback, lo, hi)
  }
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    sensitivity: clamp(Number.isFinite(sensitivityRaw) && sensitivityRaw !== 0 ? sensitivityRaw : DEFAULT_SETTINGS.sensitivity, SETTINGS_LIMITS.sensitivity[0], SETTINGS_LIMITS.sensitivity[1]),
    fov: clamp(Number.isFinite(fovRaw) && fovRaw !== 0 ? fovRaw : DEFAULT_SETTINGS.fov, SETTINGS_LIMITS.fov[0], SETTINGS_LIMITS.fov[1]),
    viewMode: raw.viewMode === 'third' ? 'third' : 'first',
    invertY: raw.invertY === true,
    reducedMotion: raw.reducedMotion === true,
    showSubtitle: raw.showSubtitle !== false,
    textSize: raw.textSize === 'large' ? 'large' : 'normal',
    highContrast: raw.highContrast === true,
    quality: raw.quality === 'high' || raw.quality === 'standard' ? raw.quality : 'auto',
    renderScale: numberOr(raw.renderScale, DEFAULT_SETTINGS.renderScale, SETTINGS_LIMITS.renderScale),
    viewDistanceM: numberOr(raw.viewDistanceM, DEFAULT_SETTINGS.viewDistanceM, SETTINGS_LIMITS.viewDistanceM),
    landmarkLodDistanceM: numberOr(raw.landmarkLodDistanceM, DEFAULT_SETTINGS.landmarkLodDistanceM, SETTINGS_LIMITS.landmarkLodDistanceM),
    npcViewDistanceM: numberOr(raw.npcViewDistanceM, DEFAULT_SETTINGS.npcViewDistanceM, SETTINGS_LIMITS.npcViewDistanceM),
    showTimeWeatherHud: raw.showTimeWeatherHud !== false,
    timeCycleEnabled: raw.timeCycleEnabled !== false,
    weatherEnabled: raw.weatherEnabled !== false,
    moonlightEnabled: raw.moonlightEnabled !== false,
    autoGuide: raw.autoGuide !== false,
    guideSubtitles: raw.guideSubtitles !== false,
    volume: sanitizeVolumeSettings(raw.volume),
    keybinds: sanitizeKeybinds(raw.keybinds),
  }
}

/** Deep-ish merge: a partial volume patch keeps the other buses; everything is sanitized. */
export function applySettingsPatch(current: GameSettings, patch: SettingsPatch | GameSettings | null | undefined): GameSettings {
  if (!patch || typeof patch !== 'object') return sanitizeSettings(current)
  const incoming = patch as SettingsPatch
  const volume = incoming.volume ? { ...current.volume, ...incoming.volume } : current.volume
  const keybinds = incoming.keybinds ? { ...current.keybinds, ...incoming.keybinds } : current.keybinds
  return sanitizeSettings({ ...current, ...incoming, volume, keybinds })
}

/** Body classes owned by the accessibility settings; the app toggles them on document.body. */
export function accessibilityClassNames(settings: Pick<GameSettings, 'reducedMotion' | 'highContrast' | 'textSize' | 'showSubtitle'>): string[] {
  const classes: string[] = []
  if (settings.reducedMotion) classes.push('a11y-reduced-motion')
  if (settings.highContrast) classes.push('a11y-high-contrast')
  if (settings.textSize === 'large') classes.push('a11y-text-large')
  if (!settings.showSubtitle) classes.push('a11y-no-subtitle')
  return classes
}

export const ACCESSIBILITY_CLASS_NAMES = ['a11y-reduced-motion', 'a11y-high-contrast', 'a11y-text-large', 'a11y-no-subtitle'] as const

/** Panorama HUD visibility class owned by showTimeWeatherHud (not an a11y class). */
export const TIME_WEATHER_HUD_HIDDEN_CLASS = 'hud-no-timeweather' as const
export const HUD_CLASS_NAMES = [TIME_WEATHER_HUD_HIDDEN_CLASS] as const

export function hudClassNames(settings: Pick<GameSettings, 'showTimeWeatherHud'>): string[] {
  return settings.showTimeWeatherHud === false ? [TIME_WEATHER_HUD_HIDDEN_CLASS] : []
}

/**
 * CUI-03: best-effort access to localStorage. A blocked / privacy-mode getter throws
 * SecurityError — that must degrade to in-memory settings, never crash app construction.
 */
export function safeLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try { return globalThis.localStorage ?? null } catch { return null }
}

/** localStorage-backed settings store. All loads are tolerant of corrupt / missing data. */
export class SettingsService {
  private storage: Pick<Storage, 'getItem' | 'setItem'> | null
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage()) { this.storage = storage }
  load(): GameSettings {
    try { const s = this.storage?.getItem(SETTINGS_STORAGE_KEY); return s ? sanitizeSettings(JSON.parse(s)) : freshSettings() } catch { return freshSettings() }
  }
  save(settings: GameSettings): void {
    try { this.storage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings))) } catch { /* storage unavailable: keep in-memory settings */ }
  }
  /** Whether a settings record exists (used by diagnostics / e2e). */
  hasSaved(): boolean {
    try { return !!this.storage?.getItem(SETTINGS_STORAGE_KEY) } catch { return false }
  }
}
