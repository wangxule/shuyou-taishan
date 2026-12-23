// B4 nav v1 — tests for the cross-cell waypoint graph + A* (src/nav/navGraph.ts).
//
// Run:  node --experimental-strip-types --test tests/unit/navGraph.test.mjs
//
// The generated nav data (public/data/generated/nav) is the B4 v1 artifact for the
// current full-profile / world.v2 snapshot. If the sources change, rebuild with
//   node scripts/build-nav-graph.mjs
// then rerun this file. No browser / Babylon / DOM is needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  NAV_CELL_SCHEMA,
  NAV_GRAPH_SCHEMA,
  NavGraph,
  aStar,
  createNavGraph,
  findPathAStar,
} from '../../src/nav/navGraph.ts'
import { navSourceProjection } from '../../scripts/build-nav-graph.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const NAV_DIR = path.join(DATA_DIR, 'generated', 'nav')

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function approx(actual, expected, eps, message) {
  assert.ok(Number.isFinite(actual), (message || 'value') + ' must be finite; got ' + actual)
  assert.ok(Math.abs(actual - expected) <= eps, (message || 'value') + ': ' + actual + ' != ' + expected + ' (eps ' + eps + ')')
}

function round3(v) {
  const r = Math.round(v * 1000) / 1000
  return Object.is(r, -0) ? 0 : r
}

// ---------------------------------------------------------------------------
// Shared fixture: load the generated manifest + all 66 blocks once.
// ---------------------------------------------------------------------------
const manifest = JSON.parse(readFileSync(path.join(NAV_DIR, 'manifest.json'), 'utf8'))
const blockRaws = new Map()
const blocks = manifest.cells.map((cell) => {
  const raw = readFileSync(path.join(NAV_DIR, cell.block))
  blockRaws.set(cell.id, raw)
  return JSON.parse(raw.toString('utf8'))
})
const graph = createNavGraph(manifest, blocks)
const CELL_INDEX = new Map(manifest.cells.map((cell, i) => [cell.id, i]))

function uniqueEdges(g) {
  const out = []
  for (let u = 0; u < g.nodes.length; u += 1) {
    for (const arc of g.adjacency[u]) {
      if (u < arc.to) out.push({ from: u, to: arc.to, cost: arc.cost, kind: arc.kind })
    }
  }
  return out
}

const UNIQUE_EDGES = uniqueEdges(graph)

function arcBetween(g, from, to) {
  const arc = g.adjacency[from].find((a) => a.to === to)
  assert.ok(arc, 'no adjacency arc ' + from + ' -> ' + to)
  return arc
}

function reachableCount(g, startId) {
  const seen = new Uint8Array(g.nodes.length)
  const queue = [startId]
  seen[startId] = 1
  for (let head = 0; head < queue.length; head += 1) {
    const u = queue[head]
    for (const arc of g.adjacency[u]) {
      if (!seen[arc.to]) {
        seen[arc.to] = 1
        queue.push(arc.to)
      }
    }
  }
  return queue.length
}

// Plain Dijkstra (no heuristic) used only as an independent optimality oracle.
function dijkstra(g, startId, goalId) {
  const n = g.nodes.length
  const dist = new Float64Array(n).fill(Number.POSITIVE_INFINITY)
  const done = new Uint8Array(n)
  const keys = []
  const vals = []
  const push = (key, val) => {
    let i = keys.length
    keys.push(key)
    vals.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (keys[p] <= key) break
      keys[i] = keys[p]
      vals[i] = vals[p]
      i = p
    }
    keys[i] = key
    vals[i] = val
  }
  const pop = () => {
    const top = vals[0]
    const lastKey = keys.pop()
    const lastVal = vals.pop()
    const m = keys.length
    if (m > 0) {
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= m) break
        if (child + 1 < m && keys[child + 1] < keys[child]) child += 1
        if (keys[child] >= lastKey) break
        keys[i] = keys[child]
        vals[i] = vals[child]
        i = child
      }
      keys[i] = lastKey
      vals[i] = lastVal
    }
    return top
  }
  dist[startId] = 0
  push(0, startId)
  let expanded = 0
  while (keys.length > 0) {
    const u = pop()
    if (done[u]) continue
    done[u] = 1
    expanded += 1
    if (u === goalId) return { cost: dist[u], expanded }
    for (const arc of g.adjacency[u]) {
      if (done[arc.to]) continue
      const nd = dist[u] + arc.cost
      if (nd < dist[arc.to]) {
        dist[arc.to] = nd
        push(nd, arc.to)
      }
    }
  }
  return { cost: Number.POSITIVE_INFINITY, expanded }
}

