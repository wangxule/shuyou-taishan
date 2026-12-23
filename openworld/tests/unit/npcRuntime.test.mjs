// B4 NPC runtime unit tests (task-60): app-facing NpcRuntime host for NpcWalker.
//
// Run: node --experimental-strip-types --test tests/unit/npcRuntime.test.mjs
//
// Covers the parts the browser e2e (tests/b4-npc-e2e.mjs) drives through the real app:
// default route spans from NavWorld, fixed-tick loop/API stepping on the same walker,
// exact portal boundaries at 2 m/s, cross-route seam start, stop/restart semantics.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NpcRuntime, NPC_RUNTIME_SCHEMA, NPC_RUNTIME_DEFAULT_SPEED_MPS } from '../../src/game/npcRuntime.ts'
import { createNavWorld } from '../../src/nav/navWorld.ts'
import { FIXED_DT } from '../../src/game/fixedStep.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const world = JSON.parse(readFileSync(path.join(DATA_DIR, 'world.v2.json'), 'utf8'))
const ROUTE_ORDER = ['full', 'street', 'stairs']
const ROUTES = ROUTE_ORDER.map((id) => {
  const route = world.routes.find((r) => r.id === id)
  const manifestPath = path.join(DATA_DIR, route.navigation.manifest.url)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const base = path.dirname(manifestPath)
  const blocks = manifest.cells.map((c) => JSON.parse(readFileSync(path.join(base, c.block), 'utf8')))
  return { routeId: id, manifest, blocks }
})
const nav = createNavWorld(ROUTES, { activeRouteId: 'street' })

function approx(actual, expected, eps, label) {
  assert.ok(Number.isFinite(actual), (label || 'value') + ' must be finite; got ' + actual)
  assert.ok(Math.abs(actual - expected) <= eps, (label || 'value') + ': ' + actual + ' != ' + expected + ' (eps ' + eps + ')')
}

function assertOnPath(snap) {
  const p = snap.plan
  assert.equal(snap.tick, snap.apiTicks + snap.loopTicks, 'tick == apiTicks + loopTicks')
  assert.ok(snap.position && Number.isFinite(snap.position.x) && Number.isFinite(snap.position.y) && Number.isFinite(snap.position.z))
  assert.ok(snap.s >= 0 && snap.s <= p.endS + 1e-6, 's within path: ' + snap.s)
  assert.ok(snap.waypointIndex >= 0 && snap.waypointIndex < p.waypointCount)
}

test('runtime schema and default spans: street 244 wp / 6962 ticks; stairs 3263 / 26345; full 22243 / 326623', () => {
  const runtime = new NpcRuntime(nav)
  assert.equal(runtime.schemaVersion, NPC_RUNTIME_SCHEMA)
  assert.equal(runtime.active, false)
  assert.equal(runtime.state, null)
  assert.equal(runtime.tick, 0)
  assert.equal(runtime.position, null)
  assert.equal(runtime.snapshot().active, false)

  const streetSpan = runtime.defaultSpan('street')
  assert.equal(streetSpan.routeId, 'street')
  approx(streetSpan.fromS, 1653.9, 1e-9, 'street fromS')
  approx(streetSpan.toS, 1896.3, 1e-9, 'street toS')
  const stairsSpan = runtime.defaultSpan('stairs')
  approx(stairsSpan.fromS, 8251.8, 1e-9, 'stairs fromS')
  approx(stairsSpan.toS, 8889.8, 1e-9, 'stairs toS')
  const fullSpan = runtime.defaultSpan('full')
  approx(fullSpan.fromS, 1.3, 1e-9, 'full fromS')
  approx(fullSpan.toS, 9885.819, 1e-3, 'full toS')

  const street = runtime.start({ routeId: 'street' })
  assert.ok(street)
  assert.equal(street.schemaVersion, NPC_RUNTIME_SCHEMA)
  assert.equal(street.active, true)
  assert.equal(street.state, 'walking')
  assert.equal(street.tick, 0)
  assert.equal(street.source, 'api')
  assert.equal(street.speedMps, NPC_RUNTIME_DEFAULT_SPEED_MPS)
  assert.equal(street.dtSeconds, FIXED_DT)
  assert.equal(street.plan.pathKind, 'route')
  assert.equal(street.plan.waypointCount, 244)
  assert.deepEqual(street.plan.cellIds, ['street-a', 'street-b', 'street-c'])
  approx(street.plan.totalDistanceM, 232.04940838758841, 1e-9, 'street total')
  assert.equal(street.plan.expectedTicks, 6962)
  assert.equal(street.plan.portalCount, 2)
  assert.equal(street.plan.cellTransitions, 2)
  assert.equal(street.plan.routeTransitions, 0)
  assert.equal(street.telemetry.tick, 0)
  assert.equal(street.events.length, 0)
  assert.equal(street.lastTick, null)
  assert.equal(street.loopTicks, 0)
  assert.equal(street.apiTicks, 0)
  assert.deepEqual(street.plan.startPoint, [-200.545, 229.083, -1570.128])
  assert.deepEqual(street.plan.endPoint, [-258.293, 242.859, -1777.816])
  assert.deepEqual([street.position.x, street.position.y, street.position.z], street.plan.startPoint)
  assertOnPath(street)

  const stairs = runtime.start({ routeId: 'stairs' })
  assert.ok(stairs)
  assert.equal(stairs.plan.waypointCount, 3263)
  approx(stairs.plan.totalDistanceM, 878.1625656729811, 1e-9, 'stairs total')
  assert.equal(stairs.plan.expectedTicks, 26345)
  assert.equal(stairs.plan.cellIds.length, 11)
  assert.equal(stairs.plan.cellIds[0], 'stairs-00')
  assert.equal(stairs.plan.cellIds[10], 'stairs-10')
  assert.equal(stairs.plan.portalCount, 10)
  assert.equal(stairs.plan.cellTransitions, 10)

  const full = runtime.start({ routeId: 'full' })
  assert.ok(full)
  assert.equal(full.plan.waypointCount, 22243)
  approx(full.plan.totalDistanceM, 10887.407235393908, 1e-9, 'full total')
  assert.equal(full.plan.expectedTicks, 326623)
  assert.equal(full.plan.cellIds.length, 66)
  assert.equal(full.plan.cellIds[0], 'full-000')
  assert.equal(full.plan.cellIds[65], 'full-065')
  assert.equal(full.plan.portalCount, 65)
})

