/**
 * B4 NPC Route Walker — fixed-tick waypoint follower over NavWorld paths (NPC placeholder).
 *
 * Pure/engine-agnostic: no DOM, no Babylon, no physics. The walker follows the nav-graph-v1
 * waypoint polyline that NavWorld produces:
 *   - route-local paths come from NavWorld.findPathBetweenS() (cross-cell A* on one route),
 *   - cross-route paths come from NavWorld.findPathAcrossRoutes() (street <-> full <-> stairs
 *     via spatial seam bridges),
 *   - any NavWorldPath / NavWorldCrossRoutePath can also be handed to loadPath() directly.
 *
 * Fixed tick
 * ----------
 * One step() is exactly one fixed tick (dtSeconds option, default FIXED_DT = 1/60 s). The walker
 * advances `speedMps * dtSeconds` metres of polyline length per tick. Leftover distance is carried
 * across waypoint boundaries, so one tick may reach several waypoints / cross a portal or seam
 * edge without ever leaving the polyline. After `t` ticks the walker sits at arc length
 * min(totalDistanceM, t * speedMps * dtSeconds).
 *
 * Boundary crossings are recorded as events (and counted in telemetry()):
 *   - portal : same route, cell changes through a nav-graph `portal` edge
 *   - route  : routeId changes through a NavWorld seam bridge (not a gameplay portal)
 *   - cell   : any cellId change (portal + seam)
 *   - arrived / stuck / fall
 *
 * fall / stuck are kinematic watchdogs, NOT a physics ground test:
 *   - stuck : while walking, no >= minProgressM forward progress for stuckWindowTicks ticks
 *             (default 300 ticks = 5 s @ 60 Hz, mirrors app.ts simulate()'s 300-tick watchdog)
 *             -> state 'stuck' and one 'stuck' event.
 *   - fall  : off-polyline deviation > fallOffPathToleranceM (default 0.25 m) or a
 *             waypoint-to-waypoint vertical drop > fallDropToleranceM (default 1.0 m).
 *             Real paths show max drop 0.037 m, so they record 0 fall events.
 *   The walker is not a physics body: B1/B2 own collision / grounding; 0 fall here means
 *   'never left the nav polyline and the path has no cliff', not a Havok ground contact proof.
 */
import type {
  NavWorld,
  NavWorldCrossRouteOptions,
  NavWorldCrossRoutePath,
  NavWorldEndpoint,
  NavWorldPath,
} from '../nav/navWorld.ts'
import type { Vec3 } from '../nav/navGraph.ts'
import { FIXED_DT } from './fixedStep.ts'

export const NPC_WALKER_SCHEMA = 'npc-route-walker-v1'
export const NPC_WALKER_DEFAULT_SPEED_MPS = 2
export const NPC_WALKER_DEFAULT_STUCK_WINDOW_TICKS = 300
export const NPC_WALKER_DEFAULT_MIN_PROGRESS_M = 0.2
export const NPC_WALKER_DEFAULT_FALL_OFF_PATH_M = 0.25
export const NPC_WALKER_DEFAULT_FALL_DROP_M = 1

/** A route-scoped NavWorldPath or a cross-route NavWorldCrossRoutePath. */
export type NpcWalkerPath = NavWorldPath | NavWorldCrossRoutePath

export type NpcWalkerState = 'idle' | 'walking' | 'arrived' | 'stuck'

/** How a waypoint was reached from the previous one. */
export type NpcWalkerTransition = 'start' | 'edge' | 'portal' | 'seam'

export interface NpcWalkerOptions {
  /** Ground speed in metres/second. Default 2.0. Must be > 0. */
  readonly speedMps?: number
  /** Fixed tick length in seconds. Default FIXED_DT (1/60 s). Must be > 0. */
  readonly dtSeconds?: number
  /** Stuck watchdog window in ticks. Default 300 (5 s at 60 Hz). Must be a positive integer. */
  readonly stuckWindowTicks?: number
  /** Minimum forward progress (metres) that resets the stuck watchdog. Default 0.2. */
  readonly minProgressM?: number
  /** Kinematic fall proxy: off-polyline deviation (metres) that counts as a fall. Default 0.25. */
  readonly fallOffPathToleranceM?: number
  /** Kinematic fall proxy: waypoint-to-waypoint drop (metres) that counts as a fall. Default 1.0. */
  readonly fallDropToleranceM?: number
}

