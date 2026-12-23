/**
 * B4 nav v1 — engine-agnostic cross-cell waypoint graph + A* pathfinder.
 *
 * Pure data + pure functions: no DOM, no Babylon, no Node built-ins, so the
 * same module runs in the browser (future NavWorld) and in node unit tests.
 *
 * Data contract (written by scripts/build-nav-graph.mjs, see docs/plans/B4-nav-v1.md):
 *   - manifest: public/data/generated/nav/manifest.json   (nav-graph-v1)
 *       cells[]   one summary per world route cell (66 for route "full")
 *       portals[] cross-cell edges between the last ring of cell k and the first
 *                 ring of cell k+1 (7 edges per boundary: 3 same-lane + 4 adjacent-lane)
 *       stats/checks/sampling/sources
 *   - block:    public/data/generated/nav/cells/<cellId>.nav.json  (nav-cell-v1)
 *       nodes[]   { id, x, y, z, s, lane }; node id = profileRow * 3 + lane
 *       edges[]   [from, to, cost, kind] undirected; kind = along | lateral | diagonal
 *
 * Topology:
 *   station (full-profile row) × 3 lateral lanes (u = -1.6, 0, +1.6 m, right normal (-tz, tx))
 *   along     same lane, next station               (inside a cell only)
 *   lateral   same station, adjacent lane
 *   diagonal  next station, adjacent lane only      (|delta lane| = 1)
 *   portal    next cell, same or adjacent lane      (stored in manifest.portals, not in blocks)
 *
 * Edge cost = 3D Euclidean length of the rounded node coordinates; A* uses the
 * straight-line 3D distance to the goal, which is admissible and consistent.
 * The graph is undirected, so paths work in both directions (uphill/downhill).
 *
 * Typical use:
 *   const manifest = await (await fetch('/data/generated/nav/manifest.json')).json()
 *   const blocks = await Promise.all(manifest.cells.map(c => fetch('/data/' + c.block).then(r => r.json())))
 *   const graph = createNavGraph(manifest, blocks)
 *   const start = graph.nearestNodeAtS(1)           // centre lane, s ≈ 1 m
 *   const goal = graph.nearestNodeAtS(9869.6327)    // centre lane, last station
 *   const path = graph.findPath(start.id, goal.id)  // -> { nodeIds, points, cost, cellIds, ... }
 */

export const NAV_GRAPH_SCHEMA = 'nav-graph-v1' as const
export const NAV_CELL_SCHEMA = 'nav-cell-v1' as const
export const NAV_EDGE_KINDS = ['along', 'lateral', 'diagonal', 'portal'] as const

export type NavEdgeKind = (typeof NAV_EDGE_KINDS)[number]

/** [x, y, z] tuple in world metres (y is up). */
export type Vec3 = readonly [number, number, number]

/** Object form accepted anywhere a point is expected. */
export interface XyzPoint {
  readonly x: number
  readonly y: number
  readonly z: number
}

export type NavPoint = Vec3 | XyzPoint

export interface NavCellNode {
  readonly id: number
  readonly x: number
  readonly y: number
  readonly z: number
  readonly s: number
  readonly lane: number
}

export interface NavGraphNode extends NavCellNode {
  /** World cell that owns this node (from manifest.cells[].id). */
  readonly cellId: string
}

/** Undirected edge inside one cell: [from, to, cost, kind]; from < to. */
export type NavBlockEdge = readonly [from: number, to: number, cost: number, kind: NavEdgeKind]

export interface NavCellBlock {
  readonly schemaVersion: string
  readonly routeId: string
  readonly cellId: string
  readonly s: readonly [number, number]
  readonly firstNodeId: number
  readonly lanes: readonly number[]
  readonly nodes: readonly NavCellNode[]
  readonly edges: readonly NavBlockEdge[]
}

