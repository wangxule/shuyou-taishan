// B4 all-routes navigation integration tests (S12): canonical world.v2.json carries
// navigation layers + navigation gates for ALL THREE routes: full 66 + street 3 +
// stairs 11 = 80 cells. Covers nav manifests/blocks, nav-source projection, attach
// determinism, navigation loader, manifest reader, streaming contract and validator.
//
// Run: node --experimental-strip-types --test tests/unit/b4Navigation.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createNavGraph } from '../../src/nav/navGraph.ts'
import { navSourceProjection } from '../../scripts/build-nav-graph.mjs'
import { attachNavigationToWorld } from '../../scripts/b4-nav-layer.mjs'
import { createNavigationLayerLoader, loadNavigationManifest } from '../../src/world/navigationLoader.ts'
import { validateStreamingContract } from '../../src/world/worldDatabase.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const CANON_CONTENT_HASH = '4997064cd74b8e0d'
const CANON_SHA256 = 'e3bb50e0d4cd00361419b9d9ebe7bcccb50e6115d10815655b8cf6140a5846a3'
const CANON_BYTES = 818912
const S10_PROJ_SHA256 = '86f7ceedb23b85e9fe0a4531841e42e1bb9618e171250f5ed6d172b807f90a7e'
const S10_PROJ_CONTENT_HASH = 'd135e527ef515fde'

// Expected per-route nav stats (S12: full unchanged from S11; street/stairs new).
const ROUTE_EXPECT = {
  full: { cells: 66, stations: 22246, nodes: 66738, edges: 200207, intra: 199752, portals: 65, portalEdges: 455, manifestUrl: 'generated/nav/manifest.json', manifestBytes: 91323, manifestSha16: 'cfb15ec71e066e56', blocksBytes: 13421619 },
  street: { cells: 3, stations: 246, nodes: 738, edges: 2207, intra: 2193, portals: 2, portalEdges: 14, manifestUrl: 'generated/nav/street/manifest.json', manifestBytes: 7085, manifestSha16: '4066df6901ca9e5f', blocksBytes: 135676 },
  stairs: { cells: 11, stations: 3267, nodes: 9801, edges: 29396, intra: 29326, portals: 10, portalEdges: 70, manifestUrl: 'generated/nav/stairs/manifest.json', manifestBytes: 17253, manifestSha16: '54bb839a2c419e7b', blocksBytes: 1906235 },
}
const ROUTE_IDS = ['full', 'street', 'stairs']

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (buf) => sha256(buf).slice(0, 16)
const dataUrl = (buf) => 'data:application/json;base64,' + Buffer.from(buf).toString('base64')

const canonicalBuf = readFileSync(path.join(DATA_DIR, 'world.v2.json'))
const canonical = JSON.parse(canonicalBuf.toString('utf8'))
const stagedBuf = readFileSync(path.join(DATA_DIR, 'world.v2.b4.json'))
const staged = JSON.parse(stagedBuf.toString('utf8'))
const routeOf = (id) => canonical.routes.find((r) => r.id === id)

function navData(id) {
  const route = routeOf(id)
  const manifestBuf = readFileSync(path.join(DATA_DIR, route.navigation.manifest.url))
  const manifest = JSON.parse(manifestBuf.toString('utf8'))
  const blocks = route.cells.map((cell) => JSON.parse(readFileSync(path.join(DATA_DIR, cell.layers.navigation.records[0].url), 'utf8')))
  return { route, manifestBuf, manifest, blocks }
}

const NAV = Object.fromEntries(ROUTE_IDS.map((id) => [id, navData(id)]))

