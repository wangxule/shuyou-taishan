// B4 NPC route walker tests (task-57): fixed-tick waypoint following over NavWorld
// paths — route-scoped findPathBetweenS (street 3 cells / stairs 11 cells / full 66
// cells) and the cross-route street -> full -> stairs path through seam bridges.
//
// Run: node --experimental-strip-types --test tests/unit/npcWalker.test.mjs
//
// The walker is kinematic: it follows the nav waypoint polyline exactly (no physics).
// '0 fall' = 0 off-polyline / downward-discontinuity watchdog events (see npcWalker.ts);
// '0 stuck' = the 300-tick / 0.2 m progress watchdog never fires.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  NPC_WALKER_SCHEMA,
  NPC_WALKER_DEFAULT_SPEED_MPS,
  NPC_WALKER_DEFAULT_STUCK_WINDOW_TICKS,
  NpcWalker,
  buildNpcWalkerPlan,
  createNpcWalker,
} from '../../src/game/npcWalker.ts'
import { createNavWorld } from '../../src/nav/navWorld.ts'
import { FIXED_DT } from '../../src/game/fixedStep.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')

const world = JSON.parse(readFileSync(path.join(DATA_DIR, 'world.v2.json'), 'utf8'))
const ROUTE_ORDER = ['full', 'street', 'stairs']
const ROUTES = ROUTE_ORDER.map((id) => {
  const route = world.routes.find((r) => r.id === id)
  const manifest = JSON.parse(readFileSync(path.join(DATA_DIR, route.navigation.manifest.url), 'utf8'))
  const base = path.dirname(path.join(DATA_DIR, route.navigation.manifest.url))
  const blocks = manifest.cells.map((c) => JSON.parse(readFileSync(path.join(base, c.block), 'utf8')))
  return { routeId: id, manifest, blocks }
})
const nav = createNavWorld(ROUTES, { activeRouteId: 'street' })
const routeOf = Object.fromEntries(world.routes.map((r) => [r.id, r]))
const STREET_S0 = routeOf.street.sMin + 1.3
const STREET_S1 = routeOf.street.sMax - 1.2
const STAIRS_S0 = routeOf.stairs.sMin + 0.3
const STAIRS_S1 = routeOf.stairs.sMax - 0.3
const FULL_S0 = routeOf.full.sMin + 1.3
const FULL_S1 = routeOf.full.sMax - 1.2
const STEP_M = NPC_WALKER_DEFAULT_SPEED_MPS * FIXED_DT

function approx(actual, expected, eps, label) {
  assert.ok(Number.isFinite(actual), (label || 'value') + ' must be finite; got ' + actual)
  assert.ok(Math.abs(actual - expected) <= eps, (label || 'value') + ': ' + actual + ' != ' + expected + ' (eps ' + eps + ')')
}

/** Event signature without the dt-dependent tick number. */
function eventSignature(events) {
  return events
    .filter((e) => e.type !== 'arrived' && e.type !== 'stuck')
    .map(({ tick, ...rest }) => rest)
}

/** Walk to arrival while checking every tick stays on the polyline and within the tick budget. */
function walkAndAudit(walker, plan) {
  const budget = walker.speedMps * walker.dtSeconds
  const lastIndex = plan.waypointCount - 1
  let ticks = 0
  let maxStep = 0
  let prev = walker.position
  let prevTraveled = 0
  let lastSnap = null
  while (walker.state === 'walking') {
    const snap = walker.step()
    ticks += 1
    assert.equal(snap.tick, ticks)
    assert.ok(snap.state === 'walking' || snap.state === 'arrived')
    const stepDist = Math.hypot(snap.position[0] - prev[0], snap.position[1] - prev[1], snap.position[2] - prev[2])
    assert.ok(stepDist <= budget + 1e-9, 'tick ' + ticks + ' moved ' + stepDist + ' > budget ' + budget)
    if (stepDist > maxStep) maxStep = stepDist
    assert.ok(snap.traveledM >= prevTraveled - 1e-12, 'traveledM went backwards at tick ' + ticks)
    approx(snap.traveledM, Math.min(plan.totalDistanceM, ticks * budget), 1e-9, 'arc length at tick ' + ticks)
    approx(snap.progressM, snap.traveledM - prevTraveled, 1e-12, 'progressM at tick ' + ticks)
    assert.equal(snap.stuck, false, 'stuck at tick ' + ticks)
    assert.ok(snap.waypointIndex >= 0 && snap.waypointIndex <= lastIndex)
    assert.ok(snap.targetWaypointIndex >= snap.waypointIndex && snap.targetWaypointIndex <= lastIndex)
    assert.ok(Number.isFinite(snap.s))
    prev = snap.position
    prevTraveled = snap.traveledM
    lastSnap = snap
    assert.ok(ticks <= plan.expectedTicks + 5, 'walker did not arrive by expectedTicks: ' + ticks)
  }
  return { ticks, maxStep, lastSnap }
}

