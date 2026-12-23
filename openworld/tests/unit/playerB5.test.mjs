/**
 * B5 player-controller tests — speed tiers, continuous acceleration, coyote time,
 * jump buffer, landing telemetry, and 30/60/120 Hz fixed-tick consistency.
 *
 * Real Havok via NullEngine in Node (same wasm build as the app), a flat ground ramp
 * and a raised ledge. No browser, no rendering. Run with:
 *   node --experimental-strip-types --test tests/unit/playerB5.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'

import { SEMANTIC_LAYER, SEMANTIC_MASK } from '../../src/world/colliderProxy.ts'
import { instantiateCollisionDocument } from '../../src/world/physicsWorld.ts'
import {
  EYE_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_TUNING,
  SPEED_TIERS,
  SPEED_TIER_ORDER,
  PlayerController,
} from '../../src/game/playerController.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const WASM = readFileSync(resolve(ROOT, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'))
const hp = await HavokPhysics({ wasmBinary: new Uint8Array(WASM) })
const REF = { sourceId: 'b5-player-unit', confidence: 'designed', license: 'MIT-project-original' }

// ---------------------------------------------------------------------------
// Fixtures / helpers
// ---------------------------------------------------------------------------

/** Ground (or raised) ramp strip along +Z; rows z0..z1 at height y0..y1. */
function rampProxy(id, { z0 = 0, z1 = 80, y0 = 0, y1 = 0, halfWidth = 5, crown = 0 } = {}) {
  return {
    id,
    semantic: 'ground',
    layer: SEMANTIC_LAYER.ground,
    mask: SEMANTIC_MASK.ground,
    sourceRef: { ...REF },
    shape: {
      type: 'ramp',
      rows: { s: [0, z1 - z0], x: [0, 0], y: [y0, y1], z: [z0, z1], tx: [0, 0], tz: [1, 1] },
      lats: [-halfWidth, 0, halfWidth],
      dys: [0, crown, 0],
    },
  }
}

async function withWorld(proxies, fn) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  scene.useRightHandedSystem = true
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, hp))
  const doc = {
    schemaVersion: 'collider-proxy-v1', cellId: 'b5-player-unit', routeId: 'b5-player-unit',
    s: [0, 80], units: 'm', overlapM: 1.2, portals: [], proxies,
  }
  const instance = instantiateCollisionDocument(scene, doc)
  try {
    await fn({ scene, instance })
  } finally {
    try { instance.dispose() } catch { /* ignore */ }
    await scene.dispose()
    engine.dispose()
  }
}

const IDLE = { forward: 0, strafe: 0, run: false, jump: false, yaw: 0 }
const flatWorld = () => [rampProxy('ground', { z1: 80 })]

function settle(pc, ticks = 12) {
  let s = pc.snapshot(0, 0)
  for (let i = 0; i < ticks; i++) s = pc.step({ ...IDLE })
  return s
}

function walk(scene, { tickRate = 60, feet = [0, 0.1, 2], options = {} } = {}) {
  return new PlayerController(scene, new Vector3(feet[0], feet[1], feet[2]), { tickRate, ...options })
}

/** Spawn on the raised ledge (top y=2, z 1..5) above a flat ground strip. */
const LEDGE_WORLD = [
  rampProxy('ground', { z1: 80, halfWidth: 6 }),
  rampProxy('ledge', { z0: 1, z1: 5, y0: 2, y1: 2, halfWidth: 3 }),
]

// ---------------------------------------------------------------------------
// 1. Constants: the five B5 speed tiers and body dimensions
// ---------------------------------------------------------------------------

