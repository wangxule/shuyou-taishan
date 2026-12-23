/**
 * C weather visual (task-67) — timeWeather view → Babylon scene.
 *
 * Applies the pure read model from world/timeWeather.ts onto the lighting the
 * zone loader already installed (no world/geometry changes):
 *   - DirectionalLight  (street-sun / stairs-sun): direction, intensity, diffuse
 *   - HemisphericLight  (street-sky-fill / stairs-sky-fill): intensity, diffuse, groundColor
 *   - scene.clearColor (sky), scene.ambientColor
 *   - scene fog (FOGMODE_EXP2): colour + density derived from view.ambient.visibilityM
 *   - optional wetness: PBR/Standard albedo darkening + PBR roughness reduction
 *
 * Art direction — "do not change the existing look":
 *   The mapping is RELATIVE to the lights the zone loader installed. For the
 *   reference view (spring day 0, 08:00, clear — the app's default start) every
 *   target equals the captured baseline, so the default first frame is unchanged.
 *   Away from the reference the ambient ratios from timeWeather drive the
 *   lights / sky / fog.
 *
 *   Raw solar elevation (12.6° at the reference) would aim the fixed legacy
 *   light almost along the horizon and darken the default ground ~3.6x. The
 *   light elevation is therefore art-directed: visualSunElevationDeg() maps
 *   0..90° solar elevation to 16..78° with an exponential curve that lands at
 *   ~50° for the reference (the legacy light sits at ~54°), while the azimuth
 *   is the real solar azimuth. This keeps the default look close to the old
 *   fixed sun while making the sun visibly move with the clock.
 *
 * Pure mapping helpers (mapTimeWeatherToVisual, visualSunElevationDeg,
 * sunLightDirection, ...) are exported for unit tests; the WeatherVisual class
 * is the stateful scene binding (works with a real Scene or NullEngine).
 */
import { Color4 } from '@babylonjs/core/Maths/math.color.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { Scene } from '@babylonjs/core/scene.js'
import type { Material } from '@babylonjs/core/Materials/material.js'
import {
  createTimeWeather,
  getTimeWeatherView,
  type SunPhase,
  type TimeWeatherView,
  type WeatherId,
} from '../world/timeWeather.ts'

// ---------------------------------------------------------------------------
// Constants (art direction)
// ---------------------------------------------------------------------------

/** Hours of the reference view (spring day 0, clear) = the app's default start. */
export const WEATHER_VISUAL_REFERENCE_HOUR = 8

/** Art-directed light elevation curve: 16° at the horizon → 78° at the zenith. */
export const VISUAL_SUN_ELEVATION_MIN_DEG = 16
export const VISUAL_SUN_ELEVATION_GAIN_DEG = 62
export const VISUAL_SUN_ELEVATION_SCALE_DEG = 16
export const VISUAL_SUN_ELEVATION_MAX_DEG = 78

/**
 * EXP2 fog: fogCoeff = exp(-(distance * density)^2). K=1.732 puts the 95%-fog
 * point at view.ambient.visibilityM (exp(-3) ≈ 0.05).
 */
export const FOG_VISIBILITY_K = 1.732
export const SCENE_FOG_MIN_DENSITY = 0.0002
export const SCENE_FOG_MAX_DENSITY = 0.012

/** Wetness art: albedo × (1 - 0.18·w), PBR roughness × (1 - 0.45·w). */
export const WETNESS_ALBEDO_DARKEN = 0.18
export const WETNESS_ROUGHNESS_REDUCTION = 0.45

// ---------------------------------------------------------------------------
// Night lighting (user feedback 2026-12-20: night was too dark to see)
// ---------------------------------------------------------------------------

/** Moonlight directional intensity as a fraction of the baseline sun intensity at clear full moon. */
export const MOON_INTENSITY_RATIO = 0.55
/** Cool blue-white moonlight colour. */
export const MOON_COLOR: RgbTuple = [0.64, 0.78, 1]
/** How much weather lets the moon through (art-directed; clear = 1). */
export const MOON_WEATHER_VISIBILITY: Readonly<Record<WeatherId, number>> = {
  clear: 1,
  cloud: 0.55,
  fog: 0.32,
  rain: 0.42,
  afterrain: 0.75,
  snow: 0.5,
}
/** Night hemisphere-light floor relative to the reference ambient intensity at full moon. */
export const NIGHT_HEMI_FLOOR_RATIO = 0.5
/** Minimum ambient-colour tint at full moon (multiplies the captured baseline; cool blue). */
export const NIGHT_AMBIENT_TINT_FLOOR: RgbTuple = [0.55, 0.62, 0.8]
/** Minimum sky / clear-colour tint at full moon (keeps the night sky readable instead of black). */
export const NIGHT_SKY_TINT_FLOOR: RgbTuple = [0.16, 0.22, 0.36]
/** Lunar elevation at which the moon becomes visibly useful (smoothstep 0 -> 1 over 0..12 deg). */
export const MOON_VISIBLE_ELEVATION_MAX_DEG = 12