// ===========================================================================
// 1. plan from findPathBetweenS: waypoints, distances, transitions
// ===========================================================================
test('plan from findPathBetweenS (street): 244 waypoints, 232.049 m, 2 portals, 3 cells', () => {
  const path = nav.findPathBetweenS(STREET_S0, STREET_S1)
  assert.ok(path, 'street path from NavWorld.findPathBetweenS')
  assert.equal(path.routeId, 'street')
  assert.equal(path.cellTransitions, 2)
  assert.deepEqual(path.cellIds, ['street-a', 'street-b', 'street-c'])

  const plan = buildNpcWalkerPlan(nav, path, { speedMps: NPC_WALKER_DEFAULT_SPEED_MPS, dtSeconds: FIXED_DT })
  assert.equal(plan.pathKind, 'route')
  assert.equal(plan.path, path)
  assert.equal(plan.waypointCount, 244)
  assert.equal(plan.waypoints.length, 244)
  approx(plan.totalDistanceM, path.cost, 1e-9, 'street geometric length == path.cost')
  approx(plan.totalDistanceM, 232.04940838758841, 1e-9, 'street length')
  assert.equal(plan.pathCost, path.cost)
  assert.equal(plan.expectedTicks, 6962)
  assert.deepEqual(plan.routeIds, ['street'])
  assert.deepEqual(plan.cellIds, path.cellIds)
  assert.equal(plan.cellTransitions, 2)
  assert.equal(plan.portalCount, 2)
  assert.equal(plan.routeTransitions, 0)
  assert.equal(plan.maxDropM, 0)
  assert.ok(plan.maxGapM > 0.99 && plan.maxGapM < 1.03, 'max gap ' + plan.maxGapM)

  const streetGraph = nav.graph('street')
  const w0 = plan.waypoints[0]
  assert.deepEqual(w0.point, path.points[0])
  assert.equal(w0.transition, 'start')
  assert.equal(w0.edgeKind, 'start')
  assert.equal(w0.cumulativeM, 0)
  assert.equal(w0.segmentLengthM, 0)
  assert.equal(w0.cellId, streetGraph.nodes[path.nodeIds[0]].cellId)
  assert.equal(w0.cellId, 'street-a')

  const portalWps = plan.waypoints.filter((w) => w.transition === 'portal')
  assert.deepEqual(portalWps.map((w) => w.index), [80, 193])
  for (const w of portalWps) {
    const prev = plan.waypoints[w.index - 1]
    assert.equal(w.edgeKind, 'portal')
    assert.notEqual(w.cellId, prev.cellId)
    assert.equal(w.cellId, streetGraph.nodes[w.nodeId].cellId)
    const arc = streetGraph.adjacency[prev.nodeId].find((a) => a.to === w.nodeId)
    assert.ok(arc && arc.kind === 'portal', 'portal waypoint must be a nav portal edge')
    approx(w.cumulativeM, prev.cumulativeM + w.segmentLengthM, 1e-12, 'cumulative recurses')
    assert.ok(w.segmentLengthM > 0)
  }
  assert.equal(plan.waypoints.filter((w) => w.transition === 'edge').length, 241)
  assert.equal(plan.waypoints.filter((w) => w.transition === 'seam').length, 0)
  for (let i = 1; i < plan.waypoints.length; i += 1) {
    approx(plan.waypoints[i].cumulativeM, plan.waypoints[i - 1].cumulativeM + plan.waypoints[i].segmentLengthM, 1e-12)
  }

  // walkBetweenS installs a path from NavWorld.findPathBetweenS and starts at waypoint 0.
  const walker = createNpcWalker(nav)
  const loaded = walker.walkBetweenS(STREET_S0, STREET_S1)
  assert.ok(loaded)
  assert.equal(loaded.waypointCount, 244)
  assert.equal(walker.state, 'walking')
  assert.equal(walker.tick, 0)
  assert.equal(walker.dtSeconds, FIXED_DT)
  assert.equal(walker.speedMps, 2)
  assert.equal(walker.stuckWindowTicks, NPC_WALKER_DEFAULT_STUCK_WINDOW_TICKS)
  assert.deepEqual(walker.position, path.points[0])
  assert.equal(walker.routeId, 'street')
  assert.equal(walker.cellId, 'street-a')
  assert.equal(walker.traveledM, 0)
  approx(walker.remainingM, plan.totalDistanceM, 1e-12)
  assert.equal(walker.events.length, 0)
  const initial = walker.step()
  assert.equal(initial.tick, 1)
  assert.equal(initial.state, 'walking')
  assert.equal(initial.waypointIndex, 0)
  assert.equal(initial.targetWaypointIndex, 1)
  approx(initial.traveledM, STEP_M, 1e-12)
  approx(initial.distanceToTargetM, plan.waypoints[1].cumulativeM - STEP_M, 1e-12)
  assert.equal(initial.events.length, 0)
  assert.equal(walker.routeId, 'street')
  assert.equal(walker.cellId, 'street-a')
  assert.ok(initial.s >= plan.waypoints[0].s && initial.s <= plan.waypoints[1].s)
})

// ===========================================================================
// 2. street end-to-end: 3 cells, 2 portals, fixed 60 Hz ticks
// ===========================================================================
test('street end-to-end via findPathBetweenS: 6,962 fixed ticks, 2 portals, 3 cells, 0 fall, 0 stuck', () => {
  const walker = createNpcWalker(nav)
  const plan = walker.walkBetweenS(STREET_S0, STREET_S1)
  assert.ok(plan)
  assert.equal(plan.expectedTicks, 6962)

  const { ticks, maxStep, lastSnap } = walkAndAudit(walker, plan)
  assert.equal(ticks, 6962)
  assert.equal(ticks, plan.expectedTicks)
  assert.equal(walker.state, 'arrived')
  assert.equal(walker.tick, 6962)
  assert.equal(lastSnap && lastSnap.state, 'arrived')
  assert.equal(lastSnap.tick, 6962)
  assert.equal(lastSnap.arrived, true)
  assert.equal(lastSnap.stuck, false)
  assert.equal(lastSnap.waypointIndex, 243)
  assert.equal(lastSnap.targetWaypointIndex, 243)
  assert.equal(lastSnap.remainingM, 0)
  assert.ok(lastSnap.progressM > 0 && lastSnap.progressM <= STEP_M + 1e-9, 'final tick consumes the remainder')
  assert.deepEqual(lastSnap.position, plan.waypoints[243].point)
  assert.equal(lastSnap.routeId, 'street')
  assert.equal(lastSnap.cellId, 'street-c')
  assert.ok(maxStep <= STEP_M + 1e-9, 'max per-tick step ' + maxStep + ' <= ' + STEP_M)
  assert.ok(maxStep > STEP_M - 1e-6, 'the walker really moved every tick')

  const tele = walker.telemetry()
  assert.equal(tele.state, 'arrived')
  assert.equal(tele.tick, 6962)
  approx(tele.simulatedSeconds, 6962 * FIXED_DT, 1e-12)
  assert.equal(tele.traveledM, plan.totalDistanceM)
  assert.equal(tele.remainingM, 0)
  assert.equal(tele.waypointIndex, 243)
  assert.equal(tele.waypointCount, 244)
  assert.equal(tele.portalsCrossed, 2)
  assert.equal(tele.cellTransitions, 2)
  assert.equal(tele.routeTransitions, 0)
  assert.equal(tele.fallEvents, 0)
  assert.equal(tele.groundedTicks, 6962)
  assert.equal(tele.ungroundedTicks, 0)
  assert.equal(tele.offPathTicks, 0)
  assert.ok(tele.maxOffPathM <= 1e-12, 'max off-path ' + tele.maxOffPathM)
  assert.ok(tele.maxVerticalErrorM <= 1e-12, 'max vertical error ' + tele.maxVerticalErrorM)
  assert.equal(tele.maxWaypointDropM, 0)
  assert.equal(tele.stuck, false)
  assert.equal(tele.stuckEvents, 0)
  assert.ok(tele.maxTicksWithoutProgress > 0 && tele.maxTicksWithoutProgress <= 10)
  assert.equal(tele.arrivedAtTick, 6962)
  assert.ok(tele.averageSpeedMps > 1.99 && tele.averageSpeedMps <= 2)
  assert.equal(tele.planKind, 'route')
  assert.equal(tele.expectedTicks, 6962)

  // Portal events: street-a -> street-b @ wp 80, street-b -> street-c @ wp 193.
  const portalEvents = walker.events.filter((e) => e.type === 'portal')
  assert.equal(portalEvents.length, 2)
  assert.deepEqual(portalEvents.map((e) => [e.fromCellId, e.toCellId]), [['street-a', 'street-b'], ['street-b', 'street-c']])
  assert.deepEqual(portalEvents.map((e) => e.waypointIndex), [80, 193])
  assert.deepEqual(portalEvents.map((e) => [e.fromNodeId, e.toNodeId]), [[241, 244], [580, 583]])
  assert.ok(portalEvents[0].tick < portalEvents[1].tick && portalEvents[1].tick < 6962)
  for (const [i, e] of portalEvents.entries()) {
    assert.equal(e.routeId, 'street')
    assert.equal(e.tick, Math.ceil(plan.waypoints[e.waypointIndex].cumulativeM / STEP_M - 1e-9), 'portal ' + i + ' tick')
    const g = nav.graph('street')
    assert.equal(g.nodes[e.fromNodeId].cellId, e.fromCellId)
    assert.equal(g.nodes[e.toNodeId].cellId, e.toCellId)
    assert.equal(g.adjacency[e.fromNodeId].find((a) => a.to === e.toNodeId).kind, 'portal')
  }
  const cellEvents = walker.events.filter((e) => e.type === 'cell')
  assert.deepEqual(cellEvents.map((e) => [e.fromCellId, e.toCellId]), [['street-a', 'street-b'], ['street-b', 'street-c']])
  assert.deepEqual(cellEvents.map((e) => e.waypointIndex), [80, 193])
  assert.equal(walker.events.filter((e) => e.type === 'route').length, 0)
  assert.equal(walker.events.filter((e) => e.type === 'fall').length, 0)
  assert.equal(walker.events.filter((e) => e.type === 'stuck').length, 0)
  assert.equal(walker.events.length, 5) // 2 cell + 2 portal + 1 arrived
  const arrived = walker.events[walker.events.length - 1]
  assert.deepEqual(arrived, { type: 'arrived', tick: 6962, waypointIndex: 243 })

  // After arrival, step() is a no-op (same tick, no events).
  const after = walker.step()
  assert.equal(after.tick, 6962)
  assert.equal(after.state, 'arrived')
  assert.equal(after.events.length, 0)
  assert.equal(walker.tick, 6962)
})

