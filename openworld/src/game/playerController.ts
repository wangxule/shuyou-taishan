import { CharacterSupportedState, PhysicsCharacterController } from '@babylonjs/core/Physics/v2/characterController.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { FIXED_DT } from './fixedStep.ts'
import type { MoveIntent } from './input'
import { CONTACT, RAY_MASK } from '../world/colliderProxy.ts'

export const PLAYER_HEIGHT = 1.72
export const PLAYER_RADIUS = 0.32
export const EYE_HEIGHT = 1.62

/**
 * B5 movement tiers (m/s), in order: walk → brisk walk → jog → run → sprint.
 * docs/development-plan.md B5: 1.35 / 2.2 / 3.4 / 5.0 / 6.0 m/s ("可调").
 */
export const SPEED_TIER_ORDER = ['walk', 'brisk', 'jog', 'run', 'sprint'] as const
export type SpeedTier = (typeof SPEED_TIER_ORDER)[number]
export const SPEED_TIERS: Readonly<Record<SpeedTier, number>> = Object.freeze({
  walk: 1.35,
  brisk: 2.2,
  jog: 3.4,
  run: 5.0,
  sprint: 6.0,
})

/**
 * Pre-B5 callers pass only {forward, strafe, run, jump, yaw} (no speedTier).
 * They keep the original two-speed mapping and acceleration constants so the
 * B1/B2 route walks and Q-09 fixtures are untouched: run ? 5.0 : 2.3 m/s.
 * Pass an explicit `speedTier` to opt into the five-tier B5 movement model.
 */
export const LEGACY_WALK_SPEED = 2.3
export const LEGACY_RUN_SPEED = 5.0

export interface PlayerTuning {
  speedTiers: Readonly<Record<SpeedTier, number>>
  /** B5 tier mode: continuous grounded acceleration / deceleration (m/s²). */
  groundAcceleration: number
  groundDeceleration: number
  airAcceleration: number
  airDeceleration: number
  jumpSpeed: number
  gravity: number
  terminalSpeed: number
  /** Grace window (s) after walking off a ledge in which a jump still fires. */
  coyoteTime: number
  /** How long (s) an airborne jump press is remembered for the next landing. */
  jumpBufferTime: number
  /**
   * Grounding hysteresis / support tolerance (m) — W5 loco-smooth (2026-12-20).
   * Babylon's support query is proximity based (`keepDistance + keepContactTolerance`
   * = 0.15 m): the capsule settles at that shell's edge and a few cm of terrain
   * curvature can clear the manifold for a tick (UNSUPPORTED → phantom fall).
   * While grounded, if support blips but a walkable surface is still within this
   * vertical distance below the feet, the controller re-attaches to the ground
   * instead of starting a fall. Far below the 2 m ledges used by the coyote tests.
   */
  groundSupportTolerance: number
  /** Ground-follow hysteresis: while grounded, settle down once the measured hover gap > this (m). */
  groundFollowThreshold: number
  /** Ground-follow hysteresis: the hover gap the settle stops at (m); must be < groundFollowThreshold. */
  groundFollowGap: number
  /** Max ground-follow settle speed (m/s). */
  groundFollowRate: number
  /** Pre-B5 compatibility path — do not change without re-running the route walk. */
  legacyWalkSpeed: number
  legacyRunSpeed: number
  legacyGroundAcceleration: number
  legacyAirAcceleration: number
}

export const PLAYER_TUNING: Readonly<PlayerTuning> = Object.freeze({
  speedTiers: SPEED_TIERS,
  groundAcceleration: 18,
  groundDeceleration: 24,
  airAcceleration: 5,
  airDeceleration: 2,
  jumpSpeed: 5.2,
  gravity: 9.81,
  terminalSpeed: 30,
  coyoteTime: 0.12,
  jumpBufferTime: 0.12,
  groundSupportTolerance: 0.3,
  groundFollowThreshold: 0.115,
  groundFollowGap: 0.1,
  groundFollowRate: 3.0,
  legacyWalkSpeed: LEGACY_WALK_SPEED,
  legacyRunSpeed: LEGACY_RUN_SPEED,
  legacyGroundAcceleration: 26,
  legacyAirAcceleration: 5,
})