// Deterministic PRNG (mulberry32) so 'random' cases are reproducible evidence.
function mulberry32(seed) {
  let a = seed | 0
  return function next() {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function findById(g, id) {
  const nd = g.nodes[id]
  assert.ok(nd, 'node ' + id + ' missing')
  return nd
}

// ===========================================================================
// 1. Manifest / source binding
// ===========================================================================

test('manifest: nav-graph-v1 binds to the current full-profile + world.v2 snapshot', () => {
  assert.equal(manifest.schemaVersion, NAV_GRAPH_SCHEMA)
  assert.equal(manifest.routeId, 'full')
  assert.equal(manifest.units, 'metres')
  assert.deepEqual(manifest.lanes, [-1.6, 0, 1.6])

  const profileBuf = readFileSync(path.join(DATA_DIR, 'generated', 'full-profile.json'))
  const worldBuf = readFileSync(path.join(DATA_DIR, 'world.v2.json'))
  const profile = JSON.parse(profileBuf.toString('utf8'))
  const world = JSON.parse(worldBuf.toString('utf8'))
  // B4 integration: world.v2 may carry navigation layers + route.navigation that are
  // derived from this manifest, so the source binding hashes the nav-source
  // projection (world with navigation stripped) instead of the raw file bytes.
  // For the pre-integration canonical world the projection is byte-identical to it.
  const worldSource = navSourceProjection(world)

  // The generated graph records exactly which source bytes it came from.
  assert.equal(manifest.sources.profile.sha256, sha256(profileBuf))
  assert.equal(manifest.sources.profile.bytes, profileBuf.length)
  assert.equal(manifest.sources.world.sourceProjection, 'nav-source-v1')
  assert.equal(manifest.sources.world.sha256, worldSource.sha256)
  assert.equal(manifest.sources.world.bytes, worldSource.bytes)
  assert.equal(manifest.sources.world.contentHash, worldSource.contentHash)
  assert.equal(worldSource.contentHash, 'd135e527ef515fde', 'nav-source projection == pre-B4 canonical (navigation stripped)')
  assert.equal(worldSource.sha256, '86f7ceedb23b85e9fe0a4531841e42e1bb9618e171250f5ed6d172b807f90a7e')
  assert.equal(worldSource.bytes, 826271)
  assert.equal(world.contentHash, '4997064cd74b8e0d', 'canonical world is the B4 all-routes cutover snapshot')
  assert.equal(worldSource.contentHash === world.contentHash, false)
  assert.equal(manifest.sources.profile.rows, profile.arrays.s.length)
  assert.equal(manifest.sources.profile.sMax, profile.arrays.s[profile.arrays.s.length - 1])

  const full = world.routes.find((r) => r.id === 'full')
  assert.ok(full, 'world.v2 route full missing')
  assert.equal(full.cells.length, 66)
  assert.equal(manifest.cells.length, 66)
  assert.equal(manifest.cells[0].id, 'full-000')
  assert.equal(manifest.cells[manifest.cells.length - 1].id, 'full-065')
  for (let i = 0; i < 66; i += 1) {
    assert.equal(manifest.cells[i].id, full.cells[i].id)
    assert.deepEqual(manifest.cells[i].s, full.cells[i].s)
  }
  assert.ok(Math.abs(manifest.sources.world.sMax - 9887.018595794769) < 1e-6)
  assert.ok(Math.abs(manifest.sources.world.sMin - 0) < 1e-9)

  assert.equal(manifest.stats.cells, 66)
  assert.equal(manifest.stats.stations, profile.arrays.s.length)
  assert.equal(manifest.stats.stations, 22246)
  assert.equal(manifest.stats.nodes, manifest.stats.stations * 3)
  assert.equal(manifest.stats.nodes, 66738)
  assert.equal(manifest.stats.portals, 65)
  assert.equal(manifest.stats.portalEdges, 455)

  const interiorGaps = manifest.cells.reduce((sum, c) => sum + c.stationCount - 1, 0)
  assert.equal(interiorGaps, manifest.stats.stations - manifest.cells.length)
  assert.deepEqual(manifest.stats.edgesByKind, {
    along: interiorGaps * 3,
    lateral: manifest.stats.stations * 2,
    diagonal: interiorGaps * 4,
    portal: manifest.cells.length * 7 - 7,
  })
  assert.equal(
    manifest.stats.edges,
    Object.values(manifest.stats.edgesByKind).reduce((a, b) => a + b, 0),
  )

  assert.equal(manifest.checks.allPassed, true)
  assert.equal(manifest.checks.connectedComponents, 1)
  assert.equal(manifest.checks.largestComponentNodes, manifest.stats.nodes)
  assert.equal(manifest.checks.corridorHalfWidthM, 2.3)
  assert.ok(manifest.checks.corridorMarginM > 0.5)
  assert.equal(manifest.checks.minDegree, 3)
  assert.equal(manifest.checks.maxDegree, 8)
  // W23: 6,249 riser rows share s (zero gap) and stair tread rows are ~0.45 m -> p50 0.4504 (was ~1.0).
  assert.ok(manifest.sampling.stationSpacingM.p50 > 0.4 && manifest.sampling.stationSpacingM.p50 < 1.01)
  // P2 Daimiao detour (s 29.8..294.3, 234 rows over ~264.6 m) resamples at ~1.136 m/row -> p95 1.0505.
  assert.ok(manifest.sampling.stationSpacingM.p95 < 1.06)
  assert.ok(manifest.sampling.stationSpacingM.max <= 1.5)
  assert.equal(manifest.sampling.stationSpacingM.zeroGapCount, 6249)
})

// ===========================================================================
// 2. Every cell block loads independently, hash-verifies, and is well-formed
// ===========================================================================

test('all 66 cell blocks load, hash-verify, and cover contiguous node ranges', () => {
  assert.equal(blocks.length, 66)
  let expectedNodeId = 0
  let totalBlockBytes = 0

  for (let k = 0; k < manifest.cells.length; k += 1) {
    const cell = manifest.cells[k]
    const raw = blockRaws.get(cell.id)
    const block = blocks[k]
    assert.ok(raw && block, 'block missing for ' + cell.id)
    totalBlockBytes += raw.length

    // hash / byte binding exactly as shipped in the manifest
    assert.equal(raw.length, cell.bytes, cell.id + ' bytes')
    assert.equal(sha256(raw), cell.sha256, cell.id + ' sha256')
    assert.equal(block.schemaVersion, NAV_CELL_SCHEMA)
    assert.equal(block.routeId, 'full')
    assert.equal(block.cellId, cell.id)
    assert.deepEqual(block.s, cell.s)
    assert.deepEqual(block.lanes, manifest.lanes)
    assert.equal(block.firstNodeId, cell.firstNodeId)
    assert.equal(block.firstNodeId, expectedNodeId, cell.id + ' node range is contiguous')
    assert.equal(block.nodes.length, cell.nodeCount)
    assert.equal(block.edges.length, cell.edgeCount)
    assert.equal(block.nodes.length, cell.stationCount * 3)

    // nodes: ids are global row * 3 + lane; lanes 0,1,2 in ring order
    for (let i = 0; i < block.nodes.length; i += 1) {
      const nd = block.nodes[i]
      assert.equal(nd.id, block.firstNodeId + i)
      assert.equal(nd.lane, i % 3)
      assert.equal(Math.floor(nd.id / 3), cell.firstStation + Math.floor(i / 3))
      assert.equal(nd.id, Math.floor(nd.id / 3) * 3 + nd.lane)
      for (const key of ['x', 'y', 'z', 's']) {
        assert.ok(Number.isFinite(nd[key]), cell.id + ' node ' + nd.id + ' ' + key)
      }
      // s stays inside the cell (rounding tolerance), and is non-decreasing
      assert.ok(nd.s >= cell.s[0] - 0.001 && nd.s <= cell.s[1] + 0.001, cell.id + ' node ' + nd.id + ' s=' + nd.s + ' outside [' + cell.s[0] + ',' + cell.s[1] + ']')
      if (i > 0) assert.ok(nd.s >= block.nodes[i - 1].s - 1e-9, cell.id + ' node s must be non-decreasing')
    }
    assert.equal(block.nodes[0].id, cell.firstNodeId)
    assert.equal(block.nodes[block.nodes.length - 1].id, cell.lastNodeId)

    // station coverage: first/last station within one profile gap of the cell s range
    const firstS = block.nodes[0].s
    const lastS = block.nodes[block.nodes.length - 1].s
    assert.ok(firstS - cell.s[0] >= -0.001 && firstS - cell.s[0] <= 1.5, cell.id + ' first station gap ' + (firstS - cell.s[0]))
    assert.ok(cell.s[1] - lastS >= -0.001 && cell.s[1] - lastS <= 1.5, cell.id + ' last station gap ' + (cell.s[1] - lastS))

    // edges: structural complete graph on the block's station rings
    const seenPairs = new Set()
    let lateral = 0
    let along = 0
    let diagonal = 0
    for (const e of block.edges) {
      assert.ok(Array.isArray(e) && e.length === 4, cell.id + ' malformed edge')
      const [from, to, cost, kind] = e
      assert.ok(Number.isInteger(from) && Number.isInteger(to))
      assert.ok(from >= block.firstNodeId && from <= cell.lastNodeId)
      assert.ok(to >= block.firstNodeId && to <= cell.lastNodeId)
      assert.ok(from < to, cell.id + ' edges must be canonical from < to')
      const key = from + ':' + to
      assert.ok(!seenPairs.has(key), cell.id + ' duplicate edge ' + key)
      seenPairs.add(key)
      assert.ok(kind !== 'portal', cell.id + ' block must not carry portal edges')

      const r1 = Math.floor(from / 3)
      const r2 = Math.floor(to / 3)
      const l1 = from % 3
      const l2 = to % 3
      if (r1 === r2) {
        assert.equal(kind, 'lateral')
        assert.equal(Math.abs(from - to), 1)
        lateral += 1
      } else {
        assert.equal(r2, r1 + 1, cell.id + ' edge must join consecutive stations')
        if (l1 === l2) {
          assert.equal(kind, 'along')
          along += 1
        } else {
          assert.equal(kind, 'diagonal')
          assert.equal(Math.abs(l1 - l2), 1)
          diagonal += 1
        }
      }
      const a = graph.nodes[from]
      const b = graph.nodes[to]
      approx(cost, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 1e-9, cell.id + ' edge cost')
      assert.ok(cost > 0)
    }
    const gaps = cell.stationCount - 1
    assert.equal(lateral, cell.stationCount * 2)
    assert.equal(along, gaps * 3)
    assert.equal(diagonal, gaps * 4)
    assert.equal(block.edges.length, lateral + along + diagonal)
    assert.equal(cell.edgeCount, block.edges.length)

    expectedNodeId += block.nodes.length
  }

  assert.equal(expectedNodeId, manifest.stats.nodes)
  assert.equal(expectedNodeId, graph.nodes.length)
  assert.equal(totalBlockBytes, manifest.cells.reduce((s, c) => s + c.bytes, 0))
  // every block is a small independent JSON document (loadable one cell at a time)
  for (const c of manifest.cells) assert.ok(c.bytes > 10000 && c.bytes < 800000, c.id + ' block bytes ' + c.bytes)
})

// ===========================================================================
// 3. Portals: 65 boundaries, 7 cross-cell edges each
// ===========================================================================

test('65 portals bridge every cell boundary with 7 cross-cell edges each', () => {
  assert.equal(manifest.portals.length, 65)
  const portalArcKeys = new Set()
  let portalEdgeCount = 0

  for (let k = 0; k < 65; k += 1) {
    const portal = manifest.portals[k]
    const left = manifest.cells[k]
    const right = manifest.cells[k + 1]
    assert.equal(portal.fromCell, left.id)
    assert.equal(portal.toCell, right.id)
    assert.ok(Math.abs(portal.s - left.s[1]) < 1e-9)
    assert.deepEqual(portal.fromNodeIds, [left.lastNodeId - 2, left.lastNodeId - 1, left.lastNodeId])
    assert.deepEqual(portal.toNodeIds, [right.firstNodeId, right.firstNodeId + 1, right.firstNodeId + 2])
    assert.equal(portal.edges.length, 7)

    const localPairs = new Set()
    for (const e of portal.edges) {
      assert.ok(Array.isArray(e) && e.length === 3)
      const [from, to, cost] = e
      const ai = portal.fromNodeIds.indexOf(from)
      const bi = portal.toNodeIds.indexOf(to)
      assert.ok(ai >= 0 && bi >= 0, portal.id + ' edge endpoint not in boundary rings')
      assert.ok(Math.abs(ai - bi) <= 1, portal.id + ' lane jump must be <= 1')
      localPairs.add(ai + ':' + bi)
      const a = graph.nodes[from]
      const b = graph.nodes[to]
      approx(cost, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 1e-9, portal.id + ' edge cost')
      // both directions exist in the adjacency and are tagged portal
      const fwd = arcBetween(graph, from, to)
      const rev = arcBetween(graph, to, from)
      assert.equal(fwd.kind, 'portal')
      assert.equal(rev.kind, 'portal')
      approx(fwd.cost, cost, 1e-12)
      approx(rev.cost, cost, 1e-12)
      portalArcKeys.add(from + '->' + to)
      portalArcKeys.add(to + '->' + from)
      portalEdgeCount += 1
    }
    assert.equal(localPairs.size, 7, portal.id + ' must have 7 distinct lane pairs')
    let sameLane = 0
    let adjacentLane = 0
    for (const pair of localPairs) {
      const [ai, bi] = pair.split(':').map(Number)
      if (ai === bi) sameLane += 1
      else adjacentLane += 1
    }
    assert.equal(sameLane, 3)
    assert.equal(adjacentLane, 4)
  }
  assert.equal(portalEdgeCount, manifest.stats.portalEdges)
  assert.equal(portalArcKeys.size, 910)

  // No hidden cross-cell edges: every adjacency arc that changes cell is a portal arc.
  let crossArcs = 0
  let portalArcs = 0
  for (let u = 0; u < graph.nodes.length; u += 1) {
    for (const arc of graph.adjacency[u]) {
      if (arc.kind === 'portal') portalArcs += 1
      if (graph.nodes[u].cellId !== graph.nodes[arc.to].cellId) {
        crossArcs += 1
        assert.ok(portalArcKeys.has(u + '->' + arc.to), 'unlisted cross-cell arc ' + u + ' -> ' + arc.to)
        assert.equal(arc.kind, 'portal')
      } else {
        assert.notEqual(arc.kind, 'portal')
      }
    }
  }
  assert.equal(crossArcs, 910)
  assert.equal(portalArcs, 910)
})

// ===========================================================================
// 4. Whole-graph topology: one connected component, all 66 cells, all nodes
// ===========================================================================

test('whole graph: one connected component, all 66 cells, all 66738 nodes reachable', () => {
  assert.equal(graph.nodes.length, manifest.stats.nodes)
  assert.equal(graph.edgeCount, manifest.stats.edges)
  assert.equal(graph.edgeCount, UNIQUE_EDGES.length)
  assert.deepEqual(graph.cellIds, manifest.cells.map((c) => c.id))
  assert.equal(graph.cellIds.length, 66)
  assert.equal(graph.centerLane, 1)
  assert.equal(graph.laneCount, 3)
  assert.equal(graph.manifest, manifest)

  // one undirected edge = two adjacency arcs
  let arcCount = 0
  for (const list of graph.adjacency) arcCount += list.length
  assert.equal(arcCount, graph.edgeCount * 2)

  // connectivity from both ends (undirected = bidirectional reachability)
  assert.equal(reachableCount(graph, 0), graph.nodes.length)
  assert.equal(reachableCount(graph, graph.nodes.length - 1), graph.nodes.length)

  // every node belongs to a cell and every cell has nodes
  const perCell = new Map()
  for (const nd of graph.nodes) perCell.set(nd.cellId, (perCell.get(nd.cellId) || 0) + 1)
  assert.equal(perCell.size, 66)
  for (const cell of manifest.cells) assert.equal(perCell.get(cell.id), cell.nodeCount)

  // degree + edge-kind totals agree with manifest.checks and block data
  let minDegree = Number.POSITIVE_INFINITY
  let maxDegree = 0
  const kindCounts = { along: 0, lateral: 0, diagonal: 0, portal: 0 }
  for (let u = 0; u < graph.nodes.length; u += 1) {
    const d = graph.adjacency[u].length
    if (d < minDegree) minDegree = d
    if (d > maxDegree) maxDegree = d
    assert.ok(d >= 3, 'isolated/under-connected node ' + u)
    for (const arc of graph.adjacency[u]) {
      if (u < arc.to) kindCounts[arc.kind] += 1
      assert.equal(arc.kind, arcBetween(graph, arc.to, u).kind)
      approx(arc.cost, arcBetween(graph, arc.to, u).cost, 1e-12, 'edge cost symmetry')
    }
  }
  assert.equal(minDegree, 3)
  assert.equal(maxDegree, 8)
  assert.equal(manifest.checks.minDegree, minDegree)
  assert.equal(manifest.checks.maxDegree, maxDegree)
  assert.deepEqual(kindCounts, manifest.stats.edgesByKind)
  assert.equal(manifest.checks.duplicateEdges, 0)
  assert.equal(manifest.checks.nonAdjacentEdges, 0)
  assert.equal(manifest.checks.selfLoops, 0)
})

// ===========================================================================
// 5. A* on synthetic graphs: optimality, edge cases, robustness
// ===========================================================================

function graphFrom(points, pairs) {
  const nodes = points.map((p, id) => ({ id, x: p[0], y: p[1], z: p[2], s: id, lane: 1, cellId: 's' }))
  const edges = pairs.map(([a, b]) => {
    const p = nodes[a]
    const q = nodes[b]
    return { from: a, to: b, cost: Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), kind: 'along' }
  })
  return new NavGraph({ nodes, edges })
}

test('A*: chooses the short route, handles start==goal, unreachable, invalid ids, maxExpanded', () => {
  // 0 -> 1 -> 3 is 2 m; 0 -> 2 -> 3 is a 6.32 m detour.
  const g = graphFrom(
    [[0, 0, 0], [1, 0, 0], [1, 0, 3], [2, 0, 0]],
    [[0, 1], [1, 3], [0, 2], [2, 3]],
  )
  const path = g.findPath(0, 3)
  assert.ok(path)
  assert.deepEqual(path.nodeIds, [0, 1, 3])
  approx(path.cost, 2, 1e-12)
  assert.deepEqual(path.points, [[0, 0, 0], [1, 0, 0], [2, 0, 0]])
  assert.deepEqual(path.cellIds, ['s'])
  assert.equal(path.cellTransitions, 0)
  assert.equal(path.expanded, 3)
  // free function + alias agree with the class method
  assert.deepEqual(findPathAStar(g, 0, 3).nodeIds, path.nodeIds)
  assert.equal(aStar(g, 0, 3).cost, path.cost)

  // start == goal: zero-length path of one node
  const same = g.findPath(1, 1)
  assert.ok(same)
  assert.deepEqual(same.nodeIds, [1])
  assert.equal(same.cost, 0)
  assert.equal(same.expanded, 1)
  assert.deepEqual(same.cellIds, ['s'])
  assert.equal(same.cellTransitions, 0)

  // unreachable node / invalid ids -> null, never throw
  const gIsland = graphFrom(
    [[0, 0, 0], [1, 0, 0], [1, 0, 3], [2, 0, 0], [9, 0, 9]],
    [[0, 1], [1, 3], [0, 2], [2, 3]],
  )
  assert.equal(gIsland.findPath(0, 4), null)
  assert.equal(gIsland.findPath(-1, 3), null)
  assert.equal(gIsland.findPath(0, 99), null)
  assert.equal(gIsland.findPath(1.5, 3), null)

  // maxExpanded is a hard guard: a chain of 7 nodes cannot be solved in 2 expansions
  const chain = graphFrom(
    [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0], [6, 0, 0]],
    [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
  )
  assert.equal(chain.findPath(0, 6, { maxExpanded: 2 }), null)
  assert.equal(chain.findPath(0, 6, { maxExpanded: 0 }), null)
  const chainPath = chain.findPath(0, 6)
  assert.equal(chainPath.nodeIds.length, 7)
  approx(chainPath.cost, 6, 1e-12)
  assert.ok(chain.findPath(0, 6, { maxExpanded: 7 }))
})

test('A*: cost equals Dijkstra on a 5x5 grid and on a connected random graph', () => {
  // 5x5 grid, right/down edges; start top-left, goal bottom-right
  const pts = []
  const pairs = []
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      pts.push([c, 0, r])
      const id = r * 5 + c
      if (c < 4) pairs.push([id, id + 1])
      if (r < 4) pairs.push([id, id + 5])
    }
  }
  const grid = graphFrom(pts, pairs)
  const gridPath = grid.findPath(0, 24)
  const gridDijkstra = dijkstra(grid, 0, 24)
  assert.ok(gridPath)
  approx(gridPath.cost, 8, 1e-12)
  approx(gridPath.cost, gridDijkstra.cost, 1e-9)
  assert.ok(gridPath.expanded < gridDijkstra.expanded, 'A* must expand fewer nodes than Dijkstra on the grid')
  // path is a valid simple sequence of adjacent nodes
  assert.equal(new Set(gridPath.nodeIds).size, gridPath.nodeIds.length)
  let sum = 0
  for (let i = 1; i < gridPath.nodeIds.length; i += 1) sum += arcBetween(grid, gridPath.nodeIds[i - 1], gridPath.nodeIds[i]).cost
  approx(sum, gridPath.cost, 1e-9)

  // connected random geometry graph: chain (guaranteed connected) + random chords
  const rnd = mulberry32(0xa57a)
  const n = 30
  const rpts = []
  for (let i = 0; i < n; i += 1) rpts.push([rnd() * 100, rnd() * 12, rnd() * 100])
  const rpairs = []
  for (let i = 0; i < n - 1; i += 1) rpairs.push([i, i + 1])
  const seen = new Set(rpairs.map(([a, b]) => a + ':' + b))
  let extra = 0
  while (extra < 70) {
    const a = Math.floor(rnd() * n)
    const b = Math.floor(rnd() * n)
    if (a === b) continue
    const key = Math.min(a, b) + ':' + Math.max(a, b)
    if (seen.has(key)) continue
    seen.add(key)
    rpairs.push([Math.min(a, b), Math.max(a, b)])
    extra += 1
  }
  const rg = graphFrom(rpts, rpairs)
  for (let q = 0; q < 8; q += 1) {
    const a = Math.floor(rnd() * n)
    const b = Math.floor(rnd() * n)
    const p = rg.findPath(a, b)
    const d = dijkstra(rg, a, b)
    assert.ok(p, 'random graph path ' + a + ' -> ' + b)
    approx(p.cost, d.cost, 1e-9, 'A* must match Dijkstra cost for ' + a + ' -> ' + b)
    let s = 0
    for (let i = 1; i < p.nodeIds.length; i += 1) s += arcBetween(rg, p.nodeIds[i - 1], p.nodeIds[i]).cost
    approx(s, p.cost, 1e-9)
  }
})

