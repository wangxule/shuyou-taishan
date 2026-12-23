/**
 * Time & weather core (C stage) — pure data, engine-free, deterministic.
 *
 * Scope (task-63): game clock (24 h), four seasons, six weather states
 * (clear / cloud / fog / rain / afterrain / snow), deterministic weather
 * transitions, sun azimuth + elevation, wetness / snow accumulation, and
 * ambient (light / sky / fog / wind / temperature) parameters.
 *
 * Design rules:
 *   - No imports, no DOM, no Babylon, no Date.now(), no Math.random().
 *   - State is a plain JSON-safe object; every transition is a pure function
 *     (input state is never mutated). Serialization is versioned (save v1).
 *   - Weather is drawn from a stored PRNG state (mulberry32), so the same
 *     seed + same elapsed game time produces the same weather timeline,
 *     independent of tick granularity (surface ODEs integrate on a fixed
 *     5-game-minute grid).
 *   - A scripted override (forceWeather) always wins over the autonomous
 *     state machine. Unknown / corrupt weather ids degrade to 'clear'.
 *   - Game time is local in-world time only: no wall clock, no timezone.
 *
 * Typical wiring (see docs/plans/C-time-weather.md):
 *   let tw = createTimeWeather({ seed: 20261220 })
 *   tw = tickTimeWeather(tw, dtSec)
 *   const view = getTimeWeatherView(tw)
 *   gameplay.setTime(view.timeContext)   // { minuteOfDay: int, season }
 *   gameplay.setWeather(view.weather)
 *   // renderer: view.sun.{azimuthDeg,elevationDeg,direction,intensity}
 *   //           view.ambient.{light,ambientColor,skyColor,fogDensity,...}
 *   //           view.wetness, view.snow
 *   // save:    save.timeWeather = serializeTimeWeatherState(tw)
 *   // load:    tw = deserializeTimeWeatherState(save.timeWeather)
 */

// ---------------------------------------------------------------------------
// Constants & ids
// ---------------------------------------------------------------------------

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

export const SEASON_LABELS: Readonly<Record<Season, string>> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
}

/** Weather ids in canonical order (also the weighted-pick tie order). */
export const WEATHER_STATES = ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow'] as const
export type WeatherId = (typeof WEATHER_STATES)[number]
/** Alias for readability at call sites; same tuple as WEATHER_STATES. */
export const WEATHER_IDS = WEATHER_STATES

export const WEATHER_LABELS: Readonly<Record<WeatherId, string>> = {
  clear: '晴',
  cloud: '阴',
  fog: '雾',
  rain: '雨',
  afterrain: '雨后',
  snow: '雪',
}

export const MINUTES_PER_DAY = 1440
export const DEFAULT_DAYS_PER_SEASON = 30
export const DEFAULT_LATITUDE_DEG = 36.25 // Mount Tai, 36°15'N — only used for the sun arc
export const DEFAULT_GAME_MINUTES_PER_SECOND = 1 // 1 real second = 1 game minute -> a day is 24 real minutes
export const DEFAULT_SEED = 1
export const DEFAULT_START_HOUR = 8
export const DEFAULT_START_MINUTE = DEFAULT_START_HOUR * 60
export const TIME_WEATHER_VERSION = 1 as const

/** Entering 'afterrain' guarantees at least this much ground wetness (0..1). */
export const AFTERRAIN_WETNESS_FLOOR = 0.6
/** Surface ODEs integrate in fixed slices of this many game minutes (tick-rate invariance). */
export const SURFACE_INTEGRATION_STEP_MINUTES = 5

/** sRGB 0..1 triple. Not tied to any engine colour space. */
export type Rgb = readonly [number, number, number]

// ---------------------------------------------------------------------------
// Numeric helpers (internal)
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeDaysPerSeason(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1) return Math.max(1, Math.floor(value))
  return DEFAULT_DAYS_PER_SEASON
}

function sanitizeLatitude(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_LATITUDE_DEG
  return clamp(value, -90, 90)
}

function sanitizeGameMinutesPerSecond(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  return DEFAULT_GAME_MINUTES_PER_SECOND
}

function sanitizeSeed(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value) >>> 0
  return DEFAULT_SEED
}