// ===========================================================================
// 1. canonical snapshot is the S12 all-routes nav cutover snapshot
// ===========================================================================
test('canonical world.v2.json is the S12 all-routes nav snapshot (80 nav layers, 3 navigation gates); projection restores S10 pre-B4', () => {
  assert.equal(canonical.contentHash, CANON_CONTENT_HASH)
  assert.equal(sha256(canonicalBuf), CANON_SHA256)
  assert.equal(canonicalBuf.length, CANON_BYTES)
  assert.equal(canonical.contentHash, sha16(Buffer.from(JSON.stringify(canonical.routes))))
  const counts = {}
  for (const route of canonical.routes) {
    counts[route.id] = route.cells.length
    assert.deepEqual(route.streaming.requiredLayers, ['gameplay', 'collision', 'navigation'], route.id + ' requiredLayers')
    assert.equal('legacyRequired' in route.streaming, false, route.id + ' legacyRequired must be gone')
    assert.equal(route.navigation?.format, 'nav-graph-v1', route.id + ' route.navigation')
    assert.equal(route.navigation.routeId, route.id)
    for (const cell of route.cells) {
      assert.equal(cell.layers.navigation?.format, 'nav-cell-v1', cell.id + ' nav layer')
      assert.equal(cell.contentHash, sha16(Buffer.from(JSON.stringify(cell.layers))), cell.id + ' contentHash')
    }
  }
  assert.deepEqual(counts, { street: 3, stairs: 11, full: 66 })
  assert.equal(canonical.routes.reduce((sum, r) => sum + r.cells.filter((c) => c.layers.navigation).length, 0), 80)

  const proj = navSourceProjection(canonical)
  assert.equal(proj.bytes, 826271)
  assert.equal(proj.sha256, S10_PROJ_SHA256)
  assert.equal(proj.contentHash, S10_PROJ_CONTENT_HASH)
  assert.equal(proj.strippedNavLayers, 80)
  assert.equal(proj.strippedRouteMetadata, 3)
  assert.equal(sha256(Buffer.from(proj.text)), proj.sha256)
  // fixed point: re-projecting the stripped world is the identity (S10 pre-B4 canonical)
  const before = navSourceProjection(JSON.parse(proj.text))
  assert.equal(before.text, proj.text)
  assert.equal(before.strippedNavLayers, 0)
  assert.equal(before.strippedRouteMetadata, 0)
})

