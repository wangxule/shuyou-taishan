/**
 * B4 NPC runtime — app-level host for NpcWalker (task-60).
 *
 * NpcWalker (src/game/npcWalker.ts) is a pure fixed-tick waypoint follower. This runtime is
 * the small bridge the app owns:
 *   - start() resolves a REAL NavWorld path (findPathBetweenS for one route, or
 *     findPathAcrossRoutes for the seam-bridged union) and installs it into a fresh walker;
 *   - stepFromLoop() is called by the app once per fixed 60 Hz tick (fixedTick / simulate);
 *   - step(n) is the deterministic debug/e2e stepping API; it calls the same walker.step().
 *   - snapshot() is a JSON-serializable view for window.__openworld.npc().
 *
 * It never mutates NavWorld (activeRouteId stays untouched), never writes nav/world data and
 * does not simulate physics. Positions are the NavWorld path polyline waypoints exactly as
 * validated by buildNpcWalkerPlan().
 */
import type { NavWorld, NavWorldEndpoint } from '../nav/navWorld.ts'
import {
  createNpcWalker,
  type NpcWalker,
  type NpcWalkerEvent,
  type NpcWalkerPlan,
  type NpcWalkerState,
  type NpcWalkerTelemetry,
  type NpcWalkerTick,
} from './npcWalker.ts'
import { FIXED_DT } from './fixedStep.ts'
import type { NpcActivity, NpcScheduleNpcView } from '../gameplay/npcSchedule.ts'

export const NPC_RUNTIME_SCHEMA = 'npc-runtime-v1'
export const NPC_RUNTIME_DEFAULT_SPEED_MPS = 2

/**
 * C NPC schedule (task-70): activity state mirrored from tickNpcSchedules onto the NPC
 * runtime snapshot and the existing route marker. The schedule itself lives in
 * GameplayController; this is only the transport shape the app/debug API can read.
 */
export interface NpcRuntimeActivity {
  readonly npcId: string
  readonly name: string | null
  readonly activity: NpcActivity
  readonly activityLabel: string
  readonly ruleId: string | null
  readonly priority: number
  readonly fallback: boolean
  readonly sinceAbsMinute: number
  readonly sinceClockText: string
  readonly transitions: number
}

/** Marker tint per scheduled activity (RGB 0..1). `stall` is the pre-existing marker orange. */
export const NPC_ACTIVITY_MARKER_COLORS: Readonly<Record<NpcActivity, readonly [number, number, number]>> = {
  stall: [0.95, 0.55, 0.14],
  mountain: [0.4, 0.8, 0.42],
  meal: [0.97, 0.78, 0.22],
  closeStall: [0.68, 0.48, 0.9],
  rest: [0.36, 0.58, 0.82],
}

/** RGB tint for an activity; null/unknown keeps the original golden-orange marker colour. */
export function npcActivityMarkerColor(activity: string | null | undefined): readonly [number, number, number] {
  if (activity === 'stall' || activity === 'mountain' || activity === 'meal' || activity === 'closeStall' || activity === 'rest') {
    return NPC_ACTIVITY_MARKER_COLORS[activity]
  }
  return NPC_ACTIVITY_MARKER_COLORS.stall
}

export type NpcRuntimeStartSource = 'query' | 'api'
export type NpcRuntimeStartKind = 'route' | 'across'

export interface NpcRuntimeStartOptions {
  /** 'route' = NavWorld.findPathBetweenS (default). 'across' = NavWorld.findPathAcrossRoutes. */
  readonly kind?: NpcRuntimeStartKind
  /** Route for a route-scoped path (default: NavWorld active route / active zone). */
  readonly routeId?: string
  /** Route-scoped arc-length endpoints. Omit for the full default span (see defaultSpan). */
  readonly fromS?: number
  readonly toS?: number
  readonly fromLane?: number
  readonly toLane?: number
  readonly maxExpanded?: number
  /** Ground speed in m/s. Default NPC_RUNTIME_DEFAULT_SPEED_MPS (2.0). One tick = FIXED_DT. */
  readonly speedMps?: number
  /** Cross-route endpoints (required when kind === 'across'). */
  readonly from?: NavWorldEndpoint
  readonly to?: NavWorldEndpoint
  readonly seams?: boolean
  readonly seamPenaltyM?: number
  /** Who started the walk (informational; default 'api'). */
  readonly source?: NpcRuntimeStartSource
}