function sanitizeSeason(value: unknown): Season {
  return (SEASONS as readonly string[]).includes(value as string) ? (value as Season) : 'spring'
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp01(t)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

function tintRgb(color: Rgb, tint: Rgb): Rgb {
  return [clamp01(color[0] * tint[0]), clamp01(color[1] * tint[1]), clamp01(color[2] * tint[2])]
}

function desaturateRgb(color: Rgb, amount: number): Rgb {
  const k = clamp01(amount)
  const grey = (color[0] + color[1] + color[2]) / 3
  return [color[0] + (grey - color[0]) * k, color[1] + (grey - color[1]) * k, color[2] + (grey - color[2]) * k]
}

// ---------------------------------------------------------------------------
// Game clock — 24 h, minute-granular, float-capable
// ---------------------------------------------------------------------------

export interface GameClock {
  /** Whole days since the world started (0-based). */
  day: number
  /** Minutes since local midnight, in [0, 1440). May be fractional for smooth sun motion. */
  minuteOfDay: number
}

export interface ClockInit {
  day?: number
  /** Hour of day 0..23 (default: DEFAULT_START_HOUR = 8). Ignored when minuteOfDay is given. */
  hour?: number
  /** Minute of hour 0..59 (default 0). Ignored when minuteOfDay is given. */
  minute?: number
  /** Minutes since midnight; takes precedence over hour/minute. May be fractional. */
  minuteOfDay?: number
}

/** Structural twin of the gameplay TimeContext (src/gameplay/conditions.ts). */
export interface TimeContext {
  minuteOfDay: number
  season: Season
}

/**
 * Normalise day + minuteOfDay into a canonical clock: day >= 0 integer,
 * minuteOfDay in [0, 1440). Negative totals clamp to day 0, 00:00.
 * Throws RangeError for non-finite input.
 */
export function normalizeClock(day: number, minuteOfDay: number): GameClock {
  if (!Number.isFinite(day) || !Number.isFinite(minuteOfDay)) {
    throw new RangeError('normalizeClock(): day and minuteOfDay must be finite numbers')
  }
  if (Number.isInteger(day) && day >= 0 && minuteOfDay >= 0 && minuteOfDay < MINUTES_PER_DAY) {
    // Fast path keeps fractional minutes bit-for-bit across serialize/restore.
    return { day, minuteOfDay }
  }
  const wholeDay = Math.floor(day)
  let total = wholeDay * MINUTES_PER_DAY + minuteOfDay
  if (total < 0) total = 0
  const nextDay = Math.floor(total / MINUTES_PER_DAY)
  let nextMinute = total - nextDay * MINUTES_PER_DAY
  if (nextMinute >= MINUTES_PER_DAY) {
    return { day: nextDay + 1, minuteOfDay: 0 }
  }
  if (nextMinute < 0) nextMinute = 0
  return { day: nextDay, minuteOfDay: nextMinute }
}

/** Create a clock. Default start: day 0, 08:00. */
export function createClock(init: ClockInit = {}): GameClock {
  const day = init.day === undefined ? 0 : init.day
  let minuteOfDay: number
  if (init.minuteOfDay !== undefined) {
    minuteOfDay = init.minuteOfDay
  } else {
    minuteOfDay = (init.hour === undefined ? DEFAULT_START_HOUR : init.hour) * 60 + (init.minute === undefined ? 0 : init.minute)
  }
  return normalizeClock(day, minuteOfDay)
}

/** Add game minutes (negative allowed, wraps back through midnight; clamps at day 0 / 00:00). */
export function addClockMinutes(clock: GameClock, deltaMinutes: number): GameClock {
  if (!Number.isFinite(deltaMinutes)) throw new RangeError('addClockMinutes(): deltaMinutes must be finite')
  return normalizeClock(clock.day, clock.minuteOfDay + deltaMinutes)
}

/**
 * Advance a clock by real seconds at a given time scale.
 * A non-positive delta is a no-op; non-finite input throws RangeError.
 */
export function tickClock(
  clock: GameClock,
  deltaSeconds: number,
  gameMinutesPerSecond: number = DEFAULT_GAME_MINUTES_PER_SECOND,
): GameClock {
  if (!Number.isFinite(deltaSeconds) || !Number.isFinite(gameMinutesPerSecond)) {
    throw new RangeError('tickClock(): deltaSeconds and gameMinutesPerSecond must be finite')
  }
  if (gameMinutesPerSecond <= 0) throw new RangeError('tickClock(): gameMinutesPerSecond must be positive')
  if (deltaSeconds <= 0) return clock
  return addClockMinutes(clock, deltaSeconds * gameMinutesPerSecond)
}

/** Absolute game minute since world start: day * 1440 + minuteOfDay. */
export function clockToAbsMinutes(clock: GameClock): number {
  return clock.day * MINUTES_PER_DAY + clock.minuteOfDay
}

/** Inverse of clockToAbsMinutes. Negative input clamps to day 0, 00:00. */
export function absMinutesToClock(absMinutes: number): GameClock {
  if (!Number.isFinite(absMinutes)) throw new RangeError('absMinutesToClock(): absMinutes must be finite')
  return normalizeClock(0, absMinutes)
}

/**
 * Parse "HH:MM" (24 h) into minutes since midnight, or null when invalid.
 * Same contract as gameplay conditions: 0..23 hours, exactly two minute
 * digits, '24:00' is rejected (use window defaults for end-of-day).
 */
export function parseClockMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = /^([0-9]{1,2}):([0-9]{2})$/.exec(value)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

/** Format a minute-of-day (any finite number, wraps) as zero-padded "HH:MM". */
export function formatClock(minuteOfDay: number): string {
  let minute = Number.isFinite(minuteOfDay) ? Math.floor(minuteOfDay) : 0
  minute = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(minute / 60)
  const mins = minute % 60
  return (hours < 10 ? '0' : '') + hours + ':' + (mins < 10 ? '0' : '') + mins
}

// ---------------------------------------------------------------------------
// Seasons — 4 equal-length seasons; day 0 = spring day 0
// ---------------------------------------------------------------------------

/** Days in one year for a given season length (4 * daysPerSeason). */
export function daysPerYear(daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): number {
  return sanitizeDaysPerSeason(daysPerSeason) * SEASONS.length
}

/** Season for an absolute day. Negative days wrap like modulo; default: 30 days per season. */
export function seasonForDay(day: number, daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): Season {
  const per = sanitizeDaysPerSeason(daysPerSeason)
  const safeDay = Number.isFinite(day) ? Math.floor(day) : 0
  const year = per * SEASONS.length
  const index = ((safeDay % year) + year) % year
  return SEASONS[Math.floor(index / per)]
}

/** 0-based day index inside the current season. */
export function dayOfSeason(day: number, daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): number {
  return dayOfYear(day, daysPerSeason) % sanitizeDaysPerSeason(daysPerSeason)
}

/** 0-based day index inside the 4-season year (0..4*daysPerSeason-1). */
export function dayOfYear(day: number, daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): number {
  const per = sanitizeDaysPerSeason(daysPerSeason)
  const year = per * SEASONS.length
  const safeDay = Number.isFinite(day) ? Math.floor(day) : 0
  return ((safeDay % year) + year) % year
}

/** Fraction of the current season elapsed, including the minute-of-day part (0..1). */
export function seasonProgress(clock: GameClock, daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): number {
  const per = sanitizeDaysPerSeason(daysPerSeason)
  const dayInSeason = dayOfSeason(clock.day, per)
  const dayFraction = clamp(clock.minuteOfDay, 0, MINUTES_PER_DAY) / MINUTES_PER_DAY
  return clamp((dayInSeason + dayFraction) / per, 0, 1)
}

/** Ready-to-use TimeContext for GameplayRuntime.setTime(): integer minute + season. */
export function timeContext(clock: GameClock, daysPerSeason: number = DEFAULT_DAYS_PER_SEASON): TimeContext {
  const minuteOfDay = clamp(Math.floor(clock.minuteOfDay), 0, MINUTES_PER_DAY - 1)
  return { minuteOfDay, season: seasonForDay(clock.day, daysPerSeason) }
}

// ---------------------------------------------------------------------------
// Sun — azimuth / elevation from day-of-year, latitude and time of day
// ---------------------------------------------------------------------------

export type SunPhase = 'night' | 'dawn' | 'day' | 'dusk'

export interface SunOptions {
  daysPerSeason?: number
  latitudeDeg?: number
}

export interface SunSample {
  /** Degrees above the horizon (negative at night). */
  elevationDeg: number
  /** Compass azimuth in degrees, clockwise from north (0 = N, 90 = E, 180 = S, 270 = W). */
  azimuthDeg: number
  /**
   * Unit vector from the ground toward the sun in a local ENU frame:
   * +x east, +y up, +z north. Feed -direction to a directional light.
   */
  direction: readonly [number, number, number]
  /** Normalised solar elevation for light curves: clamp(elevationDeg / 90, 0, 1). */
  elevation01: number
  /** Smooth twilight factor: 0 deep night -> 1 daylight (smoothstep over -6..+6 deg elevation). */
  daylight: number
  isDaylight: boolean
  phase: SunPhase
  /** Sunrise / sunset in minutes since local midnight (solar noon is fixed at 12:00). */
  sunriseMinute: number
  sunsetMinute: number
  daylightMinutes: number
  /** Solar declination for this day-of-year (degrees). */
  declinationDeg: number
}

/**
 * Simplified solar model: fixed solar noon at 12:00 local time, no equation
 * of time and no longitude correction; declination follows a smooth sinusoid
 * over the 4-season year (equinox at season midpoints, ±23.44 deg at
 * summer/winter midpoints). Good enough for lighting direction + day length;
 * not an ephemeris.
 */
export function computeSunAngles(clock: GameClock, options: SunOptions = {}): SunSample {
  const per = sanitizeDaysPerSeason(options.daysPerSeason)
  const latitudeDeg = sanitizeLatitude(options.latitudeDeg)
  const year = per * SEASONS.length
  const doy = dayOfYear(clock.day, per)
  const minute = ((clock.minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY

  const declinationDeg = 23.44 * Math.sin((2 * Math.PI * (doy - per / 2)) / year)
  const latRad = (latitudeDeg * Math.PI) / 180
  const declRad = (declinationDeg * Math.PI) / 180
  const hourAngleDeg = (minute / 60 - 12) * 15
  const hourAngle = (hourAngleDeg * Math.PI) / 180

  const sinElevation = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle)
  const elevationDeg = (Math.asin(clamp(sinElevation, -1, 1)) * 180) / Math.PI

  // Azimuth clockwise from north (0=N, 90=E, 180=S, 270=W).
  const azRad = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latRad) - Math.tan(declRad) * Math.cos(latRad),
  )
  let azimuthDeg = (azRad * 180) / Math.PI + 180
  azimuthDeg = ((azimuthDeg % 360) + 360) % 360

  const cosH0 = -Math.tan(latRad) * Math.tan(declRad)
  let sunriseMinute: number
  let sunsetMinute: number
  let daylightMinutes: number
  if (cosH0 <= -1) {
    sunriseMinute = 0
    sunsetMinute = MINUTES_PER_DAY
    daylightMinutes = MINUTES_PER_DAY
  } else if (cosH0 >= 1) {
    sunriseMinute = 720
    sunsetMinute = 720
    daylightMinutes = 0
  } else {
    const h0Deg = (Math.acos(cosH0) * 180) / Math.PI
    sunriseMinute = 720 - h0Deg * 4
    sunsetMinute = 720 + h0Deg * 4
    daylightMinutes = sunsetMinute - sunriseMinute
  }

  const elevRad = (elevationDeg * Math.PI) / 180
  const horizontal = Math.cos(elevRad)
  const azRad2 = (azimuthDeg * Math.PI) / 180
  const direction: readonly [number, number, number] = [
    horizontal * Math.sin(azRad2),
    Math.sin(elevRad),
    horizontal * Math.cos(azRad2),
  ]

  const daylight = smoothstep(-6, 6, elevationDeg)
  const phase: SunPhase =
    elevationDeg > 6 ? 'day' : elevationDeg > -6 ? (minute < 720 ? 'dawn' : 'dusk') : 'night'

  return {
    elevationDeg,
    azimuthDeg,
    direction,
    elevation01: clamp01(elevationDeg / 90),
    daylight,
    isDaylight: elevationDeg > 0,
    phase,
    sunriseMinute,
    sunsetMinute,
    daylightMinutes,
    declinationDeg,
  }
}

