/**
 * C-stage character animation state machine core (task-74).
 *
 * Pure TypeScript, engine-free and deterministic: no imports, no DOM, no
 * Babylon, no Date.now(), no Math.random(). The machine consumes one
 * normalised movement sample per tick and returns the next plain-JSON state,
 * a resolved "state -> parameters" frame, and the events raised by that tick
 * (footsteps, landings, state changes, jumps, interaction edges).
 *
 * States (10):
 *   locomotion : idle | walk | jog | run | sprint
 *   airborne   : jump | fall
 *   transitions: land | turn | interact
 *
 * Terrain is a second axis (flat | uphill | downhill | stairsUp | stairsDown).
 * animationStateKey() folds it into the moving state for consumers:
 *   'walk_uphill', 'run_downhill', 'walk_stairsUp', ...
 *
 * Design notes
 *   - speed thresholds are hysteretic (enter > exit) and locomotion changes
 *     additionally need to persist for locomotionDwellSeconds; single-tick
 *     spikes never flip the state.
 *   - playback rate is speed-matched: timeScale = speed / naturalSpeed of the
 *     resolved clip, times a slope cadence factor, clamped to
 *     [minTimeScale, maxTimeScale].
 *   - gait phase advances with the CLIP cycle rate (timeScale / clip duration),
 *     so a footstep event always lines up with the visible foot plant; events
 *     are interpolated inside the tick and are tick-rate invariant.
 *   - airborne / landing / interact / turn are priority states; see the plan
 *     in docs/plans/C-animation-state.md for the full priority table.
 *   - the default clip metadata / bindings are grounded in the licensed
 *     "taishan-xingzhe" v2.2 avatar manifest
 *     (../public/v3/avatar/avatar-manifest.json). The openworld runtime does not
 *     load that avatar yet; wire the frame.clip to a mixer later and override
 *     clipBindings when real Sprint / slope / interact clips arrive.
 *
 * Typical wiring (see docs/plans/C-animation-state.md):
 *   let state = createAnimationState()
 *   const res = tickAnimation(state, {
 *     dt: 1 / 60,
 *     speed: snap.speed,
 *     verticalSpeed: snap.vy,
 *     grounded: snap.grounded,
 *     landed: snap.landed,
 *     landingSpeed: snap.landingSpeed,
 *     airTime: snap.airTime,
 *     slopeRadians,
 *     stairs,
 *     turnRate,
 *     interact: pendingInteraction,   // request edge, null most ticks
 *   })
 *   state = res.state
 *   mixer.setClip(res.frame.clip, res.frame.timeScale)
 *   for (const ev of res.events) audio.handle(ev)
 */

export const ANIMATION_STATE_VERSION = 1 as const

// ---------------------------------------------------------------------------
// Ids
// ---------------------------------------------------------------------------

export const LOCOMOTION_STATES = ['idle', 'walk', 'jog', 'run', 'sprint'] as const
export type LocomotionState = (typeof LOCOMOTION_STATES)[number]

export const MOVING_STATES = ['walk', 'jog', 'run', 'sprint'] as const
export type MovingState = (typeof MOVING_STATES)[number]

export const AIRBORNE_STATES = ['jump', 'fall'] as const
export type AirborneState = (typeof AIRBORNE_STATES)[number]

export const SPECIAL_STATES = ['jump', 'fall', 'land', 'turn', 'interact'] as const
export type SpecialState = (typeof SPECIAL_STATES)[number]

/** Canonical primary-state order (locomotion first, then special states). */
export const ANIMATION_STATES = [...LOCOMOTION_STATES, ...SPECIAL_STATES] as const
export type AnimationStateId = (typeof ANIMATION_STATES)[number]

export const TERRAIN_KINDS = ['flat', 'uphill', 'downhill', 'stairsUp', 'stairsDown'] as const
export type TerrainKind = (typeof TERRAIN_KINDS)[number]

export const STAIR_SIGNALS = ['none', 'up', 'down'] as const
export type StairSignal = (typeof STAIR_SIGNALS)[number]

export const TURN_DIRECTIONS = ['left', 'right'] as const
export type TurnDirection = (typeof TURN_DIRECTIONS)[number]

export const INTERACTION_KINDS = ['talk', 'wave', 'use'] as const
export type InteractionKind = (typeof INTERACTION_KINDS)[number]

export const FOOT_SIDES = ['left', 'right'] as const
export type FootSide = (typeof FOOT_SIDES)[number]

/** Terrain-combined keys for the four moving gaits (4 x 4 = 16). */
export type MovingTerrainKey =
  | 'walk_uphill'
  | 'walk_downhill'
  | 'walk_stairsUp'
  | 'walk_stairsDown'
  | 'jog_uphill'
  | 'jog_downhill'
  | 'jog_stairsUp'
  | 'jog_stairsDown'
  | 'run_uphill'
  | 'run_downhill'
  | 'run_stairsUp'
  | 'run_stairsDown'
  | 'sprint_uphill'
  | 'sprint_downhill'
  | 'sprint_stairsUp'
  | 'sprint_stairsDown'

/**
 * Semantic state key returned in AnimationFrame.stateKey: a moving gait plus
 * its terrain modifier ("walk_uphill"), or the bare special/idle state.
 */
export type AnimationStateKey = AnimationStateId | MovingTerrainKey

export const MOVING_TERRAIN_KEYS: readonly MovingTerrainKey[] = (() => {
  const out: MovingTerrainKey[] = []
  const terrains = ['uphill', 'downhill', 'stairsUp', 'stairsDown'] as const
  for (const moving of MOVING_STATES) {
    for (const terrain of terrains) out.push((moving + '_' + terrain) as MovingTerrainKey)
  }
  return out
})()

/** All semantic keys the machine can report (5 + 16 + 5 = 26). */
export const ANIMATION_STATE_KEYS: readonly AnimationStateKey[] = [
  ...LOCOMOTION_STATES,
  ...MOVING_TERRAIN_KEYS,
  'jump',
  'fall',
  'land',
  'turn',
  'interact',
]

export const ANIMATION_STATE_LABELS: Readonly<Record<AnimationStateId, string>> = Object.freeze({
  idle: '待机',
  walk: '步行',
  jog: '慢跑',
  run: '奔跑',
  sprint: '冲刺',
  jump: '起跳',
  fall: '下落',
  land: '落地',
  turn: '转身',
  interact: '互动',
})

export const TERRAIN_LABELS: Readonly<Record<TerrainKind, string>> = Object.freeze({
  flat: '平地',
  uphill: '上坡',
  downhill: '下坡',
  stairsUp: '上台阶',
  stairsDown: '下台阶',
})

