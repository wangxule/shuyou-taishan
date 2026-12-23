/**
 * PANORAMA P2 — dynamic roadside atmosphere (task-104).
 *
 * Pure, deterministic mapping from the existing timeWeather read model + the player's
 * altitude (the route's world y IS altitude in metres: 154 m at daimiao → 1534 m at
 * riguanfeng) to a lightweight set of Babylon "scenery FX":
 *
 *   - cloud sea (云海)    : 2 soft cloud-deck discs + drifting cloud billboards below the
 *                           peak, only visible above ~1080 m; strongest after rain / overcast
 *   - mist / fog banks    : near-camera soft billboards driven by fogAmount + dawn band
 *   - sun glow + shafts   : additive sun halo + low-sun god-ray planes (dawn / dusk only)
 *   - birds               : a small circling flock in fair daytime weather
 *   - leaves / petals     : season + wind driven drifting sprites around the player
 *   - snow flurries       : weather === 'snow' (or residual snow) only
 *
 * Design rules (same spirit as weatherVisual.ts):
 *   - Does NOT touch world geometry, collision, navigation, lights, scene.fog or the
 *     weather-based lighting (weatherVisual owns those). FX meshes are non-pickable,
 *     non-colliding, non-shadow-casting, fog-independent transparent quads.
 *   - Strictly timeWeather + altitude driven: every intensity comes from
 *     mapSceneryFxState(). No Math.random: placement/animation use a deterministic hash
 *     so the same view + altitude always produces the same target and the same layout.
 *   - Performance: bounded by an explicit per-tier budget (high <= 91 meshes /
 *     <= ~800 verts, standard <= 45 meshes) and an optional density multiplier.
 *     Meshes are pooled: one small set of RawTextures + StandardMaterials shared by
 *     all instances, zero allocations inside the per-frame tick, groups are disabled
 *     (setEnabled(false)) whenever their 0..1 intensity is zero.
 *   - Configurable: default ON for the high quality tier only (standard tier stays
 *     pixel-identical to before). ?fx=1 force-enables on any tier, ?fx=0 disables,
 *     ?fxBudget=high|standard overrides the budget profile, ?fxDensity=0.25..2 scales
 *     the particle counts. Runtime: window.__openworld.sceneryFxSet({enabled, density}).
 *
 * Wiring (app.ts): created in initWeatherVisual(), receives the same TimeWeatherView
 * as WeatherVisual in syncWeatherVisual() (called on every timeWeather fixed tick and
 * on gameplaySetTime/SetWeather), and ticked per rendered frame with dt + camera pose +
 * live altitude. Requires the timeWeather source (gameplay: street or full mainline).
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Constants } from '@babylonjs/core/Engines/constants.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { Season, SunPhase, TimeWeatherView, WeatherId } from '../world/timeWeather.ts'
import { mapFogAmount, type RgbTuple } from './weatherVisual.ts'

// ---------------------------------------------------------------------------
// Constants / budgets
// ---------------------------------------------------------------------------

export const SCENERY_FX_VERSION = 1 as const
export const SCENERY_FX_DENSITY_MIN = 0.25
export const SCENERY_FX_DENSITY_MAX = 2

/** Altitude gates for the cloud sea (world y = altitude in metres along the route). */
export const SCENERY_FX_CLOUD_SEA_ALT_MIN_M = 1080
export const SCENERY_FX_CLOUD_SEA_ALT_FULL_M = 1300
/** Absolute world altitude of the cloud-deck discs (below shibapan 1228 m, above the valley). */
export const SCENERY_FX_DECK_ALT_M = 1130
export const SCENERY_FX_DECK_LAYER_GAP_M = 52
export const SCENERY_FX_DECK_RADIUS_M = 780
/** Distance in front of the camera at which the sun glow billboard sits. */
export const SCENERY_FX_SUN_GLOW_DIST_M = 620
export const SCENERY_FX_FLOCK_AHEAD_M = 78
export const SCENERY_FX_FLOCK_UP_M = 26
export const SCENERY_FX_FLOCK_MAX_DIST_M = 220

export type SceneryFxQuality = 'high' | 'standard'
export type SceneryFxConfigSource = 'default' | 'query' | 'api'

export interface SceneryFxConfig {
  enabled: boolean
  /** Budget profile actually used (defaults to the renderer tier; ?fxBudget can override). */
  quality: SceneryFxQuality
  /** Particle count multiplier, 0.25..2. */
  density: number
  /** The quality tier the renderer actually reported ('high' | 'standard'). */
  rendererTier: SceneryFxQuality
  source: SceneryFxConfigSource
}

export interface SceneryFxBudget {
  cloudDeckLayers: number
  cloudPuffs: number
  mistPuffs: number
  sunGlow: number
  lightShafts: number
  birds: number
  leaves: number
  snowflakes: number
}

/** Per-tier mesh budget: high = 91 quads/discs, standard = 45. Deliberately tiny. */
export const SCENERY_FX_BUDGETS: Readonly<Record<SceneryFxQuality, SceneryFxBudget>> = {
  high: { cloudDeckLayers: 2, cloudPuffs: 14, mistPuffs: 10, sunGlow: 1, lightShafts: 8, birds: 12, leaves: 20, snowflakes: 24 },
  standard: { cloudDeckLayers: 1, cloudPuffs: 6, mistPuffs: 5, sunGlow: 1, lightShafts: 4, birds: 6, leaves: 10, snowflakes: 12 },
}

export const SCENERY_FX_GROUP_NAMES = ['cloudDeck', 'cloudPuffs', 'mist', 'sunGlow', 'lightShafts', 'birds', 'leaves', 'snowflakes'] as const
export type SceneryFxGroupName = (typeof SCENERY_FX_GROUP_NAMES)[number]

const GROUP_BUDGET_KEY: Readonly<Record<SceneryFxGroupName, keyof SceneryFxBudget>> = {
  cloudDeck: 'cloudDeckLayers',
  cloudPuffs: 'cloudPuffs',
  mist: 'mistPuffs',
  sunGlow: 'sunGlow',
  lightShafts: 'lightShafts',
  birds: 'birds',
  leaves: 'leaves',
  snowflakes: 'snowflakes',
}

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