// ===========================================================================
// 6. Main route: s ~ 1 m -> end of the 66-cell route
// ===========================================================================

test('main route: s ~ 1 m reaches the final station across all 66 cells', () => {
  const sMax = manifest.sources.world.sMax
  const start = graph.nearestNodeAtS(1)
  const goal = graph.nearestNodeAtS(sMax)
  assert.ok(start && goal)
  assert.equal(start.lane, graph.centerLane)
  assert.equal(goal.lane, graph.centerLane)
  assert.equal(start.cellId, 'full-000')
  assert.equal(goal.cellId, 'full-065')
  assert.ok(Math.abs(start.s - 1) <= 0.01, 'start s=' + start.s)
  assert.ok(Math.abs(goal.s - sMax) <= 0.001, 'goal s=' + goal.s)
  assert.equal(start.id, 4) // row 1 * 3 + centre lane (row 0 is at s=0)
  assert.equal(goal.id, graph.nodes.length - 2)

  const path = graph.findPath(start.id, goal.id)
  assert.ok(path, 's~1 -> end must be reachable')
  assert.equal(path.nodeIds[0], start.id)
  assert.equal(path.nodeIds[path.nodeIds.length - 1], goal.id)
  assert.deepEqual(path.cellIds, manifest.cells.map((c) => c.id))
  assert.equal(path.cellIds.length, 66)
  assert.equal(path.cellTransitions, 65)
  assert.equal(path.nodeIds.length, 22245)
  assert.ok(path.cost > sMax, '3D path cost must exceed horizontal arc length')
  assert.ok(path.cost < 12000, 'path should stay close to the corridor length')
  approx(path.cost, 10888.496369573317, 1e-6, 'A* cost for s~1 -> end')
  assert.equal(new Set(path.nodeIds).size, path.nodeIds.length, 'path must be simple')

  // every step is a real adjacency arc, s is non-decreasing, stations advance by one
  let portalSteps = 0
  let diagonalSteps = 0
  let lateralSteps = 0
  let alongSteps = 0
  for (let i = 1; i < path.nodeIds.length; i += 1) {
    const a = findById(graph, path.nodeIds[i - 1])
    const b = findById(graph, path.nodeIds[i])
    const arc = arcBetween(graph, a.id, b.id)
    assert.ok(b.s >= a.s - 1e-6, 's must not go backwards')
    assert.ok(Math.abs(Math.floor(a.id / 3) - Math.floor(b.id / 3)) <= 1)
    if (arc.kind === 'portal') portalSteps += 1
    else if (arc.kind === 'diagonal') diagonalSteps += 1
    else if (arc.kind === 'lateral') lateralSteps += 1
    else alongSteps += 1
  }
  assert.equal(portalSteps, 65, 'one portal crossing per cell boundary')
  assert.equal(alongSteps + diagonalSteps + lateralSteps + portalSteps, path.nodeIds.length - 1)
  assert.ok(diagonalSteps > 0, 'A* should use lane-change diagonals to cut corners')
  assert.equal(lateralSteps, 0, 'no need for in-place lateral steps on this path')

  // independent optimality oracle: Dijkstra must give exactly the same cost
  const dj = dijkstra(graph, start.id, goal.id)
  approx(path.cost, dj.cost, 1e-6, 'A* cost must equal Dijkstra cost')
  assert.ok(path.expanded <= graph.nodes.length)

  // the same path is feasible in reverse (downhill): same cost, reversed cells
  const back = graph.findPath(goal.id, start.id)
  assert.ok(back, 'end -> s~1 must be reachable too')
  assert.equal(back.nodeIds[0], goal.id)
  assert.equal(back.nodeIds[back.nodeIds.length - 1], start.id)
  assert.deepEqual(back.cellIds, manifest.cells.map((c) => c.id).reverse())
  assert.equal(back.cellTransitions, 65)
  approx(back.cost, path.cost, 1e-6, 'reverse cost equals forward cost')

  // point-based convenience: snapping the s~1 / end node positions finds the same path
  const byPoint = graph.findPathBetweenPoints([start.x, start.y, start.z], [goal.x, goal.y, goal.z])
  assert.ok(byPoint)
  assert.equal(byPoint.nodeIds[0], start.id)
  assert.equal(byPoint.nodeIds[byPoint.nodeIds.length - 1], goal.id)
  approx(byPoint.cost, path.cost, 1e-9)
})

