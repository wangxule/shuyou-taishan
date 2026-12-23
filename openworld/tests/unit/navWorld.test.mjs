// B4 NavWorld tests (S12): multi-route query facade over the full/street/stairs
// nav graphs; per-route connectivity; active-route switching; seam bridges and
// cross-route paths; loadNavWorld() with the verified loader.
//
// Run: node --experimental-strip-types --test tests/unit/navWorld.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  NAV_WORLD_SCHEMA,
  NavWorld,
  createNavWorld,
  graphConnectivity,
  loadNavWorld,
} from '../../src/nav/navWorld.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const NAV_DIR = path.join(DATA_DIR, 'generated', 'nav')

const world = JSON.parse(readFileSync(path.join(DATA_DIR, 'world.v2.json'), 'utf8'))
const ROUTE_ORDER = ['full', 'street', 'stairs']

function routeData(id) {
  const route = world.routes.find((r) => r.id === id)
  const manifest = JSON.parse(readFileSync(path.join(DATA_DIR, route.navigation.manifest.url), 'utf8'))
  const base = path.dirname(path.join(DATA_DIR, route.navigation.manifest.url))
  const blocks = manifest.cells.map((c) => JSON.parse(readFileSync(path.join(base, c.block), 'utf8')))
  return { routeId: id, manifest, blocks }
}

const ROUTES = ROUTE_ORDER.map(routeData)
const worldNav = createNavWorld(ROUTES, { activeRouteId: 'street' })

// ===========================================================================
// 1. construction, active route, summary, connectivity
// ===========================================================================
test('NavWorld: 3 routes registered, active route switchable, summary reports one connected component per route', () => {
  assert.equal(worldNav.schemaVersion, NAV_WORLD_SCHEMA)
  assert.deepEqual(worldNav.routeIds, ROUTE_ORDER)
  assert.equal(worldNav.activeRouteId, 'street')
  assert.equal(worldNav.summary().activeRouteId, 'street')
  assert.deepEqual(worldNav.summary().routes.map((r) => r.routeId), ROUTE_ORDER)
  assert.equal(worldNav.summary().routes.find((r) => r.active).routeId, 'street')
  worldNav.setActiveRoute('stairs')
  assert.equal(worldNav.activeRouteId, 'stairs')
  assert.equal(worldNav.graph().nodes.length, 9801)
  assert.equal(worldNav.manifest().routeId, 'stairs')
  worldNav.setActiveRoute('street')
  assert.throws(() => worldNav.setActiveRoute('nope'), /unknown route/)
  assert.throws(() => worldNav.graph('nope'), /unknown route/)
  assert.equal(worldNav.hasRoute('full'), true)
  assert.equal(worldNav.hasRoute('nope'), false)

  const expected = {
    full: { nodes: 66738, cells: 66, edges: 200207, portals: 65, portalEdges: 455 },
    street: { nodes: 738, cells: 3, edges: 2207, portals: 2, portalEdges: 14 },
    stairs: { nodes: 9801, cells: 11, edges: 29396, portals: 10, portalEdges: 70 },
  }
  for (const r of worldNav.summary().routes) {
    const e = expected[r.routeId]
    assert.equal(r.nodes, e.nodes)
    assert.equal(r.cells, e.cells)
    assert.equal(r.edges, e.edges)
    assert.equal(r.portals, e.portals)
    assert.equal(r.portalEdges, e.portalEdges)
    assert.deepEqual(r.connectivity, { routeId: r.routeId, nodes: e.nodes, reached: e.nodes, components: 1, allConnected: true })
  }
})

test('connectivity: street 738/738, stairs 9801/9801, full 66738/66738 — every node reachable from node 0', () => {
  assert.deepEqual(graphConnectivity(worldNav.graph('street'), 'street'), { routeId: 'street', nodes: 738, reached: 738, components: 1, allConnected: true })
  assert.deepEqual(graphConnectivity(worldNav.graph('stairs'), 'stairs'), { routeId: 'stairs', nodes: 9801, reached: 9801, components: 1, allConnected: true })
  assert.deepEqual(graphConnectivity(worldNav.graph('full'), 'full'), { routeId: 'full', nodes: 66738, reached: 66738, components: 1, allConnected: true })
  assert.equal(worldNav.connectivity().routeId, 'street')
  assert.equal(worldNav.connectivity('stairs').allConnected, true)
})