// ===========================================================================
// 2. all 3 nav manifests + 80 nav-cell-v1 blocks match the canonical world
// ===========================================================================
test('all-route nav manifests + 80 blocks: hashes, stats, portals and end-to-end A* match canonical', () => {
  assert.equal(staged.contentHash, canonical.contentHash)
  assert.equal(sha256(stagedBuf), sha256(canonicalBuf))
  assert.deepEqual(staged.routes, canonical.routes)

  let totalBlocks = 0
  let totalNodes = 0
  let totalIntraEdges = 0
  let totalPortals = 0
  let totalPortalEdges = 0
  let totalNavBytes = 0
  for (const id of ROUTE_IDS) {
    const exp = ROUTE_EXPECT[id]
    const { route, manifestBuf, manifest, blocks } = NAV[id]
    const nv = route.navigation
    assert.equal(nv.manifest.url, exp.manifestUrl)
    assert.equal(nv.manifest.bytes, manifestBuf.length)
    assert.equal(manifestBuf.length, exp.manifestBytes)
    assert.equal(nv.manifest.sha256, sha16(manifestBuf))
    assert.equal(nv.manifest.sha256, exp.manifestSha16)
    assert.equal(nv.manifest.schemaVersion, 'nav-graph-v1')
    assert.equal(manifest.schemaVersion, 'nav-graph-v1')
    assert.equal(manifest.routeId, id)
    assert.equal(manifest.cells.length, exp.cells)
    assert.equal(manifest.checks.allPassed, true)
    assert.equal(manifest.checks.connectedComponents, 1)
    assert.equal(manifest.checks.largestComponentNodes, exp.nodes)
    assert.equal(manifest.checks.duplicateEdges, 0)
    assert.equal(manifest.checks.costErrors, 0)
    assert.deepEqual(manifest.stats, nv.stats)
    assert.equal(manifest.stats.cells, exp.cells)
    assert.equal(manifest.stats.stations, exp.stations)
    assert.equal(manifest.stats.nodes, exp.nodes)
    assert.equal(manifest.stats.edges, exp.edges)
    assert.equal(manifest.stats.edgesByKind.portal, exp.portalEdges)
    assert.equal(manifest.stats.portals, exp.portals)
    assert.equal(manifest.stats.portalEdges, exp.portalEdges)
    assert.equal(nv.portals, exp.portals)
    assert.equal(nv.portalEdges, exp.portalEdges)
    assert.equal(manifest.portals.length, exp.portals)
    assert.equal(manifest.sources.world.sourceProjection, 'nav-source-v1')
    assert.equal(manifest.sources.world.sha256, S10_PROJ_SHA256)
    assert.equal(manifest.sources.world.contentHash, S10_PROJ_CONTENT_HASH)
    assert.equal(manifest.sources.world.routeId, id)

    let navBytes = 0
    let nodeCount = 0
    let edgeCount = 0
    let portalEdgeCount = 0
    for (let i = 0; i < route.cells.length; i += 1) {
      const cell = route.cells[i]
      const ms = manifest.cells[i]
      const nl = cell.layers.navigation
      assert.equal(cell.id, ms.id)
      assert.equal(nl.bytes, ms.bytes)
      assert.equal(nl.nodes, ms.nodeCount)
      assert.equal(nl.edges, ms.edgeCount)
      assert.equal(nl.firstNodeId, ms.firstNodeId)
      assert.equal(nl.lastNodeId, ms.lastNodeId)
      assert.deepEqual(nl.lanes, manifest.lanes)
      assert.equal(nl.records.length, 1)
      const rec = nl.records[0]
      assert.equal(rec.schemaVersion, 'nav-cell-v1')
      assert.equal(rec.url, nv.manifest.url.replace(/\/[^/]+$/, '') + '/' + ms.block)
      assert.equal(rec.bytes, ms.bytes)
      assert.equal(rec.sha256, ms.sha256.slice(0, 16))
      assert.equal(rec.sha256Full, ms.sha256)
      const buf = readFileSync(path.join(DATA_DIR, rec.url))
      assert.equal(buf.length, rec.bytes)
      assert.equal(sha256(buf), rec.sha256Full)
      assert.equal(buf.length, ms.bytes)
      const block = blocks[i]
      assert.equal(block.schemaVersion, 'nav-cell-v1')
      assert.equal(block.routeId, id)
      assert.equal(block.cellId, cell.id)
      assert.deepEqual(block.s, cell.s)
      assert.equal(block.nodes.length, ms.nodeCount)
      assert.equal(block.edges.length, ms.edgeCount)
      assert.equal(block.nodes[0].id, block.firstNodeId)
      assert.equal(block.nodes[block.nodes.length - 1].id, ms.lastNodeId)
      navBytes += rec.bytes
      nodeCount += block.nodes.length
      edgeCount += block.edges.length
    }
    assert.equal(navBytes, exp.blocksBytes)
    assert.equal(nodeCount, exp.nodes)
    assert.equal(edgeCount, exp.intra)
    for (const p of manifest.portals) portalEdgeCount += p.edges.length
    assert.equal(portalEdgeCount, exp.portalEdges)

    // the blocks + manifest rebuild the route graph; every route is fully connected
    const graph = createNavGraph(manifest, blocks)
    assert.equal(graph.nodes.length, exp.nodes)
    assert.equal(graph.edgeCount, exp.edges)
    const seen = new Uint8Array(graph.nodes.length)
    const q = [0]
    seen[0] = 1
    for (let h = 0; h < q.length; h += 1) for (const a of graph.adjacency[q[h]]) if (!seen[a.to]) { seen[a.to] = 1; q.push(a.to) }
    assert.equal(q.length, exp.nodes, id + ' all nodes reachable from node 0')

    totalBlocks += route.cells.length
    totalNodes += nodeCount
    totalIntraEdges += edgeCount
    totalPortals += manifest.portals.length
    totalPortalEdges += portalEdgeCount
    totalNavBytes += navBytes
  }
  assert.deepEqual({ totalBlocks, totalNodes, totalIntraEdges, totalPortals, totalPortalEdges, totalNavBytes }, {
    totalBlocks: 80, totalNodes: 77277, totalIntraEdges: 231271, totalPortals: 77, totalPortalEdges: 539, totalNavBytes: 15463530,
  })

  // A* end-to-end on each route: street 3 cells, stairs 11 cells, full 66 cells
  for (const [id, cells, transitions] of [['street', 3, 2], ['stairs', 11, 10], ['full', 66, 65]]) {
    const graph = createNavGraph(NAV[id].manifest, NAV[id].blocks)
    const start = graph.nearestNodeAtS(routeOf(id).sMin + 0.5)
    const goal = graph.nearestNodeAtS(routeOf(id).sMax - 0.2)
    const p = graph.findPath(start.id, goal.id)
    assert.ok(p, id + ' end-to-end path')
    assert.equal(p.cellIds.length, cells, id + ' cells on path')
    assert.equal(p.cellTransitions, transitions, id + ' transitions')
  }
  assert.ok(Math.abs(createNavGraph(NAV.full.manifest, NAV.full.blocks).findPath(
    createNavGraph(NAV.full.manifest, NAV.full.blocks).nearestNodeAtS(1).id,
    createNavGraph(NAV.full.manifest, NAV.full.blocks).nearestNodeAtS(9903.323787918433).id,
  ).cost - 10888.496369573317) < 1e-6)
})