// ===========================================================================
// 7. Every boundary is crossable from mid-cell to mid-cell
// ===========================================================================

test('all 65 cell boundaries: mid-cell A* paths cross exactly the portal into the next cell', () => {
  let checked = 0
  for (let k = 0; k < 65; k += 1) {
    const left = manifest.cells[k]
    const right = manifest.cells[k + 1]
    const from = graph.nearestNodeAtS((left.s[0] + left.s[1]) / 2)
    const to = graph.nearestNodeAtS((right.s[0] + right.s[1]) / 2)
    assert.ok(from && to)
    assert.equal(from.cellId, left.id)
    assert.equal(to.cellId, right.id)
    const p = graph.findPath(from.id, to.id)
    assert.ok(p, 'boundary ' + k + ' not crossable')
    assert.equal(p.nodeIds[0], from.id)
    assert.equal(p.nodeIds[p.nodeIds.length - 1], to.id)
    assert.deepEqual(p.cellIds, [left.id, right.id])
    assert.equal(p.cellTransitions, 1)
    assert.ok(p.cost > 0)
    let portalSteps = 0
    for (let i = 1; i < p.nodeIds.length; i += 1) {
      const arc = arcBetween(graph, p.nodeIds[i - 1], p.nodeIds[i])
      if (arc.kind === 'portal') portalSteps += 1
    }
    assert.equal(portalSteps, 1, 'should cross exactly one portal for boundary ' + k)
    checked += 1
  }
  assert.equal(checked, 65)
})

