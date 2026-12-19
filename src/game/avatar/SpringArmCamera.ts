/**
 * Third-person spring-arm camera with a sphere-cast collision probe.
 *
 * The camera orbits a head-height target. Its arm is shortened whenever a
 * probe sphere of `sphereRadius` would touch a registered collider: one centre
 * ray plus four offset rays form a cheap sphere cast. A second guard lifts the
 * camera above a caller-supplied ground sampler. Shortening is immediate
 * (never clips through), lengthening is damped (no pop).
 */
import * as THREE from 'three'

export interface SpringArmCameraOptions {
  fov?: number
  near?: number
  far?: number
  /** Rest arm length in metres. Default 4.6. */
  distance?: number
  /** Never shorten below this. Default 0.8. */
  minDistance?: number
  /** Rest target height above the feet (shoulder/head line). Default 1.35. */
  targetHeight?: number
  /** Camera elevation above the target in radians. Default 0.22. */
  pitch?: number
  /** Orbit azimuth in radians. Camera offset x = sin(yaw)*cos(pitch)*arm, z = cos(yaw)*cos(pitch)*arm. */
  yaw?: number
  /** Radius of the collision probe sphere. 0 disables the cast. Default 0.28. */
  sphereRadius?: number
  /** Minimum camera height above sampled ground. Default 0.35. */
  groundClearance?: number
  /** Damping rate for lengthening the arm / smoothing the target (1/s). Default 9. */
  armDamping?: number
  targetDamping?: number
  /** Objects tested by the sphere cast (terrain, steps, boulders). Recursive. */
  collisionObjects?: THREE.Object3D[]
  /** Optional terrain height function used to keep the camera above the ground. */
  groundSampler?: ((x: number, z: number) => number | null) | null
  maxPitch?: number
  minPitch?: number
}

export interface SpringArmPose {
  yaw?: number
  pitch?: number
  targetHeight?: number
  distance?: number
}

export interface SpringArmResult {
  armLength: number
  restLength: number
  blocked: boolean
  cameraPosition: THREE.Vector3
}

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const clamp = THREE.MathUtils.clamp

export class SpringArmCamera {
  readonly camera: THREE.PerspectiveCamera
  readonly options: Required<SpringArmCameraOptions>

  yaw: number
  pitch: number
  targetHeight: number
  distance: number
  /** Current (possibly shortened) arm length. */
  armLength: number
  /** True while the collision probe shortens the arm. */
  blocked = false

  private collisionObjects: THREE.Object3D[]
  private groundSampler: ((x: number, z: number) => number | null) | null
  private readonly raycaster = new THREE.Raycaster()
  private readonly smoothTarget = new THREE.Vector3()
  private readonly lastTarget = new THREE.Vector3()
  private hasTarget = false
  private readonly tmpDir = new THREE.Vector3()
  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpSide = new THREE.Vector3()
  private readonly tmpUp = new THREE.Vector3()

  constructor(options: SpringArmCameraOptions = {}) {
    this.options = {
      fov: options.fov ?? 52,
      near: options.near ?? 0.12,
      far: options.far ?? 900,
      distance: options.distance ?? 4.6,
      minDistance: options.minDistance ?? 0.8,
      targetHeight: options.targetHeight ?? 1.35,
      pitch: options.pitch ?? 0.22,
      yaw: options.yaw ?? Math.PI,
      sphereRadius: options.sphereRadius ?? 0.28,
      groundClearance: options.groundClearance ?? 0.35,
      armDamping: options.armDamping ?? 9,
      targetDamping: options.targetDamping ?? 12,
      collisionObjects: options.collisionObjects ?? [],
      groundSampler: options.groundSampler ?? null,
      maxPitch: options.maxPitch ?? 1.12,
      minPitch: options.minPitch ?? -0.2,
    }
    this.camera = new THREE.PerspectiveCamera(this.options.fov, 16 / 9, this.options.near, this.options.far)
    this.yaw = this.options.yaw
    this.pitch = this.options.pitch
    this.targetHeight = this.options.targetHeight
    this.distance = this.options.distance
    this.armLength = this.options.distance
    this.collisionObjects = [...this.options.collisionObjects]
    this.groundSampler = this.options.groundSampler
  }

  setColliders(objects: THREE.Object3D[]): void {
    this.collisionObjects = [...objects]
  }

  setGroundSampler(sampler: ((x: number, z: number) => number | null) | null): void {
    this.groundSampler = sampler
  }