// ===========================================================================
// 3. stairs end-to-end (explicit routeId, active route stays street)
// ===========================================================================
test('stairs end-to-end via findPathBetweenS(routeId: stairs): 26,345 ticks, 11 cells, 10 portals, 0 fall, 0 stuck', () => {
  assert.equal(nav.activeRouteId, 'street')
  const path = nav.findPathBetweenS(STAIRS_S0, STAIRS_S1, { routeId: 'stairs' })
  assert.ok(path)
  assert.equal(path.cellIds.length, 11)
  assert.equal(path.cellTransitions, 10)

  const walker = createNpcWalker(nav)
  const plan = walker.walkBetweenS(STAIRS_S0, STAIRS_S1, { routeId: 'stairs' })
  assert.ok(plan)
  assert.equal(nav.activeRouteId, 'street', 'NpcWalker must not mutate NavWorld.activeRouteId')
  assert.equal(plan.waypointCount, 3263)
  approx(plan.totalDistanceM, 878.1625656729811, 1e-9, 'stairs length')
  assert.equal(plan.expectedTicks, 26345)
  assert.equal(plan.cellTransitions, 10)
  assert.equal(plan.portalCount, 10)
  assert.equal(plan.routeTransitions, 0)
  assert.equal(plan.cellIds[0], 'stairs-00')
  assert.equal(plan.cellIds[10], 'stairs-10')
  assert.deepEqual(plan.cellIds, path.cellIds)
  assert.ok(plan.maxGapM < 0.6, 'stairs max gap ' + plan.maxGapM)
  assert.ok(plan.maxDropM < 0.05, 'stairs max drop ' + plan.maxDropM)

  const last = walker.run()
  assert.equal(walker.state, 'arrived')
  assert.equal(last.tick, 26345)
  assert.equal(last.tick, plan.expectedTicks)
  assert.equal(last.waypointIndex, 3262)
  assert.deepEqual(last.position, plan.waypoints[3262].point)
  assert.equal(last.routeId, 'stairs')
  assert.equal(last.cellId, 'stairs-10')
  assert.equal(last.arrived, true)

  const tele = walker.telemetry()
  assert.equal(tele.portalsCrossed, 10)
  assert.equal(tele.cellTransitions, 10)
  assert.equal(tele.routeTransitions, 0)
  assert.equal(tele.fallEvents, 0)
  assert.equal(tele.stuck, false)
  assert.equal(tele.stuckEvents, 0)
  assert.equal(tele.groundedTicks, 26345)
  assert.equal(tele.ungroundedTicks, 0)
  assert.ok(tele.maxOffPathM <= 1e-12)
  assert.ok(tele.maxTicksWithoutProgress <= 10)

  const portalEvents = walker.events.filter((e) => e.type === 'portal')
  assert.equal(portalEvents.length, 10)
  assert.deepEqual(portalEvents.map((e) => e.toCellId), plan.cellIds.slice(1))
  assert.deepEqual(portalEvents.map((e) => e.fromCellId), plan.cellIds.slice(0, 10))
  for (const e of portalEvents) assert.equal(e.routeId, 'stairs')
  const cellEvents = walker.events.filter((e) => e.type === 'cell')
  assert.equal(cellEvents.length, 10)
  assert.equal(walker.events.length, 21) // 10 cell + 10 portal + 1 arrived
  assert.equal(walker.events.filter((e) => e.type === 'fall').length, 0)
  assert.equal(walker.events.filter((e) => e.type === 'stuck').length, 0)
  assert.equal(walker.events[walker.events.length - 1].type, 'arrived')
})