// ===========================================================================
// 8. Random start/end pairs across the whole route
// ===========================================================================

test('48 seeded random start/end pairs: all reachable, monotone, cross-cell, A*-optimal', () => {
  const rnd = mulberry32(0x1234)
  const sMax = manifest.sources.world.sMax
  const coveredCells = new Set()
  const failure = []
  for (let q = 0; q < 48; q += 1) {
    const s1 = 1 + rnd() * (sMax - 2)
    const s2 = 1 + rnd() * (sMax - 2)
    const lane1 = Math.floor(rnd() * 3)
    const lane2 = Math.floor(rnd() * 3)
    const start = graph.nearestNodeAtS(s1, { lane: lane1 })
    const goal = graph.nearestNodeAtS(s2, { lane: lane2 })
    assert.ok(start && goal)
    assert.equal(start.lane, lane1)
    assert.equal(goal.lane, lane2)
    const p = graph.findPath(start.id, goal.id)
    if (!p) {
      failure.push(q)
      continue
    }
    assert.equal(p.nodeIds[0], start.id)
    assert.equal(p.nodeIds[p.nodeIds.length - 1], goal.id)
    assert.equal(p.nodeIds.length, p.points.length)
    assert.ok(Number.isFinite(p.cost) && p.cost >= 0)
    assert.equal(p.cellTransitions, p.cellIds.length - 1)

    // expected cells in the direction of travel; s must be monotone in that direction
    const ci = CELL_INDEX.get(start.cellId)
    const cj = CELL_INDEX.get(goal.cellId)
    const ascending = ci <= cj
    const expectedCells = ascending
      ? manifest.cells.slice(ci, cj + 1).map((c) => c.id)
      : manifest.cells.slice(cj, ci + 1).map((c) => c.id).reverse()
    assert.deepEqual(p.cellIds, expectedCells, 'pair ' + q + ' cell sequence')
    const forward = start.s <= goal.s
    let sum = 0
    for (let i = 1; i < p.nodeIds.length; i += 1) {
      const a = graph.nodes[p.nodeIds[i - 1]]
      const b = graph.nodes[p.nodeIds[i]]
      if (forward) assert.ok(b.s >= a.s - 1e-6, 'pair ' + q + ' s goes backwards')
      else assert.ok(b.s <= a.s + 1e-6, 'pair ' + q + ' s goes forwards in reverse query')
      assert.ok(Math.abs(Math.floor(a.id / 3) - Math.floor(b.id / 3)) <= 1)
      const arc = arcBetween(graph, a.id, b.id)
      sum += arc.cost
    }
    approx(sum, p.cost, 1e-6, 'pair ' + q + ' cost is the sum of arc costs')
    const de = Math.hypot(start.x - goal.x, start.y - goal.y, start.z - goal.z)
    assert.ok(p.cost + 1e-9 >= de, 'pair ' + q + ' cost below straight-line lower bound')

    // independent optimality check on every 4th random pair (Dijkstra oracle)
    if (q % 4 === 0) {
      const dj = dijkstra(graph, start.id, goal.id)
      approx(p.cost, dj.cost, 1e-6, 'pair ' + q + ' A* vs Dijkstra')
    }
    for (const cid of p.cellIds) coveredCells.add(cid)
  }
  assert.deepEqual(failure, [])
  assert.equal(coveredCells.size, 66, 'seeded random pairs should touch all 66 cells')
  assert.equal(coveredCells.size, manifest.cells.length)
})

