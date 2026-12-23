import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { CONTACT, RAY_MASK } from '../world/colliderProxy.ts'
import {
  DEFAULT_CAMERA_RIG_CONFIG,
  firstPersonPose,
  lookAtPoint,
  stepSpringArm,
  thirdPersonTarget,
  type CameraLook,
  type CameraMode,
  type CameraPose,
  type CameraRayHit,
  type CameraRaycast,
  type CameraRigConfig,
  type Vec3,
} from './camera.ts'

/**
 * B5 camera rig — first person / third person with a collision-aware spring arm.
 *
 * `CameraRig.update(look, dt)` is pure simulation: it takes feet + yaw + pitch and
 * returns a CameraPose. `createHavokCameraRaycast(scene)` feeds the spring arm with
 * real physics raycasts (CAMERA membership, RAY_MASK: ground/solid/rail/door block,
 * water/trigger sensors never do). `applyCameraPose(camera, pose)` writes the pose
 * to an existing Babylon FreeCamera.
 *
 * The app (src/game/app.ts) is not wired here: pass the pose from
 * `update(this.player.feet, this.input.yaw, this.input.pitch, dt)` into
 * `applyCameraPose(this.camera, pose)` when integrating.
 */

/** Physical ray query: camera channel against blocking layers only (no sensors). */
export const CAMERA_RAY_QUERY = Object.freeze({
  membership: CONTACT.camera,
  collideWith: RAY_MASK,
  shouldHitTriggers: false,
})

/** Build the spring-arm raycast from the scene's Havok physics engine. */
export function createHavokCameraRaycast(scene: Scene): CameraRaycast {
  return (from: Vec3, to: Vec3): CameraRayHit | null => {
    const physics = scene.getPhysicsEngine()
    if (!physics) return null
    const hit = physics.raycast(
      new Vector3(from.x, from.y, from.z),
      new Vector3(to.x, to.y, to.z),
      { membership: CAMERA_RAY_QUERY.membership, collideWith: CAMERA_RAY_QUERY.collideWith, shouldHitTriggers: CAMERA_RAY_QUERY.shouldHitTriggers },
    )
    if (!hit.hasHit) return null
    return {
      distance: hit.hitDistance,
      normal: { x: hit.hitNormalWorld.x, y: hit.hitNormalWorld.y, z: hit.hitNormalWorld.z },
      point: { x: hit.hitPointWorld.x, y: hit.hitPointWorld.y, z: hit.hitPointWorld.z },
    }
  }
}

export interface CameraRigOptions {
  config?: Partial<CameraRigConfig>
  /** Default first person (the pre-B5 app camera); switch to 'third' for the spring arm. */
  mode?: CameraMode
  /** Collision raycast; null = unobstructed camera (useful in tests / no-physics scenes). */
  raycast?: CameraRaycast | null
}

export class CameraRig {
  readonly config: CameraRigConfig
  private _mode: CameraMode
  private _armLength = Number.POSITIVE_INFINITY
  private _raycast: CameraRaycast | null
  private _lastPose: CameraPose | null = null

  constructor(options: CameraRigOptions = {}) {
    this.config = Object.freeze({ ...DEFAULT_CAMERA_RIG_CONFIG, ...options.config })
    this._mode = options.mode ?? 'first'
    this._raycast = options.raycast ?? null
  }

  get mode(): CameraMode { return this._mode }
  get raycast(): CameraRaycast | null { return this._raycast }
  get lastPose(): CameraPose | null { return this._lastPose }
  /** Current smoothed spring-arm length (pivot to camera, metres); Infinity until the first third-person update. */
  get armLength(): number { return this._armLength }

  setRaycast(raycast: CameraRaycast | null): void {
    this._raycast = raycast
  }

  setMode(mode: CameraMode): void {
    if (mode === this._mode) return
    this._mode = mode
    // Re-entering third person starts from the collision-resolved full arm length
    // (the first update snaps to min(desired, hit - collisionRadius)).
    if (mode === 'third') this._armLength = Number.POSITIVE_INFINITY
  }

  toggleMode(): CameraMode {
    this.setMode(this._mode === 'first' ? 'third' : 'first')
    return this._mode
  }

  /** Forget the smoothed arm so the next third-person update starts fully resolved. */
  reset(): void {
    this._armLength = Number.POSITIVE_INFINITY
    this._lastPose = null
  }

  /**
   * Solve the camera pose for this tick.
   * @param look feet position + camera yaw/pitch
   * @param dt seconds since the previous update (spring-arm recovery speed only)
   * @param raycast optional per-call override of the rig raycast
   */
  update(look: CameraLook, dt: number, raycast: CameraRaycast | null = this._raycast): CameraPose {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0
    if (this._mode === 'first') {
      const pose = firstPersonPose(look, this.config)
      this._lastPose = pose
      return pose
    }

    const target = thirdPersonTarget(look, this.config)
    let hitDistance: number | null = null
    if (raycast) {
      const hit = raycast(target.pivot, target.desiredPosition)
      if (hit && Number.isFinite(hit.distance) && hit.distance >= 0) hitDistance = hit.distance
    }

    const step = stepSpringArm(this._armLength, target.desiredDistance, hitDistance, this.config, safeDt)
    this._armLength = step.armLength
    const ratio = target.desiredDistance > 1e-9 ? step.armLength / target.desiredDistance : 0
    const p = target.pivot
    const d = target.desiredPosition
    const position: Vec3 = ratio >= 1
      ? { x: d.x, y: d.y, z: d.z }
      : { x: p.x + (d.x - p.x) * ratio, y: p.y + (d.y - p.y) * ratio, z: p.z + (d.z - p.z) * ratio }

    const pose: CameraPose = {
      mode: 'third',
      position,
      target: lookAtPoint(position, target.forward, this.config.lookAhead),
      forward: target.forward,
      pivot: target.pivot,
      armLength: step.armLength,
      desiredArmLength: target.desiredDistance,
      blocked: step.blocked,
      desiredPosition: target.desiredPosition,
      hitDistance: step.hitDistance,
    }
    this._lastPose = pose
    return pose
  }
}

/** Convenience: a CameraRig whose spring arm raycasts against the scene's Havok colliders. */
export function createHavokCameraRig(scene: Scene, options: Omit<CameraRigOptions, 'raycast'> = {}): CameraRig {
  return new CameraRig({ ...options, raycast: createHavokCameraRaycast(scene) })
}

export interface CameraPoseTarget {
  position: { set(x: number, y: number, z: number): void }
  setTarget(target: Vector3): void
}

/** Write a solved B5 pose onto an existing Babylon camera (FreeCamera / TargetCamera compatible). */
export function applyCameraPose(camera: CameraPoseTarget, pose: CameraPose): void {
  camera.position.set(pose.position.x, pose.position.y, pose.position.z)
  camera.setTarget(new Vector3(pose.target.x, pose.target.y, pose.target.z))
}