// ===========================================================================
// 4. full short hop: the smallest cross-cell path through one portal
// ===========================================================================
test('full short hop via findPathBetweenS: full-000 -> full-001 through 1 portal in 604 ticks', () => {
  const walker = createNpcWalker(nav)
  const plan = walker.walkBetweenS(215, 235, { routeId: 'full' })
  assert.ok(plan)
  assert.deepEqual(plan.cellIds, ['full-000', 'full-001'])
  assert.equal(plan.waypointCount, 20)
  assert.equal(plan.cellTransitions, 1)
  assert.equal(plan.portalCount, 1)
  assert.equal(plan.routeTransitions, 0)
  approx(plan.totalDistanceM, 20.13132466779651, 1e-9, 'full short hop length')
  assert.equal(plan.expectedTicks, 604)

  const last = walker.run()
  assert.equal(walker.state, 'arrived')
  assert.equal(last.tick, 604)
  assert.equal(last.cellId, 'full-001')
  assert.equal(last.routeId, 'full')
  assert.equal(walker.telemetry().portalsCrossed, 1)
  assert.equal(walker.telemetry().cellTransitions, 1)
  assert.equal(walker.telemetry().fallEvents, 0)
  assert.equal(walker.telemetry().stuck, false)

  const portalEvents = walker.events.filter((e) => e.type === 'portal')
  assert.equal(portalEvents.length, 1)
  assert.equal(portalEvents[0].fromCellId, 'full-000')
  assert.equal(portalEvents[0].toCellId, 'full-001')
  const g = nav.graph('full')
  assert.equal(g.nodes[portalEvents[0].fromNodeId].cellId, 'full-000')
  assert.equal(g.nodes[portalEvents[0].toNodeId].cellId, 'full-001')
  assert.equal(g.adjacency[portalEvents[0].fromNodeId].find((a) => a.to === portalEvents[0].toNodeId).kind, 'portal')
})

// ===========================================================================
// 5. full end-to-end: all 66 cells, 65 portal crossings
// ===========================================================================
test('full end-to-end via findPathBetweenS: 66 cells, 65 portal crossings, 326,626 ticks, 0 fall, 0 stuck', () => {
  const walker = createNpcWalker(nav)
  const plan = walker.walkBetweenS(FULL_S0, FULL_S1, { routeId: 'full' })
  assert.ok(plan)
  assert.equal(plan.waypointCount, 22243)
  assert.equal(plan.cellIds.length, 66)
  assert.equal(plan.cellIds[0], 'full-000')
  assert.equal(plan.cellIds[65], 'full-065')
  assert.equal(plan.cellTransitions, 65)
  assert.equal(plan.portalCount, 65)
  assert.equal(plan.routeTransitions, 0)
  assert.equal(plan.expectedTicks, 326623)
  approx(plan.totalDistanceM, 10887.407235393908, 1e-6, 'full length')
  assert.ok(plan.maxGapM > 1.5 && plan.maxGapM < 2.5, 'full max gap ' + plan.maxGapM)
  assert.ok(plan.maxDropM < 0.6, 'full max drop ' + plan.maxDropM)

  const last = walker.run()
  assert.equal(walker.state, 'arrived')
  assert.equal(last.tick, 326623)
  assert.equal(last.tick, plan.expectedTicks)
  assert.equal(last.waypointIndex, 22242)
  assert.equal(last.cellId, 'full-065')
  assert.equal(last.routeId, 'full')
  assert.equal(last.remainingM, 0)
  assert.deepEqual(last.position, plan.waypoints[22242].point)

  const tele = walker.telemetry()
  assert.equal(tele.portalsCrossed, 65)
  assert.equal(tele.cellTransitions, 65)
  assert.equal(tele.routeTransitions, 0)
  assert.equal(tele.fallEvents, 0)
  assert.equal(tele.stuck, false)
  assert.equal(tele.stuckEvents, 0)
  assert.equal(tele.groundedTicks, 326623)
  assert.equal(tele.ungroundedTicks, 0)
  assert.equal(tele.offPathTicks, 0)
  assert.ok(tele.maxOffPathM <= 1e-12)
  assert.ok(tele.maxTicksWithoutProgress <= 10)
  assert.equal(tele.arrivedAtTick, 326623)

  const portalEvents = walker.events.filter((e) => e.type === 'portal')
  assert.equal(portalEvents.length, 65)
  assert.equal(portalEvents[0].fromCellId, 'full-000')
  assert.equal(portalEvents[0].toCellId, 'full-001')
  assert.equal(portalEvents[64].fromCellId, 'full-064')
  assert.equal(portalEvents[64].toCellId, 'full-065')
  for (let i = 1; i < portalEvents.length; i += 1) {
    assert.equal(portalEvents[i].fromCellId, portalEvents[i - 1].toCellId, 'portal chain at ' + i)
    assert.ok(portalEvents[i].tick > portalEvents[i - 1].tick)
  }
  assert.equal(walker.events.filter((e) => e.type === 'cell').length, 65)
  assert.equal(walker.events.filter((e) => e.type === 'route').length, 0)
  assert.equal(walker.events.filter((e) => e.type === 'fall').length, 0)
  assert.equal(walker.events.filter((e) => e.type === 'stuck').length, 0)
  assert.equal(walker.events.length, 131) // 65 cell + 65 portal + 1 arrived
  assert.equal(walker.events[walker.events.length - 1].type, 'arrived')
})