export interface NpcWalkerBetweenSOptions {
  readonly routeId?: string
  readonly fromLane?: number
  readonly toLane?: number
  readonly maxExpanded?: number
}

export interface NpcWalkerWaypoint {
  readonly index: number
  readonly nodeId: number
  readonly routeId: string
  readonly cellId: string
  /** Route-local arc length s of the underlying nav node. */
  readonly s: number
  readonly lane: number
  readonly point: Vec3
  /** 3D distance from waypoint index-1 (0 for the first waypoint). */
  readonly segmentLengthM: number
  /** Polyline distance from waypoint 0 to this waypoint. */
  readonly cumulativeM: number
  readonly transition: NpcWalkerTransition
  /** Incoming nav edge kind: 'along' | 'lateral' | 'diagonal' | 'portal' | 'seam' | 'start'. */
  readonly edgeKind: string
}

export interface NpcWalkerPlan {
  readonly pathKind: 'route' | 'cross-route'
  readonly path: NpcWalkerPath
  readonly waypoints: readonly NpcWalkerWaypoint[]
  readonly waypointCount: number
  /** Geometric polyline length (sum of 3D waypoint gaps, metres). */
  readonly totalDistanceM: number
  /** NavWorld path.cost: includes the per-seam query penalty on cross-route paths. */
  readonly pathCost: number
  /** ceil(totalDistanceM / (speedMps * dtSeconds)); actual walker ticks for a full walk. */
  readonly expectedTicks: number
  readonly routeIds: readonly string[]
  readonly cellIds: readonly string[]
  readonly routeTransitions: number
  readonly cellTransitions: number
  readonly portalCount: number
  readonly maxGapM: number
  /** Largest downward waypoint step (previous.y - next.y) along the path. */
  readonly maxDropM: number
}

export interface NpcWalkerPortalEvent {
  readonly type: 'portal'
  readonly tick: number
  readonly waypointIndex: number
  readonly routeId: string
  readonly fromNodeId: number
  readonly toNodeId: number
  readonly fromCellId: string
  readonly toCellId: string
}

export interface NpcWalkerCellEvent {
  readonly type: 'cell'
  readonly tick: number
  readonly waypointIndex: number
  readonly routeId: string
  readonly fromCellId: string
  readonly toCellId: string
}

export interface NpcWalkerRouteEvent {
  readonly type: 'route'
  readonly tick: number
  readonly waypointIndex: number
  readonly fromRouteId: string
  readonly toRouteId: string
  readonly fromNodeId: number
  readonly toNodeId: number
  readonly fromCellId: string
  readonly toCellId: string
  readonly distanceM: number
}

export interface NpcWalkerArrivedEvent {
  readonly type: 'arrived'
  readonly tick: number
  readonly waypointIndex: number
}

export interface NpcWalkerStuckEvent {
  readonly type: 'stuck'
  readonly tick: number
  readonly waypointIndex: number
  readonly ticksWithoutProgress: number
  readonly traveledM: number
  readonly remainingM: number
}

export interface NpcWalkerFallEvent {
  readonly type: 'fall'
  readonly tick: number
  readonly waypointIndex: number
  readonly reason: 'off-path' | 'drop'
  readonly detail: number
}

export type NpcWalkerEvent =
  | NpcWalkerPortalEvent
  | NpcWalkerCellEvent
  | NpcWalkerRouteEvent
  | NpcWalkerArrivedEvent
  | NpcWalkerStuckEvent
  | NpcWalkerFallEvent

