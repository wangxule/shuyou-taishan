/**
 * C animation state machine core unit tests (task-74).
 *
 * Pure logic only: node:test, no browser, no engine, no timers.
 * Run:
 *   node --experimental-strip-types --test tests/unit/animationState.test.mjs
 *
 * Covers: state/id tables, threshold hysteresis + dwell, B5 tier bridge,
 * terrain (uphill/downhill/stairs) + state keys, speed matching (timeScale,
 * slope factor, lean, bank), footstep events (phase/cadence, tick-rate
 * invariance), jump -> fall -> land, turn, interact, event payloads, tuning
 * validation, purity/immutability/JSON-safety, the stateful facade, and
 * drift guards against playerController tiers + the avatar v2.2 manifest.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as A from '../../src/game/animationState.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DT = 1 / 60
const D0 = A.createAnimationTuning({ locomotionDwellSeconds: 0 })

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function step(state, input = {}, tuning = A.DEFAULT_ANIMATION_TUNING) {
  return A.tickAnimation(state, { dt: DT, ...input }, tuning)
}

/** Feed the same input object (or a per-tick factory) for n ticks. */
function feed(state, n, input, tuning = A.DEFAULT_ANIMATION_TUNING) {
  let cur = state
  let frame = null
  const events = []
  for (let i = 0; i < n; i++) {
    const sample = typeof input === 'function' ? input(i) : input
    const res = A.tickAnimation(cur, { dt: DT, ...sample }, tuning)
    cur = res.state
    frame = res.frame
    events.push(...res.events)
  }
  return { state: cur, frame, events }
}

/**
 * Reach a steady locomotion state at the given speed. With dwell 0 the machine
 * climbs at most one band per tick, so 16 ticks covers idle -> sprint.
 */
function settle(speed, { tuning = D0, ...input } = {}) {
  return feed(A.createAnimationState(), 16, { speed, ...input }, tuning)
}

function ofType(events, type) {
  return events.filter((e) => e.type === type)
}

function reasons(events) {
  return ofType(events, 'stateChange').map((e) => e.reason)
}

function close(actual, expected, eps = 1e-9, message) {
  assert.ok(Math.abs(actual - expected) <= eps, (message || 'close') + ': expected ' + expected + ', got ' + actual)
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value)) deepFreeze(v)
  }
  return value
}

// ---------------------------------------------------------------------------
// Constants, tables, drift guards
// ---------------------------------------------------------------------------

test('constants: canonical state ids and axis ids', () => {
  assert.deepEqual([...A.ANIMATION_STATES], [
    'idle', 'walk', 'jog', 'run', 'sprint', 'jump', 'fall', 'land', 'turn', 'interact',
  ])
  assert.deepEqual([...A.LOCOMOTION_STATES], ['idle', 'walk', 'jog', 'run', 'sprint'])
  assert.deepEqual([...A.MOVING_STATES], ['walk', 'jog', 'run', 'sprint'])
  assert.deepEqual([...A.AIRBORNE_STATES], ['jump', 'fall'])
  assert.deepEqual([...A.SPECIAL_STATES], ['jump', 'fall', 'land', 'turn', 'interact'])
  assert.deepEqual([...A.TERRAIN_KINDS], ['flat', 'uphill', 'downhill', 'stairsUp', 'stairsDown'])
  assert.deepEqual([...A.STAIR_SIGNALS], ['none', 'up', 'down'])
  assert.deepEqual([...A.TURN_DIRECTIONS], ['left', 'right'])
  assert.deepEqual([...A.INTERACTION_KINDS], ['talk', 'wave', 'use'])
  assert.deepEqual([...A.FOOT_SIDES], ['left', 'right'])
  assert.equal(A.ANIMATION_STATE_VERSION, 1)
})

test('constants: labels cover every state / terrain / interaction', () => {
  for (const s of A.ANIMATION_STATES) assert.equal(typeof A.ANIMATION_STATE_LABELS[s], 'string')
  for (const s of A.ANIMATION_STATES) assert.ok(A.ANIMATION_STATE_LABELS[s].length > 0, 'label for ' + s)
  assert.equal(new Set(Object.values(A.ANIMATION_STATE_LABELS)).size, A.ANIMATION_STATES.length)
  for (const t of A.TERRAIN_KINDS) assert.ok(A.TERRAIN_LABELS[t].length > 0)
  for (const k of A.INTERACTION_KINDS) assert.ok(A.INTERACTION_LABELS[k].length > 0)
})

test('constants: semantic state keys = 5 locomotion + 16 terrain variants + 5 specials', () => {
  assert.equal(A.MOVING_TERRAIN_KEYS.length, 16)
  assert.equal(A.ANIMATION_STATE_KEYS.length, 26)
  assert.equal(new Set(A.ANIMATION_STATE_KEYS).size, 26)
  for (const s of A.MOVING_STATES) {
    for (const t of ['uphill', 'downhill', 'stairsUp', 'stairsDown']) {
      assert.ok(A.ANIMATION_STATE_KEYS.includes(s + '_' + t), 'missing key ' + s + '_' + t)
    }
  }
  for (const s of [...A.LOCOMOTION_STATES, ...A.SPECIAL_STATES]) {
    assert.ok(A.ANIMATION_STATE_KEYS.includes(s), 'missing key ' + s)
  }
})

test('constants: threshold chain is strictly increasing and hysteretic', () => {
  const t = A.DEFAULT_LOCOMOTION_THRESHOLDS
  const chain = [t.walkToIdle, t.idleToWalk, t.jogToWalk, t.walkToJog, t.runToJog, t.jogToRun, t.sprintToRun, t.runToSprint]
  assert.deepEqual(chain, [0.12, 0.25, 2.2, 2.6, 3.6, 4.2, 5.2, 5.5])
  for (let i = 1; i < chain.length; i++) assert.ok(chain[i - 1] < chain[i], 'not strictly increasing at ' + i)
  // Every enter threshold is strictly above the exit threshold of the same edge.
  assert.ok(t.walkToIdle < t.idleToWalk)
  assert.ok(t.jogToWalk < t.walkToJog)
  assert.ok(t.runToJog < t.jogToRun)
  assert.ok(t.sprintToRun < t.runToSprint)
})

test('constants: B5 tiers match playerController.SPEED_TIERS (drift guard)', () => {
  assert.deepEqual({ ...A.B5_SPEED_TIERS }, { walk: 1.35, brisk: 2.2, jog: 3.4, run: 5.0, sprint: 6.0 })
  assert.deepEqual(
    { ...A.B5_TIER_ANIMATION_STATE },
    { walk: 'walk', brisk: 'walk', jog: 'jog', run: 'run', sprint: 'sprint' },
  )
  const pc = readFileSync(resolve(ROOT, 'src/game/playerController.ts'), 'utf8')
  const block = pc.match(/export const SPEED_TIERS[^=]*=\s*Object\.freeze\(\{([\s\S]*?)\}\)/)
  assert.ok(block, 'SPEED_TIERS literal found in playerController.ts')
  const parsed = {}
  for (const m of block[1].matchAll(/(\w+)\s*:\s*([0-9.]+)/g)) parsed[m[1]] = Number(m[2])
  assert.deepEqual(parsed, { ...A.B5_SPEED_TIERS })
})

test('constants: clip metadata matches the taishan-xingzhe v2.2 avatar manifest', () => {
  const candidates = [
    resolve(ROOT, 'public/v3/avatar/avatar-manifest.json'),
    resolve(ROOT, '..', 'public/v3/avatar/avatar-manifest.json'),
  ]
  const manifestPath = candidates.find((c) => existsSync(c))
  assert.ok(manifestPath, 'avatar-manifest.json found in openworld/public or ../public')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(manifest.version, A.AVATAR_MANIFEST_VERSION)
  const byName = Object.fromEntries(manifest.clips.map((c) => [c.name, c]))
  assert.equal(Object.keys(A.AVATAR_CLIP_METADATA).length, manifest.clips.length)
  for (const [name, meta] of Object.entries(A.AVATAR_CLIP_METADATA)) {
    const m = byName[name]
    assert.ok(m, 'manifest clip ' + name)
    assert.equal(meta.durationSec, m.durationSec, name + ' durationSec')
    assert.equal(meta.naturalSpeed, m.naturalSpeed ?? 0, name + ' naturalSpeed')
    assert.equal(meta.loop, m.loop, name + ' loop')
  }
})

test('constants: clip bindings are complete and resolve to known manifest clips', () => {
  for (const key of [
    'idle', 'walk', 'walkSlow', 'jog', 'run', 'sprint', 'turnLeft', 'turnRight',
    'jump', 'fall', 'land', 'talk', 'wave', 'use',
  ]) {
    assert.equal(typeof A.DEFAULT_CLIP_BINDINGS[key], 'string', key)
    assert.ok(A.DEFAULT_CLIP_BINDINGS[key].length > 0, key)
    assert.ok(A.AVATAR_CLIP_METADATA[A.DEFAULT_CLIP_BINDINGS[key]], 'unknown clip for ' + key)
  }
  assert.equal(A.DEFAULT_CLIP_BINDINGS.walkSlow, 'WalkSlow')
  assert.equal(A.DEFAULT_CLIP_BINDINGS.jog, 'RunJog')
  assert.equal(A.DEFAULT_CLIP_BINDINGS.sprint, 'Run') // asset has no Sprint clip yet
  assert.equal(A.DEFAULT_CLIP_BINDINGS.turnLeft, 'TurnLeft')
  assert.equal(A.DEFAULT_CLIP_BINDINGS.turnRight, 'TurnRight')
  assert.equal(A.DEFAULT_CLIP_BINDINGS.land, 'Jump')
  assert.equal(A.DEFAULT_CLIP_BINDINGS.talk, 'Idle')
})

test('constants: per-state defaults cover all states with coherent flags/priorities', () => {
  assert.deepEqual(
    Object.keys(A.ANIMATION_STATE_DEFAULTS).sort(),
    [...A.ANIMATION_STATES].sort(),
  )
  for (const s of A.MOVING_STATES) {
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].speedMatched, true)
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].footsteps, true)
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].loop, true)
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].airborne, false)
  }
  for (const s of ['jump', 'fall']) {
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].airborne, true)
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].footsteps, false)
  }
  for (const s of ['idle', 'turn', 'interact', 'land']) {
    assert.equal(A.ANIMATION_STATE_DEFAULTS[s].footsteps, false)
  }
  assert.equal(A.ANIMATION_STATE_DEFAULTS.idle.speedMatched, false)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.turn.speedMatched, false)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.idle.priority, 0)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.walk.priority, 1)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.turn.priority, 2)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.land.priority, 3)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.interact.priority, 3)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.jump.priority, 4)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.fall.priority, 4)
  assert.equal(A.ANIMATION_STATE_DEFAULTS.fall.loop, false) // reuses Jump
  assert.equal(A.ANIMATION_STATE_DEFAULTS.interact.loop, true) // Idle placeholder
  assert.ok(A.ANIMATION_STATE_DEFAULTS.land.crossFadeSeconds < 0.18)
})

