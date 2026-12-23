/**
 * Panorama P1 avatar visual (task-95) — Babylon adapter for the old-site
 * "泰山行者 · 云阶" avatar (Microsoft Rocketbox, MIT).
 *
 * Asset: public/data/avatar/taishan-xingzhe.glb
 *   sha256 b96406d21a7ded719da4b431bd80ab9721121e49a3426dc2353724284657f337
 *   10,662,080 B · 80 joints · 1 skinned mesh · 7,836 tris · 8 locomotion clips + 1 mocap gesture clip
 *   (Idle / Walk / Run / WalkSlow / RunJog / TurnLeft / TurnRight / Jump + extra KneelMocap).
 *   Read-only copy of old site public/v3/avatar + docs/v2/M11_AVATAR.md.
 *
 * What this module does:
 *   - loadAvatarVisual(scene): LoadAssetContainerAsync -> a Babylon TransformNode
 *     root + the GLB's 8 AnimationGroups; returns an AvatarVisual controller.
 *   - AvatarVisual: pose (position / yaw / uniform scale), attach(parent),
 *     visibility, explicit playClip / setSpeedState, and updateFromPlayer()
 *     which feeds the shared src/game/animationState.ts state machine and plays
 *     res.frame.clip at res.frame.timeScale (idle / walk / jog / run / sprint,
 *     plus the Jump clip for jump / fall / land).
 *   - The pure half (AvatarVisual + speed / pose helpers) has no Babylon runtime
 *     import: unit tests drive it with an injectable AvatarVisualRig.
 *
 * Conventions / limits (details in docs/plans/PANORAMA-P1-AVATAR.md):
 *   - Yaw: 0 faces +Z, positive turns left — same as app cameraForward().
 *     Requires a right-handed Babylon scene (production: scene.useRightHandedSystem = true).
 *   - TurnLeft / TurnRight rotate the pelvis by +/-90 degrees (old AvatarController
 *     compensated root yaw). Automatic in-place turn detection is therefore OFF
 *     by default; set enableTurnInPlace: true to opt in (raw clip, no compensation).
 *   - 披风/Cloak: the old site's procedural 9x12 verlet travel cloak (泰 emblem texture,
 *     Spine2 anchors, torso capsule, world-space inertia, jump ground-clamp skip,
 *     teleport re-hang) is ported in avatarCloak.ts and automatically loaded by
 *     loadAvatarVisual(); the mesh lives beside the body root (see AvatarCloakSnapshot).
 *   - 斗笠/hat: the old procedural straw hat is NOT ported (this round only the cloak).
 *   - Speed thresholds and clip metadata come from animationState.ts (single source
 *     of truth); the copied manifest is drift-guarded by tests/unit/avatarVisual.test.mjs.
 */
import {
  ANIMATION_STATE_DEFAULTS,
  AVATAR_CLIP_METADATA,
  DEFAULT_ANIMATION_TUNING,
  createAnimationState,
  createAnimationTuning,
  isLocomotionState,
  tickAnimation,
  type AnimationEvent,
  type AnimationFrame,
  type AnimationInput,
  type AnimationMachineState,
  type AnimationStateId,
  type AnimationStateKey,
  type AnimationTuning,
  type AnimationTuningOverrides,
  type LocomotionState,
  type StairSignal,
  type TerrainKind,
} from './animationState.ts'
import {
  CLOAK_ANCHOR_BONE,
  CLOAK_LAYOUT_HEIGHT_M,
  CLOAK_MESH_NAME,
  CLOAK_POINT_COUNT,
  CLOAK_TEXTURE_HEIGHT,
  CLOAK_TEXTURE_WIDTH,
  CLOAK_TRIANGLE_COUNT,
  CloakSimulation,
  paintCloakTexture,
  restAnchorWorld,
  type AvatarCloakSnapshot,
  type CloakOptions,
} from './avatarCloak.ts'

export type { AvatarCloakSnapshot } from './avatarCloak.ts'

import {
  AVATAR_HAT_ANCHOR_BONE,
  AVATAR_HAT_NODE_PREFIX,
  AVATAR_HAT_SPEC,
  type AvatarHatRig,
  type AvatarHatSnapshot,
} from './avatarHat.ts'
export type { AvatarHatSnapshot } from './avatarHat.ts'
import {
  AVATAR_GESTURES,
  AVATAR_GESTURE_BONES,
  AVATAR_GESTURE_DURATION,
  avatarGestureWeights,
  buildAvatarGestureSnapshot,
  type AvatarGestureName,
  type AvatarGestureRig,
  type AvatarGestureSnapshot,
} from './avatarGesture.ts'
export type { AvatarGestureName, AvatarGestureSnapshot } from './avatarGesture.ts'
import {
  AVATAR_ROBE_MESH_NAME,
  AVATAR_ROBE_SEGMENTS,
  AVATAR_ROBE_RINGS,
  AVATAR_ROBE_SKIN_BONES,
  avatarRobeVertexWeights,
  buildAvatarBackCoverGeometry,
  buildAvatarMantleGeometry,
  buildAvatarRobeGeometry,
  paintAvatarRobeTexture,
  type AvatarRobeSnapshot,
} from './avatarRobe.ts'
export type { AvatarRobeSnapshot } from './avatarRobe.ts'

import {
  type AvatarFootIKRig,
  type FootIKOptions,
  type FootIKSnapshot,
  type StairSurface,
} from './footIK.ts'
export type { FootIKSnapshot } from './footIK.ts'

import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js'
import type { AssetContainer } from '@babylonjs/core/assetContainer.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import type { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js'
import type { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Observer } from '@babylonjs/core/Misc/observable.js'

// ---------------------------------------------------------------------------
// Constants / asset identity
// ---------------------------------------------------------------------------

export const AVATAR_VISUAL_VERSION = 1
export const AVATAR_ID = 'taishan-xingzhe'
export const AVATAR_NAME = '泰山行者 · 云阶'
export const AVATAR_CLIP_NAMES = ['Idle', 'Walk', 'Run', 'WalkSlow', 'RunJog', 'TurnLeft', 'TurnRight', 'Jump'] as const
export type AvatarClipName = (typeof AVATAR_CLIP_NAMES)[number]

/** Identity of the imported v2.2 asset (drift-guarded by the unit test against the manifest). */
export const AVATAR_ASSET = Object.freeze({
  id: AVATAR_ID,
  name: AVATAR_NAME,
  manifestVersion: '2.2',
  file: 'taishan-xingzhe.glb',
  manifestFile: 'avatar-manifest.json',
  bytes: 10662080,
  sha256: 'b96406d21a7ded719da4b431bd80ab9721121e49a3426dc2353724284657f337',
  heightM: 1.75,
  joints: 80,
  triangles: 7836,
  vertices: 4982,
  clipCount: 8,
  /** Extra mocap gesture clip appended to the GLB (not part of AVATAR_CLIP_NAMES). */
  gestureClipCount: 1,
  gestureClipNames: ['KneelMocap'] as const,
  license: 'MIT (Microsoft Rocketbox) + CC0 (Quaternius UAL1 Jump + Fixing_Kneeling)',
})

export const DEFAULT_AVATAR_BASE_URL = './data/avatar/'
export const DEFAULT_AVATAR_FILE = 'taishan-xingzhe.glb'
export const DEFAULT_AVATAR_URL = './data/avatar/taishan-xingzhe.glb'
export const DEFAULT_CLIP_FADE_SECONDS = 0.18
export const DEFAULT_AVATAR_NAME = 'avatar:taishan-xingzhe'

export const AVATAR_SPEED_STATES = ['idle', 'walk', 'jog', 'run', 'sprint'] as const
export type AvatarSpeedState = (typeof AVATAR_SPEED_STATES)[number]

/** Default speed (m/s) assumed by setSpeedState() when no explicit speed is passed (B5 tiers). */
export const AVATAR_SPEED_STATE_DEFAULT_SPEED: Readonly<Record<AvatarSpeedState, number>> = Object.freeze({
  idle: 0,
  walk: 1.35,
  jog: 3.4,
  run: 5,
  sprint: 6,
})

/** Default state -> clip mapping of the v2.2 clip set (walk uses WalkSlow below 1.25 m/s). */
export const AVATAR_SPEED_STATE_CLIPS: Readonly<Record<AvatarSpeedState, AvatarClipName>> = Object.freeze({
  idle: 'Idle',
  walk: 'Walk',
  jog: 'RunJog',
  run: 'Run',
  sprint: 'Run',
})

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function assertFinite(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError('AvatarVisual: ' + name + ' must be a finite number, got ' + String(value))
  }
  return value
}

/** Wrap a yaw angle into [-PI, PI). */
export function normalizeYaw(radians: number): number {
  if (!Number.isFinite(radians)) return 0
  let y = (radians + Math.PI) % (Math.PI * 2)
  if (y < 0) y += Math.PI * 2
  return y - Math.PI
}

/** Shortest signed delta from -> to in [-PI, PI). */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

/** Resolve the GLB URL: absolute / ./ / ../ URLs are used as-is, bare names join baseUrl. */
export function resolveAvatarUrl(options: { url?: string; baseUrl?: string } = {}): string {
  const url = options.url && options.url.length > 0 ? options.url : DEFAULT_AVATAR_URL
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || url.startsWith('/') || url.startsWith('./') || url.startsWith('../') || url.startsWith('data:')) {
    return url
  }
  return (options.baseUrl ?? DEFAULT_AVATAR_BASE_URL) + url.replace(/^\.\//, '')
}

/**
 * App-level visibility rule for the player avatar (task-96): the full-body avatar is shown
 * only in third person. Photo mode (free camera) and guided/orbit tour cameras are scenery
 * views; in first person the camera would sit inside the avatar's head.
 */
export interface AvatarViewContext {
  cameraMode: 'first' | 'third'
  /** True while the photo-mode free camera owns the view. */
  photoActive?: boolean
  /** True while a guided/orbit panorama tour owns the camera. */
  tourCameraOwned?: boolean
}

