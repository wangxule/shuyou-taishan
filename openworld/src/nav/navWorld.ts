/**
 * B4 NavWorld — multi-route navigation query facade over the per-route waypoint graphs.
 *
 * The route-local graphs are built by createNavGraph() (src/nav/navGraph.ts) from each
 * route's nav-graph-v1 manifest + nav-cell-v1 blocks. NavWorld adds:
 *   - O(1) route lookup + an "active route" (the route the player is currently on),
 *   - route-scoped nearestNode / nearestNodeAtS / findPath / findPathBetweenPoints
 *     (routeId optional -> active route),
 *   - connectivity() proof per route (all cells reachable) and for the union,
 *   - cross-route queries (findPathAcrossRoutes) via *seam bridges*: spatial links
 *     between nodes of two routes that are the same place in the world.
 *
 * Seam bridges
 * ------------
 * full, street and stairs are alternate geometry representations of the same
 * corridor (different s parameterisations / repairs). A seam bridge connects a node
 * of route A to the nearest node of route B when the 3D distance is <= 0.75 m
 * (0.75 m = default). Seam bridges are query-level links only: they are derived
 * from node geometry at query time, never written into the nav data / world.v2,
 * and they are NOT gameplay portals. With seams enabled the union of all three
 * routes is one connected component (street <-> full <-> stairs); with seams
 * disabled, different routes are independent graphs and cross-route path = null.
 * Seam crossings carry a small default penalty (seamPenaltyM = 0.25 m) so the union
 * A* does not zigzag between the two coincident geometry representations; pass
 * seamPenaltyM: 0 for the pure Euclidean union shortest path.
 *
 * Pure ESM/data module (no DOM / Babylon); fetch is only used by loadNavWorld().
 */
import {
  NavGraph,
  createNavGraph,
  type AStarOptions,
  type NavCellBlock,
  type NavGraphManifest,
  type NavGraphNode,
  type NavPath,
  type NavPoint,
  type NearestNodeOptions,
  type PathBetweenPointsOptions,
  type Vec3,
} from './navGraph.ts'
import { createNavigationLayerLoader, loadNavigationManifest } from '../world/navigationLoader.ts'
import type { WorldRoute } from '../world/worldContract.ts'

export const NAV_WORLD_SCHEMA = 'nav-world-v1'
export const NAV_WORLD_DEFAULT_SEAM_MAX_DISTANCE_M = 0.75
/** Default penalty (metres) per seam crossing: avoids geometry-noise zigzag between coincident routes. */
export const NAV_WORLD_DEFAULT_SEAM_PENALTY_M = 0.25

export interface NavWorldRouteData {
  readonly routeId: string
  readonly manifest: NavGraphManifest
  readonly blocks: readonly NavCellBlock[]
}

export interface NavWorldOptions {
  /** Route used when a query does not pass an explicit routeId. Default: the first route. */
  readonly activeRouteId?: string
  /** Seam bridge max 3D distance (metres). Default 0.75. */
  readonly seamMaxDistanceM?: number
  /** Extra cost per seam crossing (metres, default 0 = pure Euclidean union shortest path). */
  readonly seamPenaltyM?: number
}

export interface NavWorldConnectivity {
  readonly routeId: string
  readonly nodes: number
  /** Nodes reachable from node 0. */
  readonly reached: number
  readonly components: number
  readonly allConnected: boolean
}

export interface NavWorldSeamSummary {
  readonly pair: string
  readonly fromRouteId: string
  readonly toRouteId: string
  readonly maxDistanceM: number
  readonly bridges: number
  readonly maxBridgeDistanceM: number
  readonly maxBridgeCost: number
}