/** Convenience projection: just the two angles required to aim a sun light. */
export function sunAzimuthElevation(
  clock: GameClock,
  options: SunOptions = {},
): { azimuthDeg: number; elevationDeg: number } {
  const sun = computeSunAngles(clock, options)
  return { azimuthDeg: sun.azimuthDeg, elevationDeg: sun.elevationDeg }
}

// ---------------------------------------------------------------------------
// Moon — opposite-sun full-moon arc (night lighting hint for weatherVisual)
// ---------------------------------------------------------------------------

/**
 * Simplified full-moon model (user feedback 2026-12-20, night too dark): the
 * moon sits opposite the sun (hour angle + 180 deg, declination negated), so
 * its elevation is exactly -sun.elevationDeg and it stays up through the
 * night (at Mount Tai deep night always has the moon > 6 deg above the
 * horizon). Art-direction hint only: no lunar phase / ephemeris.
 */
export interface MoonSample {
  /** Degrees above the horizon (equals -sun.elevationDeg). */
  elevationDeg: number
  /** Compass azimuth in degrees, clockwise from north (0 = N, 90 = E, 180 = S, 270 = W). */
  azimuthDeg: number
  /** Unit vector from the ground toward the moon in local ENU (+x east, +y up, +z north). */
  direction: readonly [number, number, number]
  /** Normalised lunar elevation: clamp(elevationDeg / 90, 0, 1). */
  elevation01: number
  /** 1 in deep night -> 0 in daylight; exactly 1 - sun.daylight. */
  moonlight: number
  isMoonUp: boolean
}

export function computeMoonAngles(clock: GameClock, options: SunOptions = {}): MoonSample {
  const per = sanitizeDaysPerSeason(options.daysPerSeason)
  const latitudeDeg = sanitizeLatitude(options.latitudeDeg)
  const year = per * SEASONS.length
  const doy = dayOfYear(clock.day, per)
  const minute = ((clock.minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY

  // Opposite-sun full moon: declination negated, hour angle + 180 deg.
  const declinationDeg = -23.44 * Math.sin((2 * Math.PI * (doy - per / 2)) / year)
  const latRad = (latitudeDeg * Math.PI) / 180
  const declRad = (declinationDeg * Math.PI) / 180
  const hourAngle = (((minute / 60 - 12) * 15 + 180) * Math.PI) / 180

  const sinElevation = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle)
  const elevationDeg = (Math.asin(clamp(sinElevation, -1, 1)) * 180) / Math.PI

  const azRad = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latRad) - Math.tan(declRad) * Math.cos(latRad),
  )
  let azimuthDeg = (azRad * 180) / Math.PI + 180
  azimuthDeg = ((azimuthDeg % 360) + 360) % 360

  const elevRad = (elevationDeg * Math.PI) / 180
  const horizontal = Math.cos(elevRad)
  const azRad2 = (azimuthDeg * Math.PI) / 180
  const direction: readonly [number, number, number] = [
    horizontal * Math.sin(azRad2),
    Math.sin(elevRad),
    horizontal * Math.cos(azRad2),
  ]

  const sun = computeSunAngles(clock, options)
  return {
    elevationDeg,
    azimuthDeg,
    direction,
    elevation01: clamp01(elevationDeg / 90),
    moonlight: clamp01(1 - sun.daylight),
    isMoonUp: elevationDeg > 0,
  }
}

/** Moon sample for the current clock / season / latitude of a state. */
export function getMoonSample(state: TimeWeatherState): MoonSample {
  return computeMoonAngles(state.clock, {
    daysPerSeason: state.daysPerSeason,
    latitudeDeg: state.latitudeDeg,
  })
}

// ---------------------------------------------------------------------------
// Weather profiles, season climate, transition table
// ---------------------------------------------------------------------------