export function shouldShowAvatar(ctx: AvatarViewContext): boolean {
  return ctx.cameraMode === 'third' && ctx.photoActive !== true && ctx.tourCameraOwned !== true
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** World-space (or parent-local) pose of the avatar. Feet sit at (x, y, z). */
export interface AvatarTransform {
  x: number
  y: number
  z: number
  /** Radians; 0 faces +Z, positive turns left. */
  yaw: number
  /** Uniform scale; 1 = the GLB's normalised 1.75 m. */
  scale: number
}

export const DEFAULT_AVATAR_TRANSFORM: Readonly<AvatarTransform> = Object.freeze({ x: 0, y: 0, z: 0, yaw: 0, scale: 1 })

export type AvatarVisualMode = 'player' | 'speedState' | 'clip' | null

export interface AvatarBoundsInfo {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  heightM: number
  widthM: number
  depthM: number
}

export interface AvatarModelInfo {
  url: string
  loadMs: number
  meshes: number
  skinnedMeshes: number
  triangles: number
  vertices: number
  skeletons: number
  joints: number
  materials: number
  textures: number
  clips: string[]
  clipDurations: Record<string, number>
  /** Measured skinned rest-pose bounds in avatar-local metres (null if measurement is unavailable). */
  bounds: AvatarBoundsInfo | null
  /** Extra scale under the public pose scale that normalises the measured height (1 = raw GLB). */
  normalizeScale: number
  /** Target normalised height in metres (default 1.75, like old AvatarController.modelHeight); null = disabled. */
  normalizedHeightM: number | null
}

export interface AvatarClipPlayOptions {
  /** Defaults to the clip's manifest loop flag (Idle/Walk/Run/... true, TurnLeft/TurnRight/Jump false). */
  loop?: boolean
  /** Playback rate multiplier (1 = natural). Default 1. */
  speedRatio?: number
  /** Cross-fade seconds from the current clip. Default 0.18; 0 = hard cut. */
  fadeSeconds?: number
  /** Restart the clip even if it is already the active clip. */
  restart?: boolean
}

export interface AvatarSpeedStateOptions {
  /** Ground speed (m/s) used for playback-rate matching. Defaults to AVATAR_SPEED_STATE_DEFAULT_SPEED[state]. */
  speed?: number
  /** Cross-fade seconds; default 0.18. */
  fadeSeconds?: number
  /** Restart the clip even if it is already active. */
  restart?: boolean
}

/**
 * Loose structural subset of PlayerSnapshot (playerController.ts) accepted by
 * updateFromPlayer(); extra fields are simply ignored. Only 'speed' is required.
 */
export interface AvatarPlayerLike {
  x?: number
  y?: number
  z?: number
  /** Horizontal ground speed in m/s (PlayerSnapshot.speed). */
  speed: number
  /** Camera/character yaw in radians (PlayerSnapshot.yaw). 0 faces +Z, positive turns left. */
  yaw?: number
  vx?: number
  vy?: number
  vz?: number
  grounded?: boolean
  landed?: boolean
  landingSpeed?: number
  airTime?: number
  /** Optional slope in radians (uphill positive); the state machine leans/cadence-matches. */
  slopeRadians?: number
  /** Optional stair signal from ground sampling. */
  stairs?: StairSignal
  /** W38: route arc-length s — hint for the W23 stair tread surface lookup. */
  s?: number
}

export interface AvatarVisualCoreOptions {
  /** Root node name / diagnostics label. */
  name?: string
  /** Initial uniform scale (default 1). */
  scale?: number
  /** Initial world position of the feet (default 0,0,0). */
  position?: { x: number; y: number; z: number }
  /** Initial yaw (default 0 -> +Z). */
  yaw?: number
  /** Initial visibility (default true). */
  visible?: boolean
  /** Overrides for the shared animationState tuning (thresholds, clipBindings, ...). */
  tuning?: AnimationTuningOverrides
  /** Opt in to automatic in-place TurnLeft/TurnRight states from yaw deltas (default false). */
  enableTurnInPlace?: boolean
  /** Damping for turn rate (1/s, default 12). */
  turnRateDamping?: number
  /** Per-tick yaw delta above which a yaw sample is treated as a teleport (rad, default 1.2). */
  teleportYawThreshold?: number
  /**
   * W5 grounding tolerance (s, default 0.1): a grounded loss shorter than this is
   * absorbed as support hysteresis instead of entering jump/fall (the physics support
   * query blips UNSUPPORTED for 1–5 ticks on slightly uneven ground). 0 disables it.
   */
  groundingGraceSeconds?: number
  /**
   * W5 jump confirmation (s, default 0.03): upward vertical speed must persist this
   * long before the airborne branch enters `jump`; one-tick upward blips stay grounded.
   * 0 restores the immediate legacy rule.
   */
  jumpRiseConfirmSeconds?: number
  /** W38 (task-155): procedural foot-ground IK. Default ON; false = off; object = options. */
  footIK?: boolean | FootIKOptions
}

export interface AvatarVisualOptions extends AvatarVisualCoreOptions {
  /** GLB URL. Defaults to ./data/avatar/taishan-xingzhe.glb. */
  url?: string
  /** Base URL used when 'url' is a bare filename. Defaults to ./data/avatar/. */
  baseUrl?: string
  /** Throw when any of the 8 expected clips is absent (default true). */
  requireAllClips?: boolean
  /** Start Idle right after loading (default true). */
  autoIdle?: boolean
  /** Whether loaded meshes receive shadows (default true). */
  receiveShadows?: boolean
  /** Whether loaded meshes are pickable (default false). */
  isPickable?: boolean
  /**
   * Normalise the measured skinned height to this many metres (default 1.75, matching
   * old AvatarController.modelHeight). setScale(s) then means 's x 1.75 m'; pass null to
   * keep the raw GLB height (measured 1.812 m in Babylon).
   */
  normalizeHeightM?: number | null
  /**
   * Procedural 泰山行者 cloak (W14: default **OFF** — user asked to remove it after it
   * detached during running). Pass true or CloakOptions to opt in; the cloak is a scene-level
   * mesh beside the root (see snapshot.cloak).
   */
  cloak?: boolean | CloakOptions
  /**
   * Procedural 斗笠 / old-site straw hat (default TRUE): cone + brim + cord band + knob
   * parented to the animated Bip01 Head node (world matrix follows the head every render).
   * false disables it. Scene-level meshes beside the root (see snapshot.hat).
   */
  hat?: boolean
  /** Procedural bow / kneel gestures via AvatarVisual.playGesture() (default TRUE). */
  gesture?: boolean
  /** 中国古典长袍 experiment (procedural, default OFF — reverted after W12 feedback; code kept for future art pass). */
  robe?: boolean
  /** 披风内衬 back cover (default OFF — W12 experiment, reverted by user). */
  backCover?: boolean
  /** 披肩 shoulder mantle (default OFF — W12 experiment, reverted by user). */
  mantle?: boolean
}

export interface AvatarVisualSnapshot {
  version: number
  ready: boolean
  disposed: boolean
  mode: AvatarVisualMode
  visible: boolean
  pose: AvatarTransform
  parent: string | null
  clip: string | null
  loop: boolean
  timeScale: number
  clipTime: number | null
  weights: Record<string, number>
  fade: { from: string; to: string; progress: number } | null
  transitions: number
  state: AnimationStateId | null
  stateKey: AnimationStateKey | null
  terrain: TerrainKind | null
  speed: number
  speedState: AvatarSpeedState | null
  turnRate: number
  airborne: boolean
  clips: string[]
  model: AvatarModelInfo | null
  /** Procedural 披风/Cloak diagnostics + world bounds; null when no cloak rig / disabled. */
  cloak: AvatarCloakSnapshot | null
  /** Procedural 斗笠 / straw hat diagnostics; null when no hat rig / disabled. */
  hat: AvatarHatSnapshot | null
  /** Current / last procedural 礼仪 gesture (bow / kneel); null when none has played yet. */
  gesture: AvatarGestureSnapshot | null
  /** 中国古典长袍 (procedural cross-collar robe) diagnostics; null when disabled. */
  robe: AvatarRobeSnapshot | null
  /** W12 covering layers under the cloak: 披风内衬 back cover + 披肩 shoulder mantle. */
  covers: AvatarRobeSnapshot[]
  /** W38: foot-ground IK diagnostics (null when no foot IK rig / disabled from creation). */
  footIK: FootIKSnapshot | null
}

/**
 * Optional cloak layer (Babylon rig only; pure/test rigs leave rig.cloak undefined).
 * The Babylon rig advances the cloth once per rendered frame (onBeforeRender) from the
 * latest synced avatar state, so it stays smooth at the display's fps and in step with
 * the AnimationGroups (which also advance per rendered frame). updateFromPlayer() is
 * only called at the app's fixed 60 Hz tick; stepping the cloth there caused visible
 * 60 Hz stutter on 90+ fps displays.
 */
export interface AvatarCloakRig {
  sync(state: { scale: number; airborne: boolean; speed: number }): void
  setVisible(visible: boolean): void
  snapshot(): AvatarCloakSnapshot | null
  dispose(): void
}

/**
 * Minimal rendering backend consumed by AvatarVisual. The real one is the
 * Babylon rig built by loadAvatarVisual(); tests pass a plain in-memory rig.
 */
export interface AvatarRobeRig {
  setVisible(visible: boolean): void
  snapshot(): AvatarRobeSnapshot | null
  dispose(): void
}

export interface AvatarVisualRig {
  readonly clipNames: readonly string[]
  readonly model?: AvatarModelInfo | null
  readonly root?: TransformNode | null
  /** Optional procedural cloak layer (BabylonAvatarRig provides one by default). */
  readonly cloak?: AvatarCloakRig | null
  /** Optional procedural straw hat layer (BabylonAvatarRig provides one by default). */
  readonly hat?: AvatarHatRig | null
  /** Optional procedural bow / kneel gesture layer (Babylon rig only). */
  readonly gesture?: AvatarGestureRig | null
  /** Optional 中国古典长袍 layer (Babylon rig only). */
  readonly robe?: AvatarRobeRig | null
  /** W12 披风内衬 + 披肩 layers. */
  readonly covers?: AvatarRobeRig[]
  /** W38: optional foot-ground IK layer (Babylon rig only; pure/test rigs leave it undefined). */
  readonly footIK?: AvatarFootIKRig | null
  setTransform(transform: AvatarTransform): void
  setVisible(visible: boolean): void
  setParent(parent: TransformNode | null): void
  /** Start (or restart) a clip. weight is the initial animatable weight in [0,1]. */
  startClip(clip: string, loop: boolean, speedRatio: number, weight: number): void
  setClipSpeed(clip: string, speedRatio: number): void
  setClipWeight(clip: string, weight: number): void
  stopClip(clip: string): void
  isClipPlaying(clip: string): boolean
  getClipTime(clip: string): number | null
  dispose(): void
}

// ---------------------------------------------------------------------------
// Pure speed-state -> clip planning (same metadata/thresholds as animationState)
// ---------------------------------------------------------------------------

export interface AvatarSpeedClipPlan {
  state: AvatarSpeedState
  clip: string
  loop: boolean
  timeScale: number
  speed: number
  naturalSpeed: number
}

/**
 * Map a locomotion state + speed to a clip plan. Mirrors the clip-resolution
 * rules of tickAnimation(): walk uses WalkSlow below walkSlowBelowSpeed, jog
 * uses the jog binding (RunJog), run/sprint use the run binding (Run), and
 * timeScale = clamp(speed / naturalSpeed, minTimeScale, maxTimeScale).
 */
export function planSpeedStateClip(
  state: AvatarSpeedState,
  speed: number,
  tuning: AnimationTuning = DEFAULT_ANIMATION_TUNING,
): AvatarSpeedClipPlan {
  if (!(AVATAR_SPEED_STATES as readonly string[]).includes(state)) {
    throw new RangeError('AvatarVisual: unknown speed state ' + String(state))
  }
  if (typeof speed !== 'number' || !Number.isFinite(speed)) {
    throw new RangeError('AvatarVisual: speed must be a finite number, got ' + String(speed))
  }
  const s = Math.max(0, speed)
  const bindings = tuning.clipBindings
  let clip: string
  if (state === 'idle') clip = bindings.idle
  else if (state === 'walk') clip = s < tuning.walkSlowBelowSpeed ? bindings.walkSlow : bindings.walk
  else if (state === 'jog') clip = bindings.jog
  else if (state === 'run') clip = bindings.run
  else clip = bindings.sprint
  const meta = tuning.clipMetadata[clip]
  const naturalSpeed = meta ? meta.naturalSpeed : 0
  let timeScale = 1
  if (state !== 'idle' && naturalSpeed > 0) {
    timeScale = clamp(s / naturalSpeed, tuning.minTimeScale, tuning.maxTimeScale)
  }
  return { state, clip, loop: meta ? meta.loop : true, timeScale, speed: s, naturalSpeed }
}

// ---------------------------------------------------------------------------
// Core controller (engine-free)
// ---------------------------------------------------------------------------

export class AvatarVisual {
  readonly rig: AvatarVisualRig
  readonly tuning: AnimationTuning
  readonly name: string

  private machine: AnimationMachineState
  private pose: AvatarTransform
  private visible: boolean
  private parentName: string | null = null
  /** animationState events raised by the latest updateFromPlayer() tick (drained by app for SFX). */
  private pendingEvents: AnimationEvent[] = []
  private disposed = false
  private mode: AvatarVisualMode = null

  private clip: string | null = null
  private loop = true
  private timeScale = 1
  private weights: Record<string, number> = {}
  private fadeFrom: string | null = null
  private fadeElapsed = 0
  private fadeDuration = 0
  private transitions = 0

  private state: AnimationStateId | null = null
  private stateKey: AnimationStateKey | null = null
  private terrain: TerrainKind | null = null
  private speed = 0
  private speedState: AvatarSpeedState | null = null
  private turnRate = 0
  private airborne = false

  private lastYaw: number | null = null
  private enableTurnInPlace: boolean
  private turnRateDamping: number
  private teleportYawThreshold: number
  /** W5 grounding tolerance: elapsed grounded-loss time (s) and the latch of a tolerated loss. */
  private groundLossElapsed = 0
  private toleratedGroundLoss = false
  private riseElapsed = 0
  private groundingGraceSeconds: number
  private jumpRiseConfirmSeconds: number
  private footIKEnabled = true

  constructor(rig: AvatarVisualRig, options: AvatarVisualCoreOptions = {}) {
    this.rig = rig
    this.name = options.name ?? DEFAULT_AVATAR_NAME
    this.tuning = createAnimationTuning(options.tuning ?? {})
    this.machine = createAnimationState()
    const s0 = finiteOr(options.scale, 1)
    if (!(s0 > 0)) throw new RangeError('AvatarVisual: scale must be > 0')
    this.pose = {
      x: finiteOr(options.position?.x, 0),
      y: finiteOr(options.position?.y, 0),
      z: finiteOr(options.position?.z, 0),
      yaw: normalizeYaw(finiteOr(options.yaw, 0)),
      scale: s0,
    }
    this.visible = options.visible !== false
    this.enableTurnInPlace = options.enableTurnInPlace === true
    this.turnRateDamping = finiteOr(options.turnRateDamping, 12)
    this.teleportYawThreshold = finiteOr(options.teleportYawThreshold, 1.2)
    this.groundingGraceSeconds = Math.max(0, finiteOr(options.groundingGraceSeconds, 0.1))
    this.jumpRiseConfirmSeconds = Math.max(0, finiteOr(options.jumpRiseConfirmSeconds, 0.03))
    const fk = options.footIK
    // W38 HOTFIX: default = whatever the rig adapter was created with (opt-in); explicit option wins.
    this.footIKEnabled = fk === undefined ? !!this.rig.footIK?.isEnabled() : (fk !== false && !(typeof fk === 'object' && fk !== null && fk.enabled === false))
    if (this.rig.footIK) this.rig.footIK.setEnabled(this.footIKEnabled)
    this.rig.setTransform(this.pose)
    this.rig.setVisible(this.visible)
  }

  // -- getters ---------------------------------------------------------------

  get currentClip(): string | null {
    return this.clip
  }

  get currentState(): AnimationStateId | null {
    return this.state
  }

  get isDisposed(): boolean {
    return this.disposed
  }

  get root(): TransformNode | null {
    return this.rig.root ?? null
  }

  getTransform(): AvatarTransform {
    return { ...this.pose }
  }

  getClipNames(): string[] {
    return [...this.rig.clipNames]
  }

  // -- W38 foot-ground IK ----------------------------------------------

  /** Enable/disable the procedural foot IK layer at runtime (e2e A/B + rollback). */
  setFootIKEnabled(enabled: boolean): this {
    this.assertAlive()
    this.footIKEnabled = enabled === true
    this.rig.footIK?.setEnabled(this.footIKEnabled)
    return this
  }

  isFootIKEnabled(): boolean {
    return this.footIKEnabled
  }

  /** W38: hand the W23 stair tread surface (full route) to the foot IK layer. */
  setFootIKStairSurface(surface: StairSurface | null): this {
    this.assertAlive()
    this.rig.footIK?.setStairSurface(surface)
    return this
  }

  /** W38: latest foot IK diagnostics snapshot (snapshot().footIK holds the same data). */
  footIKSnapshot(): FootIKSnapshot | null {
    if (this.disposed) return null
    return this.rig.footIK ? this.rig.footIK.snapshot() : null
  }

  // -- pose / attach ---------------------------------------------------------

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive()
    this.pose.x = assertFinite('x', x)
    this.pose.y = assertFinite('y', y)
    this.pose.z = assertFinite('z', z)
    this.rig.setTransform(this.pose)
    return this
  }

  setYaw(yaw: number): this {
    this.assertAlive()
    this.pose.yaw = normalizeYaw(assertFinite('yaw', yaw))
    this.rig.setTransform(this.pose)
    return this
  }

  setScale(scale: number): this {
    this.assertAlive()
    const s = assertFinite('scale', scale)
    if (!(s > 0)) throw new RangeError('AvatarVisual: scale must be > 0, got ' + String(scale))
    this.pose.scale = s
    this.rig.setTransform(this.pose)
    return this
  }

  /** Apply any subset of { x, y, z, yaw, scale } (feet position + uniform scale). */
  setPose(partial: Partial<AvatarTransform>): this {
    this.assertAlive()
    if (partial.x !== undefined || partial.y !== undefined || partial.z !== undefined) {
      this.setPosition(partial.x ?? this.pose.x, partial.y ?? this.pose.y, partial.z ?? this.pose.z)
    }
    if (partial.yaw !== undefined) this.setYaw(partial.yaw)
    if (partial.scale !== undefined) this.setScale(partial.scale)
    return this
  }

  setVisible(visible: boolean): this {
    this.assertAlive()
    this.visible = visible === true
    this.rig.setVisible(this.visible)
    return this
  }

  /**
   * Play a procedural 礼仪 action: 'bow' (作揖鞠躬, 1.9 s) or 'kneel' (跪拜祈福, 3.8 s).
   * Additive over the Idle clip; auto-returns to normal animation when it finishes.
   * Movement (updateFromPlayer speed > 0.3 m/s) cancels it.
   */
  playGesture(name: AvatarGestureName): this {
    this.assertAlive()
    if (!(AVATAR_GESTURES as readonly string[]).includes(name)) {
      throw new RangeError('AvatarVisual: unknown gesture ' + String(name) + ' (have: ' + AVATAR_GESTURES.join(', ') + ')')
    }
    const rig = this.rig.gesture
    if (!rig) throw new Error('AvatarVisual: gesture rig is not available')
    rig.play(name)
    return this
  }

  cancelGesture(): this {
    this.assertAlive()
    this.rig.gesture?.cancel()
    return this
  }

  isGestureActive(): boolean {
    return !!this.rig.gesture && this.rig.gesture.isActive()
  }

  /**
   * Attach the avatar root under a parent TransformNode (or null = scene root).
   * The local pose set via setPosition/setYaw/setScale is then parent-local; the
   * parent's world transform composes with it (e.g. carry an avatar on a mount).
   */
  attach(parent: TransformNode | null): this {
    this.assertAlive()
    this.parentName = labelOfParent(parent)
    this.rig.setParent(parent)
    return this
  }

  detach(): this {
    return this.attach(null)
  }

  // -- clip control ----------------------------------------------------------

  /** Explicit clip playback (Idle / Walk / Run / WalkSlow / RunJog / TurnLeft / TurnRight / Jump). */
  playClip(clip: string, options: AvatarClipPlayOptions = {}): this {
    this.assertAlive()
    this.pendingEvents = []
    this.rig.gesture?.cancel()
    const name = this.requireClip(clip)
    const meta = AVATAR_CLIP_METADATA[name]
    const loop = options.loop ?? (meta ? meta.loop : true)
    const speedRatio = clamp(finiteOr(options.speedRatio, 1), 0, 8)
    const fade = Math.max(0, finiteOr(options.fadeSeconds, DEFAULT_CLIP_FADE_SECONDS))
    const loopChanged = this.clip === name && this.loop !== loop
    this.startClip(name, loop, speedRatio, fade, options.restart === true || loopChanged)
    this.mode = 'clip'
    this.state = null
    this.stateKey = null
    this.terrain = null
    this.speedState = null
    this.airborne = false
    this.turnRate = 0
    this.speed = 0
    return this
  }

  /**
   * Manual speed-state path: pick the clip for a locomotion state and match
   * playback rate to speed (optional). Does not run the full state machine;
   * calling updateFromPlayer() afterwards resumes the automatic path.
   */
  setSpeedState(state: AvatarSpeedState, options: AvatarSpeedStateOptions = {}): this {
    this.assertAlive()
    this.pendingEvents = []
    this.rig.gesture?.cancel()
    if (!(AVATAR_SPEED_STATES as readonly string[]).includes(state)) {
      throw new RangeError('AvatarVisual: unknown speed state ' + String(state))
    }
    const speed = options.speed === undefined ? AVATAR_SPEED_STATE_DEFAULT_SPEED[state] : Math.max(0, assertFinite('speed', options.speed))
    const plan = planSpeedStateClip(state, speed, this.tuning)
    const name = this.requireClip(plan.clip)
    const fade = Math.max(0, finiteOr(options.fadeSeconds, DEFAULT_CLIP_FADE_SECONDS))
    const loopChanged = this.clip === name && this.loop !== plan.loop
    this.startClip(name, plan.loop, plan.timeScale, fade, options.restart === true || loopChanged)
    this.mode = 'speedState'
    this.state = null
    this.stateKey = null
    this.terrain = null
    this.speed = speed
    this.speedState = state
    this.airborne = false
    this.turnRate = 0
    return this
  }

  /**
   * Automatic path: feed a PlayerSnapshot-like sample + frame dt. Runs the shared
   * animationState machine (speed hysteresis/dwell, slope, jump/fall/land) and
   * applies snapshot x/y/z + yaw to the pose. Returns the post-update snapshot.
   */
  updateFromPlayer(sample: AvatarPlayerLike, dt: number): AvatarVisualSnapshot {
    this.assertAlive()
    const stepDt = assertFinite('dt', dt)
    if (stepDt < 0) throw new RangeError('AvatarVisual: dt must be >= 0')
    const speed = Math.max(0, finiteOr(sample.speed, 0))
    // A bow / kneel is a stationary ritual: walking away or jumping cancels it.
    if (this.rig.gesture && this.rig.gesture.isActive() && (speed > 0.3 || sample.grounded === false)) this.rig.gesture.cancel()

    // Pose from the player snapshot (feet position + camera yaw as facing heading).
    if (typeof sample.x === 'number' && Number.isFinite(sample.x)) this.pose.x = sample.x
    if (typeof sample.y === 'number' && Number.isFinite(sample.y)) this.pose.y = sample.y
    if (typeof sample.z === 'number' && Number.isFinite(sample.z)) this.pose.z = sample.z
    if (typeof sample.yaw === 'number' && Number.isFinite(sample.yaw)) {
      const yaw = normalizeYaw(sample.yaw)
      if (this.enableTurnInPlace) {
        if (this.lastYaw !== null && stepDt > 0) {
          const d = angleDelta(this.lastYaw, yaw)
          const rawRate = Math.abs(d) > this.teleportYawThreshold ? 0 : d / stepDt
          const a = 1 - Math.exp(-this.turnRateDamping * stepDt)
          this.turnRate += (rawRate - this.turnRate) * a
        } else {
          this.turnRate = 0
        }
      } else {
        this.turnRate = 0
      }
      this.lastYaw = yaw
      this.pose.yaw = yaw
    } else {
      this.turnRate = 0
    }
    this.rig.setTransform(this.pose)

    // ---- W5 grounding tolerance (support hysteresis) + sustained-rise jump gate -----
    // The support query can blip UNSUPPORTED for a tick or two while the capsule is
    // still on the ground (stair edge / slight relief). Feeding that straight into the
    // state machine enters `fall` → `land`, which both reuse the Jump clip — the
    // "jumped on a bump" look. Absorb brief losses, drop the trailing landing cue,
    // and only accept a rise as a jump once its vertical speed persists.
    const sampleGrounded = sample.grounded !== false
    const sampleVy = typeof sample.vy === 'number' && Number.isFinite(sample.vy) ? sample.vy : 0
    const rising = sampleVy > this.tuning.jumpRiseSpeed
    if (sampleGrounded) {
      this.groundLossElapsed = 0
      this.riseElapsed = 0
    } else if (rising) {
      this.riseElapsed += stepDt
      this.groundLossElapsed = 0
    } else {
      this.riseElapsed = 0
      this.groundLossElapsed += stepDt
    }
    let groundedForInput = sampleGrounded
    let landedForInput = sample.landed === true
    if (sampleGrounded) {
      if (this.toleratedGroundLoss) {
        // The loss was absorbed; this grounding is a return, not a landing.
        this.toleratedGroundLoss = false
        landedForInput = false
      }
    } else {
      const airborneState = this.state === 'jump' || this.state === 'fall'
      const jumpConfirmed = rising && this.riseElapsed + 1e-9 >= this.jumpRiseConfirmSeconds
      const withinGrace = this.groundingGraceSeconds > 0 && this.groundLossElapsed <= this.groundingGraceSeconds + 1e-9
      if (!airborneState && !jumpConfirmed && withinGrace) {
        groundedForInput = true
        landedForInput = false
        this.toleratedGroundLoss = true
      } else {
        this.toleratedGroundLoss = false
      }
    }

    const input: AnimationInput = { dt: stepDt, speed, grounded: groundedForInput }
    if (typeof sample.vy === 'number' && Number.isFinite(sample.vy)) input.verticalSpeed = sample.vy
    if (typeof sample.slopeRadians === 'number' && Number.isFinite(sample.slopeRadians)) input.slopeRadians = sample.slopeRadians
    if (sample.stairs === 'up' || sample.stairs === 'down') input.stairs = sample.stairs
    input.turnRate = this.turnRate
    if (landedForInput) input.landed = true
    if (typeof sample.landingSpeed === 'number' && Number.isFinite(sample.landingSpeed)) input.landingSpeed = sample.landingSpeed
    if (typeof sample.airTime === 'number' && Number.isFinite(sample.airTime)) input.airTime = sample.airTime

    const result = tickAnimation(this.machine, input, this.tuning)
    if (result.events.length > 0) {
      this.pendingEvents.push(...result.events)
      if (this.pendingEvents.length > 512) this.pendingEvents.splice(0, this.pendingEvents.length - 256)
    }
    this.machine = result.state
    const frame = result.frame
    this.mode = 'player'
    this.state = frame.state
    this.stateKey = frame.stateKey
    this.terrain = frame.terrain
    this.speed = frame.speed
    this.turnRate = frame.turnRate
    this.airborne = frame.airborne
    this.speedState = isLocomotionState(frame.state) ? frame.state : null

    this.applyFrame(frame)
    this.advanceFade(stepDt)
    this.syncCloak()
    this.syncFootIK(sample, stepDt)
    return this.snapshot()
  }

  /**
   * Advance the cross-fade clock for the manual paths (playClip / setSpeedState)
   * and return one-shot manual clips (TurnLeft/TurnRight/Jump) to Idle once the
   * AnimationGroup has finished. Call every frame in manual mode.
   */
  update(dt: number): AvatarVisualSnapshot {
    this.assertAlive()
    const stepDt = assertFinite('dt', dt)
    if (stepDt < 0) throw new RangeError('AvatarVisual: dt must be >= 0')
    this.advanceFade(stepDt)
    if (this.mode === 'clip' && this.clip !== null && !this.loop && !this.rig.isClipPlaying(this.clip)) {
      // A manual one-shot finished (e.g. playClip('Jump')) -> return to Idle.
      this.playClip('Idle', { loop: true, speedRatio: 1, fadeSeconds: DEFAULT_CLIP_FADE_SECONDS })
    }
    this.syncCloak()
    return this.snapshot()
  }

  /**
   * Hand the latest avatar state to the optional cloak layer. The Babylon rig steps the
   * cloth itself once per rendered frame (see AvatarCloakRig); this is only the state sync.
   */
  private syncCloak(): void {
    const cloak = this.rig.cloak
    if (!cloak) return
    // In automatic mode frame.airborne is true for jump/fall; a manual playClip('Jump')
    // is also treated as airborne so the ground clamp does not pin the cloth to the feet.
    const airborne = this.mode === 'player' ? this.airborne : this.clip === 'Jump'
    cloak.sync({ scale: this.pose.scale, airborne, speed: this.speed })
  }

  /** W38: hand the latest locomotion state to the foot IK layer (Babylon rig steps it per frame). */
  private syncFootIK(sample: AvatarPlayerLike, dt: number): void {
    const footIK = this.rig.footIK
    if (!footIK) return
    footIK.sync({
      state: this.state,
      terrain: this.terrain,
      speed: this.speed,
      grounded: !this.airborne,
      airborne: this.airborne,
      s: typeof sample.s === 'number' && Number.isFinite(sample.s) ? sample.s : null,
      x: this.pose.x,
      y: this.pose.y,
      z: this.pose.z,
      yaw: this.pose.yaw,
      gestureActive: !!this.rig.gesture && this.rig.gesture.isActive(),
      visible: this.visible,
      scale: this.pose.scale,
      dt,
    })
  }

  // -- snapshot / lifecycle --------------------------------------------------

  /** Drain animationState events raised since the last call (footstep / landing / state changes). */
  drainAnimationEvents(): AnimationEvent[] {
    if (this.pendingEvents.length === 0) return []
    const out = this.pendingEvents
    this.pendingEvents = []
    return out
  }

  snapshot(): AvatarVisualSnapshot {
    let clipTime: number | null = null
    if (this.clip !== null && !this.disposed) {
      const t = this.rig.getClipTime(this.clip)
      clipTime = typeof t === 'number' && Number.isFinite(t) ? t : null
    }
    const fade = this.fadeFrom !== null && this.clip !== null && this.fadeDuration > 0
      ? { from: this.fadeFrom, to: this.clip, progress: Math.min(1, this.fadeElapsed / this.fadeDuration) }
      : null
    return {
      version: AVATAR_VISUAL_VERSION,
      ready: !this.disposed,
      disposed: this.disposed,
      mode: this.mode,
      visible: this.visible,
      pose: { ...this.pose },
      parent: this.parentName,
      clip: this.clip,
      loop: this.loop,
      timeScale: this.timeScale,
      clipTime,
      weights: { ...this.weights },
      fade,
      transitions: this.transitions,
      state: this.state,
      stateKey: this.stateKey,
      terrain: this.terrain,
      speed: this.speed,
      speedState: this.speedState,
      turnRate: this.turnRate,
      airborne: this.airborne,
      clips: [...this.rig.clipNames],
      model: this.rig.model ?? null,
      cloak: !this.disposed && this.rig.cloak ? this.rig.cloak.snapshot() : null,
      hat: !this.disposed && this.rig.hat ? this.rig.hat.snapshot() : null,
      gesture: !this.disposed && this.rig.gesture ? this.rig.gesture.snapshot() : null,
      robe: !this.disposed && this.rig.robe ? this.rig.robe.snapshot() : null,
      covers: !this.disposed && this.rig.covers ? this.rig.covers.map((c) => c.snapshot()).filter((s): s is AvatarRobeSnapshot => s !== null) : [],
      footIK: !this.disposed && this.rig.footIK ? this.rig.footIK.snapshot() : null,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.pendingEvents = []
    try {
      this.rig.dispose()
    } finally {
      this.clip = null
      this.fadeFrom = null
      this.fadeElapsed = 0
      this.fadeDuration = 0
      this.weights = {}
      this.mode = null
      this.state = null
      this.stateKey = null
      this.terrain = null
      this.speedState = null
    }
  }

  // -- internals -------------------------------------------------------------

  private assertAlive(): void {
    if (this.disposed) throw new Error('AvatarVisual: disposed')
  }

  private requireClip(clip: string): string {
    const names = this.rig.clipNames
    if (names.includes(clip)) return clip
    throw new Error('AvatarVisual: unknown clip "' + clip + '". Available: ' + names.join(', '))
  }

  private applyFrame(frame: AnimationFrame): void {
    const clip = this.requireClip(frame.clip)
    const timeScale = clamp(finiteOr(frame.timeScale, 1), 0.05, 8)
    const loop = frame.loop !== false
    const fade = Math.max(0, finiteOr(frame.crossFadeSeconds, DEFAULT_CLIP_FADE_SECONDS))
    if (this.clip === clip) {
      if (this.loop !== loop) {
        this.startClip(clip, loop, timeScale, fade, true)
        return
      }
      this.timeScale = timeScale
      this.rig.setClipSpeed(clip, timeScale)
      if (this.fadeFrom === null) {
        this.weights = { [clip]: 1 }
        this.rig.setClipWeight(clip, 1)
      }
      return
    }
    this.startClip(clip, loop, timeScale, fade, false)
  }

  private startClip(clip: string, loop: boolean, timeScale: number, fadeSeconds: number, forceRestart: boolean): void {
    if (forceRestart && this.clip === clip) {
      if (this.fadeFrom !== null) {
        this.rig.stopClip(this.fadeFrom)
        this.fadeFrom = null
      }
      this.rig.stopClip(clip)
      this.rig.startClip(clip, loop, timeScale, 1)
      this.clip = clip
      this.loop = loop
      this.timeScale = timeScale
      this.weights = { [clip]: 1 }
      this.fadeElapsed = 0
      this.fadeDuration = 0
      this.transitions += 1
      return
    }
    if (this.clip === clip) {
      this.loop = loop
      this.timeScale = timeScale
      this.rig.setClipSpeed(clip, timeScale)
      if (this.fadeFrom === null) this.rig.setClipWeight(clip, 1)
      return
    }

    const previous = this.clip
    this.transitions += 1
    this.loop = loop
    this.timeScale = timeScale

    if (previous !== null && fadeSeconds > 0) {
      if (this.fadeFrom !== null && this.fadeFrom !== previous) this.rig.stopClip(this.fadeFrom)
      this.fadeFrom = previous
      this.fadeElapsed = 0
      this.fadeDuration = fadeSeconds
      this.rig.setClipWeight(previous, 1)
      this.rig.startClip(clip, loop, timeScale, 0)
      this.clip = clip
      this.weights = { [previous]: 1, [clip]: 0 }
      return
    }

    if (this.fadeFrom !== null) {
      this.rig.stopClip(this.fadeFrom)
      this.fadeFrom = null
    }
    if (previous !== null) this.rig.stopClip(previous)
    this.rig.startClip(clip, loop, timeScale, 1)
    this.clip = clip
    this.weights = { [clip]: 1 }
    this.fadeElapsed = 0
    this.fadeDuration = 0
  }

  private advanceFade(dt: number): void {
    if (this.fadeFrom === null || this.clip === null) return
    this.fadeElapsed += dt
    const p = this.fadeDuration > 0 ? Math.min(1, this.fadeElapsed / this.fadeDuration) : 1
    if (p >= 1) {
      this.rig.setClipWeight(this.fadeFrom, 0)
      this.rig.stopClip(this.fadeFrom)
      this.rig.setClipWeight(this.clip, 1)
      this.weights = { [this.clip]: 1 }
      this.fadeFrom = null
      this.fadeElapsed = 0
      this.fadeDuration = 0
    } else {
      this.rig.setClipWeight(this.fadeFrom, 1 - p)
      this.rig.setClipWeight(this.clip, p)
      this.weights = { [this.fadeFrom]: 1 - p, [this.clip]: p }
    }
  }
}

function labelOfParent(parent: unknown): string | null {
  if (parent === null || parent === undefined) return null
  if (typeof parent === 'object' && 'name' in parent) {
    const n = (parent as { name?: unknown }).name
    if (typeof n === 'string') return n
  }
  return null
}

// ---------------------------------------------------------------------------
// Babylon loading + rig
// ---------------------------------------------------------------------------

interface ClipBindingRecord {
  name: string
  group: AnimationGroup
  frameRate: number
}

function canonicalClipName(raw: string): string {
  if ((AVATAR_CLIP_NAMES as readonly string[]).includes(raw)) return raw
  const tail = raw.split('|').pop() ?? raw
  const tail2 = tail.split(':').pop() ?? tail
  if ((AVATAR_CLIP_NAMES as readonly string[]).includes(tail)) return tail
  if ((AVATAR_CLIP_NAMES as readonly string[]).includes(tail2)) return tail2
  return raw
}

// ---------------------------------------------------------------------------
// Mocap gesture clip (2026-12-20): KneelMocap retargeted from Quaternius UAL1
// Fixing_Kneeling (CC0) onto the Rocketbox skeleton by scripts/avatar-mocap-retarget.mjs.
// It is an extra AnimationGroup kept OUT of byName so the 8-clip state machine is
// untouched; BabylonGesture samples its rotation/translation keys per frame.
// ---------------------------------------------------------------------------

export interface AvatarMocapRotationTrack {
  times: Float32Array
  quats: Float32Array
}

export interface AvatarMocapClipData {
  name: string
  duration: number
  rotations: Map<string, AvatarMocapRotationTrack>
  translation: { bone: string; times: Float32Array; values: Float32Array } | null
}

/** Pull per-bone quaternion / pelvis-position key arrays out of the Babylon AnimationGroup. */
function extractMocapClip(group: AnimationGroup): AvatarMocapClipData | null {
  const rotations = new Map<string, AvatarMocapRotationTrack>()
  let translation: AvatarMocapClipData['translation'] = null
  let duration = 0
  for (const ta of group.targetedAnimations) {
    const target = ta.target as unknown as { name?: string } | null
    const anim = ta.animation
    const name = target && typeof target.name === 'string' ? target.name : ''
    if (!name || !anim) continue
    const keys = anim.getKeys()
    if (!keys || keys.length === 0) continue
    const fps = typeof anim.framePerSecond === 'number' && anim.framePerSecond > 0 ? anim.framePerSecond : 60
    const times = new Float32Array(keys.length)
    for (let i = 0; i < keys.length; i++) times[i] = keys[i].frame / fps
    duration = Math.max(duration, times[keys.length - 1])
    const prop = anim.targetProperty
    if (prop === 'rotationQuaternion' || prop === 'rotation') {
      const quats = new Float32Array(keys.length * 4)
      for (let i = 0; i < keys.length; i++) {
        const v = keys[i].value as { x: number; y: number; z: number; w: number }
        quats[i * 4] = v.x; quats[i * 4 + 1] = v.y; quats[i * 4 + 2] = v.z; quats[i * 4 + 3] = v.w
      }
      rotations.set(name, { times, quats })
    } else if (prop === 'position' && name === 'Bip01 Pelvis') {
      const values = new Float32Array(keys.length * 3)
      for (let i = 0; i < keys.length; i++) {
        const v = keys[i].value as { x: number; y: number; z: number }
        values[i * 3] = v.x; values[i * 3 + 1] = v.y; values[i * 3 + 2] = v.z
      }
      translation = { bone: name, times, values }
    }
  }
  if (rotations.size === 0 || !(duration > 0)) return null
  return { name: group.name, duration, rotations, translation }
}

// ---------------------------------------------------------------------------
// Procedural 披风 / cloak (Babylon binder for avatarCloak.ts)
// ---------------------------------------------------------------------------

function findCloakSpine(root: TransformNode, boneName: string): TransformNode | null {
  const candidates = [boneName, boneName.replace(/ /g, '_'), boneName.replace(/_/g, ' ')]
  for (const cand of candidates) {
    try {
      const hits = root.getDescendants(false, (n) => n.name === cand) as TransformNode[]
      for (const hit of hits) if (hit && typeof hit.getWorldMatrix === 'function') return hit
    } catch { /* ignore */ }
  }
  return null
}

class BabylonCloak implements AvatarCloakRig {
  readonly sim: CloakSimulation
  readonly mesh: Mesh
  private readonly material: StandardMaterial
  private readonly texture: DynamicTexture
  private readonly root: TransformNode
  private readonly spine: TransformNode | null
  private readonly normalizeScale: number
  private readonly heightNorm: number
  private readonly anchorLocal: Float32Array
  private readonly anchorWorld: Float32Array
  private readonly invertMatrix: (m: Matrix) => Matrix
  private readonly scene: Scene
  private readonly observer: Observer<Scene> | null
  private state = { scale: 1, airborne: false, speed: 0 }
  private lastFrameTime: number | null = null
  private anchorReady = false
  private visible: boolean
  private disposed = false

  constructor(params: {
    scene: Scene
    sim: CloakSimulation
    mesh: Mesh
    material: StandardMaterial
    texture: DynamicTexture
    root: TransformNode
    spine: TransformNode | null
    normalizeScale: number
    heightNorm: number
    visible: boolean
    invertMatrix: (m: Matrix) => Matrix
  }) {
    this.scene = params.scene
    this.sim = params.sim
    this.mesh = params.mesh
    this.material = params.material
    this.texture = params.texture
    this.root = params.root
    this.spine = params.spine
    this.normalizeScale = params.normalizeScale > 0 ? params.normalizeScale : 1
    this.heightNorm = params.heightNorm > 0 ? params.heightNorm : 1
    this.invertMatrix = params.invertMatrix
    this.visible = params.visible
    this.anchorLocal = new Float32Array(this.sim.cols * 3)
    this.anchorWorld = new Float32Array(this.sim.cols * 3)
    // Per-rendered-frame stepping: the AnimationGroups advance per rendered frame; stepping
    // the cloth only inside the fixed 60 Hz updateFromPlayer() looked stuttery on 90+ fps.
    this.observer = params.scene.onBeforeRenderObservable.add(() => { this.frameStep() })
  }

  /**
   * Spine-local anchor offsets, calibrated once from the bind/rest pose (same idea as
   * old Cloak.ts): map the rest top-row points into the animated Bip01 Spine2
   * TransformNode's local space. Later frames re-anchor via spine.worldMatrix * anchorLocal.
   */
  private calibrate(): void {
    const root = this.root
    root.computeWorldMatrix(true)
    const rm = root.getWorldMatrix().m
    let inv: ArrayLike<number> | null = null
    if (this.spine) {
      this.spine.computeWorldMatrix(true)
      inv = this.invertMatrix(this.spine.getWorldMatrix()).m
    }
    // rest layout is authored at 1.75 m; root local = rest * heightNorm / normalizeScale
    const k = this.heightNorm / this.normalizeScale
    const ar = this.sim.layout.anchorRest
    for (let c = 0; c < this.sim.cols; c++) {
      const lx = ar[c * 3] * k
      const ly = ar[c * 3 + 1] * k
      const lz = ar[c * 3 + 2] * k
      const wx = lx * rm[0] + ly * rm[4] + lz * rm[8] + rm[12]
      const wy = lx * rm[1] + ly * rm[5] + lz * rm[9] + rm[13]
      const wz = lx * rm[2] + ly * rm[6] + lz * rm[10] + rm[14]
      if (inv) {
        this.anchorLocal[c * 3] = wx * inv[0] + wy * inv[4] + wz * inv[8] + inv[12]
        this.anchorLocal[c * 3 + 1] = wx * inv[1] + wy * inv[5] + wz * inv[9] + inv[13]
        this.anchorLocal[c * 3 + 2] = wx * inv[2] + wy * inv[6] + wz * inv[10] + inv[14]
      } else {
        this.anchorLocal[c * 3] = wx
        this.anchorLocal[c * 3 + 1] = wy
        this.anchorLocal[c * 3 + 2] = wz
      }
    }
    this.anchorReady = true
  }

  /** Record the latest avatar state; stepping happens per rendered frame in frameStep(). */
  sync(state: { scale: number; airborne: boolean; speed?: number }): void {
    this.state.scale = state.scale > 0 ? state.scale : 1
    this.state.airborne = state.airborne === true
    this.state.speed = typeof state.speed === 'number' && Number.isFinite(state.speed) ? Math.max(0, state.speed) : 0
  }

  /** Called once per scene.render() (after scene.animate()) so the cloth is frame-rate independent. */
  private frameStep(): void {
    if (this.disposed) return
    if (!this.visible) {
      this.lastFrameTime = null
      return
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    let dt = this.lastFrameTime === null ? 0 : (now - this.lastFrameTime) / 1000
    this.lastFrameTime = now
    if (dt < 0) dt = 0
    if (dt > 0.05) dt = 0.05
    this.advance(dt)
  }

  private advance(dt: number): void {
    if (this.disposed) return
    const root = this.root
    root.computeWorldMatrix(true)
    const rm = root.getWorldMatrix().m
    const rootX = rm[12]
    const rootY = rm[13]
    const rootZ = rm[14]
    const heading = Math.atan2(rm[8], rm[10])
    const poseScale = this.state.scale > 0 ? this.state.scale : 1
    const frameScale = poseScale * this.heightNorm
    if (!this.anchorReady) this.calibrate()
    const aw = this.anchorWorld
    if (this.spine && this.anchorReady) {
      // Force-recompute after the animation update; force=true also recomputes the parent chain.
      this.spine.computeWorldMatrix(true)
      const sm = this.spine.getWorldMatrix().m
      for (let c = 0; c < this.sim.cols; c++) {
        const i = c * 3
        const lx = this.anchorLocal[i]
        const ly = this.anchorLocal[i + 1]
        const lz = this.anchorLocal[i + 2]
        aw[i] = lx * sm[0] + ly * sm[4] + lz * sm[8] + sm[12]
        aw[i + 1] = lx * sm[1] + ly * sm[5] + lz * sm[9] + sm[13]
        aw[i + 2] = lx * sm[2] + ly * sm[6] + lz * sm[10] + sm[14]
      }
    } else {
      aw.set(restAnchorWorld(this.sim.layout, rootX, rootY, rootZ, heading, frameScale))
    }
    this.sim.update({
      dt,
      rootX,
      rootY,
      rootZ,
      heading,
      anchorWorld: aw,
      airborne: this.state.airborne === true,
      speed: this.state.speed,
      scale: frameScale,
    })
    this.mesh.updateVerticesData('position', this.sim.positions, false)
    this.mesh.updateVerticesData('normal', this.sim.normals, false)
  }

  setVisible(visible: boolean): void {
    this.visible = visible === true
    this.lastFrameTime = null
    try { this.mesh.setEnabled(this.visible) } catch { /* ignore */ }
  }

  snapshot(): AvatarCloakSnapshot | null {
    if (this.disposed) return null
    return this.sim.stats(this.visible)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { if (this.observer) this.scene.onBeforeRenderObservable.remove(this.observer) } catch { /* best effort */ }
    try { this.mesh.dispose(false, false) } catch { /* best effort */ }
    try { this.material.dispose(true, true) } catch { /* best effort */ }
    try { this.texture.dispose() } catch { /* best effort */ }
  }
}

/**
 * Create the procedural cloak: DynamicTexture (泰 / 行者 · 云阶), an updatable 9x12
 * mesh + StandardMaterial, and a CloakSimulation. The mesh is a scene-level sibling
 * (NOT a child of avatar.root) so the app's avatar body metrics (root child mesh
 * count = 3 skinned) stay unchanged; AvatarVisual.setVisible / dispose still cover it.
 */
async function createBabylonCloak(
  scene: Scene,
  root: TransformNode,
  model: AvatarModelInfo,
  cloakOptions: CloakOptions,
  visible: boolean,
  serial: number,
): Promise<BabylonCloak> {
  const { Mesh } = await import('@babylonjs/core/Meshes/mesh.js')
  const { VertexData } = await import('@babylonjs/core/Meshes/mesh.vertexData.js')
  const { StandardMaterial } = await import('@babylonjs/core/Materials/standardMaterial.js')
  const { DynamicTexture } = await import('@babylonjs/core/Materials/Textures/dynamicTexture.js')
  const { Texture } = await import('@babylonjs/core/Materials/Textures/texture.js')
  const { Matrix } = await import('@babylonjs/core/Maths/math.vector.js')

  const sim = new CloakSimulation(cloakOptions)
  if (sim.layout.n !== CLOAK_POINT_COUNT || sim.layout.indices.length !== CLOAK_TRIANGLE_COUNT * 3) {
    throw new Error('avatar cloak layout mismatch: expected ' + CLOAK_POINT_COUNT + ' points / ' + CLOAK_TRIANGLE_COUNT + ' triangles')
  }
  const rawHeight = model.bounds && model.bounds.heightM > 0 ? model.bounds.heightM : CLOAK_LAYOUT_HEIGHT_M
  const targetHeight = model.normalizedHeightM !== null ? model.normalizedHeightM : rawHeight
  const heightNorm = targetHeight / CLOAK_LAYOUT_HEIGHT_M

  const tex = new DynamicTexture('xingzhe-cloak-tex#' + serial, { width: CLOAK_TEXTURE_WIDTH, height: CLOAK_TEXTURE_HEIGHT }, scene, true)
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D
  paintCloakTexture(ctx, CLOAK_TEXTURE_WIDTH, CLOAK_TEXTURE_HEIGHT)
  tex.update(true)
  tex.wrapU = Texture.CLAMP_ADDRESSMODE
  tex.wrapV = Texture.CLAMP_ADDRESSMODE
  tex.anisotropicFilteringLevel = 4
  tex.hasAlpha = false

  const mat = new StandardMaterial('xingzhe-cloak-mat#' + serial, scene)
  mat.diffuseTexture = tex
  mat.specularColor.set(0.09, 0.08, 0.06)
  mat.emissiveColor.set(0.05, 0.075, 0.06)
  mat.backFaceCulling = false
  mat.twoSidedLighting = true

  // Initial mesh geometry: one throw-away update at the origin gives rest positions + normals.
  const initialAnchors = restAnchorWorld(sim.layout, 0, 0, 0, 0, heightNorm)
  sim.update({ dt: 0, rootX: 0, rootY: 0, rootZ: 0, heading: 0, anchorWorld: initialAnchors, airborne: false, scale: heightNorm })
  const initPos = sim.positions.slice()
  const initNormals = sim.normals.slice()
  sim.reset()

  const mesh = new Mesh(CLOAK_MESH_NAME + '#' + serial, scene)
  const vd = new VertexData()
  vd.positions = initPos
  vd.normals = initNormals
  vd.uvs = sim.layout.uv
  vd.indices = sim.layout.indices
  vd.applyToMesh(mesh, true)
  mesh.material = mat
  mesh.isPickable = false
  mesh.receiveShadows = true
  mesh.alwaysSelectAsActiveMesh = true
  mesh.metadata = { avatarAccessory: 'cloak', owner: root.name }
  mesh.setEnabled(visible)

  const spine = findCloakSpine(root, CLOAK_ANCHOR_BONE)
  return new BabylonCloak({
    scene,
    sim,
    mesh,
    material: mat,
    texture: tex,
    root,
    spine,
    normalizeScale: model.normalizeScale,
    heightNorm,
    visible,
    invertMatrix: (m: Matrix) => Matrix.Invert(m),
  })
}

// ---------------------------------------------------------------------------
// 斗笠 / straw hat (port of old-site xingzheStyle.makeStrawHat)
// ---------------------------------------------------------------------------

/**
 * Old-site straw hat: cone + torus brim + cord band + knob, attached to
 * Bip01 Head. The old Three code used head.attach(hat) with a world-space
 * offset; here the hat node stays scene-level (so root.getChildMeshes() still
 * counts only the 3 skinned body meshes) and its world matrix is re-derived
 * from the animated head every rendered frame: worldNow = localToHead * headWorld.
 */
class BabylonHat implements AvatarHatRig {
  readonly node: TransformNode
  private readonly scene: Scene
  private readonly head: TransformNode
  private readonly meshes: Mesh[]
  private readonly materials: StandardMaterial[]
  private readonly localToHead: Matrix
  private readonly observer: Observer<Scene> | null
  private readonly counts: { meshCount: number; vertices: number; triangles: number }
  private visible: boolean
  private disposed = false

  constructor(params: {
    scene: Scene
    head: TransformNode
    node: TransformNode
    meshes: Mesh[]
    materials: StandardMaterial[]
    localToHead: Matrix
    visible: boolean
  }) {
    this.scene = params.scene
    this.head = params.head
    this.node = params.node
    this.meshes = params.meshes
    this.materials = params.materials
    this.localToHead = params.localToHead
    this.visible = params.visible !== false
    let vertices = 0
    let triangles = 0
    for (const m of this.meshes) {
      vertices += m.getTotalVertices()
      triangles += Math.floor(m.getTotalIndices() / 3)
    }
    this.counts = { meshCount: this.meshes.length, vertices, triangles }
    this.node.setEnabled(this.visible)
    this.frameStep()
    this.observer = this.scene.onBeforeRenderObservable.add(() => { this.frameStep() })
  }

  /** Re-anchor the hat to the animated head after scene.animate() (once per rendered frame). */
  private frameStep(): void {
    if (this.disposed || !this.visible) return
    this.head.computeWorldMatrix(true)
    const wm = this.localToHead.multiply(this.head.getWorldMatrix())
    wm.decompose(this.node.scaling, this.node.rotationQuaternion as NonNullable<typeof this.node.rotationQuaternion>, this.node.position)
    this.node.computeWorldMatrix(true)
  }

  setVisible(visible: boolean): void {
    this.visible = visible === true
    try { this.node.setEnabled(this.visible) } catch { /* ignore */ }
    if (this.visible) this.frameStep()
  }

  snapshot(): AvatarHatSnapshot {
    let world: { x: number; y: number; z: number } | null = null
    try {
      this.node.computeWorldMatrix(true)
      const wp = this.node.getAbsolutePosition()
      world = { x: wp.x, y: wp.y, z: wp.z }
    } catch { /* diagnostic only */ }
    return {
      enabled: true,
      visible: this.visible,
      anchorBone: AVATAR_HAT_ANCHOR_BONE,
      meshCount: this.counts.meshCount,
      vertices: this.counts.vertices,
      triangles: this.counts.triangles,
      worldPosition: world,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { if (this.observer) this.scene.onBeforeRenderObservable.remove(this.observer) } catch { /* best effort */ }
    for (const m of this.meshes) { try { m.dispose(false, false) } catch { /* ignore */ } }
    for (const mat of this.materials) { try { mat.dispose() } catch { /* ignore */ } }
    try { this.node.dispose() } catch { /* ignore */ }
  }
}

async function createBabylonHat(
  scene: Scene,
  root: TransformNode,
  model: AvatarModelInfo,
  visible: boolean,
  serial: number,
): Promise<BabylonHat | null> {
  const { TransformNode } = await import('@babylonjs/core/Meshes/transformNode.js')
  const { CreateCylinder } = await import('@babylonjs/core/Meshes/Builders/cylinderBuilder.js')
  const { CreateTorus } = await import('@babylonjs/core/Meshes/Builders/torusBuilder.js')
  const { CreateSphere } = await import('@babylonjs/core/Meshes/Builders/sphereBuilder.js')
  const { StandardMaterial } = await import('@babylonjs/core/Materials/standardMaterial.js')
  const { Color3 } = await import('@babylonjs/core/Maths/math.color.js')
  const { Matrix, Quaternion, Vector3 } = await import('@babylonjs/core/Maths/math.vector.js')

  const candidates = [AVATAR_HAT_ANCHOR_BONE, 'Bip01_Head', 'Bip01Head']
  let head: TransformNode | null = null
  for (const cand of candidates) {
    const hits = root.getDescendants(false, (n) => n.name === cand) as TransformNode[]
    for (const hit of hits) if (hit && typeof hit.getWorldMatrix === 'function') { head = hit; break }
    if (head) break
  }
  if (!head) return null

  const spec = AVATAR_HAT_SPEC
  const rawHeight = model.bounds && model.bounds.heightM > 0 ? model.bounds.heightM : 1.75
  const targetHeight = model.normalizedHeightM !== null ? model.normalizedHeightM : rawHeight
  const heightNorm = targetHeight > 0 ? targetHeight / 1.75 : 1

  const makeMat = (suffix: string, hex: string): StandardMaterial => {
    const m = new StandardMaterial('xingzhe-hat-' + suffix + '#' + serial, scene)
    m.diffuseColor = Color3.FromHexString(hex).scale(0.8)
    m.specularColor = new Color3(0.035, 0.03, 0.02)
    m.emissiveColor = new Color3(0.012, 0.011, 0.007)
    return m
  }
  const strawMat = makeMat('straw', spec.colors.straw)
  const darkMat = makeMat('straw-dark', spec.colors.strawDark)
  const cordMat = makeMat('cord', spec.colors.cord)
  const materials = [strawMat, darkMat, cordMat]

  const node = new TransformNode(AVATAR_HAT_NODE_PREFIX + '#' + serial, scene)
  node.rotationQuaternion = new Quaternion(0, 0, 0, 1)
  const meshes: Mesh[] = []

  const cone = CreateCylinder('xingzhe-hat-cone#' + serial, {
    height: spec.coneHeight,
    diameterTop: 0.004,
    diameterBottom: spec.coneRadius * 2,
    tessellation: spec.coneSegments,
    subdivisions: 1,
  }, scene)
  cone.position.y = spec.coneBaseY + spec.coneHeight / 2
  cone.material = strawMat
  meshes.push(cone)

  const brim = CreateTorus('xingzhe-hat-brim#' + serial, {
    diameter: spec.brimRadius * 2,
    thickness: spec.brimTube * 2,
    tessellation: spec.brimSegments,
  }, scene)
  brim.position.y = spec.brimY
  brim.material = darkMat
  meshes.push(brim)

  const band = CreateTorus('xingzhe-hat-band#' + serial, {
    diameter: spec.bandRadius * 2,
    thickness: spec.bandTube * 2,
    tessellation: spec.bandSegments,
  }, scene)
  band.position.y = spec.bandY
  band.material = cordMat
  meshes.push(band)

  const knob = CreateSphere('xingzhe-hat-knob#' + serial, {
    diameter: spec.knobRadius * 2,
    segments: spec.knobSegments,
  }, scene)
  knob.position.y = spec.knobY
  knob.material = darkMat
  meshes.push(knob)

  for (const m of meshes) {
    m.parent = node
    m.isPickable = false
    m.receiveShadows = true
    m.alwaysSelectAsActiveMesh = true
    m.metadata = { avatarAccessory: 'hat', owner: root.name }
  }

  // Calibrate the head-local matrix from the rest pose (same mount as old makeStrawHat()).
  head.computeWorldMatrix(true)
  const headWorld = head.getWorldMatrix()
  const headPos = headWorld.getTranslation()
  const mountPos = new Vector3(headPos.x, headPos.y + spec.offsetY * heightNorm, headPos.z + spec.offsetZ * heightNorm)
  const mountRot = Quaternion.RotationYawPitchRoll(spec.rotY, spec.rotX, spec.rotZ)
  const mountScale = spec.scale * heightNorm
  const hatWorld = Matrix.Compose(new Vector3(mountScale, mountScale, mountScale), mountRot, mountPos)
  const localToHead = hatWorld.multiply(Matrix.Invert(headWorld))
  localToHead.decompose(node.scaling, node.rotationQuaternion, node.position)
  node.computeWorldMatrix(true)

  return new BabylonHat({ scene, head, node, meshes, materials, localToHead, visible })
}


// ---------------------------------------------------------------------------
// 礼仪动作 / procedural gestures — bow (作揖) + kneel (跪拜)
// ---------------------------------------------------------------------------

/**
 * Runs once per rendered frame (after scene.animate() has written the Idle clip), reads the
 * animated bones and adds a procedural overlay:
 *   kneel: pelvis local-y drop (~-0.43 m world) + calf/foot fold (knee on ground, shins flat)
 *   bow:   Spine/Spine1/Spine2/Neck/Head local-z forward bend
 *   arms:  analytic two-bone IK -> palms together in front of the chest (spine2 + offset)
 * Weights come from avatarGesture.ts (enter -> worship -> hold -> rise); when the timeline
 * ends the overlay disappears and the next Idle frame restores the normal pose.
 */
class BabylonGesture implements AvatarGestureRig {
  private readonly scene: Scene
  private readonly root: TransformNode
  private readonly bones: Record<string, TransformNode>
  private readonly normalizeScale: number
  private readonly heightNorm: number
  private readonly V3: typeof Vector3
  private readonly Q: typeof Quaternion
  private readonly observer: Observer<Scene> | null
  private active: AvatarGestureName | null = null
  private elapsed = 0
  private lastTime: number | null = null
  private disposed = false
  private readonly mocap: AvatarMocapClipData | null
  /** W12: false → kneel uses the both-knee deep-bow procedural timeline (not the single-knee mocap). */
  private readonly useMocapKneel = false

  constructor(params: {
    scene: Scene
    root: TransformNode
    bones: Record<string, TransformNode>
    normalizeScale: number
    heightNorm: number
    V3: typeof Vector3
    Q: typeof Quaternion
    mocap?: AvatarMocapClipData | null
  }) {
    this.scene = params.scene
    this.root = params.root
    this.bones = params.bones
    this.normalizeScale = params.normalizeScale > 0 ? params.normalizeScale : 1
    this.heightNorm = params.heightNorm > 0 ? params.heightNorm : 1
    this.V3 = params.V3
    this.Q = params.Q
    this.mocap = params.mocap ?? null
    // insertFirst: run before the cloak/hat observers so they see this frame's gesture pose.
    this.observer = this.scene.onBeforeRenderObservable.add(() => { this.frameStep() }, -1, true)
  }

  play(name: AvatarGestureName): void {
    if (this.disposed) return
    this.active = name
    this.elapsed = 0
    this.lastTime = null
  }

  cancel(): void {
    this.active = null
    this.elapsed = 0
    this.lastTime = null
  }

  isActive(): boolean {
    return this.active !== null
  }

  snapshot(): AvatarGestureSnapshot | null {
    if (this.active === null) return null
    const snap = buildAvatarGestureSnapshot(this.active, this.elapsed, true)
    if (this.active === 'kneel' && this.mocap && this.useMocapKneel) return { ...snap, mocap: true }
    return snap
  }

  private frameStep(): void {
    if (this.disposed || this.active === null) return
    const name = this.active
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    let dt = this.lastTime === null ? 0 : (now - this.lastTime) / 1000
    this.lastTime = now
    if (!(dt > 0)) dt = 0
    if (dt > 0.05) dt = 0.05
    this.elapsed += dt
    if (this.elapsed >= AVATAR_GESTURE_DURATION[name]) {
      this.active = null
      this.elapsed = 0
      this.lastTime = null
      return
    }
    if (name === 'kneel' && this.mocap && this.useMocapKneel) {
      // (2026-12-20 W12: disabled — Fixing_Kneeling is a single-knee 'fixing' clip; user requires
      // 双膝下跪 + 叩首 → use the procedural both-knee deep-bow path below.)
      // 5.2 s UAL1 Fixing_Kneeling retarget, time-compressed into the 3.8 s kneel timeline;
      // bow + prayer-hands IK are still layered on top (skip the procedural kneel block).
      const duration = AVATAR_GESTURE_DURATION[name]
      const mt = Math.min(1, this.elapsed / duration) * this.mocap.duration
      this.applyMocapPose(mt)
      this.applyWeights(name, this.elapsed, true, true)
    } else {
      this.applyWeights(name, this.elapsed)
    }
  }

  /** Sample the retargeted KneelMocap clip at t seconds and write bone local rotations / pelvis position. */
  private applyMocapPose(t: number): void {
    const m = this.mocap
    if (!m) return
    const Q = this.Q
    for (const [name, track] of m.rotations) {
      // 2026-12-20 feedback: mocap Fixing_Kneeling arms reach to the ground (looked like 抱头
      // when IK was layered). Skip clavicle/arm mocap and use the Idle arm rest as the IK base
      // so the two-bone solve shapes proper 双手合十 at the chest.
      if (/Clavicle|UpperArm|Forearm|Hand/.test(name)) continue
      const node = this.bones[name]
      if (!node || !node.rotationQuaternion) continue
      const ts = track.times
      let lo = 0, hi = ts.length - 1
      if (t <= ts[0]) hi = 0
      else if (t >= ts[hi]) lo = hi
      else {
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid }
      }
      const q = track.quats
      if (lo === hi) node.rotationQuaternion.set(q[lo * 4], q[lo * 4 + 1], q[lo * 4 + 2], q[lo * 4 + 3])
      else {
        const a = (t - ts[lo]) / Math.max(ts[hi] - ts[lo], 1e-6)
        const q1 = new Q(q[lo * 4], q[lo * 4 + 1], q[lo * 4 + 2], q[lo * 4 + 3])
        const q2 = new Q(q[hi * 4], q[hi * 4 + 1], q[hi * 4 + 2], q[hi * 4 + 3])
        Q.SlerpToRef(q1, q2, a, node.rotationQuaternion)
      }
      node.computeWorldMatrix(true)
    }
    const tr = m.translation
    if (tr) {
      const node = this.bones[tr.bone]
      if (node) {
        const ts = tr.times
        let lo = 0, hi = ts.length - 1
        if (t <= ts[0]) hi = 0
        else if (t >= ts[hi]) lo = hi
        else { while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid } }
        const v = tr.values
        if (lo === hi) node.position.set(v[lo * 3], v[lo * 3 + 1], v[lo * 3 + 2])
        else {
          const a = (t - ts[lo]) / Math.max(ts[hi] - ts[lo], 1e-6)
          for (let k = 0; k < 3; k++) {
            const val = v[lo * 3 + k] + (v[hi * 3 + k] - v[lo * 3 + k]) * a
            if (k === 0) node.position.x = val; else if (k === 1) node.position.y = val; else node.position.z = val
          }
        }
        node.computeWorldMatrix(true)
      }
    }
  }

  /** Aim the hand bone toward the middle-finger bone so fingers point up — 合十 palms. */
  private orientPrayerHands(): void {
    const V = this.V3
    const fwd = V.TransformNormal(new V(0, 0, 1), this.root.getWorldMatrix())
    if (fwd.length() > 1e-6) fwd.normalize()
    const want = new V(fwd.x * 0.15, 1, fwd.z * 0.15)
    if (want.length() > 1e-6) want.normalize()
    for (const side of ['L', 'R'] as const) {
      const hand = this.bones['Bip01 ' + side + ' Hand']
      const finger = this.bones['Bip01 ' + side + ' Finger2']
      if (!hand || !finger || !hand.rotationQuaternion) continue
      hand.computeWorldMatrix(true)
      finger.computeWorldMatrix(true)
      const hp = hand.getAbsolutePosition()
      const fp = finger.getAbsolutePosition()
      const cur = fp.subtract(hp)
      if (cur.length() < 1e-4) continue
      cur.normalize()
      const dq = this.deltaQuat(cur, want)
      const wq = this.worldQuat(hand)
      const pq = this.worldQuat(hand.parent as TransformNode)
      const local = pq.invert().multiply(dq.multiply(wq))
      hand.rotationQuaternion.copyFrom(local)
      hand.computeWorldMatrix(true)
      finger.computeWorldMatrix(true)
    }
  }

  private rotateZ(node: TransformNode | undefined, angle: number): void {
    if (!node || !node.rotationQuaternion || Math.abs(angle) < 1e-7) return
    node.rotationQuaternion.multiplyInPlace(this.Q.RotationAxis(new this.V3(0, 0, 1), angle))
  }

  private applyWeights(name: AvatarGestureName, t: number, skipKneel = false, skipBow = false): void {
    const w = avatarGestureWeights(name, t)
    const b = this.bones
    if (w.kneel > 0 && !skipKneel) {
      // W12 双膝下跪: pelvis drop ~0.43 m + both knees fold with the shins; thighs stay near vertical
      // so both knees reach the ground. (Previous mocap Fixing_Kneeling = single knee → disabled.)
      b['Bip01 Pelvis'].position.y -= 44.3 * w.kneel
      this.rotateZ(b['Bip01 L Calf'], -1.45 * w.kneel)
      this.rotateZ(b['Bip01 R Calf'], -1.45 * w.kneel)
      this.rotateZ(b['Bip01 L Foot'], 0.0 * w.kneel)
      this.rotateZ(b['Bip01 R Foot'], 0.0 * w.kneel)
    }
    if (w.bow > 0 && !skipBow) {
      // 叩首: double the spine/neck/head bow for kneel (head toward the ground).
      const kbow = name === 'kneel' ? 2.0 : 1
      this.rotateZ(b['Bip01 Spine'], 0.12 * kbow * w.bow)
      this.rotateZ(b['Bip01 Spine1'], 0.18 * kbow * w.bow)
      this.rotateZ(b['Bip01 Spine2'], 0.22 * kbow * w.bow)
      this.rotateZ(b['Bip01 Neck'], 0.18 * kbow * w.bow)
      this.rotateZ(b['Bip01 Head'], 0.15 * kbow * w.bow)
    }
    if (w.arms > 0) {
      b['Bip01 Spine2'].computeWorldMatrix(true)
      const target = this.armTarget()
      if (name === 'kneel') {
        // 合十: keep two palm centres ~1.5 cm apart so both hands read (not one blob).
        const wm = this.root.getWorldMatrix().m
        const rl = Math.hypot(wm[0], wm[2]) || 1
        const rx = wm[0] / rl, rz = wm[2] / rl
        const tL = target.clone(); tL.x += rx * 0.015; tL.z += rz * 0.015
        const tR = target.clone(); tR.x -= rx * 0.015; tR.z -= rz * 0.015
        this.solveArm('L', tL, w.arms)
        this.solveArm('R', tR, w.arms)
        this.orientPrayerHands()
      } else {
        this.solveArm('L', target, w.arms)
        this.solveArm('R', target, w.arms)
      }
    }
  }

  /** Prayer-hands target: in front of the chest, derived from the (already bowed) Spine2 world position. */
  private armTarget(): Vector3 {
    const V = this.V3
    const spine2 = this.bones['Bip01 Spine2']
    spine2.computeWorldMatrix(true)
    const p = spine2.getAbsolutePosition()
    const wm = this.root.getWorldMatrix()
    const fwd = V.TransformNormal(new V(0, 0, 1), wm)
    if (fwd.length() > 1e-6) fwd.normalize()
    const k = (this.root.scaling.x / this.normalizeScale) * this.heightNorm
    if (this.active === 'kneel') {
      // 跪拜合十当胸: target below the bowed head, in front of Spine2 — never above the hat.
      const h = this.bones['Bip01 Head'].getAbsolutePosition()
      const ty = Math.min(p.y - 0.05 * k, h.y - 0.16 * k)
      return new V(p.x + fwd.x * 0.17 * k, ty, p.z + fwd.z * 0.17 * k)
    }
    return new V(p.x + fwd.x * 0.23 * k, p.y + 0.11 * k, p.z + fwd.z * 0.23 * k)
  }

  private poleFor(side: 'L' | 'R'): Vector3 {
    const V = this.V3
    const local = new V(side === 'L' ? 0.55 : -0.55, -1, 0.2)
    const pole = V.TransformNormal(local, this.root.getWorldMatrix())
    if (pole.length() > 1e-6) pole.normalize()
    return pole
  }

  private worldQuat(node: TransformNode): Quaternion {
    const s = new this.V3()
    const q = new this.Q()
    const t = new this.V3()
    node.getWorldMatrix().decompose(s, q, t)
    return q
  }

  private deltaQuat(from: Vector3, to: Vector3): Quaternion {
    const V = this.V3
    const Q = this.Q
    let dot = V.Dot(from, to)
    if (dot > 1) dot = 1
    if (dot < -1) dot = -1
    if (dot > 0.99999) return Q.Identity()
    const axis = V.Cross(from, to)
    const len = axis.length()
    if (len < 1e-6) return Q.Identity()
    axis.scaleInPlace(1 / len)
    return Q.RotationAxis(axis, Math.acos(dot))
  }

  /**
   * Analytic two-bone arm IK (upper arm + forearm) to a world target with a pole hint.
   * Quaternion results are slerped from the current animated local rotation by 'weight'.
   */
  private solveArm(side: 'L' | 'R', target: Vector3, weight: number): void {
    if (weight <= 0.001) return
    const V = this.V3
    const Q = this.Q
    const prefix = 'Bip01 ' + side + ' '
    const ub = this.bones[prefix + 'UpperArm']
    const fb = this.bones[prefix + 'Forearm']
    const hb = this.bones[prefix + 'Hand']
    if (!ub || !fb || !hb) return
    ub.computeWorldMatrix(true)
    fb.computeWorldMatrix(true)
    hb.computeWorldMatrix(true)
    const S = ub.getAbsolutePosition().clone()
    const E = fb.getAbsolutePosition().clone()
    const W = hb.getAbsolutePosition().clone()
    const L1 = E.subtract(S).length()
    const L2 = W.subtract(E).length()
    if (!(L1 > 1e-4 && L2 > 1e-4)) return
    const dir = target.subtract(S)
    let d = dir.length()
    if (!(d > 1e-4)) return
    dir.normalize()
    d = Math.min(L1 + L2 - 0.01, Math.max(Math.abs(L1 - L2) + 0.01, d))
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a))
    const pole = this.poleFor(side)
    let perp = pole.subtract(dir.scale(V.Dot(pole, dir)))
    if (perp.length() < 1e-5) perp = new V(0, -1, 0)
    perp.normalize()
    const E2 = S.add(dir.scale(a)).add(perp.scale(h))

    // upper arm: aim the current shoulder->elbow direction at the IK elbow
    const baseUp = ub.rotationQuaternion ? ub.rotationQuaternion.clone() : Q.Identity()
    const wqUp = this.worldQuat(ub)
    const pqUp = this.worldQuat(ub.parent as TransformNode)
    const curUp = E.subtract(S)
    const wantUp = E2.subtract(S)
    if (curUp.length() > 1e-5 && wantUp.length() > 1e-5) {
      curUp.normalize()
      wantUp.normalize()
      const qd = this.deltaQuat(curUp, wantUp)
      const ikUp = pqUp.invert().multiply(qd.multiply(wqUp))
      ub.rotationQuaternion?.copyFrom(Q.Slerp(baseUp, ikUp, weight))
      ub.computeWorldMatrix(true)
      fb.computeWorldMatrix(true)
      hb.computeWorldMatrix(true)
    }

    // forearm: aim the current elbow->hand direction at the target
    const F = fb.getAbsolutePosition().clone()
    const H = hb.getAbsolutePosition().clone()
    const curFore = H.subtract(F)
    const wantFore = target.subtract(F)
    if (curFore.length() > 1e-5 && wantFore.length() > 1e-5) {
      curFore.normalize()
      wantFore.normalize()
      const baseFore = fb.rotationQuaternion ? fb.rotationQuaternion.clone() : Q.Identity()
      const wqFore = this.worldQuat(fb)
      const pqFore = this.worldQuat(fb.parent as TransformNode)
      const qd2 = this.deltaQuat(curFore, wantFore)
      const ikFore = pqFore.invert().multiply(qd2.multiply(wqFore))
      fb.rotationQuaternion?.copyFrom(Q.Slerp(baseFore, ikFore, weight))
      fb.computeWorldMatrix(true)
      hb.computeWorldMatrix(true)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = null
    try { if (this.observer) this.scene.onBeforeRenderObservable.remove(this.observer) } catch { /* best effort */ }
  }
}