/** One fixed-tick snapshot returned by step() / run(). */
export interface NpcWalkerTick {
  readonly schemaVersion: string
  readonly tick: number
  readonly state: NpcWalkerState
  readonly position: Vec3
  readonly routeId: string | null
  readonly cellId: string | null
  readonly s: number
  /** Most recently reached waypoint index (0 at path load). */
  readonly waypointIndex: number
  /** Next waypoint index to reach (equals waypointIndex on arrival). */
  readonly targetWaypointIndex: number
  readonly traveledM: number
  readonly remainingM: number
  readonly distanceToTargetM: number
  /** Forward progress made during this tick (metres). */
  readonly progressM: number
  readonly arrived: boolean
  readonly stuck: boolean
  readonly events: readonly NpcWalkerEvent[]
}

export interface NpcWalkerTelemetry {
  readonly schemaVersion: string
  readonly state: NpcWalkerState
  readonly tick: number
  readonly simulatedSeconds: number
  readonly traveledM: number
  readonly remainingM: number
  readonly totalDistanceM: number
  readonly waypointIndex: number
  readonly waypointCount: number
  readonly portalsCrossed: number
  readonly cellTransitions: number
  readonly routeTransitions: number
  readonly fallEvents: number
  readonly groundedTicks: number
  readonly ungroundedTicks: number
  readonly offPathTicks: number
  readonly maxOffPathM: number
  readonly maxVerticalErrorM: number
  readonly maxWaypointDropM: number
  readonly stuck: boolean
  readonly stuckEvents: number
  readonly maxTicksWithoutProgress: number
  readonly arrivedAtTick: number | null
  readonly averageSpeedMps: number
  readonly planKind: NpcWalkerPlan['pathKind'] | null
  readonly expectedTicks: number | null
}

const POINT_MATCH_EPS_M = 1e-6

function requirePositive(name: string, value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('NpcWalker: ' + name + ' must be a finite number > 0 (got ' + String(value) + ')')
  }
  return value
}

function requirePositiveInteger(name: string, value: number): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error('NpcWalker: ' + name + ' must be a positive integer (got ' + String(value) + ')')
  }
  return value
}

function pathNodeRouteIds(path: NpcWalkerPath): readonly string[] {
  const nodeIds = path.nodeIds
  const nodeKeys = (path as NavWorldCrossRoutePath).nodeKeys
  if (!Array.isArray(nodeKeys)) return nodeIds.map(() => path.routeId)
  if (nodeKeys.length !== nodeIds.length) {
    throw new Error('NpcWalker: nodeKeys length ' + nodeKeys.length + ' != nodeIds length ' + nodeIds.length)
  }
  const out: string[] = []
  for (let i = 0; i < nodeIds.length; i += 1) {
    const key = nodeKeys[i]
    const hash = typeof key === 'string' ? key.lastIndexOf('#') : -1
    if (hash <= 0) throw new Error('NpcWalker: malformed nodeKey at ' + i + ': ' + String(key))
    const routeId = key.slice(0, hash)
    const keyNodeId = Number(key.slice(hash + 1))
    if (!Number.isInteger(keyNodeId) || keyNodeId !== nodeIds[i]) {
      throw new Error('NpcWalker: nodeKey ' + key + ' does not match nodeId ' + nodeIds[i])
    }
    out.push(routeId)
  }
  return out
}

/**
 * Validate a NavWorld path against its nav graphs and build the walker plan:
 * per-node route/cell/s/lane, polyline cumulative distance and portal/seam/cell counts.
 * Throws when a node, point or inter-waypoint nav edge is not consistent with NavWorld.
 */