export interface NpcRuntimePlanSummary {
  readonly pathKind: 'route' | 'cross-route'
  readonly routeIds: string[]
  readonly cellIds: string[]
  readonly waypointCount: number
  readonly totalDistanceM: number
  readonly pathCost: number
  readonly expectedTicks: number
  readonly routeTransitions: number
  readonly cellTransitions: number
  readonly portalCount: number
  readonly maxGapM: number
  readonly maxDropM: number
  readonly startNodeId: number
  readonly endNodeId: number
  readonly startS: number
  readonly endS: number
  readonly startPoint: [number, number, number]
  readonly endPoint: [number, number, number]
  readonly speedMps: number
  readonly dtSeconds: number
}

export interface NpcRuntimeSnapshot {
  readonly schemaVersion: string
  /** True while a walker path is installed (walking, arrived or stuck). False after stop/empty. */
  readonly active: boolean
  readonly state: NpcWalkerState | null
  readonly tick: number
  readonly position: { x: number; y: number; z: number } | null
  readonly routeId: string | null
  readonly cellId: string | null
  readonly s: number
  readonly waypointIndex: number
  readonly targetWaypointIndex: number
  readonly traveledM: number
  readonly remainingM: number
  readonly distanceToTargetM: number
  readonly plan: NpcRuntimePlanSummary | null
  readonly telemetry: NpcWalkerTelemetry | null
  /** Every walker event since the current path was loaded (cell/portal/route/arrived/stuck/fall). */
  readonly events: NpcWalkerEvent[]
  /** Events emitted by the most recent tick only. */
  readonly lastTickEvents: NpcWalkerEvent[]
  /** Full NpcWalkerTick returned by the most recent step (null before the first tick). */
  readonly lastTick: NpcWalkerTick | null
  /** Ticks stepped by the app's fixed-tick loop (fixedTick / simulate). */
  readonly loopTicks: number
  /** Ticks stepped synchronously through the deterministic debug API npcStep(). */
  readonly apiTicks: number
  readonly source: NpcRuntimeStartSource | null
  readonly speedMps: number | null
  readonly dtSeconds: number
  /** C NPC schedule (task-70): last schedule row mirrored by the app (null when unset). */
  readonly activity: NpcRuntimeActivity | null
}

function emptySnapshot(loopTicks: number, apiTicks: number, source: NpcRuntimeStartSource | null, activity: NpcRuntimeActivity | null = null): NpcRuntimeSnapshot {
  return {
    schemaVersion: NPC_RUNTIME_SCHEMA,
    active: false,
    state: null,
    tick: 0,
    position: null,
    routeId: null,
    cellId: null,
    s: 0,
    waypointIndex: 0,
    targetWaypointIndex: 0,
    traveledM: 0,
    remainingM: 0,
    distanceToTargetM: 0,
    plan: null,
    telemetry: null,
    events: [],
    lastTickEvents: [],
    lastTick: null,
    loopTicks,
    apiTicks,
    source,
    speedMps: null,
    dtSeconds: FIXED_DT,
    activity,
  }
}

function summarizePlan(plan: NpcWalkerPlan, speedMps: number, dtSeconds: number): NpcRuntimePlanSummary {
  const first = plan.waypoints[0]
  const last = plan.waypoints[plan.waypoints.length - 1]
  return {
    pathKind: plan.pathKind,
    routeIds: [...plan.routeIds],
    cellIds: [...plan.cellIds],
    waypointCount: plan.waypointCount,
    totalDistanceM: plan.totalDistanceM,
    pathCost: plan.pathCost,
    expectedTicks: plan.expectedTicks,
    routeTransitions: plan.routeTransitions,
    cellTransitions: plan.cellTransitions,
    portalCount: plan.portalCount,
    maxGapM: plan.maxGapM,
    maxDropM: plan.maxDropM,
    startNodeId: first.nodeId,
    endNodeId: last.nodeId,
    startS: first.s,
    endS: last.s,
    startPoint: [first.point[0], first.point[1], first.point[2]],
    endPoint: [last.point[0], last.point[1], last.point[2]],
    speedMps,
    dtSeconds,
  }
}