test('B5 constants: five ordered speed tiers 1.35 / 2.2 / 3.4 / 5.0 / 6.0 m/s + body dims', () => {
  assert.deepEqual([...SPEED_TIER_ORDER], ['walk', 'brisk', 'jog', 'run', 'sprint'])
  assert.deepEqual(SPEED_TIER_ORDER.map((t) => SPEED_TIERS[t]), [1.35, 2.2, 3.4, 5.0, 6.0])
  for (let i = 1; i < SPEED_TIER_ORDER.length; i++) {
    assert.ok(SPEED_TIERS[SPEED_TIER_ORDER[i]] > SPEED_TIERS[SPEED_TIER_ORDER[i - 1]], 'tiers ascend')
  }
  assert.equal(EYE_HEIGHT, 1.62)
  assert.equal(PLAYER_RADIUS, 0.32)
  assert.equal(PLAYER_HEIGHT, 1.72)
  assert.ok(PLAYER_TUNING.coyoteTime > 0, 'coyote window is configured')
  assert.ok(PLAYER_TUNING.jumpBufferTime > 0, 'jump buffer is configured')
  assert.ok(PLAYER_TUNING.groundAcceleration > 0 && PLAYER_TUNING.groundDeceleration > 0)
  assert.ok(PLAYER_TUNING.groundAcceleration < PLAYER_TUNING.groundDeceleration)
})

// ---------------------------------------------------------------------------
// 2. Tier mode: steady speed per tier, no overshoot
// ---------------------------------------------------------------------------

test('B5 tiers: each tier converges to its exact steady speed with no overshoot', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    for (const tier of SPEED_TIER_ORDER) {
      const pc = walk(scene, { tickRate: 60 })
      try {
        let s = settle(pc, 12)
        assert.equal(s.grounded, true)
        let maxSpeed = 0
        for (let i = 0; i < 180; i++) {
          s = pc.step({ ...IDLE, forward: 1, speedTier: tier })
          maxSpeed = Math.max(maxSpeed, s.speed)
        }
        const target = SPEED_TIERS[tier]
        assert.ok(Math.abs(s.speed - target) < 0.005, tier + ': steady speed ' + s.speed + ' ~ ' + target)
        assert.ok(Math.abs(s.vz - target) < 1e-6, tier + ': vz ' + s.vz)
        assert.ok(Math.abs(s.vx) < 1e-6, tier + ': no lateral drift')
        assert.equal(s.speedTier, tier)
        assert.equal(s.grounded, true)
        assert.ok(maxSpeed <= target + 1e-6, tier + ': no overshoot (max ' + maxSpeed + ')')
      } finally { pc.dispose() }
    }
  })
})

// ---------------------------------------------------------------------------
// 3. Continuous acceleration / deceleration (no instant speed snap)
// ---------------------------------------------------------------------------

test('B5 continuous accel/decel: multi-tick ramps, bounded per-tick delta, exact stop distance', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    const pc = walk(scene, { tickRate: 60 })
    const dt = 1 / 60
    try {
      let s = settle(pc, 12)
      const accelSpeeds = []
      for (let i = 0; i < 60; i++) {
        s = pc.step({ ...IDLE, forward: 1, speedTier: 'jog' })
        accelSpeeds.push(s.speed)
      }
      assert.ok(accelSpeeds[0] < 0.3, 'first tick is a partial speed step, not an instant 3.4 m/s (got ' + accelSpeeds[0] + ')')
      assert.ok(accelSpeeds[0] > 0.05)
      for (let i = 1; i < accelSpeeds.length; i++) {
        assert.ok(accelSpeeds[i] >= accelSpeeds[i - 1] - 1e-9, 'speed is monotonic while accelerating')
        assert.ok(accelSpeeds[i] - accelSpeeds[i - 1] <= PLAYER_TUNING.groundAcceleration * dt + 1e-6, 'accel delta is rate-bounded at tick ' + i)
      }
      assert.ok(Math.abs(s.speed - 3.4) < 1e-6, 'jog steady speed reached')

      // Release: decelerate continuously at groundDeceleration over several ticks.
      const zRelease = s.z
      const decelSpeeds = []
      for (let i = 0; i < 30; i++) {
        s = pc.step({ ...IDLE, speedTier: 'jog' })
        decelSpeeds.push(s.speed)
        if (s.speed === 0 && i > 0) break
      }
      assert.ok(decelSpeeds.length >= 5, 'deceleration spans several ticks (got ' + decelSpeeds.length + ')')
      assert.ok(decelSpeeds[0] < 3.4 - 0.1, 'not an instant stop')
      for (let i = 1; i < decelSpeeds.length; i++) {
        assert.ok(decelSpeeds[i] <= decelSpeeds[i - 1] + 1e-9, 'speed is monotonic while decelerating')
        assert.ok(decelSpeeds[i - 1] - decelSpeeds[i] <= PLAYER_TUNING.groundDeceleration * dt + 1e-6, 'decel delta is rate-bounded')
      }
      assert.equal(s.speed, 0, 'fully stopped')
      const stopDistance = s.z - zRelease
      const analytic = (3.4 * 3.4) / (2 * PLAYER_TUNING.groundDeceleration)
      assert.ok(Math.abs(stopDistance - analytic) < 0.005, 'stop distance ' + stopDistance + ' ~ v^2/(2a)=' + analytic)
    } finally { pc.dispose() }
  })
})