export function buildNpcWalkerPlan(
  world: NavWorld,
  path: NpcWalkerPath,
  options: { readonly speedMps?: number; readonly dtSeconds?: number } = {},
): NpcWalkerPlan {
  if (!path || !Array.isArray(path.nodeIds) || !Array.isArray(path.points)) {
    throw new Error('NpcWalker: malformed path (nodeIds/points missing)')
  }
  const n = path.nodeIds.length
  if (n === 0) throw new Error('NpcWalker: path has no waypoints')
  if (path.points.length !== n) {
    throw new Error('NpcWalker: path points length ' + path.points.length + ' != nodeIds length ' + n)
  }
  const nodeRouteIds = pathNodeRouteIds(path)
  const hasNodeKeys = Array.isArray((path as NavWorldCrossRoutePath).nodeKeys)
  const speedMps = requirePositive('speedMps', options.speedMps ?? NPC_WALKER_DEFAULT_SPEED_MPS)
  const dtSeconds = requirePositive('dtSeconds', options.dtSeconds ?? FIXED_DT)

  const waypoints: NpcWalkerWaypoint[] = []
  const routeIds: string[] = []
  const cellIds: string[] = []
  let totalDistanceM = 0
  let maxGapM = 0
  let maxDropM = 0
  let portalCount = 0
  let cellTransitions = 0
  let routeTransitions = 0

  for (let i = 0; i < n; i += 1) {
    const nodeId = path.nodeIds[i]
    const routeId = nodeRouteIds[i]
    const graph = world.graph(routeId) // throws for an unknown route id
    const node = graph.nodes[nodeId]
    if (node === undefined) {
      throw new Error('NpcWalker: path node ' + routeId + '#' + String(nodeId) + ' does not exist')
    }
    const p = path.points[i]
    if (!Array.isArray(p) || p.length < 3 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) {
      throw new Error('NpcWalker: path point ' + i + ' is not a finite [x,y,z]')
    }
    if (
      Math.abs(p[0] - node.x) > POINT_MATCH_EPS_M ||
      Math.abs(p[1] - node.y) > POINT_MATCH_EPS_M ||
      Math.abs(p[2] - node.z) > POINT_MATCH_EPS_M
    ) {
      throw new Error('NpcWalker: path point ' + i + ' does not match nav node ' + routeId + '#' + nodeId)
    }
    let transition: NpcWalkerTransition = 'start'
    let edgeKind = 'start'
    let segmentLengthM = 0
    if (i > 0) {
      const prev = waypoints[i - 1]
      segmentLengthM = Math.hypot(p[0] - prev.point[0], p[1] - prev.point[1], p[2] - prev.point[2])
      totalDistanceM += segmentLengthM
      if (segmentLengthM > maxGapM) maxGapM = segmentLengthM
      const drop = prev.point[1] - p[1]
      if (drop > maxDropM) maxDropM = drop
      const cellChanged = node.cellId !== prev.cellId
      if (cellChanged) cellTransitions += 1
      if (routeId !== prev.routeId) {
        transition = 'seam'
        edgeKind = 'seam'
        routeTransitions += 1
      } else {
        const arc = graph.adjacency[prev.nodeId].find((a) => a.to === nodeId)
        if (!arc) {
          throw new Error(
            'NpcWalker: path step ' + (i - 1) + '->' + i + ' (' + routeId + '#' + prev.nodeId + '->' + nodeId + ') is not a nav edge',
          )
        }
        edgeKind = arc.kind
        if (arc.kind === 'portal') {
          transition = 'portal'
          portalCount += 1
        } else {
          transition = 'edge'
        }
      }
    }
    if (routeIds.length === 0 || routeIds[routeIds.length - 1] !== routeId) routeIds.push(routeId)
    if (cellIds.indexOf(node.cellId) < 0) cellIds.push(node.cellId)
    waypoints.push({
      index: i,
      nodeId,
      routeId,
      cellId: node.cellId,
      s: node.s,
      lane: node.lane,
      point: [p[0], p[1], p[2]] as Vec3,
      segmentLengthM,
      cumulativeM: totalDistanceM,
      transition,
      edgeKind,
    })
  }

  const stepM = speedMps * dtSeconds
  const expectedTicks = totalDistanceM > 0 ? Math.ceil(totalDistanceM / stepM) : 0

  return {
    pathKind: hasNodeKeys ? 'cross-route' : 'route',
    path,
    waypoints,
    waypointCount: n,
    totalDistanceM,
    pathCost: path.cost,
    expectedTicks,
    routeIds,
    cellIds,
    routeTransitions,
    cellTransitions,
    portalCount,
    maxGapM,
    maxDropM,
  }
}