export interface NavWorldSummary {
  readonly schemaVersion: string
  readonly activeRouteId: string
  readonly routeIds: readonly string[]
  readonly seamMaxDistanceM: number
  readonly seamPenaltyM: number
  readonly routes: readonly {
    readonly routeId: string
    readonly active: boolean
    readonly cells: number
    readonly nodes: number
    readonly edges: number
    readonly portals: number
    readonly portalEdges: number
    readonly connectivity: NavWorldConnectivity
  }[]
  readonly seams: readonly NavWorldSeamSummary[]
  readonly unionConnectivity: { readonly nodes: number; readonly reached: number; readonly components: number; readonly allConnected: boolean; readonly seams: boolean }
}

export interface NavWorldEndpoint {
  /** Default: active route. */
  readonly routeId?: string
  /** Route-local node id (0..N-1). */
  readonly nodeId?: number
  /** World point to snap to the nearest node (3D Euclidean). */
  readonly point?: NavPoint
  /** Arc-length s to snap to the nearest node on a lane (default: centre lane). */
  readonly s?: number
  readonly lane?: number
}

export interface NavWorldPath extends NavPath {
  readonly routeId: string
}

export interface NavWorldCrossRoutePath extends NavPath {
  /** Starting route id (same as routeIds[0]). */
  readonly routeId: string
  /** Distinct route ids visited, in visit order. */
  readonly routeIds: string[]
  /** Number of seam (route) crossings along the path. */
  readonly routeTransitions: number
  /** routeId#nodeId per node, aligned with nodeIds. */
  readonly nodeKeys: string[]
  readonly seamEdges: { readonly fromRouteId: string; readonly fromNodeId: number; readonly toRouteId: string; readonly toNodeId: number; readonly cost: number }[]
}

export interface NavWorldCrossRouteOptions {
  /** Allow seam bridges (default true). Pass false to forbid leaving a route. */
  readonly seams?: boolean
  /** Extra cost per seam crossing (metres, default 0 = pure Euclidean union shortest path). */
  readonly seamPenaltyM?: number
  readonly maxExpanded?: number
}

interface SeamEdge {
  readonly toRouteIndex: number
  readonly toNodeId: number
  readonly cost: number
  readonly distance: number
}

function routeDistance(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Binary min-heap keyed by f-score; values are integer state ids. */
class MinHeap {
  private keys: number[] = []
  private values: number[] = []
  get size(): number { return this.keys.length }
  push(key: number, value: number): void {
    let i = this.keys.length
    this.keys.push(key)
    this.values.push(value)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.keys[p] <= key) break
      this.keys[i] = this.keys[p]
      this.values[i] = this.values[p]
      i = p
    }
    this.keys[i] = key
    this.values[i] = value
  }
  pop(): number {
    const top = this.values[0]
    const lastKey = this.keys.pop() as number
    const lastVal = this.values.pop() as number
    const m = this.keys.length
    if (m > 0) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= m) break
        if (c + 1 < m && this.keys[c + 1] < this.keys[c]) c += 1
        if (this.keys[c] >= lastKey) break
        this.keys[i] = this.keys[c]
        this.values[i] = this.values[c]
        i = c
      }
      this.keys[i] = lastKey
      this.values[i] = lastVal
    }
    return top
  }
}

/** BFS reachability + component count over a graph's adjacency lists. */
export function graphConnectivity(graph: NavGraph, routeId = ''): NavWorldConnectivity {
  const n = graph.nodes.length
  const seen = new Uint8Array(n)
  let components = 0
  let reachedFromZero = 0
  for (let s = 0; s < n; s += 1) {
    if (seen[s]) continue
    components += 1
    const queue: number[] = [s]
    seen[s] = 1
    for (let h = 0; h < queue.length; h += 1) {
      const u = queue[h]
      if (s === 0) reachedFromZero += 1
      for (const arc of graph.adjacency[u]) {
        if (!seen[arc.to]) { seen[arc.to] = 1; queue.push(arc.to) }
      }
    }
  }
  return { routeId, nodes: n, reached: reachedFromZero, components, allConnected: components === 1 && reachedFromZero === n }
}

function endpointKey(routeId: string, nodeId: number): string {
  return routeId + '#' + nodeId
}