// ---------------------------------------------------------------------------
// 4. Tier switch while moving: continuous ramp up and down
// ---------------------------------------------------------------------------

test('B5 tier switch: walk → sprint accelerates and sprint → walk decelerates continuously', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    const pc = walk(scene, { tickRate: 60 })
    const dt = 1 / 60
    try {
      let s = settle(pc, 12)
      for (let i = 0; i < 120; i++) s = pc.step({ ...IDLE, forward: 1, speedTier: 'walk' })
      assert.ok(Math.abs(s.speed - 1.35) < 0.005)

      let prev = s.speed
      let maxUp = 0
      for (let i = 0; i < 40; i++) {
        s = pc.step({ ...IDLE, forward: 1, speedTier: 'sprint' })
        maxUp = Math.max(maxUp, s.speed - prev)
        assert.ok(s.speed >= prev - 1e-9, 'walk→sprint never dips')
        prev = s.speed
      }
      assert.ok(maxUp <= PLAYER_TUNING.groundAcceleration * dt + 1e-6, 'walk→sprint ramp bounded by groundAcceleration')
      assert.ok(maxUp > 0.05, 'walk→sprint is a multi-tick ramp')
      assert.ok(Math.abs(s.speed - 6.0) < 0.005, 'sprint steady speed reached')

      prev = s.speed
      let maxDown = 0
      for (let i = 0; i < 40; i++) {
        s = pc.step({ ...IDLE, forward: 1, speedTier: 'walk' })
        maxDown = Math.max(maxDown, prev - s.speed)
        assert.ok(s.speed <= prev + 1e-9, 'sprint→walk never rises')
        prev = s.speed
      }
      assert.ok(maxDown <= PLAYER_TUNING.groundDeceleration * dt + 1e-6, 'sprint→walk ramp bounded by groundDeceleration')
      assert.ok(maxDown > 0.05, 'sprint→walk is a multi-tick ramp')
      assert.ok(Math.abs(s.speed - 1.35) < 0.005, 'walk steady speed reached again')
    } finally { pc.dispose() }
  })
})

// ---------------------------------------------------------------------------
// 5. Legacy two-speed compatibility for callers that pass no speedTier
// ---------------------------------------------------------------------------

test('B5 legacy compatibility: no speedTier keeps run ? 5.0 : 2.3 m/s (route-walk path untouched)', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    for (const [run, want] of [[false, 2.3], [true, 5.0]]) {
      const pc = walk(scene, { tickRate: 60 })
      try {
        let s = settle(pc, 12)
        const first = (s = pc.step({ ...IDLE, forward: 1, run }))
        // pre-B5 semi-implicit path: first tick velocity = 26 * dt = 0.4333 m/s
        assert.ok(Math.abs(first.speed - 26 / 60) < 0.01, 'legacy first-tick ramp unchanged (' + first.speed + ')')
        for (let i = 0; i < 150; i++) s = pc.step({ ...IDLE, forward: 1, run })
        assert.ok(Math.abs(s.speed - want) < 0.005, 'legacy speed ' + s.speed + ' ~ ' + want)
        assert.equal(s.speedTier, null)
      } finally { pc.dispose() }
    }
  })
})

