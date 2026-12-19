/**
 * M11-D v2 avatar controller — "泰山行者 · 云阶" (Microsoft Rocketbox, MIT).
 *
 * Owns a 1.75 m realistic human rig, seven retargeted Rocketbox clips and the
 * locomotion state machine:
 *   Idle / Walk / Run by ground speed,
 *   TurnLeft / TurnRight when pivoting in place (with root-yaw compensation),
 *   Jump while the caller reports / the vertical input implies airborne time.
 *
 * Playback rate is matched to each clip's natural ground speed (Walk 1.495,
 * Run 5.839, WalkSlow 1.012, RunJog 2.88 m/s) so stride and travel agree;
 * slope modulates cadence and leans the body; heading changes bank the body.
 * The caller still owns X/Z movement, collision, jump physics and the ground
 * sampler: this class only synchronises the visual locomotion.
 */
import * as THREE from 'three'

export type AvatarLocomotionState = 'idle' | 'walk' | 'run' | 'turnLeft' | 'turnRight' | 'jump'

/** An optional attachment (e.g. the simulated cloak) driven after each pose update. */
export interface AvatarUpdatable {
  update(dt: number, avatar: AvatarController): void
}

/** The shape both GLTFLoader results and test doubles satisfy. */
export interface AvatarGltfLike {
  scene: THREE.Object3D
  animations: THREE.AnimationClip[]
}

export interface AvatarControllerOptions {
  /** English clip names inside the merged GLB (defaults in CLIP_NAMES). */
  clipNames?: Partial<Record<AvatarLocomotionState | 'walkSlow' | 'runJog', string>>
  /** Height (m) the rig is normalised to; default 1.75. */
  modelHeight?: number
  /** Legacy fields kept so existing call sites compile; natural clip speeds are used instead. */
  walkSpeed?: number
  runSpeed?: number
  /** Below this speed the avatar is idle. Default 0.25 m/s. */
  walkThreshold?: number
  /** At or above this speed the avatar runs. Default 3.6 m/s (game walk = 2.7, run = 6.0). */
  runThreshold?: number
  crossFadeSeconds?: number
  minTimeScale?: number
  maxTimeScale?: number
  /** Uphill timeScale factor: 1 + clamp(slopeRadians, ±0.45) * slopeGain. Default 0.5. */
  slopeGain?: number
  /** Forward body lean per radian of slope. Default 0.16; capped by maxLeanRadians. */
  leanGain?: number
  maxLeanRadians?: number
  /** Sideways bank per rad/s of heading change (walk/run only). Default 0.07. */
  bankGain?: number
  maxBankRadians?: number
  /** Pivot-in-place turn detection: |turnRate| above this (rad/s) while speed < turnMinSpeed. */
  turnThreshold?: number
  turnMinSpeed?: number
  /** Fallback jump detection threshold (legacy; current inference uses a rising window). */
  jumpUpSpeed?: number
  /** Damping rate for small ground-height steps (stairs) — 0 snaps. Default 16 /s. */
  groundDamping?: number
  /** Damping rate for slope changes (jitter / stair ends). Default 8 /s. */
  slopeDamping?: number
  /** Turn the visible facing toward the actual travel direction (A/D strafe, W+A/W+D diagonals). Default true. */
  faceMovement?: boolean
  /** How fast facing follows a new travel direction (1/s). Default 10. */
  faceTurnRate?: number
  leanDamping?: number
  /** Yaw applied to the model inside the root (source GLB faces +Z, so 0). */
  modelYawOffset?: number
  hideNodes?: string[]
  /** Natural ground speeds (m/s) of the locomotion clips, for timeScale 1. */
  clipSpeeds?: Partial<{ walk: number; run: number; walkSlow: number; runJog: number }>
}