export interface WeatherProfile {
  id: WeatherId
  label: string
  /** 0..1 cloud cover. */
  cloudCover: number
  /** 0..1 base fog density (before the dawn-mist bump). */
  fogDensity: number
  /** 0..1 wind strength. */
  wind: number
  /** Additive temperature offset in deg C. */
  temperatureOffsetC: number
  /** 0..1 multiplier on clear-sky daylight / sun intensity. */
  sunFactor: number
  /** sRGB colour tint applied to ambient + sky colours. */
  tint: Rgb
  /** Per-game-minute wetting rate while raining (0 for non-rain). */
  wettingPerMinute: number
  /** Per-game-minute drying rate (multiplied by season.dryingFactor and daylight). */
  dryingPerMinute: number
  /** Multiplier on the snow-melt rate. */
  meltFactor: number
  /** [min, max] game-minute hold before an autonomous transition, inclusive. */
  holdMinutes: readonly [number, number]
}

export const WEATHER_PROFILES: Readonly<Record<WeatherId, WeatherProfile>> = {
  clear: {
    id: 'clear',
    label: '晴',
    cloudCover: 0.05,
    fogDensity: 0.02,
    wind: 0.2,
    temperatureOffsetC: 0,
    sunFactor: 1,
    tint: [1, 1, 1],
    wettingPerMinute: 0,
    dryingPerMinute: 0.016,
    meltFactor: 1.2,
    holdMinutes: [45, 150],
  },
  cloud: {
    id: 'cloud',
    label: '阴',
    cloudCover: 0.8,
    fogDensity: 0.1,
    wind: 0.25,
    temperatureOffsetC: -1,
    sunFactor: 0.45,
    tint: [0.82, 0.86, 0.92],
    wettingPerMinute: 0,
    dryingPerMinute: 0.007,
    meltFactor: 0.8,
    holdMinutes: [30, 100],
  },
  fog: {
    id: 'fog',
    label: '雾',
    cloudCover: 0.85,
    fogDensity: 0.85,
    wind: 0.05,
    temperatureOffsetC: -2,
    sunFactor: 0.25,
    tint: [0.84, 0.87, 0.88],
    wettingPerMinute: 0,
    dryingPerMinute: 0.005,
    meltFactor: 0.6,
    holdMinutes: [15, 50],
  },
  rain: {
    id: 'rain',
    label: '雨',
    cloudCover: 0.95,
    fogDensity: 0.28,
    wind: 0.45,
    temperatureOffsetC: -3,
    sunFactor: 0.18,
    tint: [0.66, 0.73, 0.84],
    wettingPerMinute: 0.03,
    dryingPerMinute: 0.004,
    meltFactor: 1.8,
    holdMinutes: [20, 60],
  },
  afterrain: {
    id: 'afterrain',
    label: '雨后',
    cloudCover: 0.35,
    fogDensity: 0.22,
    wind: 0.15,
    temperatureOffsetC: -1,
    sunFactor: 0.75,
    tint: [0.88, 0.93, 0.97],
    wettingPerMinute: 0,
    dryingPerMinute: 0.007,
    meltFactor: 1.5,
    holdMinutes: [15, 40],
  },
  snow: {
    id: 'snow',
    label: '雪',
    cloudCover: 0.9,
    fogDensity: 0.35,
    wind: 0.3,
    temperatureOffsetC: -4,
    sunFactor: 0.28,
    tint: [0.85, 0.9, 0.97],
    wettingPerMinute: 0,
    dryingPerMinute: 0.004,
    meltFactor: 0.4,
    holdMinutes: [25, 80],
  },
}

export interface SeasonClimate {
  label: string
  /** Season mean temperature before the diurnal swing and weather offset (deg C). */
  baseTemperatureC: number
  /** +/- diurnal swing amplitude (deg C), damped by cloud cover. */
  diurnalAmplitudeC: number
  /** Multiplier on weather wind. */
  windFactor: number
  /** Multiplier on wetness drying. */
  dryingFactor: number
}

export const SEASON_CLIMATE: Readonly<Record<Season, SeasonClimate>> = {
  spring: { label: '春', baseTemperatureC: 12, diurnalAmplitudeC: 5, windFactor: 1.15, dryingFactor: 1.0 },
  summer: { label: '夏', baseTemperatureC: 23, diurnalAmplitudeC: 4.5, windFactor: 0.85, dryingFactor: 1.45 },
  autumn: { label: '秋', baseTemperatureC: 13, diurnalAmplitudeC: 5, windFactor: 1.05, dryingFactor: 1.0 },
  winter: { label: '冬', baseTemperatureC: -2, diurnalAmplitudeC: 3.5, windFactor: 1.3, dryingFactor: 0.6 },
}

export type WeatherWeights = Record<WeatherId, number>
export type WeatherTransitionTable = Readonly<
  Record<Season, Readonly<Record<WeatherId, Readonly<Partial<WeatherWeights>>>>>
>

/**
 * Weighted "what comes next" table per season. Values are relative weights
 * (not probabilities); there is no self-transition. rain always goes to
 * afterrain, afterrain goes back to clear/cloud. snow is a target only in
 * winter (spring/summer/autumn rows keep a snow row so a forced snow can
 * still leave the state deterministically).
 */
export const TRANSITION_WEIGHTS: WeatherTransitionTable = {
  spring: {
    clear: { cloud: 45, fog: 12, rain: 33 },
    cloud: { clear: 30, fog: 15, rain: 45 },
    fog: { clear: 30, cloud: 50, rain: 20 },
    rain: { afterrain: 100 },
    afterrain: { clear: 55, cloud: 45 },
    snow: { clear: 40, cloud: 40, rain: 20 },
  },
  summer: {
    clear: { cloud: 25, fog: 5, rain: 70 },
    cloud: { clear: 20, fog: 5, rain: 75 },
    fog: { clear: 35, cloud: 45, rain: 20 },
    rain: { afterrain: 100 },
    afterrain: { clear: 60, cloud: 40 },
    snow: { clear: 40, cloud: 40, rain: 20 },
  },
  autumn: {
    clear: { cloud: 40, fog: 18, rain: 42 },
    cloud: { clear: 25, fog: 20, rain: 55 },
    fog: { clear: 30, cloud: 50, rain: 20 },
    rain: { afterrain: 100 },
    afterrain: { clear: 45, cloud: 55 },
    snow: { clear: 40, cloud: 50, rain: 10 },
  },
  winter: {
    clear: { cloud: 30, fog: 15, rain: 5, snow: 50 },
    cloud: { clear: 20, fog: 15, rain: 10, snow: 55 },
    fog: { clear: 25, cloud: 35, snow: 40 },
    rain: { afterrain: 70, snow: 30 },
    afterrain: { clear: 35, cloud: 45, snow: 20 },
    snow: { clear: 35, cloud: 45, fog: 20 },
  },
}