// ===========================================================================
// 6. street -> full -> stairs: cross-route path via seam bridges
// ===========================================================================
test('street -> full -> stairs via findPathAcrossRoutes: 2 seams, 49 cell transitions, 47 portals, 233,133 ticks, 0 fall, 0 stuck', () => {
  const path = nav.findPathAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })
  assert.ok(path)
  assert.deepEqual(path.routeIds, ['street', 'full', 'stairs'])
  assert.equal(path.routeTransitions, 2)
  assert.equal(path.seamEdges.length, 2)

  const walker = createNpcWalker(nav)
  const plan = walker.walkAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })
  assert.ok(plan)
  assert.equal(plan.pathKind, 'cross-route')
  assert.equal(plan.waypointCount, 17664)
  approx(plan.totalDistanceM, 7771.077182634516, 1e-6, 'cross-route geometric length')
  assert.equal(plan.pathCost, path.cost)
  approx(plan.pathCost, 7771.577182634516, 1e-6, 'cross-route path.cost')
  // path.cost = geometric length + 2 seam crossings * 0.25 m seamPenaltyM
  approx(plan.pathCost - plan.totalDistanceM, 0.5, 1e-9, 'seam query penalty total')
  assert.equal(plan.expectedTicks, 233133)
  assert.equal(plan.cellTransitions, 49)
  assert.equal(plan.routeTransitions, 2)
  assert.equal(plan.portalCount, 47)
  assert.equal(plan.cellIds.length, 50)
  assert.deepEqual(plan.routeIds, ['street', 'full', 'stairs'])
  assert.deepEqual(plan.cellIds, path.cellIds)
  assert.equal(plan.cellIds[0], 'street-a')
  assert.equal(plan.cellIds[plan.cellIds.length - 1], 'stairs-10')
  assert.ok(plan.maxDropM < 0.6, 'cross-route max drop ' + plan.maxDropM)

  // Per-tick route context: street -> full -> stairs at the two seam arrivals.
  const routeChanges = []
  let lastRouteSeen = null
  let ticks = 0
  let lastSnap = null
  while (walker.state === 'walking') {
    lastSnap = walker.step()
    ticks += 1
    if (lastSnap.routeId !== lastRouteSeen) {
      routeChanges.push({ tick: lastSnap.tick, routeId: lastSnap.routeId, waypointIndex: lastSnap.waypointIndex, cellId: lastSnap.cellId })
      lastRouteSeen = lastSnap.routeId
    }
    if (ticks > 300000) assert.fail('cross-route walker did not finish')
  }
  assert.equal(ticks, 233133)
  assert.equal(ticks, plan.expectedTicks)
  assert.equal(walker.state, 'arrived')
  assert.equal(lastSnap.state, 'arrived')
  assert.equal(lastSnap.tick, 233133)
  assert.equal(lastSnap.waypointIndex, 17663)
  assert.equal(lastSnap.cellId, 'stairs-10')
  assert.equal(lastSnap.routeId, 'stairs')
  assert.deepEqual(lastSnap.position, plan.waypoints[17663].point)

  assert.deepEqual(routeChanges.map((c) => c.routeId), ['street', 'full', 'stairs'])
  assert.deepEqual(routeChanges.map((c) => c.waypointIndex), [0, 71, 17004])
  assert.deepEqual(routeChanges.map((c) => c.cellId), ['street-a', 'full-008', 'stairs-08'])
  assert.deepEqual(routeChanges.map((c) => c.tick), [1, 2116, 228371])
  assert.equal(plan.waypoints[71].transition, 'seam')
  assert.equal(plan.waypoints[71].routeId, 'full')
  assert.equal(plan.waypoints[17004].transition, 'seam')
  assert.equal(plan.waypoints[17004].routeId, 'stairs')
  assert.equal(plan.waypoints[70].routeId, 'street')
  assert.equal(plan.waypoints[17003].routeId, 'full')
  assert.equal(plan.waypoints[71].edgeKind, 'seam')
  assert.equal(plan.waypoints[17004].edgeKind, 'seam')

  // Seam ('route') events mirror NavWorld's seamEdges.
  const routeEvents = walker.events.filter((e) => e.type === 'route')
  assert.equal(routeEvents.length, 2)
  assert.deepEqual(routeEvents.map((e) => [e.fromRouteId, e.toRouteId]), [['street', 'full'], ['full', 'stairs']])
  assert.deepEqual(routeEvents.map((e) => [e.fromNodeId, e.toNodeId]), path.seamEdges.map((s) => [s.fromNodeId, s.toNodeId]))
  assert.deepEqual(routeEvents.map((e) => e.waypointIndex), [71, 17004])
  assert.deepEqual(routeEvents.map((e) => [e.fromCellId, e.toCellId]), [['street-a', 'full-008'], ['full-053', 'stairs-08']])
  assert.deepEqual(routeEvents.map((e) => e.tick), [2116, 228371])
  approx(routeEvents[0].distanceM, path.seamEdges[0].cost, 1e-6, 'seam 1 distance == seamEdges cost')
  approx(routeEvents[1].distanceM, path.seamEdges[1].cost, 1e-6, 'seam 2 distance == seamEdges cost')
  assert.ok(routeEvents[0].distanceM <= 0.75 && routeEvents[1].distanceM <= 0.75)

  // 48 portal crossings + 2 seam cell transitions = 50 cell transitions.
  const portalEvents = walker.events.filter((e) => e.type === 'portal')
  const cellEvents = walker.events.filter((e) => e.type === 'cell')
  assert.equal(portalEvents.length, 47)
  assert.equal(cellEvents.length, 49)
  assert.equal(cellEvents.length, plan.cellTransitions)
  assert.deepEqual(cellEvents.filter((e) => e.toCellId.startsWith('street-')), []) // P2 B2 smoothing: seam starts in street-a, no street portal on this query
  assert.ok(cellEvents.some((e) => e.toCellId === 'full-008' && e.waypointIndex === 71))
  assert.ok(cellEvents.some((e) => e.toCellId === 'stairs-08' && e.waypointIndex === 17004))
  assert.equal(cellEvents[cellEvents.length - 1].toCellId, 'stairs-10')
  assert.equal(new Set(portalEvents.map((e) => e.waypointIndex)).size, 47)
  for (const e of portalEvents) assert.equal(e.routeId, e.toCellId.split('-')[0])
  assert.equal(walker.events.length, 99) // 49 cell + 47 portal + 2 route + 1 arrived
  assert.equal(walker.events[walker.events.length - 1].type, 'arrived')
  assert.deepEqual(walker.events[walker.events.length - 1], { type: 'arrived', tick: 233133, waypointIndex: 17663 })

  const tele = walker.telemetry()
  assert.equal(tele.state, 'arrived')
  assert.equal(tele.tick, 233133)
  assert.equal(tele.traveledM, plan.totalDistanceM)
  assert.equal(tele.remainingM, 0)
  assert.equal(tele.portalsCrossed, 47)
  assert.equal(tele.cellTransitions, 49)
  assert.equal(tele.routeTransitions, 2)
  assert.equal(tele.fallEvents, 0)
  assert.equal(tele.groundedTicks, 233133)
  assert.equal(tele.ungroundedTicks, 0)
  assert.equal(tele.offPathTicks, 0)
  assert.ok(tele.maxOffPathM <= 1e-12)
  assert.ok(tele.maxVerticalErrorM <= 1e-12)
  assert.ok(tele.maxWaypointDropM < 0.6)
  assert.equal(tele.stuck, false)
  assert.equal(tele.stuckEvents, 0)
  assert.ok(tele.maxTicksWithoutProgress <= 10)
  assert.equal(tele.arrivedAtTick, 233133)
  assert.ok(tele.averageSpeedMps > 1.999 && tele.averageSpeedMps <= 2)
  assert.equal(tele.planKind, 'cross-route')
  assert.equal(tele.expectedTicks, 233133)

  // Deterministic: a second walker on the same query produces identical events/pose.
  const walker2 = createNpcWalker(nav)
  const plan2 = walker2.walkAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })
  assert.ok(plan2)
  const last2 = walker2.run()
  assert.equal(last2.tick, lastSnap.tick)
  assert.deepEqual(last2.position, lastSnap.position)
  assert.deepEqual(walker2.events, walker.events)
  assert.deepEqual(walker2.telemetry(), tele)
})