export interface PlayerSnapshot {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  speed: number
  grounded: boolean
  yaw: number
  pitch: number
  tick: number
  /** B5: tier used by the last step, or null when the legacy two-speed path ran. */
  speedTier: SpeedTier | null
  /** B5: seconds of coyote window left (full while grounded). */
  coyoteRemaining: number
  /** B5: seconds of remembered jump press left (0 when consumed/expired). */
  jumpBufferRemaining: number
  /** B5: true for the single tick on which ground contact was (re)established. */
  landed: boolean
  /** B5: downward speed (m/s) at that landing; a spawn settle reports a small value (~g*dt). */
  landingSpeed: number
  /** B5: seconds elapsed since last leaving the ground. */
  airTime: number
  /** B5: number of jumps started by this controller (coyote + buffered jumps included). */
  jumpCount: number
}

export interface PlayerStepInput extends MoveIntent {
  yaw: number
  /**
   * B5 speed tier for this tick. When omitted the legacy mapping applies
   * (run ? 5.0 : 2.3 m/s) so existing callers keep their exact walk.
   */
  speedTier?: SpeedTier
}

export interface LandingEvent {
  tick: number
  /** Downward speed at contact (m/s). */
  speed: number
  x: number
  y: number
  z: number
  airTime: number
  /** True when a buffered jump press was consumed on this same tick. */
  bufferedJump: boolean
}

export interface PlayerControllerOptions {
  /** Fixed simulation rate. Default 60 (FIXED_DT); 30/60/120 are all supported. */
  tickRate?: number
  /** B5: override individual tier speeds (m/s). */
  speedTiers?: Partial<Record<SpeedTier, number>>
  /** B5: override tuning values (acceleration, coyote, buffer, jump, gravity...). */
  tuning?: Partial<Omit<PlayerTuning, 'speedTiers'>>
  /** B5: notified once per landing tick (also when a buffered jump follows). */
  onLand?: (landing: LandingEvent) => void
}

const GRAVITY = new Vector3(0, -9.81, 0)
const DOWN = new Vector3(0, -1, 0)
const ZERO = new Vector3(0, 0, 0)

function moveToward(current: number, target: number, maxDelta: number): number {
  const delta = target - current
  if (Math.abs(delta) <= maxDelta) return target
  return current + Math.sign(delta) * maxDelta
}

/**
 * B5 tier-mode horizontal step: accelerate at 'rate' towards (tx, tz), never overshoot,
 * and return both the new velocity and the exact displacement integral for the tick.
 * The tick is split at the instant the target is reached, so a time-indexed input
 * path produces the same position at 30/60/120 Hz (not O(dt) dependent on tick phase).
 */
function accelerateVector(
  vx: number,
  vz: number,
  tx: number,
  tz: number,
  rate: number,
  dt: number,
): { vx: number; vz: number; dx: number; dz: number } {
  const dvx = tx - vx
  const dvz = tz - vz
  const dv = Math.hypot(dvx, dvz)
  if (dv < 1e-12 || rate <= 0) return { vx: tx, vz: tz, dx: vx * dt, dz: vz * dt }
  const reachable = rate * dt
  if (dv > reachable) {
    const k = reachable / dv
    const nvx = vx + dvx * k
    const nvz = vz + dvz * k
    return { vx: nvx, vz: nvz, dx: (vx + nvx) * 0.5 * dt, dz: (vz + nvz) * 0.5 * dt }
  }
  // The target is reached at tStar < dt, then velocity stays constant for the rest.
  const tStar = dv / rate
  const rest = dt - tStar
  return {
    vx: tx,
    vz: tz,
    dx: (vx + tx) * 0.5 * tStar + tx * rest,
    dz: (vz + tz) * 0.5 * tStar + tz * rest,
  }
}