test('loop + API stepping are additive fixed ticks; exact street portal boundaries 2404/5783 and arrival 6962', () => {
  const runtime = new NpcRuntime(nav)
  const start = runtime.start({ routeId: 'street' })
  assert.ok(start)
  approx(start.plan.startS, 1653.6, 1e-9, 'startS')

  const afterLoop = runtime.stepFromLoop(3)
  assert.equal(afterLoop.tick, 3)
  assert.equal(afterLoop.loopTicks, 3)
  assert.equal(afterLoop.apiTicks, 0)
  assert.equal(afterLoop.state, 'walking')
  assert.equal(afterLoop.cellId, 'street-a')
  assert.equal(afterLoop.lastTick.tick, 3)
  approx(afterLoop.lastTick.progressM, FIXED_DT * 2, 1e-12, 'progressM per tick')
  assertOnPath(afterLoop)

  const beforePortal = runtime.step(2404 - 3 - 1)
  assert.equal(beforePortal.tick, 2403)
  assert.equal(beforePortal.loopTicks, 3)
  assert.equal(beforePortal.apiTicks, 2400)
  assert.equal(beforePortal.cellId, 'street-a')
  assert.equal(beforePortal.waypointIndex, 79)
  assert.equal(beforePortal.targetWaypointIndex, 80)
  assert.equal(beforePortal.telemetry.portalsCrossed, 0)
  assert.equal(beforePortal.events.length, 0)
  assertOnPath(beforePortal)

  const atPortal1 = runtime.step(1)
  assert.equal(atPortal1.tick, 2404)
  assert.equal(atPortal1.cellId, 'street-b')
  assert.equal(atPortal1.waypointIndex, 80)
  assert.equal(atPortal1.targetWaypointIndex, 81)
  assert.equal(atPortal1.lastTickEvents.map((e) => e.type).join(','), 'cell,portal')
  const p1 = atPortal1.lastTickEvents.find((e) => e.type === 'portal')
  assert.deepEqual(
    { tick: p1.tick, waypointIndex: p1.waypointIndex, from: p1.fromNodeId, to: p1.toNodeId, fromCell: p1.fromCellId, toCell: p1.toCellId, routeId: p1.routeId },
    { tick: 2404, waypointIndex: 80, from: 241, to: 244, fromCell: 'street-a', toCell: 'street-b', routeId: 'street' },
  )
  assert.equal(atPortal1.events.length, 2)
  assert.equal(atPortal1.telemetry.portalsCrossed, 1)
  assert.equal(atPortal1.telemetry.cellTransitions, 1)
  assertOnPath(atPortal1)

  const atPortal2 = runtime.step(5783 - 2404)
  assert.equal(atPortal2.tick, 5783)
  assert.equal(atPortal2.cellId, 'street-c')
  assert.equal(atPortal2.waypointIndex, 193)
  assert.equal(atPortal2.lastTickEvents.map((e) => e.type).join(','), 'cell,portal')
  const p2 = atPortal2.lastTickEvents.find((e) => e.type === 'portal')
  assert.equal(p2.fromNodeId, 580)
  assert.equal(p2.toNodeId, 583)
  assert.equal(p2.fromCellId, 'street-b')
  assert.equal(p2.toCellId, 'street-c')
  assert.equal(atPortal2.events.length, 4)
  assert.equal(atPortal2.telemetry.portalsCrossed, 2)
  assertOnPath(atPortal2)

  const arrived = runtime.step(6962 - 5783)
  assert.equal(arrived.state, 'arrived')
  assert.equal(arrived.tick, 6962)
  assert.equal(arrived.loopTicks, 3)
  assert.equal(arrived.apiTicks, 6959)
  assert.equal(arrived.cellId, 'street-c')
  assert.equal(arrived.routeId, 'street')
  assert.equal(arrived.waypointIndex, 243)
  assert.equal(arrived.targetWaypointIndex, 243)
  approx(arrived.traveledM, 232.04940838758841, 1e-9, 'traveledM')
  assert.equal(arrived.remainingM, 0)
  assert.equal(arrived.distanceToTargetM, 0)
  assert.deepEqual([arrived.position.x, arrived.position.y, arrived.position.z], arrived.plan.endPoint)
  assert.deepEqual(arrived.events.map((e) => e.type + ':' + e.tick), [
    'cell:2404', 'portal:2404', 'cell:5783', 'portal:5783', 'arrived:6962',
  ])
  assert.equal(arrived.lastTickEvents.map((e) => e.type).join(','), 'arrived')
  assert.equal(arrived.lastTick.state, 'arrived')
  assert.equal(arrived.lastTick.arrived, true)
  const tm = arrived.telemetry
  assert.equal(tm.portalsCrossed, 2)
  assert.equal(tm.cellTransitions, 2)
  assert.equal(tm.routeTransitions, 0)
  assert.equal(tm.fallEvents, 0)
  assert.equal(tm.stuck, false)
  assert.equal(tm.stuckEvents, 0)
  assert.equal(tm.ungroundedTicks, 0)
  assert.equal(tm.groundedTicks, 6962)
  assert.equal(tm.offPathTicks, 0)
  assert.equal(tm.maxOffPathM, 0)
  assert.equal(tm.maxVerticalErrorM, 0)
  assert.equal(tm.arrivedAtTick, 6962)
  assert.equal(tm.expectedTicks, 6962)
  assert.equal(tm.planKind, 'route')
  assertOnPath(arrived)

  // JSON-serializable snapshot for the window.__openworld.npc() debug surface.
  const json = JSON.parse(JSON.stringify(arrived))
  assert.equal(json.state, 'arrived')
  assert.equal(json.tick, 6962)
  assert.equal(json.events.length, 5)
  assert.equal(json.lastTick.state, 'arrived')

  // Arrived is terminal: further stepping does not change the tick / counters.
  const parked = runtime.step(10)
  assert.equal(parked.tick, 6962)
  assert.equal(parked.apiTicks, 6959)
  assert.equal(parked.state, 'arrived')
})