// ===========================================================================
// 6b. reverse direction: stairs -> full -> street (downhill steps stay below the fall threshold)
// ===========================================================================
test('reverse direction stairs -> full -> street: 2 seams, 49 cells, 47 portals, 0 fall (max drop 0.316 < 1.0)', () => {
  const walker = createNpcWalker(nav)
  const plan = walker.walkAcrossRoutes({ routeId: 'stairs', s: 8880 }, { routeId: 'street', s: 1660 })
  assert.ok(plan)
  assert.deepEqual(plan.routeIds, ['stairs', 'full', 'street'])
  assert.equal(plan.waypointCount, 17664)
  approx(plan.totalDistanceM, 7771.077182634516, 1e-6, 'reverse geometric length')
  approx(plan.pathCost, 7771.577182634932, 1e-6, 'reverse path.cost')
  assert.equal(plan.expectedTicks, 233133)
  assert.equal(plan.cellTransitions, 49)
  assert.equal(plan.routeTransitions, 2)
  assert.equal(plan.portalCount, 47)
  assert.equal(plan.cellIds.length, 50)
  assert.equal(plan.cellIds[0], 'stairs-10')
  assert.equal(plan.cellIds[plan.cellIds.length - 1], 'street-a')
  assert.ok(plan.maxDropM < 1.0, 'reverse max drop ' + plan.maxDropM)
  approx(plan.maxDropM, 0.316, 1e-6, 'reverse max drop = full route downhill step')

  const last = walker.run()
  assert.equal(walker.state, 'arrived')
  assert.equal(last.tick, 233133)
  assert.equal(last.routeId, 'street')
  assert.equal(last.cellId, 'street-a')
  assert.deepEqual(last.position, plan.waypoints[17663].point)

  const tele = walker.telemetry()
  assert.equal(tele.portalsCrossed, 47)
  assert.equal(tele.cellTransitions, 49)
  assert.equal(tele.routeTransitions, 2)
  assert.equal(tele.fallEvents, 0)
  assert.equal(tele.stuck, false)
  assert.equal(tele.stuckEvents, 0)
  assert.equal(tele.groundedTicks, 233133)
  assert.ok(tele.maxOffPathM <= 1e-12)
  assert.ok(tele.maxTicksWithoutProgress <= 10)

  const routeEvents = walker.events.filter((e) => e.type === 'route')
  assert.equal(routeEvents.length, 2)
  assert.deepEqual(routeEvents.map((e) => [e.fromRouteId, e.toRouteId]), [['stairs', 'full'], ['full', 'street']])
  assert.deepEqual(routeEvents.map((e) => [e.fromNodeId, e.toNodeId]), [[7636, 55987], [5191, 232]])
  assert.deepEqual(routeEvents.map((e) => e.waypointIndex), [660, 17593])
  assert.deepEqual(routeEvents.map((e) => e.tick), [4770, 231030])
  assert.equal(walker.events.filter((e) => e.type === 'portal').length, 47)
  assert.equal(walker.events.filter((e) => e.type === 'cell').length, 49)
  assert.equal(walker.events.length, 99)

  // stairs / full end-to-end in reverse also arrive with 0 falls (downhill drops <= 0.739 m).
  const revStairs = createNpcWalker(nav)
  const revStairsPlan = revStairs.walkBetweenS(STAIRS_S1, STAIRS_S0, { routeId: 'stairs' })
  assert.ok(revStairsPlan)
  assert.equal(revStairsPlan.waypointCount, 3263)
  assert.equal(revStairs.run().tick, 26345)
  assert.equal(revStairs.cellId, 'stairs-00')
  assert.equal(revStairs.telemetry().portalsCrossed, 10)
  assert.equal(revStairs.telemetry().fallEvents, 0)
  assert.equal(revStairs.telemetry().stuck, false)

  const revFull = createNpcWalker(nav)
  const revFullPlan = revFull.walkBetweenS(FULL_S1, FULL_S0, { routeId: 'full' })
  assert.ok(revFullPlan)
  assert.equal(revFullPlan.waypointCount, 22243)
  assert.equal(revFullPlan.expectedTicks, 326623)
  assert.equal(revFull.run().tick, 326623)
  assert.equal(revFull.cellId, 'full-000')
  assert.equal(revFull.telemetry().portalsCrossed, 65)
  assert.equal(revFull.telemetry().cellTransitions, 65)
  assert.equal(revFull.telemetry().fallEvents, 0)
  assert.ok(revFullPlan.maxDropM < 1.0)
})

// ===========================================================================
// 7. fixed tick independence: larger dt consumes several waypoints per tick
// ===========================================================================
test('fixed tick: larger dtSeconds keeps the same polyline/events and carries leftover budget across waypoints + portals', () => {
  const base = createNpcWalker(nav)
  const basePlan = base.walkBetweenS(STREET_S0, STREET_S1)
  const baseLast = base.run()
  assert.equal(base.tick, 6962)

  // dt = 0.2 s => 0.4 m per tick; 581 ticks instead of 6,962; same crossings.
  const coarse = createNpcWalker(nav, { dtSeconds: 0.2 })
  const coarsePlan = coarse.walkBetweenS(STREET_S0, STREET_S1)
  assert.equal(coarsePlan.expectedTicks, 581)
  const coarseLast = coarse.run()
  assert.equal(coarse.tick, 581)
  assert.equal(coarse.state, 'arrived')
  assert.deepEqual(coarseLast.position, baseLast.position)
  assert.deepEqual(eventSignature(coarse.events), eventSignature(base.events))
  assert.equal(coarse.telemetry().portalsCrossed, 2)
  assert.equal(coarse.telemetry().cellTransitions, 2)
  assert.equal(coarse.telemetry().groundedTicks, 581)
  assert.equal(coarse.telemetry().fallEvents, 0)
  assert.equal(coarse.telemetry().stuck, false)

  // dt = 60 s => 120 m per tick: tick 1 jumps ways beyond one waypoint and crosses
  // portal 80 (cum 80.113 m); tick 2 crosses portal 193 and arrives. 2 ticks total.
  const huge = createNpcWalker(nav, { dtSeconds: 60 })
  const hugePlan = huge.walkBetweenS(STREET_S0, STREET_S1)
  assert.equal(hugePlan.expectedTicks, 2)
  assert.ok(hugePlan.waypoints[80].cumulativeM <= 120, 'portal 80 lies inside tick 1 budget')
  assert.ok(hugePlan.waypoints[193].cumulativeM <= 240, 'portal 193 lies inside tick 2 budget')
  const h1 = huge.step()
  assert.equal(h1.tick, 1)
  assert.equal(h1.state, 'walking')
  assert.ok(h1.waypointIndex > 1, 'leftover budget crossed many waypoints: ' + h1.waypointIndex)
  assert.equal(h1.waypointIndex, 119)
  assert.equal(h1.cellId, 'street-b')
  assert.deepEqual(h1.events.map((e) => e.type + ':' + e.waypointIndex), ['cell:80', 'portal:80'])
  assert.equal(h1.events[1].fromCellId, 'street-a')
  assert.equal(h1.events[1].toCellId, 'street-b')
  assert.equal(h1.progressM, 120)
  const h2 = huge.step()
  assert.equal(h2.tick, 2)
  assert.equal(h2.state, 'arrived')
  assert.equal(h2.waypointIndex, 243)
  assert.deepEqual(h2.events.map((e) => e.type + ':' + e.waypointIndex), ['cell:193', 'portal:193', 'arrived:243'])
  assert.equal(h2.cellId, 'street-c')
  assert.deepEqual(h2.position, baseLast.position)
  assert.equal(huge.telemetry().portalsCrossed, 2)
  assert.equal(huge.telemetry().cellTransitions, 2)
  assert.equal(huge.telemetry().groundedTicks, 2)
  assert.equal(huge.telemetry().fallEvents, 0)
  assert.equal(huge.telemetry().stuck, false)
  assert.deepEqual(eventSignature(huge.events), eventSignature(base.events))
  assert.equal(huge.events.length, 5)

  // Every per-tick move in the 0.2 s walk stays within the fixed tick budget.
  const coarse2 = createNpcWalker(nav, { dtSeconds: 0.2 })
  coarse2.walkBetweenS(STREET_S0, STREET_S1)
  const { maxStep } = walkAndAudit(coarse2, coarse2.plan)
  assert.ok(maxStep <= 0.4 + 1e-9, 'coarse max step ' + maxStep)
})