// ===========================================================================
// 2. route-scoped queries: active route default, explicit routeId, cross-cell A*
// ===========================================================================
test('findPathBetweenS: street (3 cells) and stairs (11 cells) are end-to-end traversable', () => {
  const streetRoute = world.routes.find((r) => r.id === 'street')
  const p = worldNav.findPathBetweenS(streetRoute.sMin + 1.3, streetRoute.sMax - 1.2)
  assert.ok(p, 'street path')
  assert.equal(p.routeId, 'street')
  assert.deepEqual(p.cellIds, ['street-a', 'street-b', 'street-c'])
  assert.equal(p.cellTransitions, 2)
  assert.ok(p.nodeIds.length > 200)
  assert.ok(p.cost > 220 && p.cost < 240, 'street cost ' + p.cost)
  assert.ok(p.expanded > 0 && p.expanded <= 738)
  // explicit routeId works while another route is active
  assert.equal(worldNav.activeRouteId, 'street')
  const stairsRoute = world.routes.find((r) => r.id === 'stairs')
  const s = worldNav.findPathBetweenS(stairsRoute.sMin + 0.3, stairsRoute.sMax - 0.3, { routeId: 'stairs' })
  assert.ok(s, 'stairs path')
  assert.equal(s.routeId, 'stairs')
  assert.equal(s.cellIds.length, 11)
  assert.equal(s.cellIds[0], 'stairs-00')
  assert.equal(s.cellIds[10], 'stairs-10')
  assert.equal(s.cellTransitions, 10)
  assert.ok(s.nodeIds.length > 3000)
  assert.ok(s.cost > 850 && s.cost < 900, 'stairs cost ' + s.cost)
})

test('findPath / nearestNode / nearestNodeAtS: active-route default + explicit routeId + cross-cell boundary', () => {
  // default (active) = street
  assert.equal(worldNav.nearestNodeAtS(1700).cellId, 'street-a')
  const a = worldNav.nearestNodeAtS(1750)
  assert.equal(a.cellId, 'street-b')
  const b = worldNav.nearestNodeAtS(1800)
  const p = worldNav.findPath(a.id, b.id)
  assert.equal(p.routeId, 'street')
  assert.deepEqual(p.cellIds, ['street-b'])
  // explicit routeId = full: cross one full cell boundary (P2: 222.765 m after the Daimiao detour)
  const c0 = worldNav.nearestNodeAtS(215, { routeId: 'full' })
  const c1 = worldNav.nearestNodeAtS(230, { routeId: 'full' })
  const pf = worldNav.findPath(c0.id, c1.id, { routeId: 'full' })
  assert.ok(pf)
  assert.deepEqual(pf.cellIds, ['full-000', 'full-001'])
  assert.equal(pf.cellTransitions, 1)
  // nearestNode with point & routeId; nearestNode without routeId uses active (street)
  const mid = worldNav.manifest('full').cells[0]
  const node = worldNav.nearestNodeAtS((mid.s[0] + mid.s[1]) / 2, { routeId: 'full', lane: 2 })
  assert.equal(node.lane, 2)
  assert.equal(node.cellId, 'full-000')
  const viaPoint = worldNav.nearestNode([node.x, node.y, node.z], { routeId: 'full' })
  assert.equal(viaPoint.id, node.id)
  // findPathBetweenPoints across street-a -> street-c
  const pa = worldNav.findPathBetweenPoints(worldNav.nearestNodeAtS(1660).x !== undefined ? [worldNav.nearestNodeAtS(1660).x, worldNav.nearestNodeAtS(1660).y, worldNav.nearestNodeAtS(1660).z] : [0, 0, 0],
    [worldNav.nearestNodeAtS(1880).x, worldNav.nearestNodeAtS(1880).y, worldNav.nearestNodeAtS(1880).z])
  assert.ok(pa && pa.cellIds.length === 3)
})

// ===========================================================================
// 3. seam bridges + union connectivity (cross-route)
// ===========================================================================
test('seam bridges: full|street 414 + full|stairs 6283, max bridge distance <= 0.75 m; union of all routes = 1 component', () => {
  const seams = worldNav.computeSeams()
  const byPair = Object.fromEntries(seams.map((s) => [s.pair, s]))
  assert.deepEqual(Object.keys(byPair).sort(), ['full|stairs', 'full|street'])
  assert.equal(byPair['full|street'].bridges, 414)
  assert.equal(byPair['full|stairs'].bridges, 6283)
  for (const s of seams) {
    assert.equal(s.maxDistanceM, 0.75)
    assert.ok(s.maxBridgeDistanceM <= 0.75)
    assert.ok(s.maxBridgeDistanceM > 0)
  }
  assert.equal(worldNav.seams().length, 2)

  const union = worldNav.unionConnectivity({ seams: true })
  assert.deepEqual(union, { nodes: 77277, reached: 77277, components: 1, allConnected: true, seams: true })
  const noSeams = worldNav.unionConnectivity({ seams: false })
  assert.equal(noSeams.allConnected, false)
  assert.equal(noSeams.components, 3)
  assert.equal(noSeams.reached, 66738) // state 0 = full node 0; only the full route is reachable without seams
  assert.equal(noSeams.nodes, 77277)
})