export interface NavCellSummary {
  readonly id: string
  readonly s: readonly [number, number]
  readonly block: string
  readonly bytes: number
  readonly sha256: string
  readonly firstStation: number
  readonly lastStation: number
  readonly stationCount: number
  readonly firstNodeId: number
  readonly lastNodeId: number
  readonly nodeCount: number
  readonly edgeCount: number
}

/** Cross-cell edge: [from, to, cost]; fromNodeIds/toNodeIds are the two boundary rings. */
export type NavPortalEdge = readonly [from: number, to: number, cost: number]

export interface NavPortal {
  readonly id: string
  readonly fromCell: string
  readonly toCell: string
  readonly s: number
  readonly fromNodeIds: readonly number[]
  readonly toNodeIds: readonly number[]
  readonly edges: readonly NavPortalEdge[]
}

export interface NavGraphStats {
  readonly cells: number
  readonly stations: number
  readonly nodes: number
  readonly edges: number
  readonly edgesByKind: Readonly<Record<NavEdgeKind, number>>
  readonly portals: number
  readonly portalEdges: number
}

export interface NavGraphManifest {
  readonly schemaVersion: string
  readonly routeId: string
  readonly routeTitle?: string | null
  readonly generatedBy?: string
  readonly units?: string
  readonly pointOrder?: string
  readonly lanes: readonly number[]
  readonly sampling?: Readonly<Record<string, unknown>>
  readonly sources?: Readonly<Record<string, unknown>>
  readonly adjacency?: Readonly<Record<string, unknown>>
  readonly stats: NavGraphStats
  readonly checks?: Readonly<Record<string, unknown>>
  readonly cells: readonly NavCellSummary[]
  readonly portals: readonly NavPortal[]
}

export interface NavEdge {
  readonly from: number
  readonly to: number
  readonly cost: number
  readonly kind: NavEdgeKind
}

/** One directed arc in the adjacency list (both directions exist for every edge). */
export interface NavArc {
  readonly to: number
  readonly cost: number
  readonly kind: NavEdgeKind
}

export interface NavGraphData {
  readonly nodes: readonly NavGraphNode[]
  readonly edges: readonly NavEdge[]
  readonly manifest?: NavGraphManifest | null
}

export interface AStarOptions {
  /** Stop (return null) after expanding this many nodes; guards pathological graphs. Default: unlimited. */
  readonly maxExpanded?: number
}

export interface NearestNodeOptions {
  readonly cellId?: string
  readonly lane?: number
  readonly sMin?: number
  readonly sMax?: number
  readonly maxDistanceM?: number
}

export interface PathBetweenPointsOptions extends AStarOptions {
  readonly start?: NearestNodeOptions
  readonly goal?: NearestNodeOptions
}

export interface NavPath {
  /** Node ids from start to goal, inclusive. */
  readonly nodeIds: number[]
  /** [x, y, z] per node, same order as nodeIds. */
  readonly points: Vec3[]
  /** Sum of edge costs along the path (3D Euclidean, metres). */
  readonly cost: number
  /** Number of nodes expanded by A* (excludes queue duplicates discarded as closed). */
  readonly expanded: number
  /** Distinct cell ids visited, in first-visit order. */
  readonly cellIds: string[]
  /** Number of adjacent-node cell changes along the path (65 for a full-route traverse). */
  readonly cellTransitions: number
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const EDGE_KIND_SET: ReadonlySet<string> = new Set(NAV_EDGE_KINDS)

export function pointToVec3(point: NavPoint): Vec3 {
  if (Array.isArray(point)) {
    const tuple = point as Vec3
    return [tuple[0], tuple[1], tuple[2]]
  }
  const p = point as XyzPoint
  return [p.x, p.y, p.z]
}

function distance3(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Binary min-heap keyed by f-score; values are node ids. */
class MinHeap<T> {
  private readonly keys: number[] = []
  private readonly values: T[] = []

  get size(): number {
    return this.keys.length
  }

  push(key: number, value: T): void {
    let i = this.keys.length
    this.keys.push(key)
    this.values.push(value)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (this.keys[parent] <= key) break
      this.keys[i] = this.keys[parent]
      this.values[i] = this.values[parent]
      i = parent
    }
    this.keys[i] = key
    this.values[i] = value
  }

  pop(): T | undefined {
    const size = this.keys.length
    if (size === 0) return undefined
    const top = this.values[0]
    const lastKey = this.keys.pop() as number
    const lastValue = this.values.pop() as T
    const m = this.keys.length
    if (m > 0) {
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= m) break
        if (child + 1 < m && this.keys[child + 1] < this.keys[child]) child += 1
        if (this.keys[child] >= lastKey) break
        this.keys[i] = this.keys[child]
        this.values[i] = this.values[child]
        i = child
      }
      this.keys[i] = lastKey
      this.values[i] = lastValue
    }
    return top
  }
}