export const INTERACTION_LABELS: Readonly<Record<InteractionKind, string>> = Object.freeze({
  talk: '交谈',
  wave: '招手',
  use: '使用物品',
})

// ---------------------------------------------------------------------------
// Locomotion thresholds (speed m/s) and the B5 speed-tier bridge
// ---------------------------------------------------------------------------

/**
 * Hysteretic speed thresholds (m/s). Every exit threshold is strictly below
 * its enter threshold, so a speed sitting in the band never flickers.
 *
 *   0.12  walkToIdle   < 0.25  idleToWalk
 *   2.20  jogToWalk    < 2.60  walkToJog
 *   3.60  runToJog     < 4.20  jogToRun
 *   5.20  sprintToRun  < 5.50  runToSprint
 *
 * The state machine moves at most one band per transition (walk -> jog -> run
 * -> sprint); a sudden 6 m/s sample therefore reaches Sprint in three short
 * dwell steps rather than skipping intermediate clips.
 */
export interface LocomotionThresholds {
  /** idle -> walk at speed >= this (m/s). */
  idleToWalk: number
  /** walk -> idle at speed <= this (m/s). */
  walkToIdle: number
  walkToJog: number
  jogToWalk: number
  jogToRun: number
  runToJog: number
  runToSprint: number
  sprintToRun: number
}

export const DEFAULT_LOCOMOTION_THRESHOLDS: Readonly<LocomotionThresholds> = Object.freeze({
  idleToWalk: 0.25,
  walkToIdle: 0.12,
  walkToJog: 2.6,
  jogToWalk: 2.2,
  jogToRun: 4.2,
  runToJog: 3.6,
  runToSprint: 5.5,
  sprintToRun: 5.2,
})

/**
 * B5 movement tier targets (m/s), mirrored from playerController.SPEED_TIERS.
 * The core stays import-free (playerController imports Babylon), so the
 * numbers are duplicated here; the unit test asserts they still match the
 * SPEED_TIERS literal in playerController.ts.
 */
export const B5_SPEED_TIERS = Object.freeze({
  walk: 1.35,
  brisk: 2.2,
  jog: 3.4,
  run: 5.0,
  sprint: 6.0,
})
export type B5SpeedTier = keyof typeof B5_SPEED_TIERS

/**
 * Steady-state animation state reached from rest at each B5 tier target:
 *   walk 1.35 -> walk, brisk 2.2 -> walk, jog 3.4 -> jog,
 *   run 5.0 -> run, sprint 6.0 -> sprint.
 * "brisk" sits inside the walk<->jog hysteresis band [2.2, 2.6): coming from
 * below it stays Walk, coming down from Jog it stays Jog by design.
 */
export const B5_TIER_ANIMATION_STATE: Readonly<Record<B5SpeedTier, LocomotionState>> = Object.freeze({
  walk: 'walk',
  brisk: 'walk',
  jog: 'jog',
  run: 'run',
  sprint: 'sprint',
})

// ---------------------------------------------------------------------------
// Clip metadata / bindings (grounded in the taishan-xingzhe v2.2 manifest)
// ---------------------------------------------------------------------------

export interface ClipMetadata {
  /** Clip length in seconds at timeScale 1. */
  durationSec: number
  /** Natural ground speed (m/s) of the in-place clip; 0 when not travel-matched. */
  naturalSpeed: number
  loop: boolean
}

export const AVATAR_MANIFEST_VERSION = '2.2'

/**
 * Clip metadata copied from ../public/v3/avatar/avatar-manifest.json (v2.2).
 * naturalSpeed / durationSec are what make speed matching exact:
 *   Walk 1.495 m/s 1.0667 s | WalkSlow 1.012 m/s 1.2 s | RunJog 2.88 m/s 0.7333 s
 *   Run 5.839 m/s 0.6 s     | TurnLeft 2.3333 s | TurnRight 2.1667 s | Jump 1.61 s
 * The unit test re-reads the manifest and asserts every value still matches.
 */
export const AVATAR_CLIP_METADATA: Readonly<Record<string, ClipMetadata>> = Object.freeze({
  Idle: { durationSec: 11.6667, naturalSpeed: 0, loop: true },
  Walk: { durationSec: 1.0667, naturalSpeed: 1.495, loop: true },
  WalkSlow: { durationSec: 1.2, naturalSpeed: 1.012, loop: true },
  RunJog: { durationSec: 0.7333, naturalSpeed: 2.88, loop: true },
  Run: { durationSec: 0.6, naturalSpeed: 5.839, loop: true },
  TurnLeft: { durationSec: 2.3333, naturalSpeed: 0, loop: false },
  TurnRight: { durationSec: 2.1667, naturalSpeed: 0, loop: false },
  Jump: { durationSec: 1.61, naturalSpeed: 0, loop: false },
})

/**
 * State -> clip name mapping. Defaults reference the licensed v2.2 avatar clip
 * set. The asset has no dedicated Sprint / slope / stair / fall / land /
 * interact clips yet, so those states reuse the closest existing clip:
 *   sprint -> Run, fall/land -> Jump, interact -> Idle (placeholder).
 * Override these bindings when real clips are added; the state logic and all
 * numeric parameters stay unchanged.
 */
export interface ClipBindings {
  idle: string
  walk: string
  walkSlow: string
  jog: string
  run: string
  sprint: string
  turnLeft: string
  turnRight: string
  jump: string
  fall: string
  land: string
  talk: string
  wave: string
  use: string
}

export const DEFAULT_CLIP_BINDINGS: Readonly<ClipBindings> = Object.freeze({
  idle: 'Idle',
  walk: 'Walk',
  walkSlow: 'WalkSlow',
  jog: 'RunJog',
  run: 'Run',
  sprint: 'Run',
  turnLeft: 'TurnLeft',
  turnRight: 'TurnRight',
  jump: 'Jump',
  fall: 'Jump',
  land: 'Jump',
  talk: 'Idle',
  wave: 'Idle',
  use: 'Idle',
})

// ---------------------------------------------------------------------------
// Per-state default parameters ("state -> params" static table)
// ---------------------------------------------------------------------------

export interface AnimationStateDefaults {
  /** Whether the state is expected to loop its clip. */
  loop: boolean
  /** Cross-fade time used when entering this state (s). */
  crossFadeSeconds: number
  /** True when ground speed drives playback rate (playback speed matching). */
  speedMatched: boolean
  /** True when the state advances the gait phase and can emit footstep events. */
  footsteps: boolean
  /** True while the state is airborne (jump / fall). */
  airborne: boolean
  /** Blend priority; higher overrides locomotion (useful for layered mixes). */
  priority: number
}