/**
 * NavWorld: registry of route-local NavGraphs + active route + route-aware queries.
 */
export class NavWorld {
  readonly schemaVersion = NAV_WORLD_SCHEMA
  readonly routeIds: readonly string[]
  readonly seamMaxDistanceM: number
  readonly seamPenaltyM: number
  private readonly graphs = new Map<string, NavGraph>()
  private readonly connectivityCache = new Map<string, NavWorldConnectivity>()
  private readonly seamCache = new Map<string, SeamEdge[][] | null>()
  private readonly seamSummaryCache = new Map<string, NavWorldSeamSummary>()
  private _activeRouteId: string

  constructor(routes: readonly NavWorldRouteData[], options: NavWorldOptions = {}) {
    if (!Array.isArray(routes) || routes.length === 0) throw new Error('NavWorld: at least one route is required')
    for (const r of routes) {
      if (!r || typeof r.routeId !== 'string' || !r.routeId) throw new Error('NavWorld: route without routeId')
      if (this.graphs.has(r.routeId)) throw new Error('NavWorld: duplicate route ' + r.routeId)
      const graph = createNavGraph(r.manifest, r.blocks)
      if (r.manifest.routeId !== r.routeId) throw new Error('NavWorld: manifest.routeId ' + String(r.manifest.routeId) + ' != routeId ' + r.routeId)
      this.graphs.set(r.routeId, graph)
    }
    this.routeIds = routes.map((r) => r.routeId)
    this.seamMaxDistanceM = options.seamMaxDistanceM ?? NAV_WORLD_DEFAULT_SEAM_MAX_DISTANCE_M
    if (!(this.seamMaxDistanceM > 0)) throw new Error('NavWorld: seamMaxDistanceM must be > 0')
    this.seamPenaltyM = options.seamPenaltyM ?? NAV_WORLD_DEFAULT_SEAM_PENALTY_M
    if (!(this.seamPenaltyM >= 0)) throw new Error('NavWorld: seamPenaltyM must be >= 0')
    const active = options.activeRouteId ?? this.routeIds[0]
    if (!this.graphs.has(active)) throw new Error('NavWorld: unknown activeRouteId ' + active)
    this._activeRouteId = active
  }

  get activeRouteId(): string { return this._activeRouteId }

  /** Switch the active route (the route used by queries without an explicit routeId). */
  setActiveRoute(routeId: string): void {
    if (!this.graphs.has(routeId)) throw new Error('NavWorld: unknown route ' + routeId)
    this._activeRouteId = routeId
  }

  hasRoute(routeId: string): boolean { return this.graphs.has(routeId) }

  /** Route id resolution: explicit routeId (validated) or the active route. */
  resolveRouteId(routeId?: string): string {
    const id = routeId ?? this._activeRouteId
    if (!this.graphs.has(id)) throw new Error('NavWorld: unknown route ' + id)
    return id
  }

  graph(routeId?: string): NavGraph {
    return this.graphs.get(this.resolveRouteId(routeId)) as NavGraph
  }

  manifest(routeId?: string): NavGraphManifest {
    const m = this.graph(routeId).manifest
    if (!m) throw new Error('NavWorld: graph has no manifest')
    return m
  }

  connectivity(routeId?: string): NavWorldConnectivity {
    const id = this.resolveRouteId(routeId)
    let c = this.connectivityCache.get(id)
    if (!c) {
      c = graphConnectivity(this.graph(id), id)
      this.connectivityCache.set(id, c)
    }
    return c
  }

  nearestNode(point: NavPoint, options: NearestNodeOptions & { routeId?: string } = {}): NavGraphNode | null {
    const { routeId, ...rest } = options
    return this.graph(routeId).nearestNode(point, rest)
  }

  nearestNodeAtS(s: number, options: { routeId?: string; lane?: number; cellId?: string } = {}): NavGraphNode | null {
    const { routeId, ...rest } = options
    return this.graph(routeId).nearestNodeAtS(s, rest)
  }