/**
 * B5 first-person physics actor. Simulation only: camera, animation and UI read
 * the snapshot and never feed collision transforms back into physics.
 *
 * Movement model:
 *  - five opt-in speed tiers (walk 1.35 ... sprint 6.0 m/s), continuous accel/decel;
 *  - callers that do not pass `speedTier` keep the pre-B5 two-speed mapping;
 *  - coyote time + jump input buffer + landing telemetry;
 *  - B5 tier mode uses the exact constant-acceleration step (trapezoid) so
 *    30/60/120 Hz give the same jump height; the legacy no-tier path keeps
 *    its pre-B5 semi-implicit integration for the route-walk regressions;
 *  - the character capsule (r=0.32 h=1.72), maxSlope and contact tolerances are
 *    unchanged from B1/B2.
 */
export class PlayerController {
  readonly controller: PhysicsCharacterController
  readonly engineStep: number
  readonly tickRate: number
  readonly tuning: PlayerTuning
  private vy = 0
  private vx = 0
  private vz = 0
  private grounded = false
  private tick = 0
  private lastX: number
  private lastY: number
  private lastZ: number
  private actualSpeed = 0
  private lastTier: SpeedTier | null = null
  private jumpHeld = false
  private jumpBufferRemaining = 0
  private coyoteRemaining = 0
  private airTime = 0
  private landedThisTick = false
  private landingSpeed = 0
  private jumpCount = 0
  /** Ground-follow hysteresis latch: true while settling down to groundFollowGap. */
  private settlingGround = false
  private readonly onLand?: (landing: LandingEvent) => void
  private readonly groundRayQuery = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
  private readonly scene: Scene

  constructor(scene: Scene, feet: Vector3, options: PlayerControllerOptions = {}) {
    const tickRate = options.tickRate ?? 60
    if (!Number.isFinite(tickRate) || tickRate <= 0) throw new Error('PlayerController: tickRate must be a positive number')
    this.tickRate = tickRate
    this.engineStep = tickRate === 60 ? FIXED_DT : 1 / tickRate
    this.scene = scene
    this.tuning = Object.freeze({
      ...PLAYER_TUNING,
      ...options.tuning,
      speedTiers: Object.freeze({ ...SPEED_TIERS, ...options.speedTiers }),
    })
    this.onLand = options.onLand
    this.controller = new PhysicsCharacterController(
      new Vector3(feet.x, feet.y + PLAYER_HEIGHT / 2, feet.z),
      { capsuleHeight: PLAYER_HEIGHT, capsuleRadius: PLAYER_RADIUS },
      scene,
    )
    this.controller.maxStepHeight = 0.26
    // B1 review (2026-12-19): the 55° diagnostic tolerance is reverted. The
    // 47.5° grade + 34° turn at 7589 needs a geometry fix, not a raised gate.
    this.controller.maxSlopeCosine = Math.cos((50 * Math.PI) / 180)
    this.controller.keepDistance = 0.03
    // B2 Q09-F1 (2026-12-19): 0.08 let the support contact drift to the
    // keepDistance+keepContactTolerance=0.11 manifold ceiling and cleared the
    // manifold every ~8 ticks on two full-route forward seams (88% grounded).
    // 0.12 (ceiling 0.15) removes those dropouts; see evidence/b2-q09-f1-controller.json.
    this.controller.keepContactTolerance = 0.12
    this.controller.acceleration = 1
    this.controller.characterMass = 70
    this.lastX = feet.x
    this.lastY = feet.y
    this.lastZ = feet.z
    // Let the manifold warm up once at rest before the first input.
    this.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
  }