// With the default clip bindings, loop mirrors AVATAR_CLIP_METADATA[clip].loop:
// fall/land reuse Jump (no loop), interact uses the looping Idle placeholder.
export const ANIMATION_STATE_DEFAULTS: Readonly<Record<AnimationStateId, AnimationStateDefaults>> = Object.freeze({
  idle: { loop: true, crossFadeSeconds: 0.18, speedMatched: false, footsteps: false, airborne: false, priority: 0 },
  walk: { loop: true, crossFadeSeconds: 0.18, speedMatched: true, footsteps: true, airborne: false, priority: 1 },
  jog: { loop: true, crossFadeSeconds: 0.18, speedMatched: true, footsteps: true, airborne: false, priority: 1 },
  run: { loop: true, crossFadeSeconds: 0.18, speedMatched: true, footsteps: true, airborne: false, priority: 1 },
  sprint: { loop: true, crossFadeSeconds: 0.18, speedMatched: true, footsteps: true, airborne: false, priority: 1 },
  jump: { loop: false, crossFadeSeconds: 0.08, speedMatched: false, footsteps: false, airborne: true, priority: 4 },
  fall: { loop: false, crossFadeSeconds: 0.12, speedMatched: false, footsteps: false, airborne: true, priority: 4 },
  land: { loop: false, crossFadeSeconds: 0.06, speedMatched: false, footsteps: false, airborne: false, priority: 3 },
  turn: { loop: false, crossFadeSeconds: 0.1, speedMatched: false, footsteps: false, airborne: false, priority: 2 },
  interact: { loop: true, crossFadeSeconds: 0.12, speedMatched: false, footsteps: false, airborne: false, priority: 3 },
})

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

export interface AnimationTuning {
  thresholds: LocomotionThresholds
  /** How long (s) a new locomotion candidate must persist before the state flips. 0 = immediate. */
  locomotionDwellSeconds: number
  /** In the walk state, speeds below this use the slow-walk clip (m/s). */
  walkSlowBelowSpeed: number
  /** Enter uphill/downhill terrain at |slope| >= this (degrees). */
  slopeEnterDegrees: number
  /** Leave uphill/downhill terrain (back to flat) at |slope| < this (degrees). */
  slopeExitDegrees: number
  /** Playback-rate slope factor: 1 + clamp(slope, +/-slopeClampRadians) * slopeGain. */
  slopeGain: number
  slopeClampRadians: number
  /** Forward lean per radian of slope. */
  leanGain: number
  maxLeanRadians: number
  /** Sideways bank per rad/s of yaw rate while moving. */
  bankGain: number
  maxBankRadians: number
  minTimeScale: number
  maxTimeScale: number
  /** Turn state: enter when |turnRate| >= this and speed <= turnMaxSpeed (rad/s, m/s). */
  turnEnterRate: number
  turnExitRate: number
  turnMaxSpeed: number
  turnExitSpeed: number
  /** First airborne tick: verticalSpeed > this counts as a jump when no jump cue is given (m/s). */
  jumpRiseSpeed: number
  /** Land hold duration = lerp(soft, hard, clamp(landingSpeed / landHardSpeed, 0, 1)). */
  landSoftDuration: number
  landHardDuration: number
  landHardSpeed: number
  interactDurations: Readonly<Record<InteractionKind, number>>
  /** While interacting, speed above this cancels the interaction (m/s). */
  interactCancelSpeed: number
  footstepIntensity: Readonly<Record<MovingState, number>>
  maxSpeed: number
  clipBindings: ClipBindings
  clipMetadata: Readonly<Record<string, ClipMetadata>>
}

export const DEFAULT_ANIMATION_TUNING: AnimationTuning = Object.freeze({
  thresholds: DEFAULT_LOCOMOTION_THRESHOLDS,
  locomotionDwellSeconds: 0.06,
  walkSlowBelowSpeed: 1.25,
  slopeEnterDegrees: 4,
  slopeExitDegrees: 2,
  slopeGain: 0.5,
  slopeClampRadians: 0.45,
  leanGain: 0.16,
  maxLeanRadians: 0.22,
  bankGain: 0.07,
  maxBankRadians: 0.16,
  minTimeScale: 0.55,
  maxTimeScale: 1.8,
  turnEnterRate: 0.7,
  turnExitRate: 0.35,
  turnMaxSpeed: 0.55,
  turnExitSpeed: 0.8,
  jumpRiseSpeed: 0.5,
  landSoftDuration: 0.12,
  landHardDuration: 0.3,
  landHardSpeed: 8,
  interactDurations: Object.freeze({ talk: 1.8, wave: 1.2, use: 0.9 }),
  interactCancelSpeed: 0.8,
  footstepIntensity: Object.freeze({ walk: 0.45, jog: 0.6, run: 0.8, sprint: 1 }),
  maxSpeed: 15,
  clipBindings: DEFAULT_CLIP_BINDINGS,
  clipMetadata: AVATAR_CLIP_METADATA,
})

export type AnimationTuningOverrides = Partial<
  Omit<AnimationTuning, 'thresholds' | 'interactDurations' | 'footstepIntensity' | 'clipBindings' | 'clipMetadata'>
> & {
  thresholds?: Partial<LocomotionThresholds>
  interactDurations?: Partial<Record<InteractionKind, number>>
  footstepIntensity?: Partial<Record<MovingState, number>>
  clipBindings?: Partial<ClipBindings>
  clipMetadata?: Record<string, ClipMetadata>
}

/**
 * Validate a tuning object. Returns human-readable errors (empty = valid).
 * Called by createAnimationTuning(); call it yourself after hand-building a
 * tuning object bypassing the factory.
 */