// ---------------------------------------------------------------------------
// NavGraph
// ---------------------------------------------------------------------------

/**
 * Immutable loaded waypoint graph. Build from manifest + all cell blocks via
 * createNavGraph(), or from plain nodes/edges with new NavGraph({ nodes, edges })
 * for tests and synthetic maps.
 */
export class NavGraph {
  readonly nodes: readonly NavGraphNode[]
  /** Undirected edges stored as symmetric adjacency lists; sorted by (to, kind). */
  readonly adjacency: readonly (readonly NavArc[])[]
  readonly edgeCount: number
  readonly manifest: NavGraphManifest | null
  /** Index of the centre lane among the loaded nodes (1 for [-1.6, 0, +1.6]). */
  readonly centerLane: number
  readonly laneCount: number
  /** Distinct cell ids in node order. */
  readonly cellIds: readonly string[]

  constructor(data: NavGraphData) {
    const nodes = data.nodes
    const edges = data.edges
    const n = nodes.length
    if (!Number.isInteger(n) || n === 0) throw new Error('NavGraph: nodes must be a non-empty array')

    let minLane = Number.POSITIVE_INFINITY
    let maxLane = Number.NEGATIVE_INFINITY
    const seenCell = new Set<string>()
    const cellIds: string[] = []
    for (let i = 0; i < n; i += 1) {
      const nd = nodes[i]
      if (!nd || nd.id !== i) throw new Error('NavGraph: nodes[i].id must equal i (got ' + (nd && nd.id) + ' at ' + i + ')')
      for (const key of ['x', 'y', 'z', 's'] as const) {
        if (!Number.isFinite(nd[key])) throw new Error('NavGraph: non-finite ' + key + ' on node ' + i)
      }
      if (!Number.isInteger(nd.lane)) throw new Error('NavGraph: lane must be an integer on node ' + i)
      if (typeof nd.cellId !== 'string' || nd.cellId.length === 0) throw new Error('NavGraph: node ' + i + ' has no cellId')
      if (nd.lane < minLane) minLane = nd.lane
      if (nd.lane > maxLane) maxLane = nd.lane
      if (!seenCell.has(nd.cellId)) {
        seenCell.add(nd.cellId)
        cellIds.push(nd.cellId)
      }
    }

    const adjacency: NavArc[][] = Array.from({ length: n }, () => [])
    const seenEdge = new Set<number>()
    for (let eIdx = 0; eIdx < edges.length; eIdx += 1) {
      const e = edges[eIdx]
      if (!e || !Number.isInteger(e.from) || !Number.isInteger(e.to)) throw new Error('NavGraph: bad edge #' + eIdx)
      if (e.from < 0 || e.from >= n || e.to < 0 || e.to >= n) throw new Error('NavGraph: edge endpoint out of range #' + eIdx)
      if (e.from === e.to) throw new Error('NavGraph: self loop at node ' + e.from)
      if (!Number.isFinite(e.cost) || e.cost <= 0) throw new Error('NavGraph: edge #' + eIdx + ' has invalid cost')
      if (!EDGE_KIND_SET.has(e.kind)) throw new Error('NavGraph: edge #' + eIdx + ' has unknown kind ' + String(e.kind))
      const lo = Math.min(e.from, e.to)
      const hi = Math.max(e.from, e.to)
      const key = lo * n + hi
      if (seenEdge.has(key)) throw new Error('NavGraph: duplicate undirected edge ' + lo + '-' + hi)
      seenEdge.add(key)
      adjacency[e.from].push({ to: e.to, cost: e.cost, kind: e.kind })
      adjacency[e.to].push({ to: e.from, cost: e.cost, kind: e.kind })
    }
    for (const list of adjacency) {
      list.sort((a, b) => (a.to - b.to) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0))
    }

