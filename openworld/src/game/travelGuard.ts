/**
 * Travel guard (task-112 · W1/W2) — pure, engine-free logic shared by app.ts + unit tests.
 *
 * W2 (off-edge protection):
 *   - edgeProbeAhead(): where to cast the Havok ground ray in front of the player for the
 *     intended move direction (uses the exact same yaw convention as DesktopInput:
 *     forward = (sin(yaw), cos(yaw)), strafe right = (-cos(yaw), sin(yaw))).
 *   - edgeProbeAllowsGround(): a hit is "walkable ahead" only when it is not more than
 *     maxStepDownM below the feet. A miss / a cliff hit means the next stride would leave
 *     solid ground -> the app stops the stride instead of letting the capsule fall.
 *   - TravelGuard: the last-safe fallback state machine. It remembers the last grounded
 *     sample and only asks for a recovery when the player is genuinely falling (below
 *     lowestAllowedY, dropped > fallbackDropM, or falling for > fallbackAirS below the
 *     last safe height). Normal routes have short bumps (<= 0.70 m / 23 ticks in the B1
 *     walk trace) so these thresholds keep the autopilot walk untouched.
 *     A recovery restores the last SAFE point (never the spawn) and does not increment
 *     fallRespawns. Free-roam areas (Daimiao courtyard, landmark terraces, W4 city street
 *     ground) are preserved because the probe only rejects a real absence of ground.
 *
 * W1 (map -> station landing):
 *   - landingOffsets(): ordered, small s/lateral fallback candidates around a station
 *     anchor (only used if a station anchor ever fails the grounded pre-check).
 */

export interface TravelGuardConfig {
  /** How far ahead of the capsule centre the ground probe is cast, metres. */
  probeAheadM: number
  /** Ray start above the feet (m). */
  probeUpM: number
  /** Ray end below the feet (m). */
  probeDownM: number
  /** A ground hit lower than feet.y - maxStepDownM counts as "no walkable ground". */
  maxStepDownM: number
  /** Last-safe fallback: vertical drop that triggers a recovery (m). */
  fallbackDropM: number
  /** Last-safe fallback: airborne time (s) below the last safe height that triggers recovery. */
  fallbackAirS: number
  /** Last-safe fallback: downward speed gate for the air-time rule (m/s). */
  fallbackVy: number
  /**
   * W25/W9 physical-roam mode: skip the proactive edge block (edgeProbeAhead returns null) and let
   * real world collision (terrain + landmark colliders) do the blocking; the TravelGuard.observe
   * last-safe fallback stays active as the extreme fallback. Default false (route edge guard on).
   */
  physicalRoam?: boolean
}

export const PHYSICAL_ROAM_SKIP_KINDS: ReadonlyArray<string> = Object.freeze(["landmark-boundary-wall"]) // W25/W9: physicalRoam ignores terrace boundary walls

export const DEFAULT_TRAVEL_GUARD_CONFIG: Readonly<TravelGuardConfig> = Object.freeze({
  probeAheadM: 0.34,
  probeUpM: 0.45,
  probeDownM: 1.65,
  maxStepDownM: 0.9,
  fallbackDropM: 0.95,
  fallbackAirS: 0.5,
  fallbackVy: -1.0,
  physicalRoam: false,
})

export interface GuardVec3 {
  x: number
  y: number
  z: number
}

export interface EdgeProbe {
  /** Probe ground column centre (xz). */
  atX: number
  atZ: number
  from: GuardVec3
  to: GuardVec3
}

/**
 * Compute the ground probe for the intended move (forward/strafe relative to yaw).
 * Returns null when the intent is (near) zero — no need to probe while idle.
 */
export function edgeProbeAhead(
  feet: GuardVec3,
  yaw: number,
  intent: { forward: number; strafe: number },
  config: Pick<TravelGuardConfig, 'probeAheadM' | 'probeUpM' | 'probeDownM'> & { physicalRoam?: boolean } = DEFAULT_TRAVEL_GUARD_CONFIG,
): EdgeProbe | null {
  if (config.physicalRoam === true) return null // W25/W9: physical roam — no proactive edge block
  const f = Number.isFinite(intent.forward) ? intent.forward : 0
  const s = Number.isFinite(intent.strafe) ? intent.strafe : 0
  const sx = Math.sin(yaw)
  const cx = Math.cos(yaw)
  // Same convention as playerController.step: forward (sin, cos), strafe right (-cos, sin).
  let dx = sx * f - cx * s
  let dz = cx * f + sx * s
  const len = Math.hypot(dx, dz)
  if (!(len > 0.05)) return null
  dx /= len
  dz /= len
  const atX = feet.x + dx * config.probeAheadM
  const atZ = feet.z + dz * config.probeAheadM
  return {
    atX,
    atZ,
    from: { x: atX, y: feet.y + config.probeUpM, z: atZ },
    to: { x: atX, y: feet.y - config.probeDownM, z: atZ },
  }
}

/** Interpret a downward raycast result: true only if solid ground is close enough below the feet. */
export function edgeProbeAllowsGround(
  hit: boolean,
  hitY: number | null | undefined,
  feetY: number,
  config: Pick<TravelGuardConfig, 'maxStepDownM'> = DEFAULT_TRAVEL_GUARD_CONFIG,
): boolean {
  if (!hit || typeof hitY !== 'number' || !Number.isFinite(hitY)) return false
  return hitY >= feetY - config.maxStepDownM
}