async function createBabylonGesture(
  scene: Scene,
  root: TransformNode,
  normalizeScale: number,
  heightNorm: number,
  mocap?: AvatarMocapClipData | null,
): Promise<BabylonGesture | null> {
  const { Vector3, Quaternion } = await import('@babylonjs/core/Maths/math.vector.js')
  const bones: Record<string, TransformNode> = {}
  const wanted = new Set<string>([...AVATAR_GESTURE_BONES])
  if (mocap) for (const name of mocap.rotations.keys()) wanted.add(name)
  if (mocap) { wanted.add('Bip01 L Finger2'); wanted.add('Bip01 R Finger2') }
  for (const name of wanted) {
    const hits = root.getDescendants(false, (n) => n.name === name) as TransformNode[]
    const hit = hits.find((h) => h && typeof h.getWorldMatrix === 'function')
    if (hit) bones[name] = hit
  }
  for (const name of AVATAR_GESTURE_BONES) if (!bones[name]) return null
  return new BabylonGesture({ scene, root, bones, normalizeScale, heightNorm, V3: Vector3, Q: Quaternion, mocap: mocap ?? null })
}


// ---------------------------------------------------------------------------
// 中国古典长袍 / classical cross-collar robe (2026-12-20 feedback)
// ---------------------------------------------------------------------------