function clampNumber(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** Clamped smoothstep; works for a > b too (descending ramp). */
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function mixNumber(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t)
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const k = clamp01(t)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

function scaleRgb(c: RgbTuple, k: number): RgbTuple {
  return [clamp01(c[0] * k), clamp01(c[1] * k), clamp01(c[2] * k)]
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

function roundRgb(tuple: RgbTuple): RgbTuple {
  return [round4(tuple[0]), round4(tuple[1]), round4(tuple[2])]
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
}

/** Deterministic 0..1 hash (no Math.random anywhere in the FX). */
function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function hashFor(i: number, salt: number): number {
  return hash01(i * 17.31 + salt * 7.17 + 3.3)
}

// ---------------------------------------------------------------------------
// Config resolution (pure; unit-tested)
// ---------------------------------------------------------------------------

/**
 * Resolve the FX config from the URL query + the renderer's reported quality tier.
 *
 * Default policy ("high only"): FX is ON for the high tier and OFF for the standard
 * tier, so the standard tier's first frame and pixel stats stay exactly as before.
 *   ?fx=0|off|false|no|none   force OFF on every tier
 *   ?fx=1|on|true|yes|all     force ON on every tier (uses the renderer tier budget)
 *   ?fx=high|auto             high tier only (default policy, explicit)
 *   ?fx=standard|low          standard tier only
 *   ?fxBudget=high|standard   override the budget profile (?fx=1 on standard → use high budget)
 *   ?fxDensity=0.25..2        scale particle counts
 */
export function resolveSceneryFxConfig(search: string | URLSearchParams, rendererTier: SceneryFxQuality): SceneryFxConfig {
  const q = typeof search === 'string' ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search) : search
  const tier: SceneryFxQuality = rendererTier === 'standard' ? 'standard' : 'high'
  const raw = (q.get('fx') ?? '').trim().toLowerCase()
  let enabled = tier === 'high'
  let source: SceneryFxConfigSource = 'default'
  if (raw === '0' || raw === 'off' || raw === 'false' || raw === 'none' || raw === 'no') { enabled = false; source = 'query' }
  else if (raw === '1' || raw === 'on' || raw === 'true' || raw === 'yes' || raw === 'all') { enabled = true; source = 'query' }
  else if (raw === 'high' || raw === 'auto') { enabled = tier === 'high'; source = 'query' }
  else if (raw === 'standard' || raw === 'low') { enabled = tier === 'standard'; source = 'query' }

  const rawBudget = (q.get('fxBudget') ?? '').trim().toLowerCase()
  let quality: SceneryFxQuality = tier
  if (rawBudget === 'high' || rawBudget === 'standard') quality = rawBudget

  const rawDensity = Number(q.get('fxDensity') ?? NaN)
  const density = Number.isFinite(rawDensity) && rawDensity > 0
    ? clampNumber(rawDensity, SCENERY_FX_DENSITY_MIN, SCENERY_FX_DENSITY_MAX)
    : 1
  if (source === 'default' && (quality !== tier || density !== 1)) source = 'query'
  return { enabled, quality, density, rendererTier: tier, source }
}

/** Convenience constructor for a config object (tests / runtime API). */
export function sceneryFxConfigFor(quality: SceneryFxQuality, patch: Partial<SceneryFxConfig> = {}): SceneryFxConfig {
  return { enabled: true, quality, density: 1, rendererTier: quality, source: 'default', ...patch }
}

/** Scale the flat per-tier budget by density (each non-zero group keeps at least 1 mesh). */
export function scaledSceneryFxBudget(quality: SceneryFxQuality, density = 1): SceneryFxBudget {
  const base = SCENERY_FX_BUDGETS[quality] ?? SCENERY_FX_BUDGETS.high
  const d = clampNumber(finiteOr(density, 1), SCENERY_FX_DENSITY_MIN, SCENERY_FX_DENSITY_MAX)
  const scale = (n: number): number => (n <= 0 ? 0 : Math.max(1, Math.round(n * d)))
  return {
    cloudDeckLayers: Math.min(base.cloudDeckLayers, scale(base.cloudDeckLayers)),
    cloudPuffs: scale(base.cloudPuffs),
    mistPuffs: scale(base.mistPuffs),
    sunGlow: scale(base.sunGlow),
    lightShafts: scale(base.lightShafts),
    birds: scale(base.birds),
    leaves: scale(base.leaves),
    snowflakes: scale(base.snowflakes),
  }
}

/** Total mesh count for a budget (diagnostics/tests). */
export function sceneryFxBudgetTotal(budget: SceneryFxBudget): number {
  return budget.cloudDeckLayers + budget.cloudPuffs + budget.mistPuffs + budget.sunGlow + budget.lightShafts + budget.birds + budget.leaves + budget.snowflakes
}

// ---------------------------------------------------------------------------
// Pure timeWeather + altitude → scenery FX target
// ---------------------------------------------------------------------------

export interface SceneryFxTarget {
  weather: WeatherId
  season: Season
  phase: SunPhase
  clockText: string
  altitudeM: number
  /** 0..1 wind strength straight from timeWeather.ambient.wind. */
  wind: number
  /** Art-directed drift speed in m/s derived from wind: 0.4 + wind * 8. */
  windSpeedMps: number
  cloudCover: number
  /** 0..1 normalised fog strength from timeWeather.ambient.fogDensity. */
  fogAmount: number
  daylight: number
  sunElevationDeg: number
  sunAzimuthDeg: number
  /** 0..1 altitude gate for the cloud sea (0 below 1080 m, 1 at/above 1300 m). */
  altitudeBand: number
  cloudSea: number
  mist: number
  sunGlow: number
  lightShafts: number
  birds: number
  leaves: number
  snow: number
  cloudColor: RgbTuple
  mistColor: RgbTuple
  sunColor: RgbTuple
  leafColor: RgbTuple
  birdColor: RgbTuple
  snowColor: RgbTuple
}

/** Weather-weighted cloud-sea presence (afterrain is the classic 云海 moment). */
const WEATHER_CLOUD_SEA: Readonly<Record<WeatherId, number>> = { clear: 0.55, cloud: 0.82, fog: 0.35, rain: 0.45, afterrain: 1, snow: 0.6 }
/** Fair-weather bird activity. */
const WEATHER_BIRDS: Readonly<Record<WeatherId, number>> = { clear: 1, cloud: 0.6, fog: 0, rain: 0.06, afterrain: 0.9, snow: 0.05 }
/** Leaf/petal weather damping (leaves still fly in wind). */
const WEATHER_LEAVES: Readonly<Record<WeatherId, number>> = { clear: 1, cloud: 0.8, fog: 0.5, rain: 0.85, afterrain: 0.95, snow: 0.25 }
/** Season weight for drifting leaves/petals: spring petals, autumn leaves, winter ~none. */
const SEASON_LEAVES: Readonly<Record<Season, number>> = { spring: 0.55, summer: 0.3, autumn: 1, winter: 0.05 }
const LEAF_COLORS: Readonly<Record<Season, RgbTuple>> = {
  spring: [0.95, 0.72, 0.78],
  summer: [0.52, 0.72, 0.42],
  autumn: [0.93, 0.62, 0.22],
  winter: [0.6, 0.52, 0.45],
}

/**
 * Pure mapping from the timeWeather read model + altitude (metres) to all FX
 * intensities/colours. No Babylon types are touched here; deterministic.
 */
export function mapSceneryFxState(view: TimeWeatherView, altitudeM: number): SceneryFxTarget {
  const weather = view.weather
  const season = view.season
  const ambient = view.ambient
  const alt = Math.max(0, finiteOr(altitudeM, 0))
  const wind = clamp01(finiteOr(ambient.wind, 0))
  const cloudCover = clamp01(finiteOr(ambient.cloudCover, 0))
  const fogAmount = clamp01(mapFogAmount(finiteOr(ambient.fogDensity, 0.02)))
  const daylight = clamp01(finiteOr(ambient.daylight, 0))
  const sunEl = finiteOr(view.sun?.elevationDeg, 0)
  const sunAz = finiteOr(view.sun?.azimuthDeg, 0)
  const sunVis = clamp01(finiteOr(ambient.sunIntensity, 0))

  const altitudeBand = smoothstep(SCENERY_FX_CLOUD_SEA_ALT_MIN_M, SCENERY_FX_CLOUD_SEA_ALT_FULL_M, alt)
  const dawnBand = clamp01(1 - Math.abs(sunEl - 4) / 16)
  const lowSunBand = clamp01(1 - Math.abs(sunEl - 6) / 14)
  const sunAbove = clamp01((sunEl + 3) / 5)
  const daylightFactor = 0.3 + 0.7 * daylight

  const cloudSea = clamp01(altitudeBand * (WEATHER_CLOUD_SEA[weather] ?? 0.5) * (0.12 + 0.88 * daylight))

  const mistRaw = 0.16 * fogAmount + 0.62 * fogAmount * fogAmount + 0.2 * dawnBand + 0.08 * cloudCover
  const mist = clamp01(mistRaw * daylightFactor * (1 - 0.35 * altitudeBand))

  const sunGlow = clamp01(sunAbove * (0.25 + 0.75 * sunVis) * (0.35 + 0.65 * (1 - cloudCover)))
  const lightShafts = clamp01(lowSunBand * sunAbove * (1 - 0.75 * cloudCover) * (0.35 + 0.65 * daylight))

  const birdDay = clamp01((daylight - 0.15) / 0.45)
  const birds = clamp01((WEATHER_BIRDS[weather] ?? 0.5) * birdDay * (0.7 + 0.3 * lowSunBand))

  const windFactor = clamp01(wind / 0.5)
  const leaves = clamp01(
    (SEASON_LEAVES[season] ?? 0.3) * (0.35 + 0.65 * windFactor) * (WEATHER_LEAVES[weather] ?? 0.5) * (0.25 + 0.75 * daylight),
  )

  const fallingSnow = weather === 'snow' ? 1 : clamp01(finiteOr(view.snow, 0))
  const snow = clamp01(fallingSnow * (0.45 + 0.55 * daylight))

  const fogColor: RgbTuple = [clamp01(ambient.fogColor[0]), clamp01(ambient.fogColor[1]), clamp01(ambient.fogColor[2])]
  const skyColor: RgbTuple = [clamp01(ambient.skyColor[0]), clamp01(ambient.skyColor[1]), clamp01(ambient.skyColor[2])]
  const sunColor: RgbTuple = [clamp01(ambient.sunColor[0]), clamp01(ambient.sunColor[1]), clamp01(ambient.sunColor[2])]

  const dayScale = 0.62 + 0.38 * daylight
  const cloudBase = mixRgb(mixRgb(fogColor, skyColor, 0.25), [1, 1, 1], 0.48 + 0.22 * daylight)
  const cloudColor = scaleRgb(mixRgb(cloudBase, sunColor, 0.3 * lowSunBand * daylight), dayScale)
  const mistColor = scaleRgb(mixRgb(fogColor, [1, 1, 1], 0.42 + 0.18 * daylight), 0.55 + 0.45 * daylight)
  const leafColor = scaleRgb(LEAF_COLORS[season] ?? LEAF_COLORS.spring, 0.55 + 0.45 * daylight)
  const birdColor: RgbTuple = [0.16 * (0.6 + 0.4 * daylight), 0.18 * (0.6 + 0.4 * daylight), 0.22 * (0.6 + 0.4 * daylight)]
  const snowColor = scaleRgb([0.91, 0.94, 1], 0.55 + 0.45 * daylight)

  return {
    weather,
    season,
    phase: view.sun.phase,
    clockText: view.clockText,
    altitudeM: alt,
    wind,
    windSpeedMps: 0.4 + wind * 8,
    cloudCover,
    fogAmount,
    daylight,
    sunElevationDeg: sunEl,
    sunAzimuthDeg: sunAz,
    altitudeBand,
    cloudSea,
    mist,
    sunGlow,
    lightShafts,
    birds,
    leaves,
    snow,
    cloudColor,
    mistColor,
    sunColor,
    leafColor,
    birdColor,
    snowColor,
  }
}

function roundTarget(t: SceneryFxTarget): SceneryFxTarget {
  return {
    ...t,
    altitudeM: round3(t.altitudeM),
    wind: round4(t.wind),
    windSpeedMps: round4(t.windSpeedMps),
    cloudCover: round4(t.cloudCover),
    fogAmount: round4(t.fogAmount),
    daylight: round4(t.daylight),
    sunElevationDeg: round4(t.sunElevationDeg),
    sunAzimuthDeg: round4(t.sunAzimuthDeg),
    altitudeBand: round4(t.altitudeBand),
    cloudSea: round4(t.cloudSea),
    mist: round4(t.mist),
    sunGlow: round4(t.sunGlow),
    lightShafts: round4(t.lightShafts),
    birds: round4(t.birds),
    leaves: round4(t.leaves),
    snow: round4(t.snow),
    cloudColor: roundRgb(t.cloudColor),
    mistColor: roundRgb(t.mistColor),
    sunColor: roundRgb(t.sunColor),
    leafColor: roundRgb(t.leafColor),
    birdColor: roundRgb(t.birdColor),
    snowColor: roundRgb(t.snowColor),
  }
}

// ---------------------------------------------------------------------------
// Procedural textures (RawTexture data — no DOM/canvas, works in NullEngine)
// ---------------------------------------------------------------------------

export type SceneryFxTextureKind = 'cloudDeck' | 'cloudPuffA' | 'cloudPuffB' | 'mist' | 'sunGlow' | 'shaft' | 'bird' | 'leaf' | 'snow'

export interface SceneryFxTextureData {
  width: number
  height: number
  /** RGBA8, straight alpha. RGB is white so the material emissive colour drives the tint. */
  data: Uint8Array
}

const TEXTURE_SIZE: Readonly<Record<SceneryFxTextureKind, { width: number; height: number }>> = {
  cloudDeck: { width: 256, height: 256 },
  cloudPuffA: { width: 128, height: 128 },
  cloudPuffB: { width: 128, height: 128 },
  mist: { width: 96, height: 96 },
  sunGlow: { width: 128, height: 128 },
  shaft: { width: 64, height: 256 },
  bird: { width: 64, height: 64 },
  leaf: { width: 64, height: 64 },
  snow: { width: 32, height: 32 },
}

export function sceneryFxTextureSize(kind: SceneryFxTextureKind): { width: number; height: number } {
  return TEXTURE_SIZE[kind]
}

function gridHash(ix: number, iy: number, seed: number): number {
  const x = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453
  return x - Math.floor(x)
}

function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = gridHash(ix, iy, seed)
  const b = gridHash(ix + 1, iy, seed)
  const c = gridHash(ix, iy + 1, seed)
  const d = gridHash(ix + 1, iy + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm2(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2(x * freq, y * freq, seed + o * 13.7)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

/**
 * Deterministic RGBA texture data for one FX sprite kind. Pure (no Babylon, no DOM) so the
 * unit tests can assert shapes/alpha and the browser RawTexture path stays identical.
 * All RGB = 255; only alpha is authored (the material's emissive colour tints it).
 */
export function buildSceneryFxTextureData(kind: SceneryFxTextureKind): SceneryFxTextureData {
  const { width, height } = TEXTURE_SIZE[kind]
  const data = new Uint8Array(width * height * 4)
  const put = (x: number, y: number, alpha: number, brightness = 1): void => {
    const i = (y * width + x) * 4
    const c = Math.max(0, Math.min(255, Math.round(clamp01(brightness) * 255)))
    data[i] = c
    data[i + 1] = c
    data[i + 2] = c
    data[i + 3] = Math.max(0, Math.min(255, Math.round(clamp01(alpha) * 255)))
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) / width) * 2 - 1
      const v = ((y + 0.5) / height) * 2 - 1
      const r = Math.hypot(u, v)
      let alpha = 0
      let brightness = 1
      if (kind === 'cloudDeck') {
        // Patchy cloud-sea coverage: mottled alpha (holes in the deck) + luminance 0.56..1.
        const n1 = fbm2(u * 2.6 + 4.1, v * 2.6 - 2.7, 11, 5)
        const n2 = fbm2(u * 6.4 - 1.3, v * 6.4 + 5.2, 23, 3)
        const n = n1 * 0.84 + n2 * 0.16
        const radial = smoothstep(1.0, 0.42, r)
        const cov = smoothstep(0.24, 0.6, n)
        alpha = radial * cov * 0.95
        brightness = (0.7 + 0.3 * smoothstep(0.22, 0.82, n)) * (0.9 + 0.1 * (1 - r))
      } else if (kind === 'cloudPuffA' || kind === 'cloudPuffB') {
        const seed = kind === 'cloudPuffA' ? 3.1 : 7.9
        const n = fbm2(u * 1.55 + seed * 3.7, v * 1.55 - seed * 1.9, seed, 4)
        const n2 = fbm2(u * 3.4 + seed, v * 3.4 - seed, seed + 5.5, 3)
        const rim = smoothstep(1.0, 0.32, r)
        const body = smoothstep(0.14, 0.8, n * 0.82 + n2 * 0.18 + rim * 0.52)
        alpha = rim * body * 1.4 * smoothstep(1.0, 0.86, r)
        // Lit cloud top (v<0) brighter than the base; a little internal noise.
        brightness = (0.72 + 0.28 * smoothstep(0.9, -0.7, v)) * (0.85 + 0.15 * n)
      } else if (kind === 'mist') {
        const n = fbm2(u * 1.8 + 2.2, v * 1.8 - 4.4, 31, 4)
        const n2 = fbm2(u * 4.1, v * 4.1, 37, 2)
        alpha = Math.pow(clamp01(1 - r), 1.7) * (0.5 + 0.5 * (n * 0.8 + n2 * 0.2)) * 1.05
        brightness = 0.88 + 0.12 * n
      } else if (kind === 'sunGlow') {
        const core = Math.exp(-Math.pow(r * 4.6, 2))
        const halo = Math.exp(-Math.pow(r * 2.15, 2)) * 0.5
        const rays = Math.pow(Math.abs(Math.cos(Math.atan2(v, u) * 4)), 14) * Math.exp(-r * 2.4) * 0.28
        alpha = (core * 1.45 + halo * 0.72 + rays) * smoothstep(1.0, 0.68, r)
      } else if (kind === 'shaft') {
        const ax = Math.abs(u)
        const envX = Math.pow(clamp01(1 - ax), 2.3)
        const vy = (y + 0.5) / height
        const envY = smoothstep(0.0, 0.22, vy) * smoothstep(1.0, 0.58, vy)
        const streak = 0.45 + 0.55 * fbm2(u * 2.0 + 1.7, vy * 3.2 + 2.3, 41, 3)
        alpha = envX * envY * streak * 0.95
      } else if (kind === 'bird') {
        const au = Math.abs(u)
        const curve = 0.06 + 0.7 * Math.pow(au, 1.2)
        const thick = 0.15 * (1 - 0.72 * au) + 0.035
        const wing = smoothstep(thick, thick * 0.32, Math.abs(v - curve)) * (1 - smoothstep(0.72, 1.0, au))
        const bodyR = Math.hypot(u / 0.095, (v - 0.02) / 0.2)
        const body = smoothstep(1.0, 0.35, bodyR)
        alpha = clamp01(wing * 1.12 + body * 0.95)
      } else if (kind === 'leaf') {
        const c = Math.cos(0.55)
        const s = Math.sin(0.55)
        const rx = u * c + v * s
        const ry = -u * s + v * c
        const q = (rx / 0.31) ** 2 + (ry / 0.62) ** 2
        const shape = smoothstep(1.04, 0.76, q)
        const vein = 1 - 0.55 * Math.exp(-((rx / 0.045) ** 2))
        alpha = shape * vein * 0.96
        brightness = 0.86 + 0.14 * smoothstep(-0.5, 0.5, ry)
      } else if (kind === 'snow') {
        alpha = Math.pow(clamp01(1 - r), 2.2) * 1.3
      }
      put(x, y, alpha, brightness)
    }
  }
  return { width, height, data }
}