// ===========================================================================
// 9. Geometry: lanes / stations stay inside the collision ground band
// ===========================================================================

test('geometry: nodes follow the profile lanes and all edges stay inside the 2.3 m ground band', () => {
  const profile = JSON.parse(readFileSync(path.join(DATA_DIR, 'generated', 'full-profile.json'), 'utf8'))
  const world = JSON.parse(readFileSync(path.join(DATA_DIR, 'world.v2.json'), 'utf8'))
  const a = profile.arrays
  const full = world.routes.find((r) => r.id === 'full')
  const lanes = manifest.lanes

  let halfWidth = 0
  for (const cell of full.cells) {
    const cl = cell.layers.collision
    if (!cl) continue // P2 B courtyard cut: full-000 has no route collision layer (landmark floor+wall owns it)
    if (Array.isArray(cl.ground?.lats)) {
      for (const v of cl.ground.lats) halfWidth = Math.max(halfWidth, Math.abs(v))
    }
    // B2 S4 (task-50): canonical layers are collider-proxy-v1; ground ramp `shape.lats`.
    if (cl.format === 'collider-proxy-v1' && cl.records?.[0]?.url) {
      const doc = JSON.parse(readFileSync(path.join(DATA_DIR, cl.records[0].url), 'utf8'))
      // W31 union: a combined walkable collider also carries additive world surfaces (city-street-ground lats 7.25,
      // terrain trimesh, exit connectors). The route corridor band is defined by the route's own ramp kinds only.
      const unionDoc = cl.union !== undefined || String(cl.generator || '').includes('walkable-union') || String(doc.generator || '').includes('walkable-union')
      const routeKinds = new Set(['route-ground', 'street-ground', 'stair-ramp'])
      for (const p of doc.proxies || []) {
        if (p.semantic === 'ground' && p.shape?.type === 'ramp' && Array.isArray(p.shape.lats) && (!unionDoc || routeKinds.has(p.kind))) {
          for (const v of p.shape.lats) halfWidth = Math.max(halfWidth, Math.abs(v))
        }
      }
    }
  }
  // W44: union route-ground ramps now mirror the 13-col visual deck (lats ±6.5). The nav corridor band (lanes ±1.6 + margin)
  // stays 2.3 in the manifest. Check both: collision deck halfWidth 6.5, nav corridor band 2.3.
  assert.equal(halfWidth, 6.5)
  const corridorHalf = manifest.checks.corridorHalfWidthM
  assert.equal(corridorHalf, 2.3)

  let maxLaneErr = 0
  let maxYErr = 0
  let maxSErr = 0
  let maxXErr = 0
  let maxZErr = 0
  for (const nd of graph.nodes) {
    const row = Math.floor(nd.id / 3)
    const tl = Math.hypot(a.tx[row], a.tz[row])
    const nx = -a.tz[row] / tl
    const nz = a.tx[row] / tl
    const laneOffset = lanes[nd.lane]
    const gotU = (nd.x - a.x[row]) * nx + (nd.z - a.z[row]) * nz
    maxLaneErr = Math.max(maxLaneErr, Math.abs(gotU - laneOffset))
    const latIdx = profile.lats.indexOf(laneOffset)
    assert.ok(latIdx >= 0, 'lane must exist in the profile cross-section lats')
    maxYErr = Math.max(maxYErr, Math.abs(nd.y - round3(a.y[row] + profile.crossSectionDy[latIdx])))
    maxSErr = Math.max(maxSErr, Math.abs(nd.s - round3(a.s[row])))
    maxXErr = Math.max(maxXErr, Math.abs(nd.x - round3(a.x[row] + laneOffset * nx)))
    maxZErr = Math.max(maxZErr, Math.abs(nd.z - round3(a.z[row] + laneOffset * nz)))
  }
  assert.ok(maxLaneErr <= 0.002, 'max lane offset error ' + maxLaneErr)
  assert.equal(maxYErr, 0)
  assert.equal(maxSErr, 0)
  assert.equal(maxXErr, 0)
  assert.equal(maxZErr, 0)

  // sample the lateral coordinate along EVERY unique edge using the same
  // interpolated centreline + lateral normal model the builder used.
  let maxEdgeLateral = 0
  let worstEdge = null
  for (const e of UNIQUE_EDGES) {
    const n1 = graph.nodes[e.from]
    const n2 = graph.nodes[e.to]
    const r1 = Math.floor(e.from / 3)
    const r2 = Math.floor(e.to / 3)
    const lo = Math.min(r1, r2)
    const hi = Math.max(r1, r2)
    for (let q = 0; q <= 8; q += 1) {
      const t = q / 8
      const cx = a.x[lo] + (a.x[hi] - a.x[lo]) * t
      const cz = a.z[lo] + (a.z[hi] - a.z[lo]) * t
      const nx = -a.tz[lo] * (1 - t) + -a.tz[hi] * t
      const nz = a.tx[lo] * (1 - t) + a.tx[hi] * t
      const nm = Math.hypot(nx, nz)
      const px = n1.x + (n2.x - n1.x) * t
      const pz = n1.z + (n2.z - n1.z) * t
      const lat = Math.abs(((px - cx) * nx + (pz - cz) * nz) / nm)
      if (lat > maxEdgeLateral) {
        maxEdgeLateral = lat
        worstEdge = e.from + '-' + e.to + ':' + e.kind
      }
    }
  }
  assert.ok(maxEdgeLateral <= 1.65, 'max edge lateral ' + maxEdgeLateral + ' at ' + worstEdge)
  assert.ok(corridorHalf - maxEdgeLateral >= 0.5, 'corridor margin ' + (corridorHalf - maxEdgeLateral))
  approx(manifest.checks.maxEdgeLateralM, maxEdgeLateral, 1e-6, 'manifest maxEdgeLateralM')
  assert.ok(Math.abs(manifest.checks.corridorMarginM - (corridorHalf - maxEdgeLateral)) <= 1e-5)

  // every adjacency arc's cost equals the 3D Euclidean length of its stored nodes
  for (const e of UNIQUE_EDGES) {
    const p = graph.nodes[e.from]
    const q = graph.nodes[e.to]
    approx(e.cost, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), 1e-9, 'edge cost is Euclidean')
  }
})