// ===========================================================================
// 8. stuck watchdog
// ===========================================================================
test('stuck watchdog: stuckWindowTicks without minProgressM progress -> stuck event and state stuck', () => {
  const walker = createNpcWalker(nav, { speedMps: 0.01, stuckWindowTicks: 10, minProgressM: 0.2 })
  const plan = walker.walkBetweenS(1660, 1880)
  assert.ok(plan)
  assert.ok(plan.expectedTicks > 100000, 'slow walker would need >100k ticks')
  const last = walker.run(100)
  assert.equal(walker.state, 'stuck')
  assert.equal(walker.tick, 10)
  assert.equal(last.state, 'stuck')
  assert.equal(last.stuck, true)
  assert.equal(last.arrived, false)
  assert.equal(last.waypointIndex, 0)
  assert.equal(last.events.length, 1)
  assert.equal(last.events[0].type, 'stuck')
  assert.equal(last.events[0].ticksWithoutProgress, 10)
  assert.equal(last.events[0].tick, 10)
  assert.equal(last.events[0].remainingM, plan.totalDistanceM - last.traveledM)
  assert.ok(last.traveledM < 0.2, 'slow walker has not reached minProgressM: ' + last.traveledM)
  const tele = walker.telemetry()
  assert.equal(tele.stuck, true)
  assert.equal(tele.stuckEvents, 1)
  assert.equal(tele.maxTicksWithoutProgress, 10)
  assert.equal(tele.arrivedAtTick, null)
  assert.equal(tele.groundedTicks, 10)
  assert.equal(tele.fallEvents, 0)
  assert.equal(walker.events.filter((e) => e.type === 'stuck').length, 1)
  // Once stuck, step() is a no-op until a new path is loaded.
  const after = walker.step()
  assert.equal(after.tick, 10)
  assert.equal(after.state, 'stuck')
  assert.equal(after.events.length, 0)

  // A normal-speed walker keeps progress and never trips the watchdog.
  const normal = createNpcWalker(nav)
  normal.walkBetweenS(STREET_S0, STREET_S1)
  normal.run()
  assert.equal(normal.state, 'arrived')
  assert.equal(normal.telemetry().stuck, false)
  assert.equal(normal.telemetry().stuckEvents, 0)
  assert.ok(normal.telemetry().maxTicksWithoutProgress <= 10)
  assert.equal(normal.telemetry().maxTicksWithoutProgress, 6)

  // Reloading a path after stuck clears the watchdog and walks again.
  walker.loadPath(null)
  assert.equal(walker.state, 'idle')
  walker.loadPath(plan.path)
  assert.equal(walker.state, 'walking')
  assert.equal(walker.tick, 0)
  assert.equal(walker.telemetry().stuckEvents, 0)
})

// ===========================================================================
// 9. synthetic tiny NavWorld: portal + fall watchdog
// ===========================================================================
function makeTinyWorld(ys = [0, 0, 0, 0]) {
  const nodes = [
    { id: 0, x: 0, y: ys[0], z: 0, s: 0, lane: 0 },
    { id: 1, x: 1, y: ys[1], z: 0, s: 1, lane: 0 },
    { id: 2, x: 2, y: ys[2], z: 0, s: 1.5, lane: 0 },
    { id: 3, x: 3, y: ys[3], z: 0, s: 2.5, lane: 0 },
  ]
  const portalCost = Math.hypot(1, ys[1] - ys[2], 0)
  const manifest = {
    schemaVersion: 'nav-graph-v1',
    routeId: 'tiny',
    lanes: [0],
    stats: {
      cells: 2,
      stations: 4,
      nodes: 4,
      edges: 3,
      edgesByKind: { along: 2, lateral: 0, diagonal: 0, portal: 1 },
      portals: 1,
      portalEdges: 1,
    },
    cells: [
      { id: 'tiny-a', s: [0, 1], block: 'tiny-a', bytes: 0, sha256: '0', firstStation: 0, lastStation: 1, stationCount: 2, firstNodeId: 0, lastNodeId: 1, nodeCount: 2, edgeCount: 1 },
      { id: 'tiny-b', s: [1, 2.5], block: 'tiny-b', bytes: 0, sha256: '0', firstStation: 2, lastStation: 3, stationCount: 2, firstNodeId: 2, lastNodeId: 3, nodeCount: 2, edgeCount: 1 },
    ],
    portals: [{ id: 'tiny-portal', fromCell: 'tiny-a', toCell: 'tiny-b', s: 1, fromNodeIds: [1], toNodeIds: [2], edges: [[1, 2, portalCost]] }],
  }
  const blocks = [
    { schemaVersion: 'nav-cell-v1', routeId: 'tiny', cellId: 'tiny-a', s: [0, 1], firstNodeId: 0, lanes: [0], nodes: nodes.slice(0, 2), edges: [[0, 1, 1, 'along']] },
    { schemaVersion: 'nav-cell-v1', routeId: 'tiny', cellId: 'tiny-b', s: [1, 2.5], firstNodeId: 2, lanes: [0], nodes: nodes.slice(2), edges: [[2, 3, 1, 'along']] },
  ]
  return createNavWorld([{ routeId: 'tiny', manifest, blocks }], { activeRouteId: 'tiny' })
}