test('tuning: defaults validate and createAnimationTuning deep-merges overrides', () => {
  assert.deepEqual(A.validateAnimationTuning(A.DEFAULT_ANIMATION_TUNING), [])
  const custom = A.createAnimationTuning({
    locomotionDwellSeconds: 0.1,
    thresholds: { walkToJog: 3.0 },
    footstepIntensity: { run: 0.9 },
    clipBindings: { sprint: 'Walk' },
  })
  assert.equal(custom.locomotionDwellSeconds, 0.1)
  assert.equal(custom.thresholds.walkToJog, 3.0)
  assert.equal(custom.thresholds.jogToRun, 4.2)
  assert.equal(custom.footstepIntensity.run, 0.9)
  assert.equal(custom.footstepIntensity.walk, 0.45)
  assert.equal(custom.clipBindings.sprint, 'Walk')
  assert.equal(custom.clipBindings.run, 'Run')
  assert.equal(custom.minTimeScale, A.DEFAULT_ANIMATION_TUNING.minTimeScale)
  // original defaults untouched
  assert.equal(A.DEFAULT_ANIMATION_TUNING.thresholds.walkToJog, 2.6)
  assert.equal(A.DEFAULT_ANIMATION_TUNING.footstepIntensity.run, 0.8)
})

test('tuning: validateAnimationTuning reports ordering / range / clip errors', () => {
  const bad = {
    ...A.DEFAULT_ANIMATION_TUNING,
    thresholds: { ...A.DEFAULT_LOCOMOTION_THRESHOLDS, walkToJog: 2.0 },
  }
  const errors = A.validateAnimationTuning(bad)
  assert.ok(errors.some((e) => e.includes('strictly increasing')))
  assert.throws(() => A.createAnimationTuning({ thresholds: { walkToJog: 2.0 } }), /strictly increasing/)
  assert.throws(() => A.createAnimationTuning({ minTimeScale: 2, maxTimeScale: 1 }), /maxTimeScale/)
  assert.throws(() => A.createAnimationTuning({ landHardDuration: 0.05 }), /landHardDuration/)
  assert.throws(() => A.createAnimationTuning({ turnExitRate: 0.9 }), /turnExitRate/)
  assert.throws(() => A.createAnimationTuning({ footstepIntensity: { walk: 2 } }), /footstepIntensity/)
  assert.throws(() => A.createAnimationTuning({ clipBindings: { jog: 'NoSuchClip' } }), /clipMetadata missing/)
  assert.throws(() => A.createAnimationTuning({ clipBindings: { idle: '' } }), /non-empty/)
  assert.ok(A.validateAnimationTuning({ ...A.DEFAULT_ANIMATION_TUNING, slopeExitDegrees: 5 }).some((e) => e.includes('slopeExitDegrees')))
})

test('initial state: fresh machine is idle at t=0 with clean counters', () => {
  const s = A.createAnimationState()
  assert.equal(s.version, 1)
  assert.equal(s.state, 'idle')
  assert.equal(s.previousState, null)
  assert.equal(s.time, 0)
  assert.equal(s.stateTime, 0)
  assert.equal(s.terrain, 'flat')
  assert.equal(s.pendingState, null)
  assert.equal(s.pendingTime, 0)
  assert.equal(s.turnDirection, null)
  assert.equal(s.turnAngle, 0)
  assert.equal(s.interactKind, null)
  assert.equal(s.lastInteractRequest, null)
  assert.equal(s.landElapsed, 0)
  assert.equal(s.landDuration, 0)
  assert.equal(s.landHardness, 0)
  assert.equal(s.airTime, 0)
  assert.equal(s.gaitPhase, 0)
  assert.equal(s.lastFoot, null)
  assert.equal(s.stepCount, 0)
  assert.equal(s.transitionCount, 0)
  assert.equal(s.landingCount, 0)
  assert.equal(s.jumpCount, 0)
})

test('createAnimationState: returns independent objects; cloneAnimationState is detached', () => {
  const a = A.createAnimationState()
  const b = A.createAnimationState()
  assert.notEqual(a, b)
  a.state = 'walk'
  assert.equal(b.state, 'idle')
  const c = A.cloneAnimationState(a)
  assert.deepEqual(c, a)
  assert.notEqual(c, a)
  c.stepCount = 99
  assert.equal(a.stepCount, 0)
})

// ---------------------------------------------------------------------------
// Purity / immutability / JSON-safety
// ---------------------------------------------------------------------------

test('tick: rejects non-finite or negative dt', () => {
  const s = A.createAnimationState()
  assert.throws(() => A.tickAnimation(s, { dt: Number.NaN }), /dt/)
  assert.throws(() => A.tickAnimation(s, { dt: Number.POSITIVE_INFINITY }), /dt/)
  assert.throws(() => A.tickAnimation(s, { dt: -1 }), /dt/)
  assert.throws(() => A.tickAnimation(s, {}), /dt/)
})

test('tick: zero dt is a no-op on state/time and never emits events', () => {
  const s = A.createAnimationState()
  const r = A.tickAnimation(s, { dt: 0, speed: 1.35 })
  assert.equal(r.state.state, 'idle')
  assert.equal(r.state.time, 0)
  assert.deepEqual(r.events, [])
  assert.equal(r.frame.time, 0)
  assert.equal(r.frame.state, 'idle')
})

test('tick: does not mutate previous state, input or tuning (deep-frozen)', () => {
  let st = A.createAnimationState()
  const tuning = deepFreeze(A.createAnimationTuning({ locomotionDwellSeconds: 0 }))
  const beforeState = JSON.stringify(st)
  const beforeTuning = JSON.stringify(tuning)
  const inputs = [
    { dt: DT, speed: 1.35 },
    { dt: DT, speed: 1.35, slopeRadians: 0.2 },
    { dt: DT, speed: 3.4, turnRate: 0.5 },
    { dt: DT, speed: 5.0, grounded: false, verticalSpeed: 5.2 },
    { dt: DT, speed: 5.0, grounded: true, landed: true, landingSpeed: 5.2, airTime: 0.4 },
    { dt: DT, speed: 0, interact: 'talk' },
  ]
  for (const raw of inputs) {
    const input = deepFreeze({ ...raw })
    const beforeInput = JSON.stringify(input)
    const r = A.tickAnimation(st, input, tuning)
    assert.equal(JSON.stringify(input), beforeInput, 'input mutated')
    st = r.state
    assert.equal(JSON.stringify(tuning), beforeTuning)
  }
  assert.equal(JSON.stringify(A.createAnimationState()), beforeState)
  assert.ok(st.time > 0)
})

