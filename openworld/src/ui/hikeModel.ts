/**
 * W35 hike-merge — pure model helpers shared by the #/hike HUD, head-bob path and unit tests.
 * No DOM, no app imports: values mirror the legacy HikePhysicsShell/HikePathPage HUD math.
 */

export const HIKE_FOV_MIN_DEG = 55
export const HIKE_FOV_MAX_DEG = 85
export const HIKE_FOV_STEP_DEG = 1
export const HIKE_SENSITIVITY_MIN = 0.4
export const HIKE_SENSITIVITY_MAX = 2.2
export const HIKE_SENSITIVITY_STEP = 0.05
/** Legacy HikePathPage at-stop radius (m). */
export const HIKE_AT_STOP_M = 20

/** Head-bob constants mirror the legacy HikeWorld: sin(distance * freq) * amp metres, eye height only. */
export const HIKE_BOB_WALK_FREQ = 2.1
export const HIKE_BOB_RUN_FREQ = 2.9
export const HIKE_BOB_WALK_AMP = 0.032
export const HIKE_BOB_RUN_AMP = 0.055
/** Same threshold as the B5 'jog' tier (3.4 m/s) rounded: beyond a brisk walk the bob gets deeper. */
export const HIKE_BOB_RUN_SPEED = 3.6
export const HIKE_BOB_MIN_SPEED = 0.2
/** Legacy shell absolute altitude rail bounds (metres). */
export const HIKE_ELEV_MIN = 154
export const HIKE_ELEV_MAX = 1534

export const HIKE_CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Compass bearing 0..360 (0 = north, clockwise), same as the openworld HUD: bearing = 180 - yawDeg. */
export function headingFromYaw(yawRad: number): number {
  const yawDeg = (((yawRad * 180) / Math.PI) % 360 + 360) % 360
  return (180 - yawDeg + 360) % 360
}

export function cardinalFromHeading(headingDeg: number): string {
  const h = ((headingDeg % 360) + 360) % 360
  return HIKE_CARDINALS[Math.round(h / 45) % 8]
}

/** Settings store keeps FOV in radians (0.70..1.50); hike UI shows / edits degrees (55..85). */
export function hikeFovDegFromSettings(fovRad: number): number {
  const deg = Number.isFinite(fovRad) ? (fovRad * 180) / Math.PI : 68
  return Math.round(deg)
}
export function hikeFovDegToRad(deg: number): number {
  return (clampNumber(Number.isFinite(deg) ? deg : 68, HIKE_FOV_MIN_DEG, HIKE_FOV_MAX_DEG) * Math.PI) / 180
}
/** Slider value in degrees, clamped into the legacy 55..85 range. */
export function clampHikeFovDeg(deg: number): number {
  return clampNumber(Number.isFinite(deg) ? deg : 68, HIKE_FOV_MIN_DEG, HIKE_FOV_MAX_DEG)
}
export function clampHikeSensitivity(value: number): number {
  return clampNumber(Number.isFinite(value) ? value : 1, HIKE_SENSITIVITY_MIN, HIKE_SENSITIVITY_MAX)
}

/**
 * Head-bob: exactly the legacy HikeWorld formula applied to the eye height.
 *   sin(distanceM * (run ? 2.9 : 2.1)) * (run ? 0.055 : 0.032)
 * Off while standing still, airborne, paused or when the user disabled it.
 * The phase follows arc-length s (deterministic), never wall-clock time.
 */
export function headBobOffset(s: number, speed: number, grounded: boolean, enabled: boolean): number {
  if (!enabled || !grounded) return 0
  if (!Number.isFinite(speed) || speed < HIKE_BOB_MIN_SPEED) return 0
  if (!Number.isFinite(s)) return 0
  const run = speed >= HIKE_BOB_RUN_SPEED
  return Math.sin(s * (run ? HIKE_BOB_RUN_FREQ : HIKE_BOB_WALK_FREQ)) * (run ? HIKE_BOB_RUN_AMP : HIKE_BOB_WALK_AMP)
}

export interface HikeStopLike {
  id: string
  order: number
  name: string
  s: number
  chapter?: string
  altitudeM?: number
}

export interface HikeStopContext<T extends HikeStopLike = HikeStopLike> {
  /** Closest station by |s - station.s|. */
  nearest: T | null
  nearestDistM: number
  atStop: boolean
  /** Station shown as the HUD's "now / next": at-stop nearest, else next ahead, else the last station. */
  next: T | null
  nextRemainingM: number
  /** Index of the next station in the sorted list (-1 when none). */
  nextIndex: number
}

/** Legacy path-walk HUD rule: within 20 m of the nearest stop = at stop, otherwise the next stop ahead. */
export function hikeStopContext<T extends HikeStopLike>(s: number, stations: readonly T[]): HikeStopContext<T> {
  const ordered = stations as readonly T[]
  let nearest: T | null = null
  let nearestDistM = Infinity
  for (const station of ordered) {
    const d = Math.abs(station.s - s)
    if (d < nearestDistM) { nearest = station; nearestDistM = d }
  }
  const atStop = Boolean(nearest && nearestDistM <= HIKE_AT_STOP_M)
  const next: T | null = atStop
    ? nearest
    : (ordered.find((st) => st.s > s) ?? ordered[ordered.length - 1] ?? null)
  const nextRemainingM = next ? Math.max(0, next.s - s) : 0
  return { nearest, nearestDistM, atStop, next, nextRemainingM, nextIndex: next ? ordered.indexOf(next) : -1 }
}

export function altitudePercent(altitudeM: number): number {
  return clampNumber(((altitudeM - HIKE_ELEV_MIN) / (HIKE_ELEV_MAX - HIKE_ELEV_MIN)) * 100, 0, 100)
}

/** 3-decimal-ish display helpers used by the HUD and by tests. */
export function formatKm(s: number, sMax: number): string {
  return (Math.max(0, s) / 1000).toFixed(2) + ' / ' + (sMax / 1000).toFixed(2) + ' km'
}