/**
 * Scene-level procedural robe: a 14×24 lathe tube (neck→shoulders→waist→ankle hem)
 * painted 月白 with indigo 交领 / sash / hem band.  Like the hat it is NOT parented to
 * avatar.root (the app's root child-mesh count stays 3 skinned); instead the root's
 * world matrix is copied to the mesh every rendered frame.
 */
class BabylonRobe implements AvatarRobeRig {
  readonly mesh: Mesh
  private readonly scene: Scene
  private readonly root: TransformNode
  private readonly material: StandardMaterial
  private readonly texture: DynamicTexture
  private readonly observer: Observer<Scene> | null
  private readonly bones: Record<string, TransformNode>
  private readonly restInverse: Record<string, Matrix>
  private readonly vWeights: Array<Array<{ name: string; w: number }>>
  private readonly basePositions: Float32Array
  private readonly restNormals: Float32Array
  private readonly positions: Float32Array
  private readonly normals: Float32Array
  private readonly cols: number
  private readonly rows: number
  private readonly counts: { vertices: number; triangles: number; topY: number; bottomY: number }
  private readonly layout: string
  private visible: boolean
  private disposed = false

  constructor(params: {
    scene: Scene
    root: TransformNode
    mesh: Mesh
    material: StandardMaterial
    texture: DynamicTexture
    bones: Record<string, TransformNode>
    restInverse: Record<string, Matrix>
    geometry: ReturnType<typeof buildAvatarRobeGeometry>
    visible: boolean
    layout: string
  }) {
    this.scene = params.scene
    this.root = params.root
    this.mesh = params.mesh
    this.material = params.material
    this.texture = params.texture
    this.bones = params.bones
    this.restInverse = params.restInverse
    const g = params.geometry
    this.basePositions = Float32Array.from(g.positions)
    this.restNormals = Float32Array.from(g.normals)
    this.positions = Float32Array.from(g.positions)
    this.normals = Float32Array.from(g.normals)
    this.cols = AVATAR_ROBE_SEGMENTS
    this.rows = Math.floor(g.vertexCount / AVATAR_ROBE_SEGMENTS)
    this.vWeights = []
    for (let i = 0; i < g.vertexCount; i++) this.vWeights.push(avatarRobeVertexWeights(g.positions[i * 3 + 1], g.positions[i * 3]))
    this.counts = { vertices: g.vertexCount, triangles: g.triangleCount, topY: g.topY, bottomY: g.bottomY }
    this.layout = params.layout
    this.visible = params.visible !== false
    this.mesh.setEnabled(this.visible)
    this.applySkin()
    this.observer = params.scene.onBeforeRenderObservable.add(() => { this.frameStep() })
  }