export const DEFAULT_SUN_LIGHT_NAMES = ['street-sun', 'stairs-sun'] as const
export const DEFAULT_HEMI_LIGHT_NAMES = ['street-sky-fill', 'stairs-sky-fill'] as const

export type RgbTuple = [number, number, number]
export type RgbaTuple = [number, number, number, number]

// ---------------------------------------------------------------------------
// Small math helpers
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

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

function roundRgb(tuple: RgbTuple): RgbTuple {
  return [round4(tuple[0]), round4(tuple[1]), round4(tuple[2])]
}

function clampRgb(tuple: RgbTuple): RgbTuple {
  return [clamp01(tuple[0]), clamp01(tuple[1]), clamp01(tuple[2])]
}

function color3Tuple(color: { r: number; g: number; b: number }): RgbTuple {
  return [color.r, color.g, color.b]
}

function color4Tuple(color: { r: number; g: number; b: number; a: number }): RgbaTuple {
  return [color.r, color.g, color.b, color.a]
}

function vector3Tuple(vector: { x: number; y: number; z: number }): RgbTuple {
  return [vector.x, vector.y, vector.z]
}

function normalizeVec(tuple: RgbTuple): RgbTuple {
  const length = Math.sqrt(tuple[0] * tuple[0] + tuple[1] * tuple[1] + tuple[2] * tuple[2])
  if (!(length > 1e-9)) return [0, -1, 0]
  return [tuple[0] / length, tuple[1] / length, tuple[2] / length]
}

// ---------------------------------------------------------------------------
// Reference view (spring day 0 08:00 clear) — used to normalise the baseline
// ---------------------------------------------------------------------------

