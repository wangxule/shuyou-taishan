import { EYE_HEIGHT } from './playerController.ts'

/**
 * B5 camera math — pure, engine-free helpers shared by the camera rig and its tests.
 *
 * Coordinate convention (same as the app's first-person camera):
 *   forward = (sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
 *   right   = (-cos(yaw), 0, sin(yaw))   // +strafe direction in app.ts
 * so yaw = PI looks towards -Z (north) and positive pitch looks up.
 */

export type CameraMode = 'first' | 'third'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface CameraLook {
  /** Player feet position in world space. */
  feet: Vec3
  yaw: number
  pitch: number
}

export interface CameraRayHit {
  /** Distance from the ray origin to the hit point, metres. */
  distance: number
  /** Optional world-space hit normal. */
  normal?: Vec3
  /** Optional world-space hit point. */
  point?: Vec3
}

/** Physics query used by the spring arm: from pivot towards the desired camera position. */
export type CameraRaycast = (from: Vec3, to: Vec3) => CameraRayHit | null

export interface CameraRigConfig {
  /** First-person eye height above the feet (B5: 1.62 m). */
  eyeHeight: number
  /** Third-person pivot height above the feet (head/neck). */
  pivotHeight: number
  /** Nominal third-person spring-arm length behind the pivot (m). */
  armLength: number
  /** Lateral over-the-shoulder offset (m). 0 = centred follow camera. */
  shoulderOffset: number
  /** Camera collision sphere radius: the arm stops this far before a hit (m). */
  collisionRadius: number
  /** Spring recovery speed when the obstruction clears (m/s); pull-in is immediate. */
  recoverSpeed: number
  /** Distance from the camera to its look-at target along the view direction (m). */
  lookAhead: number
}

export const DEFAULT_CAMERA_RIG_CONFIG: Readonly<CameraRigConfig> = Object.freeze({
  eyeHeight: EYE_HEIGHT,
  pivotHeight: 1.55,
  armLength: 4.2,
  shoulderOffset: 0.3,
  collisionRadius: 0.22,
  recoverSpeed: 6,
  lookAhead: 8,
})

/**
 * Absolute floor for a collapsed arm (camera essentially at the pivot). A hit closer
 * than collisionRadius collapses the arm towards this floor rather than letting the
 * camera cross the wall — safety wins over the nominal minimum distance.
 */
export const MIN_SPRING_ARM = 0.02

export function cameraForward(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch)
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp }
}

/** Horizontal right vector matching app.ts strafe (forward x up in a right-handed scene). */
export function cameraRight(yaw: number): Vec3 {
  return { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) }
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function lookAtPoint(position: Vec3, forward: Vec3, lookAhead: number): Vec3 {
  return {
    x: position.x + forward.x * lookAhead,
    y: position.y + forward.y * lookAhead,
    z: position.z + forward.z * lookAhead,
  }
}

export interface CameraPose {
  mode: CameraMode
  /** World-space camera position. */
  position: Vec3
  /** World-space look-at target: position + forward * lookAhead. */
  target: Vec3
  /** Unit look direction. */
  forward: Vec3
  /** Head pivot used by the spring arm (third person) or eye point (first person). */
  pivot: Vec3
  /** Current distance from pivot to camera (0 in first person). */
  armLength: number
  /** Arm distance requested by config before collision (0 in first person). */
  desiredArmLength: number
  /** True when collision shortened the arm on this update. */
  blocked: boolean
  /** Unobstructed camera position (equals position when not blocked). */
  desiredPosition: Vec3
  /** Distance from the pivot to the collision hit, or null when the ray was clear. */
  hitDistance: number | null
}

/** First-person pose: eye at feet + eyeHeight, aiming along yaw/pitch. */
export function firstPersonPose(look: CameraLook, config: CameraRigConfig): CameraPose {
  const pivot: Vec3 = { x: look.feet.x, y: look.feet.y + config.eyeHeight, z: look.feet.z }
  const forward = cameraForward(look.yaw, look.pitch)
  return {
    mode: 'first',
    position: { ...pivot },
    target: lookAtPoint(pivot, forward, 1),
    forward,
    pivot,
    armLength: 0,
    desiredArmLength: 0,
    blocked: false,
    desiredPosition: { ...pivot },
    hitDistance: null,
  }
}

export interface ThirdPersonTarget {
  pivot: Vec3
  aimOrigin: Vec3
  forward: Vec3
  desiredPosition: Vec3
  /** Pivot -> desiredPosition distance (>= armLength when shoulderOffset != 0). */
  desiredDistance: number
}

/** Desired third-person camera placement before any collision query. */
export function thirdPersonTarget(look: CameraLook, config: CameraRigConfig): ThirdPersonTarget {
  const forward = cameraForward(look.yaw, look.pitch)
  const right = cameraRight(look.yaw)
  const pivot: Vec3 = { x: look.feet.x, y: look.feet.y + config.pivotHeight, z: look.feet.z }
  const aimOrigin: Vec3 = {
    x: pivot.x + right.x * config.shoulderOffset,
    y: pivot.y + right.y * config.shoulderOffset,
    z: pivot.z + right.z * config.shoulderOffset,
  }
  const desiredPosition: Vec3 = {
    x: aimOrigin.x - forward.x * config.armLength,
    y: aimOrigin.y - forward.y * config.armLength,
    z: aimOrigin.z - forward.z * config.armLength,
  }
  return { pivot, aimOrigin, forward, desiredPosition, desiredDistance: distance(pivot, desiredPosition) }
}

export interface SpringArmStep {
  /** Arm length to use this update. */
  armLength: number
  /** True when collision limits the arm below the desired distance. */
  blocked: boolean
  /** Hit distance from the pivot (null when no hit / no query). */
  hitDistance: number | null
}

/**
 * Spring-arm length update.
 *
 *  - Pull-in is immediate (a frame of lag would put the camera inside the wall).
 *  - Extension recovers at recoverSpeed m/s once the ray is clear.
 *  - allowed = hit - collisionRadius; a hit closer than collisionRadius collapses the
 *    arm towards MIN_SPRING_ARM (never past the wall), never above desiredDistance.
 *  - Start with armLength = Infinity to snap to the resolved length on the first update.
 */
export function stepSpringArm(
  armLength: number,
  desiredDistance: number,
  hitDistance: number | null,
  config: CameraRigConfig,
  dt: number,
): SpringArmStep {
  const hasHit = hitDistance !== null && Number.isFinite(hitDistance) && hitDistance < desiredDistance
  const allowed = hasHit
    ? Math.min(desiredDistance, Math.max(MIN_SPRING_ARM, hitDistance - config.collisionRadius))
    : desiredDistance
  const previous = Number.isFinite(armLength) ? Math.max(MIN_SPRING_ARM, armLength) : allowed
  let next: number
  if (allowed < previous) next = allowed
  else next = Math.min(allowed, previous + config.recoverSpeed * Math.max(0, dt))
  next = Math.max(MIN_SPRING_ARM, Math.min(desiredDistance, next))
  return { armLength: next, blocked: hasHit && allowed < desiredDistance - 1e-9, hitDistance: hasHit ? hitDistance : null }
}