test('cross-route start: street -> full seam path 67 wp / 1965 ticks with route event (P2: no portal)', () => {
  const runtime = new NpcRuntime(nav)
  const start = runtime.start({ kind: 'across', from: { routeId: 'street', s: 1660 }, to: { routeId: 'full', s: 1750 } })
  assert.ok(start)
  assert.equal(start.plan.pathKind, 'cross-route')
  assert.deepEqual(start.plan.routeIds, ['street', 'full'])
  assert.deepEqual(start.plan.cellIds, ['street-a', 'full-008'])
  assert.equal(start.plan.waypointCount, 67)
  approx(start.plan.totalDistanceM, 65.48767220255533, 1e-9, 'across geometric length')
  approx(start.plan.pathCost, 65.73767220255533, 1e-9, 'across path cost (includes one 0.25 m seam penalty)')
  assert.equal(start.plan.expectedTicks, 1965)
  assert.equal(start.plan.routeTransitions, 1)
  assert.equal(start.plan.cellTransitions, 1)
  assert.equal(start.plan.portalCount, 0)
  assert.equal(start.state, 'walking')

  const atSeam = runtime.step(1935)
  assert.equal(atSeam.tick, 1935)
  assert.equal(atSeam.cellId, 'full-008')
  assert.equal(atSeam.routeId, 'full')
  assert.equal(atSeam.state, 'walking')
  assert.equal(atSeam.lastTickEvents.map((e) => e.type).join(','), 'cell,route')
  assert.equal(atSeam.telemetry.portalsCrossed, 0)
  assert.equal(atSeam.telemetry.routeTransitions, 1)
  assert.equal(atSeam.telemetry.cellTransitions, 1)

  const seam = atSeam.lastTickEvents.find((e) => e.type === 'route')
  assert.deepEqual(
    { tick: seam.tick, waypointIndex: seam.waypointIndex, fromRouteId: seam.fromRouteId, toRouteId: seam.toRouteId, fromNodeId: seam.fromNodeId, toNodeId: seam.toNodeId, fromCellId: seam.fromCellId, toCellId: seam.toCellId },
    { tick: 1935, waypointIndex: 65, fromRouteId: 'street', toRouteId: 'full', fromNodeId: 214, toNodeId: 5173, fromCellId: 'street-a', toCellId: 'full-008' },
  )
  approx(seam.distanceM, 0.40555394215810353, 1e-9, 'seam distance')

  const atArrived = runtime.step(1965 - 1935)
  assert.equal(atArrived.state, 'arrived')
  assert.equal(atArrived.tick, 1965)
  assert.equal(atArrived.routeId, 'full')
  assert.equal(atArrived.cellId, 'full-008')
  assert.equal(atArrived.waypointIndex, 66)
  assert.equal(atArrived.targetWaypointIndex, 66)
  assert.equal(atArrived.lastTickEvents.map((e) => e.type).join(','), 'arrived')
  assert.deepEqual(atArrived.events.map((e) => e.type + ':' + e.tick), ['cell:1935', 'route:1935', 'arrived:1965'])
  assert.equal(atArrived.telemetry.portalsCrossed, 0)
  assert.equal(atArrived.telemetry.cellTransitions, 1)
  assert.equal(atArrived.telemetry.routeTransitions, 1)
  assert.equal(atArrived.telemetry.fallEvents, 0)
  assert.equal(atArrived.telemetry.stuck, false)
  assert.equal(atArrived.telemetry.groundedTicks, 1965)
  assert.equal(atArrived.telemetry.maxWaypointDropM, 0)
  assert.equal(atArrived.telemetry.maxWaypointDropM, 0)
  assertOnPath(atArrived)
})

