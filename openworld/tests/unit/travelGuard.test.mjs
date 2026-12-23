/**
 * travelGuard unit tests (task-112 · W1/W2) — pure module, no browser / Havok.
 * Run: node --experimental-strip-types --test tests/unit/travelGuard.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_TRAVEL_GUARD_CONFIG, TravelGuard, edgeProbeAhead, edgeProbeAllowsGround, landingOffsets,
} from '../../src/game/travelGuard.ts'

const feet = { x: 10, y: 157, z: 20 }
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps
const grounded = (over = {}) => ({ x: 10, y: 157, z: 20, s: 300, lateral: 0, grounded: true, airTime: 0, vy: 0, tick: 1, ...over })
const airborne = (over = {}) => ({ ...grounded(), grounded: false, ...over })

test('defaults: thresholds exceed the normal full-route walk bumps (0.70 m / 23 ticks)', () => {
  assert.ok(DEFAULT_TRAVEL_GUARD_CONFIG.fallbackDropM > 0.70)
  assert.ok(DEFAULT_TRAVEL_GUARD_CONFIG.fallbackAirS > 23 / 60)
  assert.ok(DEFAULT_TRAVEL_GUARD_CONFIG.maxStepDownM >= 0.70)
  assert.ok(DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM > 0.32, 'probe starts beyond the capsule radius')
  assert.ok(DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM < 0.7, 'probe is local, not a distant look-ahead')
})

test('edgeProbeAhead: forward goes along +z at yaw 0, +x at yaw PI/2, and probe ends below the feet', () => {
  const p0 = edgeProbeAhead(feet, 0, { forward: 1, strafe: 0 })
  assert.ok(p0)
  assert.ok(near(p0.atX, 10, 1e-9) && near(p0.atZ, 20 + DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM, 1e-9))
  assert.ok(near(p0.from.y, 157 + DEFAULT_TRAVEL_GUARD_CONFIG.probeUpM, 1e-9))
  assert.ok(near(p0.to.y, 157 - DEFAULT_TRAVEL_GUARD_CONFIG.probeDownM, 1e-9))
  const p90 = edgeProbeAhead(feet, Math.PI / 2, { forward: 1, strafe: 0 })
  assert.ok(near(p90.atX, 10 + DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM, 1e-9) && near(p90.atZ, 20, 1e-9))
  // PlayerController convention: strafe right = right vector (-cos(yaw), sin(yaw)) => -x at yaw 0.
  const ps = edgeProbeAhead(feet, 0, { forward: 0, strafe: 1 })
  assert.ok(near(ps.atX, 10 - DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM, 1e-9) && near(ps.atZ, 20, 1e-9))
  // diagonal intent is normalised (not scaled by magnitude)
  const pd = edgeProbeAhead(feet, 0, { forward: 1, strafe: 1 })
  assert.ok(near(Math.hypot(pd.atX - feet.x, pd.atZ - feet.z), DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM, 1e-9))
})

test('edgeProbeAhead: idle / NaN intents do not probe', () => {
  assert.equal(edgeProbeAhead(feet, 0.3, { forward: 0, strafe: 0 }), null)
  assert.equal(edgeProbeAhead(feet, 0.3, { forward: 0.01, strafe: 0.01 }), null)
  assert.equal(edgeProbeAhead(feet, 0.3, { forward: NaN, strafe: NaN }), null)
  assert.equal(edgeProbeAhead(feet, 0.3, { forward: 1, strafe: NaN }) !== null, true)
})

test('edgeProbeAllowsGround: hit near the feet yes; miss / cliff / NaN no', () => {
  assert.equal(edgeProbeAllowsGround(true, 156.99, 157), true)
  assert.equal(edgeProbeAllowsGround(true, 157 - 0.9, 157), true)
  assert.equal(edgeProbeAllowsGround(true, 157 - 0.91, 157), false)
  assert.equal(edgeProbeAllowsGround(false, null, 157), false)
  assert.equal(edgeProbeAllowsGround(true, null, 157), false)
  assert.equal(edgeProbeAllowsGround(true, NaN, 157), false)
  // the 0.7 m normal step-down is allowed; a 2 m cliff is not
  assert.equal(edgeProbeAllowsGround(true, 157 - 0.7, 157), true)
  assert.equal(edgeProbeAllowsGround(true, 157 - 2.0, 157), false)
})

test('TravelGuard: grounded samples refresh the last-safe point', () => {
  const g = new TravelGuard()
  assert.equal(g.safe, null)
  g.observe(grounded({ x: 11, y: 157.2, z: 21, s: 301, tick: 2 }), 150)
  assert.deepEqual(g.safe, { x: 11, y: 157.2, z: 21, s: 301, lateral: 0, tick: 2 })
  g.observe(airborne({ y: 156.8, airTime: 0.1, vy: -1, tick: 3 }), 150)
  assert.equal(g.safe.s, 301, 'airborne sample never overwrites last-safe')
})

test('TravelGuard: a normal bump is not a recovery; real falls are', () => {
  const g = new TravelGuard()
  g.observe(grounded({ tick: 1 }), 150)
  // B1 walk trace worst bump: 0.70 m drop, 23 ticks air (0.383 s).
  let r = g.observe(airborne({ y: 157 - 0.70, airTime: 23 / 60, vy: -3, tick: 2 }), 150)
  assert.equal(r.recover, false)
  // Jump in place (airTime > 0.5 s but no drop below last-safe).
  r = g.observe(airborne({ y: 158.4, airTime: 0.6, vy: -2, tick: 3 }), 150)
  assert.equal(r.recover, false)
  // A real drop beyond fallbackDropM.
  r = g.observe(airborne({ y: 157 - 0.96, airTime: 0.1, vy: -2, tick: 4 }), 150)
  assert.equal(r.recover, true)
  assert.equal(r.reason, 'drop-limit')
  assert.equal(r.safe.y, 157)
  // Below the lowest allowed Y always recovers.
  r = g.observe(airborne({ y: 149, airTime: 0.1, vy: -8, tick: 5 }), 150)
  assert.equal(r.recover, true)
  assert.equal(r.reason, 'below-min-y')
  // Long fall below the safe height (drop only 0.4 m but airTime >= 0.5 s).
  r = g.observe(airborne({ y: 156.6, airTime: 0.55, vy: -1.2, tick: 6 }), 150)
  assert.equal(r.recover, true)
  assert.equal(r.reason, 'air-time')
})

test('TravelGuard: no last-safe point => never recovers (must keep legacy fallback)', () => {
  const g = new TravelGuard()
  const r = g.observe(airborne({ y: 10, airTime: 5, vy: -20 }), 150)
  assert.equal(r.recover, false)
  assert.equal(r.safe, null)
})

test('TravelGuard: edge stop episodes vs blocked ticks; recovery counter', () => {
  const g = new TravelGuard()
  g.noteEdgeBlocked(1); g.noteEdgeBlocked(2); g.noteEdgeBlocked(3)
  assert.equal(g.edgeStops, 1)
  assert.equal(g.edgeBlockedTicks, 3)
  g.noteEdgeBlocked(10)
  assert.equal(g.edgeStops, 2)
  g.noteEdgeBlocked(11)
  assert.equal(g.edgeStops, 2)
  assert.equal(g.edgeBlockedTicks, 5)
  g.noteRecovery('drop-limit')
  assert.equal(g.recoveries, 1)
  assert.equal(g.lastReason, 'drop-limit')
})

test('TravelGuard: status is JSON-safe and reset() clears the safe point and counters', () => {
  const g = new TravelGuard({ probeAheadM: 0.5 })
  g.observe(grounded(), 150)
  g.noteEdgeBlocked(1)
  g.noteRecovery('air-time')
  const s = g.status(true)
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s)
  assert.equal(s.enabled, true)
  assert.equal(s.edgeStops, 1)
  assert.equal(s.recoveries, 1)
  assert.equal(s.probeAheadM, 0.5)
  assert.equal(s.maxStepDownM, DEFAULT_TRAVEL_GUARD_CONFIG.maxStepDownM)
  assert.equal(s.safe.s, 300)
  g.reset()
  assert.equal(g.safe, null)
  assert.equal(g.edgeStops, 0)
  assert.equal(g.recoveries, 0)
  assert.equal(g.lastReason, null)
})

test('W25 physicalRoam: edgeProbeAhead returns null (no proactive edge block), observe fallback stays', () => {
  const cfg = { ...DEFAULT_TRAVEL_GUARD_CONFIG, physicalRoam: true }
  assert.equal(edgeProbeAhead(feet, 0, { forward: 1, strafe: 0 }, cfg), null)
  assert.equal(edgeProbeAhead(feet, Math.PI / 2, { forward: 0, strafe: 1 }, cfg), null)
  assert.ok(edgeProbeAhead(feet, 0, { forward: 1, strafe: 0 }) !== null)
  const g = new TravelGuard({ physicalRoam: true })
  g.recordSafe(grounded())
  const r = g.observe(airborne({ y: 156 }), 0)
  assert.equal(r.recover, true)
  assert.equal(r.reason, 'drop-limit')
})

test('landingOffsets: first candidate is the station anchor, then small local fallbacks only', () => {
  const offs = landingOffsets()
  assert.deepEqual(offs[0], { ds: 0, lateral: 0 })
  assert.ok(offs.every((o) => Math.abs(o.ds) <= 3 && Math.abs(o.lateral) <= 1))
  assert.ok(offs.length >= 5)
  // no duplicates
  assert.equal(new Set(offs.map((o) => o.ds + ':' + o.lateral)).size, offs.length)
})