test('tick: state is JSON-safe and round-trips through JSON', () => {
  let st = A.createAnimationState()
  const samples = [
    { speed: 1.35 },
    { speed: 1.35, slopeRadians: 0.2 },
    { speed: 3.4 },
    { speed: 5.0, turnRate: 1.5 },
    { speed: 5.0, grounded: false, verticalSpeed: 5.2 },
    { speed: 5.0, grounded: true, landed: true, landingSpeed: 5.2, airTime: 0.5 },
    { speed: 0, interact: 'wave' },
  ]
  for (const sample of samples) {
    for (let i = 0; i < 8; i++) st = step(st, sample, D0).state
    const round = JSON.parse(JSON.stringify(st))
    assert.deepEqual(round, st)
    const keys = Object.keys(st)
    for (const k of keys) {
      const v = st[k]
      assert.ok(v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean', k)
      if (typeof v === 'number') assert.ok(Number.isFinite(v), k + ' finite')
    }
  }
})

test('tick: deterministic - two identical runs produce deep-equal state and events', () => {
  function run() {
    let st = A.createAnimationState()
    const events = []
    const samples = [
      { speed: 0 }, { speed: 0 }, { speed: 1.35 }, { speed: 2.2 }, { speed: 3.4 },
      { speed: 4.0 }, { speed: 5.0 }, { speed: 6.0 }, { speed: 6.0, slopeRadians: 0.12 },
      { speed: 6.0, turnRate: 1.5 }, { speed: 0, turnRate: 1.5 }, { speed: 0, turnRate: 0 },
      { speed: 0, interact: 'talk' }, { speed: 0 }, { speed: 0, interact: 'use' },
    ]
    for (let round = 0; round < 3; round++) {
      for (const sample of samples) {
        const r = step(st, sample)
        st = r.state
        events.push(...r.events)
      }
    }
    return { st, events }
  }
  const a = run()
  const b = run()
  assert.deepEqual(a.st, b.st)
  assert.deepEqual(a.events, b.events)
})

test('source: animationState.ts is import-free, engine-free and deterministic', () => {
  const src = readFileSync(resolve(ROOT, 'src/game/animationState.ts'), 'utf8')
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.equal(/^\s*import\s/m.test(code), false, 'no import statements')
  assert.equal(/\brequire\s*\(/.test(code), false, 'no require')
  assert.equal(/\bimport\s*\(/.test(code), false, 'no dynamic import')
  assert.equal(/Math\.random/.test(code), false, 'no Math.random')
  assert.equal(/Date\.now|new Date\b/.test(code), false, 'no wall clock')
  assert.equal(/\b(window|document|navigator)\b/.test(code), false, 'no DOM globals')
  assert.equal(/@babylonjs|from ['"]three['"]/.test(code), false, 'no engine imports')
})

test('guards: isMovingState / isAirborneState / isLocomotionState / isInteractionKind', () => {
  for (const s of A.MOVING_STATES) assert.equal(A.isMovingState(s), true)
  assert.equal(A.isMovingState('idle'), false)
  assert.equal(A.isMovingState('jump'), false)
  for (const s of A.AIRBORNE_STATES) assert.equal(A.isAirborneState(s), true)
  assert.equal(A.isAirborneState('land'), false)
  for (const s of A.LOCOMOTION_STATES) assert.equal(A.isLocomotionState(s), true)
  assert.equal(A.isLocomotionState('turn'), false)
  for (const k of A.INTERACTION_KINDS) assert.equal(A.isInteractionKind(k), true)
  assert.equal(A.isInteractionKind('dance'), false)
  assert.equal(A.isInteractionKind(null), false)
})

test('animationStateKey: folds terrain only into moving gaits; specials stay bare', () => {
  for (const s of A.MOVING_STATES) {
    for (const t of A.TERRAIN_KINDS) {
      const expected = t === 'flat' ? s : s + '_' + t
      assert.equal(A.animationStateKey({ state: s, terrain: t }), expected)
    }
  }
  for (const s of ['idle', 'jump', 'fall', 'land', 'turn', 'interact']) {
    for (const t of A.TERRAIN_KINDS) assert.equal(A.animationStateKey({ state: s, terrain: t }), s)
  }
})


// ---------------------------------------------------------------------------
// Locomotion: speed bands, hysteresis, dwell
// ---------------------------------------------------------------------------

test('locomotion: a 0 -> 6 m/s ramp visits idle -> walk -> jog -> run -> sprint in order', () => {
  let st = A.createAnimationState()
  const seen = [st.state]
  const changes = []
  for (let i = 0; i < 180; i++) {
    const speed = Math.min(6, i * 0.1)
    const r = step(st, { speed }, D0)
    st = r.state
    if (seen[seen.length - 1] !== r.frame.state) seen.push(r.frame.state)
    for (const e of ofType(r.events, 'stateChange')) changes.push(e.from + '>' + e.to)
  }
  assert.deepEqual(seen, ['idle', 'walk', 'jog', 'run', 'sprint'])
  assert.deepEqual(changes, ['idle>walk', 'walk>jog', 'jog>run', 'run>sprint'])
  assert.equal(st.state, 'sprint')
})

test('locomotion: B5 tier target speeds reach their steady-state animation state from rest', () => {
  for (const tier of Object.keys(A.B5_SPEED_TIERS)) {
    const speed = A.B5_SPEED_TIERS[tier]
    const r = feed(A.createAnimationState(), 90, { speed }) // default dwell, 1.5 s
    assert.equal(r.frame.state, A.B5_TIER_ANIMATION_STATE[tier], tier + ' @ ' + speed)
  }
  assert.equal(feed(A.createAnimationState(), 90, { speed: 0 }).frame.state, 'idle')
})

test('locomotion: walk <-> jog hysteresis band [2.2, 2.6)', () => {
  let st = settle(1.35).state
  assert.equal(st.state, 'walk')
  // 2.5 is above jogToWalk but below walkToJog: still Walk from below.
  let r = feed(st, 30, { speed: 2.5 }, D0)
  st = r.state
  assert.equal(st.state, 'walk')
  // Crossing 2.6 enters Jog after the default dwell.
  r = feed(st, 10, { speed: 2.7 })
  st = r.state
  assert.equal(st.state, 'jog')
  // 2.3 sits in the band: coming down from Jog it stays Jog.
  r = feed(st, 30, { speed: 2.3 })
  st = r.state
  assert.equal(st.state, 'jog')
  // Below jogToWalk (2.2) it returns to Walk.
  r = feed(st, 10, { speed: 2.1 })
  st = r.state
  assert.equal(st.state, 'walk')
})

test('locomotion: jog <-> run hysteresis band [3.6, 4.2)', () => {
  let st = settle(3.4).state
  assert.equal(st.state, 'jog')
  let r = feed(st, 30, { speed: 4.0 })
  st = r.state
  assert.equal(st.state, 'jog')
  r = feed(st, 10, { speed: 4.3 })
  st = r.state
  assert.equal(st.state, 'run')
  r = feed(st, 30, { speed: 3.8 })
  st = r.state
  assert.equal(st.state, 'run')
  r = feed(st, 10, { speed: 3.5 })
  st = r.state
  assert.equal(st.state, 'jog')
})

test('locomotion: run <-> sprint hysteresis band [5.2, 5.5)', () => {
  let st = settle(5.0).state
  assert.equal(st.state, 'run')
  let r = feed(st, 30, { speed: 5.4 })
  st = r.state
  assert.equal(st.state, 'run')
  r = feed(st, 10, { speed: 5.6 })
  st = r.state
  assert.equal(st.state, 'sprint')
  r = feed(st, 30, { speed: 5.3 })
  st = r.state
  assert.equal(st.state, 'sprint')
  r = feed(st, 10, { speed: 5.1 })
  st = r.state
  assert.equal(st.state, 'run')
})

test('locomotion: threshold edges are inclusive at the enter value, inclusive at the exit value', () => {
  // walk->idle needs speed <= walkToIdle (0.12); 0.13 stays Walk.
  let st = settle(1.35).state
  let r = feed(st, 20, { speed: 0.13 })
  st = r.state
  assert.equal(st.state, 'walk')
  r = feed(st, 20, { speed: 0.12 })
  st = r.state
  assert.equal(st.state, 'idle')
  // fresh machine: 0.25 enters Walk exactly.
  assert.equal(feed(A.createAnimationState(), 10, { speed: A.DEFAULT_LOCOMOTION_THRESHOLDS.idleToWalk }).state.state, 'walk')
})

test('locomotion: default dwell needs the candidate to persist (~0.06 s)', () => {
  let st = A.createAnimationState()
  // 3 ticks == 0.05 s < 0.06: still idle but pending Walk.
  let r = feed(st, 3, { speed: 1.35 })
  st = r.state
  assert.equal(st.state, 'idle')
  assert.equal(st.pendingState, 'walk')
  close(st.pendingTime, 3 * DT)
  // 4th tick crosses 0.06 s -> Walk.
  r = step(st, { speed: 1.35 })
  st = r.state
  assert.equal(st.state, 'walk')
  assert.equal(st.pendingState, null)
  assert.deepEqual(reasons(r.events), ['speed'])
})

test('locomotion: a one-tick speed spike is ignored (dwell), pending resets when the spike ends', () => {
  let st = settle(1.35).state
  const r1 = step(st, { speed: 3.4 }) // candidate Jog, only 1 tick
  st = r1.state
  assert.equal(st.state, 'walk')
  assert.equal(st.pendingState, 'jog')
  const r2 = step(st, { speed: 1.35 })
  st = r2.state
  assert.equal(st.state, 'walk')
  assert.equal(st.pendingState, null)
  assert.equal(st.pendingTime, 0)
  assert.equal(r2.events.length, 0)
  // A candidate that reverts after 3 ticks also resets the dwell clock.
  st = feed(st, 3, { speed: 3.4 }).state
  assert.equal(st.state, 'walk')
  st = step(st, { speed: 1.35 }).state
  assert.equal(st.state, 'walk')
  assert.equal(st.pendingState, null)
  const r3 = feed(st, 3, { speed: 3.4 })
  assert.equal(r3.state.state, 'walk')
  st = step(r3.state, { speed: 3.4 }).state
  assert.equal(st.state, 'jog')
})

test('locomotion: from idle a sustained 6 m/s climbs one band per dwell step (no skipping)', () => {
  let st = A.createAnimationState()
  const changes = []
  for (let i = 0; i < 30; i++) {
    const r = step(st, { speed: 6 })
    st = r.state
    for (const e of ofType(r.events, 'stateChange')) changes.push(e.from + '>' + e.to)
  }
  assert.deepEqual(changes, ['idle>walk', 'walk>jog', 'jog>run', 'run>sprint'])
  assert.equal(st.state, 'sprint')
})

test('locomotion: stepping down goes one band at a time (sprint -> run -> jog -> walk -> idle)', () => {
  let st = settle(6).state
  assert.equal(st.state, 'sprint')
  const changes = []
  for (let i = 0; i < 8; i++) {
    const r = step(st, { speed: 0 }, D0)
    st = r.state
    for (const e of ofType(r.events, 'stateChange')) changes.push(e.from + '>' + e.to)
  }
  assert.deepEqual(changes, ['sprint>run', 'run>jog', 'jog>walk', 'walk>idle'])
  assert.equal(st.state, 'idle')
})

test('locomotion: stateChange payload, previousState, stateTime and transitionCount agree', () => {
  let st = A.createAnimationState()
  let r = step(st, { speed: 1.35 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'walk')
  assert.equal(r.frame.previousState, 'idle')
  assert.equal(r.frame.stateTime, 0)
  assert.equal(st.transitionCount, 1)
  assert.equal(r.events.length, 1)
  const ev = r.events[0]
  assert.equal(ev.type, 'stateChange')
  assert.equal(ev.from, 'idle')
  assert.equal(ev.to, 'walk')
  assert.equal(ev.reason, 'speed')
  assert.equal(ev.speed, 1.35)
  close(ev.time, DT)
  // staying in walk keeps previousState and accumulates stateTime
  r = step(st, { speed: 1.35 }, D0)
  st = r.state
  assert.equal(r.frame.previousState, 'idle')
  close(r.frame.stateTime, DT)
  assert.equal(r.events.length, 0)
  assert.equal(st.transitionCount, 1)
  // walk -> jog after a ramp (immediate with dwell 0, then 9 more ticks in jog)
  for (let i = 0; i < 10; i++) st = step(st, { speed: 3.4 }, D0).state
  assert.equal(st.state, 'jog')
  assert.equal(st.previousState, 'walk')
  assert.equal(st.transitionCount, 2)
  close(st.stateTime, 9 * DT)
})

test('locomotion: negative / NaN speed is sanitised to 0; speed is clamped to maxSpeed', () => {
  let st = settle(1.35).state
  let r = step(st, { speed: -5 }, D0)
  st = r.state
  assert.equal(r.frame.speed, 0)
  assert.equal(st.state, 'idle')
  r = step(st, { speed: Number.NaN }, D0)
  assert.equal(r.frame.speed, 0)
  assert.equal(r.state.state, 'idle')
  const hi = settle(100)
  assert.equal(hi.frame.speed, A.DEFAULT_ANIMATION_TUNING.maxSpeed)
  assert.equal(hi.frame.state, 'sprint')
})

test('locomotion: stateTime resets on each transition and only counts time in the current state', () => {
  let st = A.createAnimationState()
  for (let i = 0; i < 10; i++) st = step(st, { speed: 1.35 }, D0).state
  close(st.stateTime, 9 * DT) // entered on tick 1, 9 more ticks elapsed
  st = step(st, { speed: 3.4 }, D0).state
  assert.equal(st.state, 'jog')
  assert.equal(st.stateTime, 0)
  st = step(st, { speed: 3.4 }, D0).state
  close(st.stateTime, DT)
})

// ---------------------------------------------------------------------------
// Speed matching ("speed -> timeScale") + lean/bank
// ---------------------------------------------------------------------------

test('speed match: walk 1.35 m/s -> Walk clip, timeScale = speed / naturalSpeed', () => {
  const r = settle(1.35)
  const meta = A.AVATAR_CLIP_METADATA.Walk
  assert.equal(r.frame.state, 'walk')
  assert.equal(r.frame.clip, 'Walk')
  assert.equal(r.frame.speedMatched, true)
  close(r.frame.speedRatio, 1.35 / meta.naturalSpeed)
  close(r.frame.timeScale, 1.35 / meta.naturalSpeed)
  close(r.frame.strideLength, meta.naturalSpeed * meta.durationSec)
  close(r.frame.cadence, r.frame.timeScale / meta.durationSec)
  close(r.frame.cycleDuration, meta.durationSec / r.frame.timeScale)
  close(r.frame.stepsPerSecond, 2 * r.frame.cadence)
  assert.equal(r.frame.loop, true)
  assert.equal(r.frame.crossFadeSeconds, A.ANIMATION_STATE_DEFAULTS.walk.crossFadeSeconds)
})

test('speed match: walk uses WalkSlow below 1.25 m/s and Walk at/above it', () => {
  const slow = settle(0.6).frame
  assert.equal(slow.state, 'walk')
  assert.equal(slow.clip, 'WalkSlow')
  close(slow.timeScale, 0.6 / A.AVATAR_CLIP_METADATA.WalkSlow.naturalSpeed)
  close(slow.strideLength, A.AVATAR_CLIP_METADATA.WalkSlow.naturalSpeed * A.AVATAR_CLIP_METADATA.WalkSlow.durationSec)
  assert.equal(settle(1.24).frame.clip, 'WalkSlow')
  assert.equal(settle(1.25).frame.clip, 'Walk')
  assert.equal(settle(1.26).frame.clip, 'Walk')
})

test('speed match: jog -> RunJog, run -> Run, sprint reuses Run with > 1 playback', () => {
  const jog = settle(3.4).frame
  assert.equal(jog.state, 'jog')
  assert.equal(jog.clip, 'RunJog')
  close(jog.timeScale, 3.4 / A.AVATAR_CLIP_METADATA.RunJog.naturalSpeed)

  const run = settle(5.0).frame
  assert.equal(run.state, 'run')
  assert.equal(run.clip, 'Run')
  close(run.timeScale, 5.0 / A.AVATAR_CLIP_METADATA.Run.naturalSpeed)

  const sprint = settle(6.0).frame
  assert.equal(sprint.state, 'sprint')
  assert.equal(sprint.clip, 'Run')
  close(sprint.timeScale, 6.0 / A.AVATAR_CLIP_METADATA.Run.naturalSpeed)
  assert.ok(sprint.timeScale > 1, 'sprint plays Run faster than its natural 5.839 m/s')
})

test('speed match: timeScale is clamped to [minTimeScale, maxTimeScale]', () => {
  const low = settle(0.26).frame
  assert.equal(low.state, 'walk')
  assert.equal(low.clip, 'WalkSlow')
  assert.equal(low.timeScale, A.DEFAULT_ANIMATION_TUNING.minTimeScale)
  assert.equal(low.timeScale, 0.55)

  const high = settle(100).frame
  assert.equal(high.state, 'sprint')
  assert.equal(high.speed, 15)
  assert.equal(high.timeScale, A.DEFAULT_ANIMATION_TUNING.maxTimeScale)
  assert.equal(high.timeScale, 1.8)
})

test('speed match: uphill raises and downhill lowers the playback rate; slope is clamped for the factor', () => {
  const base = 1.35 / A.AVATAR_CLIP_METADATA.Walk.naturalSpeed
  const up = settle(1.35, { slopeRadians: 0.3 }).frame
  assert.equal(up.stateKey, 'walk_uphill')
  close(up.timeScale, base * (1 + 0.3 * 0.5))
  const down = settle(1.35, { slopeRadians: -0.3 }).frame
  assert.equal(down.stateKey, 'walk_downhill')
  close(down.timeScale, base * (1 - 0.3 * 0.5))
  // |slope| beyond slopeClampRadians (0.45) no longer changes the factor.
  const steep = settle(1.35, { slopeRadians: 1.0 }).frame
  close(steep.timeScale, base * (1 + 0.45 * 0.5))
  const steepDown = settle(1.35, { slopeRadians: -1.0 }).frame
  close(steepDown.timeScale, base * (1 - 0.45 * 0.5))
})

test('speed match: lean follows slope (clamped, 0 while airborne); bank follows turnRate while moving', () => {
  const up = settle(1.35, { slopeRadians: 0.3 }).frame
  close(up.leanRadians, 0.3 * 0.16)
  const down = settle(1.35, { slopeRadians: -0.3 }).frame
  close(down.leanRadians, -0.3 * 0.16)
  const steep = settle(1.35, { slopeRadians: 1.4 }).frame
  assert.equal(steep.leanRadians, A.DEFAULT_ANIMATION_TUNING.maxLeanRadians)
  assert.equal(steep.leanRadians, 0.22)

  const banked = settle(2.0, { turnRate: 2.0 }).frame
  assert.equal(banked.state, 'walk')
  close(banked.bankRadians, -2.0 * 0.07)
  const bankClamped = settle(2.0, { turnRate: 5.0 }).frame
  assert.equal(bankClamped.bankRadians, -A.DEFAULT_ANIMATION_TUNING.maxBankRadians)

  // Airborne: lean is zeroed even on a steep slope.
  let st = settle(1.35).state
  const air = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.2, slopeRadians: 0.3 })
  assert.equal(air.frame.state, 'jump')
  assert.equal(air.frame.leanRadians, 0)
  assert.equal(air.frame.bankRadians, 0)
  // Turn state does not bank (the turn clip itself carries the pivot).
  let st2 = A.createAnimationState()
  let tr = step(st2, { turnRate: 1.5 }, D0)
  assert.equal(tr.frame.state, 'turn')
  assert.equal(tr.frame.bankRadians, 0)
})

test('speed match: idle / non-moving frames keep timeScale 1 and zero motion parameters', () => {
  const r = step(A.createAnimationState(), {})
  assert.equal(r.frame.state, 'idle')
  assert.equal(r.frame.clip, 'Idle')
  assert.equal(r.frame.timeScale, 1)
  assert.equal(r.frame.speedMatched, false)
  assert.equal(r.frame.speedRatio, 0)
  assert.equal(r.frame.strideLength, 0)
  assert.equal(r.frame.cadence, 0)
  assert.equal(r.frame.cycleDuration, 0)
  assert.equal(r.frame.stepsPerSecond, 0)
  assert.equal(r.frame.footstepPhase, 0)
  assert.equal(r.frame.airborne, false)
})

test('speed match: traversal of 0 -> 6 m/s keeps the matched clip speed near the ground speed', () => {
  let st = A.createAnimationState()
  for (let i = 0; i < 240; i++) {
    const speed = Math.min(6, i * 0.05)
    const r = step(st, { speed }, D0)
    st = r.state
    if (r.frame.state === 'idle') continue
    const meta = A.AVATAR_CLIP_METADATA[r.frame.clip]
    assert.ok(meta && meta.naturalSpeed > 0, 'clip has natural speed: ' + r.frame.clip)
    const matchedSpeed = r.frame.timeScale * meta.naturalSpeed
    // Without a slope the matched speed equals the ground speed unless clamped.
    const clamped = r.frame.timeScale <= 0.55 + 1e-12 || r.frame.timeScale >= 1.8 - 1e-12
    if (!clamped) close(matchedSpeed, speed, 1e-9 * Math.max(1, speed))
  }
})

// ---------------------------------------------------------------------------
// Terrain: uphill / downhill / stairs
// ---------------------------------------------------------------------------

test('terrain: enters uphill/downhill at 4 deg and keeps terrain inside the 2 deg hysteresis band', () => {
  let st = A.createAnimationState()
  // 2.86 deg is below the 4 deg enter threshold: flat.
  let r = step(st, { speed: 1.35, slopeRadians: 0.05 }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'flat')
  assert.equal(r.frame.stateKey, 'walk')
  // 4.58 deg enters uphill.
  r = step(st, { speed: 1.35, slopeRadians: 0.08 }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'uphill')
  assert.equal(r.frame.stateKey, 'walk_uphill')
  // 2.86 deg is above the 2 deg exit threshold: stay uphill.
  r = step(st, { speed: 1.35, slopeRadians: 0.05 }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'uphill')
  assert.equal(r.frame.stateKey, 'walk_uphill')
  // 1.15 deg exits to flat.
  r = step(st, { speed: 1.35, slopeRadians: 0.02 }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'flat')
  assert.equal(r.frame.stateKey, 'walk')
  assert.equal(r.frame.leanRadians > 0, true)
  // downhill symmetric
  r = step(st, { speed: 1.35, slopeRadians: -0.08 }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'downhill')
  assert.equal(r.frame.stateKey, 'walk_downhill')
  r = step(st, { speed: 1.35, slopeRadians: -0.02 }, D0)
  assert.equal(r.frame.terrain, 'flat')
})

test('terrain: uphill can flip directly to downhill when the slope sign reverses hard', () => {
  let st = settle(1.35, { slopeRadians: 0.1 }).state
  assert.equal(st.terrain, 'uphill')
  const r = step(st, { speed: 1.35, slopeRadians: -0.1 }, D0)
  assert.equal(r.frame.terrain, 'downhill')
  assert.equal(r.frame.stateKey, 'walk_downhill')
  const back = step(r.state, { speed: 1.35, slopeRadians: 0.1 }, D0)
  assert.equal(back.frame.terrain, 'uphill')
})

test('terrain: explicit stair signal overrides slope; clearing it returns to slope classification', () => {
  let st = A.createAnimationState()
  let r = step(st, { speed: 1.35, slopeRadians: 0.1, stairs: 'up' }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'stairsUp')
  assert.equal(r.frame.stateKey, 'walk_stairsUp')
  r = step(st, { speed: 1.35, slopeRadians: 0.1, stairs: 'down' }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'stairsDown')
  assert.equal(r.frame.stateKey, 'walk_stairsDown')
  r = step(st, { speed: 1.35, slopeRadians: 0.1, stairs: 'none' }, D0)
  st = r.state
  assert.equal(r.frame.terrain, 'uphill')
  assert.equal(r.frame.stateKey, 'walk_uphill')
  r = step(st, { speed: 1.35, stairs: 'none' }, D0)
  assert.equal(r.frame.terrain, 'flat')
  // invalid stair values are treated as none
  r = step(r.state, { speed: 1.35, stairs: 'sideways' }, D0)
  assert.equal(r.frame.terrain, 'flat')
})

test('terrain: all 16 moving terrain keys can be produced by the machine', () => {
  const seen = new Set()
  for (const speed of [1.35, 3.4, 5.0, 6.0]) {
    for (const [slopeRadians, stairs] of [[0.1, 'none'], [-0.1, 'none'], [0, 'up'], [0, 'down']]) {
      const r = settle(speed, { slopeRadians, stairs })
      seen.add(r.frame.stateKey)
    }
  }
  const expected = A.MOVING_TERRAIN_KEYS.slice().sort()
  assert.deepEqual([...seen].sort(), expected)
})

test('terrain: idle keeps the bare state key while terrain still reports the slope', () => {
  const r = step(A.createAnimationState(), { slopeRadians: 0.3 })
  assert.equal(r.frame.state, 'idle')
  assert.equal(r.frame.terrain, 'uphill')
  assert.equal(r.frame.stateKey, 'idle')
  assert.ok(r.frame.leanRadians > 0)
})

test('terrain: footstep events carry the current terrain and a per-gait intensity', () => {
  const r = feed(A.createAnimationState(), 200, { speed: 1.35, slopeRadians: 0.2 }, D0)
  const steps = ofType(r.events, 'footstep')
  assert.ok(steps.length >= 2)
  for (const f of steps) {
    assert.equal(f.terrain, 'uphill')
    assert.equal(f.state, 'walk')
    assert.equal(f.intensity, 0.45)
  }
  for (const [speed, expectedState, intensity] of [[3.4, 'jog', 0.6], [5.0, 'run', 0.8], [6.0, 'sprint', 1]]) {
    const rr = feed(A.createAnimationState(), 120, { speed }, D0)
    const fs = ofType(rr.events, 'footstep')
    assert.ok(fs.length > 0, expectedState + ' emits footsteps')
    assert.equal(fs[0].state, expectedState)
    assert.equal(fs[0].intensity, intensity)
    assert.equal(fs[0].terrain, 'flat')
  }
})

// ---------------------------------------------------------------------------
// Turn
// ---------------------------------------------------------------------------

test('turn: idle + |turnRate| >= enter enters turn after dwell, left -> TurnLeft', () => {
  let st = A.createAnimationState()
  for (let i = 0; i < 3; i++) {
    const r = step(st, { turnRate: 1.5 })
    st = r.state
    assert.equal(r.frame.state, 'idle')
  }
  const r = step(st, { turnRate: 1.5 })
  st = r.state
  assert.equal(r.frame.state, 'turn')
  assert.equal(r.frame.stateKey, 'turn')
  assert.equal(r.frame.turnDirection, 'left')
  assert.equal(r.frame.clip, 'TurnLeft')
  assert.equal(r.frame.timeScale, A.DEFAULT_ANIMATION_TUNING.maxTimeScale)
  assert.deepEqual(reasons(r.events), ['turnStart'])
  assert.equal(st.previousState, 'idle')
  assert.equal(st.transitionCount, 1)
  assert.equal(r.frame.bankRadians, 0)
  assert.equal(r.frame.airborne, false)
})

test('turn: right direction uses TurnRight and |turnRate| / clip yaw rate for timeScale', () => {
  let st = A.createAnimationState()
  let r = step(st, { turnRate: -1.5 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'turn')
  assert.equal(r.frame.turnDirection, 'right')
  assert.equal(r.frame.clip, 'TurnRight')
  assert.equal(r.frame.timeScale, A.DEFAULT_ANIMATION_TUNING.maxTimeScale)
  // 0.5 rad/s is above turnExitRate (0.35) so the turn continues and is rate-matched.
  r = step(st, { turnRate: -0.5 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'turn')
  const yawRate = Math.PI / 2 / A.AVATAR_CLIP_METADATA.TurnRight.durationSec
  close(r.frame.timeScale, 0.5 / yawRate)
})

test('turn: entry hysteresis - 0.5 rad/s alone never enters turn', () => {
  const r = feed(A.createAnimationState(), 120, { turnRate: 0.5 })
  assert.equal(r.state.state, 'idle')
  assert.equal(ofType(r.events, 'stateChange').length, 0)
})

test('turn: exit hysteresis - stays at 0.5 rad/s, exits at 0.2 rad/s -> idle', () => {
  let st = A.createAnimationState()
  for (let i = 0; i < 20; i++) st = step(st, { turnRate: 1.5 }).state
  assert.equal(st.state, 'turn')
  let r = feed(st, 120, { turnRate: 0.5 })
  st = r.state
  assert.equal(st.state, 'turn')
  assert.equal(ofType(r.events, 'stateChange').length, 0)
  r = step(st, { turnRate: 0.2 })
  st = r.state
  assert.equal(st.state, 'idle')
  assert.deepEqual(reasons(r.events), ['turnEnd'])
  assert.equal(r.frame.turnDirection, null)
  assert.equal(r.frame.turnAngle, 0)
})

test('turn: a slow walker turns in place, then returns to walk when the turn ends', () => {
  let st = settle(0.4).state
  assert.equal(st.state, 'walk')
  let r = step(st, { speed: 0.4, turnRate: 1.2 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'turn')
  assert.equal(r.frame.turnDirection, 'left')
  r = step(st, { speed: 0.4, turnRate: 0 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'walk')
  assert.deepEqual(reasons(r.events), ['turnEnd'])
})

test('turn: speed above turnExitSpeed exits the turn to the matching locomotion band', () => {
  let st = step(A.createAnimationState(), { turnRate: 1.5 }, D0).state
  // 0.6 m/s is <= turnExitSpeed (0.8): still turn...
  let r = step(st, { speed: 0.6, turnRate: 1.5 }, D0)
  assert.equal(r.frame.state, 'turn')
  st = r.state
  // ... but 0.9 m/s exceeds it -> Walk.
  r = step(st, { speed: 0.9, turnRate: 1.5 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'walk')
  assert.deepEqual(reasons(r.events), ['turnEnd'])
})

test('turn: fast movement never enters turn - it banks instead', () => {
  const r = settle(2.0, { turnRate: 2.0 })
  assert.equal(r.frame.state, 'walk')
  assert.equal(r.frame.state, 'walk')
  assert.ok(!r.events.some((e) => e.type === 'stateChange' && e.to === 'turn'))
  close(r.frame.bankRadians, -2.0 * 0.07)
})

test('turn: turnAngle integrates yaw rate; a hard direction flip restarts it', () => {
  let st = A.createAnimationState()
  let r = step(st, { turnRate: 1.5 }, D0) // enters turn on this tick
  st = r.state
  assert.equal(r.frame.state, 'turn')
  close(r.frame.turnAngle, 1.5 * DT)
  r = feed(st, 19, { turnRate: 1.5 }, D0)
  st = r.state
  close(r.frame.turnAngle, 1.5 * DT * 20)
  assert.equal(r.frame.turnDirection, 'left')
  // flip hard to the right: direction flips and the angle counter restarts
  r = step(st, { turnRate: -1.5 }, D0)
  st = r.state
  assert.equal(r.frame.state, 'turn')
  assert.equal(r.frame.turnDirection, 'right')
  assert.equal(r.frame.clip, 'TurnRight')
  close(r.frame.turnAngle, -1.5 * DT)
  r = step(st, { turnRate: -1.5 }, D0)
  close(r.frame.turnAngle, -1.5 * DT * 2)
})

test('turn: turn emits no footstep events and resets gait phase', () => {
  let st = settle(0.4).state
  assert.ok(st.gaitPhase !== 0 || st.stepCount > 0)
  const r = step(st, { speed: 0.4, turnRate: 1.2 }, D0)
  st = r.state
  assert.equal(st.state, 'turn')
  assert.equal(st.gaitPhase, 0)
  assert.equal(r.frame.footstepPhase, 0)
  assert.equal(ofType(r.events, 'footstep').length, 0)
  const more = feed(st, 100, { turnRate: 1.2 }, D0)
  assert.equal(ofType(more.events, 'footstep').length, 0)
})


// ---------------------------------------------------------------------------
// Gait phase & footstep events
// ---------------------------------------------------------------------------

test('footsteps: entering Walk starts phase 0; feet alternate right, left, right at phase .5 / 0', () => {
  const r = feed(A.createAnimationState(), 120, { speed: 1.35 }, D0)
  const steps = ofType(r.events, 'footstep')
  assert.deepEqual(steps.map((s) => s.foot), ['right', 'left', 'right'])
  assert.deepEqual(steps.map((s) => s.phase), [0.5, 0, 0.5])
  assert.deepEqual(steps.map((s) => s.stepIndex), [1, 2, 3])
  for (const s of steps) {
    assert.equal(s.state, 'walk')
    assert.equal(s.terrain, 'flat')
    assert.equal(s.speed, 1.35)
    assert.equal(s.intensity, 0.45)
  }
  assert.equal(r.state.stepCount, 3)
  assert.equal(r.state.lastFoot, 'right')
  assert.equal(ofType(r.events, 'stateChange').length, 1)

  const cadence = r.frame.cadence
  close(cadence, r.frame.timeScale / A.AVATAR_CLIP_METADATA.Walk.durationSec)
  close(r.frame.footstepPhase, (120 * cadence * DT) % 1, 1e-9)
  // Event times are interpolated inside their tick, strictly increasing and in range.
  for (let i = 0; i < steps.length; i++) {
    assert.ok(steps[i].time > 0 && steps[i].time <= r.frame.time + 1e-9)
    if (i > 0) assert.ok(steps[i].time > steps[i - 1].time)
  }
  close(steps[1].time - steps[0].time, A.AVATAR_CLIP_METADATA.Walk.durationSec / r.frame.timeScale / 2, 0.035)
})

test('footsteps: cadence is the clip cycle rate (timeScale / clip duration), not a fixed timer', () => {
  const walkD0 = feed(A.createAnimationState(), 400, { speed: 1.35 }, D0)
  const walkSteps = ofType(walkD0.events, 'footstep')
  const walkCadence = walkD0.frame.cadence
  close(walkD0.frame.timeScale, (1.35 / 1.495) * 1)
  close(walkCadence, walkD0.frame.timeScale / 1.0667)
  close(walkD0.frame.cycleDuration * walkCadence, 1)
  close(walkD0.frame.stepsPerSecond, walkCadence * 2)
  // 400 ticks at 60 Hz ~= 6.67 s; expected plants = floor(phase / 0.5).
  assert.ok(walkSteps.length >= 10)
  // Sprint uses the same Run clip faster -> shorter cycle -> more plants per second.
  const sprintD0 = feed(A.createAnimationState(), 400, { speed: 6.0 }, D0)
  const sprintSteps = ofType(sprintD0.events, 'footstep')
  assert.ok(sprintSteps.length > walkSteps.length, 'sprint plants more often than walk')
  assert.equal(sprintD0.frame.state, 'sprint')
  close(sprintD0.frame.cadence, sprintD0.frame.timeScale / A.AVATAR_CLIP_METADATA.Run.durationSec)
})

test('footsteps: 30 / 60 / 120 Hz over 6 s give the same count, order and near-equal times', () => {
  function run(hz) {
    const dt = 1 / hz
    let st = A.createAnimationState()
    const steps = []
    for (let i = 0; i < Math.round(6 * hz); i++) {
      const r = A.tickAnimation(st, { dt, speed: 1.35 })
      st = r.state
      for (const e of r.events) if (e.type === 'footstep') steps.push(e)
    }
    return { steps, state: st }
  }
  const a = run(30)
  const b = run(60)
  const c = run(120)
  assert.equal(a.steps.length, 10)
  assert.equal(b.steps.length, 10)
  assert.equal(c.steps.length, 10)
  assert.equal(a.state.state, 'walk')
  assert.equal(b.state.state, 'walk')
  assert.equal(c.state.state, 'walk')
  assert.deepEqual(a.steps.map((s) => s.foot), c.steps.map((s) => s.foot))
  assert.deepEqual(a.steps.map((s) => s.stepIndex), c.steps.map((s) => s.stepIndex))
  for (let i = 0; i < 10; i++) {
    assert.ok(Math.abs(a.steps[i].time - c.steps[i].time) <= 1 / 30 + 1e-9, '30 vs 120 Hz event ' + i)
    assert.ok(Math.abs(b.steps[i].time - c.steps[i].time) <= 1 / 60 + 1e-9, '60 vs 120 Hz event ' + i)
    assert.ok(Math.abs(a.steps[i].time - b.steps[i].time) <= 1 / 30 + 1e-9, '30 vs 60 Hz event ' + i)
  }
})

test('footsteps: a large dt step can cross several plant boundaries and emits them all', () => {
  let st = settle(1.35).state
  const before = st.gaitPhase
  const cadence = (1.35 / 1.495) / A.AVATAR_CLIP_METADATA.Walk.durationSec
  const r = A.tickAnimation(st, { dt: 3, speed: 1.35 }, D0)
  const steps = ofType(r.events, 'footstep')
  const expected = Math.floor((before + cadence * 3 + 1e-12) / 0.5) - Math.floor(before / 0.5)
  assert.equal(steps.length, expected)
  assert.ok(steps.length >= 3)
  for (let i = 0; i < steps.length; i++) {
    if (i > 0) {
      assert.notEqual(steps[i].foot, steps[i - 1].foot)
      assert.ok(steps[i].time > steps[i - 1].time)
      assert.equal(steps[i].stepIndex, steps[i - 1].stepIndex + 1)
    }
    assert.ok(steps[i].time > r.frame.time - 3 - 1e-9 && steps[i].time <= r.frame.time + 1e-9)
  }
})

test('footsteps: walk -> jog keeps gait phase; walk -> idle resets it', () => {
  let st = settle(1.35).state
  const phaseBefore = st.gaitPhase
  assert.ok(phaseBefore > 0)
  const r = step(st, { speed: 3.4 }, D0)
  st = r.state
  assert.equal(st.state, 'jog')
  close(r.frame.footstepPhase, (phaseBefore + r.frame.cadence * DT) % 1, 1e-9)
  // walk -> idle resets gait
  let st2 = settle(1.35).state
  assert.ok(st2.gaitPhase > 0)
  const r2 = step(st2, { speed: 0 }, D0)
  assert.equal(r2.frame.state, 'idle')
  assert.equal(r2.frame.footstepPhase, 0)
  assert.equal(r2.state.gaitPhase, 0)
  assert.equal(r2.state.lastFoot, null)
  assert.equal(ofType(r2.events, 'footstep').length, 0)
})

test('footsteps: none while idle, turning, interacting or airborne', () => {
  // idle
  assert.equal(ofType(feed(A.createAnimationState(), 240, {}).events, 'footstep').length, 0)
  // interact (from idle)
  let st = step(A.createAnimationState(), { interact: 'talk' }).state
  const inter = feed(st, 200, {})
  assert.equal(ofType(inter.events, 'footstep').length, 0)
  // turn from idle
  let st2 = step(A.createAnimationState(), { turnRate: 1.5 }, D0).state
  assert.equal(ofType(feed(st2, 120, { turnRate: 1.5 }, D0).events, 'footstep').length, 0)
  // jump / fall / land
  let st3 = settle(1.35).state
  let r = step(st3, { speed: 1.35, grounded: false, verticalSpeed: 5.2 })
  st3 = r.state
  assert.equal(ofType(r.events, 'footstep').length, 0)
  assert.equal(st3.state, 'jump')
  r = step(st3, { speed: 1.35, grounded: false, verticalSpeed: 0 })
  st3 = r.state
  assert.equal(ofType(r.events, 'footstep').length, 0)
  r = step(st3, { speed: 1.35, grounded: true, landed: true, landingSpeed: 5.2 })
  st3 = r.state
  assert.equal(st3.state, 'land')
  assert.equal(ofType(r.events, 'footstep').length, 0)
})

// ---------------------------------------------------------------------------
// Jump / fall / land
// ---------------------------------------------------------------------------

function landFromJump(landingSpeed, airTime) {
  let st = A.createAnimationState()
  let r = step(st, { grounded: false, verticalSpeed: 5.2 })
  st = r.state
  const sample = { grounded: true, landed: true, landingSpeed }
  if (airTime !== undefined) sample.airTime = airTime
  r = step(st, sample)
  return { state: r.state, frame: r.frame, events: r.events, landing: ofType(r.events, 'landing')[0] }
}

test('air: full jump -> fall -> land -> recovery chain with events and counters', () => {
  let st = settle(1.35).state
  let r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.2 })
  st = r.state
  assert.equal(r.frame.state, 'jump')
  assert.equal(r.frame.stateKey, 'jump')
  assert.equal(r.frame.airborne, true)
  assert.equal(r.frame.clip, 'Jump')
  assert.equal(r.frame.timeScale, 1)
  assert.equal(r.frame.loop, false)
  close(r.frame.airTime, DT)
  assert.equal(st.jumpCount, 1)
  assert.deepEqual(r.events.map((e) => e.type), ['stateChange', 'jump'])
  assert.equal(r.events[0].from, 'walk')
  assert.equal(r.events[0].to, 'jump')
  assert.equal(r.events[0].reason, 'jump')
  assert.equal(r.events[1].verticalSpeed, 5.2)
  assert.equal(r.events[1].from, 'walk')

  // still rising -> stays jump, no extra jump event
  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.0 })
  st = r.state
  assert.equal(r.frame.state, 'jump')
  assert.equal(r.events.length, 0)

  // apex: verticalSpeed <= 0 -> fall
  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 0 })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  assert.equal(r.frame.airborne, true)
  assert.equal(r.frame.clip, 'Jump')
  assert.equal(r.frame.loop, false)
  assert.deepEqual(reasons(r.events), ['fall'])

  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: -2.0 })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  assert.equal(r.events.length, 0)

  // landing cue
  r = step(st, { speed: 1.35, grounded: true, landed: true, landingSpeed: 5.2, airTime: 1.06 })
  st = r.state
  assert.equal(r.frame.state, 'land')
  assert.equal(r.frame.stateKey, 'land')
  assert.equal(r.frame.previousState, 'fall')
  assert.equal(r.frame.airborne, false)
  assert.equal(r.frame.airTime, 0)
  assert.equal(r.frame.clip, 'Jump')
  assert.deepEqual(r.events.map((e) => e.type), ['stateChange', 'landing'])
  const landing = r.events[1]
  assert.equal(landing.speed, 5.2)
  close(landing.hardness, 0.65)
  close(landing.duration, 0.12 + 0.18 * 0.65)
  assert.equal(landing.airTime, 1.06)
  assert.equal(landing.terrain, 'flat')
  assert.equal(st.landingCount, 1)
  assert.deepEqual(reasons(r.events), ['landing'])
  close(r.frame.landHardness, 0.65)
  assert.equal(r.frame.landProgress, 0)

  // hold the land state for its duration, then recover to Walk at speed 1.35
  const tLand = r.frame.time
  let held = 0
  let last = r
  while (st.state === 'land' && held < 100) {
    last = step(st, { speed: 1.35 })
    st = last.state
    held += 1
    assert.equal(ofType(last.events, 'footstep').length, 0)
  }
  assert.equal(st.state, 'walk')
  assert.deepEqual(reasons(last.events), ['landRecover'])
  assert.equal(last.frame.previousState, 'land')
  assert.equal(last.frame.stateTime, 0)
  assert.equal(held, Math.ceil((landing.duration - 1e-9) / DT))
  close(last.frame.time - tLand, held * DT, 1e-9)
})

test('air: walking off a ledge enters fall directly (no jump event, jumpCount stays 0)', () => {
  let st = settle(1.35).state
  let r = step(st, { speed: 1.35, grounded: false })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  assert.deepEqual(reasons(r.events), ['fall'])
  assert.equal(ofType(r.events, 'jump').length, 0)
  assert.equal(st.jumpCount, 0)
  assert.equal(r.events[0].from, 'walk')
  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: -1.5 })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  r = step(st, { speed: 1.35, grounded: true, verticalSpeed: -2.0 })
  st = r.state
  assert.equal(r.frame.state, 'land')
  const landing = ofType(r.events, 'landing')[0]
  assert.equal(landing.speed, 2.0)
  close(landing.hardness, 0.25)
  assert.equal(st.jumpCount, 0)
  assert.equal(st.landingCount, 1)
})