  /** A* on one route (default: active route). Cross-cell paths inside the route work. */
  findPath(startId: number, goalId: number, options: AStarOptions & { routeId?: string } = {}): NavWorldPath | null {
    const { routeId, ...rest } = options
    const id = this.resolveRouteId(routeId)
    const path = this.graph(id).findPath(startId, goalId, rest)
    return path ? { ...path, routeId: id } : null
  }

  findPathBetweenPoints(start: NavPoint, goal: NavPoint, options: PathBetweenPointsOptions & { routeId?: string } = {}): NavWorldPath | null {
    const { routeId, ...rest } = options
    const id = this.resolveRouteId(routeId)
    const path = this.graph(id).findPathBetweenPoints(start, goal, rest)
    return path ? { ...path, routeId: id } : null
  }

  /** Snap both endpoints (nearest lane nodes at s) and A* along one route. */
  findPathBetweenS(fromS: number, toS: number, options: { routeId?: string; fromLane?: number; toLane?: number; maxExpanded?: number } = {}): NavWorldPath | null {
    const id = this.resolveRouteId(options.routeId)
    const graph = this.graph(id)
    const a = graph.nearestNodeAtS(fromS, options.fromLane === undefined ? {} : { lane: options.fromLane })
    const b = graph.nearestNodeAtS(toS, options.toLane === undefined ? {} : { lane: options.toLane })
    if (!a || !b) return null
    const path = graph.findPath(a.id, b.id, options.maxExpanded === undefined ? {} : { maxExpanded: options.maxExpanded })
    return path ? { ...path, routeId: id } : null
  }

  /** Resolve an endpoint (nodeId | point | s) on its route (default: active route). */
  resolveEndpoint(endpoint: NavWorldEndpoint): { routeId: string; node: NavGraphNode } | null {
    const routeId = this.resolveRouteId(endpoint.routeId)
    const graph = this.graph(routeId)
    if (endpoint.nodeId !== undefined) {
      if (!Number.isInteger(endpoint.nodeId) || endpoint.nodeId < 0 || endpoint.nodeId >= graph.nodes.length) return null
      return { routeId, node: graph.nodes[endpoint.nodeId] }
    }
    if (endpoint.point !== undefined) {
      const n = graph.nearestNode(endpoint.point, endpoint.lane === undefined ? {} : { lane: endpoint.lane })
      return n ? { routeId, node: n } : null
    }
    if (endpoint.s !== undefined) {
      const n = graph.nearestNodeAtS(endpoint.s, endpoint.lane === undefined ? {} : { lane: endpoint.lane })
      return n ? { routeId, node: n } : null
    }
    throw new Error('NavWorld endpoint needs nodeId, point or s')
  }

  // ------------------------------------------------------------------ seams

  private gridFor(graph: NavGraph): Map<string, number[]> {
    const cell = Math.max(this.seamMaxDistanceM, 0.25)
    const grid = new Map<string, number[]>()
    for (let i = 0; i < graph.nodes.length; i += 1) {
      const n = graph.nodes[i]
      const key = Math.floor(n.x / cell) + ',' + Math.floor(n.y / cell) + ',' + Math.floor(n.z / cell)
      const list = grid.get(key)
      if (list) list.push(i)
      else grid.set(key, [i])
    }
    return grid
  }