/** Normalise any input to a known WeatherId; unknown/missing degrades to 'clear'. */
export function normalizeWeatherId(value: unknown): WeatherId {
  return typeof value === 'string' && (WEATHER_STATES as readonly string[]).includes(value)
    ? (value as WeatherId)
    : 'clear'
}

/**
 * Diurnal fog multiplier: peaks at 05:00 (1.65x), minimum at 17:00 (0.35x).
 * Applied to the transition weight of the fog target at the transition moment.
 */
export function fogHourWeight(minuteOfDay: number): number {
  const safe = Number.isFinite(minuteOfDay) ? minuteOfDay : 0
  const hour = (((safe % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY) / 60
  const peak = 0.5 + 0.5 * Math.cos((2 * Math.PI * (hour - 5)) / 24)
  return 0.35 + 1.3 * peak * peak
}

/** Full per-target transition weights for a (from, season, minuteOfDay) triple. */
export function weatherTransitionWeights(from: WeatherId | string, season: Season, minuteOfDay: number): WeatherWeights {
  const fromId = normalizeWeatherId(from)
  const seasonId = sanitizeSeason(season)
  const row = TRANSITION_WEIGHTS[seasonId][fromId]
  const fogMul = fogHourWeight(minuteOfDay)
  const weights: WeatherWeights = { clear: 0, cloud: 0, fog: 0, rain: 0, afterrain: 0, snow: 0 }
  for (const target of WEATHER_STATES) {
    const w = row[target]
    if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
      weights[target] = target === 'fog' ? w * fogMul : w
    }
  }
  return weights
}

/**
 * Deterministic weighted pick. 'roll' is a uniform number in [0, 1) (the
 * caller normally passes nextRandom(...).value). Candidate order is
 * WEATHER_STATES with the 'from' state removed. Falls back to 'clear' if a
 * row is empty.
 */
export function pickNextWeather(from: WeatherId | string, season: Season, minuteOfDay: number, roll: number): WeatherId {
  const fromId = normalizeWeatherId(from)
  const weights = weatherTransitionWeights(fromId, season, minuteOfDay)
  const candidates: WeatherId[] = []
  let total = 0
  for (const target of WEATHER_STATES) {
    if (target === fromId) continue
    const w = weights[target]
    if (w > 0) {
      candidates.push(target)
      total += w
    }
  }
  if (candidates.length === 0 || total <= 0) return 'clear'
  const safeRoll = Number.isFinite(roll) ? clamp(roll, 0, 0.999999999999) : 0
  let remaining = safeRoll * total
  for (const candidate of candidates) {
    remaining -= weights[candidate]
    if (remaining < 0) return candidate
  }
  return candidates[candidates.length - 1]
}

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32) — state is a uint32 stored in the state
// ---------------------------------------------------------------------------

export interface RandomStep {
  value: number
  state: number
}

/** One mulberry32 step: value in [0,1) plus the next state (uint32). */
export function nextRandom(state: number): RandomStep {
  const seed = (Number.isFinite(state) ? Math.floor(state) : 0) >>> 0
  const nextState = (seed + 0x6d2b79f5) >>> 0
  let t = nextState
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return { value, state: nextState }
}

function sampleHoldMinutes(weather: WeatherId, roll: number): number {
  const [min, max] = WEATHER_PROFILES[weather].holdMinutes
  const safeRoll = Number.isFinite(roll) ? clamp(roll, 0, 0.999999999999) : 0
  return min + Math.floor(safeRoll * (max - min + 1))
}

// ---------------------------------------------------------------------------
// Temperature
// ---------------------------------------------------------------------------

/**
 * Ambient air temperature (deg C): season mean + diurnal swing (peak 14:00,
 * trough 02:00, damped by cloud cover) + weather offset. Display / melt model.
 */