// ---------------------------------------------------------------------------
// 6. Coyote time (leaving a ledge, jump within window vs after expiry)
// ---------------------------------------------------------------------------

function runLedgeCoyote(scene, pressAfterLeave, tickRate = 60) {
  const pc = new PlayerController(scene, new Vector3(0, 2.1, 2.2), { tickRate })
  try {
    let s = settle(pc, 20)
    assert.equal(s.grounded, true, 'settled on the raised ledge')
    let leaveTick = -1
    let pressed = false
    let pressedTick = -1
    let jumpVy = 0
    let jumped = false
    let landedTick = -1
    for (let i = 0; i < 600; i++) {
      const before = s
      const jump = leaveTick >= 0 && !pressed && i === leaveTick + pressAfterLeave
      if (jump) pressed = true
      s = pc.step({ ...IDLE, forward: 1, yaw: 0, speedTier: 'walk', jump })
      if (before.grounded && !s.grounded && leaveTick < 0) leaveTick = i
      if (jump) {
        pressedTick = i
        jumpVy = s.vy
        jumped = s.jumpCount > 0 && s.vy > 1
      }
      if (s.landed) { landedTick = i; break }
      if (leaveTick >= 0 && pressed && i > leaveTick + 2 && s.jumpCount > 0 && s.grounded && s.landed === false && i > pressedTick + 5) break
    }
    return { leaveTick, pressedTick, jumped, jumpVy, landedTick, jumpCount: s.jumpCount, snapshot: s }
  } finally { pc.dispose() }
}

test('B5 coyote time: jump fires within the window after walking off a ledge, not after expiry', async () => {
  await withWorld(LEDGE_WORLD, async ({ scene }) => {
    const early = runLedgeCoyote(scene, 2)
    assert.ok(early.leaveTick > 0, 'walked off the ledge')
    assert.equal(early.jumped, true, 'jump within 2 ticks of leaving the ledge fires')
    assert.ok(early.jumpVy > 4.5, 'coyote jump launches upward (vy=' + early.jumpVy + ')')
    assert.equal(early.jumpCount, 1)
    assert.ok(early.landedTick > early.pressedTick, 'coyote jump later lands')
    assert.ok(early.snapshot.grounded, 'grounded after the coyote jump landing')

    const late = runLedgeCoyote(scene, 20) // 20 ticks = 0.333 s > 0.12 s coyote window
    assert.ok(late.leaveTick > 0)
    assert.equal(late.jumped, false, 'jump after the coyote window does not fire')
    assert.ok(late.jumpVy < 0, 'still falling after the expired coyote press (vy=' + late.jumpVy + ')')
    assert.equal(late.jumpCount, 0)
    assert.ok(late.snapshot.grounded, 'lands normally after the expired press')
  })
})

test('B5 coyote time: window is time-based at 30 Hz and 120 Hz too', async () => {
  await withWorld(LEDGE_WORLD, async ({ scene }) => {
    for (const rate of [30, 120]) {
      const within = runLedgeCoyote(scene, 1, rate)
      assert.equal(within.jumped, true, rate + ' Hz: coyote jump fires 1 tick after leaving the ledge')
      assert.ok(within.jumpVy > 4.5)
      const lateTicks = Math.ceil((PLAYER_TUNING.coyoteTime + 0.1) * rate)
      const late = runLedgeCoyote(scene, lateTicks, rate)
      assert.equal(late.jumped, false, rate + ' Hz: press after ' + lateTicks + ' ticks (beyond the window) does not jump')
      assert.equal(late.jumpCount, 0)
    }
  })
})

// ---------------------------------------------------------------------------
// 7. Jump input buffer (press just before landing → jump on landing)
// ---------------------------------------------------------------------------