export interface AvatarMoveInput {
  /** Horizontal speed in m/s (>= 0). */
  speed: number
  /** Ground slope in radians, positive uphill. Default 0. */
  slopeRadians?: number
  /** World Y of the ground/feet. Omit to keep previous. */
  groundY?: number
  /** World yaw of the avatar heading in radians (0 faces +Z, + turns left). */
  heading?: number
  /** World X / Z of the avatar root. */
  x?: number
  z?: number
  /** Explicit airborne flag from the physics controller (preferred). */
  airborne?: boolean
  /** Explicit vertical velocity in m/s (positive up). */
  verticalVelocity?: number
  /** Explicit jump edge (start a jump this frame). */
  jump?: boolean
}

export interface AvatarSnapshot {
  state: AvatarLocomotionState
  clip: string
  speed: number
  timeScale: number
  slopeDegrees: number
  /** Visible facing in radians (0 faces +Z, + turns left). Follows travel direction when moving. */
  heading: number
  /** Heading the caller passed in (camera-forward / steering target) before facing follows movement. */
  inputHeading: number
  groundY: number
  groundTargetY: number
  clipTime: number
  turnRate: number
  jumpElapsed: number
  weights: Record<string, number>
  jumpStarts: number
  debugJump: { rise: number; expected: number; span: number; vyInf: number }
}

const CLIP_NAMES = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  turnLeft: 'TurnLeft',
  turnRight: 'TurnRight',
  jump: 'Jump',
  walkSlow: 'WalkSlow',
  runJog: 'RunJog',
} as const

const clamp = THREE.MathUtils.clamp

function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

function dampAngle(from: number, to: number, lambda: number, dt: number): number {
  return from + angleDelta(from, to) * (1 - Math.exp(-lambda * dt))
}

/** Sample a quaternion track (values are x,y,z,w) at time t. */
function sampleQuat(track: THREE.KeyframeTrack, t: number, out: THREE.Quaternion): THREE.Quaternion {
  const times = track.times
  const v = track.values
  const n = times.length
  if (n === 0) return out.identity()
  if (t <= times[0]) return out.fromArray(v, 0)
  if (t >= times[n - 1]) return out.fromArray(v, (n - 1) * 4)
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid
  }
  const alpha = (t - times[lo]) / Math.max(times[hi] - times[lo], 1e-6)
  out.fromArray(v, lo * 4)
  const q2 = new THREE.Quaternion().fromArray(v, hi * 4)
  out.slerp(q2, alpha)
  return out.normalize()
}

interface TurnCurve {
  times: Float32Array
  yaw: Float32Array
  duration: number
  /** natural yaw rate in rad/s at timeScale 1 */
  rate: number
}

/** Extract the world-yaw curve of the pelvis from a pivot clip (for root compensation). */
function buildTurnCurve(clip: THREE.AnimationClip): TurnCurve | null {
  let track: THREE.KeyframeTrack | null = null
  for (const tr of clip.tracks) {
    if (tr.name.endsWith('.quaternion') && /Bip01[_ ]?Pelvis/i.test(tr.name)) {
      track = tr
      break
    }
  }
  if (!track) return null
  const duration = clip.duration
  const n = 49
  const times = new Float32Array(n)
  const yaw = new Float32Array(n)
  const q = new THREE.Quaternion()
  const q0 = new THREE.Quaternion()
  let first = 0
  for (let i = 0; i < n; i++) {
    const t = (duration * i) / (n - 1)
    times[i] = t
    sampleQuat(track, t, q)
    if (i === 0) {
      q0.copy(q)
      const v0 = new THREE.Vector3(0, 0, 1).applyQuaternion(q0)
      first = Math.atan2(v0.x, v0.z)
      yaw[i] = 0
    } else {
      const vt = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
      let d = Math.atan2(vt.x, vt.z) - first
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      yaw[i] = d
    }
  }
  return { times, yaw, duration, rate: Math.abs(yaw[n - 1]) / Math.max(duration, 1e-4) }
}

function sampleCurve(curve: TurnCurve, t: number): number {
  const { times, yaw } = curve
  const n = times.length
  if (t <= times[0]) return yaw[0]
  if (t >= times[n - 1]) return yaw[n - 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid
  }
  const a = (t - times[lo]) / Math.max(times[hi] - times[lo], 1e-6)
  return yaw[lo] + (yaw[hi] - yaw[lo]) * a
}