/**
 * NpcWalker: deterministic, fixed-tick waypoint follower over a NavWorld path.
 * See the module header for the tick / event / watchdog semantics.
 */
export class NpcWalker {
  readonly schemaVersion = NPC_WALKER_SCHEMA
  readonly world: NavWorld
  readonly speedMps: number
  readonly dtSeconds: number
  readonly stuckWindowTicks: number
  readonly minProgressM: number
  readonly fallOffPathToleranceM: number
  readonly fallDropToleranceM: number

  private _state: NpcWalkerState = 'idle'
  private _plan: NpcWalkerPlan | null = null
  private _tick = 0
  private _traveledM = 0
  private _waypointIndex = 0
  private _position: Vec3 = [0, 0, 0]
  private _routeId: string | null = null
  private _cellId: string | null = null
  private _s = 0
  private _events: NpcWalkerEvent[] = []
  private _portalsCrossed = 0
  private _cellTransitions = 0
  private _routeTransitions = 0
  private _fallEvents = 0
  private _stuckEvents = 0
  private _groundedTicks = 0
  private _ungroundedTicks = 0
  private _offPathTicks = 0
  private _maxOffPathM = 0
  private _maxVerticalErrorM = 0
  private _ticksWithoutProgress = 0
  private _maxTicksWithoutProgress = 0
  private _lastProgressTraveledM = 0
  private _arrivedAtTick: number | null = null

  constructor(world: NavWorld, options: NpcWalkerOptions = {}) {
    if (!world || typeof world.findPathBetweenS !== 'function' || typeof world.graph !== 'function') {
      throw new Error('NpcWalker: a NavWorld is required')
    }
    this.world = world
    this.speedMps = requirePositive('speedMps', options.speedMps ?? NPC_WALKER_DEFAULT_SPEED_MPS)
    this.dtSeconds = requirePositive('dtSeconds', options.dtSeconds ?? FIXED_DT)
    this.stuckWindowTicks = requirePositiveInteger(
      'stuckWindowTicks',
      options.stuckWindowTicks ?? NPC_WALKER_DEFAULT_STUCK_WINDOW_TICKS,
    )
    this.minProgressM = requirePositive('minProgressM', options.minProgressM ?? NPC_WALKER_DEFAULT_MIN_PROGRESS_M)
    this.fallOffPathToleranceM = requirePositive(
      'fallOffPathToleranceM',
      options.fallOffPathToleranceM ?? NPC_WALKER_DEFAULT_FALL_OFF_PATH_M,
    )
    this.fallDropToleranceM = requirePositive(
      'fallDropToleranceM',
      options.fallDropToleranceM ?? NPC_WALKER_DEFAULT_FALL_DROP_M,
    )
  }

  get state(): NpcWalkerState { return this._state }
  get isWalking(): boolean { return this._state === 'walking' }
  get tick(): number { return this._tick }
  get plan(): NpcWalkerPlan | null { return this._plan }
  get position(): Vec3 { return this._position }
  get routeId(): string | null { return this._routeId }
  get cellId(): string | null { return this._cellId }
  get s(): number { return this._s }
  get waypointIndex(): number { return this._waypointIndex }
  get traveledM(): number { return this._traveledM }
  get remainingM(): number { return this._plan ? Math.max(0, this._plan.totalDistanceM - this._traveledM) : 0 }
  /** Log of every event emitted since the current path was loaded (arrival included). */
  get events(): readonly NpcWalkerEvent[] { return this._events }

  /** Clear the walker (idle, tick 0, counters reset). */
  clear(): void {
    this._plan = null
    this._state = 'idle'
    this._tick = 0
    this._traveledM = 0
    this._waypointIndex = 0
    this._position = [0, 0, 0]
    this._routeId = null
    this._cellId = null
    this._s = 0
    this._events = []
    this._portalsCrossed = 0
    this._cellTransitions = 0
    this._routeTransitions = 0
    this._fallEvents = 0
    this._stuckEvents = 0
    this._groundedTicks = 0
    this._ungroundedTicks = 0
    this._offPathTicks = 0
    this._maxOffPathM = 0
    this._maxVerticalErrorM = 0
    this._ticksWithoutProgress = 0
    this._maxTicksWithoutProgress = 0
    this._lastProgressTraveledM = 0
    this._arrivedAtTick = null
  }