test('synthetic tiny world: portal + flat 0 falls; a 2 m drop step records exactly 1 fall event', () => {
  const flat = makeTinyWorld([0, 0, 0, 0])
  const w = createNpcWalker(flat)
  const plan = w.walkBetweenS(0, 2.5)
  assert.ok(plan)
  assert.equal(plan.waypointCount, 4)
  assert.equal(plan.portalCount, 1)
  assert.equal(plan.cellTransitions, 1)
  assert.equal(plan.routeTransitions, 0)
  assert.equal(plan.expectedTicks, 90)
  assert.equal(plan.maxDropM, 0)
  const last = w.run()
  assert.equal(w.state, 'arrived')
  assert.equal(last.tick, 90)
  assert.equal(last.cellId, 'tiny-b')
  assert.equal(w.telemetry().fallEvents, 0)
  assert.equal(w.telemetry().portalsCrossed, 1)
  const pe = w.events.filter((e) => e.type === 'portal')
  assert.equal(pe.length, 1)
  assert.deepEqual([pe[0].fromCellId, pe[0].toCellId], ['tiny-a', 'tiny-b'])
  assert.equal(pe[0].waypointIndex, 2)
  assert.deepEqual(w.events.map((e) => e.type), ['cell', 'portal', 'arrived'])

  // Drop node 2 by 2 m: a waypoint-to-waypoint drop > 1 m triggers the fall watchdog.
  const dropped = makeTinyWorld([0, 0, -2, -2])
  const wd = createNpcWalker(dropped)
  const planD = wd.walkBetweenS(0, 2.5)
  assert.ok(planD)
  approx(planD.maxDropM, 2, 1e-9, 'tiny drop')
  assert.equal(planD.expectedTicks, 128)
  const lastD = wd.run()
  assert.equal(wd.state, 'arrived')
  assert.equal(lastD.tick, 128)
  const teleD = wd.telemetry()
  assert.equal(teleD.fallEvents, 1)
  assert.equal(teleD.portalsCrossed, 1)
  assert.equal(teleD.stuck, false)
  const fe = wd.events.filter((e) => e.type === 'fall')
  assert.equal(fe.length, 1)
  assert.equal(fe[0].reason, 'drop')
  assert.equal(fe[0].waypointIndex, 2)
  approx(fe[0].detail, 2, 1e-9, 'fall detail')
  assert.deepEqual(wd.events.map((e) => e.type), ['fall', 'cell', 'portal', 'arrived'])
})

// ===========================================================================
// 10. validation, null paths, single-node path, bad options
// ===========================================================================
test('validation: tampered path throws; seams:false -> null; null path resets; single-node path arrives at tick 0', () => {
  const walker = createNpcWalker(nav)
  assert.equal(walker.state, 'idle')
  const idle = walker.step()
  assert.equal(idle.state, 'idle')
  assert.equal(idle.tick, 0)
  assert.deepEqual(idle.events, [])
  assert.equal(walker.telemetry().planKind, null)

  // Cross-route query with seams disabled finds nothing and leaves the walker idle.
  assert.equal(walker.walkAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 }, { seams: false }), null)
  assert.equal(walker.state, 'idle')
  assert.equal(walker.plan, null)

  const path = nav.findPathBetweenS(STREET_S0, STREET_S1)
  assert.ok(path)
  const badPoint = {
    ...path,
    points: path.points.map((p, i) => (i === 3 ? [p[0] + 0.5, p[1], p[2]] : p)),
  }
  assert.throws(() => buildNpcWalkerPlan(nav, badPoint), /does not match nav node/)
  assert.throws(() => walker.loadPath(badPoint), /does not match nav node/)
  assert.equal(walker.state, 'idle', 'a failed load must not change the walker state')
  assert.equal(walker.plan, null)

  const badNode = { ...path, nodeIds: path.nodeIds.map((id, i) => (i === 5 ? 999999 : id)) }
  assert.throws(() => buildNpcWalkerPlan(nav, badNode), /does not exist/)
  assert.throws(() => buildNpcWalkerPlan(nav, { ...path, routeId: 'nope' }), /unknown route/)
  // A cross-route path's nodeKeys must agree with nodeIds.
  const cross = nav.findPathAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })
  assert.ok(cross)
  assert.equal(buildNpcWalkerPlan(nav, cross).pathKind, 'cross-route')
  const badKey = { ...cross, nodeKeys: cross.nodeKeys.map((k, i) => (i === 0 ? 'street#999999' : k)) }
  assert.throws(() => buildNpcWalkerPlan(nav, badKey), /does not match nodeId/)

  // loadPath(null) / clear() reset state, tick and counters.
  assert.ok(walker.loadPath(path))
  walker.step()
  assert.equal(walker.tick, 1)
  // A failed query (null path) leaves the in-progress walk untouched.
  assert.equal(walker.walkAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 }, { seams: false }), null)
  assert.equal(walker.state, 'walking')
  assert.equal(walker.tick, 1)
  assert.ok(walker.plan)
  assert.equal(walker.loadPath(null), null)
  assert.equal(walker.state, 'idle')
  assert.equal(walker.tick, 0)
  assert.equal(walker.plan, null)
  assert.equal(walker.events.length, 0)
  assert.equal(walker.traveledM, 0)

  // Single-node path: arrives immediately at tick 0 with one arrived event.
  const node = nav.nearestNodeAtS(STREET_S0)
  const selfPath = nav.findPathBetweenPoints(node, node)
  assert.ok(selfPath)
  assert.equal(selfPath.nodeIds.length, 1)
  const selfPlan = walker.loadPath(selfPath)
  assert.ok(selfPlan)
  assert.equal(selfPlan.expectedTicks, 0)
  assert.equal(selfPlan.totalDistanceM, 0)
  assert.equal(walker.state, 'arrived')
  assert.equal(walker.tick, 0)
  assert.equal(walker.events.length, 1)
  assert.deepEqual(walker.events[0], { type: 'arrived', tick: 0, waypointIndex: 0 })
  const selfSnap = walker.step()
  assert.equal(selfSnap.state, 'arrived')
  assert.equal(selfSnap.tick, 0)
  assert.equal(selfSnap.waypointIndex, 0)
  assert.equal(selfSnap.targetWaypointIndex, 0)

  // Bad options are rejected at construction.
  assert.throws(() => createNpcWalker(nav, { speedMps: 0 }), /speedMps/)
  assert.throws(() => createNpcWalker(nav, { dtSeconds: -1 }), /dtSeconds/)
  assert.throws(() => createNpcWalker(nav, { stuckWindowTicks: 1.5 }), /stuckWindowTicks/)
  assert.throws(() => createNpcWalker(nav, { minProgressM: Number.NaN }), /minProgressM/)
  assert.throws(() => createNpcWalker(null), /NavWorld is required/)
  assert.ok(new NpcWalker(nav) instanceof NpcWalker)
  assert.equal(NPC_WALKER_SCHEMA, 'npc-route-walker-v1')
})