export class AvatarController {
  /** World transform owner: position it at (x, groundY, z) and set rotation.y = heading. */
  readonly root = new THREE.Group()
  /** Root of the loaded glTF scene (normalised to modelHeight, feet at local y=0). */
  readonly model: THREE.Object3D
  readonly mixer: THREE.AnimationMixer
  /** Clip name -> action (all clips in the merged GLB). */
  readonly actions = new Map<string, THREE.AnimationAction>()
  /** Optional cloak / attachment driven after each pose update (set by dressXingzhe). */
  cloak: AvatarUpdatable | null = null

  state: AvatarLocomotionState = 'idle'
  speed = 0
  slopeRadians = 0
  heading = 0
  groundY = 0
  timeScale = 1
  turnRate = 0
  activeClip = ''

  private readonly leanPivot = new THREE.Group()
  private readonly modelPivot = new THREE.Group()
  private readonly options: Required<Omit<AvatarControllerOptions, 'clipNames' | 'clipSpeeds' | 'walkSpeed' | 'runSpeed'>> & {
    clipNames: Record<string, string>
    clipSpeeds: { walk: number; run: number; walkSlow: number; runJog: number }
  }
  private readonly turnCurves = new Map<AvatarLocomotionState, TurnCurve>()
  private lastHeading: number | null = null
  /** Visible facing; follows the travel direction while moving. */
  facing = 0
  private facingReady = false
  private facingRate = 0
  private lastPosX: number | null = null
  private lastPosZ: number | null = null
  private prevGroundY: number | null = null
  private prevVy = 0
  private jumpElapsed = 0
  private jumpStartY = 0
  private jumpLanded = false
  private jumpWasInferred = false
  private groundWindow: Array<{ t: number; y: number }> = []
  private dbgRise = 0
  private dbgExpected = 0
  private dbgSpan = 0
  private dbgVyInf = 0
  private jumpStarts = 0
  private time = 0