// ===========================================================================
// 3. attach determinism: pre-nav projection -> canonical bytes
// ===========================================================================
test('attachNavigationToWorld(pre-nav projection) reproduces canonical world deterministically', async () => {
  const preNav = JSON.parse(navSourceProjection(canonical).text)
  assert.equal(preNav.contentHash, S10_PROJ_CONTENT_HASH)
  const clone = structuredClone(preNav)
  const summary = await attachNavigationToWorld(clone, { dataDir: DATA_DIR, writeFiles: false, requireNavigation: true })
  // W23 rebuild: preNavStreaming budgets now match streaming budgets (full 128/192 MiB) and the attach order is canonical,
  // so attachNavigationToWorld reproduces the canonical world byte-for-byte.
  assert.equal(clone.contentHash, canonical.contentHash)
  // W37: the nav-source projection explicitly strips the top-level interiors block (not route nav source);
  // re-attach it from canonical before the byte comparison. W44: w44Shoulder was appended to the canonical top level after
  // interiors; restoring interiors must re-append w44Shoulder after it to keep canonical key order (byte comparison is order-sensitive).
  if (canonical.interiors !== undefined && clone.interiors === undefined) {
    const w44s = clone.w44Shoulder
    if (w44s !== undefined) delete clone.w44Shoulder
    clone.interiors = JSON.parse(JSON.stringify(canonical.interiors))
    if (w44s !== undefined) clone.w44Shoulder = w44s
  }
  assert.equal(JSON.stringify(clone, null, 1) + '\n', canonicalBuf.toString('utf8'))
  assert.equal(summary.cells, 80)
  assert.equal(summary.nodes, 77277)
  assert.equal(summary.edges, 231271)
  assert.equal(summary.portals, 77)
  assert.equal(summary.portalEdges, 539)
  assert.equal(summary.navBytes, 15463530)
  assert.deepEqual(summary.requiredLayers, ['gameplay', 'collision', 'navigation'])
  assert.deepEqual(summary.routeIds, ROUTE_IDS)
  assert.equal(summary.routes.length, 3)
  for (const r of summary.routes) {
    assert.equal(r.manifest.sha256, ROUTE_EXPECT[r.routeId].manifestSha16)
    assert.equal(r.manifest.bytes, ROUTE_EXPECT[r.routeId].manifestBytes)
    assert.deepEqual(r.requiredLayers, ['gameplay', 'collision', 'navigation'])
  }
  assert.equal(summary.manifests.full.sha256, ROUTE_EXPECT.full.manifestSha16)
  assert.equal(summary.manifests.street.sha256, ROUTE_EXPECT.street.manifestSha16)
  assert.equal(summary.manifests.stairs.sha256, ROUTE_EXPECT.stairs.manifestSha16)
  // already-attached world is rejected
  await assert.rejects(() => attachNavigationToWorld(structuredClone(canonical), { dataDir: DATA_DIR, writeFiles: false }), /already has navigation metadata/)
})

// ===========================================================================
// 4. navigation layer loader: all routes / 80 blocks use the same nav-cell-v1 contract
// ===========================================================================
function loaderInput(cell, recordOverride = null) {
  const rec = recordOverride ?? cell.layers.navigation.records[0]
  const buf = readFileSync(path.join(DATA_DIR, cell.layers.navigation.records[0].url))
  return {
    cell,
    layer: 'navigation',
    format: 'nav-cell-v1',
    records: [{ ...rec, resolvedUrl: dataUrl(buf) }],
    attempt: 1,
    signal: new AbortController().signal,
    onProgress() {},
  }
}