export function validateAnimationTuning(tuning: AnimationTuning): string[] {
  const errors: string[] = []
  const thresholds = (tuning && tuning.thresholds) || ({} as LocomotionThresholds)
  const ordered: (keyof LocomotionThresholds)[] = [
    'walkToIdle',
    'idleToWalk',
    'jogToWalk',
    'walkToJog',
    'runToJog',
    'jogToRun',
    'sprintToRun',
    'runToSprint',
  ]
  for (const key of ordered) {
    const v = thresholds[key]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      errors.push('thresholds.' + key + ' must be a finite number >= 0')
    }
  }
  for (let i = 1; i < ordered.length; i += 1) {
    const a = thresholds[ordered[i - 1]]
    const b = thresholds[ordered[i]]
    if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && !(a < b)) {
      errors.push('thresholds must be strictly increasing: ' + ordered[i - 1] + ' < ' + ordered[i])
    }
  }

  const mustBeFinite = (name: string, value: number, allowZero: boolean): void => {
    if (typeof value !== 'number' || !Number.isFinite(value) || (allowZero ? value < 0 : value <= 0)) {
      errors.push(name + (allowZero ? ' must be a finite number >= 0' : ' must be a finite number > 0'))
    }
  }
  mustBeFinite('locomotionDwellSeconds', tuning.locomotionDwellSeconds, true)
  mustBeFinite('walkSlowBelowSpeed', tuning.walkSlowBelowSpeed, true)
  mustBeFinite('slopeEnterDegrees', tuning.slopeEnterDegrees, true)
  mustBeFinite('slopeExitDegrees', tuning.slopeExitDegrees, true)
  if (tuning.slopeExitDegrees >= tuning.slopeEnterDegrees) {
    errors.push('slopeExitDegrees must be < slopeEnterDegrees')
  }
  mustBeFinite('slopeGain', tuning.slopeGain, true)
  mustBeFinite('slopeClampRadians', tuning.slopeClampRadians, false)
  mustBeFinite('leanGain', tuning.leanGain, true)
  mustBeFinite('maxLeanRadians', tuning.maxLeanRadians, true)
  mustBeFinite('bankGain', tuning.bankGain, true)
  mustBeFinite('maxBankRadians', tuning.maxBankRadians, true)
  mustBeFinite('minTimeScale', tuning.minTimeScale, false)
  mustBeFinite('maxTimeScale', tuning.maxTimeScale, false)
  if (tuning.maxTimeScale < tuning.minTimeScale) errors.push('maxTimeScale must be >= minTimeScale')
  mustBeFinite('turnEnterRate', tuning.turnEnterRate, false)
  mustBeFinite('turnExitRate', tuning.turnExitRate, true)
  if (!(tuning.turnExitRate < tuning.turnEnterRate)) errors.push('turnExitRate must be < turnEnterRate')
  mustBeFinite('turnMaxSpeed', tuning.turnMaxSpeed, true)
  mustBeFinite('turnExitSpeed', tuning.turnExitSpeed, true)
  if (tuning.turnExitSpeed < tuning.turnMaxSpeed) errors.push('turnExitSpeed must be >= turnMaxSpeed')
  mustBeFinite('jumpRiseSpeed', tuning.jumpRiseSpeed, true)
  mustBeFinite('landSoftDuration', tuning.landSoftDuration, false)
  mustBeFinite('landHardDuration', tuning.landHardDuration, false)
  if (tuning.landHardDuration < tuning.landSoftDuration) errors.push('landHardDuration must be >= landSoftDuration')
  mustBeFinite('landHardSpeed', tuning.landHardSpeed, false)
  mustBeFinite('interactCancelSpeed', tuning.interactCancelSpeed, true)
  mustBeFinite('maxSpeed', tuning.maxSpeed, false)

  for (const kind of INTERACTION_KINDS) {
    mustBeFinite('interactDurations.' + kind, tuning.interactDurations[kind], false)
  }
  for (const moving of MOVING_STATES) {
    const v = tuning.footstepIntensity[moving]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
      errors.push('footstepIntensity.' + moving + ' must be within 0..1')
    }
  }

  const bindings = tuning.clipBindings
  for (const key of Object.keys(bindings) as (keyof ClipBindings)[]) {
    const name = bindings[key]
    if (typeof name !== 'string' || name.length === 0) errors.push('clipBindings.' + key + ' must be a non-empty clip name')
  }
  const metadata = tuning.clipMetadata || {}
  for (const key of ['walk', 'walkSlow', 'jog', 'run', 'sprint'] as const) {
    const clip = bindings[key]
    const meta = metadata[clip]
    if (!meta) errors.push('clipMetadata missing for locomotion clip ' + JSON.stringify(clip) + ' (bindings.' + key + ')')
    else if (!(meta.naturalSpeed > 0) || !(meta.durationSec > 0)) {
      errors.push('clipMetadata.' + clip + ' needs naturalSpeed > 0 and durationSec > 0 for speed matching')
    }
  }
  for (const key of ['turnLeft', 'turnRight'] as const) {
    const clip = bindings[key]
    const meta = metadata[clip]
    if (!meta || !(meta.durationSec > 0)) errors.push('clipMetadata.' + clip + ' needs durationSec > 0 for turn playback matching')
  }

  return errors
}

/** Build a validated tuning object by deep-merging the nested groups. Throws on any invalid value. */
export function createAnimationTuning(overrides: AnimationTuningOverrides = {}): AnimationTuning {
  const { thresholds, interactDurations, footstepIntensity, clipBindings, clipMetadata, ...scalars } = overrides
  const tuning: AnimationTuning = {
    ...DEFAULT_ANIMATION_TUNING,
    ...scalars,
    thresholds: { ...DEFAULT_LOCOMOTION_THRESHOLDS, ...thresholds },
    interactDurations: { ...DEFAULT_ANIMATION_TUNING.interactDurations, ...interactDurations },
    footstepIntensity: { ...DEFAULT_ANIMATION_TUNING.footstepIntensity, ...footstepIntensity },
    clipBindings: { ...DEFAULT_CLIP_BINDINGS, ...clipBindings },
    clipMetadata: { ...AVATAR_CLIP_METADATA, ...clipMetadata },
  }
  const errors = validateAnimationTuning(tuning)
  if (errors.length > 0) {
    throw new Error('createAnimationTuning: ' + errors.join('; '))
  }
  return tuning
}

// ---------------------------------------------------------------------------
// Input / state / frame / events
// ---------------------------------------------------------------------------

/**
 * One movement sample for one tick. Only dt is required; everything else
 * defaults to "standing still on flat ground".
 */
export interface AnimationInput {
  /** Tick length in seconds. Must be finite and >= 0. */
  dt: number
  /** Horizontal ground speed from actual displacement (m/s, >= 0). */
  speed?: number
  /** Vertical speed, positive up (m/s). Recommended for jump -> fall timing. */
  verticalSpeed?: number
  /** Physics grounded flag. Default true. Authoritative for air/land transitions. */
  grounded?: boolean
  /** Signed ground slope in radians; positive = uphill along the direction of travel. */
  slopeRadians?: number
  /** Stair signal from ground sampling ('none' | 'up' | 'down'). Authoritative for stair terrain. */
  stairs?: StairSignal
  /** Signed yaw rate in rad/s; positive = turning left (matches AvatarController). */
  turnRate?: number
  /** Jump cue: only disambiguates jump vs fall on an airborne tick. Ignored while grounded. */
  jump?: boolean
  /** PlayerController snapshot.landed / LandingEvent for this tick (edge). */
  landed?: boolean
  /** Downward speed at landing (m/s) = PlayerController snapshot.landingSpeed. */
  landingSpeed?: number
  /** Air time at landing (s) = PlayerController LandingEvent.airTime. */
  airTime?: number
  /** Interaction request edge. Held identical values do NOT retrigger (latched). */
  interact?: InteractionKind | null
}