  /** CPU skin: world = sum(w_b * boneWorld(t) * inv(boneRestWorld) * restVertex). */
  private applySkin(): void {
    if (this.disposed) return
    const deltas: Record<string, ArrayLike<number>> = {}
    for (const n of AVATAR_ROBE_SKIN_BONES) {
      const node = this.bones[n]
      if (!node) continue
      node.computeWorldMatrix(true)
      const inv = this.restInverse[n]
      // Babylon uses row-vector convention: world = restPos * inv(restWorld) * worldNow.
      deltas[n] = inv.multiply(node.getWorldMatrix()).m
    }
    const pos = this.positions, base = this.basePositions, wts = this.vWeights
    const n = this.counts.vertices
    for (let i = 0; i < n; i++) {
      const vx = base[i * 3], vy = base[i * 3 + 1], vz = base[i * 3 + 2]
      let x = 0, y = 0, z = 0
      for (const bw of wts[i]) {
        const m = deltas[bw.name]
        if (!m) continue
        x += bw.w * (m[0] * vx + m[4] * vy + m[8] * vz + m[12])
        y += bw.w * (m[1] * vx + m[5] * vy + m[9] * vz + m[13])
        z += bw.w * (m[2] * vx + m[6] * vy + m[10] * vz + m[14])
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z
    }
    const cols = this.cols, rows = this.rows, nrm = this.normals
    for (let r0 = 0; r0 < rows; r0++) {
      const rU = Math.min(rows - 1, r0 + 1), rD = Math.max(0, r0 - 1)
      for (let j = 0; j < cols; j++) {
        const jp = (j + 1) % cols, jm = (j + cols - 1) % cols
        const i = r0 * cols + j
        const pu = rU * cols + j, pd = rD * cols + j, pj = r0 * cols + jp, pjm = r0 * cols + jm
        const ax = pos[pu * 3] - pos[pd * 3], ay = pos[pu * 3 + 1] - pos[pd * 3 + 1], az = pos[pu * 3 + 2] - pos[pd * 3 + 2]
        const bx = pos[pj * 3] - pos[pjm * 3], by = pos[pj * 3 + 1] - pos[pjm * 3 + 1], bz = pos[pj * 3 + 2] - pos[pjm * 3 + 2]
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
        const l = Math.hypot(nx, ny, nz) || 1
        nx /= l; ny /= l; nz /= l
        if (nx * this.restNormals[i * 3] + ny * this.restNormals[i * 3 + 1] + nz * this.restNormals[i * 3 + 2] < 0) { nx = -nx; ny = -ny; nz = -nz }
        nrm[i * 3] = nx; nrm[i * 3 + 1] = ny; nrm[i * 3 + 2] = nz
      }
    }
    try {
      this.mesh.updateVerticesData('position', pos, false)
      this.mesh.updateVerticesData('normal', nrm, false)
    } catch { /* cosmetic */ }
  }

  private frameStep(): void {
    if (this.disposed || !this.visible) return
    this.applySkin()
  }

  setVisible(visible: boolean): void {
    this.visible = visible === true
    try { this.mesh.setEnabled(this.visible) } catch { /* ignore */ }
    if (this.visible) this.applySkin()
  }

  snapshot(): AvatarRobeSnapshot | null {
    if (this.disposed) return null
    let hemAboveFeetM = 0
    try {
      let minY = Infinity
      for (let i = 0; i < this.counts.vertices; i++) if (this.positions[i * 3 + 1] < minY) minY = this.positions[i * 3 + 1]
      const rootY = this.root.getAbsolutePosition().y
      hemAboveFeetM = Math.max(0, minY - rootY)
    } catch { /* diagnostics only */ }
    let world: { x: number; y: number; z: number } | null = null
    try { const wp = this.root.getAbsolutePosition(); world = { x: wp.x, y: wp.y, z: wp.z } } catch { /* ignore */ }
    return {
      enabled: true,
      visible: this.visible,
      vertices: this.counts.vertices,
      triangles: this.counts.triangles,
      topY: this.counts.topY,
      bottomY: this.counts.bottomY,
      hemAboveFeetM,
      world,
      layout: this.layout,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { if (this.observer) this.scene.onBeforeRenderObservable.remove(this.observer) } catch { /* best effort */ }
    try { this.mesh.dispose(false, false) } catch { /* best effort */ }
    try { this.material.dispose(true, true) } catch { /* best effort */ }
    try { this.texture.dispose() } catch { /* best effort */ }
  }
}

async function createBabylonRobe(
  scene: Scene,
  root: TransformNode,
  model: AvatarModelInfo,
  visible: boolean,
  serial: number,
  variant: 'robe' | 'backCover' | 'mantle' = 'robe',
): Promise<BabylonRobe> {
  const isGreen = variant !== 'robe'
  const { Mesh } = await import('@babylonjs/core/Meshes/mesh.js')
  const { VertexData } = await import('@babylonjs/core/Meshes/mesh.vertexData.js')
  const { StandardMaterial } = await import('@babylonjs/core/Materials/standardMaterial.js')
  const { DynamicTexture } = await import('@babylonjs/core/Materials/Textures/dynamicTexture.js')
  const { Texture } = await import('@babylonjs/core/Materials/Textures/texture.js')
  const { Matrix } = await import('@babylonjs/core/Maths/math.vector.js')

  const geom = variant === 'mantle' ? buildAvatarMantleGeometry() : variant === 'backCover' ? buildAvatarBackCoverGeometry() : buildAvatarRobeGeometry(AVATAR_ROBE_RINGS, AVATAR_ROBE_SEGMENTS)
  const TEXW = isGreen ? 512 : 1024, TEXH = isGreen ? 768 : 1024
  const texName = variant === 'robe' ? 'xingzhe-robe-tex#' + serial : variant === 'mantle' ? 'xingzhe-mantle-tex#' + serial : 'xingzhe-backcover-tex#' + serial
  const tex = new DynamicTexture(texName, { width: TEXW, height: TEXH }, scene, true)
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D
  if (isGreen) paintCloakTexture(ctx, TEXW, TEXH)
  else paintAvatarRobeTexture(ctx, TEXW, TEXH)
  tex.update(true)
  tex.wrapU = Texture.CLAMP_ADDRESSMODE
  tex.wrapV = Texture.CLAMP_ADDRESSMODE
  tex.anisotropicFilteringLevel = 4
  tex.hasAlpha = false

  const matName = variant === 'robe' ? 'xingzhe-robe-mat#' + serial : variant === 'mantle' ? 'xingzhe-mantle-mat#' + serial : 'xingzhe-backcover-mat#' + serial
  const mat = new StandardMaterial(matName, scene)
  mat.diffuseTexture = tex
  mat.specularColor.set(0.07, 0.075, 0.07)
  mat.emissiveColor.set(0.055, 0.06, 0.058)
  mat.backFaceCulling = false
  mat.twoSidedLighting = true

  const meshName = variant === 'robe' ? AVATAR_ROBE_MESH_NAME + '#' + serial : variant === 'mantle' ? 'XingzheShoulderDrape#' + serial : 'XingzheCloakLiner#' + serial
  const mesh = new Mesh(meshName, scene)
  const vd = new VertexData()
  vd.positions = Array.from(geom.positions)
  vd.normals = Array.from(geom.normals)
  vd.uvs = Array.from(geom.uvs)
  vd.indices = geom.indices.slice()
  vd.applyToMesh(mesh, true)
  mesh.material = mat
  mesh.isPickable = false
  mesh.receiveShadows = true
  mesh.alwaysSelectAsActiveMesh = true
  mesh.metadata = { avatarAccessory: variant === 'robe' ? 'robe' : variant, owner: root.name }

  const skinBones: Record<string, TransformNode> = {}
  for (const n of AVATAR_ROBE_SKIN_BONES) {
    const hit = root.getDescendants(false, (x) => x.name === n)[0] as TransformNode | undefined
    if (!hit) throw new Error('avatarRobe: missing skin bone ' + n)
    skinBones[n] = hit
  }
  const prevScaling = root.scaling.clone()
  const ns = model.normalizeScale > 0 ? model.normalizeScale : 1
  root.scaling.setAll(ns)
  root.computeWorldMatrix(true)
  const restInverse: Record<string, Matrix> = {}
  for (const n of AVATAR_ROBE_SKIN_BONES) {
    const node = skinBones[n]
    node.computeWorldMatrix(true)
    restInverse[n] = Matrix.Invert(node.getWorldMatrix())
  }
  root.scaling.copyFrom(prevScaling)
  root.computeWorldMatrix(true)

  return new BabylonRobe({
    scene, root, mesh, material: mat, texture: tex,
    bones: skinBones, restInverse, geometry: geom, visible, layout: variant === 'robe' ? 'chinese-robe-14x24' : variant === 'mantle' ? 'shoulder-mantle-9x24' : 'cloak-backcover-9x10',
  })
}

class BabylonAvatarRig implements AvatarVisualRig {
  readonly clipNames: string[]
  readonly model: AvatarModelInfo
  readonly root: TransformNode
  readonly cloak: AvatarCloakRig | null
  readonly hat: AvatarHatRig | null
  readonly gesture: AvatarGestureRig | null
  readonly robe: AvatarRobeRig | null
  readonly covers: AvatarRobeRig[]
  /** W38: foot-ground IK layer (Babylon adapter). */
  readonly footIK: AvatarFootIKRig | null
  private readonly groups = new Map<string, ClipBindingRecord>()
  private readonly container: AssetContainer
  private readonly baseScale: number
  private disposed = false

  constructor(root: TransformNode, container: AssetContainer, groups: Map<string, ClipBindingRecord>, model: AvatarModelInfo, baseScale = 1, cloak: AvatarCloakRig | null = null, hat: AvatarHatRig | null = null, gesture: AvatarGestureRig | null = null, robe: AvatarRobeRig | null = null, covers: AvatarRobeRig[] = [], footIK: AvatarFootIKRig | null = null) {
    this.root = root
    this.container = container
    this.groups = groups
    this.model = model
    this.baseScale = baseScale
    this.cloak = cloak
    this.hat = hat
    this.gesture = gesture
    this.robe = robe
    this.covers = covers
    this.footIK = footIK
    this.clipNames = [...groups.keys()]
  }

  setTransform(t: AvatarTransform): void {
    this.root.position.set(t.x, t.y, t.z)
    this.root.rotation.y = t.yaw
    this.root.scaling.setAll(t.scale * this.baseScale)
  }

  setVisible(visible: boolean): void {
    this.root.setEnabled(visible)
    this.cloak?.setVisible(visible)
    this.hat?.setVisible(visible)
    this.robe?.setVisible(visible)
    for (const c of this.covers) c.setVisible(visible)
  }

  setParent(parent: TransformNode | null): void {
    this.root.parent = parent
  }

  startClip(clip: string, loop: boolean, speedRatio: number, weight: number): void {
    const rec = this.groups.get(clip)
    if (!rec) throw new Error('AvatarVisual: unknown clip "' + clip + '"')
    const g = rec.group
    if (g.isStarted) g.stop(true)
    g.loopAnimation = loop
    g.speedRatio = speedRatio
    g.weight = weight
    g.start(loop, speedRatio)
  }

  setClipSpeed(clip: string, speedRatio: number): void {
    const rec = this.groups.get(clip)
    if (!rec) return
    rec.group.speedRatio = speedRatio
  }

  setClipWeight(clip: string, weight: number): void {
    const rec = this.groups.get(clip)
    if (!rec) return
    rec.group.weight = weight
  }

  stopClip(clip: string): void {
    const rec = this.groups.get(clip)
    if (!rec) return
    if (rec.group.isStarted) rec.group.stop(true)
    rec.group.weight = 0
  }

  isClipPlaying(clip: string): boolean {
    const rec = this.groups.get(clip)
    return rec ? rec.group.isStarted : false
  }

  getClipTime(clip: string): number | null {
    const rec = this.groups.get(clip)
    if (!rec) return null
    try {
      const frame = rec.group.getRetainedCurrentFrame()
      return frame / (rec.frameRate > 0 ? rec.frameRate : 60)
    } catch {
      return null
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try {
      for (const rec of this.groups.values()) {
        try { if (rec.group.isStarted) rec.group.stop(true) } catch { /* best effort */ }
      }
      try { this.cloak?.dispose() } catch { /* best effort */ }
      try { this.hat?.dispose() } catch { /* best effort */ }
      try { this.gesture?.dispose() } catch { /* best effort */ }
      try { this.footIK?.dispose() } catch { /* best effort */ }
      try { this.robe?.dispose() } catch { /* best effort */ }
      for (const c of this.covers) { try { c.dispose() } catch { /* best effort */ } }
      try { this.container.dispose() } catch { /* best effort */ }
      try { this.root.dispose() } catch { /* best effort */ }
    } finally {
      this.groups.clear()
    }
  }
}

function measureSkinnedBounds(meshes: AbstractMesh[]): AvatarBoundsInfo | null {
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  let measured = 0
  for (const mesh of meshes) {
    if (typeof (mesh as { refreshBoundingInfo?: unknown }).refreshBoundingInfo !== 'function') continue
    try {
      mesh.computeWorldMatrix(true)
      ;(mesh as unknown as { refreshBoundingInfo: (applySkeleton: boolean, applyMorph: boolean) => unknown }).refreshBoundingInfo(true, true)
      const bb = mesh.getBoundingInfo().boundingBox
      if (!bb || !Number.isFinite(bb.minimumWorld.x) || !Number.isFinite(bb.maximumWorld.x)) continue
      if (!Number.isFinite(bb.minimumWorld.y) || !Number.isFinite(bb.maximumWorld.y)) continue
      minX = Math.min(minX, bb.minimumWorld.x)
      minY = Math.min(minY, bb.minimumWorld.y)
      minZ = Math.min(minZ, bb.minimumWorld.z)
      maxX = Math.max(maxX, bb.maximumWorld.x)
      maxY = Math.max(maxY, bb.maximumWorld.y)
      maxZ = Math.max(maxZ, bb.maximumWorld.z)
      measured += 1
    } catch {
      // measurement is diagnostic only; ignore individual failures
    }
  }
  if (measured === 0) return null
  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    heightM: maxY - minY,
    widthM: maxX - minX,
    depthM: maxZ - minZ,
  }
}

let avatarRootSerial = 0

/**
 * Load the old-site avatar GLB into a Babylon scene and return the controller.
 * Requires a right-handed scene for the documented yaw convention.
 */
export async function loadAvatarVisual(scene: Scene, options: AvatarVisualOptions = {}): Promise<AvatarVisual> {
  const url = resolveAvatarUrl(options)
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now())

  const { LoadAssetContainerAsync } = await import('@babylonjs/core/Loading/sceneLoader.js')
  await import('@babylonjs/loaders/glTF/2.0')
  const { TransformNode } = await import('@babylonjs/core/Meshes/transformNode.js')

  let container: AssetContainer | null = null
  let root: TransformNode | null = null
  try {
    container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
    container.addAllToScene()

    // ---- animation groups -> canonical clip map ---------------------------
    const allGroups: AnimationGroup[] = (container.animationGroups ?? []).slice()
    const byName = new Map<string, ClipBindingRecord>()
    let mocapKneelGroup: AnimationGroup | null = null
    for (const g of allGroups) {
      // Extra mocap gesture clip: not part of AVATAR_CLIP_NAMES / byName / model.clips.
      if (g.name === 'KneelMocap') { mocapKneelGroup = g; continue }
      const canonical = canonicalClipName(g.name)
      if (byName.has(canonical)) continue
      let frameRate = 60
      const first = g.targetedAnimations && g.targetedAnimations[0]
      if (first && first.animation && typeof first.animation.framePerSecond === 'number' && first.animation.framePerSecond > 0) {
        frameRate = first.animation.framePerSecond
      }
      byName.set(canonical, { name: canonical, group: g, frameRate })
    }
    const missing = AVATAR_CLIP_NAMES.filter((n) => !byName.has(n))
    if (options.requireAllClips !== false && missing.length > 0) {
      throw new Error('avatar GLB "' + url + '" is missing clips: ' + missing.join(', ') + ' (found: ' + allGroups.map((g) => g.name).join(', ') + ')')
    }
    for (const rec of byName.values()) {
      // Do not let the loader auto-play; clips are started explicitly by AvatarVisual.
      try { if (rec.group.isStarted) rec.group.stop(true) } catch { /* ignore */ }
    }
    if (mocapKneelGroup) { try { mocapKneelGroup.stop(true) } catch { /* ignore */ } }
    const mocapKneel = mocapKneelGroup ? extractMocapClip(mocapKneelGroup) : null

    // ---- root TransformNode + reparent the top-level loaded nodes ---------
    avatarRootSerial += 1
    root = new TransformNode((options.name ?? DEFAULT_AVATAR_NAME) + '#' + avatarRootSerial, scene)
    const top: Array<AbstractMesh | TransformNode> = []
    for (const m of container.meshes) if (!m.parent) top.push(m)
    for (const n of container.transformNodes) if (!n.parent) top.push(n)
    for (const n of top) n.parent = root

    // ---- mesh setup / model statistics ------------------------------------
    let triangles = 0
    let vertices = 0
    let skinnedMeshes = 0
    let geometryMeshes = 0
    for (const m of container.meshes) {
      if (typeof m.getTotalIndices === 'function') triangles += Math.floor(m.getTotalIndices() / 3)
      if (typeof m.getTotalVertices === 'function') vertices += m.getTotalVertices()
      if (typeof m.getTotalVertices === 'function' && m.getTotalVertices() > 0) geometryMeshes += 1
      if (m.skeleton) skinnedMeshes += 1
      m.isPickable = options.isPickable === true
      m.receiveShadows = options.receiveShadows !== false
      m.alwaysSelectAsActiveMesh = true
      try { m.computeWorldMatrix(true) } catch { /* ignore */ }
    }
    let joints = 0
    for (const s of container.skeletons) joints += s.bones ? s.bones.length : 0

    const clipDurations: Record<string, number> = {}
    for (const rec of byName.values()) {
      try {
        const len = rec.group.getLength()
        if (Number.isFinite(len)) clipDurations[rec.name] = Math.round(len * 10000) / 10000
      } catch { /* ignore */ }
    }

    const loadMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10
    const bounds = measureSkinnedBounds(container.meshes as AbstractMesh[])

    const normalizeTarget = options.normalizeHeightM === undefined ? AVATAR_ASSET.heightM : options.normalizeHeightM
    let normalizeScale = 1
    let normalizedHeightM: number | null = null
    if (typeof normalizeTarget === 'number' && Number.isFinite(normalizeTarget) && normalizeTarget > 0 && bounds && bounds.heightM > 0) {
      normalizeScale = normalizeTarget / bounds.heightM
      normalizedHeightM = normalizeTarget
    }

    const clipNames = [...byName.keys()]
    const model: AvatarModelInfo = {
      url,
      loadMs,
      meshes: geometryMeshes,
      skinnedMeshes,
      triangles,
      vertices,
      skeletons: container.skeletons.length,
      joints,
      materials: container.materials.length,
      textures: container.textures.length,
      clips: clipNames,
      clipDurations,
      bounds,
      normalizeScale,
      normalizedHeightM,
    }

    // ---- optional procedural 披风 / cloak (W14: default OFF — removed at user request) ----
    let cloak: BabylonCloak | null = null
    if (options.cloak) {
      const cloakOptions: CloakOptions = typeof options.cloak === 'object' && options.cloak !== null ? options.cloak : {}
      cloak = await createBabylonCloak(scene, root, model, cloakOptions, options.visible !== false, avatarRootSerial)
    }

    // ---- optional procedural 斗笠 / straw hat (default on; old-site Xingzhe look) ---------
    let hat: BabylonHat | null = null
    if (options.hat !== false) {
      hat = await createBabylonHat(scene, root, model, options.visible !== false, avatarRootSerial)
    }

    // ---- procedural 礼仪 gestures (bow / kneel) — additive pose layer over Idle ----
    let gesture: BabylonGesture | null = null
    if (options.gesture !== false) {
      const rawH = model.bounds && model.bounds.heightM > 0 ? model.bounds.heightM : CLOAK_LAYOUT_HEIGHT_M
      const targetH = model.normalizedHeightM !== null ? model.normalizedHeightM : rawH
      gesture = await createBabylonGesture(scene, root, normalizeScale, targetH > 0 ? targetH / CLOAK_LAYOUT_HEIGHT_M : 1, mocapKneel)
    }

    // ---- 中国古典长袍 (procedural cross-collar robe; covers legs under the swinging cloak) ----
    let robe: BabylonRobe | null = null
    // W12: 用户反馈袍子太粗糙 → 默认关闭（需要时显式 options.robe === true 可开，实验用）。
    if (options.robe === true) {
      robe = await createBabylonRobe(scene, root, model, options.visible !== false, avatarRootSerial)
    }

    // W12: 披风内衬 (back cover) + 披肩 (shoulder mantle) — coverage & shoulder-draped look without changing clothes.
    const covers: AvatarRobeRig[] = []
    // W12b: 披肩 mantle/披风内衬 back cover 默认 OFF（用户反馈太大太假 → 恢复原来披风）。
    if (options.backCover === true) covers.push(await createBabylonRobe(scene, root, model, options.visible !== false, avatarRootSerial, 'backCover'))
    if (options.mantle === true) covers.push(await createBabylonRobe(scene, root, model, options.visible !== false, avatarRootSerial, 'mantle'))
    if (robe) covers.push(robe)

    // ---- W38 (task-155): foot-ground IK adapter (runs after animation each rendered frame) ----
    let footIK: AvatarFootIKRig | null = null
    try {
      const { createBabylonFootIK } = await import('./avatarFootIK.ts')
      footIK = createBabylonFootIK({ scene, root, options: options.footIK === undefined ? false : options.footIK })
      if (!footIK) console.warn('[openworld] foot IK: leg bones missing; continuing without foot IK')
    } catch (error) {
      console.warn('[openworld] foot IK init failed; continuing without foot IK: ' + (error instanceof Error ? error.message : String(error)))
    }

    const rig = new BabylonAvatarRig(root, container, byName, model, normalizeScale, cloak, hat, gesture, robe, covers, footIK)
    const visual = new AvatarVisual(rig, options)
    const autoIdle = options.autoIdle !== false
    if (autoIdle) {
      if (byName.has('Idle')) visual.playClip('Idle', { loop: true, speedRatio: 1, fadeSeconds: 0 })
    }
    return visual
  } catch (error) {
    try { if (container) container.dispose() } catch { /* ignore */ }
    try { if (root) root.dispose() } catch { /* ignore */ }
    throw error
  }
}