test('cross-route path street -> full -> stairs via seam bridges (2 seam crossings); seams:false -> null', () => {
  const p = worldNav.findPathAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })
  assert.ok(p, 'cross-route path must exist with seams')
  assert.deepEqual(p.routeIds, ['street', 'full', 'stairs'])
  assert.equal(p.routeTransitions, 2)
  assert.equal(p.seamEdges.length, 2)
  assert.equal(p.seamEdges[0].fromRouteId, 'street')
  assert.equal(p.seamEdges[0].toRouteId, 'full')
  assert.equal(p.seamEdges[1].fromRouteId, 'full')
  assert.equal(p.seamEdges[1].toRouteId, 'stairs')
  for (const e of p.seamEdges) assert.ok(e.cost > 0 && e.cost <= 0.75)
  assert.equal(p.nodeKeys.length, p.nodeIds.length)
  assert.equal(p.nodeKeys[0].split('#')[0], 'street')
  assert.equal(p.nodeKeys[p.nodeKeys.length - 1].split('#')[0], 'stairs')
  // P2 B2 smoothing: the street→full seam is now taken from street-a (wp 4); no street-b portal on this query.
  assert.ok(p.cellIds.includes('street-a'))
  assert.equal(p.cellIds.includes('street-b'), false)
  assert.ok(p.cellIds.includes('full-008') && p.cellIds.includes('full-053'))
  assert.ok(p.cellIds.includes('stairs-08') && p.cellIds.includes('stairs-10'))
  assert.ok(p.cost > 7500 && p.cost < 8000, 'cross-route cost ' + p.cost)
  assert.ok(p.expanded > 0)
  // same-route endpoint query uses the per-route A* (no seam crossing)
  const same = worldNav.findPathAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'street', s: 1880 })
  assert.ok(same)
  assert.deepEqual(same.routeIds, ['street'])
  assert.equal(same.routeTransitions, 0)
  assert.equal(same.seamEdges.length, 0)
  // seams disabled: different routes are independent graphs
  assert.equal(worldNav.findPathAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 }, { seams: false }), null)
  // unreachable endpoint -> null
  assert.equal(worldNav.findPathAcrossRoutes({ routeId: 'street', nodeId: 999999 }, { routeId: 'stairs', s: 8880 }), null)
})

// ===========================================================================
// 4. loadNavWorld(): same verified loader WorldStreamer uses
// ===========================================================================
function diskFetch(url) {
  const rel = String(url).replace(/^\.\//, '')
  const buf = readFileSync(path.join(ROOT, rel))
  return Promise.resolve(new Response(buf, { status: 200, headers: { 'content-type': 'application/json' } }))
}

test('loadNavWorld: fetches + verifies 3 manifests + 80 blocks via the verified loader and builds the same NavWorld', async () => {
  const loaded = await loadNavWorld(world.routes, { baseUrl: './public/data/', fetchImpl: diskFetch, activeRouteId: 'stairs' })
  assert.deepEqual(loaded.routeIds, ROUTE_ORDER)
  assert.equal(loaded.activeRouteId, 'stairs')
  assert.equal(loaded.graph('street').nodes.length, 738)
  assert.equal(loaded.graph('stairs').nodes.length, 9801)
  assert.equal(loaded.graph('full').nodes.length, 66738)
  assert.equal(loaded.connectivity('street').allConnected, true)
  assert.equal(loaded.connectivity('stairs').allConnected, true)
  const p = loaded.findPathBetweenS(8252, 8889)
  assert.equal(p.routeId, 'stairs')
  assert.equal(p.cellIds.length, 11)
  const union = loaded.unionConnectivity()
  assert.equal(union.allConnected, true)
  assert.equal(union.nodes, 77277)
})

test('loadNavWorld rejects a tampered block (sha mismatch) and a route with partial navigation', async () => {
  const tamperedFetch = (url) => {
    const rel = String(url).replace(/^\.\//, '')
    const buf = readFileSync(path.join(ROOT, rel))
    if (rel.endsWith('street-a.nav.json')) {
      // same byte length, different content -> sha256 mismatch (not a bytes mismatch)
      const text = buf.toString('utf8').replace('"lane":0', '"lane":1')
      assert.equal(Buffer.byteLength(text, 'utf8'), buf.length)
      return Promise.resolve(new Response(text, { status: 200 }))
    }
    return Promise.resolve(new Response(buf, { status: 200 }))
  }
  await assert.rejects(() => loadNavWorld(world.routes, { baseUrl: './public/data/', fetchImpl: tamperedFetch }), /sha256 mismatch/)

  // a route with route.navigation but a missing cell layer is a partial load -> reject
  const partial = structuredClone(world.routes)
  const stairs = partial.find((r) => r.id === 'stairs')
  stairs.cells[0].layers.navigation = null
  await assert.rejects(() => loadNavWorld(partial, { baseUrl: './public/data/', fetchImpl: diskFetch }), /has no navigation layer/)
})