  /** Install a NavWorld path (route-scoped or cross-route). null clears the walker. */
  loadPath(path: NpcWalkerPath | null): NpcWalkerPlan | null {
    if (path === null) {
      this.clear()
      return null
    }
    const plan = buildNpcWalkerPlan(this.world, path, { speedMps: this.speedMps, dtSeconds: this.dtSeconds })
    this.clear()
    this._state = 'walking'
    this._plan = plan
    const first = plan.waypoints[0]
    this._position = first.point
    this._routeId = first.routeId
    this._cellId = first.cellId
    this._s = first.s
    if (plan.waypoints.length === 1) {
      this._state = 'arrived'
      this._arrivedAtTick = 0
      const ev: NpcWalkerArrivedEvent = { type: 'arrived', tick: 0, waypointIndex: 0 }
      this._events.push(ev)
    }
    return plan
  }

  /**
   * Ask NavWorld.findPathBetweenS(fromS, toS) for a route-scoped path and install it.
   * Returns null when no path was found (walker state is left unchanged).
   */
  walkBetweenS(fromS: number, toS: number, options: NpcWalkerBetweenSOptions = {}): NpcWalkerPlan | null {
    const path = this.world.findPathBetweenS(fromS, toS, options)
    if (!path) return null
    return this.loadPath(path)
  }

  /**
   * Ask NavWorld.findPathAcrossRoutes(from, to) for a route-aware path (seam bridges) and
   * install it. Returns null when no path was found (walker state is left unchanged).
   */
  walkAcrossRoutes(
    from: NavWorldEndpoint,
    to: NavWorldEndpoint,
    options: NavWorldCrossRouteOptions = {},
  ): NpcWalkerPlan | null {
    const path = this.world.findPathAcrossRoutes(from, to, options)
    if (!path) return null
    return this.loadPath(path)
  }

  /**
   * Advance exactly one fixed tick (dtSeconds) along the installed path.
   * No-op (same tick, empty events) while idle / arrived / stuck.
   */
  step(): NpcWalkerTick {
    if (this._state !== 'walking' || this._plan === null) return this.snapshot([], 0)

    const plan = this._plan
    const wps = plan.waypoints
    const prevTraveledM = this._traveledM
    this._tick += 1

    const events: NpcWalkerEvent[] = []
    const target = Math.min(plan.totalDistanceM, this._tick * this.speedMps * this.dtSeconds)

    while (this._waypointIndex < wps.length - 1 && wps[this._waypointIndex + 1].cumulativeM <= target) {
      this._waypointIndex += 1
      const wp = wps[this._waypointIndex]
      this._traveledM = wp.cumulativeM
      this._position = wp.point
      this._routeId = wp.routeId
      this._cellId = wp.cellId
      this._s = wp.s
      this.arriveAtWaypoint(wp, events)
    }

    if (this._waypointIndex === wps.length - 1) {
      this._state = 'arrived'
      this._arrivedAtTick = this._tick
      this._traveledM = plan.totalDistanceM
      const ev: NpcWalkerArrivedEvent = { type: 'arrived', tick: this._tick, waypointIndex: this._waypointIndex }
      events.push(ev)
      this._events.push(ev)
    } else {
      this._traveledM = target
      const a = wps[this._waypointIndex]
      const b = wps[this._waypointIndex + 1]
      const span = b.cumulativeM - a.cumulativeM
      const f = span > 0 ? (target - a.cumulativeM) / span : 0
      this._position = [
        a.point[0] + (b.point[0] - a.point[0]) * f,
        a.point[1] + (b.point[1] - a.point[1]) * f,
        a.point[2] + (b.point[2] - a.point[2]) * f,
      ]
      this._s = a.s + (b.s - a.s) * f
    }

    const progressM = this._traveledM - prevTraveledM

    // Kinematic grounding invariant: the walker must sit on the polyline at traveledM.
    const expected = this.pointAtTraveled(this._traveledM)
    const offPathM = Math.hypot(
      this._position[0] - expected[0],
      this._position[1] - expected[1],
      this._position[2] - expected[2],
    )
    const verticalErrorM = Math.abs(this._position[1] - expected[1])
    if (offPathM > this._maxOffPathM) this._maxOffPathM = offPathM
    if (verticalErrorM > this._maxVerticalErrorM) this._maxVerticalErrorM = verticalErrorM
    if (offPathM <= this.fallOffPathToleranceM) {
      this._groundedTicks += 1
    } else {
      this._ungroundedTicks += 1
      this._offPathTicks += 1
      this._fallEvents += 1
      const ev: NpcWalkerFallEvent = {
        type: 'fall',
        tick: this._tick,
        waypointIndex: this._waypointIndex,
        reason: 'off-path',
        detail: offPathM,
      }
      events.push(ev)
      this._events.push(ev)
    }

    if (this._state === 'walking') {
      this._ticksWithoutProgress += 1
      if (this._traveledM - this._lastProgressTraveledM >= this.minProgressM) {
        this._lastProgressTraveledM = this._traveledM
        this._ticksWithoutProgress = 0
      }
      if (this._ticksWithoutProgress > this._maxTicksWithoutProgress) {
        this._maxTicksWithoutProgress = this._ticksWithoutProgress
      }
      if (this._ticksWithoutProgress >= this.stuckWindowTicks) {
        this._state = 'stuck'
        this._stuckEvents += 1
        const ev: NpcWalkerStuckEvent = {
          type: 'stuck',
          tick: this._tick,
          waypointIndex: this._waypointIndex,
          ticksWithoutProgress: this._ticksWithoutProgress,
          traveledM: this._traveledM,
          remainingM: Math.max(0, plan.totalDistanceM - this._traveledM),
        }
        events.push(ev)
        this._events.push(ev)
      }
    }

    return this.snapshot(events, progressM)
  }