// ---------------------------------------------------------------------------
// SceneryFx — stateful Babylon binding
// ---------------------------------------------------------------------------

export interface SceneryFxCamera {
  x: number
  y: number
  z: number
  /** Camera forward direction in world space. */
  fx: number
  fy: number
  fz: number
}

export interface SceneryFxGroupSnapshot {
  budget: number
  meshes: number
  visible: number
}

export type SceneryFxProbe = [number, number, number] | null

/** Running animation accumulators (wind-driven): exposed so e2e can prove wind changes the swirl rate. */
export interface SceneryFxMotionSnapshot {
  cloudAngle: number
  mistAngle: number
  leafSwirl: number
  snowAngle: number
}

export interface SceneryFxSnapshot {
  version: 1
  enabled: boolean
  active: boolean
  quality: SceneryFxQuality
  tier: SceneryFxQuality
  density: number
  source: SceneryFxConfigSource
  altitudeM: number
  target: SceneryFxTarget | null
  groups: Record<SceneryFxGroupName, SceneryFxGroupSnapshot>
  meshCount: number
  visibleMeshCount: number
  vertexCount: number
  materialCount: number
  textureCount: number
  applyCount: number
  tickCount: number
  timeSec: number
  avgTickMs: number
  maxTickMs: number
  /** First visible mesh position per group — cheap proof that wind/time animation moves them. */
  probes: Record<SceneryFxGroupName, SceneryFxProbe>
  /** Running animation accumulators: wind/time-driven phase (radians); e2e compares their rate. */
  motion: SceneryFxMotionSnapshot
  config: SceneryFxConfig
}