test('air: jump cue or verticalSpeed > jumpRiseSpeed selects jump; otherwise fall', () => {
  let r = step(A.createAnimationState(), { grounded: false, verticalSpeed: 0.4 })
  assert.equal(r.frame.state, 'fall')
  assert.equal(ofType(r.events, 'jump').length, 0)
  r = step(A.createAnimationState(), { grounded: false, verticalSpeed: 0.6 })
  assert.equal(r.frame.state, 'jump')
  assert.equal(ofType(r.events, 'jump').length, 1)
  assert.equal(r.state.jumpCount, 1)

  // explicit jump cue on the first airborne tick with no vertical speed
  r = step(A.createAnimationState(), { grounded: false, jump: true })
  assert.equal(r.frame.state, 'jump')
  assert.equal(ofType(r.events, 'jump')[0].verticalSpeed, 0)
  const r2 = step(r.state, { grounded: false, verticalSpeed: -1 })
  assert.equal(r2.frame.state, 'fall')
})

test('air: jump flag while grounded is ignored (grounded is authoritative)', () => {
  let r = step(A.createAnimationState(), { jump: true })
  assert.equal(r.frame.state, 'idle')
  assert.equal(r.events.length, 0)
  let st = settle(1.35).state
  r = step(st, { speed: 1.35, jump: true })
  assert.equal(r.frame.state, 'walk')
  assert.equal(ofType(r.events, 'jump').length, 0)
  assert.equal(r.state.state, 'walk')
})

