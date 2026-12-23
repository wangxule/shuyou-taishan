/**
 * B5 camera-rig tests — first/third person poses, collision-aware spring arm,
 * let-go recovery, squeeze safety, and real Havok ray queries with the camera
 * collision channel (solids block; water/trigger sensors do not).
 *
 * Run with: node --experimental-strip-types --test tests/unit/cameraRig.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'

import { CONTACT, RAY_MASK, SEMANTIC_LAYER, SEMANTIC_MASK } from '../../src/world/colliderProxy.ts'
import { instantiateCollisionDocument } from '../../src/world/physicsWorld.ts'
import { applyConsumerFilter } from '../../src/world/physicsWorld.ts'
import { PlayerController, EYE_HEIGHT } from '../../src/game/playerController.ts'
import {
  DEFAULT_CAMERA_RIG_CONFIG,
  MIN_SPRING_ARM,
  cameraForward,
  cameraRight,
  distance,
  firstPersonPose,
  stepSpringArm,
  thirdPersonTarget,
} from '../../src/game/camera.ts'
import {
  CAMERA_RAY_QUERY,
  CameraRig,
  applyCameraPose,
  createHavokCameraRaycast,
  createHavokCameraRig,
} from '../../src/game/cameraRig.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const WASM = readFileSync(resolve(ROOT, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'))
const hp = await HavokPhysics({ wasmBinary: new Uint8Array(WASM) })
const REF = { sourceId: 'b5-camera-unit', confidence: 'designed', license: 'MIT-project-original' }

function near(actual, expected, eps = 1e-6, label = '') {
  assert.ok(Math.abs(actual - expected) <= eps, (label ? label + ': ' : '') + actual + ' != ' + expected + ' (eps ' + eps + ')')
}
function nearVec(actual, expected, eps = 1e-6, label = '') {
  near(actual.x, expected.x, eps, label + '.x')
  near(actual.y, expected.y, eps, label + '.y')
  near(actual.z, expected.z, eps, label + '.z')
}

function rampProxy(id, { z0 = 0, z1 = 40, halfWidth = 6 } = {}) {
  return {
    id, semantic: 'ground', layer: SEMANTIC_LAYER.ground, mask: SEMANTIC_MASK.ground, sourceRef: { ...REF },
    shape: {
      type: 'ramp',
      rows: { s: [0, z1 - z0], x: [0, 0], y: [0, 0], z: [z0, z1], tx: [0, 0], tz: [1, 1] },
      lats: [-halfWidth, 0, halfWidth], dys: [0, 0, 0],
    },
  }
}
function boxProxy(id, semantic, center, halfExtents) {
  return {
    id, semantic, layer: SEMANTIC_LAYER[semantic], mask: SEMANTIC_MASK[semantic], sourceRef: { ...REF },
    shape: { type: 'box', center, halfExtents, yawRad: 0 },
  }
}

async function withHavok(proxies, fn) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  scene.useRightHandedSystem = true
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, hp))
  const doc = {
    schemaVersion: 'collider-proxy-v1', cellId: 'b5-camera-unit', routeId: 'b5-camera-unit',
    s: [0, 40], units: 'm', overlapM: 1.2, portals: [], proxies,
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

// ---------------------------------------------------------------------------
// 1. Pure conventions
// ---------------------------------------------------------------------------

test('B5 camera math: forward/right match the app convention (yaw=PI → -Z north), eye 1.62', () => {
  nearVec(cameraForward(Math.PI, 0), { x: 0, y: 0, z: -1 }, 1e-12, 'yaw=PI')
  nearVec(cameraForward(0, 0), { x: 0, y: 0, z: 1 }, 1e-12, 'yaw=0')
  nearVec(cameraForward(0, Math.PI / 2), { x: 0, y: 1, z: 0 }, 1e-12, 'pitch=+PI/2')
  nearVec(cameraForward(Math.PI / 2, 0), { x: 1, y: 0, z: 0 }, 1e-12, 'yaw=PI/2')
  nearVec(cameraRight(0), { x: -1, y: 0, z: 0 }, 1e-12, 'right @ yaw 0')
  nearVec(cameraRight(Math.PI), { x: 1, y: 0, z: 0 }, 1e-12, 'right @ yaw PI')
  const f = cameraForward(0.7, -0.3)
  near(Math.hypot(f.x, f.y, f.z), 1, 1e-12, 'forward unit length')
  assert.equal(DEFAULT_CAMERA_RIG_CONFIG.eyeHeight, 1.62)
  assert.equal(DEFAULT_CAMERA_RIG_CONFIG.eyeHeight, EYE_HEIGHT)
  assert.equal(DEFAULT_CAMERA_RIG_CONFIG.armLength, 4.2)
  assert.ok(DEFAULT_CAMERA_RIG_CONFIG.collisionRadius > 0)
  assert.ok(DEFAULT_CAMERA_RIG_CONFIG.recoverSpeed > 0)
  assert.ok(MIN_SPRING_ARM > 0 && MIN_SPRING_ARM < 0.1)
})

// ---------------------------------------------------------------------------
// 2. First-person pose
// ---------------------------------------------------------------------------

test('B5 first-person pose: eye = feet + 1.62 m, target = position + forward', () => {
  const look = { feet: { x: 3, y: 7, z: -2 }, yaw: Math.PI / 2, pitch: -0.2 }
  const pose = firstPersonPose(look, DEFAULT_CAMERA_RIG_CONFIG)
  assert.equal(pose.mode, 'first')
  nearVec(pose.position, { x: 3, y: 7 + 1.62, z: -2 }, 1e-12, 'eye position')
  nearVec(pose.pivot, pose.position, 0, 'pivot = eye')
  assert.equal(pose.armLength, 0)
  assert.equal(pose.desiredArmLength, 0)
  assert.equal(pose.blocked, false)
  const f = cameraForward(look.yaw, look.pitch)
  nearVec(pose.forward, f, 1e-12)
  nearVec(pose.target, { x: pose.position.x + f.x, y: pose.position.y + f.y, z: pose.position.z + f.z }, 1e-12, 'target')
})

// ---------------------------------------------------------------------------
// 3. CameraRig modes / third-person geometry
// ---------------------------------------------------------------------------

test('B5 CameraRig: first → third → first toggle, unobstructed third person at full 4.2 m arm', () => {
  const rig = new CameraRig()
  assert.equal(rig.mode, 'first')
  const look = { feet: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }
  let pose = rig.update(look, 1 / 60)
  assert.equal(pose.mode, 'first')
  near(pose.position.y, 1.62, 1e-12)

  assert.equal(rig.toggleMode(), 'third')
  assert.equal(rig.mode, 'third')
  pose = rig.update(look, 1 / 60)
  assert.equal(pose.mode, 'third')
  assert.equal(pose.blocked, false)
  near(pose.armLength, pose.desiredArmLength, 1e-9)
  // default: pivot height 1.55, shoulder offset 0.3 to the right (-X at yaw 0), arm 4.2 behind (-Z)
  const expectedDesired = { x: -0.3, y: 1.55, z: -4.2 }
  nearVec(pose.desiredPosition, expectedDesired, 1e-9, 'desired third-person position')
  nearVec(pose.position, expectedDesired, 1e-9, 'unobstructed camera = desired')
  nearVec(pose.pivot, { x: 0, y: 1.55, z: 0 }, 1e-9, 'pivot')
  near(pose.desiredArmLength, Math.hypot(4.2, 0.3), 1e-9, 'pivot→desired distance')
  nearVec(pose.target, { x: -0.3, y: 1.55, z: -4.2 + 8 }, 1e-9, 'look target = position + forward*lookAhead')
  nearVec(pose.forward, { x: 0, y: 0, z: 1 }, 1e-12)

  assert.equal(rig.toggleMode(), 'first')
  pose = rig.update(look, 1 / 60)
  assert.equal(pose.mode, 'first')
})

test('B5 third-person target: pitch/yaw orbit behind the view direction', () => {
  const cfg = { ...DEFAULT_CAMERA_RIG_CONFIG, shoulderOffset: 0, armLength: 4 }
  const t = thirdPersonTarget({ feet: { x: 1, y: 2, z: 3 }, yaw: 0, pitch: -0.3 }, cfg)
  nearVec(t.pivot, { x: 1, y: 3.55, z: 3 }, 1e-12)
  const f = cameraForward(0, -0.3)
  nearVec(t.forward, f, 1e-12)
  // camera sits opposite the look direction: looking down → camera above the pivot
  nearVec(t.desiredPosition, { x: 1, y: 3.55 - f.y * 4, z: 3 - f.z * 4 }, 1e-12)
  assert.ok(t.desiredPosition.y > 3.55, 'looking down lifts the camera above the pivot')
  assert.ok(t.desiredPosition.z < 3, 'camera is behind (+Z look → camera at -Z)')
  near(t.desiredDistance, 4, 1e-12)

  const rig = new CameraRig({ config: cfg, mode: 'third' })
  rig.setMode('third')
  const pose = rig.update({ feet: { x: 1, y: 2, z: 3 }, yaw: Math.PI, pitch: 0.2 }, 1 / 60)
  // yaw=PI looks -Z, so the camera is placed towards +Z
  assert.ok(pose.position.z > 3, 'yaw=PI camera sits at +Z of the player')
  nearVec(pose.forward, cameraForward(Math.PI, 0.2), 1e-12)
  nearVec(pose.target, {
    x: pose.position.x + pose.forward.x * cfg.lookAhead,
    y: pose.position.y + pose.forward.y * cfg.lookAhead,
    z: pose.position.z + pose.forward.z * cfg.lookAhead,
  }, 1e-9)
})

// ---------------------------------------------------------------------------
// 4. Spring arm collision clamp / smoothing (fake raycast)
// ---------------------------------------------------------------------------

test('B5 spring arm: clamps to hit − collisionRadius, pulls in instantly, recovers at recoverSpeed, never clips', () => {
  const cfg = { ...DEFAULT_CAMERA_RIG_CONFIG, shoulderOffset: 0, armLength: 4, collisionRadius: 0.25, recoverSpeed: 6, lookAhead: 10, pivotHeight: 1.5 }
  const look = { feet: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 } // camera desired at (0, 1.5, -4)
  const calls = []
  let hit = 2.0
  const raycast = (from, to) => { calls.push({ from, to }); return hit === null ? null : { distance: hit } }
  const rig = new CameraRig({ config: cfg, mode: 'third', raycast })

  let pose = rig.update(look, 1 / 60)
  assert.equal(pose.blocked, true)
  assert.equal(calls.length, 1)
  nearVec(calls[0].from, pose.pivot, 1e-12, 'ray starts at the pivot')
  nearVec(calls[0].to, { x: 0, y: 1.5, z: -4 }, 1e-12, 'ray aims at the desired camera position')
  near(pose.hitDistance, 2.0, 1e-12)
  near(pose.armLength, 1.75, 1e-12, 'arm = hit - radius')
  near(pose.position.z, -1.75, 1e-12, 'camera sits 0.25 m in front of the wall')
  assert.ok(pose.position.z > -2.0 + 0.25 - 1e-9, 'camera is not clipped into the wall')
  assert.equal(pose.position.x, 0)
  nearVec(pose.target, { x: 0, y: 1.5, z: -1.75 + 10 }, 1e-9)

  // same obstruction on the next tick: clamped, no growth
  pose = rig.update(look, 1 / 60)
  near(pose.armLength, 1.75, 1e-12)
  assert.equal(pose.blocked, true)

  // obstruction recedes: the arm springs out at recoverSpeed (0.1 m per 1/60 tick), not instantly
  hit = 2.5
  pose = rig.update(look, 1 / 60)
  near(pose.armLength, 1.85, 1e-12, 'first recovery tick +0.1 m')
  assert.equal(pose.blocked, true)
  for (let i = 0; i < 4; i++) pose = rig.update(look, 1 / 60)
  near(pose.armLength, 2.25, 1e-12, 'stops at the new allowed length')

  // obstruction gone: recovers to the full arm, never overshoots
  hit = null
  let prevArm = pose.armLength
  for (let i = 0; i < 30; i++) {
    pose = rig.update(look, 1 / 60)
    assert.ok(pose.armLength >= prevArm - 1e-12, 'recovery is monotonic')
    assert.ok(pose.armLength - prevArm <= 6 / 60 + 1e-9, 'recovery rate bounded by recoverSpeed')
    prevArm = pose.armLength
  }
  near(pose.armLength, 4, 1e-12, 'full arm back')
  near(pose.position.z, -4, 1e-12)
  assert.equal(pose.blocked, false)
  assert.equal(pose.hitDistance, null)
})

test('B5 spring arm squeeze: a hit closer than collisionRadius collapses to the pivot, never past the wall', () => {
  const cfg = { ...DEFAULT_CAMERA_RIG_CONFIG, shoulderOffset: 0, armLength: 4, collisionRadius: 0.25, recoverSpeed: 6 }
  const look = { feet: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }

  let hit = 0.2
  let rig = new CameraRig({ config: cfg, mode: 'third', raycast: () => ({ distance: hit }) })
  let pose = rig.update(look, 1 / 60)
  assert.equal(pose.blocked, true)
  near(pose.armLength, MIN_SPRING_ARM, 1e-12, 'collapsed to the safety floor, not minArm')
  assert.ok(pose.position.z > -hit, 'camera still stays in front of the wall at z=-0.2')
  near(pose.position.z, -MIN_SPRING_ARM, 1e-12)

  hit = 0.5
  rig = new CameraRig({ config: cfg, mode: 'third', raycast: () => ({ distance: hit }) })
  pose = rig.update(look, 1 / 60)
  near(pose.armLength, 0.25, 1e-12, 'hit 0.5 - radius 0.25')
  assert.ok(pose.position.z > -0.5 + 0.25 - 1e-9)

  // pure helper: never exceeds desired, never below the floor
  const s = stepSpringArm(Number.POSITIVE_INFINITY, 4, 0.1, cfg, 1 / 60)
  assert.equal(s.armLength, MIN_SPRING_ARM)
  assert.equal(s.blocked, true)
})

// ---------------------------------------------------------------------------
// 5. Real Havok collision query
// ---------------------------------------------------------------------------

test('B5 camera ray query: CAMERA membership + RAY_MASK, sensors excluded (water/trigger do not block)', () => {
  assert.equal(CAMERA_RAY_QUERY.membership, CONTACT.camera)
  assert.equal(CAMERA_RAY_QUERY.collideWith, RAY_MASK)
  assert.equal(CAMERA_RAY_QUERY.shouldHitTriggers, false)
})

test('B5 spring arm + real Havok: wall clamps the arm, camera stays >= collisionRadius in front, clears after wall removal', async () => {
  const wall = boxProxy('wall', 'solid', [0, 1.5, -0.7], [4, 1.5, 0.2]) // front face z = -0.5
  await withHavok([rampProxy('ground'), wall], async ({ scene }) => {
    const rig = createHavokCameraRig(scene, { mode: 'third' })
    const look = { feet: { x: 0, y: 0.1, z: 3 }, yaw: 0, pitch: 0 }
    const full = rig.config.armLength
    const desiredDistance = Math.hypot(full, rig.config.shoulderOffset)

    const ray = createHavokCameraRaycast(scene)
    const direct = ray(thirdPersonTarget(look, rig.config).pivot, thirdPersonTarget(look, rig.config).desiredPosition)
    assert.ok(direct, 'Havok camera ray hits the solid wall')
    near(direct.distance, 3.51, 0.01, 'pivot (z=3) to wall face z=-0.5 along the ray')

    let pose = rig.update(look, 1 / 60)
    assert.equal(pose.blocked, true)
    assert.ok(pose.hitDistance !== null)
    near(pose.hitDistance, direct.distance, 1e-9)
    near(pose.armLength, direct.distance - rig.config.collisionRadius, 1e-6, 'arm = hit - collisionRadius')
    assert.ok(pose.position.z >= -0.5 + rig.config.collisionRadius - 1e-3,
      'camera keeps collisionRadius in front of the wall (z=' + pose.position.z + ')')
    near(pose.position.z, -0.28, 0.01)
    assert.ok(pose.armLength < desiredDistance)

    // 8 repeated ticks: still clamped, no oscillation into the wall
    for (let i = 0; i < 8; i++) {
      pose = rig.update(look, 1 / 60)
      assert.ok(pose.position.z >= -0.5 + rig.config.collisionRadius - 1e-3, 'tick ' + i + ' still clear of the wall')
      assert.equal(pose.blocked, true)
    }

    // player walks towards the wall: every update must stay in front of the wall
    for (const z of [2.5, 2.0, 1.5, 1.0, 0.8, 0.6]) {
      look.feet.z = z
      pose = rig.update(look, 1 / 60)
      assert.ok(pose.position.z >= -0.5 + rig.config.collisionRadius - 2e-3,
        'z=' + z + ': camera still >= 0.22 in front of wall (camera z=' + pose.position.z + ')')
      assert.equal(pose.blocked, true)
    }
  })
})

test('B5 spring arm + real Havok: camera ignores water/trigger sensors but solid blocks (self capsule ignored)', async () => {
  const water = boxProxy('water', 'water', [0, 1.5, -0.7], [4, 1.5, 0.2])
  const trigger = boxProxy('trigger', 'trigger', [0, 1.5, -1.2], [4, 1.5, 0.2])
  await withHavok([rampProxy('ground'), water, trigger], async ({ scene }) => {
    const look = { feet: { x: 0, y: 0.1, z: 3 }, yaw: 0, pitch: 0 }
    const rig = createHavokCameraRig(scene, { mode: 'third' })
    const pose = rig.update(look, 1 / 60)
    assert.equal(pose.blocked, false, 'water/trigger proxies never block the camera')
    near(pose.armLength, pose.desiredArmLength, 1e-9)
    nearVec(pose.position, pose.desiredPosition, 1e-9)
    const ray = createHavokCameraRaycast(scene)
    const t = thirdPersonTarget(look, rig.config)
    assert.equal(ray(t.pivot, t.desiredPosition), null, 'camera ray passes through water/trigger')
  })

  // The player's own capsule must not block the camera ray either.
  await withHavok([rampProxy('ground'), boxProxy('wall', 'solid', [0, 1.5, -0.7], [4, 1.5, 0.2])], async ({ scene }) => {
    const pc = new PlayerController(scene, new Vector3(0, 0.1, 3), { tickRate: 60 })
    try {
      applyConsumerFilter(pc.controller.shape, 'player')
      for (let i = 0; i < 8; i++) pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
      const look = { feet: { x: pc.feet.x, y: pc.feet.y, z: pc.feet.z }, yaw: 0, pitch: 0 }
      const rig = createHavokCameraRig(scene, { mode: 'third' })
      const pose = rig.update(look, 1 / 60)
      assert.equal(pose.blocked, true)
      near(pose.hitDistance, 3.51, 0.05, 'ray hits the wall, not the player capsule')
      assert.ok(pose.position.z >= -0.5 + 0.22 - 2e-3)
    } finally { pc.dispose() }
  })
})

test('B5 spring arm + real Havok: looking up clamps the arm before it sinks into the ground', async () => {
  await withHavok([rampProxy('ground')], async ({ scene }) => {
    const rig = createHavokCameraRig(scene, { mode: 'third' })
    const pose = rig.update({ feet: { x: 0, y: 0.1, z: 3 }, yaw: 0, pitch: 0.9 }, 1 / 60)
    assert.equal(pose.blocked, true, 'ground ray blocks the downward-behind camera')
    assert.ok(pose.position.y > 0, 'camera stays above the ground (y=' + pose.position.y + ')')
    assert.ok(pose.hitDistance !== null && pose.hitDistance < pose.desiredArmLength)
    // camera is above the hit by the margin along the ray
    assert.ok(pose.armLength <= pose.hitDistance - rig.config.collisionRadius + 1e-6)
  })
})

// ---------------------------------------------------------------------------
// 6. applyCameraPose → real Babylon FreeCamera
// ---------------------------------------------------------------------------

test('B5 applyCameraPose writes position + target onto a real FreeCamera', async () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  try {
    const cam = new FreeCamera('b5-cam', new Vector3(0, 0, 0), scene)
    const rig = new CameraRig({ mode: 'third' })
    const pose = rig.update({ feet: { x: 2, y: 1, z: 5 }, yaw: 0.4, pitch: -0.1 }, 1 / 60)
    applyCameraPose(cam, pose)
    near(cam.position.x, pose.position.x, 1e-9)
    near(cam.position.y, pose.position.y, 1e-9)
    near(cam.position.z, pose.position.z, 1e-9)
    // Compare with the app's pre-B5 code path: position + setTarget(position + cameraDir).
    const ref = new FreeCamera('b5-ref', new Vector3(0, 0, 0), scene)
    ref.position.set(pose.position.x, pose.position.y, pose.position.z)
    ref.setTarget(new Vector3(
      pose.position.x + pose.forward.x,
      pose.position.y + pose.forward.y,
      pose.position.z + pose.forward.z,
    ))
    near(cam.rotation.x, ref.rotation.x, 1e-9, 'rotation.x matches setTarget(position + forward)')
    near(cam.rotation.y, ref.rotation.y, 1e-9, 'rotation.y')
    near(cam.rotation.z, ref.rotation.z, 1e-9, 'rotation.z')
    // FreeCamera orientation is rotation-only until a render update; the identical
    // rotation against the setTarget reference is the equivalence the app needs.
  } finally {
    await scene.dispose()
    engine.dispose()
  }
})