  /** Step until arrived / stuck (or maxTicks reached). Returns the last tick snapshot. */
  run(maxTicks = Number.POSITIVE_INFINITY): NpcWalkerTick {
    let last = this.snapshot([], 0)
    let executed = 0
    while (this._state === 'walking' && executed < maxTicks) {
      last = this.step()
      executed += 1
    }
    return last
  }

  telemetry(): NpcWalkerTelemetry {
    const plan = this._plan
    const total = plan ? plan.totalDistanceM : 0
    const elapsed = this._tick * this.dtSeconds
    return {
      schemaVersion: NPC_WALKER_SCHEMA,
      state: this._state,
      tick: this._tick,
      simulatedSeconds: elapsed,
      traveledM: this._traveledM,
      remainingM: Math.max(0, total - this._traveledM),
      totalDistanceM: total,
      waypointIndex: this._waypointIndex,
      waypointCount: plan ? plan.waypoints.length : 0,
      portalsCrossed: this._portalsCrossed,
      cellTransitions: this._cellTransitions,
      routeTransitions: this._routeTransitions,
      fallEvents: this._fallEvents,
      groundedTicks: this._groundedTicks,
      ungroundedTicks: this._ungroundedTicks,
      offPathTicks: this._offPathTicks,
      maxOffPathM: this._maxOffPathM,
      maxVerticalErrorM: this._maxVerticalErrorM,
      maxWaypointDropM: plan ? plan.maxDropM : 0,
      stuck: this._state === 'stuck',
      stuckEvents: this._stuckEvents,
      maxTicksWithoutProgress: this._maxTicksWithoutProgress,
      arrivedAtTick: this._arrivedAtTick,
      averageSpeedMps: elapsed > 0 ? this._traveledM / elapsed : 0,
      planKind: plan ? plan.pathKind : null,
      expectedTicks: plan ? plan.expectedTicks : null,
    }
  }

  // ------------------------------------------------------------------ internals