test('failed start preserves the current walker; stop clears; restart resets counters', () => {
  const runtime = new NpcRuntime(nav)
  assert.ok(runtime.start({ routeId: 'street' }))
  runtime.stepFromLoop(10)
  const before = runtime.snapshot()
  assert.equal(before.tick, 10)
  assert.equal(before.loopTicks, 10)

  // seams:false across routes -> no path -> null, previous walker untouched.
  const noPath = runtime.start({ kind: 'across', from: { routeId: 'street', s: 1660 }, to: { routeId: 'full', s: 1750 }, seams: false })
  assert.equal(noPath, null)
  const unchanged = runtime.snapshot()
  assert.equal(unchanged.tick, 10)
  assert.equal(unchanged.state, 'walking')
  assert.equal(unchanged.cellId, 'street-a')
  assert.equal(unchanged.loopTicks, 10)
  assert.equal(unchanged.apiTicks, 0)
  assert.equal(unchanged.events.length, 0)

  assert.throws(() => runtime.start({ kind: 'sideways' }), /unknown start kind/)
  assert.throws(() => runtime.start({ kind: 'across', from: { routeId: 'street', s: 1660 } }), /needs from and to/)
  assert.throws(() => runtime.step(-1), /non-negative integer/)
  assert.throws(() => runtime.step(1.5), /non-negative integer/)
  assert.equal(runtime.tick, 10, 'rejected calls leave the walker unchanged')

  const cleared = runtime.stop()
  assert.equal(cleared.active, false)
  assert.equal(cleared.state, null)
  assert.equal(cleared.tick, 0)
  assert.equal(cleared.loopTicks, 0)
  assert.equal(cleared.apiTicks, 0)
  assert.equal(cleared.plan, null)
  assert.equal(cleared.position, null)
  assert.equal(runtime.active, false)

  const restarted = runtime.start({ routeId: 'street' })
  assert.ok(restarted)
  assert.equal(restarted.tick, 0)
  assert.equal(restarted.loopTicks, 0)
  assert.equal(restarted.apiTicks, 0)
  assert.equal(restarted.events.length, 0)
  assert.equal(restarted.lastTick, null)
  assert.equal(restarted.state, 'walking')
  assert.equal(restarted.cellId, 'street-a')
  assert.equal(restarted.source, 'api')

  // source is informational and can be set by the app for query-started walks.
  const q = runtime.start({ routeId: 'street', source: 'query' })
  assert.equal(q.source, 'query')
})