/** Plain-JSON machine state. Every field is a primitive; safe to clone/serialize. */
export interface AnimationMachineState {
  version: typeof ANIMATION_STATE_VERSION
  /** Machine clock (s), advanced by input.dt each tick. */
  time: number
  state: AnimationStateId
  previousState: AnimationStateId | null
  /** Time since the current state was entered (s); 0 on the transition tick. */
  stateTime: number
  terrain: TerrainKind
  /** Dwell candidate: the locomotion/turn state waiting to be entered. */
  pendingState: AnimationStateId | null
  pendingTime: number
  turnDirection: TurnDirection | null
  /** Integrated yaw during the current turn state (rad, signed). */
  turnAngle: number
  interactKind: InteractionKind | null
  interactElapsed: number
  interactDuration: number
  /** Edge latch for input.interact (same held value never retriggers). */
  lastInteractRequest: InteractionKind | null
  landElapsed: number
  landDuration: number
  landHardness: number
  /** Air time accumulated while airborne (s); reset to 0 on landing. */
  airTime: number
  /** Gait cycle phase in [0, 1): 0 = left foot plant, 0.5 = right foot plant. */
  gaitPhase: number
  lastFoot: FootSide | null
  stepCount: number
  transitionCount: number
  landingCount: number
  jumpCount: number
}

/** Resolved parameters for the current frame ("state -> params"). */
export interface AnimationFrame {
  time: number
  state: AnimationStateId
  /** Semantic key: "walk_uphill", "run_stairsUp", ... or the bare state. */
  stateKey: AnimationStateKey
  terrain: TerrainKind
  previousState: AnimationStateId | null
  stateTime: number
  /** Clip name resolved through clipBindings. */
  clip: string
  loop: boolean
  crossFadeSeconds: number
  /** Playback rate: 1 = clip natural speed. Speed / turn-rate matched, slope aware. */
  timeScale: number
  speed: number
  speedMatched: boolean
  /** speed / clip natural speed (before slope factor and clamping); 0 when not matched. */
  speedRatio: number
  /** Metres of ground travel per full two-step gait cycle. */
  strideLength: number
  /** Seconds per full gait cycle after timeScale (0 when not moving). */
  cycleDuration: number
  /** Gait cycles per second. */
  cadence: number
  stepsPerSecond: number
  /** [0, 1): 0 = left foot plant, 0.5 = right foot plant. */
  footstepPhase: number
  leanRadians: number
  bankRadians: number
  turnDirection: TurnDirection | null
  turnRate: number
  turnAngle: number
  interactKind: InteractionKind | null
  interactProgress: number
  landHardness: number
  landProgress: number
  airborne: boolean
  airTime: number
}

export type AnimationTransitionReason =
  | 'speed'
  | 'turnStart'
  | 'turnEnd'
  | 'jump'
  | 'fall'
  | 'landing'
  | 'landRecover'
  | 'interactStart'
  | 'interactEnd'
  | 'interactCancel'

export interface AnimationStateChangeEvent {
  type: 'stateChange'
  time: number
  from: AnimationStateId
  to: AnimationStateId
  reason: AnimationTransitionReason
  speed: number
}

export interface AnimationFootstepEvent {
  type: 'footstep'
  /** Interpolated crossing time inside the tick (s). */
  time: number
  foot: FootSide
  state: MovingState
  terrain: TerrainKind
  speed: number
  intensity: number
  stepIndex: number
  /** 0.5 for right-foot plants, 0 for left-foot plants. */
  phase: number
}

export interface AnimationLandingEvent {
  type: 'landing'
  time: number
  /** Downward impact speed (m/s). */
  speed: number
  /** clamp(speed / landHardSpeed, 0, 1). */
  hardness: number
  /** How long the land state will be held (s). */
  duration: number
  airTime: number
  terrain: TerrainKind
}

export interface AnimationJumpEvent {
  type: 'jump'
  time: number
  verticalSpeed: number
  from: AnimationStateId
}

export interface AnimationInteractStartEvent {
  type: 'interactStart'
  time: number
  kind: InteractionKind
}

export interface AnimationInteractEndEvent {
  type: 'interactEnd'
  time: number
  kind: InteractionKind
  cancelled: boolean
}

export type AnimationEvent =
  | AnimationStateChangeEvent
  | AnimationFootstepEvent
  | AnimationLandingEvent
  | AnimationJumpEvent
  | AnimationInteractStartEvent
  | AnimationInteractEndEvent