  private computeSeamPair(i: number, j: number): SeamEdge[][] | null {
    const aGraph = this.graph(this.routeIds[i])
    const bGraph = this.graph(this.routeIds[j])
    // Query the smaller graph against a grid index of the larger one.
    const swap = aGraph.nodes.length > bGraph.nodes.length
    const small = swap ? bGraph : aGraph
    const big = swap ? aGraph : bGraph
    const smallOffsetRoute = swap ? j : i
    const cell = Math.max(this.seamMaxDistanceM, 0.25)
    const grid = this.gridFor(big)
    const out: SeamEdge[][] = Array.from({ length: small.nodes.length }, () => [])
    let maxDist = 0
    let count = 0
    for (let s = 0; s < small.nodes.length; s += 1) {
      const nd = small.nodes[s]
      const gx = Math.floor(nd.x / cell)
      const gy = Math.floor(nd.y / cell)
      const gz = Math.floor(nd.z / cell)
      let bestId = -1
      let bestD2 = this.seamMaxDistanceM * this.seamMaxDistanceM
      for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) {
        const list = grid.get((gx + dx) + ',' + (gy + dy) + ',' + (gz + dz))
        if (!list) continue
        for (const bid of list) {
          const b = big.nodes[bid]
          const d2 = (nd.x - b.x) ** 2 + (nd.y - b.y) ** 2 + (nd.z - b.z) ** 2
          if (d2 < bestD2 || (d2 === bestD2 && (bestId < 0 || bid < bestId))) { bestD2 = d2; bestId = bid }
        }
      }
      if (bestId < 0) continue
      const dist = Math.sqrt(bestD2)
      const cost = Math.max(dist, 0.01)
      if (dist > maxDist) maxDist = dist
      count += 1
      const edge: SeamEdge = swap
        ? { toRouteIndex: j - 1 === i ? i : i, toNodeId: bestId, cost, distance: dist }
        : { toRouteIndex: j, toNodeId: bestId, cost, distance: dist }
      out[s].push(edge)
      void smallOffsetRoute
    }
    if (count === 0) return null
    this.seamSummaryCache.set(i + '|' + j, {
      pair: this.routeIds[i] + '|' + this.routeIds[j],
      fromRouteId: this.routeIds[i],
      toRouteId: this.routeIds[j],
      maxDistanceM: this.seamMaxDistanceM,
      bridges: count,
      maxBridgeDistanceM: +maxDist.toFixed(6),
      maxBridgeCost: +Math.max(maxDist, 0.01).toFixed(6),
    })
    return out
  }

  /**
   * Compute seam bridge edges between every pair of routes (lazy, cached).
   * Returns per routeIndex a per-nodeId array of seam edges (or null when no seams).
   */
  private seamEdges(): (SeamEdge[][] | null)[] {
    const nRoutes = this.routeIds.length
    const result: (SeamEdge[][] | null)[] = new Array(nRoutes).fill(null)
    let any = false
    for (let i = 0; i < nRoutes; i += 1) for (let j = i + 1; j < nRoutes; j += 1) {
      const key = i + '|' + j
      let pair = this.seamCache.get(key)
      if (pair === undefined) {
        pair = this.computeSeamPair(i, j)
        this.seamCache.set(key, pair)
      }
      if (pair === null) continue
      any = true
      for (let k = 0; k < nRoutes; k += 1) if (result[k] === null) result[k] = Array.from({ length: this.graph(this.routeIds[k]).nodes.length }, () => [])
      const iList = result[i] as SeamEdge[][]
      const jList = result[j] as SeamEdge[][]
      const jCount = this.graph(this.routeIds[j]).nodes.length
      const iCount = this.graph(this.routeIds[i]).nodes.length
      for (let a = 0; a < iCount; a += 1) {
        const list = pair[a]
        if (!list) continue
        for (const e of list) {
          // pair was computed on (small -> big); when swapped, the stored edge points to a node of route i and its owner is route j.
          if (e.toRouteIndex === j) {
            iList[a].push(e)
            jList[e.toNodeId].push({ toRouteIndex: i, toNodeId: a, cost: e.cost, distance: e.distance })
          } else {
            jList[a].push({ toRouteIndex: i, toNodeId: e.toNodeId, cost: e.cost, distance: e.distance })
            iList[e.toNodeId].push({ toRouteIndex: j, toNodeId: a, cost: e.cost, distance: e.distance })
          }
        }
      }
      void jCount
    }
    return any ? result : new Array(nRoutes).fill(null)
  }

  /** Summary of the seam bridges computed so far (does not force computation). */
  seams(): NavWorldSeamSummary[] {
    return [...this.seamSummaryCache.values()]
  }

  /** Compute seam bridges (cached) and return their summary. */
  computeSeams(): NavWorldSeamSummary[] {
    this.seamEdges()
    return this.seams()
  }

  // -------------------------------------------------------------- cross-route

  /**
   * Route-aware path query across endpoint descriptors. Same-route endpoints use
   * the normal per-route A*. Different routes are joined only through spatial seam
   * bridges (see header); pass { seams: false } to forbid that and get null.
   */
  findPathAcrossRoutes(from: NavWorldEndpoint, to: NavWorldEndpoint, options: NavWorldCrossRouteOptions = {}): NavWorldCrossRoutePath | null {
    const a = this.resolveEndpoint(from)
    const b = this.resolveEndpoint(to)
    if (!a || !b) return null
    if (a.routeId === b.routeId) {
      const path = this.findPath(a.node.id, b.node.id, { routeId: a.routeId, maxExpanded: options.maxExpanded })
      if (!path) return null
      return { ...path, routeIds: [a.routeId], routeTransitions: 0, nodeKeys: path.nodeIds.map((id) => endpointKey(a.routeId, id)), seamEdges: [] }
    }
    if (options.seams === false) return null
    return this.unionDijkstra(a, b, options.maxExpanded, options.seamPenaltyM ?? this.seamPenaltyM)
  }

  /**
   * A* over the union of all routes + seam bridges (heuristic = 3D Euclidean distance
   * to the goal node; every arc cost is >= its Euclidean length, so it is admissible
   * and consistent and the path is cost-optimal).
   */
  private unionDijkstra(a: { routeId: string; node: NavGraphNode }, b: { routeId: string; node: NavGraphNode }, maxExpanded?: number, seamPenaltyM = 0): NavWorldCrossRoutePath | null {
    const nRoutes = this.routeIds.length
    const graphs = this.routeIds.map((id) => this.graph(id))
    const offsets: number[] = []
    let total = 0
    for (const g of graphs) { offsets.push(total); total += g.nodes.length }
    const seamEdges = this.seamEdges()
    const fromIndex = this.routeIds.indexOf(a.routeId)
    const toIndex = this.routeIds.indexOf(b.routeId)
    if (fromIndex < 0 || toIndex < 0) return null
    const start = offsets[fromIndex] + a.node.id
    const goal = offsets[toIndex] + b.node.id
    const gScore = new Float64Array(total).fill(Number.POSITIVE_INFINITY)
    const parent = new Int32Array(total).fill(-1)
    const closed = new Uint8Array(total)
    const heap = new MinHeap()
    const goalNode = b.node
    const routeOf = (idx: number): number => {
      let ri = 0
      for (let k = 1; k < nRoutes; k += 1) if (idx >= offsets[k]) ri = k
      return ri
    }
    const h = (idx: number): number => routeDistance(graphs[routeOf(idx)].nodes[idx - offsets[routeOf(idx)]], goalNode)
    gScore[start] = 0
    heap.push(h(start), start)
    const limit = maxExpanded ?? Number.POSITIVE_INFINITY
    let expanded = 0
    while (heap.size > 0) {
      if (expanded >= limit) return null
      const u = heap.pop() as number
      if (closed[u]) continue
      closed[u] = 1
      expanded += 1
      if (u === goal) break
      const ri = routeOf(u)
      const off = offsets[ri]
      const local = u - off
      const relax = (v: number, w: number): void => {
        if (closed[v]) return
        const nd = gScore[u] + w
        if (nd < gScore[v]) { gScore[v] = nd; parent[v] = u; heap.push(nd + h(v), v) }
      }
      for (const arc of graphs[ri].adjacency[local]) relax(off + arc.to, arc.cost)
      const seams = seamEdges[ri]
      if (seams) for (const se of seams[local]) relax(offsets[se.toRouteIndex] + se.toNodeId, se.cost + seamPenaltyM)
    }
    if (!closed[goal]) return null

    const states: number[] = []
    for (let cur = goal; cur !== -1; cur = parent[cur]) {
      states.push(cur)
      if (cur === start) break
    }
    states.reverse()
    if (states[0] !== start) return null

    const nodeIds: number[] = []
    const nodeKeys: string[] = []
    const points: Vec3[] = []
    const cellIds: string[] = []
    const routeIds: string[] = []
    const seamEdgesOut: { fromRouteId: string; fromNodeId: number; toRouteId: string; toNodeId: number; cost: number }[] = []
    let routeTransitions = 0
    let cellTransitions = 0
    let lastCell = ''
    let lastRoute = -1
    for (let i = 0; i < states.length; i += 1) {
      const st = states[i]
      const ri = routeOf(st)
      const local = st - offsets[ri]
      const nd = graphs[ri].nodes[local]
      nodeIds.push(local)
      nodeKeys.push(endpointKey(this.routeIds[ri], local))
      points.push([nd.x, nd.y, nd.z])
      if (routeIds[routeIds.length - 1] !== this.routeIds[ri]) routeIds.push(this.routeIds[ri])
      if (nd.cellId !== lastCell) { if (lastCell !== '') cellTransitions += 1; if (!cellIds.includes(nd.cellId)) cellIds.push(nd.cellId); lastCell = nd.cellId }
      if (lastRoute !== -1 && lastRoute !== ri) {
        routeTransitions += 1
        const prev = states[i - 1]
        seamEdgesOut.push({ fromRouteId: this.routeIds[lastRoute], fromNodeId: prev - offsets[lastRoute], toRouteId: this.routeIds[ri], toNodeId: local, cost: +(gScore[st] - gScore[prev] - seamPenaltyM).toFixed(6) })
      }
      lastRoute = ri
    }
    return {
      nodeIds, points, cost: gScore[goal], expanded, cellIds, cellTransitions,
      routeId: a.routeId,
      routeIds, routeTransitions, nodeKeys, seamEdges: seamEdgesOut,
    }
  }

  /** Connectivity of the union graph (routes + seam bridges) via BFS from state 0. */
  unionConnectivity(options: { seams?: boolean } = {}): { nodes: number; reached: number; components: number; allConnected: boolean; seams: boolean } {
    const useSeams = options.seams !== false
    const graphs = this.routeIds.map((id) => this.graph(id))
    const offsets: number[] = []
    let total = 0
    for (const g of graphs) { offsets.push(total); total += g.nodes.length }
    const seamEdges = useSeams ? this.seamEdges() : null
    const seen = new Uint8Array(total)
    let components = 0
    let reached = 0
    const routeOf = (idx: number): number => {
      let ri = 0
      for (let k = 1; k < graphs.length; k += 1) if (idx >= offsets[k]) ri = k
      return ri
    }
    for (let s = 0; s < total; s += 1) {
      if (seen[s]) continue
      components += 1
      const queue: number[] = [s]
      seen[s] = 1
      for (let h = 0; h < queue.length; h += 1) {
        const u = queue[h]
        if (s === 0) reached += 1
        const ri = routeOf(u)
        const off = offsets[ri]
        for (const arc of graphs[ri].adjacency[u - off]) {
          const v = off + arc.to
          if (!seen[v]) { seen[v] = 1; queue.push(v) }
        }
        if (seamEdges && seamEdges[ri]) {
          for (const se of seamEdges[ri][u - off]) {
            const v = offsets[se.toRouteIndex] + se.toNodeId
            if (!seen[v]) { seen[v] = 1; queue.push(v) }
          }
        }
      }
    }
    return { nodes: total, reached, components, allConnected: components === 1 && reached === total, seams: useSeams }
  }

  /** Summary for HUD / probe / docs (computes seam bridges so the summary is complete). */
  summary(): NavWorldSummary {
    this.computeSeams()
    return {
      schemaVersion: NAV_WORLD_SCHEMA,
      activeRouteId: this._activeRouteId,
      routeIds: this.routeIds,
      seamMaxDistanceM: this.seamMaxDistanceM,
      seamPenaltyM: this.seamPenaltyM,
      routes: this.routeIds.map((id) => {
        const g = this.graph(id)
        const m = this.manifest(id)
        return {
          routeId: id,
          active: id === this._activeRouteId,
          cells: g.cellIds.length,
          nodes: g.nodes.length,
          edges: g.edgeCount,
          portals: m.stats.portals,
          portalEdges: m.stats.portalEdges,
          connectivity: this.connectivity(id),
        }
      }),
      seams: this.seams(),
      unionConnectivity: this.unionConnectivity({ seams: true }),
    }
  }
}