function runBuffer(scene, pressBelowY, tickRate = 60) {
  const pc = new PlayerController(scene, new Vector3(0, 1.5, 2), { tickRate })
  try {
    let s = pc.snapshot(0, 0)
    let pressed = false
    let pressTick = -1
    let landingTick = -1
    let jumpedOnLanding = false
    let landingSpeed = 0
    let landedVy = 0
    let landedGrounded = true
    for (let i = 0; i < 300; i++) {
      const jump = !pressed && s.vy < 0 && s.y < pressBelowY
      if (jump) { pressed = true; pressTick = i }
      s = pc.step({ ...IDLE, jump, yaw: 0, speedTier: 'walk' })
      if (s.landed && landingTick < 0) {
        landingTick = i
        landingSpeed = s.landingSpeed
        landedVy = s.vy
        landedGrounded = s.grounded
        jumpedOnLanding = s.jumpCount > 0 && s.vy > 4
        break
      }
    }
    return { pressTick, landingTick, jumpedOnLanding, landingSpeed, landedVy, landedGrounded, snapshot: s }
  } finally { pc.dispose() }
}

test('B5 jump input buffer: a press just before landing fires on the landing tick', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    const buffered = runBuffer(scene, 0.35)
    assert.ok(buffered.pressTick > 0, 'pressed jump while falling')
    assert.ok(buffered.landingTick > buffered.pressTick)
    assert.equal(buffered.jumpedOnLanding, true, 'buffered jump consumed on landing')
    assert.ok(buffered.landedVy > 4, 'landing tick leaves the ground upward (vy=' + buffered.landedVy + ')')
    assert.equal(buffered.landedGrounded, false)
    assert.equal(buffered.snapshot.jumpCount, 1)
    assert.equal(buffered.snapshot.jumpBufferRemaining, 0, 'buffer consumed')

    // Press too early (still ~1.1 m up): the 0.12 s buffer expires before landing.
    const early = runBuffer(scene, 1.3)
    assert.ok(early.pressTick > 0)
    assert.equal(early.jumpedOnLanding, false, 'an expired jump press does not fire')
    assert.equal(early.snapshot.jumpCount, 0)
    assert.equal(early.landedGrounded, true)
    assert.equal(early.snapshot.jumpBufferRemaining, 0)
  })
})

test('B5 jump input buffer: works at 30 Hz and 120 Hz', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    for (const rate of [30, 120]) {
      const buffered = runBuffer(scene, 0.35, rate)
      assert.equal(buffered.jumpedOnLanding, true, rate + ' Hz buffered jump fires on landing')
      assert.equal(buffered.snapshot.jumpCount, 1)
      const early = runBuffer(scene, 1.3, rate)
      assert.equal(early.jumpedOnLanding, false, rate + ' Hz expired buffer does not fire')
      assert.equal(early.snapshot.jumpCount, 0)
    }
  })
})

// ---------------------------------------------------------------------------
// 8. Landing telemetry + onLand callback
// ---------------------------------------------------------------------------