  constructor(gltf: AvatarGltfLike, options: AvatarControllerOptions = {}) {
    this.options = {
      clipNames: {
        idle: options.clipNames?.idle ?? CLIP_NAMES.idle,
        walk: options.clipNames?.walk ?? CLIP_NAMES.walk,
        run: options.clipNames?.run ?? CLIP_NAMES.run,
        turnLeft: options.clipNames?.turnLeft ?? CLIP_NAMES.turnLeft,
        turnRight: options.clipNames?.turnRight ?? CLIP_NAMES.turnRight,
        jump: options.clipNames?.jump ?? CLIP_NAMES.jump,
        walkSlow: options.clipNames?.walkSlow ?? CLIP_NAMES.walkSlow,
        runJog: options.clipNames?.runJog ?? CLIP_NAMES.runJog,
      },
      clipSpeeds: {
        walk: options.clipSpeeds?.walk ?? 1.495,
        run: options.clipSpeeds?.run ?? 5.839,
        walkSlow: options.clipSpeeds?.walkSlow ?? 1.012,
        runJog: options.clipSpeeds?.runJog ?? 2.88,
      },
      modelHeight: options.modelHeight ?? 1.75,
      walkThreshold: options.walkThreshold ?? 0.25,
      runThreshold: options.runThreshold ?? 3.6,
      crossFadeSeconds: options.crossFadeSeconds ?? 0.18,
      minTimeScale: options.minTimeScale ?? 0.55,
      maxTimeScale: options.maxTimeScale ?? 1.8,
      slopeGain: options.slopeGain ?? 0.5,
      leanGain: options.leanGain ?? 0.16,
      maxLeanRadians: options.maxLeanRadians ?? 0.22,
      bankGain: options.bankGain ?? 0.07,
      maxBankRadians: options.maxBankRadians ?? 0.16,
      turnThreshold: options.turnThreshold ?? 0.7,
      turnMinSpeed: options.turnMinSpeed ?? 0.55,
      jumpUpSpeed: options.jumpUpSpeed ?? 2.2,
      groundDamping: options.groundDamping ?? 16,
      slopeDamping: options.slopeDamping ?? 8,
      faceMovement: options.faceMovement ?? true,
      faceTurnRate: options.faceTurnRate ?? 10,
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

    // Normalise scale to human height, feet on local y=0, centred on x/z.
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

    this.modelPivot.rotation.y = this.options.modelYawOffset
    this.modelPivot.add(this.model)
    this.leanPivot.add(this.modelPivot)
    this.root.add(this.leanPivot)

    this.mixer = new THREE.AnimationMixer(this.model)
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip)
      action.enabled = true
      action.setEffectiveWeight(0)
      action.setEffectiveTimeScale(1)
      this.actions.set(clip.name, action)
    }
    for (const key of ['turnLeft', 'turnRight', 'jump'] as const) {
      const name = this.options.clipNames[key]
      const a = this.actions.get(name)
      if (a) {
        a.setLoop(THREE.LoopOnce, 1)
        a.clampWhenFinished = true
      }
    }
    for (const key of ['turnLeft', 'turnRight'] as const) {
      const a = this.actions.get(this.options.clipNames[key])
      if (a) {
        const curve = buildTurnCurve(a.getClip())
        if (curve) this.turnCurves.set(key, curve)
      }
    }
    const idleName = this.options.clipNames.idle
    if (!this.actions.has(idleName)) {
      throw new Error('AvatarController: missing idle clip "' + idleName + '" (have: ' + [...this.actions.keys()].join(', ') + ')')
    }
    this.playClip(idleName, false)
    this.state = 'idle'
  }

  private playClip(name: string, fade: boolean): void {
    const next = this.actions.get(name)
    if (!next) return
    const prev = this.activeClip ? this.actions.get(this.activeClip) : undefined
    if (prev === next) return
    next.reset()
    next.setEffectiveWeight(1)
    next.setEffectiveTimeScale(1)
    next.play()
    if (prev && fade && this.options.crossFadeSeconds > 0) next.crossFadeFrom(prev, this.options.crossFadeSeconds, false)
    else if (prev) prev.stop()
    this.activeClip = name
  }

  /** Choose the clip for a state and speed. */
  private clipFor(state: AvatarLocomotionState, speed: number): string {
    const c = this.options.clipNames
    if (state === 'walk') return speed < 1.25 && this.actions.has(c.walkSlow) ? c.walkSlow : this.actions.has(c.walk) ? c.walk : c.idle
    if (state === 'run') return speed < 4.2 && this.actions.has(c.runJog) ? c.runJog : this.actions.has(c.run) ? c.run : c.walk
    if (state === 'turnLeft') return this.actions.has(c.turnLeft) ? c.turnLeft : c.idle
    if (state === 'turnRight') return this.actions.has(c.turnRight) ? c.turnRight : c.idle
    if (state === 'jump') return this.actions.has(c.jump) ? c.jump : speed >= this.options.runThreshold ? c.run : speed >= this.options.walkThreshold ? c.walk : c.idle
    return c.idle
  }

  private naturalSpeed(clip: string): number {
    const c = this.options.clipNames
    const s = this.options.clipSpeeds
    if (clip === c.walk) return s.walk
    if (clip === c.run) return s.run
    if (clip === c.walkSlow) return s.walkSlow
    if (clip === c.runJog) return s.runJog
    return 0
  }

  /**
   * Advance the state machine and mixer for one frame.
   * @param dt frame seconds (clamped to <= 0.1 inside).
   * @param input speed, slope, ground/feet position, heading and optional jump signals.
   * @returns the state selected for this frame.
   */
  update(dt: number, input: AvatarMoveInput): AvatarLocomotionState {
    const step = Math.max(0, Math.min(dt, 0.1))
    this.time += step
    const speed = Math.max(0, input.speed)
    this.speed = speed
    // slope smoothing: stairs / jittery raycast samples should not pop timeScale or lean
    const rawSlope = input.slopeRadians ?? 0
    if (this.options.slopeDamping > 0) this.slopeRadians = THREE.MathUtils.damp(this.slopeRadians, rawSlope, this.options.slopeDamping, step)
    else this.slopeRadians = rawSlope
    if (input.heading !== undefined) this.heading = input.heading
    if (input.x !== undefined) this.root.position.x = input.x
    if (input.z !== undefined) this.root.position.z = input.z
    if (input.groundY !== undefined) {
      const dyGround = input.groundY - this.groundY
      this.groundY = input.groundY
      // stairs: small upward steps (<=0.25 m) are eased, so the root does not pop 0.16 m
      // per tread and the camera / cloak stay continuous. Jumps, teleports and idle snap.
      const ease = this.options.groundDamping > 0 && (this.state === 'walk' || this.state === 'run') && Math.abs(dyGround) <= 0.25
      if (ease) this.root.position.y = THREE.MathUtils.damp(this.root.position.y, input.groundY, this.options.groundDamping, step)
      else this.root.position.y = input.groundY
    }

    // ---- vertical velocity (for fallback jump detection)
    let vyInf: number | null = null
    if (input.groundY !== undefined && this.prevGroundY !== null && step > 1e-4) {
      vyInf = (input.groundY - this.prevGroundY) / step
    }
    if (input.groundY !== undefined) this.prevGroundY = input.groundY
    const vy = input.verticalVelocity ?? vyInf ?? 0

    // rising displacement over a short window: a real jump lifts >0.3 m in ~0.1 s,
    // a 0.16 m stair step or slope walking stays far below; a >0.9 m single-frame
    // jump is a teleport and only resets the baseline.
    let riseWindow = 0
    let windowSpan = 0
    let windowStartY = input.groundY ?? this.groundY
    if (input.groundY !== undefined) {
      if (vyInf !== null && vyInf > 30) {
        this.groundWindow = []
      }
      this.groundWindow.push({ t: this.time, y: input.groundY })
      while (this.groundWindow.length > 1 && this.groundWindow[0].t < this.time - 0.14) this.groundWindow.shift()
      const oldest = this.groundWindow[0]
      windowStartY = oldest.y
      riseWindow = input.groundY - oldest.y
      windowSpan = Math.max(0, this.time - oldest.t)
      if (riseWindow > 0.9) {
        this.groundWindow = [{ t: this.time, y: input.groundY }]
        riseWindow = 0
      }
    }

    // ---- heading turn rate (teleports / huge jumps are ignored)
    let headingChanged = false
    if (input.heading !== undefined) {
      if (this.lastHeading !== null && step > 1e-4) {
        const d = angleDelta(this.lastHeading, input.heading)
        headingChanged = Math.abs(d) > 1e-4
        if (Math.abs(d) < 1.2) this.turnRate = THREE.MathUtils.damp(this.turnRate, d / step, 12, step)
        else this.turnRate = 0
      } else {
        headingChanged = true
      }
      this.lastHeading = input.heading
    }

    // ---- visible facing follows the travel direction
    // HikePhysicsPage always sends the camera-forward heading, so A/D strafe and
    // W+A / W+D diagonals would otherwise slide the body sideways without turning.
    // Derive the travel direction from the actual root displacement: when moving the
    // facing damps onto it; when the caller steers `heading` (arrows / mouse /
    // viewer turn clips) it snaps to that heading immediately as before.
    if (input.heading !== undefined && !this.facingReady) {
      this.facing = input.heading
      this.facingReady = true
    }
    let moveHeading: number | null = null
    if (input.x !== undefined && input.z !== undefined) {
      if (this.lastPosX !== null && this.lastPosZ !== null && step > 1e-4) {
        const mx = input.x - this.lastPosX
        const mz = input.z - this.lastPosZ
        const vMove = Math.hypot(mx, mz) / step
        // >12 m/s is a teleport (setMode / respawn): keep facing at the heading input
        if (vMove > 0.3 && vMove < 12) moveHeading = Math.atan2(mx, mz)
      }
      this.lastPosX = input.x
      this.lastPosZ = input.z
    }
    const prevFacing = this.facing
    if (this.options.faceMovement && moveHeading !== null) {
      this.facing = dampAngle(this.facing, moveHeading, this.options.faceTurnRate, step)
      this.facingRate = THREE.MathUtils.damp(this.facingRate, angleDelta(prevFacing, this.facing) / Math.max(step, 1e-4), 12, step)
    } else if (input.heading !== undefined && headingChanged) {
      this.facing = input.heading
      this.facingRate = 0
    } else if (!this.facingReady && input.heading !== undefined) {
      this.facing = input.heading
    }

    // ---- jump state: explicit signals first, fallback from vertical motion
    const explicitAir = input.airborne
    let jumping = this.state === 'jump' && !this.jumpLanded
    if (!jumping) {
      let inferredTrigger = false
      // subtract the rise expected from running/walking up the current slope, so
      // sprinting up 十八盘 (6 m/s, 25°) is not mistaken for a jump
      const expectedRise = Math.max(0, Math.tan(this.slopeRadians)) * speed * windowSpan
      this.dbgRise = riseWindow
      this.dbgExpected = expectedRise
      this.dbgSpan = windowSpan
      this.dbgVyInf = vyInf ?? 0
      if (explicitAir === undefined && riseWindow - expectedRise > 0.32) inferredTrigger = true
      const wantsJump = input.jump === true || explicitAir === true || inferredTrigger
      if (wantsJump) {
        this.jumpStarts++
        jumping = true
        this.jumpLanded = false
        this.jumpElapsed = inferredTrigger ? 0.08 : 0
        this.jumpStartY = inferredTrigger ? windowStartY : input.groundY ?? this.groundY
        this.jumpWasInferred = inferredTrigger
      }
    } else {
      this.jumpElapsed += step
      let landed = false
      if (explicitAir === false) landed = true
      else if (explicitAir === undefined) {
        // fallback: vertical motion returns to the launch height after a real rise
        const backAtLaunch = input.groundY !== undefined && this.jumpElapsed > 0.25 && input.groundY <= this.jumpStartY + 0.03 && (vyInf === null || vyInf < 1.5)
        const fallThrough = vyInf !== null && this.jumpElapsed > 0.22 && this.prevVy < -1.0 && vyInf > -1.2
        landed = backAtLaunch || fallThrough
      }
      if (landed || this.jumpElapsed > 2.2) {
        jumping = false
        this.jumpLanded = true
      }
    }
    this.prevVy = vy

    // ---- state selection
    // After a landing, keep the Jump clip running through its recovery until it ends.
    const jumpAct = this.actions.get(this.options.clipNames.jump)
    const jumpRecovering =
      this.state === 'jump' && !jumping && !!jumpAct && this.jumpElapsed < 2.4 && jumpAct.time < jumpAct.getClip().duration - 0.06
    let next: AvatarLocomotionState
    if (jumping || jumpRecovering) next = 'jump'
    else if (speed < this.options.turnMinSpeed && Math.abs(this.turnRate) > this.options.turnThreshold) {
      next = this.turnRate > 0 ? 'turnLeft' : 'turnRight'
      if (!this.actions.has(this.options.clipNames[next])) next = 'idle'
    } else if (speed >= this.options.runThreshold) next = 'run'
    else if (speed >= this.options.walkThreshold) next = 'walk'
    else next = 'idle'

    const clipName = this.clipFor(next, speed)
    const changed = next !== this.state || clipName !== this.activeClip
    if (changed) {
      this.state = next
      this.playClip(clipName, this.activeClip !== '')
      if (next === 'jump' && this.jumpWasInferred) {
        const ja = this.actions.get(clipName)
        if (ja) ja.time = Math.min(0.08, ja.getClip().duration - 0.01)
        this.jumpWasInferred = false
      }
    }

    // ---- playback rate: ground speed / natural clip speed, slope aware
    let ts = 1
    if (this.state === 'walk' || this.state === 'run') {
      const natural = this.naturalSpeed(clipName)
      const slopeFactor = 1 + clamp(this.slopeRadians, -0.45, 0.45) * this.options.slopeGain
      ts = natural > 0 ? clamp((speed / natural) * slopeFactor, this.options.minTimeScale, this.options.maxTimeScale) : 1
    } else if (this.state === 'turnLeft' || this.state === 'turnRight') {
      const curve = this.turnCurves.get(this.state)
      ts = curve && curve.rate > 0 ? clamp(Math.abs(this.turnRate) / curve.rate, 0.55, 1.8) : 1
    } else if (this.state === 'jump') {
      ts = 1
    }
    this.timeScale = ts
    const active = this.actions.get(this.activeClip)
    if (active) active.setEffectiveTimeScale(ts)

    // ---- lean & bank
    const leanTarget = clamp(this.slopeRadians * this.options.leanGain, -this.options.maxLeanRadians, this.options.maxLeanRadians)
    this.leanPivot.rotation.x = THREE.MathUtils.damp(this.leanPivot.rotation.x, leanTarget, this.options.leanDamping, step)
    // bank into the turn: positive turnRate (left) tilts the top toward +X
    const bankInput = this.state === 'walk' || this.state === 'run' ? this.facingRate : 0
    const bankTarget = clamp(-bankInput * this.options.bankGain, -this.options.maxBankRadians, this.options.maxBankRadians)
    this.leanPivot.rotation.z = THREE.MathUtils.damp(this.leanPivot.rotation.z, bankTarget, this.options.leanDamping, step)

    this.mixer.update(step)

    // ---- root yaw. Pivot clips turn the pelvis 90°; subtract that yaw, weighted by
    // the clip action's blend weight, so the visible heading always equals the heading
    // input. This also covers the crossfade out of the turn state (weight -> 0).
    let yawComp = 0
    for (const key of ['turnLeft', 'turnRight'] as const) {
      const a = this.actions.get(this.options.clipNames[key])
      if (!a) continue
      const w = a.getEffectiveWeight()
      if (w <= 0.001) continue
      const curve = this.turnCurves.get(key)
      if (curve) yawComp += sampleCurve(curve, a.time) * w
    }
    this.root.rotation.y = this.facing - yawComp

    this.cloak?.update(step, this)
    return this.state
  }

  /** Force a state without changing speed (QA / cinematic poses). */
  setState(next: AvatarLocomotionState): void {
    const clipName = this.clipFor(next, this.speed)
    this.state = next
    this.playClip(clipName, this.activeClip !== '')
  }

  /** Current HUD/QA snapshot. */
  snapshot(): AvatarSnapshot {
    const weights: Record<string, number> = {}
    for (const [name, action] of this.actions) {
      const w = action.getEffectiveWeight()
      if (w > 0.0005) weights[name] = +w.toFixed(3)
    }
    const active = this.actions.get(this.activeClip)
    return {
      state: this.state,
      clip: this.activeClip,
      speed: this.speed,
      timeScale: this.timeScale,
      slopeDegrees: (this.slopeRadians * 180) / Math.PI,
      heading: this.facing,
      inputHeading: this.heading,
      groundY: this.root.position.y,
      groundTargetY: this.groundY,
      clipTime: active ? active.time : 0,
      turnRate: this.turnRate,
      jumpElapsed: this.jumpElapsed,
      weights,
      jumpStarts: this.jumpStarts,
      debugJump: { rise: +this.dbgRise.toFixed(3), expected: +this.dbgExpected.toFixed(3), span: +this.dbgSpan.toFixed(3), vyInf: +this.dbgVyInf.toFixed(2) },
    }
  }

  /** Stop actions and detach the root (geometry is caller-owned and not disposed here). */
  dispose(): void {
    this.cloak = null
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.root.removeFromParent()
  }
}