/** Small ordered fallback candidates for a station anchor (W1 landing pre-check). */
export function landingOffsets(): ReadonlyArray<{ ds: number; lateral: number }> {
  return Object.freeze([
    { ds: 0, lateral: 0 },
    { ds: -1.5, lateral: 0 }, { ds: 1.5, lateral: 0 },
    { ds: 0, lateral: 0.8 }, { ds: 0, lateral: -0.8 },
    { ds: -3, lateral: 0 }, { ds: 3, lateral: 0 },
  ])
}

export type TravelGuardRecoverReason = 'below-min-y' | 'drop-limit' | 'air-time'

export interface TravelGuardSafe {
  x: number
  y: number
  z: number
  s: number
  lateral: number
  tick: number
}

export interface TravelGuardSample {
  x: number
  y: number
  z: number
  s: number
  lateral: number
  grounded: boolean
  airTime: number
  vy: number
  tick: number
}

export interface TravelGuardReview {
  recover: boolean
  reason: TravelGuardRecoverReason | null
  safe: TravelGuardSafe | null
}

export interface TravelGuardStatus {
  enabled: boolean
  physicalRoam?: boolean
  edgeStops: number
  edgeBlockedTicks: number
  recoveries: number
  lastReason: string | null
  safe: TravelGuardSafe | null
  probeAheadM: number
  maxStepDownM: number
  fallbackDropM: number
  fallbackAirS: number
}

/**
 * Last-safe fallback state machine.
 *
 * observe() is called once per fixed tick after the physics step. A grounded sample
 * refreshes the last-safe point. An airborne sample can request a recovery, but only
 * when it is a real fall (not a normal bump or a jump that returns to the path).
 */
export class TravelGuard {
  readonly config: TravelGuardConfig
  private _safe: TravelGuardSafe | null = null
  private _lastBlockTick = -1
  edgeStops = 0
  edgeBlockedTicks = 0
  recoveries = 0
  lastReason: string | null = null

  constructor(config: Partial<TravelGuardConfig> = {}) {
    this.config = { ...DEFAULT_TRAVEL_GUARD_CONFIG, ...config }
  }

  get safe(): TravelGuardSafe | null { return this._safe }

  /** Drop the stored last-safe point (teleport / route switch / reset). Counters stay. */
  resetSafe(): void { this._safe = null }

  /** Full reset (new boot / tests). */
  reset(): void {
    this._safe = null
    this._lastBlockTick = -1
    this.edgeStops = 0
    this.edgeBlockedTicks = 0
    this.recoveries = 0
    this.lastReason = null
  }

  /** Observe a grounded sample to refresh the last-safe point (call after player.step). */
  recordSafe(sample: Pick<TravelGuardSample, 'x' | 'y' | 'z' | 's' | 'lateral' | 'tick' | 'grounded'>): void {
    if (!sample.grounded) return
    if (![sample.x, sample.y, sample.z, sample.s].every(Number.isFinite)) return
    this._safe = { x: sample.x, y: sample.y, z: sample.z, s: sample.s, lateral: sample.lateral, tick: sample.tick }
  }

  /**
   * One tick review. Grounded -> refresh last-safe. Airborne -> maybe request recovery.
   * The app applies a recovery by teleporting to the safe point (never to the spawn).
   */
  observe(sample: TravelGuardSample, lowestAllowedY: number): TravelGuardReview {
    if (sample.grounded) {
      this.recordSafe(sample)
      return { recover: false, reason: null, safe: this._safe }
    }
    const safe = this._safe
    if (!safe) return { recover: false, reason: null, safe: null }
    const drop = safe.y - sample.y
    if (sample.y < lowestAllowedY) return { recover: true, reason: 'below-min-y', safe }
    if (drop >= this.config.fallbackDropM) return { recover: true, reason: 'drop-limit', safe }
    if (sample.airTime >= this.config.fallbackAirS && sample.vy < this.config.fallbackVy && drop >= 0.3) {
      return { recover: true, reason: 'air-time', safe }
    }
    return { recover: false, reason: null, safe }
  }

  /** Count a proactive edge block. Consecutive ticks form one "stop" episode. */
  noteEdgeBlocked(tick: number): void {
    if (tick !== this._lastBlockTick + 1) this.edgeStops++
    this.edgeBlockedTicks++
    this._lastBlockTick = tick
  }

  /** Record that the app actually restored the last-safe point. */
  noteRecovery(reason: TravelGuardRecoverReason): void {
    this.recoveries++
    this.lastReason = reason
  }

  status(enabled = true): TravelGuardStatus {
    return {
      enabled,
      physicalRoam: this.config.physicalRoam === true,
      edgeStops: this.edgeStops,
      edgeBlockedTicks: this.edgeBlockedTicks,
      recoveries: this.recoveries,
      lastReason: this.lastReason,
      safe: this._safe ? { ...this._safe } : null,
      probeAheadM: this.config.probeAheadM,
      maxStepDownM: this.config.maxStepDownM,
      fallbackDropM: this.config.fallbackDropM,
      fallbackAirS: this.config.fallbackAirS,
    }
  }
}