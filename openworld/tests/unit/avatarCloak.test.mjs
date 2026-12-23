/**
 * 披风 / cloak unit tests (task-95 follow-up, 2026-12-20).
 *
 * Pure simulation only: node:test, no browser, no Babylon runtime import.
 *   node --experimental-strip-types --test tests/unit/avatarCloak.test.mjs
 *
 * Covers the old-site Cloak.ts port in src/game/avatarCloak.ts:
 *   layout (9x12, 176 tris, UV, tether), idle settle + wind sway,
 *   turn-in-place lateral swing + settle, run trail force, ballistic jump
 *   (airborne ground-clamp skip, lift, recovery), teleport/scale re-hang,
 *   torso capsule / front-plane diagnostics, reset, deterministic texture painter.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CLOAK_ANCHOR_BONE,
  CLOAK_COLS,
  CLOAK_DEFAULT_OPTIONS,
  CLOAK_POINT_COUNT,
  CLOAK_ROWS,
  CLOAK_TEXTURE_HEIGHT,
  CLOAK_TEXTURE_WIDTH,
  CLOAK_TRIANGLE_COUNT,
  CloakSimulation,
  buildCloakLayout,
  paintCloakTexture,
  resolveCloakOptions,
  restAnchorWorld,
} from '../../src/game/avatarCloak.ts'

const DT = 1 / 60
const PI = Math.PI
const near = (a, b, eps = 1e-5) => Math.abs(a - b) <= eps

function step(sim, opts = {}) {
  const dt = opts.dt === undefined ? DT : opts.dt
  const rootX = opts.rootX || 0
  const rootY = opts.rootY || 0
  const rootZ = opts.rootZ || 0
  const heading = opts.heading || 0
  const scale = opts.scale === undefined ? 1 : opts.scale
  const airborne = opts.airborne === true
  const speed = opts.speed || 0
  const anchorWorld = opts.anchorWorld || restAnchorWorld(sim.layout, rootX, rootY, rootZ, heading, scale)
  sim.update({ dt, rootX, rootY, rootZ, heading, anchorWorld, airborne, speed, scale })
  return sim.stats()
}

// ---------------------------------------------------------------------------
// Layout / constants
// ---------------------------------------------------------------------------

test('layout: 9x12 grid, 108 particles, 176 triangles, tether + rest layout', () => {
  assert.equal(CLOAK_COLS, 9)
  assert.equal(CLOAK_ROWS, 12)
  assert.equal(CLOAK_POINT_COUNT, 108)
  assert.equal(CLOAK_TRIANGLE_COUNT, 176)
  assert.equal(CLOAK_ANCHOR_BONE, 'Bip01 Spine2')
  assert.equal(CLOAK_TEXTURE_WIDTH, 512)
  assert.equal(CLOAK_TEXTURE_HEIGHT, 768)
  const l = buildCloakLayout()
  assert.equal(l.cols, 9); assert.equal(l.rows, 12); assert.equal(l.n, 108)
  assert.equal(l.indices.length, 528)
  assert.equal(l.uv.length, 216)
  assert.equal(l.rest.length, 324)
  assert.equal(l.anchorRest.length, 27)
  assert.equal(l.maxLen.length, 108)
  assert.equal(l.constraints.length, 461)
  assert.ok(l.indices.every((i) => i >= 0 && i < 108))
  // W12b 恢复原来披风尺寸 (top .52 / hem .84 / len 1.02) + 披肩: top row arches over the shoulders.
  assert.ok(near(l.rest[4 * 3 + 1], 1.43, 1e-4), 'top centre y')
  assert.ok(near(l.rest[(108 - 1) * 3 + 1], 0.41, 1e-4))
  assert.ok(near(l.rest[0], -0.26, 1e-4))
  assert.ok(near(l.rest[8 * 3], 0.26, 1e-4))
  assert.ok(near(l.rest[11 * 9 * 3], -0.42, 1e-4))
  // shoulder arch: outer top columns drop to the shoulder tops and wrap forward
  assert.ok(near(l.rest[1], 1.375, 1e-3), 'shoulder edge y=' + l.rest[1])
  assert.ok(l.rest[2] > -0.08, 'shoulder edge z=' + l.rest[2])
  assert.ok(Math.abs(l.rest[2] - l.rest[4 * 3 + 2]) > 0.08, 'edge comes forward from the neck line')
  // anchorRest is the top row
  for (let c = 0; c < 9; c++) for (let k = 0; k < 3; k++) assert.equal(l.anchorRest[c * 3 + k], l.rest[c * 3 + k])
  // UV: u=1 at local -X (screen-right from behind), v=1 at top row
  assert.equal(l.uv[0], 1); assert.equal(l.uv[8 * 2], 0); assert.equal(l.uv[1], 1)
  // tether: top row limit 0 (pinned), deeper rows positive; bottom-centre is ~1.10 m
  assert.equal(l.maxLen[4], 0)
  assert.ok(l.maxLen[103] > 1.0 && l.maxLen[103] < 1.2)
  assert.equal(CLOAK_DEFAULT_OPTIONS.columns, 9)
  assert.equal(resolveCloakOptions({ columns: 5, rows: 7, wind: 3, drag: 2 }).columns, 5)
  assert.equal(resolveCloakOptions({ wind: 3 }).wind, 3)
  assert.equal(resolveCloakOptions({}).wind, 2.1)
})

test('restAnchorWorld: yaw rotation + scale + translation (same convention as AvatarVisual yaw)', () => {
  const l = buildCloakLayout()
  const a = restAnchorWorld(l, 10, 0.5, -3, PI / 2, 1)
  const ci = 4 * 3 // centre column top anchor: local (0, 1.43, -0.13)
  assert.ok(near(a[ci], 9.87, 1e-4), 'x: +Z local -> +X world at yaw +90deg')
  assert.ok(near(a[ci + 1], 1.93, 1e-4))
  assert.ok(near(a[ci + 2], -3, 1e-4))
  const b = restAnchorWorld(l, 0, 0, 0, 0, 2)
  assert.ok(near(b[ci + 1], 2.86, 1e-4), 'scale 2 doubles the 1.43 top height')
})

// ---------------------------------------------------------------------------
// Idle settle + wind
// ---------------------------------------------------------------------------

test('idle: hangs from the spine anchors, hem above feet, stays behind, no torso penetration', () => {
  const sim = new CloakSimulation()
  let s
  for (let i = 0; i < 120; i++) s = step(sim)
  assert.equal(sim.initialized, true)
  assert.equal(s.initialized, true)
  assert.equal(s.points, 108)
  assert.equal(s.triangles, 176)
  assert.equal(s.anchorBone, 'Bip01 Spine2')
  assert.ok(s.timeSec > 1.9)
  assert.ok(s.topCenter.y > 1.42 && s.topCenter.y < 1.44)
  // top row is pinned to the anchors; the anchor *mean* is the arch's lower/forward shoulder line,
  // while topCenter is the centre (neck) column which sits higher/behind.
  assert.ok(Math.abs(s.topCenter.x - s.anchorCenter.x) < 0.01)
  assert.ok(s.anchorCenter.y < s.topCenter.y && s.topCenter.y - s.anchorCenter.y < 0.04, 'arched shoulder anchors drop below neck centre')
  assert.ok(s.anchorCenter.z > s.topCenter.z, 'outer anchor columns come forward over the shoulders')
  assert.ok(s.hemAboveFeetM > 0.25 && s.hemAboveFeetM < 0.5)
  assert.ok(s.bottomBehindM > 0.02, 'cloth hangs behind the body (bottomBehindM=' + s.bottomBehindM + ')')
  assert.ok(s.bottomCenter.z < s.topCenter.z)
  assert.equal(s.torsoViolations, 0)
  assert.ok(s.maxTorsoPenetrationM < 0.04)
  assert.ok(s.maxAnchorDistanceM < 1.2)
  assert.equal(s.lastAirborne, false)
  assert.ok(s.updates > 100)
})

test('idle wind: two-frequency wind makes the hem sway without drifting or penetrating', () => {
  const sim = new CloakSimulation()
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < 200; i++) {
    const s = step(sim)
    minX = Math.min(minX, s.bottomCenter.x); maxX = Math.max(maxX, s.bottomCenter.x)
    minZ = Math.min(minZ, s.bottomCenter.z); maxZ = Math.max(maxZ, s.bottomCenter.z)
    assert.equal(s.torsoViolations, 0)
  }
  assert.ok(maxX - minX > 0.03, 'x sway=' + (maxX - minX))
  assert.ok(maxZ - minZ > 0.03, 'z sway=' + (maxZ - minZ))
  // bounded: the tether keeps the hem near its rest length (no runaway)
  const s = sim.stats()
  assert.ok(s.maxAnchorDistanceM < 1.2)
  assert.ok(s.hemAboveFeetM > 0.25 && s.hemAboveFeetM < 0.5)
})

// ---------------------------------------------------------------------------
// Turn-in-place
// ---------------------------------------------------------------------------

test('turn: a 180 deg turn swings the hem sideways/lagging, then it settles behind', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 120; i++) step(sim)
  let maxLat = 0, maxLag = 0, maxPen = 0
  const nTurn = 48 // 0.8 s
  for (let i = 0; i < nTurn; i++) {
    const yaw = Math.min(1, ((i + 1) * DT) / 0.8) * PI
    const s = step(sim, { heading: yaw })
    maxLat = Math.max(maxLat, Math.abs(s.bottomLateralM))
    maxLag = Math.max(maxLag, s.bottomLagM)
    maxPen = Math.max(maxPen, s.maxTorsoPenetrationM)
    assert.equal(s.torsoViolations, 0, 'no torso penetration during turn tick ' + i)
  }
  assert.ok(maxLat > 0.2, 'lateral swing during turn=' + maxLat)
  assert.ok(maxLag > 0.3, 'lag during turn=' + maxLag)
  assert.ok(maxPen < 0.04)
  // hold the final heading: pendulum settles (no perpetual whirl, no drift)
  let s
  for (let i = 0; i < 120; i++) s = step(sim, { heading: PI })
  assert.ok(Math.abs(s.bottomLateralM) < 0.15, 'lateral after settle=' + s.bottomLateralM)
  assert.ok(s.bottomBehindM > 0.02, 'still behind the (now rotated) body')
  assert.ok(s.hemAboveFeetM > 0.25 && s.hemAboveFeetM < 0.5)
  assert.equal(s.torsoViolations, 0)
  assert.ok(s.maxTorsoPenetrationM < 0.04)
  assert.ok(s.maxAnchorDistanceM < 1.2)
  assert.equal(sim.teleportResets, 0, 'turning is not a teleport')
})

// ---------------------------------------------------------------------------
// Run trail
// ---------------------------------------------------------------------------

test('run trail: speed 5 m/s blows the hem back much further than idle; no penetration', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 120; i++) step(sim)
  const idleBehind = sim.stats().bottomBehindM
  let s
  for (let i = 0; i < 90; i++) {
    s = step(sim, { speed: 5 })
    assert.equal(s.torsoViolations, 0, 'no torso penetration at run tick ' + i)
  }
  // W13 lateral spring steadies the run cloak; it still trails clearly behind the idle drape.
  assert.ok(s.bottomBehindM > idleBehind + 0.08 && s.bottomBehindM > 0.2, 'idle behind=' + idleBehind.toFixed(3) + ' run behind=' + s.bottomBehindM.toFixed(3))
  assert.ok(s.maxTorsoPenetrationM < 0.04)
  assert.ok(s.maxAnchorDistanceM < 1.2)
  // the speed 0 state must not get a phantom trail force
  for (let i = 0; i < 180; i++) s = step(sim, { speed: 0 })
  assert.ok(s.bottomBehindM < 0.35, 'after stopping behind=' + s.bottomBehindM)
  assert.equal(s.torsoViolations, 0)
})

test('run calm (W13): speed 5 damps the lateral whip and hem flutter (no 跑动闪动)', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 120; i++) step(sim)
  for (let i = 0; i < 120; i++) step(sim, { speed: 5 })
  let maxLat = 0, minHem = 9, maxHem = 0
  let s
  for (let i = 0; i < 120; i++) {
    s = step(sim, { speed: 5 })
    maxLat = Math.max(maxLat, Math.abs(s.bottomLateralM))
    minHem = Math.min(minHem, s.hemAboveFeetM)
    maxHem = Math.max(maxHem, s.hemAboveFeetM)
    assert.equal(s.torsoViolations, 0)
  }
  assert.ok(maxLat < 0.12, 'lateral whip while running=' + maxLat.toFixed(3))
  assert.ok(maxHem - minHem < 0.12, 'hem flutter range=' + (maxHem - minHem).toFixed(3))
  assert.ok(s.bottomBehindM > 0.25, 'still trails behind: ' + s.bottomBehindM.toFixed(3))
})

// ---------------------------------------------------------------------------
// Jump / landing
// ---------------------------------------------------------------------------

test('jump: ballistic root y lifts the cloth with the body (ground clamp skipped) and it recovers', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 40; i++) step(sim)
  const baseHem = sim.stats().hemAboveFeetM
  let maxHem = 0, maxY = 0, maxPen = 0, sawAir = false, sawGroundAfter = false
  let s
  for (let i = 0; i < 200; i++) {
    const t = i * DT
    let y = 0, air = false
    if (t >= 0.05 && t < 1.11) {
      const tj = t - 0.05
      y = 5.2 * tj - 4.905 * tj * tj
      air = true
    }
    s = step(sim, { rootY: y, airborne: air, heading: 0 })
    maxHem = Math.max(maxHem, s.hemAboveFeetM)
    maxY = Math.max(maxY, s.bounds.minY)
    maxPen = Math.max(maxPen, s.maxTorsoPenetrationM)
    if (s.lastAirborne) sawAir = true
    if (i > 70 && !air) sawGroundAfter = true
    assert.equal(s.torsoViolations, 0, 'no torso penetration at jump tick ' + i)
  }
  assert.ok(sawAir && sawGroundAfter)
  assert.ok(maxY > 1.0, 'airborne cloth left the ground: minY max=' + maxY)
  assert.ok(maxHem > baseHem + 0.25, 'hem lifts: base=' + baseHem.toFixed(3) + ' max=' + maxHem.toFixed(3))
  assert.ok(maxPen < 0.04)
  assert.ok(s.hemAboveFeetM < baseHem + 0.2, 'landing recovers hem: ' + s.hemAboveFeetM.toFixed(3) + ' vs base ' + baseHem.toFixed(3))
  assert.ok(s.hemAboveFeetM > 0.25)
  assert.equal(s.lastAirborne, false)
  assert.ok(s.maxAnchorDistanceM < 1.2)
  assert.equal(sim.teleportResets, 0)
})

// ---------------------------------------------------------------------------
// Teleport / scale re-hang, reset, determinism
// ---------------------------------------------------------------------------

test('teleport: >0.8 m root move re-hangs at the new pose; small moves do not; scale change re-hangs', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 60; i++) step(sim)
  assert.equal(sim.teleportResets, 0)
  // small move (0.4 m) is not a teleport
  for (let i = 0; i < 10; i++) step(sim, { rootX: 0.4 })
  assert.equal(sim.teleportResets, 0)
  // jump 12 m away + heading 1.1 rad: re-hang
  for (let i = 0; i < 40; i++) step(sim, { rootX: 12, rootZ: -5, heading: 1.1 })
  const s = sim.stats()
  assert.equal(sim.teleportResets, 1)
  assert.equal(s.initialized, true)
  assert.ok(s.topCenter.x > 11.5 && s.topCenter.x < 12.5, 'topCentre moved with the root')
  assert.ok(s.bounds.minX > 10.8 && s.bounds.maxX < 13.2)
  assert.ok(s.hemAboveFeetM > 0.25 && s.hemAboveFeetM < 0.5)
  assert.equal(s.torsoViolations, 0)
  // scale change triggers a re-hang (and the layout scales with the avatar)
  for (let i = 0; i < 40; i++) step(sim, { rootX: 12, rootZ: -5, heading: 1.1, scale: 1.5 })
  assert.equal(sim.teleportResets, 2)
  const s2 = sim.stats()
  assert.ok(s2.hemAboveFeetM > 0.45, 'scaled hem at 1.5x: ' + s2.hemAboveFeetM)
})

test('reset(): clears state and counters so the next update re-hangs from scratch', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 60; i++) step(sim)
  for (let i = 0; i < 5; i++) step(sim, { rootX: 9 })
  assert.ok(sim.teleportResets >= 1)
  sim.reset()
  assert.equal(sim.initialized, false)
  assert.equal(sim.teleportResets, 0)
  assert.equal(sim.updates, 0)
  assert.equal(sim.time, 0)
  step(sim)
  assert.equal(sim.initialized, true)
  assert.equal(sim.teleportResets, 0, 'the first hang after reset is not counted as a teleport')
  assert.equal(sim.updates, 1)
})

test('deterministic: two simulations fed the same frames produce identical geometry', () => {
  const a = new CloakSimulation()
  const b = new CloakSimulation()
  for (let i = 0; i < 80; i++) {
    const yaw = i < 40 ? (i / 40) * PI : PI
    const opts = { heading: yaw, rootY: i > 50 && i < 70 ? 0.5 : 0, speed: i > 60 ? 4 : 0 }
    step(a, opts); step(b, opts)
  }
  assert.deepEqual(Array.from(a.positions), Array.from(b.positions))
  assert.deepEqual(Array.from(a.normals), Array.from(b.normals))
  assert.deepEqual(a.stats(), b.stats())
})

test('normals: point backwards (-Z) at rest and stay unit length', () => {
  const sim = new CloakSimulation()
  for (let i = 0; i < 30; i++) step(sim)
  let sumZ = 0
  for (let i = 0; i < sim.n; i++) {
    const nx = sim.normals[i * 3], ny = sim.normals[i * 3 + 1], nz = sim.normals[i * 3 + 2]
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-4)
    sumZ += nz
  }
  assert.ok(sumZ / sim.n < -0.2, 'avg normal z=' + sumZ / sim.n)
})

// ---------------------------------------------------------------------------
// Texture painter (fake 2D context; no DOM)
// ---------------------------------------------------------------------------

test('paintCloakTexture: draws the brighter pine-green 泰 / 行者 · 云阶 cloth (deterministic)', () => {
  const texts = []
  const stops = []
  const gradient = { addColorStop: (at, color) => stops.push([at, color]) }
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    createLinearGradient() { return gradient },
    fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
    fillText(t) { texts.push(t) },
  }
  paintCloakTexture(ctx, 512, 768)
  assert.ok(texts.includes('泰'))
  assert.ok(texts.includes('行  者'))
  assert.ok(texts.some((t) => t.indexOf('云 阶') >= 0))
  assert.equal(stops.length, 3)
  // lighter palette after the "颜色偏暗" feedback: brighter green than the old v2.2 #1d3d32
  assert.equal(stops[0][1], '#2f6754')
  assert.equal(stops[1][1], '#275442')
  assert.equal(stops[2][1], '#193f32')
  // deterministic: a second paint produces the same text sequence
  const texts2 = []
  paintCloakTexture(Object.assign({}, ctx, { fillText(t) { texts2.push(t) } }), 512, 768)
  assert.deepEqual(texts2, texts)
})