test('B5 landing: ledge drop reports landed/landingSpeed once, grounded stays, onLand fires', async () => {
  await withWorld(LEDGE_WORLD, async ({ scene }) => {
    const events = []
    const pc = new PlayerController(scene, new Vector3(0, 2.1, 2.2), {
      tickRate: 60,
      onLand: (e) => events.push(e),
    })
    try {
      let s = settle(pc, 20)
      assert.equal(s.grounded, true)
      let leaveTick = -1
      let landedTicks = []
      let landingSnapshot = null
      let after = null
      for (let i = 0; i < 500; i++) {
        s = pc.step({ ...IDLE, forward: 1, yaw: 0, speedTier: 'walk' })
        if (leaveTick < 0 && !s.grounded) leaveTick = i
        if (s.landed) {
          landedTicks.push(i)
          if (landingSnapshot === null) landingSnapshot = { ...s }
        } else if (landingSnapshot && after === null && i > landedTicks[0]) {
          after = { ...s }
          break
        }
      }
      assert.ok(leaveTick > 0, 'left the ledge')
      assert.equal(landedTicks.length, 1, 'exactly one landing tick for the drop')
      assert.ok(landingSnapshot.grounded, 'landing snapshot is grounded')
      assert.ok(landingSnapshot.landingSpeed > 5, 'landing speed reflects the ~2 m drop (got ' + landingSnapshot.landingSpeed + ')')
      assert.ok(Math.abs(landingSnapshot.landingSpeed - Math.sqrt(2 * 9.81 * 2.0)) < 1.0, 'landing speed ~ sqrt(2gh)')
      assert.equal(after.landed, false, 'landed is true for one tick only')
      assert.equal(after.grounded, true, 'stays grounded after landing')

      const real = events.filter((e) => e.speed > 1)
      assert.equal(real.length, 1, 'onLand fired once for the real landing')
      assert.ok(Math.abs(real[0].speed - landingSnapshot.landingSpeed) < 1e-9)
      assert.equal(real[0].bufferedJump, false)
      assert.equal(real[0].tick, landingSnapshot.tick)
      assert.ok(real[0].airTime > 0.5, 'airTime recorded (' + real[0].airTime + ')')
    } finally { pc.dispose() }
  })
})

// ---------------------------------------------------------------------------
// 9. 30 / 60 / 120 Hz: same time-indexed input trajectory → same state within tolerance
// ---------------------------------------------------------------------------