export function computeTemperatureC(
  season: Season,
  minuteOfDay: number,
  weather: WeatherId = 'clear',
): number {
  const climate = SEASON_CLIMATE[sanitizeSeason(season)]
  const profile = WEATHER_PROFILES[normalizeWeatherId(weather)]
  const safeMinute = Number.isFinite(minuteOfDay) ? minuteOfDay : 0
  const amplitude = climate.diurnalAmplitudeC * (1 - 0.5 * profile.cloudCover)
  const diurnal = amplitude * Math.cos(((safeMinute / 60 - 14) / 24) * 2 * Math.PI)
  return climate.baseTemperatureC + diurnal + profile.temperatureOffsetC
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface TimeWeatherState {
  version: typeof TIME_WEATHER_VERSION
  clock: GameClock
  weather: WeatherId
  /** Absolute game minute when the current weather began. */
  weatherStartAbsMin: number
  /** Absolute game minute when the current weather ends; null = indefinite forced weather. */
  weatherEndAbsMin: number | null
  /** True while a scripted override is active; autonomous transitions are suppressed. */
  forced: boolean
  /** Mulberry32 PRNG state (uint32) for autonomous transitions. */
  rngState: number
  /** Seed the world was created with (informational; rngState is authoritative). */
  seed: number
  daysPerSeason: number
  latitudeDeg: number
  gameMinutesPerSecond: number
  /** 0..1 ground wetness. */
  wetness: number
  /** 0..1 snow cover. */
  snow: number
}

export interface CreateTimeWeatherOptions {
  seed?: number
  day?: number
  hour?: number
  minute?: number
  minuteOfDay?: number
  weather?: WeatherId | string
  wetness?: number
  snow?: number
  daysPerSeason?: number
  latitudeDeg?: number
  gameMinutesPerSecond?: number
}

/** Create the initial state. Defaults: seed 1, day 0 08:00, clear, spring. */
export function createTimeWeather(options: CreateTimeWeatherOptions = {}): TimeWeatherState {
  const seed = sanitizeSeed(options.seed)
  const daysPerSeason = sanitizeDaysPerSeason(options.daysPerSeason)
  const latitudeDeg = sanitizeLatitude(options.latitudeDeg)
  const gameMinutesPerSecond = sanitizeGameMinutesPerSecond(options.gameMinutesPerSecond)
  const minuteOfDay =
    options.minuteOfDay !== undefined
      ? options.minuteOfDay
      : (options.hour === undefined ? DEFAULT_START_HOUR : options.hour) * 60 + (options.minute === undefined ? 0 : options.minute)
  const clock = normalizeClock(options.day === undefined ? 0 : options.day, minuteOfDay)
  const nowAbs = clockToAbsMinutes(clock)
  const weather = normalizeWeatherId(options.weather)
  const wetness = clamp01(finiteNumber(options.wetness) ?? (weather === 'afterrain' ? AFTERRAIN_WETNESS_FLOOR : 0))
  const snow = clamp01(finiteNumber(options.snow) ?? 0)
  const firstRoll = nextRandom(seed)
  const hold = sampleHoldMinutes(weather, firstRoll.value)
  return {
    version: TIME_WEATHER_VERSION,
    clock,
    weather,
    weatherStartAbsMin: nowAbs,
    weatherEndAbsMin: nowAbs + hold,
    forced: false,
    rngState: firstRoll.state,
    seed,
    daysPerSeason,
    latitudeDeg,
    gameMinutesPerSecond,
    wetness,
    snow,
  }
}

/** Alias with a more explicit name for call sites that prefer it. */
export const createTimeWeatherState = createTimeWeather

// ---------------------------------------------------------------------------
// Wetness / snow ODEs
// ---------------------------------------------------------------------------

const SNOW_ACCUMULATION_PER_MINUTE = 0.03
const SNOW_MELT_PER_MINUTE_PER_C = 0.0035
const SNOW_ACCUMULATION_FULL_TEMP_C = -2
const SNOW_ACCUMULATION_START_TEMP_C = 2

/** 1 when it is cold enough for snow to settle, fading to 0 at +2 deg C. */
function snowAccumulationFactor(tempC: number): number {
  return clamp01((SNOW_ACCUMULATION_START_TEMP_C - tempC) / (SNOW_ACCUMULATION_START_TEMP_C - SNOW_ACCUMULATION_FULL_TEMP_C))
}

/**
 * Integrate wetness + snow over [fromAbs, toAbs] with a constant weather.
 * Splits on a fixed absolute 5-minute grid so results do not depend on how
 * the caller chunks real-time ticks. Each slice uses midpoint coefficients
 * and the exact exponential solution of the linear ODE:
 *   wetness: rain -> dW/dt = k (1 - W); otherwise dW/dt = -k W
 *   snow:    dS/dt = kAcc (1 - S) - kMelt S, with kAcc only while snowing
 *            and cold, kMelt > 0 only above freezing.
 */
function integrateSurface(state: TimeWeatherState, fromAbs: number, toAbs: number): TimeWeatherState {
  if (toAbs <= fromAbs) return state
  let wetness = state.wetness
  let snow = state.snow
  const profile = WEATHER_PROFILES[state.weather] ?? WEATHER_PROFILES.clear
  let cursor = fromAbs

  while (cursor < toAbs) {
    const nextGrid = (Math.floor(cursor / SURFACE_INTEGRATION_STEP_MINUTES) + 1) * SURFACE_INTEGRATION_STEP_MINUTES
    const sliceEnd = Math.min(toAbs, nextGrid)
    const span = sliceEnd - cursor
    if (span <= 1e-12) break
    const mid = cursor + span / 2
    const midClock = absMinutesToClock(mid)
    const season = seasonForDay(midClock.day, state.daysPerSeason)
    const climate = SEASON_CLIMATE[season]
    const sun = computeSunAngles(midClock, {
      daysPerSeason: state.daysPerSeason,
      latitudeDeg: state.latitudeDeg,
    })
    const tempC = computeTemperatureC(season, midClock.minuteOfDay, state.weather)

    if (state.weather === 'rain') {
      const k = profile.wettingPerMinute
      wetness = 1 - (1 - wetness) * Math.exp(-k * span)
    } else {
      const k = profile.dryingPerMinute * climate.dryingFactor * (0.55 + 0.45 * sun.daylight)
      wetness = wetness * Math.exp(-k * span)
    }

    const kAcc = state.weather === 'snow' ? SNOW_ACCUMULATION_PER_MINUTE * snowAccumulationFactor(tempC) : 0
    const kMelt =
      tempC > 0
        ? tempC * SNOW_MELT_PER_MINUTE_PER_C * profile.meltFactor * (0.8 + 0.2 * sun.daylight)
        : 0
    if (kAcc > 0 || kMelt > 0) {
      const k = kAcc + kMelt
      const equilibrium = k > 0 ? kAcc / k : 0
      snow = equilibrium + (snow - equilibrium) * Math.exp(-k * span)
    }

    wetness = clamp01(wetness)
    snow = clamp01(snow)
    cursor = sliceEnd
  }

  return { ...state, wetness, snow }
}

/** Entering afterrain means it just rained: guarantee a wet-ground floor. */
function applyWeatherEntry(state: TimeWeatherState): TimeWeatherState {
  if (state.weather === 'afterrain' && state.wetness < AFTERRAIN_WETNESS_FLOOR) {
    return { ...state, wetness: AFTERRAIN_WETNESS_FLOOR }
  }
  return state
}

const MAX_TRANSITIONS_PER_ADVANCE = 100000
const CLOCK_EPSILON_MIN = 1e-9

/**
 * Advance game time by deltaGameMinutes and run the deterministic weather
 * state machine + surface ODEs. Pure: returns a new state (the input is never
 * mutated). Non-positive delta returns the same state object.
 *
 * Autonomous transition: when the clock reaches weatherEndAbsMin the next
 * weather is chosen from TRANSITION_WEIGHTS[season][current] via the PRNG
 * (time-of-day fog multiplier applied) and a hold duration is drawn from the
 * new weather's holdMinutes range. A scripted forceWeather override
 * suppresses this until its end time passes or clearForcedWeather().
 */
export function advanceTimeWeather(state: TimeWeatherState, deltaGameMinutes: number): TimeWeatherState {
  if (!Number.isFinite(deltaGameMinutes)) {
    throw new RangeError('advanceTimeWeather(): deltaGameMinutes must be a finite number')
  }
  if (deltaGameMinutes <= 0) return state

  const startAbs = clockToAbsMinutes(state.clock)
  const endAbs = startAbs + deltaGameMinutes
  let next: TimeWeatherState = { ...state, clock: absMinutesToClock(endAbs) }
  let cursor = startAbs
  let transitions = 0

  while (next.weatherEndAbsMin !== null && endAbs + CLOCK_EPSILON_MIN >= next.weatherEndAbsMin) {
    const boundary = next.weatherEndAbsMin
    if (boundary > cursor) next = integrateSurface(next, cursor, boundary)
    if (boundary > cursor) cursor = boundary

    const boundaryClock = absMinutesToClock(boundary)
    const seasonAtBoundary = seasonForDay(boundaryClock.day, next.daysPerSeason)

    const weatherRoll = nextRandom(next.rngState)
    let rngState = weatherRoll.state
    const picked = pickNextWeather(next.weather, seasonAtBoundary, boundaryClock.minuteOfDay, weatherRoll.value)
    const holdRoll = nextRandom(rngState)
    rngState = holdRoll.state
    const hold = sampleHoldMinutes(picked, holdRoll.value)

    next = {
      ...next,
      weather: picked,
      weatherStartAbsMin: boundary,
      weatherEndAbsMin: boundary + hold,
      forced: false,
      rngState,
    }
    next = applyWeatherEntry(next)

    transitions += 1
    if (transitions > MAX_TRANSITIONS_PER_ADVANCE) {
      throw new RangeError('advanceTimeWeather(): delta is too large (too many weather transitions)')
    }
  }

  if (endAbs > cursor) next = integrateSurface(next, cursor, endAbs)
  // With the tolerance snap the new weather can start a hair before the
  // requested end time; keep the view invariant age >= 0.
  if (next.weatherStartAbsMin > endAbs) next = { ...next, weatherStartAbsMin: endAbs }

  return next
}

/** Advance by real seconds using state.gameMinutesPerSecond (default 1 -> 24 real min per day). */
export function tickTimeWeather(state: TimeWeatherState, deltaSeconds: number): TimeWeatherState {
  if (!Number.isFinite(deltaSeconds)) throw new RangeError('tickTimeWeather(): deltaSeconds must be a finite number')
  if (deltaSeconds <= 0) return state
  const scale = sanitizeGameMinutesPerSecond(state.gameMinutesPerSecond)
  return advanceTimeWeather(state, deltaSeconds * scale)
}

/**
 * Scripted weather override (highest priority). Immediately switches to the
 * given weather and suppresses autonomous transitions for durationMinutes
 * (indefinite when omitted / not a positive finite number). Unknown weather
 * ids degrade to 'clear'. Does not touch the PRNG. Entering afterrain applies
 * the wetness floor.
 */
export function forceWeather(state: TimeWeatherState, weather: WeatherId | string, durationMinutes?: number): TimeWeatherState {
  const id = normalizeWeatherId(weather)
  const nowAbs = clockToAbsMinutes(state.clock)
  const duration = finiteNumber(durationMinutes)
  const untilAbs = duration !== null && duration > 0 ? nowAbs + duration : null
  const next: TimeWeatherState = {
    ...state,
    weather: id,
    weatherStartAbsMin: nowAbs,
    weatherEndAbsMin: untilAbs,
    forced: true,
  }
  return applyWeatherEntry(next)
}

/**
 * Release a scripted override and let the autonomous schedule resume.
 *   - timed override: the remaining timed window is kept; forced turns false
 *     and the normal transition happens when weatherEndAbsMin is reached.
 *   - indefinite override: a fresh hold is drawn from the PRNG starting now.
 * No-op when the state is not forced.
 */
export function clearForcedWeather(state: TimeWeatherState): TimeWeatherState {
  if (!state.forced) return state
  const nowAbs = clockToAbsMinutes(state.clock)
  if (state.weatherEndAbsMin !== null && state.weatherEndAbsMin > nowAbs) {
    return { ...state, forced: false }
  }
  const roll = nextRandom(state.rngState)
  const hold = sampleHoldMinutes(state.weather, roll.value)
  return {
    ...state,
    forced: false,
    weatherStartAbsMin: nowAbs,
    weatherEndAbsMin: nowAbs + hold,
    rngState: roll.state,
  }
}

// ---------------------------------------------------------------------------
// Ambient light / sky / fog / wind / temperature
// ---------------------------------------------------------------------------

export interface AmbientSample {
  phase: SunPhase
  /** 0..1 smooth daylight factor. */
  daylight: number
  /** 0..1 overall brightness: ~0.05 at night, 1.0 at clear noon. */
  light: number
  /** sRGB ambient / hemisphere light tint (0..1). */
  ambientColor: Rgb
  /** 0..1 hemisphere light intensity (night lowest, clear noon highest). */
  ambientIntensity: number
  /** sRGB sky / clear colour (0..1). */
  skyColor: Rgb
  /** 0..1 directional sun intensity: daylight * weather.sunFactor. */
  sunIntensity: number
  /** sRGB sun light colour (warm near the horizon, neutral high in the sky). */
  sunColor: Rgb
  /** 0..1 fog amount after weather + dawn-mist blending. */
  fogDensity: number
  /** sRGB fog colour (0..1). */
  fogColor: Rgb
  /** Heuristic visibility in metres derived from fogDensity (~6 km clear, ~200 m in fog). */
  visibilityM: number
  /** 0..1 wind strength. */
  wind: number
  /** 0..1 cloud cover. */
  cloudCover: number
  /** Air temperature in deg C (same value as view.temperatureC). */
  temperatureC: number
}

const AMBIENT_NIGHT: Rgb = [0.13, 0.17, 0.28]
const AMBIENT_DAY: Rgb = [0.58, 0.68, 0.84]
const AMBIENT_DUSK: Rgb = [0.78, 0.55, 0.42]
const SKY_NIGHT: Rgb = [0.03, 0.05, 0.11]
const SKY_DAY: Rgb = [0.36, 0.55, 0.78]
const SKY_DUSK: Rgb = [0.82, 0.46, 0.32]
const FOG_NIGHT: Rgb = [0.07, 0.09, 0.14]
const FOG_DAY: Rgb = [0.66, 0.71, 0.78]
const SUN_HIGH: Rgb = [1.0, 0.96, 0.9]
const SUN_LOW: Rgb = [1.0, 0.56, 0.32]

/** Ambient / sky / fog / wind / temperature sample for the current state. */
export function getAmbientSample(state: TimeWeatherState): AmbientSample {
  const season = seasonForDay(state.clock.day, state.daysPerSeason)
  const climate = SEASON_CLIMATE[season]
  const profile = WEATHER_PROFILES[state.weather] ?? WEATHER_PROFILES.clear
  const sun = getSunSample(state)
  const daylight = sun.daylight
  const temperatureC = computeTemperatureC(season, state.clock.minuteOfDay, state.weather)

  const light = clamp01(0.05 + 0.95 * daylight * (0.35 + 0.65 * profile.sunFactor))
  const ambientIntensity = clamp01(0.12 + 0.52 * light)

  const horizonGlow = clamp01(1 - Math.abs(sun.elevationDeg) / 15)
  const ambientBase = mixRgb(AMBIENT_NIGHT, AMBIENT_DAY, daylight)
  const ambientColor = tintRgb(mixRgb(ambientBase, AMBIENT_DUSK, horizonGlow * 0.55), profile.tint)
  const skyBase = mixRgb(SKY_NIGHT, SKY_DAY, daylight)
  const skyGrey = desaturateRgb(mixRgb(skyBase, SKY_DUSK, horizonGlow * 0.5), 0.55 * profile.cloudCover)
  const skyColor = tintRgb(skyGrey, profile.tint)

  const fogBase = mixRgb(FOG_NIGHT, FOG_DAY, daylight)
  const fogColor = mixRgb(fogBase, ambientColor, 0.35)

  const mistSeason = season === 'spring' || season === 'autumn' ? 0.1 : season === 'winter' ? 0.07 : 0.04
  const fogDensity = clamp01(profile.fogDensity + mistSeason * horizonGlow)
  const visibilityM = Math.round(60 + 6000 * (1 - fogDensity) * (1 - fogDensity))

  const wind = clamp01(profile.wind * climate.windFactor)
  const cloudCover = clamp01(profile.cloudCover)
  const sunWarm = clamp01(1 - Math.max(0, sun.elevationDeg) / 30)
  const sunColor = mixRgb(SUN_HIGH, SUN_LOW, sunWarm)
  const sunIntensity = clamp01(daylight * profile.sunFactor)

  return {
    phase: sun.phase,
    daylight,
    light,
    ambientColor,
    ambientIntensity,
    skyColor,
    sunIntensity,
    sunColor,
    fogDensity,
    fogColor,
    visibilityM,
    wind,
    cloudCover,
    temperatureC,
  }
}

/** Sun sample for the current clock / season / latitude of a state. */
export function getSunSample(state: TimeWeatherState): SunSample {
  return computeSunAngles(state.clock, {
    daysPerSeason: state.daysPerSeason,
    latitudeDeg: state.latitudeDeg,
  })
}

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------

export interface TimeWeatherView {
  clock: GameClock
  /** "HH:MM" local 24 h text. */
  clockText: string
  /** Absolute game minute since world start. */
  absoluteMinute: number
  season: Season
  seasonLabel: string
  dayOfSeason: number
  dayOfYear: number
  seasonProgress: number
  weather: WeatherId
  weatherLabel: string
  weatherAgeMinutes: number
  /** Minutes until the next autonomous transition; null for indefinite forced weather. */
  weatherRemainingMinutes: number | null
  forced: boolean
  wetness: number
  snow: number
  temperatureC: number
  sun: SunSample
  sunAzimuthDeg: number
  sunElevationDeg: number
  /** Opposing full-moon arc + moonlight factor (0 daylight .. 1 deep night). */
  moon: MoonSample
  moonAzimuthDeg: number
  moonElevationDeg: number
  moonlight: number
  ambient: AmbientSample
  /** Ready for GameplayRuntime.setTime() — integer minuteOfDay + season. */
  timeContext: TimeContext
}

/** Coherent read model for HUD / lighting / audio. Pure; recomputed from state. */
export function getTimeWeatherView(state: TimeWeatherState): TimeWeatherView {
  const season = seasonForDay(state.clock.day, state.daysPerSeason)
  const sun = getSunSample(state)
  const moon = getMoonSample(state)
  const ambient = getAmbientSample(state)
  const nowAbs = clockToAbsMinutes(state.clock)
  const weatherAgeMinutes = Math.max(0, nowAbs - state.weatherStartAbsMin)
  const weatherRemainingMinutes =
    state.weatherEndAbsMin === null ? null : Math.max(0, state.weatherEndAbsMin - nowAbs)

  return {
    clock: { ...state.clock },
    clockText: formatClock(state.clock.minuteOfDay),
    absoluteMinute: nowAbs,
    season,
    seasonLabel: SEASON_LABELS[season],
    dayOfSeason: dayOfSeason(state.clock.day, state.daysPerSeason),
    dayOfYear: dayOfYear(state.clock.day, state.daysPerSeason),
    seasonProgress: seasonProgress(state.clock, state.daysPerSeason),
    weather: state.weather,
    weatherLabel: WEATHER_LABELS[state.weather],
    weatherAgeMinutes,
    weatherRemainingMinutes,
    forced: state.forced,
    wetness: state.wetness,
    snow: state.snow,
    temperatureC: ambient.temperatureC,
    sun,
    sunAzimuthDeg: sun.azimuthDeg,
    sunElevationDeg: sun.elevationDeg,
    moon,
    moonAzimuthDeg: moon.azimuthDeg,
    moonElevationDeg: moon.elevationDeg,
    moonlight: moon.moonlight,
    ambient,
    timeContext: timeContext(state.clock, state.daysPerSeason),
  }
}

// ---------------------------------------------------------------------------
// Save / restore (versioned, tolerant)
// ---------------------------------------------------------------------------

export type TimeWeatherSaveV1 = TimeWeatherState

/** Deep clone of the plain, JSON-safe state (safe to JSON.stringify). */
export function serializeTimeWeatherState(state: TimeWeatherState): TimeWeatherSaveV1 {
  return { ...state, clock: { ...state.clock } }
}

/**
 * Tolerant restore of a saved time/weather state.
 *   - non-object / wrong version -> fresh state from the fallback options
 *   - unknown weather id -> 'clear' (never throws)
 *   - missing / invalid clock -> fallback clock; wetness/snow clamped to 0..1
 *   - a non-forced state with no valid future end time gets a fresh RNG hold
 *   - forced + null end = indefinite override (round-trips)
 * Valid states round-trip exactly (deep-equal after JSON).
 */
export function deserializeTimeWeatherState(
  raw: unknown,
  fallback: CreateTimeWeatherOptions = {},
): TimeWeatherState {
  const base = createTimeWeather(fallback)
  if (!isRecord(raw)) return base
  if (raw.version !== undefined && raw.version !== TIME_WEATHER_VERSION) return base

  const daysPerSeason = sanitizeDaysPerSeason(raw.daysPerSeason ?? fallback.daysPerSeason)
  const latitudeDeg = sanitizeLatitude(raw.latitudeDeg ?? fallback.latitudeDeg)
  const gameMinutesPerSecond = sanitizeGameMinutesPerSecond(raw.gameMinutesPerSecond ?? fallback.gameMinutesPerSecond)
  const seed = sanitizeSeed(raw.seed ?? fallback.seed)

  let clock = base.clock
  const rawClock = raw.clock
  if (isRecord(rawClock)) {
    const day = finiteNumber(rawClock.day)
    const minuteOfDay = finiteNumber(rawClock.minuteOfDay)
    if (day !== null && minuteOfDay !== null) clock = normalizeClock(day, minuteOfDay)
  }
  const nowAbs = clockToAbsMinutes(clock)

  const weather = normalizeWeatherId(raw.weather)
  const wetness = clamp01(finiteNumber(raw.wetness) ?? base.wetness)
  const snow = clamp01(finiteNumber(raw.snow) ?? base.snow)
  const rng = finiteNumber(raw.rngState)
  let rngState = rng === null ? seed : Math.floor(rng) >>> 0

  let forced = raw.forced === true
  let end = raw.weatherEndAbsMin === null ? null : finiteNumber(raw.weatherEndAbsMin)
  let start = finiteNumber(raw.weatherStartAbsMin)
  if (start === null || start < 0 || start > nowAbs) start = nowAbs

  if (forced) {
    if (end !== null && end <= nowAbs) {
      forced = false
      end = null
    }
  } else if (end === null || end <= nowAbs) {
    end = null
  }
  if (!forced && end === null) {
    const roll = nextRandom(rngState)
    rngState = roll.state
    end = nowAbs + sampleHoldMinutes(weather, roll.value)
  }

  return {
    version: TIME_WEATHER_VERSION,
    clock,
    weather,
    weatherStartAbsMin: start,
    weatherEndAbsMin: end,
    forced,
    rngState,
    seed,
    daysPerSeason,
    latitudeDeg,
    gameMinutesPerSecond,
    wetness,
    snow,
  }
}