    this.nodes = nodes
    this.adjacency = adjacency
    this.edgeCount = seenEdge.size
    this.manifest = data.manifest ?? null
    this.laneCount = maxLane - minLane + 1
    this.centerLane = Math.round((minLane + maxLane) / 2)
    this.cellIds = cellIds
  }

  /** Nearest node to a world point (3D Euclidean), optionally filtered. */
  nearestNode(point: NavPoint, options: NearestNodeOptions = {}): NavGraphNode | null {
    const [px, py, pz] = pointToVec3(point)
    let best: NavGraphNode | null = null
    let bestD2 = Number.POSITIVE_INFINITY
    for (const nd of this.nodes) {
      if (options.cellId !== undefined && nd.cellId !== options.cellId) continue
      if (options.lane !== undefined && nd.lane !== options.lane) continue
      if (options.sMin !== undefined && nd.s < options.sMin) continue
      if (options.sMax !== undefined && nd.s > options.sMax) continue
      const dx = nd.x - px
      const dy = nd.y - py
      const dz = nd.z - pz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        best = nd
      }
    }
    if (best === null) return null
    if (options.maxDistanceM !== undefined && Math.sqrt(bestD2) > options.maxDistanceM) return null
    return best
  }

  /**
   * Node at (or nearest in arc s to) a given s on the chosen lane.
   * Default lane = centre lane; default searches all cells.
   */
  nearestNodeAtS(s: number, options: { lane?: number; cellId?: string } = {}): NavGraphNode | null {
    const lane = options.lane ?? this.centerLane
    let best: NavGraphNode | null = null
    let bestDelta = Number.POSITIVE_INFINITY
    for (const nd of this.nodes) {
      if (nd.lane !== lane) continue
      if (options.cellId !== undefined && nd.cellId !== options.cellId) continue
      const d = Math.abs(nd.s - s)
      if (d < bestDelta) {
        bestDelta = d
        best = nd
      }
    }
    return best
  }

  /** A* shortest path between two loaded node ids. Returns null when unreachable / over budget. */
  findPath(startId: number, goalId: number, options: AStarOptions = {}): NavPath | null {
    return findPathAStar(this, startId, goalId, options)
  }

  /** Snap two world points to the nearest nodes and run A*. */
  findPathBetweenPoints(start: NavPoint, goal: NavPoint, options: PathBetweenPointsOptions = {}): NavPath | null {
    const startNode = this.nearestNode(start, options.start)
    const goalNode = this.nearestNode(goal, options.goal)
    if (startNode === null || goalNode === null) return null
    const astarOptions: AStarOptions = options.maxExpanded === undefined ? {} : { maxExpanded: options.maxExpanded }
    return this.findPath(startNode.id, goalNode.id, astarOptions)
  }
}

/**
 * A* over a NavGraph. Undirected graph, positive Euclidean edge costs, and an
 * admissible + consistent 3D straight-line heuristic => the returned path is
 * cost-optimal (ties are broken deterministically by heap insertion order).
 */