export class NpcRuntime {
  readonly schemaVersion = NPC_RUNTIME_SCHEMA
  readonly world: NavWorld
  private walker: NpcWalker | null = null
  private source: NpcRuntimeStartSource | null = null
  private loopTicks = 0
  private apiTicks = 0
  private lastTick: NpcWalkerTick | null = null
  private lastTickEvents: NpcWalkerEvent[] = []
  private activity: NpcRuntimeActivity | null = null

  constructor(world: NavWorld) {
    if (!world || typeof world.findPathBetweenS !== 'function') throw new Error('NpcRuntime: a NavWorld is required')
    this.world = world
  }

  get active(): boolean { return this.walker !== null }
  get state(): NpcWalkerState | null { return this.walker ? this.walker.state : null }
  get tick(): number { return this.walker ? this.walker.tick : 0 }
  get position(): [number, number, number] | null {
    const w = this.walker
    if (!w) return null
    return [w.position[0], w.position[1], w.position[2]]
  }
  /** C NPC schedule (task-70): last schedule row the app mirrored, or null. */
  get activityState(): NpcRuntimeActivity | null {
    return this.activity === null ? null : { ...this.activity }
  }

  /** Mirror the current NPC schedule row (the app calls this after tickNpcSchedules / start). */
  setActivity(row: NpcScheduleNpcView | null): NpcRuntimeActivity | null {
    this.activity = row === null ? null : {
      npcId: row.npcId,
      name: row.name,
      activity: row.activity,
      activityLabel: row.activityLabel,
      ruleId: row.ruleId,
      priority: row.priority,
      fallback: row.fallback,
      sinceAbsMinute: row.sinceAbsMinute,
      sinceClockText: row.sinceClockText,
      transitions: row.transitions,
    }
    return this.activityState
  }

  /**
   * Default route span: route bounds inward by the same margins the B4 walker evidence
   * uses (street 1.3/1.2, stairs 0.3/0.3, full 1.3/1.2) -> street gives the documented
   * 244-waypoint / 232.049 m / 6962-tick path.
   */
  defaultSpan(routeId?: string): { routeId: string; fromS: number; toS: number } {
    const id = this.world.resolveRouteId(routeId)
    const graph = this.world.graph(id)
    // street/stairs manifests carry routeS; the full manifest does not (fall back to node s).
    const routeS = (graph.manifest as { routeS?: readonly number[] } | undefined)?.routeS
    let minS = Infinity
    let maxS = -Infinity
    if (Array.isArray(routeS) && routeS.length === 2 && Number.isFinite(routeS[0]) && Number.isFinite(routeS[1])) {
      minS = Math.min(routeS[0], routeS[1])
      maxS = Math.max(routeS[0], routeS[1])
    } else {
      for (const node of graph.nodes) {
        if (node.s < minS) minS = node.s
        if (node.s > maxS) maxS = node.s
      }
    }
    if (!Number.isFinite(minS) || !Number.isFinite(maxS) || maxS <= minS) {
      throw new Error('NpcRuntime: route ' + id + ' has no usable s range')
    }
    const stairs = id === 'stairs'
    return { routeId: id, fromS: minS + (stairs ? 0.3 : 1.3), toS: maxS - (stairs ? 0.3 : 1.2) }
  }