test('createNavigationLayerLoader loads + verifies street/stairs/full nav-cell-v1 blocks', async () => {
  const loader = createNavigationLayerLoader({ verifyRecord: true })
  for (const [id, cellId] of [['street', 'street-a'], ['stairs', 'stairs-00'], ['full', 'full-000']]) {
    const cell = routeOf(id).cells.find((c) => c.id === cellId)
    const input = loaderInput(cell)
    const resource = await loader.load(input)
    assert.equal(resource.cellId, cellId)
    assert.equal(resource.routeId, id)
    assert.equal(resource.nodes, cell.layers.navigation.nodes)
    assert.equal(resource.edges, cell.layers.navigation.edges)
    assert.equal(resource.bytes, cell.layers.navigation.bytes)
    assert.equal(resource.block.schemaVersion, 'nav-cell-v1')
    assert.equal(resource.block.nodes[0].id, cell.layers.navigation.firstNodeId)
    assert.doesNotThrow(() => loader.validate(resource, input))
    loader.dispose(resource)
  }
})

test('navigation loader rejects sha256 mismatch and layer/block count mismatch (street)', async () => {
  const streetCell = routeOf('street').cells[0]
  const loader = createNavigationLayerLoader({ verifyRecord: true })
  const bad = loaderInput(streetCell, { ...streetCell.layers.navigation.records[0], sha256: 'deadbeefdeadbeef' })
  await assert.rejects(() => loader.load(bad), /sha256 mismatch/)
  const cell = structuredClone(streetCell)
  cell.layers.navigation.nodes = 9999
  await assert.rejects(() => loader.load(loaderInput(cell)), /nodes 9999 != block 243/)
  const loader2 = createNavigationLayerLoader({ verifyRecord: false })
  await assert.rejects(() => loader2.load(loaderInput(cell)), /nodes 9999 != block 243/)
})

test('loadNavigationManifest reads + verifies street and stairs nav-graph-v1 manifests', async () => {
  for (const id of ['street', 'stairs', 'full']) {
    const route = structuredClone(routeOf(id))
    const buf = readFileSync(path.join(DATA_DIR, route.navigation.manifest.url))
    route.navigation.manifest.url = dataUrl(buf)
    const got = await loadNavigationManifest(route)
    assert.equal(got.manifest.schemaVersion, 'nav-graph-v1')
    assert.equal(got.manifest.routeId, id)
    assert.equal(got.manifest.portals.length, ROUTE_EXPECT[id].portals)
    assert.equal(got.manifest.cells.length, ROUTE_EXPECT[id].cells)
    assert.equal(got.bytes, buf.length)
    assert.equal(got.sha256, sha256(buf))
    const bad = structuredClone(route)
    bad.navigation.manifest.sha256 = '0000000000000000'
    await assert.rejects(() => loadNavigationManifest(bad), /sha256 mismatch/)
  }
})

// ===========================================================================
// 5. worldDatabase streaming contract: canonical has NO legacy route warnings
// ===========================================================================
test('validateStreamingContract: canonical all-route gate has 0 warnings; W23 pre-nav projection keeps requiredLayers -> missing-required-layer', () => {
  assert.deepEqual(validateStreamingContract(canonical), [])
  const preNav = JSON.parse(navSourceProjection(canonical).text)
  // W23 rebuild (w23-rebake-world.mjs) carried streaming.requiredLayers ['collision','navigation'] through the pre-nav
  // projection (preNavStreaming now equals the post-attach requiredLayers; S16 still had legacy ['collision']).
  // So validateStreamingContract(preNav) no longer emits 3 legacy-steps-missing warnings: it throws missing-required-layer.
  assert.deepEqual(preNav.routes.map((r) => r.streaming.requiredLayers), [['gameplay', 'collision', 'navigation'], ['gameplay', 'collision', 'navigation'], ['gameplay', 'collision', 'navigation']])
  assert.throws(() => validateStreamingContract(preNav), /missing-required-layer: route street cell street-a declares required layer navigation/)
})