export function findPathAStar(
  graph: NavGraph,
  startId: number,
  goalId: number,
  options: AStarOptions = {},
): NavPath | null {
  const nodes = graph.nodes
  const n = nodes.length
  if (
    !Number.isInteger(startId) || !Number.isInteger(goalId) ||
    startId < 0 || goalId < 0 || startId >= n || goalId >= n
  ) {
    return null
  }
  const maxExpanded = options.maxExpanded ?? Number.POSITIVE_INFINITY
  if (!(maxExpanded > 0)) return null

  const goal = nodes[goalId]
  const heuristic = (id: number): number => distance3(nodes[id], goal)

  const gScore = new Float64Array(n)
  gScore.fill(Number.POSITIVE_INFINITY)
  const parent = new Int32Array(n)
  parent.fill(-1)
  const closed = new Uint8Array(n)
  const heap = new MinHeap<number>()

  gScore[startId] = 0
  heap.push(heuristic(startId), startId)
  let expanded = 0

  while (heap.size > 0) {
    if (expanded >= maxExpanded) return null
    const u = heap.pop() as number
    if (closed[u] === 1) continue
    closed[u] = 1
    expanded += 1

    if (u === goalId) {
      const nodeIds: number[] = []
      let cur = goalId
      for (;;) {
        nodeIds.push(cur)
        if (cur === startId) break
        cur = parent[cur]
        if (cur === -1) return null
      }
      nodeIds.reverse()

      const points: Vec3[] = nodeIds.map((id) => {
        const nd = nodes[id]
        return [nd.x, nd.y, nd.z] as Vec3
      })
      const cellIds: string[] = []
      let lastCell = ''
      let cellTransitions = 0
      for (const id of nodeIds) {
        const cid = nodes[id].cellId
        if (cid !== lastCell) {
          if (lastCell !== '') cellTransitions += 1
          if (!cellIds.includes(cid)) cellIds.push(cid)
          lastCell = cid
        }
      }

      return { nodeIds, points, cost: gScore[goalId], expanded, cellIds, cellTransitions }
    }

    const base = gScore[u]
    for (const arc of graph.adjacency[u]) {
      if (closed[arc.to] === 1) continue
      const next = base + arc.cost
      if (next < gScore[arc.to]) {
        gScore[arc.to] = next
        parent[arc.to] = u
        heap.push(next + heuristic(arc.to), arc.to)
      }
    }
  }
  return null
}

/** Alias for callers that prefer the short name. */
export const aStar = findPathAStar

/**
 * Build the full NavGraph from a nav-graph-v1 manifest and ALL of its cell
 * blocks (any order). Cross-cell edges come from manifest.portals.
 * Throws when the loaded set is incomplete or a block is inconsistent.
 */