/** Smoothstep in plain numbers (clamped 0..1). */
function smoothstepNumber(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/** 0 at/below the horizon -> 1 from 12 deg lunar elevation (smoothstep). */
export function moonVisibilityFromElevation(elevationDeg: number): number {
  return smoothstepNumber(0, MOON_VISIBLE_ELEVATION_MAX_DEG, finiteOr(elevationDeg, 0))
}

/** 0..1 combined moon strength: sun-down factor x lunar altitude x weather transparency. */
export function moonAmountForView(view: TimeWeatherView): number {
  const moon = view.moon
  if (!moon) return 0
  const weather = clamp01(finiteOr(MOON_WEATHER_VISIBILITY[view.weather], 1))
  return clamp01(clamp01(moon.moonlight) * moonVisibilityFromElevation(moon.elevationDeg) * weather)
}


export interface WeatherVisualReference {
  sunIntensity: number
  ambientIntensity: number
  ambientColor: RgbTuple
  skyColor: RgbTuple
  sunColor: RgbTuple
  fogDensity: number
}

/** The ambient sample the baseline lighting was designed for. Pure and fixed. */
export const WEATHER_VISUAL_REFERENCE: WeatherVisualReference = (() => {
  const ambient = getTimeWeatherView(createTimeWeather({ day: 0, hour: WEATHER_VISUAL_REFERENCE_HOUR, weather: 'clear' })).ambient
  return {
    sunIntensity: ambient.sunIntensity,
    ambientIntensity: ambient.ambientIntensity,
    ambientColor: [ambient.ambientColor[0], ambient.ambientColor[1], ambient.ambientColor[2]],
    skyColor: [ambient.skyColor[0], ambient.skyColor[1], ambient.skyColor[2]],
    sunColor: [ambient.sunColor[0], ambient.sunColor[1], ambient.sunColor[2]],
    fogDensity: ambient.fogDensity,
  }
})()

// ---------------------------------------------------------------------------
// Pure mapping: TimeWeatherView → scene target values
// ---------------------------------------------------------------------------

export interface WeatherVisualBaseline {
  sunLight: string
  hemiLight: string
  sunIntensity: number
  sunColor: RgbTuple
  /** Normalised DirectionalLight.direction captured from the zone loader. */
  sunDirection: RgbTuple
  hemiIntensity: number
  hemiDiffuse: RgbTuple
  hemiGroundColor: RgbTuple
  clearColor: RgbaTuple
  sceneAmbientColor: RgbTuple
  fogMode: number
  fogDensity: number
  fogColor: RgbTuple
  fogStart: number
  fogEnd: number
  fogEnabled: boolean
}

export interface WeatherVisualTarget {
  weather: WeatherId
  phase: SunPhase
  clockText: string
  daylight: number
  /** Raw solar elevation (degrees, may be negative at night). */
  solarElevationDeg: number
  solarAzimuthDeg: number
  /** Effective light elevation used to aim the directional light (art sun by day, lunar elevation by night). */
  lightElevationDeg: number
  /** Effective DirectionalLight.direction in Babylon world space (unit vector, points down-range). */
  sunDirection: RgbTuple
  /** Effective directional light intensity written to the scene light: solar by day, moonlight by night. */
  sunIntensity: number
  /** Effective directional light colour (sun by day, cool moon colour by night). */
  sunColor: RgbTuple
  /** Pure solar contribution (0 at night): sunIntensity is the effective light (sun or moon). */
  solarIntensity: number
  /** 0..1 combined moon strength: sun-down factor x lunar altitude x weather transparency. */
  moonAmount: number
  moonElevationDeg: number
  moonAzimuthDeg: number
  /** DirectionalLight.direction for the moon alone (Babylon world space, points down-range). */
  moonDirection: RgbTuple
  /** Moon contribution to the directional light (baseline sun intensity x ratio x moonAmount). */
  moonIntensity: number
  moonColor: RgbTuple
  /** Which body currently drives the directional light. */
  lightSource: WeatherLightSource
  /** Whether the night-lighting boost (moonlight + ambient floor) was applied for this mapping. */
  moonlightEnabled: boolean
  hemiIntensity: number
  hemiDiffuse: RgbTuple
  hemiGroundColor: RgbTuple
  sceneAmbientColor: RgbTuple
  clearColor: RgbaTuple
  fogMode: number
  fogDensity: number
  fogColor: RgbTuple
  /** 0..1 normalised fog strength derived from view.ambient.fogDensity. */
  fogAmount: number
  /** Heuristic visibility in metres from the timeWeather ambient sample. */
  visibilityM: number
  wetness: number
  snow: number
  /** 0..1 strength applied to material wetness (same as wetness). */
  wetnessStrength: number
}

/**
 * Art-directed lighting elevation for a raw solar elevation.
 * monotonic: 0° → 16°, 12.6° → ~49.8° (reference, close to the legacy ~54° light),
 * 37.2° → ~71.9° (noon), 90° → 78°.
 */
export function visualSunElevationDeg(solarElevationDeg: number): number {
  const elevation = Math.max(0, finiteOr(solarElevationDeg, 0))
  const mapped = VISUAL_SUN_ELEVATION_MIN_DEG + VISUAL_SUN_ELEVATION_GAIN_DEG * (1 - Math.exp(-elevation / VISUAL_SUN_ELEVATION_SCALE_DEG))
  return Math.min(VISUAL_SUN_ELEVATION_MAX_DEG, mapped)
}

/**
 * Direction a directional light travels for a sun at (elevation, azimuth).
 * Azimuth is the timeWeather compass convention (0=N, 90=E, 180=S) with
 * +x east, +y up, +z north; the returned vector is the negated sun direction
 * (ground → sun), i.e. directly usable as DirectionalLight.direction.
 */
export function sunLightDirection(elevationDeg: number, azimuthDeg: number): RgbTuple {
  const elevation = (finiteOr(elevationDeg, 0) * Math.PI) / 180
  const azimuth = (finiteOr(azimuthDeg, 0) * Math.PI) / 180
  const horizontal = Math.cos(elevation)
  const x = horizontal * Math.sin(azimuth)
  const y = Math.sin(elevation)
  const z = horizontal * Math.cos(azimuth)
  return normalizeVec([-x, -y, -z])
}

/** 0..1 fog strength from the timeWeather ambient fogDensity (0.02 clear .. 0.85 fog). */
export function mapFogAmount(viewFogDensity: number): number {
  const density = finiteOr(viewFogDensity, 0.02)
  return clamp01((density - 0.02) / (0.85 - 0.02))
}

/** EXP2 scene fog density from the visibility heuristic (1.73/visibilityM). */
export function mapSceneFogDensity(visibilityM: number): number {
  const visibility = Math.max(30, finiteOr(visibilityM, 6000))
  return clampNumber(FOG_VISIBILITY_K / visibility, SCENE_FOG_MIN_DENSITY, SCENE_FOG_MAX_DENSITY)
}

function channelRatio(current: RgbTuple, reference: RgbTuple): RgbTuple {
  return [
    reference[0] > 1e-6 ? current[0] / reference[0] : 1,
    reference[1] > 1e-6 ? current[1] / reference[1] : 1,
    reference[2] > 1e-6 ? current[2] / reference[2] : 1,
  ]
}

function scaleClamped(base: RgbTuple, ratio: RgbTuple): RgbTuple {
  return clampRgb([base[0] * ratio[0], base[1] * ratio[1], base[2] * ratio[2]])
}

export type WeatherLightSource = 'sun' | 'moon' | 'none'

export interface WeatherMapOptions {
  /** Enable the night moonlight + readable night ambient layer (default true). */
  moonlightEnabled?: boolean
}

/**
 * Pure mapping from the timeWeather read model + the scene baseline captured
 * by WeatherVisual to the exact values written to the scene.
 *
 * At the reference view (spring day 0, 08:00, clear) this reproduces the
 * baseline fields (intensities, colours, clear colour) and keeps the baseline
 * fog density; the light direction is within ~5° of the legacy baseline.
 *
 * Night (user feedback 2026-12-20): the same directional light becomes a cool
 * moon light (opposite-sun arc), the hemisphere light gets a night floor and
 * the ambient/sky tints get readable cool floors — all scaled by moonAmount so
 * noon, dawn and dusk stay as before. Passing { moonlightEnabled: false }
 * restores the old dark-night mapping (settings: 夜间月光 off).
 */
export function mapTimeWeatherToVisual(
  view: TimeWeatherView,
  baseline: WeatherVisualBaseline,
  options: WeatherMapOptions = {},
): WeatherVisualTarget {
  const ref = WEATHER_VISUAL_REFERENCE
  const ambient = view.ambient
  const refSunIntensity = Math.max(0, ref.sunIntensity)
  const refAmbient = Math.max(1e-6, ref.ambientIntensity)
  const sunRatio = refSunIntensity > 1e-6 ? clampNumber(ambient.sunIntensity / refSunIntensity, 0, 3) : 0
  const moonlightEnabled = options.moonlightEnabled !== false
  const moonAmount = moonlightEnabled ? moonAmountForView(view) : 0

  // Solar path (task-67): art-directed elevation + true azimuth, ambient ratios.
  const solarElevationDeg = view.sun.elevationDeg
  const solarLightElevationDeg = visualSunElevationDeg(solarElevationDeg)
  const solarDirection = sunLightDirection(solarLightElevationDeg, view.sun.azimuthDeg)
  const solarIntensity = baseline.sunIntensity * sunRatio
  const solarColor = scaleClamped(baseline.sunColor, channelRatio(ambient.sunColor as RgbTuple, ref.sunColor))

  // Lunar path (user feedback 2026-12-20): cool directional light at night.
  const moonElevationDeg = view.moon ? view.moon.elevationDeg : 0
  const moonAzimuthDeg = view.moon ? view.moon.azimuthDeg : 0
  const moonDirection = sunLightDirection(moonElevationDeg, moonAzimuthDeg)
  const moonIntensity = baseline.sunIntensity * MOON_INTENSITY_RATIO * moonAmount
  const moonColor: RgbTuple = [...MOON_COLOR]
  const useMoon = moonIntensity > solarIntensity
  const lightSource: WeatherLightSource = useMoon ? 'moon' : solarIntensity > 1e-9 ? 'sun' : 'none'
  const lightElevationDeg = useMoon ? moonElevationDeg : solarLightElevationDeg
  const sunDirection = useMoon ? moonDirection : solarDirection
  const sunIntensity = useMoon ? moonIntensity : solarIntensity
  const sunColor = useMoon ? moonColor : solarColor

  // Colours follow the timeWeather ambient ratios relative to the reference
  // (so the baseline colours are unchanged at the default state).
  let ambientRatio = clampNumber(ambient.ambientIntensity / refAmbient, 0, 3)
  let ambientTint = channelRatio(ambient.ambientColor as RgbTuple, ref.ambientColor)
  let skyTint = channelRatio(ambient.skyColor as RgbTuple, ref.skyColor)

  // Night readability (moonlight on only): never fall to near-black. Floors fade
  // in with moonAmount so the day baseline and dawn/dusk are untouched.
  if (moonlightEnabled && moonAmount > 0) {
    const fade = 0.5 + 0.5 * moonAmount
    ambientRatio = Math.max(ambientRatio, NIGHT_HEMI_FLOOR_RATIO * fade)
    ambientTint = [
      Math.max(ambientTint[0], NIGHT_AMBIENT_TINT_FLOOR[0] * fade),
      Math.max(ambientTint[1], NIGHT_AMBIENT_TINT_FLOOR[1] * fade),
      Math.max(ambientTint[2], NIGHT_AMBIENT_TINT_FLOOR[2] * fade),
    ]
    skyTint = [
      Math.max(skyTint[0], NIGHT_SKY_TINT_FLOOR[0] * fade),
      Math.max(skyTint[1], NIGHT_SKY_TINT_FLOOR[1] * fade),
      Math.max(skyTint[2], NIGHT_SKY_TINT_FLOOR[2] * fade),
    ]
  }

  const fogAmount = mapFogAmount(ambient.fogDensity)
  const visibilityM = Math.max(1, finiteOr(ambient.visibilityM, 6000))

  return {
    weather: view.weather,
    phase: view.sun.phase,
    clockText: view.clockText,
    daylight: ambient.daylight,
    solarElevationDeg,
    solarAzimuthDeg: view.sun.azimuthDeg,
    lightElevationDeg,
    sunDirection,
    sunIntensity,
    sunColor,
    solarIntensity,
    moonAmount,
    moonElevationDeg,
    moonAzimuthDeg,
    moonDirection,
    moonIntensity,
    moonColor,
    lightSource,
    moonlightEnabled,
    hemiIntensity: baseline.hemiIntensity * ambientRatio,
    hemiDiffuse: scaleClamped(baseline.hemiDiffuse, ambientTint),
    hemiGroundColor: scaleClamped(baseline.hemiGroundColor, ambientTint),
    sceneAmbientColor: scaleClamped(baseline.sceneAmbientColor, ambientTint),
    clearColor: [...scaleClamped([baseline.clearColor[0], baseline.clearColor[1], baseline.clearColor[2]], skyTint), baseline.clearColor[3]],
    fogMode: Scene.FOGMODE_EXP2,
    fogDensity: mapSceneFogDensity(visibilityM),
    fogColor: [clamp01(ambient.fogColor[0]), clamp01(ambient.fogColor[1]), clamp01(ambient.fogColor[2])],
    fogAmount,
    visibilityM,
    wetness: clamp01(view.wetness),
    snow: clamp01(view.snow),
    wetnessStrength: clamp01(view.wetness),
  }
}

// ---------------------------------------------------------------------------
// Baseline helpers / fallback lights (a scene without street/stairs lights)
// ---------------------------------------------------------------------------

const FALLBACK_BASELINE: WeatherVisualBaseline = {
  sunLight: 'weather-visual-sun',
  hemiLight: 'weather-visual-sky',
  sunIntensity: 2.6,
  sunColor: [1, 0.87, 0.68],
  sunDirection: normalizeVec([-0.45, -0.8, 0.38]),
  hemiIntensity: 0.85,
  hemiDiffuse: [0.76, 0.85, 1],
  hemiGroundColor: [0.23, 0.2, 0.16],
  clearColor: [0.43, 0.58, 0.71, 1],
  sceneAmbientColor: [0.25, 0.28, 0.3],
  fogMode: Scene.FOGMODE_NONE,
  fogDensity: 0.01,
  fogColor: [0.66, 0.71, 0.78],
  fogStart: 0,
  fogEnd: 1000,
  fogEnabled: true,
}

function captureBaseline(scene: Scene, sun: DirectionalLight, hemi: HemisphericLight): WeatherVisualBaseline {
  return {
    sunLight: sun.name,
    hemiLight: hemi.name,
    sunIntensity: sun.intensity,
    sunColor: color3Tuple(sun.diffuse),
    sunDirection: normalizeVec(vector3Tuple(sun.direction)),
    hemiIntensity: hemi.intensity,
    hemiDiffuse: color3Tuple(hemi.diffuse),
    hemiGroundColor: color3Tuple(hemi.groundColor),
    clearColor: color4Tuple(scene.clearColor),
    sceneAmbientColor: color3Tuple(scene.ambientColor),
    fogMode: scene.fogMode,
    fogDensity: scene.fogDensity,
    fogColor: color3Tuple(scene.fogColor),
    fogStart: scene.fogStart,
    fogEnd: scene.fogEnd,
    fogEnabled: scene.fogEnabled,
  }
}

function roundBaseline(base: WeatherVisualBaseline): WeatherVisualBaseline {
  return {
    ...base,
    sunColor: roundRgb(base.sunColor),
    sunDirection: roundRgb(base.sunDirection),
    hemiDiffuse: roundRgb(base.hemiDiffuse),
    hemiGroundColor: roundRgb(base.hemiGroundColor),
    clearColor: [round4(base.clearColor[0]), round4(base.clearColor[1]), round4(base.clearColor[2]), round4(base.clearColor[3])],
    sceneAmbientColor: roundRgb(base.sceneAmbientColor),
    fogColor: roundRgb(base.fogColor),
    sunIntensity: round4(base.sunIntensity),
    hemiIntensity: round4(base.hemiIntensity),
    fogDensity: round4(base.fogDensity),
  }
}

// ---------------------------------------------------------------------------
// Wetness material state (PBR / Standard only)
// ---------------------------------------------------------------------------

type MaterialKind = 'pbr' | 'standard' | 'other'

interface MaterialWetBaseline {
  kind: MaterialKind
  albedo: RgbTuple | null
  roughness: number | null
}

export interface WetMaterialDetail {
  name: string
  kind: MaterialKind
  albedoBefore: RgbTuple | null
  albedoAfter: RgbTuple | null
  roughnessBefore: number | null
  roughnessAfter: number | null
}

type WetMaterial = Material & {
  albedoColor?: { r: number; g: number; b: number; set: (r: number, g: number, b: number) => unknown }
  diffuseColor?: { r: number; g: number; b: number; set: (r: number, g: number, b: number) => unknown }
  roughness?: number | null
}

function classifyMaterial(material: Material): MaterialKind {
  const candidate = material as WetMaterial
  if (candidate.albedoColor && typeof candidate.albedoColor.set === 'function') return 'pbr'
  if (candidate.diffuseColor && typeof candidate.diffuseColor.set === 'function') return 'standard'
  return 'other'
}

function captureMaterialBaseline(material: Material): MaterialWetBaseline {
  const candidate = material as WetMaterial
  const kind = classifyMaterial(material)
  if (kind === 'pbr') {
    const color = candidate.albedoColor!
    return {
      kind,
      albedo: [color.r, color.g, color.b],
      roughness: typeof candidate.roughness === 'number' && Number.isFinite(candidate.roughness) ? candidate.roughness : null,
    }
  }
  if (kind === 'standard') {
    const color = candidate.diffuseColor!
    return { kind, albedo: [color.r, color.g, color.b], roughness: null }
  }
  return { kind, albedo: null, roughness: null }
}

function applyWetToMaterial(material: Material, base: MaterialWetBaseline, wetness: number): WetMaterialDetail | null {
  if (base.kind === 'other' || !base.albedo) return null
  const candidate = material as WetMaterial
  const darken = clampNumber(1 - WETNESS_ALBEDO_DARKEN * wetness, 0, 1)
  const albedoAfter: RgbTuple = [base.albedo[0] * darken, base.albedo[1] * darken, base.albedo[2] * darken]
  let roughnessBefore: number | null = null
  let roughnessAfter: number | null = null
  if (base.kind === 'pbr') {
    candidate.albedoColor?.set(albedoAfter[0], albedoAfter[1], albedoAfter[2])
    if (base.roughness !== null && typeof candidate.roughness === 'number') {
      roughnessBefore = base.roughness
      roughnessAfter = base.roughness * (1 - WETNESS_ROUGHNESS_REDUCTION * wetness)
      candidate.roughness = roughnessAfter
    }
  } else {
    candidate.diffuseColor?.set(albedoAfter[0], albedoAfter[1], albedoAfter[2])
  }
  return {
    name: material.name,
    kind: base.kind,
    albedoBefore: [base.albedo[0], base.albedo[1], base.albedo[2]],
    albedoAfter,
    roughnessBefore,
    roughnessAfter,
  }
}

function restoreMaterial(material: Material, base: MaterialWetBaseline): void {
  if (base.kind === 'other' || !base.albedo) return
  const candidate = material as WetMaterial
  if (base.kind === 'pbr') {
    candidate.albedoColor?.set(base.albedo[0], base.albedo[1], base.albedo[2])
    if (base.roughness !== null && typeof candidate.roughness === 'number') candidate.roughness = base.roughness
  } else {
    candidate.diffuseColor?.set(base.albedo[0], base.albedo[1], base.albedo[2])
  }
}

// ---------------------------------------------------------------------------
// WeatherVisual — stateful scene binding
// ---------------------------------------------------------------------------

export interface WeatherVisualOptions {
  /** Light names to try first (default: street-sun, stairs-sun). */
  sunLightNames?: readonly string[]
  hemiLightNames?: readonly string[]
  /** Apply wetness to loaded PBR/Standard materials (default true). */
  applyMaterialWetness?: boolean
  /** Night moonlight + readable night ambient floor (default true; settings: 夜间月光). */
  moonlightEnabled?: boolean
}

export interface WeatherVisualSnapshot extends WeatherVisualTarget {
  sunLight: string
  hemiLight: string
  materialCount: number
  wetMaterialCount: number
  materialKinds: Record<string, number>
  wetMaterials: WetMaterialDetail[]
  applyCount: number
  lastAppliedAt: number | null
  baseline: WeatherVisualBaseline
}

export class WeatherVisual {
  readonly scene: Scene
  readonly baseline: WeatherVisualBaseline
  readonly sun: DirectionalLight
  readonly hemi: HemisphericLight
  private readonly options: WeatherVisualOptions
  private readonly materialBaseline = new WeakMap<Material, MaterialWetBaseline>()
  private touchedWetMaterials = new Set<Material>()
  private lastTarget: WeatherVisualTarget | null = null
  private materialCount = 0
  private wetMaterialCount = 0
  private wetDetails: WetMaterialDetail[] = []
  private materialKinds: Record<string, number> = {}
  /** GA-07: last wetness/material-list signature that got a full scan (fixed-tick cache). */
  private wetnessApplied: number | null = null
  private wetnessMaterialsSig = -1
  private applyCount = 0
  private lastAppliedAt: number | null = null
  private disposed = false
  private moonlightEnabled: boolean

  constructor(scene: Scene, options: WeatherVisualOptions = {}) {
    this.scene = scene
    this.options = options
    this.moonlightEnabled = options.moonlightEnabled !== false
    const sunNames = options.sunLightNames ?? DEFAULT_SUN_LIGHT_NAMES
    const hemiNames = options.hemiLightNames ?? DEFAULT_HEMI_LIGHT_NAMES
    const existingSun = pickNamedLight(scene, sunNames, DirectionalLight) ?? scene.lights.find((l) => l instanceof DirectionalLight) as DirectionalLight | undefined
    const existingHemi = pickNamedLight(scene, hemiNames, HemisphericLight) ?? scene.lights.find((l) => l instanceof HemisphericLight) as HemisphericLight | undefined

    if (existingSun && existingHemi) {
      this.sun = existingSun
      this.hemi = existingHemi
      this.baseline = captureBaseline(scene, this.sun, this.hemi)
    } else {
      // Defensive fallback: a scene without zone lights gets its own pair so the
      // module is self-contained (unit tests, future zones).
      this.sun = existingSun ?? new DirectionalLight(FALLBACK_BASELINE.sunLight, new Vector3(...FALLBACK_BASELINE.sunDirection), scene)
      this.hemi = existingHemi ?? new HemisphericLight(FALLBACK_BASELINE.hemiLight, new Vector3(0.2, 1, -0.1), scene)
      if (!existingSun) {
        this.sun.intensity = FALLBACK_BASELINE.sunIntensity
        this.sun.diffuse.set(...FALLBACK_BASELINE.sunColor)
      }
      if (!existingHemi) {
        this.hemi.intensity = FALLBACK_BASELINE.hemiIntensity
        this.hemi.diffuse.set(...FALLBACK_BASELINE.hemiDiffuse)
        this.hemi.groundColor.set(...FALLBACK_BASELINE.hemiGroundColor)
      }
      this.baseline = captureBaseline(scene, this.sun, this.hemi)
    }
  }

  /**
   * Apply a timeWeather read model to the scene. Idempotent; cheap enough for a
   * fixed 60 Hz tick (material scan only does work when wetness is non-zero).
   */
  apply(view: TimeWeatherView): WeatherVisualTarget {
    if (this.disposed) throw new Error('WeatherVisual.apply(): already disposed')
    const target = mapTimeWeatherToVisual(view, this.baseline, { moonlightEnabled: this.moonlightEnabled })
    this.writeTarget(target)
    this.lastTarget = target
    this.applyCount += 1
    this.lastAppliedAt = Date.now()
    return target
  }

  /** Current applied target (unrounded; the app-facing snapshot rounds it). */
  target(): WeatherVisualTarget | null {
    return this.lastTarget
  }

  /** Toggle the night moonlight/ambient-boost layer (takes effect on the next apply()). */
  setMoonlightEnabled(enabled: boolean): void {
    this.moonlightEnabled = enabled !== false
  }

  isMoonlightEnabled(): boolean {
    return this.moonlightEnabled
  }

  /** JSON-safe diagnostics for e2e / HUD: applied values + baseline + wet materials. */
  snapshot(): WeatherVisualSnapshot | null {
    const target = this.lastTarget
    if (!target) return null
    return {
      weather: target.weather,
      phase: target.phase,
      clockText: target.clockText,
      daylight: round4(target.daylight),
      solarElevationDeg: round4(target.solarElevationDeg),
      solarAzimuthDeg: round4(target.solarAzimuthDeg),
      lightElevationDeg: round4(target.lightElevationDeg),
      sunDirection: roundRgb(target.sunDirection),
      sunIntensity: round4(target.sunIntensity),
      sunColor: roundRgb(target.sunColor),
      solarIntensity: round4(target.solarIntensity),
      moonAmount: round4(target.moonAmount),
      moonElevationDeg: round4(target.moonElevationDeg),
      moonAzimuthDeg: round4(target.moonAzimuthDeg),
      moonDirection: roundRgb(target.moonDirection),
      moonIntensity: round4(target.moonIntensity),
      moonColor: roundRgb(target.moonColor),
      lightSource: target.lightSource,
      moonlightEnabled: target.moonlightEnabled,
      hemiIntensity: round4(target.hemiIntensity),
      hemiDiffuse: roundRgb(target.hemiDiffuse),
      hemiGroundColor: roundRgb(target.hemiGroundColor),
      sceneAmbientColor: roundRgb(target.sceneAmbientColor),
      clearColor: [round4(target.clearColor[0]), round4(target.clearColor[1]), round4(target.clearColor[2]), round4(target.clearColor[3])],
      fogMode: target.fogMode,
      fogDensity: round4(target.fogDensity),
      fogColor: roundRgb(target.fogColor),
      fogAmount: round4(target.fogAmount),
      visibilityM: target.visibilityM,
      wetness: round4(target.wetness),
      snow: round4(target.snow),
      wetnessStrength: round4(target.wetnessStrength),
      sunLight: this.sun.name,
      hemiLight: this.hemi.name,
      materialCount: this.materialCount,
      wetMaterialCount: this.wetMaterialCount,
      materialKinds: { ...this.materialKinds },
      wetMaterials: this.wetDetails.map((d) => ({
        ...d,
        albedoBefore: d.albedoBefore ? [d.albedoBefore[0], d.albedoBefore[1], d.albedoBefore[2]] : null,
        albedoAfter: d.albedoAfter ? [d.albedoAfter[0], d.albedoAfter[1], d.albedoAfter[2]] : null,
      })),
      applyCount: this.applyCount,
      lastAppliedAt: this.lastAppliedAt,
      baseline: roundBaseline(this.baseline),
    }
  }

  /** Restore the captured baseline lighting/fog/sky + material state and stop applying. */
  dispose(): void {
    if (this.disposed) return
    this.restoreMaterials()
    this.sun.direction.set(...this.baseline.sunDirection)
    this.sun.intensity = this.baseline.sunIntensity
    this.sun.diffuse.set(...this.baseline.sunColor)
    this.hemi.intensity = this.baseline.hemiIntensity
    this.hemi.diffuse.set(...this.baseline.hemiDiffuse)
    this.hemi.groundColor.set(...this.baseline.hemiGroundColor)
    this.scene.ambientColor.set(...this.baseline.sceneAmbientColor)
    this.scene.clearColor = new Color4(...this.baseline.clearColor)
    this.scene.fogMode = this.baseline.fogMode
    this.scene.fogDensity = this.baseline.fogDensity
    this.scene.fogColor.set(...this.baseline.fogColor)
    this.scene.fogStart = this.baseline.fogStart
    this.scene.fogEnd = this.baseline.fogEnd
    this.scene.fogEnabled = this.baseline.fogEnabled
    this.lastTarget = null
    this.wetnessApplied = null
    this.wetnessMaterialsSig = -1
    this.disposed = true
  }

  private writeTarget(target: WeatherVisualTarget): void {
    this.sun.direction.set(...target.sunDirection)
    this.sun.intensity = target.sunIntensity
    this.sun.diffuse.set(...target.sunColor)
    this.hemi.intensity = target.hemiIntensity
    this.hemi.diffuse.set(...target.hemiDiffuse)
    this.hemi.groundColor.set(...target.hemiGroundColor)
    this.scene.ambientColor.set(...target.sceneAmbientColor)
    this.scene.clearColor = new Color4(...target.clearColor)
    this.scene.fogMode = target.fogMode
    this.scene.fogDensity = target.fogDensity
    this.scene.fogColor.set(...target.fogColor)
    this.scene.fogEnabled = true
    this.applyWetness(target.wetnessStrength)
  }

  private restoreMaterials(): void {
    for (const material of this.touchedWetMaterials) {
      const base = this.materialBaseline.get(material)
      if (base) restoreMaterial(material, base)
    }
    this.touchedWetMaterials.clear()
    this.wetMaterialCount = 0
    this.wetDetails = []
  }

  private applyWetness(wetness: number): void {
    const wet = clamp01(wetness)
    const materials = this.scene.materials
    // GA-07: the app calls apply() every fixed tick (60 Hz). Skip the full classify scan when
    // neither the wetness nor the material count changed (scene.materials is append-only in
    // practice; adding materials changes its length and invalidates the cache).
    if (this.wetnessApplied === wet && this.wetnessMaterialsSig === materials.length) return
    this.wetnessApplied = wet
    this.wetnessMaterialsSig = materials.length
    const active = this.options.applyMaterialWetness !== false && wet > 0.01
    this.materialCount = materials.length
    const kinds: Record<string, number> = {}
    for (const material of materials) {
      const kind = classifyMaterial(material)
      kinds[kind] = (kinds[kind] ?? 0) + 1
    }
    this.materialKinds = kinds
    if (!active) {
      if (this.touchedWetMaterials.size > 0) this.restoreMaterials()
      this.wetMaterialCount = 0
      this.wetDetails = []
      return
    }
    const details: WetMaterialDetail[] = []
    for (const material of materials) {
      const kind = classifyMaterial(material)
      if (kind === 'other') continue
      let base = this.materialBaseline.get(material)
      if (!base) {
        base = captureMaterialBaseline(material)
        this.materialBaseline.set(material, base)
      }
      // Re-register on every wet phase: restoreMaterials() clears this list, and the
      // baseline stays cached in the WeakMap, so a second wet->dry cycle must re-add it.
      if (!this.touchedWetMaterials.has(material)) this.touchedWetMaterials.add(material)
      const detail = applyWetToMaterial(material, base, wet)
      if (detail) details.push(detail)
    }
    this.wetMaterialCount = details.length
    // Keep the snapshot small: first 8 materials are enough for diagnostics/e2e.
    this.wetDetails = details.slice(0, 8)
  }
}

function pickNamedLight<T extends DirectionalLight | HemisphericLight>(scene: Scene, names: readonly string[], ctor: new (...args: never[]) => T): T | null {
  for (const name of names) {
    const light = scene.getLightByName(name)
    if (light && light instanceof ctor) return light as T
  }
  return null
}

/** Create the scene binding (captures the current lights/colours as baseline). */
export function createWeatherVisual(scene: Scene, options: WeatherVisualOptions = {}): WeatherVisual {
  return new WeatherVisual(scene, options)
}