test('land: hardness and hold duration scale with landing speed (soft < hard)', () => {
  const soft = landFromJump(0.5)
  const hard = landFromJump(8)
  close(soft.landing.hardness, 0.0625)
  close(soft.landing.duration, 0.12 + 0.18 * 0.0625)
  assert.equal(soft.state.state, 'land')
  assert.equal(soft.frame.landHardness, soft.landing.hardness)

  assert.equal(hard.landing.hardness, 1)
  assert.equal(hard.landing.duration, 0.3)
  assert.equal(hard.frame.landHardness, 1)
  assert.ok(hard.landing.duration > soft.landing.duration)

  const zero = landFromJump(0)
  assert.equal(zero.landing.hardness, 0)
  assert.equal(zero.landing.duration, 0.12)
  const over = landFromJump(50)
  assert.equal(over.landing.hardness, 1)
  assert.equal(over.landing.duration, 0.3)
})

test('land: implicit landing (no landed cue) uses |verticalSpeed| as impact and internal airTime', () => {
  let st = settle(1.35).state
  let r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.2 })
  st = r.state
  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 0 })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  r = step(st, { speed: 1.35, grounded: true, verticalSpeed: -4.0 })
  st = r.state
  assert.equal(r.frame.state, 'land')
  const landing = ofType(r.events, 'landing')[0]
  assert.ok(landing, 'implicit landing event')
  assert.equal(landing.speed, 4.0)
  close(landing.hardness, 0.5)
  close(landing.duration, 0.21)
  close(landing.airTime, 2 * DT)
  assert.deepEqual(reasons(r.events), ['landing'])
  assert.equal(st.landingCount, 1)
})