export interface AnimationTickResult {
  state: AnimationMachineState
  frame: AnimationFrame
  events: AnimationEvent[]
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/** Tolerance for accumulated fixed-step timers (108 * 1/60 must still reach 1.8). */
const TIME_EPSILON = 1e-9

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function isMovingState(state: AnimationStateId): state is MovingState {
  return state === 'walk' || state === 'jog' || state === 'run' || state === 'sprint'
}

export function isAirborneState(state: AnimationStateId): state is AirborneState {
  return state === 'jump' || state === 'fall'
}

export function isLocomotionState(state: AnimationStateId): state is LocomotionState {
  return state === 'idle' || isMovingState(state)
}

export function isInteractionKind(value: unknown): value is InteractionKind {
  return value === 'talk' || value === 'wave' || value === 'use'
}

function turnDirectionFor(turnRate: number): TurnDirection {
  return turnRate >= 0 ? 'left' : 'right'
}

/** Fold terrain into a moving state ("walk_uphill") or return the bare state. */
export function animationStateKey(state: Pick<AnimationMachineState, 'state' | 'terrain'>): AnimationStateKey {
  const id = state.state
  switch (id) {
    case 'idle':
    case 'jump':
    case 'fall':
    case 'land':
    case 'turn':
    case 'interact':
      return id
    default:
      return state.terrain === 'flat'
        ? id
        : ((id + '_' + state.terrain) as MovingTerrainKey)
  }
}

/** Fresh idle state at time 0. */
export function createAnimationState(): AnimationMachineState {
  return {
    version: ANIMATION_STATE_VERSION,
    time: 0,
    state: 'idle',
    previousState: null,
    stateTime: 0,
    terrain: 'flat',
    pendingState: null,
    pendingTime: 0,
    turnDirection: null,
    turnAngle: 0,
    interactKind: null,
    interactElapsed: 0,
    interactDuration: 0,
    lastInteractRequest: null,
    landElapsed: 0,
    landDuration: 0,
    landHardness: 0,
    airTime: 0,
    gaitPhase: 0,
    lastFoot: null,
    stepCount: 0,
    transitionCount: 0,
    landingCount: 0,
    jumpCount: 0,
  }
}

/** Shallow clone (all state fields are primitives). */
export function cloneAnimationState(state: AnimationMachineState): AnimationMachineState {
  return { ...state }
}

// ---------------------------------------------------------------------------
// Classification helpers
// ---------------------------------------------------------------------------

/** Speed classification from rest / after a special state: uses the enter thresholds. */
function classifyLocomotionFromScratch(speed: number, tuning: AnimationTuning): LocomotionState {
  const t = tuning.thresholds
  if (speed >= t.runToSprint) return 'sprint'
  if (speed >= t.jogToRun) return 'run'
  if (speed >= t.walkToJog) return 'jog'
  if (speed >= t.idleToWalk) return 'walk'
  return 'idle'
}

/**
 * Hysteretic locomotion classification from the current locomotion state.
 * Moves at most one band per call (walk -> jog -> run -> sprint, or back).
 */
function classifyLocomotion(current: LocomotionState, speed: number, tuning: AnimationTuning): LocomotionState {
  const t = tuning.thresholds
  switch (current) {
    case 'idle':
      return speed >= t.idleToWalk ? 'walk' : 'idle'
    case 'walk':
      if (speed >= t.walkToJog) return 'jog'
      if (speed <= t.walkToIdle) return 'idle'
      return 'walk'
    case 'jog':
      if (speed >= t.jogToRun) return 'run'
      if (speed <= t.jogToWalk) return 'walk'
      return 'jog'
    case 'run':
      if (speed >= t.runToSprint) return 'sprint'
      if (speed <= t.runToJog) return 'jog'
      return 'run'
    case 'sprint':
      return speed <= t.sprintToRun ? 'run' : 'sprint'
  }
}

/**
 * Terrain classification with slope hysteresis (enter at slopeEnterDegrees,
 * leave at slopeExitDegrees). An explicit stair signal always wins.
 */
function nextTerrain(current: TerrainKind, stairs: StairSignal, slopeRadians: number, tuning: AnimationTuning): TerrainKind {
  if (stairs === 'up') return 'stairsUp'
  if (stairs === 'down') return 'stairsDown'
  const deg = (slopeRadians * 180) / Math.PI
  const enter = tuning.slopeEnterDegrees
  const exit = tuning.slopeExitDegrees
  if (current === 'uphill') {
    if (deg >= exit) return 'uphill'
    if (deg <= -enter) return 'downhill'
    return 'flat'
  }
  if (current === 'downhill') {
    if (deg <= -exit) return 'downhill'
    if (deg >= enter) return 'uphill'
    return 'flat'
  }
  if (deg >= enter) return 'uphill'
  if (deg <= -enter) return 'downhill'
  return 'flat'
}

/** Hardness + hold duration for a landing impact speed. */
function landingShape(impactSpeed: number, tuning: AnimationTuning): { hardness: number; duration: number } {
  const hardness = clamp01(impactSpeed / tuning.landHardSpeed)
  const duration =
    tuning.landSoftDuration + (tuning.landHardDuration - tuning.landSoftDuration) * hardness
  return { hardness, duration }
}

// ---------------------------------------------------------------------------
// The pure tick
// ---------------------------------------------------------------------------

/**
 * Advance the animation state machine by one tick.
 *
 * Pure: previous state, input and tuning are never mutated. Returns the next
 * state object, the resolved frame parameters and the events raised this tick.
 *
 * Transition priority (highest first):
 *   1. explicit landing cue (input.landed)          -> land
 *   2. airborne (input.grounded === false)          -> jump / fall
 *   3. land hold (landDuration from impact speed)   -> locomotion
 *   4. interact (timed request, cancels on speed/air)-> locomotion
 *   5. turn (in-place, |turnRate| hysteresis)       -> locomotion
 *   6. hysteretic locomotion bands + dwell
 */
export function tickAnimation(
  previous: AnimationMachineState,
  input: AnimationInput,
  tuning: AnimationTuning = DEFAULT_ANIMATION_TUNING,
): AnimationTickResult {
  const dt = input.dt
  if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) {
    throw new RangeError('tickAnimation: input.dt must be a finite number >= 0')
  }

  const s: AnimationMachineState = { ...previous }
  const tickStart = s.time
  s.time += dt
  s.stateTime += dt
  const startState: AnimationStateId = s.state
  const previousInteractRequest = previous.lastInteractRequest

  const events: AnimationEvent[] = []

  // -- normalise inputs -------------------------------------------------------
  const speed = clamp(finiteOr(input.speed, 0), 0, tuning.maxSpeed)
  const turnRate = clamp(finiteOr(input.turnRate, 0), -20, 20)
  const slopeRadians = clamp(finiteOr(input.slopeRadians, 0), -1.5, 1.5)
  const stairs: StairSignal = input.stairs === 'up' || input.stairs === 'down' ? input.stairs : 'none'
  const hasVerticalSpeed = typeof input.verticalSpeed === 'number' && Number.isFinite(input.verticalSpeed)
  const verticalSpeed = hasVerticalSpeed ? (input.verticalSpeed as number) : 0
  const grounded = input.grounded !== false
  const landedCue = input.landed === true
  const groundedEffective = landedCue || grounded
  const inputAirTime =
    typeof input.airTime === 'number' && Number.isFinite(input.airTime) ? Math.max(0, input.airTime) : null
  const inputLandingSpeed =
    typeof input.landingSpeed === 'number' && Number.isFinite(input.landingSpeed)
      ? Math.max(0, input.landingSpeed)
      : null
  const interactRequest: InteractionKind | null = isInteractionKind(input.interact) ? input.interact : null
  s.lastInteractRequest = interactRequest

  let landedThisTick = false

  // Terrain is derived every tick (slope hysteresis + explicit stair signal).
  s.terrain = nextTerrain(s.terrain, stairs, slopeRadians, tuning)

  const enter = (next: AnimationStateId, reason: AnimationTransitionReason): boolean => {
    if (next === s.state) return false
    const from = s.state
    s.previousState = from
    s.state = next
    s.stateTime = 0
    s.pendingState = null
    s.pendingTime = 0
    s.transitionCount += 1
    events.push({ type: 'stateChange', time: s.time, from, to: next, reason, speed })
    return true
  }

  const enterLand = (impactSpeed: number, reportedAirTime: number): void => {
    const shape = landingShape(impactSpeed, tuning)
    s.landElapsed = 0
    s.landDuration = shape.duration
    s.landHardness = shape.hardness
    s.landingCount += 1
    s.airTime = 0
    enter('land', 'landing')
    events.push({
      type: 'landing',
      time: s.time,
      speed: impactSpeed,
      hardness: shape.hardness,
      duration: shape.duration,
      airTime: reportedAirTime,
      terrain: s.terrain,
    })
  }