  /** Install a NavWorld path into a fresh walker and start walking. null = no path found. */
  start(options: NpcRuntimeStartOptions = {}): NpcRuntimeSnapshot | null {
    const kind: NpcRuntimeStartKind = options.kind ?? 'route'
    if (kind !== 'route' && kind !== 'across') throw new Error('NpcRuntime: unknown start kind ' + String(kind))
    const speedMps = options.speedMps ?? NPC_RUNTIME_DEFAULT_SPEED_MPS
    const walker = createNpcWalker(this.world, { speedMps })
    let plan: NpcWalkerPlan | null = null
    if (kind === 'across') {
      if (!options.from || !options.to) throw new Error('NpcRuntime: kind across needs from and to endpoints')
      plan = walker.walkAcrossRoutes(options.from, options.to, {
        ...(options.seams === undefined ? {} : { seams: options.seams }),
        ...(options.seamPenaltyM === undefined ? {} : { seamPenaltyM: options.seamPenaltyM }),
        ...(options.maxExpanded === undefined ? {} : { maxExpanded: options.maxExpanded }),
      })
    } else {
      const span = this.defaultSpan(options.routeId)
      plan = walker.walkBetweenS(options.fromS ?? span.fromS, options.toS ?? span.toS, {
        routeId: span.routeId,
        ...(options.fromLane === undefined ? {} : { fromLane: options.fromLane }),
        ...(options.toLane === undefined ? {} : { toLane: options.toLane }),
        ...(options.maxExpanded === undefined ? {} : { maxExpanded: options.maxExpanded }),
      })
    }
    if (!plan) return null
    // Only replace the current walker after the new path validated + loaded (same
    // transactional semantics as NpcWalker.loadPath).
    this.walker = walker
    this.source = options.source ?? 'api'
    this.loopTicks = 0
    this.apiTicks = 0
    this.lastTick = null
    this.lastTickEvents = []
    return this.snapshot()
  }

  /** Step exactly one fixed tick from the app's fixed-tick loop (60 Hz). */
  stepFromLoop(count = 1): NpcRuntimeSnapshot {
    return this.stepInternal(count, 'loop')
  }

  /** Deterministic debug/e2e stepping: exactly `count` synchronous walker.step() calls. */
  step(count: number): NpcRuntimeSnapshot {
    if (!Number.isInteger(count) || count < 0) throw new Error('NpcRuntime.step: count must be a non-negative integer')
    return this.stepInternal(count, 'api')
  }

  /** Drop the walker (idle); the runtime object stays usable for a later start(). */
  stop(): NpcRuntimeSnapshot {
    this.walker = null
    this.source = null
    this.loopTicks = 0
    this.apiTicks = 0
    this.lastTick = null
    this.lastTickEvents = []
    return this.snapshot()
  }

  snapshot(): NpcRuntimeSnapshot {
    const w = this.walker
    if (!w || !w.plan) return emptySnapshot(this.loopTicks, this.apiTicks, this.source, this.activityState)
    const plan = w.plan
    const lastIndex = plan.waypoints.length - 1
    const target = w.waypointIndex < lastIndex ? w.waypointIndex + 1 : w.waypointIndex
    const pos = w.position
    return {
      schemaVersion: NPC_RUNTIME_SCHEMA,
      active: true,
      state: w.state,
      tick: w.tick,
      position: { x: pos[0], y: pos[1], z: pos[2] },
      routeId: w.routeId,
      cellId: w.cellId,
      s: w.s,
      waypointIndex: w.waypointIndex,
      targetWaypointIndex: target,
      traveledM: w.traveledM,
      remainingM: w.remainingM,
      distanceToTargetM: Math.max(0, plan.waypoints[target].cumulativeM - w.traveledM),
      plan: summarizePlan(plan, w.speedMps, w.dtSeconds),
      telemetry: w.telemetry(),
      events: w.events.map((e) => ({ ...e })),
      lastTickEvents: this.lastTickEvents.map((e) => ({ ...e })),
      lastTick: this.lastTick,
      loopTicks: this.loopTicks,
      apiTicks: this.apiTicks,
      source: this.source,
      speedMps: w.speedMps,
      dtSeconds: w.dtSeconds,
      activity: this.activityState,
    }
  }

  private stepInternal(count: number, via: 'loop' | 'api'): NpcRuntimeSnapshot {
    const w = this.walker
    if (w) {
      for (let i = 0; i < count; i += 1) {
        if (w.state !== 'walking') break
        const tick = w.step()
        this.lastTick = tick
        this.lastTickEvents = tick.events.slice()
        if (via === 'loop') this.loopTicks += 1
        else this.apiTicks += 1
      }
    }
    return this.snapshot()
  }
}

/** Factory: createNpcRuntime(world). */
export function createNpcRuntime(world: NavWorld): NpcRuntime {
  return new NpcRuntime(world)
}