  /** Resolve the tick's target speed: explicit B5 tier, else legacy two-speed compat. */
  private resolveTier(input: PlayerStepInput): { tier: SpeedTier | null; speed: number } {
    const name = input.speedTier
    if (name === undefined || name === null) {
      return { tier: null, speed: input.run ? this.tuning.legacyRunSpeed : this.tuning.legacyWalkSpeed }
    }
    const speed = this.tuning.speedTiers[name]
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0) {
      throw new Error('PlayerController: unknown speed tier ' + JSON.stringify(name))
    }
    return { tier: name, speed }
  }

  step(input: PlayerStepInput): PlayerSnapshot {
    const t = this.tuning
    const dt = this.engineStep
    const support = this.controller.checkSupport(dt, DOWN)
    let supported = support.supportedState !== CharacterSupportedState.UNSUPPORTED

    this.landedThisTick = false
    this.landingSpeed = 0

    // --- jump press is edge-triggered, then remembered for jumpBufferTime ---
    const jumpPressed = input.jump === true && !this.jumpHeld
    this.jumpHeld = input.jump === true
    if (jumpPressed) this.jumpBufferRemaining = t.jumpBufferTime

    // --- W5 grounding hysteresis: support blip on slightly uneven ground ---------
    // The support query only sees contacts inside Babylon's proximity shell
    // (keepDistance + keepContactTolerance = 0.15 m). The capsule hovers at that
    // edge, so a cm of downhill/camber clears the manifold and checkSupport flips
    // UNSUPPORTED for a tick. Before that can become a phantom fall, probe for
    // walkable ground just below the feet and re-attach (same grounded state, no
    // landing event, no gravity tick). A real ledge is far beyond the tolerance.
    // Ground follow / re-attach is a flat + gently sloped terrain aid. Steep stair
    // ramps (normal.y below ~18-20°) keep the raw Babylon contact behaviour: the
    // triangulated ramp bends there have >50° facets and settling into them wedges
    // the capsule (QA Q-09 jin-shibapan s≈8860/8886).
    if (!supported && this.grounded && this.vy <= 0 && !jumpPressed && this.allowGroundFollow(support)) {
      const ground = this.probeGround(t.groundSupportTolerance)
      if (ground !== null) {
        const gap = this.surfaceGap(this.lastY - ground.y, ground.normalY)
        // Only restore a contact-sized gap; do not yank the capsule down more than needed.
        const drop = Math.max(0, gap - t.groundFollowGap)
        this.controller.setPosition(new Vector3(this.lastX, this.lastY - drop + PLAYER_HEIGHT / 2, this.lastZ))
        this.lastY -= drop
        supported = true
      }
    }

    // --- support, landing, coyote -----------------------------------------
    let contact = supported && this.vy <= 0
    const wasGrounded = this.grounded
    let landingAirTime = 0
    if (contact) {
      if (!wasGrounded) {
        this.landedThisTick = true
        this.landingSpeed = Math.max(0, -this.vy)
        landingAirTime = this.airTime
      }
      this.airTime = 0
      this.coyoteRemaining = t.coyoteTime
    } else if (wasGrounded) {
      // Walked off a ledge (a jump zeroes the timer below): open the coyote window.
      this.coyoteRemaining = t.coyoteTime
    } else if (this.coyoteRemaining > 0) {
      this.coyoteRemaining = Math.max(0, this.coyoteRemaining - dt)
    }

    // Immediate jump (grounded), coyote jump, or buffered jump on the landing tick.
    const jumped = this.jumpBufferRemaining > 0 && (contact || this.coyoteRemaining > 0)
    if (jumped) {
      this.jumpCount += 1
      this.jumpBufferRemaining = 0
      this.coyoteRemaining = 0
      this.vy = t.jumpSpeed
      contact = false
      this.airTime = 0
      this.grounded = false
    } else {
      this.grounded = contact
      if (this.jumpBufferRemaining > 0) this.jumpBufferRemaining = Math.max(0, this.jumpBufferRemaining - dt)
    }
    if (!contact) this.airTime += dt

    if (this.landedThisTick && this.onLand) {
      this.onLand({ tick: this.tick + 1, speed: this.landingSpeed, x: this.lastX, y: this.lastY, z: this.lastZ, airTime: landingAirTime, bufferedJump: jumped })
    }

    // --- target velocity from camera yaw and normalised input -------------
    const sinYaw = Math.sin(input.yaw)
    const cosYaw = Math.cos(input.yaw)
    let fwd = input.forward
    let str = input.strafe
    const inputLen = Math.hypot(fwd, str)
    if (inputLen > 1) {
      fwd /= inputLen
      str /= inputLen
    }
    const { tier, speed } = this.resolveTier(input)
    const legacy = tier === null
    const targetVx = (sinYaw * fwd - cosYaw * str) * speed
    const targetVz = (cosYaw * fwd + sinYaw * str) * speed

    // --- vertical ---------------------------------------------------------
    // Tier mode uses the exact constant-acceleration displacement (trapezoid), so
    // the jump apex is dt-independent. The legacy two-speed path keeps the
    // pre-B5 semi-implicit integration untouched for the route walk regressions.
    let moveVy: number
    if (this.grounded) {
      this.vy = 0
      moveVy = 0
    } else if (legacy) {
      this.vy = Math.max(this.vy - t.gravity * dt, -t.terminalSpeed)
      moveVy = this.vy
    } else {
      const vyNext = Math.max(this.vy - t.gravity * dt, -t.terminalSpeed)
      moveVy = (this.vy + vyNext) * 0.5
      this.vy = vyNext
    }

    // --- horizontal -------------------------------------------------------
    let nextVx: number
    let nextVz: number
    let moveVx: number
    let moveVz: number
    if (legacy) {
      // Pre-B5 compatibility path: per-axis linear ramp, legacy constants (26 ground / 5 air).
      const accel = supported ? t.legacyGroundAcceleration : t.legacyAirAcceleration
      nextVx = moveToward(this.vx, targetVx, accel * dt)
      nextVz = moveToward(this.vz, targetVz, accel * dt)
      moveVx = nextVx
      moveVz = nextVz
    } else {
      // B5 tier mode: isotropic accel/decel towards the target velocity vector and an
      // exact piecewise-constant-acceleration displacement for the tick.
      // Accelerate (or turn) at groundAcceleration; slowing towards a lower target
      // (including releasing the stick) uses groundDeceleration; air likewise.
      const speedingUp = Math.hypot(targetVx, targetVz) >= Math.hypot(this.vx, this.vz) - 1e-9
      const rate = supported
        ? (speedingUp ? t.groundAcceleration : t.groundDeceleration)
        : (speedingUp ? t.airAcceleration : t.airDeceleration)
      const step = accelerateVector(this.vx, this.vz, targetVx, targetVz, rate, dt)
      nextVx = step.vx
      nextVz = step.vz
      moveVx = step.dx / dt
      moveVz = step.dz / dt
    }

    this.controller.setVelocity(new Vector3(moveVx, moveVy, moveVz))
    this.controller.integrate(dt, support, GRAVITY)
    const pos = this.controller.getPosition()
    this.tick++
    const dx = pos.x - this.lastX
    const dz = pos.z - this.lastZ
    this.actualSpeed = Math.hypot(dx, dz) / dt
    this.lastX = pos.x
    this.lastY = pos.y - PLAYER_HEIGHT / 2
    this.lastZ = pos.z
    this.vx = nextVx
    this.vz = nextVz
    this.lastTier = tier

    // --- W5 ground follow: keep the hover gap inside the support shell -----------
    // Landings (and any re-attach above) leave the capsule at the support shell's
    // edge (up to ~0.15 m above the surface, because the solver does not pull a
    // body that is already "supported" down). Set the feet down toward a small
    // hover gap at a bounded rate while grounded, so descending stairs / camber
    // never pushes the gap over the 0.15 m shell and starts a phantom fall.
    if (this.grounded) this.followGround(dt, support)
    else this.settlingGround = false
    return this.snapshot(0, 0)
  }

  /** Downward ground probe (probe × RAY_MASK, sensors excluded); null when no walkable surface is in range. */
  private probeGround(maxDistance: number): { y: number; normalY: number } | null {
    const physics = this.scene.getPhysicsEngine()
    if (!physics) return null
    const feetY = this.lastY
    const hit = physics.raycast(
      new Vector3(this.lastX, feetY + 0.05, this.lastZ),
      new Vector3(this.lastX, feetY - maxDistance, this.lastZ),
      this.groundRayQuery,
    )
    if (!hit.hasHit) return null
    const normalY = hit.hitNormalWorld.y
    if (!(normalY >= this.controller.maxSlopeCosine)) return null
    return { y: hit.hitPointWorld.y, normalY }
  }

  /**
   * Support-normal-corrected hover gap (m). The ray gap is vertical; on a slope the
   * shape-to-surface distance is smaller. For the capsule's bottom hemisphere (radius r)
   * on a plane with normal.y = ny: gap ≈ ny * (verticalGap + r) - r. Without this the
   * follow would pull the capsule far too deep on stairs/camber and wedge it on steep
   * ramp facets (QA Q-09 jin-shibapan s=8860).
   */
  private surfaceGap(verticalGap: number, normalY: number): number {
    const ny = Math.max(0.01, Math.min(1, normalY))
    return Math.max(0, ny * (verticalGap + PLAYER_RADIUS) - PLAYER_RADIUS)
  }

  /**
   * Where ground follow / re-attach is allowed (W5): flat + gentle terrain always, and
   * steep stair ramps only when moving downhill. Climbing a steep triangulated ramp can
   * wedge the capsule on >50° facets if the hover gap is settled (QA Q-09 jin-shibapan
   * s≈8860/8886), while descending needs the follow to stop the 30-tick phantom falls.
   */
  private allowGroundFollow(support: { averageSurfaceNormal: Vector3 }): boolean {
    const n = support.averageSurfaceNormal
    if (n.y >= 0.95) return true
    return this.vx * n.x + this.vz * n.z > 0.3
  }

  /** Settle the hover gap down toward groundFollowGap (hysteresis: only above groundFollowThreshold). */
  private followGround(dt: number, support: { averageSurfaceNormal: Vector3 }): void {
    const t = this.tuning
    if (!(t.groundFollowThreshold > t.groundFollowGap)) return
    if (!this.allowGroundFollow(support)) { this.settlingGround = false; return }
    const ground = this.probeGround(t.groundSupportTolerance)
    if (ground === null) { this.settlingGround = false; return }
    const gap = this.surfaceGap(this.lastY - ground.y, ground.normalY)
    // Hysteresis: start settling above groundFollowThreshold, then keep going until
    // groundFollowGap (not just below the threshold — that would rest at a different
    // height per tick rate because the per-tick drop is rate bounded).
    if (!this.settlingGround) {
      if (gap <= t.groundFollowThreshold) return
      this.settlingGround = true
    }
    if (gap <= t.groundFollowGap) { this.settlingGround = false; return }
    const drop = Math.min(gap - t.groundFollowGap, t.groundFollowRate * dt)
    if (!(drop > 0)) return
    this.controller.setPosition(new Vector3(this.lastX, this.lastY - drop + PLAYER_HEIGHT / 2, this.lastZ))
    this.lastY -= drop
  }

  teleport(feet: Vector3): void {
    this.controller.setPosition(new Vector3(feet.x, feet.y + PLAYER_HEIGHT / 2, feet.z))
    this.controller.setVelocity(ZERO)
    this.vx = 0
    this.vy = 0
    this.vz = 0
    this.lastX = feet.x
    this.lastY = feet.y
    this.lastZ = feet.z
    this.grounded = false
    this.jumpHeld = false
    this.jumpBufferRemaining = 0
    this.coyoteRemaining = 0
    this.airTime = 0
    this.lastTier = null
    // Warm up contact state without moving the player.
    this.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
  }

  /**
   * W2 (task-118, s=739.6 sprint bobbing): hard-stop horizontal motion in place for the edge
   * guard. Without this the sprint-speed slide carried the capsule off the terrace edge before
   * the zero-intent deceleration finished -> fall -> last-safe recovery -> repeat.
   * No position change; keeps the current grounded/vertical state.
   */
  haltHorizontal(): void {
    this.vx = 0
    this.vz = 0
    this.actualSpeed = 0
    this.controller.setVelocity(ZERO)
  }

  snapshot(yaw: number, pitch: number): PlayerSnapshot {
    return {
      x: this.lastX,
      y: this.lastY,
      z: this.lastZ,
      vx: this.vx,
      vy: this.vy,
      vz: this.vz,
      speed: this.actualSpeed,
      grounded: this.grounded,
      yaw,
      pitch,
      tick: this.tick,
      speedTier: this.lastTier,
      coyoteRemaining: this.coyoteRemaining,
      jumpBufferRemaining: this.jumpBufferRemaining,
      landed: this.landedThisTick,
      landingSpeed: this.landingSpeed,
      airTime: this.airTime,
      jumpCount: this.jumpCount,
    }
  }

  get feet(): Vector3 {
    return new Vector3(this.lastX, this.lastY, this.lastZ)
  }

  dispose(): void {
    this.controller.dispose()
  }
}