  const cancelActiveInteract = (): void => {
    if (s.state === 'interact' && s.interactKind !== null) {
      events.push({ type: 'interactEnd', time: s.time, kind: s.interactKind, cancelled: true })
      s.interactKind = null
      s.interactElapsed = 0
      s.interactDuration = 0
    }
  }

  // -- 1. explicit landing cue (PlayerController snapshot.landed) -------------
  if (landedCue && s.state !== 'land') {
    if (s.state === 'interact') cancelActiveInteract()
    const impact = inputLandingSpeed !== null ? inputLandingSpeed : Math.max(0, -verticalSpeed)
    enterLand(impact, inputAirTime !== null ? inputAirTime : s.airTime)
    landedThisTick = true
  }

  // -- 2/3. airborne branch ---------------------------------------------------
  if (!groundedEffective) {
    if (s.state === 'interact') cancelActiveInteract()
    if (s.state !== 'jump' && s.state !== 'fall') {
      const isJump = input.jump === true || (hasVerticalSpeed && verticalSpeed > tuning.jumpRiseSpeed)
      enter(isJump ? 'jump' : 'fall', isJump ? 'jump' : 'fall')
      if (isJump) {
        s.jumpCount += 1
        events.push({ type: 'jump', time: s.time, verticalSpeed, from: startState })
      }
    } else if (s.state === 'jump' && hasVerticalSpeed && verticalSpeed <= 0) {
      enter('fall', 'fall')
    }
    s.airTime += dt
    s.pendingState = null
    s.pendingTime = 0
  } else {
    // ---- grounded branch ----------------------------------------------------
    const carriedAirTime = s.airTime
    s.airTime = 0

    // Implicit landing: was airborne last tick, now grounded without a cue.
    if (!landedCue && (s.state === 'jump' || s.state === 'fall')) {
      const impact = inputLandingSpeed !== null ? inputLandingSpeed : Math.max(0, -verticalSpeed)
      enterLand(impact, inputAirTime !== null ? inputAirTime : carriedAirTime)
      landedThisTick = true
    }

    let lockLocomotion = s.state === 'land' || s.state === 'interact'

    // -- 3. land hold ---------------------------------------------------------
    if (s.state === 'land') {
      if (!landedThisTick) s.landElapsed += dt
      if (s.landElapsed + TIME_EPSILON >= s.landDuration) {
        enter(classifyLocomotionFromScratch(speed, tuning), 'landRecover')
      }
      lockLocomotion = true
    }

    // -- 4. interact ----------------------------------------------------------
    if (s.state === 'interact') {
      lockLocomotion = true
      if (startState === 'interact') s.interactElapsed += dt
      if (s.interactKind !== null) {
        if (speed > tuning.interactCancelSpeed) {
          cancelActiveInteract()
          enter(classifyLocomotionFromScratch(speed, tuning), 'interactCancel')
        } else if (s.interactElapsed + TIME_EPSILON >= s.interactDuration) {
          const kind = s.interactKind
          events.push({ type: 'interactEnd', time: s.time, kind, cancelled: false })
          enter(classifyLocomotionFromScratch(speed, tuning), 'interactEnd')
        }
      }
    }

    // New interaction request: grounded, not in land/interact, nearly still, edge-triggered.
    if (
      interactRequest !== null &&
      interactRequest !== previousInteractRequest &&
      startState !== 'interact' &&
      !landedThisTick &&
      s.state !== 'land' &&
      s.state !== 'interact' &&
      speed <= tuning.interactCancelSpeed
    ) {
      s.interactKind = interactRequest
      s.interactElapsed = 0
      s.interactDuration = tuning.interactDurations[interactRequest]
      enter('interact', 'interactStart')
      events.push({ type: 'interactStart', time: s.time, kind: interactRequest })
      lockLocomotion = true
    }

    // -- 5/6. turn + hysteretic locomotion ------------------------------------
    if (!lockLocomotion) {
      const absRate = Math.abs(turnRate)
      let candidate: AnimationStateId

      if (s.state === 'turn') {
        const stayInTurn = absRate >= tuning.turnExitRate && speed <= tuning.turnExitSpeed
        if (stayInTurn) {
          if (absRate >= tuning.turnEnterRate) {
            const dir = turnDirectionFor(turnRate)
            if (dir !== s.turnDirection) {
              // Direction flipped hard enough: restart the accumulated angle.
              s.turnDirection = dir
              s.turnAngle = 0
            }
          }
          candidate = 'turn'
        } else {
          candidate = classifyLocomotionFromScratch(speed, tuning)
        }
      } else if (isLocomotionState(s.state)) {
        const wantsTurn = absRate >= tuning.turnEnterRate && speed <= tuning.turnMaxSpeed
        candidate = wantsTurn ? 'turn' : classifyLocomotion(s.state, speed, tuning)
      } else {
        candidate = classifyLocomotionFromScratch(speed, tuning)
      }

      if (candidate === s.state) {
        s.pendingState = null
        s.pendingTime = 0
      } else if (s.state === 'turn') {
        // Leaving a turn is immediate; hysteresis was already applied above.
        enter(candidate, 'turnEnd')
      } else {
        if (s.pendingState === candidate) s.pendingTime += dt
        else {
          s.pendingState = candidate
          s.pendingTime = dt
        }
        if (s.pendingTime + TIME_EPSILON >= tuning.locomotionDwellSeconds) {
          if (candidate === 'turn') s.turnDirection = turnDirectionFor(turnRate)
          enter(candidate, candidate === 'turn' ? 'turnStart' : 'speed')
        }
      }
    }
  }

  // -- bookkeeping: reset gait / clear fields that no longer apply -------------
  const nowMoving = isMovingState(s.state)
  if (!nowMoving || !isMovingState(startState)) {
    s.gaitPhase = 0
    s.lastFoot = null
  }

  if (s.state === 'turn') {
    s.turnAngle += turnRate * dt
  } else {
    s.turnDirection = null
    s.turnAngle = 0
  }

  if (s.state !== 'interact') {
    s.interactKind = null
    s.interactElapsed = 0
    s.interactDuration = 0
  }

  if (s.state !== 'land') {
    s.landElapsed = 0
    s.landDuration = 0
    s.landHardness = 0
  }

  // -- resolve frame parameters ("state -> params") ----------------------------
  const stateAtFrame = s.state
  const defaults = ANIMATION_STATE_DEFAULTS[stateAtFrame]
  let clip = tuning.clipBindings.idle
  let timeScale = 1
  let speedRatio = 0
  let strideLength = 0
  let cycleDuration = 0
  let cadence = 0
  let stepsPerSecond = 0