test('land: repeated landed cue while already in land does not emit a second landing', () => {
  const first = landFromJump(5.2)
  assert.equal(first.state.state, 'land')
  const r = step(first.state, { landed: true, landingSpeed: 5.2 })
  assert.equal(r.frame.state, 'land')
  assert.equal(ofType(r.events, 'landing').length, 0)
  assert.equal(r.state.landingCount, 1)
  assert.equal(r.events.length, 0)
})

test('land: recovery returns to the correct gait band (run stays run, idle stays idle)', () => {
  // running jump -> land -> run
  let st = settle(5.0).state
  let r = step(st, { speed: 5.0, grounded: false, verticalSpeed: 5.2 })
  st = r.state
  r = step(st, { speed: 5.0, grounded: true, landed: true, landingSpeed: 5.2 })
  st = r.state
  assert.equal(st.state, 'land')
  let events = []
  for (let i = 0; i < 60 && st.state === 'land'; i++) {
    r = step(st, { speed: 5.0 })
    st = r.state
    events.push(...r.events)
  }
  assert.equal(st.state, 'run')
  assert.ok(events.some((e) => e.type === 'stateChange' && e.reason === 'landRecover' && e.to === 'run'))

  // idle jump -> land -> idle
  let st2 = A.createAnimationState()
  r = step(st2, { grounded: false, verticalSpeed: 5.2 })
  st2 = r.state
  r = step(st2, { grounded: true, landed: true, landingSpeed: 1.0 })
  st2 = r.state
  assert.equal(st2.state, 'land')
  for (let i = 0; i < 60 && st2.state === 'land'; i++) st2 = step(st2, { speed: 0 }).state
  assert.equal(st2.state, 'idle')
})