interface CloudPuffItem { mesh: Mesh; angle: number; radius: number; yOff: number; opacity: number; bobPhase: number }
interface MistItem { mesh: Mesh; angle: number; radius: number; yOff: number; opacity: number; bobPhase: number }
interface ShaftItem { mesh: Mesh; angleOffsetDeg: number; dist: number; height: number; phase: number; opacity: number }
interface BirdItem { mesh: Mesh; phase: number; orbitR: number; orbitSpeed: number; flapPhase: number; flapSpeed: number; bobAmp: number }
interface LeafItem { mesh: Mesh; angle: number; radius: number; height: number; topHeight: number; fallSpeed: number; swirlSpeed: number; spin: number; phase: number; opacity: number }
interface SnowItem { mesh: Mesh; angle: number; radius: number; height: number; topHeight: number; fallSpeed: number; phase: number; opacity: number }

const TAU = Math.PI * 2

export class SceneryFx {
  readonly scene: Scene
  readonly config: SceneryFxConfig
  readonly budget: SceneryFxBudget

  private readonly allMeshes: Mesh[] = []
  private readonly materials: StandardMaterial[] = []
  private readonly textures: RawTexture[] = []

  private readonly cloudDeck: Mesh[] = []
  private readonly cloudPuffItems: CloudPuffItem[] = []
  private readonly mistItems: MistItem[] = []
  private readonly shaftItems: ShaftItem[] = []
  private readonly birdItems: BirdItem[] = []
  private readonly leafItems: LeafItem[] = []
  private readonly snowItems: SnowItem[] = []
  private sunGlowMesh: Mesh | null = null