// ===========================================================================
// 10. Loading contract: block order independent; incomplete load rejected
// ===========================================================================

test('createNavGraph: block load order is irrelevant; incomplete/duplicated loads are rejected', () => {
  const start = graph.nearestNodeAtS(1)
  const goal = graph.nearestNodeAtS(manifest.sources.world.sMax)
  const reference = graph.findPath(start.id, goal.id)
  assert.ok(reference)

  const reversed = createNavGraph(manifest, blocks.slice().reverse())
  const revPath = reversed.findPath(start.id, goal.id)
  assert.ok(revPath)
  approx(revPath.cost, reference.cost, 1e-9)
  assert.deepEqual(revPath.nodeIds, reference.nodeIds)
  assert.deepEqual(revPath.cellIds, reference.cellIds)
  assert.deepEqual(reversed.cellIds, graph.cellIds)

  // deterministic shuffle (different arrival order than manifest, same graph)
  const rnd = mulberry32(0x51f7)
  const shuffled = blocks.slice()
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const shufGraph = createNavGraph(manifest, shuffled)
  const shufPath = shufGraph.findPath(start.id, goal.id)
  assert.ok(shufPath)
  approx(shufPath.cost, reference.cost, 1e-9)
  assert.deepEqual(shufPath.cellIds, reference.cellIds)

  // missing block -> clear error (NavWorld must not path on a partial graph)
  assert.throws(() => createNavGraph(manifest, blocks.slice(0, 65)), /expected 66 cell blocks/)
  assert.throws(() => createNavGraph(manifest, blocks.slice(1)), /expected 66 cell blocks/)
  assert.throws(() => createNavGraph(manifest, [...blocks, blocks[0]]), /expected 66 cell blocks/)
  assert.throws(() => createNavGraph({ ...manifest, schemaVersion: 'bogus' }, blocks), /expected manifest schema/)

  // the constructor rejects duplicate undirected edges
  assert.throws(() => new NavGraph({
    nodes: graph.nodes.slice(0, 2),
    edges: [
      { from: 0, to: 1, cost: 1, kind: 'along' },
      { from: 0, to: 1, cost: 1, kind: 'lateral' },
    ],
  }), /duplicate undirected edge/)
})