// ===========================================================================
// 6. validate-world accepts the canonical all-route nav world and rejects tamper
// ===========================================================================
function validateWorldWith(worldObj) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'b4-nav-test-'))
  try {
    const reportPath = path.join(tmp, 'report.json')
    const tw = path.join(tmp, 'world.json')
    writeFileSync(tw, JSON.stringify(worldObj, null, 2) + '\n')
    const stations = JSON.parse(readFileSync(path.join(ROOT, 'world-src', 'route-stations.json'), 'utf8'))
    stations.snapshot.worldV2.contentHash = worldObj.contentHash
    const tsp = path.join(tmp, 'stations.json')
    writeFileSync(tsp, JSON.stringify(stations, null, 2) + '\n')
    const res = spawnSync(process.execPath, ['scripts/validate-world.mjs', '--world', tw, '--data-dir', DATA_DIR, '--stations', tsp, '--report', reportPath], { cwd: ROOT, encoding: 'utf8' })
    const report = res.status === 0 ? JSON.parse(readFileSync(reportPath, 'utf8')) : null
    return { status: res.status, out: (res.stderr || '') + (res.stdout || ''), report }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
function reseal(worldObj) {
  for (const route of worldObj.routes) for (const cell of route.cells) cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
  worldObj.contentHash = sha16(Buffer.from(JSON.stringify(worldObj.routes)))
  return worldObj
}

test('validate-world accepts the canonical all-route nav world (3 nav routes / 80 blocks / 0 warnings)', () => {
  const ok = validateWorldWith(canonical)
  assert.equal(ok.status, 0, ok.out)
  const rep = ok.report
  assert.equal(rep.errors.length, 0)
  assert.equal(rep.warnings.length, 0)
  assert.equal(rep.contentHash, canonical.contentHash)
  assert.equal(rep.navigation.routes.length, 3)
  const byRoute = Object.fromEntries(rep.navigation.routes.map((r) => [r.route, r]))
  assert.deepEqual(Object.keys(byRoute).sort(), ['full', 'stairs', 'street'])
  assert.equal(byRoute.street.blocks, 3)
  assert.equal(byRoute.street.nodes, 738)
  assert.equal(byRoute.street.edges, 2193)
  assert.equal(byRoute.street.portals, 2)
  assert.equal(byRoute.street.portalEdges, 14)
  assert.equal(byRoute.stairs.blocks, 11)
  assert.equal(byRoute.stairs.nodes, 9801)
  assert.equal(byRoute.stairs.portals, 10)
  assert.equal(byRoute.stairs.portalEdges, 70)
  assert.equal(byRoute.full.blocks, 66)
  assert.equal(byRoute.full.nodes, 66738)
  assert.equal(byRoute.full.portals, 65)
  assert.equal(byRoute.full.portalEdges, 455)
  assert.equal(rep.warnings.filter((w) => w.includes('legacy-steps-missing')).length, 0)
})

test('validate-world rejects a tampered street nav layer and a route missing navigation (all-routes contract)', () => {
  // tamper 1: street-a navigation node count no longer matches its block
  const tampered = structuredClone(canonical)
  const street = tampered.routes.find((r) => r.id === 'street')
  street.cells[0].layers.navigation.nodes = 9999
  reseal(tampered)
  const bad = validateWorldWith(tampered)
  assert.notEqual(bad.status, 0, 'tampered street nav layer must fail validation')
  assert.match(bad.out, /node count mismatch/)

  // tamper 2: stairs loses its navigation layer while full/street still have one -> all-routes error
  const partial = structuredClone(canonical)
  const stairs = partial.routes.find((r) => r.id === 'stairs')
  for (const cell of stairs.cells) cell.layers.navigation = null
  delete stairs.navigation
  stairs.streaming.requiredLayers = ['collision']
  stairs.streaming.legacyRequired = true
  reseal(partial)
  const bad2 = validateWorldWith(partial)
  assert.notEqual(bad2.status, 0, 'partial navigation (stairs legacy) must fail validation')
  assert.match(bad2.out, /B4 all-routes navigation/)
})

test('validate-world rejects a nav manifest whose sources.world projection is stale', () => {
  // tamper the street nav manifest's source projection sha (world is otherwise valid)
  const tmp = mkdtempSync(path.join(tmpdir(), 'b4-nav-proj-'))
  try {
    const world = structuredClone(canonical)
    const street = world.routes.find((r) => r.id === 'street')
    const man = JSON.parse(readFileSync(path.join(DATA_DIR, street.navigation.manifest.url), 'utf8'))
    man.sources.world.sha256 = '0'.repeat(64)
    const tmpMan = path.join(tmp, 'street-manifest.json')
    writeFileSync(tmpMan, JSON.stringify(man, null, 2) + '\n')
    const tmpManBuf = readFileSync(tmpMan)
    // point the world at the tampered manifest via a data-dir-relative url
    street.navigation.manifest.url = path.relative(DATA_DIR, tmpMan).split(path.sep).join('/')
    street.navigation.manifest.bytes = tmpManBuf.length
    street.navigation.manifest.sha256 = sha16(tmpManBuf)
    reseal(world)
    const res = validateWorldWith(world)
    assert.notEqual(res.status, 0, 'stale nav manifest projection must fail validation')
    assert.match(res.out, /sources\.world\.sha256/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

// ===========================================================================
// 10. W-07: loadNavigationManifest enforces cell summaries + stats consistency
// ===========================================================================

function manifestRouteWith(mutate, id = 'street') {
  const route = structuredClone(routeOf(id))
  const buf = readFileSync(path.join(DATA_DIR, route.navigation.manifest.url))
  const man = JSON.parse(buf.toString('utf8'))
  mutate(man)
  const next = Buffer.from(JSON.stringify(man))
  route.navigation.manifest.url = dataUrl(next)
  route.navigation.manifest.bytes = next.length
  route.navigation.manifest.sha256 = sha16(next)
  return route
}

test('W-07: loadNavigationManifest accepts an untouched manifest clone (sanity)', async () => {
  const got = await loadNavigationManifest(manifestRouteWith(() => {}))
  assert.equal(got.manifest.routeId, 'street')
  assert.equal(got.manifest.cells.length, 3)
})

test('W-07: loadNavigationManifest rejects cell summary drift with unchanged array lengths', async () => {
  const cases = [
    [(m) => { m.cells[1].id = 'street-x' }, /cell\[1\] id/],
    [(m) => { m.cells[0].s[0] += 1 }, /s != route cell s/],
    [(m) => { m.cells[1].block = 'cells/street-x.nav.json' }, /block .* != world navigation record/],
    [(m) => { m.cells[0].bytes += 1 }, /bytes .* != world record/],
    [(m) => { m.cells[0].sha256 = '0'.repeat(64) }, /sha256 != world navigation record/],
    [(m) => { m.cells[0].nodeCount += 3 }, /nodeCount .* != navigation layer nodes/],
    [(m) => { m.cells[0].firstNodeId += 1 }, /firstNodeId mismatch/],
  ]
  for (const [mutate, re] of cases) {
    await assert.rejects(() => loadNavigationManifest(manifestRouteWith(mutate)), re)
  }
})

test('W-07: loadNavigationManifest rejects stats/checks/portal mismatches', async () => {
  const cases = [
    [(m) => { m.stats.nodes += 1 }, /stats\.nodes/],
    [(m) => { m.stats.edges += 1 }, /stats\.edges/],
    [(m) => { m.stats.stations += 1 }, /stats\.stations/],
    [(m) => { m.stats.portalEdges += 1 }, /stats\.portalEdges/],
    [(m) => { m.checks.nodeCount += 1 }, /checks\.nodeCount/],
    [(m) => { m.checks.allPassed = false }, /checks\.allPassed/],
    [(m) => { m.portals[0].fromCell = m.cells[2].id }, /portal\[0\]/],
    [(m) => { m.lanes[1] = 0.5 }, /lanes != route\.navigation\.lanes/],
    [(m) => { m.cells[0].stationCount = 999 }, /nodeCount != stationCount \* lanes|stations/],
  ]
  for (const [mutate, re] of cases) {
    await assert.rejects(() => loadNavigationManifest(manifestRouteWith(mutate)), re)
  }
})