  /** Apply orbit / pitch / arm-length changes (e.g. from mouse drag or wheel). */
  setPose(pose: SpringArmPose): void {
    if (pose.yaw !== undefined) this.yaw = pose.yaw
    if (pose.pitch !== undefined) this.pitch = clamp(pose.pitch, this.options.minPitch, this.options.maxPitch)
    if (pose.targetHeight !== undefined) this.targetHeight = pose.targetHeight
    if (pose.distance !== undefined) {
      this.distance = clamp(pose.distance, this.options.minDistance, 12)
      this.options.distance = this.distance
    }
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    this.yaw += deltaYaw
    this.pitch = clamp(this.pitch + deltaPitch, this.options.minPitch, this.options.maxPitch)
  }

  reset(target?: THREE.Vector3): void {
    this.hasTarget = false
    this.armLength = this.distance
    this.blocked = false
    if (target) {
      this.lastTarget.copy(target)
      this.smoothTarget.copy(target)
    }
  }

  /**
   * Update the camera for one frame.
   * @param dt seconds since the previous update.
   * @param feetTarget world position of the avatar's feet (ground contact).
   * @param pose optional per-frame orbit overrides.
   */
  update(dt: number, feetTarget: THREE.Vector3, pose: SpringArmPose = {}): SpringArmResult {
    if (pose.yaw !== undefined) this.yaw = pose.yaw
    if (pose.pitch !== undefined) this.pitch = clamp(pose.pitch, this.options.minPitch, this.options.maxPitch)
    if (pose.targetHeight !== undefined) this.targetHeight = pose.targetHeight
    if (pose.distance !== undefined) {
      this.distance = clamp(pose.distance, this.options.minDistance, 12)
      this.options.distance = this.distance
    }
    const step = Math.max(0, Math.min(dt, 0.1))

    this.tmpPos.set(feetTarget.x, feetTarget.y + this.targetHeight, feetTarget.z)
    if (!this.hasTarget || this.lastTarget.distanceToSquared(feetTarget) > 64) {
      this.smoothTarget.copy(this.tmpPos)
      this.armLength = this.distance
      this.hasTarget = true
    } else {
      this.smoothTarget.x = THREE.MathUtils.damp(this.smoothTarget.x, this.tmpPos.x, this.options.targetDamping, step)
      this.smoothTarget.y = THREE.MathUtils.damp(this.smoothTarget.y, this.tmpPos.y, this.options.targetDamping, step)
      this.smoothTarget.z = THREE.MathUtils.damp(this.smoothTarget.z, this.tmpPos.z, this.options.targetDamping, step)
    }
    this.lastTarget.copy(feetTarget)

    const dir = this.tmpDir.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    )
    let allowed = this.distance
    if (this.options.sphereRadius > 0 && this.collisionObjects.length > 0) {
      allowed = Math.min(allowed, this.sphereCast(this.smoothTarget, dir, this.distance))
    }
    const targetArm = clamp(allowed, 0.05, this.distance)
    if (targetArm < this.armLength) {
      this.armLength = targetArm
    } else {
      this.armLength = THREE.MathUtils.damp(this.armLength, targetArm, this.options.armDamping, step)
    }
    this.blocked = this.armLength < this.distance - 0.05

    const pos = this.tmpPos.copy(this.smoothTarget).addScaledVector(dir, Math.max(this.armLength, this.options.minDistance * 0.5))
    if (this.groundSampler) {
      const ground = this.groundSampler(pos.x, pos.z)
      if (ground !== null && Number.isFinite(ground)) {
        pos.y = Math.max(pos.y, ground + this.options.groundClearance)
      }
    }
    this.camera.position.copy(pos)
    this.camera.lookAt(this.smoothTarget)
    return { armLength: this.armLength, restLength: this.distance, blocked: this.blocked, cameraPosition: pos.clone() }
  }

  /**
   * Sphere-cast along `dir` from `origin`: a centre ray plus four rays offset
   * by the probe radius in the plane perpendicular to the arm. Returns the
   * longest collision-free arm length (<= maxDist).
   */
  sphereCast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    const r = this.options.sphereRadius
    if (r <= 0) return maxDist
    this.tmpSide.crossVectors(dir, WORLD_UP)
    if (this.tmpSide.lengthSq() < 1e-6) this.tmpSide.set(1, 0, 0)
    this.tmpSide.normalize()
    this.tmpUp.crossVectors(this.tmpSide, dir).normalize()
    const offsets: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
    let allowed = maxDist
    for (const [ox, oy] of offsets) {
      this.raycaster.set(origin, dir)
      this.raycaster.near = 0
      this.raycaster.far = maxDist + r
      this.raycaster.params.Line = { threshold: 0.1 }
      const rayOrigin = this.raycaster.ray.origin
      rayOrigin.addScaledVector(this.tmpSide, ox * r).addScaledVector(this.tmpUp, oy * r)
      const hits = this.raycaster.intersectObjects(this.collisionObjects, true)
      for (const hit of hits) {
        if (hit.distance < allowed) allowed = Math.max(0, hit.distance - 0.04)
        break
      }
    }
    return allowed
  }
}