  private arriveAtWaypoint(wp: NpcWalkerWaypoint, events: NpcWalkerEvent[]): void {
    if (wp.index === 0) return
    const prev = (this._plan as NpcWalkerPlan).waypoints[wp.index - 1]
    const drop = prev.point[1] - wp.point[1]
    if (drop > this.fallDropToleranceM) {
      this._fallEvents += 1
      const ev: NpcWalkerFallEvent = {
        type: 'fall',
        tick: this._tick,
        waypointIndex: wp.index,
        reason: 'drop',
        detail: drop,
      }
      events.push(ev)
      this._events.push(ev)
    }
    if (wp.cellId !== prev.cellId) {
      this._cellTransitions += 1
      const ev: NpcWalkerCellEvent = {
        type: 'cell',
        tick: this._tick,
        waypointIndex: wp.index,
        routeId: wp.routeId,
        fromCellId: prev.cellId,
        toCellId: wp.cellId,
      }
      events.push(ev)
      this._events.push(ev)
    }
    if (wp.transition === 'portal') {
      this._portalsCrossed += 1
      const ev: NpcWalkerPortalEvent = {
        type: 'portal',
        tick: this._tick,
        waypointIndex: wp.index,
        routeId: wp.routeId,
        fromNodeId: prev.nodeId,
        toNodeId: wp.nodeId,
        fromCellId: prev.cellId,
        toCellId: wp.cellId,
      }
      events.push(ev)
      this._events.push(ev)
    }
    if (wp.routeId !== prev.routeId) {
      this._routeTransitions += 1
      const ev: NpcWalkerRouteEvent = {
        type: 'route',
        tick: this._tick,
        waypointIndex: wp.index,
        fromRouteId: prev.routeId,
        toRouteId: wp.routeId,
        fromNodeId: prev.nodeId,
        toNodeId: wp.nodeId,
        fromCellId: prev.cellId,
        toCellId: wp.cellId,
        distanceM: wp.segmentLengthM,
      }
      events.push(ev)
      this._events.push(ev)
    }
  }

  /** Polyline point at arc length d (binary search over cumulativeM). */
  private pointAtTraveled(d: number): Vec3 {
    const plan = this._plan
    if (!plan) return this._position
    const wps = plan.waypoints
    if (d <= 0) return wps[0].point
    if (d >= plan.totalDistanceM) return wps[wps.length - 1].point
    let lo = 0
    let hi = wps.length - 1
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (wps[mid].cumulativeM <= d) lo = mid
      else hi = mid
    }
    const a = wps[lo]
    const b = wps[hi]
    const span = b.cumulativeM - a.cumulativeM
    const f = span > 0 ? (d - a.cumulativeM) / span : 0
    return [
      a.point[0] + (b.point[0] - a.point[0]) * f,
      a.point[1] + (b.point[1] - a.point[1]) * f,
      a.point[2] + (b.point[2] - a.point[2]) * f,
    ]
  }

  private snapshot(events: readonly NpcWalkerEvent[], progressM: number): NpcWalkerTick {
    const plan = this._plan
    const lastIndex = plan ? plan.waypoints.length - 1 : 0
    const targetIndex = plan === null ? 0 : this._waypointIndex < lastIndex ? this._waypointIndex + 1 : this._waypointIndex
    const total = plan ? plan.totalDistanceM : 0
    return {
      schemaVersion: NPC_WALKER_SCHEMA,
      tick: this._tick,
      state: this._state,
      position: this._position,
      routeId: this._routeId,
      cellId: this._cellId,
      s: this._s,
      waypointIndex: this._waypointIndex,
      targetWaypointIndex: targetIndex,
      traveledM: this._traveledM,
      remainingM: Math.max(0, total - this._traveledM),
      distanceToTargetM: plan ? Math.max(0, plan.waypoints[targetIndex].cumulativeM - this._traveledM) : 0,
      progressM,
      arrived: this._state === 'arrived',
      stuck: this._state === 'stuck',
      events: [...events],
    }
  }
}

/** Factory: createNpcWalker(world, options). */
export function createNpcWalker(world: NavWorld, options: NpcWalkerOptions = {}): NpcWalker {
  return new NpcWalker(world, options)
}
