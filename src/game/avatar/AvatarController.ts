/**
 * M11-D avatar controller: "泰山行者 · 云阶" (KayKit Adventurers Rogue_Hooded, CC0).
 *
 * Owns a loaded glTF rig plus three AnimationActions (Idle / Walk / Run) and
 * switches between them from horizontal speed. Playback rate follows actual
 * speed and slope; the model leans into the slope and snaps to a caller-supplied
 * ground height. No physics: the caller (hike/game runtime) owns X/Z movement,
 * collision and the ground sampler; this class owns the visual locomotion.
 */
import * as THREE from 'three'

export type AvatarLocomotionState = 'idle' | 'walk' | 'run'

/** The shape both GLTFLoader results and test doubles satisfy. */
export interface AvatarGltfLike {
  scene: THREE.Object3D
  animations: THREE.AnimationClip[]
}

export interface AvatarControllerOptions {
  /** Public clip names in the GLB (defaults: Idle / Walk / Run). */
  clipNames?: Partial<Record<AvatarLocomotionState, string>>
  /** Height (m) the rig is normalised to; default 1.72 (typical adult on the trail). */
  modelHeight?: number
  /** Reference ground speed (m/s) at which the walk clip plays at timeScale 1. */
  walkSpeed?: number
  /** Reference ground speed (m/s) at which the run clip plays at timeScale 1. */
  runSpeed?: number
  /** Below this speed the avatar is idle. Default 0.25 m/s. */
  walkThreshold?: number
  /** At or above this speed the avatar runs. Default 2.7 m/s. */
  runThreshold?: number
  /** Cross-fade seconds between states. Default 0.16. */
  crossFadeSeconds?: number
  /** Clamp for playback timeScale. Default [0.55, 1.8]. */
  minTimeScale?: number
  maxTimeScale?: number
  /** Slope response: timeScale *= 1 + clamp(slopeRadians, ±0.45) * slopeGain. Default 0.5. */
  slopeGain?: number
  /** Forward body lean per radian of slope. Default 0.32; capped at 0.35 rad (20°). */
  leanGain?: number
  maxLeanRadians?: number
  /** Damping rate for the lean (1/s). Default 10. */
  leanDamping?: number
  /** Yaw applied to the model inside the root (if the source GLB does not face +Z). Default 0. */
  modelYawOffset?: number
  /** Node names hidden after load (e.g. extras). Default []. */
  hideNodes?: string[]
}

export interface AvatarMoveInput {
  /** Horizontal speed in m/s (always >= 0). */
  speed: number
  /** Ground slope under the avatar in radians, positive uphill. Default 0. */
  slopeRadians?: number
  /** World Y of the ground under the feet. Omit to keep the previous ground height. */
  groundY?: number
  /** World yaw of the avatar heading in radians (0 faces +Z, + rotates towards +X). */
  heading?: number
  /** World X of the avatar root. Omit to keep the previous X. */
  x?: number
  /** World Z of the avatar root. Omit to keep the previous Z. */
  z?: number
}

export interface AvatarSnapshot {
  state: AvatarLocomotionState
  speed: number
  timeScale: number
  slopeDegrees: number
  heading: number
  groundY: number
  clipTime: number
  weights: Record<AvatarLocomotionState, number>
}

const clamp = THREE.MathUtils.clamp

export class AvatarController {
  /** World transform owner: position it at (x, groundY, z) and set rotation.y = heading. */
  readonly root = new THREE.Group()
  /** Root of the loaded glTF scene (normalised to modelHeight, feet at local y=0). */
  readonly model: THREE.Object3D
  readonly mixer: THREE.AnimationMixer
  readonly actions: Record<AvatarLocomotionState, THREE.AnimationAction>

  state: AvatarLocomotionState = 'idle'
  speed = 0
  slopeRadians = 0
  heading = 0
  groundY = 0
  timeScale = 1

  private readonly leanPivot = new THREE.Group()
  private readonly modelPivot = new THREE.Group()
  private readonly options: Required<AvatarControllerOptions>