/** Build a NavWorld from per-route manifest+block data. */
export function createNavWorld(routes: readonly NavWorldRouteData[], options: NavWorldOptions = {}): NavWorld {
  return new NavWorld(routes, options)
}

function resolveDataUrl(baseUrl: string, url: string): string {
  if (/^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('/')) return url
  const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'
  return base + url.replace(/^\.\//, '')
}

export interface LoadNavWorldOptions {
  /** Base URL for world-relative record urls (default './data/'). */
  readonly baseUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly verifyRecord?: boolean
  readonly signal?: AbortSignal
  readonly activeRouteId?: string
  readonly seamMaxDistanceM?: number
  readonly seamPenaltyM?: number
}

/**
 * Load all routes' nav manifests + nav-cell-v1 blocks (via the same verified loader
 * WorldStreamer uses) and build a NavWorld. Routes without route.navigation are skipped;
 * a route with partial navigation layers is an error.
 */
export async function loadNavWorld(routes: readonly WorldRoute[], options: LoadNavWorldOptions = {}): Promise<NavWorld> {
  const baseUrl = options.baseUrl ?? './data/'
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const verifyRecord = options.verifyRecord !== false
  const loader = createNavigationLayerLoader({ verifyRecord, fetchImpl })
  const out: NavWorldRouteData[] = []
  for (const route of routes) {
    if (!route.navigation?.manifest) {
      if (route.cells.some((c) => c.layers?.navigation)) throw new Error('loadNavWorld: route ' + route.id + ' has partial navigation layers')
      continue
    }
    const { manifest } = await loadNavigationManifest(route, { baseUrl, fetchImpl, verifyRecord, signal: options.signal })
    const blocks: NavCellBlock[] = []
    for (const cell of route.cells) {
      const layer = cell.layers?.navigation
      if (!layer || !Array.isArray(layer.records) || layer.records.length === 0) throw new Error('loadNavWorld: ' + route.id + '.' + cell.id + ' has no navigation layer')
      const records = layer.records.map((rec) => ({ ...rec, resolvedUrl: resolveDataUrl(baseUrl, rec.url) }))
      const resource = await loader.load({
        cell: cell as never,
        layer: 'navigation',
        format: (layer as { format?: string }).format ?? 'nav-cell-v1',
        records: records as never,
        attempt: 1,
        signal: options.signal ?? new AbortController().signal,
        onProgress() {},
      })
      blocks.push(resource.block)
    }
    out.push({ routeId: route.id, manifest, blocks })
  }
  if (out.length === 0) throw new Error('loadNavWorld: no route carries navigation')
  // Canonical route order (full, street, stairs) regardless of world.routes order.
  const priority = ['full', 'street', 'stairs']
  const rank = (id: string): number => { const i = priority.indexOf(id); return i < 0 ? priority.length : i }
  out.sort((a, b) => rank(a.routeId) - rank(b.routeId))
  return new NavWorld(out, { activeRouteId: options.activeRouteId, seamMaxDistanceM: options.seamMaxDistanceM, seamPenaltyM: options.seamPenaltyM })
}