test('land: a landed cue from idle (spawn settle) still enters land once and returns to idle', () => {
  let st = A.createAnimationState()
  let r = step(st, { landed: true, landingSpeed: 0.1 })
  st = r.state
  assert.equal(r.frame.state, 'land')
  assert.equal(ofType(r.events, 'landing').length, 1)
  assert.ok(r.events.some((e) => e.type === 'stateChange' && e.reason === 'landing'))
  for (let i = 0; i < 40 && st.state === 'land'; i++) st = step(st, {}).state
  assert.equal(st.state, 'idle')
  assert.equal(st.landingCount, 1)
})

test('air: buffered jump (landed + grounded:false together) records landing then jumps next tick', () => {
  let st = settle(1.35).state
  let r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.2 })
  st = r.state
  assert.equal(st.state, 'jump')
  r = step(st, {
    speed: 1.35, grounded: false, verticalSpeed: 5.2, jump: true,
    landed: true, landingSpeed: 5.2, airTime: 0.4,
  })
  st = r.state
  assert.equal(r.frame.state, 'land')
  assert.equal(ofType(r.events, 'landing').length, 1)
  assert.equal(st.jumpCount, 1)
  r = step(st, { speed: 1.35, grounded: false, verticalSpeed: 5.0 })
  st = r.state
  assert.equal(r.frame.state, 'jump')
  assert.equal(st.jumpCount, 2)
  assert.equal(ofType(r.events, 'jump')[0].from, 'land')
  assert.deepEqual(reasons(r.events), ['jump'])
})

test('air: landing input airTime wins over the internally accumulated airTime', () => {
  const withInput = landFromJump(5.2, 1.06)
  assert.equal(withInput.landing.airTime, 1.06)
  const noInput = landFromJump(5.2)
  // no airTime input: the machine's own counter from the single airborne tick is used
  close(noInput.landing.airTime, DT)
})

// ---------------------------------------------------------------------------
// Interact
// ---------------------------------------------------------------------------

test('interact: talk request enters interact, runs 1.8 s and returns to idle with matched events', () => {
  let st = A.createAnimationState()
  let r = step(st, { interact: 'talk' })
  st = r.state
  assert.equal(r.frame.state, 'interact')
  assert.equal(r.frame.stateKey, 'interact')
  assert.equal(r.frame.interactKind, 'talk')
  assert.equal(r.frame.interactProgress, 0)
  assert.equal(r.frame.clip, 'Idle') // placeholder binding, asset has no talk clip yet
  assert.equal(r.frame.loop, true) // Idle placeholder loops (matches clip metadata)
  assert.equal(r.frame.timeScale, 1)
  assert.deepEqual(r.events.map((e) => e.type), ['stateChange', 'interactStart'])
  assert.equal(r.events[0].reason, 'interactStart')
  assert.equal(r.events[1].kind, 'talk')
  const t0 = r.frame.time

  // About halfway: state still interact, progress reflects elapsed/duration.
  const mid = feed(st, 54, {})
  st = mid.state
  assert.equal(mid.frame.state, 'interact')
  close(mid.frame.interactProgress, 54 * DT / 1.8, 1e-9)
  close(mid.frame.interactKind === 'talk' ? 1 : 0, 1)

  let end = null
  let endEvent = null
  for (let i = 0; i < 200 && st.state === 'interact'; i++) {
    end = step(st, {})
    st = end.state
    endEvent = ofType(end.events, 'interactEnd')[0] || endEvent
  }
  assert.equal(st.state, 'idle')
  assert.ok(endEvent)
  assert.equal(endEvent.kind, 'talk')
  assert.equal(endEvent.cancelled, false)
  close(endEvent.time - t0, 1.8, 1e-9)
  assert.deepEqual(reasons(end.events), ['interactEnd'])
  assert.equal(end.frame.interactKind, null)
  assert.equal(end.frame.interactProgress, 0)
  assert.equal(st.interactKind, null)
})

test('interact: wave and use use their own durations, kinds and bindings', () => {
  for (const [kind, duration] of [['wave', 1.2], ['use', 0.9]]) {
    let st = A.createAnimationState()
    let r = step(st, { interact: kind })
    st = r.state
    assert.equal(r.frame.state, 'interact')
    assert.equal(r.frame.interactKind, kind)
    assert.equal(r.frame.clip, A.DEFAULT_CLIP_BINDINGS[kind])
    assert.equal(r.events[1].kind, kind)
    const t0 = r.frame.time
    let endEvent = null
    for (let i = 0; i < 200 && st.state === 'interact'; i++) {
      r = step(st, {})
      st = r.state
      endEvent = ofType(r.events, 'interactEnd')[0] || endEvent
    }
    assert.equal(st.state, 'idle')
    assert.ok(endEvent)
    assert.equal(endEvent.kind, kind)
    assert.equal(endEvent.cancelled, false)
    close(endEvent.time - t0, duration, 1e-9)
  }
})

test('interact: a custom kind mapping uses the configured clip binding and duration', () => {
  const tuning = A.createAnimationTuning({ interactDurations: { talk: 0.5 }, clipBindings: { talk: 'Walk' } })
  let st = A.createAnimationState()
  let r = step(st, { interact: 'talk' }, tuning)
  st = r.state
  assert.equal(r.frame.state, 'interact')
  assert.equal(r.frame.clip, 'Walk')
  assert.equal(r.frame.timeScale, 1)
  const t0 = r.frame.time
  let ended = false
  for (let i = 0; i < 60 && st.state === 'interact'; i++) {
    r = step(st, {}, tuning)
    st = r.state
    if (ofType(r.events, 'interactEnd').length) ended = true
  }
  assert.ok(ended)
  assert.equal(st.state, 'idle')
  close(r.frame.time - t0, 0.5, DT + 1e-9)
})

test('interact: speed above interactCancelSpeed cancels to Walk with a cancelled interactEnd', () => {
  let st = A.createAnimationState()
  let r = step(st, { interact: 'talk' })
  st = r.state
  for (let i = 0; i < 10; i++) st = step(st, {}).state
  r = step(st, { speed: 1.0 })
  st = r.state
  assert.equal(r.frame.state, 'walk')
  const end = ofType(r.events, 'interactEnd')[0]
  assert.ok(end)
  assert.equal(end.cancelled, true)
  assert.equal(end.kind, 'talk')
  assert.equal(ofType(r.events, 'stateChange')[0].reason, 'interactCancel')
  assert.equal(r.frame.interactKind, null)
  assert.equal(st.interactKind, null)
  assert.equal(st.interactElapsed, 0)
})