export function createNavGraph(manifest: NavGraphManifest, blocks: readonly NavCellBlock[]): NavGraph {
  if (!manifest || manifest.schemaVersion !== NAV_GRAPH_SCHEMA) {
    throw new Error('createNavGraph: expected manifest schema ' + NAV_GRAPH_SCHEMA)
  }
  if (!Array.isArray(manifest.cells) || manifest.cells.length === 0) throw new Error('createNavGraph: manifest.cells is empty')
  if (blocks.length !== manifest.cells.length) {
    throw new Error('createNavGraph: expected ' + manifest.cells.length + ' cell blocks, got ' + blocks.length)
  }

  const byId = new Map<string, NavCellBlock>()
  for (const block of blocks) {
    if (!block || typeof block.cellId !== 'string') throw new Error('createNavGraph: block without cellId')
    if (block.schemaVersion !== NAV_CELL_SCHEMA) throw new Error('createNavGraph: ' + block.cellId + ' schema is ' + block.schemaVersion)
    if (byId.has(block.cellId)) throw new Error('createNavGraph: duplicate block ' + block.cellId)
    byId.set(block.cellId, block)
  }

  const nodes: NavGraphNode[] = []
  const edges: NavEdge[] = []

  for (const cell of manifest.cells) {
    const block = byId.get(cell.id)
    if (!block) throw new Error('createNavGraph: missing block for ' + cell.id)
    if (block.routeId !== manifest.routeId) throw new Error('createNavGraph: ' + cell.id + ' routeId mismatch')
    if (Math.abs(block.s[0] - cell.s[0]) > 1e-9 || Math.abs(block.s[1] - cell.s[1]) > 1e-9) {
      throw new Error('createNavGraph: ' + cell.id + ' s range mismatch')
    }
    if (block.firstNodeId !== cell.firstNodeId) throw new Error('createNavGraph: ' + cell.id + ' firstNodeId mismatch')
    if (block.nodes.length !== cell.nodeCount || block.edges.length !== cell.edgeCount) {
      throw new Error('createNavGraph: ' + cell.id + ' node/edge count mismatch')
    }
    if (block.nodes.length === 0) throw new Error('createNavGraph: ' + cell.id + ' has no nodes')
    for (let i = 0; i < block.nodes.length; i += 1) {
      const bn = block.nodes[i]
      const expectedId = cell.firstNodeId + i
      if (bn.id !== expectedId) throw new Error('createNavGraph: ' + cell.id + ' node id ' + bn.id + ' != ' + expectedId)
      if (!Number.isInteger(bn.lane) || bn.lane < 0 || bn.lane >= block.lanes.length) {
        throw new Error('createNavGraph: ' + cell.id + ' node ' + bn.id + ' has bad lane ' + bn.lane)
      }
      for (const key of ['x', 'y', 'z', 's'] as const) {
        if (!Number.isFinite(bn[key])) throw new Error('createNavGraph: ' + cell.id + ' node ' + bn.id + ' has non-finite ' + key)
      }
      nodes.push({ id: bn.id, x: bn.x, y: bn.y, z: bn.z, s: bn.s, lane: bn.lane, cellId: cell.id })
    }
    for (const e of block.edges) {
      if (!Array.isArray(e) || e.length !== 4) throw new Error('createNavGraph: ' + cell.id + ' has a malformed edge')
      const [from, to, cost, kind] = e
      if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error('createNavGraph: ' + cell.id + ' edge endpoint is not an integer')
      if (from < cell.firstNodeId || from > cell.lastNodeId || to < cell.firstNodeId || to > cell.lastNodeId) {
        throw new Error('createNavGraph: ' + cell.id + ' edge endpoint outside block node range')
      }
      if (!Number.isFinite(cost) || cost <= 0) throw new Error('createNavGraph: ' + cell.id + ' edge has invalid cost')
      if (kind === 'portal') throw new Error('createNavGraph: ' + cell.id + ' block must not contain portal edges')
      edges.push({ from, to, cost, kind })
    }
  }

  if (nodes.length !== manifest.stats.nodes) {
    throw new Error('createNavGraph: node count ' + nodes.length + ' != manifest.stats.nodes ' + manifest.stats.nodes)
  }
  for (let i = 0; i < nodes.length; i += 1) {
    if (nodes[i].id !== i) throw new Error('createNavGraph: node ids must be a contiguous 0..N-1 order (got ' + nodes[i].id + ' at ' + i + ')')
  }

  for (const portal of manifest.portals ?? []) {
    if (!portal || !Array.isArray(portal.edges)) throw new Error('createNavGraph: malformed portal')
    for (const e of portal.edges) {
      if (!Array.isArray(e) || e.length !== 3) throw new Error('createNavGraph: malformed portal edge')
      const [from, to, cost] = e
      if (!Number.isInteger(from) || !Number.isInteger(to) || !Number.isFinite(cost) || cost <= 0) {
        throw new Error('createNavGraph: invalid portal edge in ' + portal.id)
      }
      if (from < 0 || from >= nodes.length || to < 0 || to >= nodes.length) throw new Error('createNavGraph: portal edge out of range')
      edges.push({ from, to, cost, kind: 'portal' })
    }
  }

  if (edges.length !== manifest.stats.edges) {
    throw new Error('createNavGraph: edge count ' + edges.length + ' != manifest.stats.edges ' + manifest.stats.edges)
  }
  return new NavGraph({ nodes, edges, manifest })
}