  if (isMovingState(stateAtFrame)) {
    const movingState = stateAtFrame
    if (movingState === 'walk') {
      clip = speed < tuning.walkSlowBelowSpeed ? tuning.clipBindings.walkSlow : tuning.clipBindings.walk
    } else if (movingState === 'jog') {
      clip = tuning.clipBindings.jog
    } else if (movingState === 'run') {
      clip = tuning.clipBindings.run
    } else {
      clip = tuning.clipBindings.sprint
    }

    const meta = tuning.clipMetadata[clip]
    const naturalSpeed = meta ? meta.naturalSpeed : 0
    const clipDuration = meta ? meta.durationSec : 0

    if (naturalSpeed > 0 && clipDuration > 0) {
      speedRatio = speed / naturalSpeed
      const slopeFactor =
        1 + clamp(slopeRadians, -tuning.slopeClampRadians, tuning.slopeClampRadians) * tuning.slopeGain
      timeScale = clamp(speedRatio * slopeFactor, tuning.minTimeScale, tuning.maxTimeScale)
      strideLength = naturalSpeed * clipDuration
      cadence = timeScale / clipDuration
      cycleDuration = cadence > 0 ? 1 / cadence : 0
      stepsPerSecond = cadence * 2

      // Advance the clip-synchronised gait phase and emit footstep events.
      // Plant boundaries: k * 0.5; odd k = right foot, even k = left foot.
      const phaseStart = s.gaitPhase
      const phaseAdvance = cadence * dt
      const phaseEnd = phaseStart + phaseAdvance
      const boundaryLimit = phaseEnd + 1e-12
      for (let k = Math.floor(phaseStart / 0.5) + 1; k * 0.5 <= boundaryLimit; k += 1) {
        const boundary = k * 0.5
        const foot: FootSide = k % 2 === 1 ? 'right' : 'left'
        const fraction = phaseAdvance > 0 ? clamp01((boundary - phaseStart) / phaseAdvance) : 0
        s.stepCount += 1
        s.lastFoot = foot
        events.push({
          type: 'footstep',
          time: tickStart + fraction * dt,
          foot,
          state: movingState,
          terrain: s.terrain,
          speed,
          intensity: tuning.footstepIntensity[movingState],
          stepIndex: s.stepCount,
          phase: boundary % 1,
        })
      }
      const wrapped = phaseEnd - Math.floor(phaseEnd + 1e-12)
      s.gaitPhase = wrapped < 0 ? 0 : wrapped > 1 ? 0 : wrapped
    } else {
      // Defensive fallback: a custom binding without metadata cannot be speed matched.
      s.gaitPhase = 0
    }
  } else if (stateAtFrame === 'turn') {
    clip = s.turnDirection === 'right' ? tuning.clipBindings.turnRight : tuning.clipBindings.turnLeft
    const meta = tuning.clipMetadata[clip]
    const clipDuration = meta ? meta.durationSec : 0
    if (clipDuration > 0) {
      // Both turn clips rotate the pelvis by 90 degrees over their duration.
      const clipYawRate = Math.PI / 2 / clipDuration
      timeScale = clamp(Math.abs(turnRate) / clipYawRate, tuning.minTimeScale, tuning.maxTimeScale)
    }
  } else if (stateAtFrame === 'interact') {
    clip =
      s.interactKind === 'talk'
        ? tuning.clipBindings.talk
        : s.interactKind === 'wave'
          ? tuning.clipBindings.wave
          : s.interactKind === 'use'
            ? tuning.clipBindings.use
            : tuning.clipBindings.idle
  } else if (stateAtFrame === 'jump') {
    clip = tuning.clipBindings.jump
  } else if (stateAtFrame === 'fall') {
    clip = tuning.clipBindings.fall
  } else if (stateAtFrame === 'land') {
    clip = tuning.clipBindings.land
  } else {
    clip = tuning.clipBindings.idle
  }

  const airborne = isAirborneState(stateAtFrame)
  const leanRadians = airborne
    ? 0
    : clamp(slopeRadians * tuning.leanGain, -tuning.maxLeanRadians, tuning.maxLeanRadians)
  const bankRadians = isMovingState(stateAtFrame)
    ? clamp(-turnRate * tuning.bankGain, -tuning.maxBankRadians, tuning.maxBankRadians)
    : 0

  const interactProgress =
    stateAtFrame === 'interact' && s.interactDuration > 0
      ? clamp01(s.interactElapsed / s.interactDuration)
      : 0
  const landProgress =
    stateAtFrame === 'land' && s.landDuration > 0 ? clamp01(s.landElapsed / s.landDuration) : 0

  const frame: AnimationFrame = {
    time: s.time,
    state: stateAtFrame,
    stateKey: animationStateKey(s),
    terrain: s.terrain,
    previousState: s.previousState,
    stateTime: s.stateTime,
    clip,
    loop: defaults.loop,
    crossFadeSeconds: defaults.crossFadeSeconds,
    timeScale,
    speed,
    speedMatched: defaults.speedMatched,
    speedRatio,
    strideLength,
    cycleDuration,
    cadence,
    stepsPerSecond,
    footstepPhase: s.gaitPhase,
    leanRadians,
    bankRadians,
    turnDirection: s.turnDirection,
    turnRate,
    turnAngle: s.turnAngle,
    interactKind: s.interactKind,
    interactProgress,
    landHardness: stateAtFrame === 'land' ? s.landHardness : 0,
    landProgress,
    airborne,
    airTime: s.airTime,
  }

  return { state: s, frame, events }
}

// ---------------------------------------------------------------------------
// Tiny stateful facade (optional; the pure tick above is the core API)
// ---------------------------------------------------------------------------

export interface AnimationStateMachineOptions {
  tuning?: AnimationTuning
  /** Starting state for a restored session; a clone is kept. Default: createAnimationState(). */
  initialState?: AnimationMachineState
}

/**
 * Convenience wrapper that owns the state + last frame/events for game loops.
 * Equivalent to calling tickAnimation() yourself and keeping the result.
 */
export class AnimationStateMachine {
  readonly tuning: AnimationTuning
  state: AnimationMachineState
  frame: AnimationFrame | null = null
  events: AnimationEvent[] = []

  constructor(options: AnimationStateMachineOptions = {}) {
    this.tuning = options.tuning ?? DEFAULT_ANIMATION_TUNING
    this.state = options.initialState ? cloneAnimationState(options.initialState) : createAnimationState()
  }

  tick(input: AnimationInput): AnimationTickResult {
    const result = tickAnimation(this.state, input, this.tuning)
    this.state = result.state
    this.frame = result.frame
    this.events = result.events
    return result
  }

  reset(): AnimationMachineState {
    this.state = createAnimationState()
    this.frame = null
    this.events = []
    return this.state
  }
}