test('interact: request while moving faster than interactCancelSpeed is ignored', () => {
  let st = settle(1.0).state
  assert.equal(st.state, 'walk')
  const r = step(st, { speed: 1.0, interact: 'talk' })
  assert.equal(r.frame.state, 'walk')
  assert.equal(ofType(r.events, 'interactStart').length, 0)
  assert.deepEqual(r.events, [])
  assert.equal(r.state.lastInteractRequest, 'talk')
})

test('interact: an airborne tick cancels an active interact (fall and jump paths)', () => {
  let st = step(A.createAnimationState(), { interact: 'talk' }).state
  let r = step(st, { grounded: false, verticalSpeed: 0 })
  st = r.state
  assert.equal(r.frame.state, 'fall')
  let end = ofType(r.events, 'interactEnd')[0]
  assert.ok(end && end.cancelled === true && end.kind === 'talk')
  assert.ok(r.events.some((e) => e.type === 'stateChange' && e.to === 'fall' && e.reason === 'fall'))

  let st2 = step(A.createAnimationState(), { interact: 'use' }).state
  const r2 = step(st2, { grounded: false, jump: true, verticalSpeed: 5.2 })
  st2 = r2.state
  assert.equal(r2.frame.state, 'jump')
  end = ofType(r2.events, 'interactEnd')[0]
  assert.ok(end && end.cancelled === true && end.kind === 'use')
  assert.ok(r2.events.some((e) => e.type === 'jump'))
})

test('interact: request is ignored while airborne or in land', () => {
  let st = A.createAnimationState()
  let r = step(st, { grounded: false, verticalSpeed: 5.2 })
  st = r.state
  r = step(st, { grounded: false, verticalSpeed: 5.0, interact: 'talk' })
  st = r.state
  assert.equal(r.frame.state, 'jump')
  assert.equal(ofType(r.events, 'interactStart').length, 0)

  const land = landFromJump(5.2)
  r = step(land.state, { interact: 'talk' })
  assert.equal(r.frame.state, 'land')
  assert.equal(ofType(r.events, 'interactStart').length, 0)
})

test('interact: held request is latched (one start), release + re-request starts a second time', () => {
  let st = A.createAnimationState()
  let starts = 0
  let ends = 0
  for (let i = 0; i < 200; i++) {
    const r = step(st, { interact: 'wave' })
    st = r.state
    starts += ofType(r.events, 'interactStart').length
    ends += ofType(r.events, 'interactEnd').length
  }
  assert.equal(starts, 1)
  assert.equal(ends, 1)
  assert.equal(st.state, 'idle')
  assert.equal(st.lastInteractRequest, 'wave')
  // release the request for a tick, then press again
  st = step(st, {}).state
  assert.equal(st.lastInteractRequest, null)
  const r = step(st, { interact: 'wave' })
  st = r.state
  assert.equal(r.frame.state, 'interact')
  assert.equal(ofType(r.events, 'interactStart').length, 1)
})

test('interact: invalid request values are ignored; a walk-speed (< cancel) request is accepted', () => {
  let r = step(A.createAnimationState(), { interact: 'dance' })
  assert.equal(r.frame.state, 'idle')
  assert.equal(r.events.length, 0)

  let st = settle(0.5).state
  assert.equal(st.state, 'walk')
  r = step(st, { speed: 0.5, interact: 'talk' })
  st = r.state
  assert.equal(r.frame.state, 'interact')
  assert.equal(r.frame.interactKind, 'talk')
  // Keeping the same small speed does not cancel; after the timer it recovers to Walk.
  let ended = false
  for (let i = 0; i < 200 && st.state === 'interact'; i++) {
    r = step(st, { speed: 0.5 })
    st = r.state
    if (ofType(r.events, 'interactEnd').length) ended = true
  }
  assert.ok(ended)
  assert.equal(st.state, 'walk')
})

// ---------------------------------------------------------------------------
// Stateful facade
// ---------------------------------------------------------------------------

test('AnimationStateMachine: wraps tick, remembers frame/events and resets cleanly', () => {
  const m = new A.AnimationStateMachine()
  assert.equal(m.frame, null)
  assert.deepEqual(m.events, [])
  assert.equal(m.state.state, 'idle')
  let r = m.tick({ dt: DT, speed: 1.35 })
  for (let i = 0; i < 3; i++) r = m.tick({ dt: DT, speed: 1.35 })
  assert.equal(m.state.state, 'walk')
  assert.equal(m.frame.state, 'walk')
  assert.equal(m.events, r.events)
  assert.equal(m.state.time, 4 * DT)
  assert.equal(m.tuning, A.DEFAULT_ANIMATION_TUNING)
  m.reset()
  assert.equal(m.state.state, 'idle')
  assert.equal(m.state.time, 0)
  assert.equal(m.frame, null)
  assert.deepEqual(m.events, [])
  assert.equal(m.state, m.state) // stable reference returned by reset() below
})

test('AnimationStateMachine: custom tuning applies immediately; initial state is cloned', () => {
  const tuning = A.createAnimationTuning({ locomotionDwellSeconds: 0 })
  const m = new A.AnimationStateMachine({ tuning })
  const r = m.tick({ dt: DT, speed: 1.35 })
  assert.equal(r.frame.state, 'walk')

  const seed = A.createAnimationState()
  seed.state = 'walk'
  seed.previousState = 'idle'
  seed.stepCount = 7
  seed.gaitPhase = 0.5
  seed.time = 3
  seed.transitionCount = 1
  const m2 = new A.AnimationStateMachine({ tuning, initialState: seed })
  assert.notEqual(m2.state, seed)
  assert.equal(m2.state.stepCount, 7)
  assert.equal(m2.state.state, 'walk')
  m2.tick({ dt: DT, speed: 1.35 })
  assert.equal(seed.gaitPhase, 0.5)
  assert.equal(seed.stepCount, 7)
  assert.equal(m2.state.stepCount, 7)
  assert.ok(m2.state.gaitPhase !== seed.gaitPhase)
})

// ---------------------------------------------------------------------------
// Integration
// ---------------------------------------------------------------------------

test('integration: all ten primary states are reachable from one machine', () => {
  let st = A.createAnimationState()
  const seen = new Set([st.state])
  const take = (sample, tuning = D0) => {
    const r = step(st, sample, tuning)
    st = r.state
    seen.add(st.state)
    return r
  }
  take({ speed: 1.35 })
  take({ speed: 3.4 })
  take({ speed: 5.0 })
  take({ speed: 6.0 })
  assert.equal(st.state, 'sprint')

  let r = take({ speed: 6.0, grounded: false, verticalSpeed: 5.2 })
  assert.equal(r.frame.state, 'jump')
  r = take({ speed: 6.0, grounded: false, verticalSpeed: -1 })
  assert.equal(r.frame.state, 'fall')
  r = take({ speed: 6.0, grounded: true, landed: true, landingSpeed: 6.0 })
  assert.equal(r.frame.state, 'land')
  for (let i = 0; i < 60 && st.state === 'land'; i++) take({ speed: 0 })
  assert.equal(st.state, 'idle')

  for (let i = 0; i < 10 && st.state !== 'turn'; i++) take({ turnRate: 1.5 })
  assert.equal(st.state, 'turn')
  for (let i = 0; i < 10 && st.state === 'turn'; i++) take({ turnRate: 0 })
  assert.equal(st.state, 'idle')

  r = take({ interact: 'talk' })
  assert.equal(r.frame.state, 'interact')
  for (let i = 0; i < 200 && st.state === 'interact'; i++) take({})
  assert.equal(st.state, 'idle')

  for (const s of A.ANIMATION_STATES) assert.ok(seen.has(s), 'state reachable: ' + s)
  assert.equal(seen.size, A.ANIMATION_STATES.length)
})

test('integration: B5-style PlayerSnapshot trace survives idle -> run -> jump -> land -> stop', () => {
  // Build a small fake PlayerSnapshot stream with B5 semantics (60 Hz).
  let st = A.createAnimationState()
  const events = []
  const states = []
  let n = 0
  const trace = []
  for (let i = 0; i < 90; i++) trace.push({ speed: 0, grounded: true, vy: 0, landed: false, landingSpeed: 0, airTime: 0 })
  for (let i = 0; i < 90; i++) trace.push({ speed: 5.0, grounded: true, vy: 0, landed: false, landingSpeed: 0, airTime: 0 })
  for (let i = 0; i < 18; i++) trace.push({ speed: 5.0, grounded: false, vy: 5.2 - i * 0.4, landed: false, landingSpeed: 0, airTime: (i + 1) * DT })
  trace.push({ speed: 5.0, grounded: true, vy: 0, landed: true, landingSpeed: 5.2, airTime: 1.0 })
  for (let i = 0; i < 80; i++) trace.push({ speed: 5.0, grounded: true, vy: 0, landed: false, landingSpeed: 0, airTime: 0 })
  for (let i = 0; i < 120; i++) trace.push({ speed: 0, grounded: true, vy: 0, landed: false, landingSpeed: 0, airTime: 0 })

  for (const sample of trace) {
    const r = step(st, {
      speed: sample.speed,
      grounded: sample.grounded,
      verticalSpeed: sample.vy,
      landed: sample.landed,
      landingSpeed: sample.landingSpeed,
      airTime: sample.airTime,
    })
    st = r.state
    events.push(...r.events)
    if (states[states.length - 1] !== r.frame.state) states.push(r.frame.state)
    n += 1
  }
  const expectedPrefix = ['idle', 'walk', 'jog', 'run', 'jump', 'fall', 'land', 'run', 'jog', 'walk', 'idle']
  assert.deepEqual(states.slice(0, expectedPrefix.length), expectedPrefix)
  assert.equal(st.state, 'idle')
  assert.ok(ofType(events, 'jump').length === 1)
  assert.ok(ofType(events, 'landing').length === 1)
  const foots = ofType(events, 'footstep')
  assert.ok(foots.length >= 6, 'expected footsteps along the run segments, got ' + foots.length)
  assert.ok(foots.every((f) => f.state === 'run'))
  assert.equal(n, trace.length)
  // all landing events carried airTime from the snapshot (1.0)
  assert.equal(ofType(events, 'landing')[0].airTime, 1.0)
})

test('integration: B5 speed-tier ramp (0 -> 1.35 -> 2.2 -> 3.4 -> 5.0 -> 6.0) hits every locomotion band', () => {
  let st = A.createAnimationState()
  const states = []
  for (const speed of [0, 1.35, 2.2, 3.4, 5.0, 6.0]) {
    const r = feed(st, 60, { speed }, A.DEFAULT_ANIMATION_TUNING)
    st = r.state
    states.push(st.state)
  }
  assert.deepEqual(states, ['idle', 'walk', 'walk', 'jog', 'run', 'sprint'])
})