  constructor(gltf: AvatarGltfLike, options: AvatarControllerOptions = {}) {
    this.options = {
      clipNames: options.clipNames ?? {},
      modelHeight: options.modelHeight ?? 1.72,
      walkSpeed: options.walkSpeed ?? 1.35,
      runSpeed: options.runSpeed ?? 4.0,
      walkThreshold: options.walkThreshold ?? 0.25,
      runThreshold: options.runThreshold ?? 2.7,
      crossFadeSeconds: options.crossFadeSeconds ?? 0.16,
      minTimeScale: options.minTimeScale ?? 0.55,
      maxTimeScale: options.maxTimeScale ?? 1.8,
      slopeGain: options.slopeGain ?? 0.5,
      leanGain: options.leanGain ?? 0.32,
      maxLeanRadians: options.maxLeanRadians ?? 0.35,
      leanDamping: options.leanDamping ?? 10,
      modelYawOffset: options.modelYawOffset ?? 0,
      hideNodes: options.hideNodes ?? [],
    }
    this.model = gltf.scene

    for (const name of this.options.hideNodes) {
      this.model.traverse((node) => {
        if (node.name === name) node.visible = false
      })
    }

    // Normalise scale to a human height and put the feet on local y=0, centred on x/z.
    this.model.updateMatrixWorld(true)
    const rawBox = new THREE.Box3().setFromObject(this.model)
    const rawSize = rawBox.getSize(new THREE.Vector3())
    const scale = this.options.modelHeight / Math.max(rawSize.y, 1e-4)
    this.model.scale.multiplyScalar(scale)
    this.model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(this.model)
    this.model.position.x -= (box.min.x + box.max.x) / 2
    this.model.position.z -= (box.min.z + box.max.z) / 2
    this.model.position.y -= box.min.y

    // root(yaw + ground position) -> leanPivot(pitch) -> modelPivot(modelYawOffset) -> glTF scene
    this.modelPivot.rotation.y = this.options.modelYawOffset
    this.modelPivot.add(this.model)
    this.leanPivot.add(this.modelPivot)
    this.root.add(this.leanPivot)

    this.mixer = new THREE.AnimationMixer(this.model)
    const actions = {} as Record<AvatarLocomotionState, THREE.AnimationAction>
    for (const state of ['idle', 'walk', 'run'] as const) {
      const wanted = this.options.clipNames[state] ?? state[0].toUpperCase() + state.slice(1)
      const clip = gltf.animations.find((c) => c.name === wanted)
      if (!clip) {
        const available = gltf.animations.map((c) => c.name).join(', ')
        throw new Error(`AvatarController: clip "${wanted}" not found (available: ${available})`)
      }
      const action = this.mixer.clipAction(clip)
      action.enabled = true
      action.setEffectiveWeight(state === 'idle' ? 1 : 0)
      action.setEffectiveTimeScale(1)
      actions[state] = action
    }
    this.actions = actions
    this.actions.idle.play()
  }

  /**
   * Advance the state machine and mixer for one frame.
   * @param dt frame seconds (clamp to <= 0.1 at the call site to survive tab switches).
   * @param input speed, slope, ground height and heading for this frame.
   * @returns the state selected for this frame.
   */
  update(dt: number, input: AvatarMoveInput): AvatarLocomotionState {
    const step = Math.max(0, Math.min(dt, 0.1))
    const speed = Math.max(0, input.speed)
    this.speed = speed
    this.slopeRadians = input.slopeRadians ?? 0
    if (input.heading !== undefined) {
      this.heading = input.heading
      this.root.rotation.y = input.heading
    }
    if (input.x !== undefined) this.root.position.x = input.x
    if (input.z !== undefined) this.root.position.z = input.z
    if (input.groundY !== undefined) {
      this.groundY = input.groundY
      this.root.position.y = input.groundY
    }

    const next: AvatarLocomotionState = speed >= this.options.runThreshold ? 'run' : speed >= this.options.walkThreshold ? 'walk' : 'idle'
    if (next !== this.state) this.transition(next)

    const reference = this.state === 'run' ? this.options.runSpeed : this.state === 'walk' ? this.options.walkSpeed : 1
    const slopeFactor = 1 + clamp(this.slopeRadians, -0.45, 0.45) * this.options.slopeGain
    this.timeScale =
      this.state === 'idle'
        ? 1
        : clamp((speed / reference) * slopeFactor, this.options.minTimeScale, this.options.maxTimeScale)
    this.actions[this.state].setEffectiveTimeScale(this.timeScale)

    const leanTarget = clamp(this.slopeRadians * this.options.leanGain, -this.options.maxLeanRadians, this.options.maxLeanRadians)
    this.leanPivot.rotation.x = THREE.MathUtils.damp(this.leanPivot.rotation.x, leanTarget, this.options.leanDamping, step)
    this.mixer.update(step)
    return this.state
  }

  /** Force a state without changing speed (QA / cinematic poses). */
  setState(next: AvatarLocomotionState): void {
    if (next !== this.state) this.transition(next)
  }

  /** Current HUD/QA snapshot. */
  snapshot(): AvatarSnapshot {
    const weights = { idle: 0, walk: 0, run: 0 } as Record<AvatarLocomotionState, number>
    for (const state of ['idle', 'walk', 'run'] as const) weights[state] = this.actions[state].getEffectiveWeight()
    return {
      state: this.state,
      speed: this.speed,
      timeScale: this.timeScale,
      slopeDegrees: (this.slopeRadians * 180) / Math.PI,
      heading: this.heading,
      groundY: this.root.position.y,
      clipTime: this.actions[this.state].time,
      weights,
    }
  }

  /** Stop actions and detach the root (geometry is caller-owned and not disposed here). */
  dispose(): void {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.root.removeFromParent()
  }

  private transition(next: AvatarLocomotionState): void {
    const prev = this.actions[this.state]
    const nextAction = this.actions[next]
    const fade = this.options.crossFadeSeconds
    nextAction.reset()
    nextAction.setEffectiveWeight(1)
    nextAction.setEffectiveTimeScale(1)
    nextAction.play()
    if (fade > 0) nextAction.crossFadeFrom(prev, fade, false)
    else prev.stop()
    this.state = next
  }
}