  private cloudDeckMat!: StandardMaterial
  private cloudPuffMatA!: StandardMaterial
  private cloudPuffMatB!: StandardMaterial
  private mistMat!: StandardMaterial
  private sunGlowMat!: StandardMaterial
  private shaftMat!: StandardMaterial
  private birdMat!: StandardMaterial
  private leafMat!: StandardMaterial
  private snowMat!: StandardMaterial

  private lastView: TimeWeatherView | null = null
  private target: SceneryFxTarget | null = null
  private disposed = false

  private timeSec = 0
  private cloudAngle = 0
  private mistAngle = 0
  private leafSwirl = 0
  private snowAngle = 0
  private flockCenter: { x: number; y: number; z: number } | null = null

  private applyCount = 0
  private tickCount = 0
  private tickMsTotal = 0
  private tickMsMax = 0

  constructor(scene: Scene, config: SceneryFxConfig) {
    this.scene = scene
    this.config = {
      ...config,
      density: clampNumber(finiteOr(config.density, 1), SCENERY_FX_DENSITY_MIN, SCENERY_FX_DENSITY_MAX),
    }
    this.budget = scaledSceneryFxBudget(this.config.quality, this.config.density)
    this.buildMaterials()
    this.buildMeshes()
  }

  // ---- construction --------------------------------------------------------

  private makeTexture(kind: SceneryFxTextureKind): RawTexture {
    const t = buildSceneryFxTextureData(kind)
    const tex = RawTexture.CreateRGBATexture(t.data, t.width, t.height, this.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE)
    tex.name = 'scenery-fx-tex:' + kind
    tex.hasAlpha = true
    tex.wrapU = Texture.CLAMP_ADDRESSMODE
    tex.wrapV = Texture.CLAMP_ADDRESSMODE
    this.textures.push(tex)
    return tex
  }

  private makeMaterial(name: string, tex: RawTexture, additive = false): StandardMaterial {
    const mat = new StandardMaterial('scenery-fx-mat:' + name, this.scene)
    mat.diffuseColor = new Color3(0, 0, 0)
    mat.specularColor = new Color3(0, 0, 0)
    mat.emissiveColor = new Color3(1, 1, 1)
    mat.diffuseTexture = tex
    mat.emissiveTexture = tex
    mat.useAlphaFromDiffuseTexture = true
    mat.disableLighting = true
    mat.backFaceCulling = false
    mat.disableDepthWrite = true
    mat.fogEnabled = false
    mat.alpha = 1
    mat.alphaMode = additive ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE
    this.materials.push(mat)
    return mat
  }

  private buildMaterials(): void {
    const cloudDeckTex = this.makeTexture('cloudDeck')
    const cloudPuffTexA = this.makeTexture('cloudPuffA')
    const cloudPuffTexB = this.makeTexture('cloudPuffB')
    const mistTex = this.makeTexture('mist')
    const sunGlowTex = this.makeTexture('sunGlow')
    const shaftTex = this.makeTexture('shaft')
    const birdTex = this.makeTexture('bird')
    const leafTex = this.makeTexture('leaf')
    const snowTex = this.makeTexture('snow')

    this.cloudDeckMat = this.makeMaterial('cloudDeck', cloudDeckTex)
    this.cloudPuffMatA = this.makeMaterial('cloudPuffA', cloudPuffTexA)
    this.cloudPuffMatB = this.makeMaterial('cloudPuffB', cloudPuffTexB)
    this.mistMat = this.makeMaterial('mist', mistTex)
    this.sunGlowMat = this.makeMaterial('sunGlow', sunGlowTex, true)
    this.shaftMat = this.makeMaterial('shaft', shaftTex, true)
    this.birdMat = this.makeMaterial('bird', birdTex)
    this.leafMat = this.makeMaterial('leaf', leafTex)
    this.snowMat = this.makeMaterial('snow', snowTex)
  }

  private mark(mesh: Mesh, group: SceneryFxGroupName): Mesh {
    mesh.isPickable = false
    mesh.receiveShadows = false
    mesh.alwaysSelectAsActiveMesh = true
    mesh.metadata = { sceneryFx: true, group }
    mesh.setEnabled(false)
    this.allMeshes.push(mesh)
    return mesh
  }