test('B5 fixed tick 30/60/120 Hz: same time-indexed input path gives same position, jump height and landing time', async () => {
  const T_MOVE = 0.5
  const T_JUMP = 1.5
  const T_STOP = 3.0
  const T_END = 4.0
  const dtOf = (rate) => 1 / rate
  const intentAt = (t0) => ({
    forward: t0 >= T_MOVE - 1e-9 && t0 < T_STOP - 1e-9 ? 1 : 0,
    strafe: 0,
    run: false,
    jump: Math.abs(t0 - T_JUMP) < 1e-9,
    yaw: 0,
    speedTier: 'jog',
  })

  await withWorld(flatWorld(), async ({ scene }) => {
    const out = {}
    for (const rate of [30, 60, 120]) {
      const dt = dtOf(rate)
      const pc = new PlayerController(scene, new Vector3(0, 0.1, 2), { tickRate: rate })
      try {
        const s0 = pc.snapshot(0, 0)
        assert.equal(pc.engineStep, dt)
        let s = s0
        let maxY = s.y
        let maxSpeed = 0
        let landedT = null
        let at1 = null
        let atStop = null
        let landingSpeed = 0
        const n = Math.round(T_END * rate)
        for (let i = 1; i <= n; i++) {
          const t0 = (i - 1) * dt
          s = pc.step(intentAt(t0))
          const tEnd = i * dt
          maxY = Math.max(maxY, s.y)
          maxSpeed = Math.max(maxSpeed, s.speed)
          if (s.landed) { landedT = tEnd; landingSpeed = s.landingSpeed }
          if (Math.abs(tEnd - 1.0) < 1e-9) at1 = { z: s.z, y: s.y, speed: s.speed }
          if (Math.abs(tEnd - T_STOP) < 1e-9) atStop = { z: s.z, y: s.y, speed: s.speed }
        }
        out[rate] = {
          dt, at1, atStop, endZ: s.z, endY: s.y, endSpeed: s.speed,
          jumpH: maxY - s0.y, landedT, maxSpeed, jumpCount: s.jumpCount, landingSpeed,
        }
        assert.equal(s.jumpCount, 1)
        assert.equal(s.speed, 0, rate + ' Hz: fully stopped at ' + T_END + ' s')
        assert.equal(s.grounded, true, rate + ' Hz: grounded at ' + T_END + ' s')
        assert.equal(s.jumpBufferRemaining, 0)
        assert.equal(s.landed, false)
        assert.ok(landedT !== null, rate + ' Hz: landed after the jump')
      } finally { pc.dispose() }
    }

    const base = out[60]
    for (const rate of [30, 120]) {
      const r = out[rate]
      assert.ok(Math.abs(r.at1.z - base.at1.z) < 1e-6, rate + ' vs 60 Hz: position at t=1.0 s differs by ' + Math.abs(r.at1.z - base.at1.z))
      assert.ok(Math.abs(r.at1.speed - base.at1.speed) < 1e-6)
      assert.ok(Math.abs(r.atStop.z - base.atStop.z) < 1e-6, rate + ' vs 60 Hz: position at t=3.0 s differs by ' + Math.abs(r.atStop.z - base.atStop.z))
      assert.ok(Math.abs(r.endZ - base.endZ) < 1e-6, rate + ' vs 60 Hz: final stopped position differs by ' + Math.abs(r.endZ - base.endZ))
      assert.ok(Math.abs(r.jumpH - base.jumpH) < 1e-3, rate + ' vs 60 Hz: jump height differs by ' + Math.abs(r.jumpH - base.jumpH))
      assert.ok(Math.abs(r.landedT - base.landedT) <= 1 / 30 + 1e-9, rate + ' vs 60 Hz: landing time differs by ' + Math.abs(r.landedT - base.landedT) + ' (<= one 30 Hz tick)')
      assert.ok(Math.abs(r.maxSpeed - base.maxSpeed) < 1e-6)
      assert.ok(Math.abs(r.endY - base.endY) < 0.06, rate + ' vs 60 Hz: settled height differs by ' + Math.abs(r.endY - base.endY))
      // Landing is detected on the first supported tick, so the recorded impact speed is
      // quantised by one tick of gravity (g/30 = 0.327 m/s at the coarsest rate).
      assert.ok(Math.abs(r.landingSpeed - base.landingSpeed) < PLAYER_TUNING.gravity / 30 + 0.05, rate + ' vs 60 Hz: landing speed differs by ' + Math.abs(r.landingSpeed - base.landingSpeed))
    }
    // The jump apex matches analytically: v0^2 / 2g = 5.2^2 / (2*9.81) = 1.378 m.
    const analytic = (PLAYER_TUNING.jumpSpeed * PLAYER_TUNING.jumpSpeed) / (2 * PLAYER_TUNING.gravity)
    for (const rate of [30, 60, 120]) {
      assert.ok(Math.abs(out[rate].jumpH - analytic) < 1e-3, rate + ' Hz jump height ' + out[rate].jumpH + ' ~ analytic ' + analytic)
    }
  })
})

// ---------------------------------------------------------------------------
// 10. Tunables: tier speeds / accelerations can be overridden per controller
// ---------------------------------------------------------------------------

test('B5 tunable: constructor speedTiers + tuning overrides change the tier model', async () => {
  await withWorld(flatWorld(), async ({ scene }) => {
    const pc = new PlayerController(scene, new Vector3(0, 0.1, 2), {
      tickRate: 60,
      speedTiers: { walk: 2.0 },
      tuning: { groundAcceleration: 9, groundDeceleration: 12 },
    })
    try {
      let s = settle(pc, 12)
      const speeds = []
      for (let i = 0; i < 90; i++) {
        s = pc.step({ ...IDLE, forward: 1, speedTier: 'walk' })
        speeds.push(s.speed)
      }
      assert.ok(Math.abs(s.speed - 2.0) < 0.005, 'overridden walk tier = 2.0 m/s (got ' + s.speed + ')')
      assert.ok(speeds[0] < 0.1, 'overridden groundAcceleration=9 → first tick ~0.075 m/s (got ' + speeds[0] + ')')
      for (let i = 1; i < speeds.length; i++) {
        assert.ok(speeds[i] - speeds[i - 1] <= 9 / 60 + 1e-6)
      }
      assert.throws(() => pc.step({ ...IDLE, forward: 1, speedTier: 'teleport' }), /unknown speed tier/)
    } finally { pc.dispose() }
  })
})