// ===========================================================================
// 11. Nearest-node snapping helpers (used by future NPC/player route queries)
// ===========================================================================

test('nearestNode / nearestNodeAtS: 3D snapping, lane/cell/s filters, maxDistance', () => {
  const nd = graph.nodes[100] // row 33, centre lane
  assert.equal(nd.id, 100)
  assert.equal(nd.lane, 1)
  const exact = graph.nearestNode([nd.x, nd.y, nd.z])
  assert.ok(exact)
  assert.equal(exact.id, nd.id)

  // lane filter snaps to the same station's adjacent lane node
  const lane0 = graph.nearestNode([nd.x, nd.y, nd.z], { lane: 0 })
  assert.ok(lane0)
  assert.equal(lane0.lane, 0)
  assert.equal(lane0.cellId, nd.cellId)
  assert.equal(lane0.id, nd.id - 1)

  // cell filter / s range / maxDistance
  const midCell = manifest.cells[10]
  const midNode = graph.nearestNodeAtS((midCell.s[0] + midCell.s[1]) / 2)
  assert.ok(midNode)
  assert.equal(midNode.cellId, 'full-010')
  assert.equal(midNode.lane, 1)
  const inCell = graph.nearestNode([nd.x, nd.y, nd.z], { cellId: 'full-010' })
  assert.ok(inCell)
  assert.equal(inCell.cellId, 'full-010')
  const near500 = graph.nearestNode([nd.x, nd.y, nd.z], { sMin: 500, sMax: 600 })
  assert.ok(near500)
  assert.ok(near500.s >= 500 && near500.s <= 600)
  assert.equal(graph.nearestNode([nd.x + 1000, nd.y, nd.z], { maxDistanceM: 50 }), null)
  assert.ok(graph.nearestNode([nd.x + 1000, nd.y, nd.z], { maxDistanceM: 5000 }))

  // nearestNodeAtS honours lane + cell, and clamps gracefully outside s range
  const c42 = manifest.cells[42]
  const n42 = graph.nearestNodeAtS((c42.s[0] + c42.s[1]) / 2, { lane: 2, cellId: 'full-042' })
  assert.ok(n42)
  assert.equal(n42.cellId, 'full-042')
  assert.equal(n42.lane, 2)
  assert.equal(graph.nearestNodeAtS(-10).s, 0)
  approx(graph.nearestNodeAtS(1e9).s, round3(manifest.cells[manifest.cells.length - 1].s[1]), 1e-9)

  // point-based path can pin each end to a lane via NearestNodeOptions
  const a = graph.nearestNodeAtS(200)
  const b = graph.nearestNodeAtS(300)
  const pp = graph.findPathBetweenPoints([a.x, a.y, a.z], [b.x, b.y, b.z], { start: { lane: 0 }, goal: { lane: 2 } })
  assert.ok(pp)
  assert.equal(graph.nodes[pp.nodeIds[0]].lane, 0)
  assert.equal(graph.nodes[pp.nodeIds[pp.nodeIds.length - 1]].lane, 2)
  assert.ok(pp.cost > 0)
})