  private buildMeshes(): void {
    const b = this.budget

    // Cloud-deck discs (horizontal layers at fixed world altitude, recentred on the camera).
    for (let i = 0; i < b.cloudDeckLayers; i++) {
      const radius = SCENERY_FX_DECK_RADIUS_M * (i === 0 ? 1 : 0.78)
      const disc = CreateDisc('scenery-fx:cloud-deck:' + i, { radius, tessellation: 30, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      disc.rotation.x = Math.PI / 2
      disc.material = this.cloudDeckMat
      this.cloudDeck.push(this.mark(disc, 'cloudDeck'))
    }

    // Drifting cloud billows just above the deck.
    for (let i = 0; i < b.cloudPuffs; i++) {
      const h = (salt: number): number => hashFor(i, salt)
      const angle = (i / Math.max(1, b.cloudPuffs)) * TAU + (h(1) - 0.5) * 0.5
      const radius = 190 + h(2) * 520
      const yOff = 10 + h(3) * 78
      const size = 170 + h(4) * 190
      const mesh = CreatePlane('scenery-fx:cloud-puff:' + i, { width: size, height: size * (0.42 + h(7) * 0.2), sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = i % 2 === 0 ? this.cloudPuffMatA : this.cloudPuffMatB
      this.cloudPuffItems.push({ mesh: this.mark(mesh, 'cloudPuffs'), angle, radius, yOff, opacity: 0.55 + h(5) * 0.35, bobPhase: h(6) * TAU })
    }

    // Near-camera mist banks.
    for (let i = 0; i < b.mistPuffs; i++) {
      const h = (salt: number): number => hashFor(i, salt + 11)
      const angle = (i / Math.max(1, b.mistPuffs)) * TAU + (h(1) - 0.5) * 0.9
      const radius = 8 + h(2) * 26
      const yOff = 0.4 + h(3) * 4.2
      const size = 9 + h(4) * 14
      const mesh = CreatePlane('scenery-fx:mist:' + i, { width: size, height: size * 0.8, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = this.mistMat
      this.mistItems.push({ mesh: this.mark(mesh, 'mist'), angle, radius, yOff, opacity: 0.5 + h(5) * 0.4, bobPhase: h(6) * TAU })
    }

    // Sun glow billboard.
    for (let i = 0; i < b.sunGlow; i++) {
      const mesh = CreatePlane('scenery-fx:sun-glow', { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = this.sunGlowMat
      this.sunGlowMesh = this.mark(mesh, 'sunGlow')
    }

    // Low-sun light shafts: tall vertical additive planes sunk into the ground in the sun direction.
    for (let i = 0; i < b.lightShafts; i++) {
      const h = (salt: number): number => hashFor(i, salt + 23)
      const angleOffsetDeg = ((i + 0.5) / Math.max(1, b.lightShafts) - 0.5) * 62 + (h(1) - 0.5) * 10
      const dist = 28 + h(2) * 56
      const height = 34 + h(3) * 46
      const width = 2.4 + h(4) * 2.6
      const mesh = CreatePlane('scenery-fx:light-shaft:' + i, { width, height }, this.scene)
      mesh.material = this.shaftMat
      this.shaftItems.push({ mesh: this.mark(mesh, 'lightShafts'), angleOffsetDeg, dist, height, phase: h(5) * TAU, opacity: 0.45 + h(6) * 0.4 })
    }

    // Birds: a loose flock circling ahead of the camera.
    for (let i = 0; i < b.birds; i++) {
      const h = (salt: number): number => hashFor(i, salt + 37)
      const size = 1.0 + h(6) * 1.2
      const mesh = CreatePlane('scenery-fx:bird:' + i, { width: size, height: size * 0.62, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = this.birdMat
      this.birdItems.push({
        mesh: this.mark(mesh, 'birds'),
        phase: (i / Math.max(1, b.birds)) * TAU * 2 + h(1) * TAU,
        orbitR: 4 + h(2) * 15,
        orbitSpeed: 0.16 + h(3) * 0.22,
        flapPhase: h(4) * TAU,
        flapSpeed: 0.8 + h(5) * 0.5,
        bobAmp: 0.4 + h(7) * 1.1,
      })
    }

    // Leaves / petals drifting around the player.
    for (let i = 0; i < b.leaves; i++) {
      const h = (salt: number): number => hashFor(i, salt + 53)
      const size = 0.16 + h(9) * 0.2
      const mesh = CreatePlane('scenery-fx:leaf:' + i, { width: size, height: size, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = this.leafMat
      const height = 0.3 + h(3) * 8
      this.leafItems.push({
        mesh: this.mark(mesh, 'leaves'),
        angle: h(1) * TAU,
        radius: 3.5 + h(2) * 16,
        height,
        topHeight: height + 4 + h(4) * 4,
        fallSpeed: 0.35 + h(5) * 0.55,
        swirlSpeed: 0.45 + h(6) * 0.9,
        spin: 2.5 + h(7) * 4,
        phase: h(8) * TAU,
        opacity: 0.7 + h(10) * 0.3,
      })
    }

    // Snow flurries around the camera.
    for (let i = 0; i < b.snowflakes; i++) {
      const h = (salt: number): number => hashFor(i, salt + 71)
      const size = 0.05 + h(7) * 0.085
      const mesh = CreatePlane('scenery-fx:snow:' + i, { width: size, height: size, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
      mesh.material = this.snowMat
      const height = h(3) * 9
      this.snowItems.push({
        mesh: this.mark(mesh, 'snowflakes'),
        angle: h(1) * TAU,
        radius: 1.6 + h(2) * 12,
        height,
        topHeight: 8 + h(4) * 3,
        fallSpeed: 0.8 + h(5) * 1.2,
        phase: h(6) * TAU,
        opacity: 0.7 + h(8) * 0.3,
      })
    }
  }

  // ---- target application --------------------------------------------------

  private applyTarget(target: SceneryFxTarget): void {
    this.target = target

    this.cloudDeckMat.emissiveColor.set(target.cloudColor[0], target.cloudColor[1], target.cloudColor[2])
    this.cloudPuffMatA.emissiveColor.set(target.cloudColor[0], target.cloudColor[1], target.cloudColor[2])
    this.cloudPuffMatB.emissiveColor.set(target.cloudColor[0], target.cloudColor[1], target.cloudColor[2])
    this.mistMat.emissiveColor.set(target.mistColor[0], target.mistColor[1], target.mistColor[2])
    this.sunGlowMat.emissiveColor.set(target.sunColor[0], target.sunColor[1], target.sunColor[2])
    this.shaftMat.emissiveColor.set(target.sunColor[0], target.sunColor[1], target.sunColor[2])
    this.birdMat.emissiveColor.set(target.birdColor[0], target.birdColor[1], target.birdColor[2])
    this.leafMat.emissiveColor.set(target.leafColor[0], target.leafColor[1], target.leafColor[2])
    this.snowMat.emissiveColor.set(target.snowColor[0], target.snowColor[1], target.snowColor[2])

    const cloudOn = target.cloudSea >= 0.015
    for (let i = 0; i < this.cloudDeck.length; i++) {
      const m = this.cloudDeck[i]
      m.setEnabled(cloudOn)
      if (cloudOn) m.visibility = clamp01(target.cloudSea * (i === 0 ? 0.85 : 0.68))
    }
    for (const it of this.cloudPuffItems) {
      it.mesh.setEnabled(cloudOn)
      if (cloudOn) it.mesh.visibility = clamp01(target.cloudSea * it.opacity)
    }

    const mistOn = target.mist >= 0.02
    for (const it of this.mistItems) {
      it.mesh.setEnabled(mistOn)
      if (mistOn) it.mesh.visibility = clamp01(target.mist * it.opacity)
    }

    const glowOn = target.sunGlow >= 0.02 && this.sunGlowMesh != null
    if (this.sunGlowMesh) {
      this.sunGlowMesh.setEnabled(glowOn)
      if (glowOn) this.sunGlowMesh.visibility = clamp01(target.sunGlow)
    }

    const shaftOn = target.lightShafts >= 0.03
    for (const it of this.shaftItems) {
      it.mesh.setEnabled(shaftOn)
      if (shaftOn) it.mesh.visibility = clamp01(target.lightShafts * it.opacity * 0.45)
    }

    const birdsOn = target.birds >= 0.05
    for (const it of this.birdItems) {
      it.mesh.setEnabled(birdsOn)
      if (birdsOn) it.mesh.visibility = clamp01(target.birds)
    }

    const leavesOn = target.leaves >= 0.03
    for (const it of this.leafItems) {
      it.mesh.setEnabled(leavesOn)
      if (leavesOn) it.mesh.visibility = clamp01(target.leaves * it.opacity)
    }

    const snowOn = target.snow >= 0.04
    for (const it of this.snowItems) {
      it.mesh.setEnabled(snowOn)
      if (snowOn) it.mesh.visibility = clamp01(target.snow * it.opacity)
    }
  }

  /**
   * Apply a timeWeather read model + altitude (metres). Idempotent; cheap. Called from
   * app.syncWeatherVisual() (i.e. on every timeWeather fixed tick and every scripted
   * setTime/setWeather command). Returns the computed target.
   */
  apply(view: TimeWeatherView, altitudeM: number): SceneryFxTarget {
    if (this.disposed) throw new Error('SceneryFx.apply(): already disposed')
    this.lastView = view
    const target = mapSceneryFxState(view, altitudeM)
    this.applyTarget(target)
    this.applyCount += 1
    return target
  }

  private updateFlock(cam: SceneryFxCamera, fx: number, fz: number): void {
    let seed = false
    const c = this.flockCenter
    if (!c) seed = true
    else {
      const dx = c.x - cam.x
      const dy = c.y - cam.y
      const dz = c.z - cam.z
      if (Math.hypot(dx, dy, dz) > SCENERY_FX_FLOCK_MAX_DIST_M || dx * fx + dz * fz < -20) seed = true
    }
    if (seed) {
      this.flockCenter = {
        x: cam.x + fx * SCENERY_FX_FLOCK_AHEAD_M,
        y: cam.y + SCENERY_FX_FLOCK_UP_M,
        z: cam.z + fz * SCENERY_FX_FLOCK_AHEAD_M,
      }
    }
  }

  /**
   * Per-rendered-frame animation tick: drift / fall / flap / sun placement. Uses the last
   * applied timeWeather target; re-derives the target if the live altitude moved (>0.4 m)
   * so teleport / climbing updates the cloud-sea gate even between timeWeather ticks.
   * Never allocates per mesh and skips disabled groups.
   */
  tick(dt: number, camera: SceneryFxCamera, altitudeM?: number): void {
    if (this.disposed || !this.lastView || !this.target) return
    const started = nowMs()
    const step = clampNumber(finiteOr(dt, 0), 0, 0.25)
    this.timeSec += step

    if (typeof altitudeM === 'number' && Number.isFinite(altitudeM) && Math.abs(altitudeM - this.target.altitudeM) > 0.4) {
      this.applyTarget(mapSceneryFxState(this.lastView, altitudeM))
    }
    const target = this.target
    const t = this.timeSec
    const wind = target.wind
    const altitude = target.altitudeM
    const cam = camera
    const fwdLen = Math.hypot(cam.fx, cam.fz)
    const fx = fwdLen > 1e-4 ? cam.fx / fwdLen : 0
    const fz = fwdLen > 1e-4 ? cam.fz / fwdLen : 1

    // ---- cloud sea: rotating deck discs + drifting billows -----------------
    if (target.cloudSea > 0.015) {
      this.cloudAngle += step * (0.004 + 0.022 * wind)
      for (let i = 0; i < this.cloudDeck.length; i++) {
        const m = this.cloudDeck[i]
        if (!m.isEnabled()) continue
        m.position.set(cam.x, SCENERY_FX_DECK_ALT_M + i * SCENERY_FX_DECK_LAYER_GAP_M, cam.z)
        m.rotation.y = this.cloudAngle * (i === 0 ? 1 : -0.7) + i * 0.7
      }
      for (const it of this.cloudPuffItems) {
        if (!it.mesh.isEnabled()) continue
        const a = it.angle + this.cloudAngle * 1.15
        const r = it.radius * (1 + 0.05 * Math.sin(t * 0.05 + it.bobPhase))
        const y = SCENERY_FX_DECK_ALT_M + it.yOff + Math.sin(t * 0.09 + it.bobPhase) * 5
        it.mesh.position.set(cam.x + Math.sin(a) * r, y, cam.z + Math.cos(a) * r)
      }
    }

    // ---- mist banks around the player --------------------------------------
    if (target.mist > 0.02) {
      this.mistAngle += step * (0.02 + 0.1 * wind)
      for (const it of this.mistItems) {
        if (!it.mesh.isEnabled()) continue
        const a = it.angle + this.mistAngle
        const r = it.radius * (1 + 0.12 * Math.sin(t * 0.2 + it.bobPhase))
        it.mesh.position.set(
          cam.x + Math.sin(a) * r,
          altitude + it.yOff + Math.sin(t * 0.28 + it.bobPhase) * 0.5,
          cam.z + Math.cos(a) * r,
        )
      }
    }

    // ---- sun glow billboard at the true solar direction --------------------
    if (this.sunGlowMesh && this.sunGlowMesh.isEnabled()) {
      const el = (target.sunElevationDeg * Math.PI) / 180
      const az = (target.sunAzimuthDeg * Math.PI) / 180
      const dx = Math.cos(el) * Math.sin(az)
      const dy = Math.sin(el)
      const dz = Math.cos(el) * Math.cos(az)
      this.sunGlowMesh.position.set(
        cam.x + dx * SCENERY_FX_SUN_GLOW_DIST_M,
        cam.y + dy * SCENERY_FX_SUN_GLOW_DIST_M,
        cam.z + dz * SCENERY_FX_SUN_GLOW_DIST_M,
      )
      const lowSunBand = clamp01(1 - Math.abs(target.sunElevationDeg - 6) / 14)
      const glowSize = 170 + 110 * lowSunBand
      this.sunGlowMesh.scaling.set(glowSize, glowSize, 1)
    }

    // ---- low-sun light shafts ----------------------------------------------
    if (target.lightShafts > 0.03) {
      const az0 = (target.sunAzimuthDeg * Math.PI) / 180
      for (const it of this.shaftItems) {
        if (!it.mesh.isEnabled()) continue
        const az = az0 + (it.angleOffsetDeg * Math.PI) / 180
        const dist = it.dist + Math.sin(t * 0.11 + it.phase) * 3
        const sway = Math.sin(t * 0.2 + it.phase) * 1.1
        const x = cam.x + Math.sin(az) * dist + sway
        const z = cam.z + Math.cos(az) * dist
        it.mesh.position.set(x, altitude + it.height * 0.5 + 1.2, z)
        it.mesh.rotation.y = Math.atan2(cam.x - x, cam.z - z)
        it.mesh.scaling.x = 1 + 0.18 * Math.sin(t * 0.33 + it.phase)
      }
    }

    // ---- birds: loose circling flock ahead of the camera -------------------
    if (target.birds >= 0.05 && this.birdItems.length > 0) {
      this.updateFlock(cam, fx, fz)
      const c = this.flockCenter as { x: number; y: number; z: number }
      for (const it of this.birdItems) {
        if (!it.mesh.isEnabled()) continue
        const a = it.phase + t * it.orbitSpeed
        const x = c.x + Math.cos(a) * it.orbitR
        const z = c.z + Math.sin(a) * it.orbitR * 0.78
        const y = c.y + Math.sin(a * 1.7 + it.phase) * (it.orbitR * 0.28) + Math.sin(t * 0.7 + it.phase) * it.bobAmp
        it.mesh.position.set(x, y, z)
        const flap = 0.55 + 0.45 * Math.abs(Math.sin(t * 3.6 * it.flapSpeed + it.flapPhase))
        it.mesh.scaling.y = flap
        it.mesh.scaling.x = 0.85 + 0.15 * flap
      }
    }

    // ---- leaves / petals: wind swirl + flutter + fall ----------------------
    if (target.leaves >= 0.03) {
      this.leafSwirl += step * (0.4 + 1.4 * wind)
      for (const it of this.leafItems) {
        if (!it.mesh.isEnabled()) continue
        it.height -= step * it.fallSpeed * (0.4 + 1.6 * wind)
        if (it.height < -2.2) it.height = it.topHeight
        const a = it.angle + this.leafSwirl * it.swirlSpeed
        const r = it.radius * (1 + 0.18 * Math.sin(t * 0.65 + it.phase))
        it.mesh.position.set(
          cam.x + Math.sin(a) * r,
          altitude + it.height + Math.sin(t * 1.3 + it.phase) * 0.3,
          cam.z + Math.cos(a) * r,
        )
        const flutter = 0.3 + 0.7 * Math.abs(Math.sin(t * it.spin + it.phase))
        it.mesh.scaling.set(flutter, 0.65 + 0.35 * flutter, 1)
      }
    }

    // ---- snow flurries -----------------------------------------------------
    if (target.snow >= 0.04) {
      this.snowAngle += step * (0.18 + 0.38 * wind)
      for (const it of this.snowItems) {
        if (!it.mesh.isEnabled()) continue
        it.height -= step * it.fallSpeed
        if (it.height < -2.5) it.height = it.topHeight
        const a = it.angle + this.snowAngle + Math.sin(t * 0.5 + it.phase) * 0.25
        const r = it.radius
        it.mesh.position.set(
          cam.x + Math.sin(a) * r + Math.sin(t * 1.2 + it.phase) * 0.35,
          cam.y + it.height,
          cam.z + Math.cos(a) * r,
        )
        it.mesh.scaling.x = 0.8 + 0.2 * Math.sin(t * 2.1 + it.phase)
      }
    }

    this.tickCount += 1
    const elapsed = nowMs() - started
    this.tickMsTotal += elapsed
    if (elapsed > this.tickMsMax) this.tickMsMax = elapsed
  }

  // ---- diagnostics ---------------------------------------------------------

  snapshot(): SceneryFxSnapshot {
    const groupMeshes: Record<SceneryFxGroupName, Mesh[]> = {
      cloudDeck: this.cloudDeck,
      cloudPuffs: this.cloudPuffItems.map((it) => it.mesh),
      mist: this.mistItems.map((it) => it.mesh),
      sunGlow: this.sunGlowMesh ? [this.sunGlowMesh] : [],
      lightShafts: this.shaftItems.map((it) => it.mesh),
      birds: this.birdItems.map((it) => it.mesh),
      leaves: this.leafItems.map((it) => it.mesh),
      snowflakes: this.snowItems.map((it) => it.mesh),
    }
    const groups = {} as Record<SceneryFxGroupName, SceneryFxGroupSnapshot>
    const probes = {} as Record<SceneryFxGroupName, SceneryFxProbe>
    let visibleMeshCount = 0
    for (const name of SCENERY_FX_GROUP_NAMES) {
      const meshes = groupMeshes[name]
      let visible = 0
      let probe: SceneryFxProbe = null
      for (const m of meshes) {
        if (!m.isEnabled()) continue
        visible += 1
        if (!probe && m.visibility > 0.02) probe = [round3(m.position.x), round3(m.position.y), round3(m.position.z)]
      }
      visibleMeshCount += visible
      groups[name] = { budget: this.budget[GROUP_BUDGET_KEY[name]], meshes: meshes.length, visible }
      probes[name] = probe
    }
    let vertexCount = 0
    for (const m of this.allMeshes) vertexCount += m.getTotalVertices()
    return {
      version: 1,
      enabled: this.config.enabled,
      active: !this.disposed,
      quality: this.config.quality,
      tier: this.config.rendererTier,
      density: this.config.density,
      source: this.config.source,
      altitudeM: round3(this.target ? this.target.altitudeM : 0),
      target: this.target ? roundTarget(this.target) : null,
      groups,
      meshCount: this.allMeshes.length,
      visibleMeshCount,
      vertexCount,
      materialCount: this.materials.length,
      textureCount: this.textures.length,
      applyCount: this.applyCount,
      tickCount: this.tickCount,
      timeSec: round3(this.timeSec),
      avgTickMs: this.tickCount > 0 ? round4(this.tickMsTotal / this.tickCount) : 0,
      maxTickMs: round4(this.tickMsMax),
      probes,
      motion: { cloudAngle: round4(this.cloudAngle), mistAngle: round4(this.mistAngle), leafSwirl: round4(this.leafSwirl), snowAngle: round4(this.snowAngle) },
      config: { ...this.config },
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const m of this.allMeshes) {
      try { m.dispose(false, false) } catch { /* best effort */ }
    }
    for (const mat of this.materials) {
      try { mat.dispose(false, false) } catch { /* best effort */ }
    }
    for (const tex of this.textures) {
      try { tex.dispose() } catch { /* best effort */ }
    }
    this.allMeshes.length = 0
    this.materials.length = 0
    this.textures.length = 0
    this.cloudDeck.length = 0
    this.cloudPuffItems.length = 0
    this.mistItems.length = 0
    this.shaftItems.length = 0
    this.birdItems.length = 0
    this.leafItems.length = 0
    this.snowItems.length = 0
    this.sunGlowMesh = null
    this.target = null
    this.lastView = null
    this.flockCenter = null
  }
}

/** Snapshot shape for "FX configured but not active" (disabled by tier/query/API). */
export function disabledSceneryFxSnapshot(config: SceneryFxConfig, altitudeM = 0): SceneryFxSnapshot {
  const budget = scaledSceneryFxBudget(config.quality, config.density)
  const groups = {} as Record<SceneryFxGroupName, SceneryFxGroupSnapshot>
  const probes = {} as Record<SceneryFxGroupName, SceneryFxProbe>
  for (const name of SCENERY_FX_GROUP_NAMES) {
    groups[name] = { budget: budget[GROUP_BUDGET_KEY[name]], meshes: 0, visible: 0 }
    probes[name] = null
  }
  return {
    version: 1,
    enabled: false,
    active: false,
    quality: config.quality,
    tier: config.rendererTier,
    density: config.density,
    source: config.source,
    altitudeM: round3(finiteOr(altitudeM, 0)),
    target: null,
    groups,
    meshCount: 0,
    visibleMeshCount: 0,
    vertexCount: 0,
    materialCount: 0,
    textureCount: 0,
    applyCount: 0,
    tickCount: 0,
    timeSec: 0,
    avgTickMs: 0,
    maxTickMs: 0,
    probes,
    motion: { cloudAngle: 0, mistAngle: 0, leafSwirl: 0, snowAngle: 0 },
    config: { ...config },
  }
}


/** Create the Babylon scenery FX binding for a resolved config. */
export function createSceneryFx(scene: Scene, config: SceneryFxConfig): SceneryFx {
  return new SceneryFx(scene, config)
}
