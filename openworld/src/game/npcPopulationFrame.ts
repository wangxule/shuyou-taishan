/**
 * E NPC population runtime — pure frame planner (task-83).
 *
 * Engine-free, deterministic bridge between the E roster population (task-80) and the
 * app/scene. One call to computeNpcPopulationFrame() turns (minuteOfDay, camera s/lateral)
 * into everything the Babylon runtime needs to draw one frame:
 *
 *   1. schedule activity per instance (getNpcActivityAt over the roster shiftTemplates);
 *   2. activity pose: stall = authored slot; meal = step 1.6 m along s + toward the centre;
 *      closeStall = step 0.9 m + pack toward the edge; mountain/rest = off-shift (hidden);
 *   3. standing-NPC avoidance: planNpcAvoidance() with dir:0 against the player bubble
 *      (1.5 m) and neighbours' personal space (0.8 m); the yield is a lateral offset only;
 *   4. LOD visible pool: buildNpcVisiblePool() over the posed cast (view distance 120 m,
 *      maxVisible 24, per-tier budgets, hysteresis via previousTiers).
 *
 * The scene runtime (npcPopulationRuntime.ts) applies the frame to lightweight meshes;
 * the app exposes it through window.__openworld.npcPopulation() for e2e evidence.
 *
 * Design-level only: these are simple markers/shapes, NOT final art assets.
 */
import { NPC_ACTIVITIES, NPC_ACTIVITY_LABELS, type NpcActivity } from '../gameplay/npcSchedule.ts'
import { npcActivityMarkerColor } from './npcRuntime.ts'
import {
  buildNpcVisiblePool,
  getNpcActivityAt,
  isNpcStreetVisible,
  normalizeNpcMinute,
  planNpcAvoidance,
  type NpcAvoidanceAction,
  type NpcAvoidancePlan,
  type NpcHiddenEntry,
  type NpcHiddenReason,
  type NpcInstance,
  type NpcPopulation,
  type NpcRenderedLodTier,
  type NpcRoster,
} from './npcPopulation.ts'

export const NPC_POPULATION_FRAME_VERSION = 'e-npc-population-frame-1' as const
/** Camera s jumps larger than this drop previous LOD tiers (teleport / zone switch = cut). */
export const NPC_POPULATION_LOD_RESET_M = 20
export const NPC_POPULATION_PLAYER_ID = 'player'

const round3 = (v: number): number => Math.round(v * 1000) / 1000
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function zeroActivityCounts(): Record<NpcActivity, number> {
  const out = {} as Record<NpcActivity, number>
  for (const a of NPC_ACTIVITIES) out[a] = 0
  return out
}

// ---------------------------------------------------------------------------
// 1. Activity pose (position changes with the schedule)
// ---------------------------------------------------------------------------

export interface NpcActivityPose {
  /** Display arc-length s after the activity offset (clamped to the roster area). */
  s: number
  /** Display lateral offset after the activity offset (clamped to +/- maxLateralM). */
  lateralM: number
  sOffsetM: number
  lateralOffsetM: number
}

/** Deterministic per-activity pose: no randomness, derived from the authored slot only. */
export const NPC_ACTIVITY_POSE_PARAMS: Readonly<Record<NpcActivity, { sOffsetM: number; lateralScale: number; lateralExtraM: number; edgeSign: boolean }>> = {
  stall: { sOffsetM: 0, lateralScale: 1, lateralExtraM: 0, edgeSign: false },
  meal: { sOffsetM: 1.6, lateralScale: 0.65, lateralExtraM: 0, edgeSign: false },
  closeStall: { sOffsetM: 0.9, lateralScale: 1, lateralExtraM: 0.25, edgeSign: true },
  mountain: { sOffsetM: 0, lateralScale: 1, lateralExtraM: 0, edgeSign: false },
  rest: { sOffsetM: 0, lateralScale: 1, lateralExtraM: 0, edgeSign: false },
}

/**
 * Pose for an instance at a schedule activity. Off-shift activities (mountain/rest) keep
 * the authored slot (they are hidden by the visible pool anyway).
 */
export function npcPopulationActivityPose(
  inst: Pick<NpcInstance, 's' | 'lateralM'>,
  activity: NpcActivity | string,
  roster: Pick<NpcRoster, 'area' | 'avoidance'>,
): NpcActivityPose {
  const key = (NPC_ACTIVITIES as readonly string[]).includes(activity) ? (activity as NpcActivity) : 'stall'
  const p = NPC_ACTIVITY_POSE_PARAMS[key]
  let lateral = inst.lateralM * p.lateralScale
  if (p.edgeSign) {
    const sign = inst.lateralM < 0 ? -1 : 1
    lateral = sign * (Math.abs(lateral) + p.lateralExtraM)
  }
  const maxLat = roster.avoidance.maxLateralM
  lateral = clamp(lateral, -maxLat, maxLat)
  const s = clamp(inst.s + p.sOffsetM, roster.area.sMin, roster.area.sMax)
  return {
    s: round3(s),
    lateralM: round3(lateral),
    sOffsetM: round3(s - inst.s),
    lateralOffsetM: round3(lateral - inst.lateralM),
  }
}

// ---------------------------------------------------------------------------
// 2. Frame request / result types
// ---------------------------------------------------------------------------

export interface NpcPopulationFrameRequest {
  minuteOfDay: number
  /** Camera / player street arc-length s. */
  centerS: number
  centerLateralM?: number
  /** Previous frame's instanceId -> tier (hysteresis input). */
  previousTiers?: Readonly<Record<string, string>> | null
  /** Override roster.lod.maxVisible (null = roster value). */
  maxVisible?: number | null
  /** Override roster.lod.viewDistanceM (null = roster value). */
  viewDistanceM?: number | null
  /** Default true: standing-NPC avoidance (player bubble + personal space). */
  applyAvoidance?: boolean
  /** Record the player as an avoidance actor even when the camera is detached from the body. */
  player?: { s: number; lateralM: number } | null
}

export interface NpcPopulationFrameEntry {
  instanceId: string
  name: string | null
  title: string
  named: boolean
  professionId: string
  lookId: string
  zoneId: string
  slotId: string
  shiftTemplateId: string
  activity: NpcActivity
  activityLabel: string
  /** Activity tint (RGB 0..1, same palette as the existing C schedule marker). */
  color: [number, number, number]
  baseS: number
  baseLateralM: number
  s: number
  lateralM: number
  sOffsetM: number
  lateralOffsetM: number
  distanceM: number
  tier: NpcRenderedLodTier
  rank: number
  /** Standing-NPC avoidance plan (action 'continue' when nothing conflicts). */
  avoidance: NpcAvoidancePlan
}

export interface NpcPopulationFrameInstance {
  instanceId: string
  name: string | null
  title: string
  named: boolean
  professionId: string
  lookId: string
  zoneId: string
  slotId: string
  shiftTemplateId: string
  activity: NpcActivity
  activityLabel: string
  color: [number, number, number]
  streetVisible: boolean
  visible: boolean
  tier: NpcRenderedLodTier | null
  hiddenReason: NpcHiddenReason | null
  distanceM: number | null
  baseS: number
  baseLateralM: number
  s: number
  lateralM: number
  sOffsetM: number
  lateralOffsetM: number
  avoidance: NpcAvoidancePlan | null
}

export interface NpcPopulationFrame {
  version: typeof NPC_POPULATION_FRAME_VERSION
  minuteOfDay: number
  clockText: string | null
  centerS: number
  centerLateralM: number
  viewDistanceM: number
  maxVisible: number
  minStreetVisible: number
  counts: {
    full: number
    reduced: number
    billboard: number
    visible: number
    inView: number
    streetVisible: number
    hidden: number
  }
  meetsStreetMinimum: boolean
  byTier: Record<NpcRenderedLodTier, string[]>
  /** Activity counts among the rendered (visible) entries. */
  byActivity: Record<NpcActivity, number>
  /** Activity counts among the whole cast (all 30), regardless of camera/LOD. */
  allByActivity: Record<NpcActivity, number>
  /** On-shift (street-visible) instance ids, whole cast. */
  activeIds: string[]
  /** Rendered (visible pool) instance ids, in rank order. */
  visibleIds: string[]
  entries: NpcPopulationFrameEntry[]
  instances: NpcPopulationFrameInstance[]
  hidden: NpcHiddenEntry[]
  /** Tier state to feed into the next frame's previousTiers (entries only). */
  nextTiers: Record<string, NpcRenderedLodTier>
  avoidance: {
    actionCounts: Record<NpcAvoidanceAction, number>
    engagedIds: string[]
    player: { s: number; lateralM: number } | null
  }
  hysteresisApplied: boolean
}

// ---------------------------------------------------------------------------
// 3. Frame planner
// ---------------------------------------------------------------------------

function zeroAvoidanceCounts(): Record<NpcAvoidanceAction, number> {
  return { continue: 0, 'sidestep-left': 0, 'sidestep-right': 0, slow: 0, hold: 0, 'yield-player': 0 }
}

export function computeNpcPopulationFrame(
  population: NpcPopulation,
  roster: NpcRoster,
  request: NpcPopulationFrameRequest,
): NpcPopulationFrame {
  if (!Number.isFinite(request.minuteOfDay)) throw new RangeError('computeNpcPopulationFrame(): minuteOfDay must be finite')
  if (!Number.isFinite(request.centerS)) throw new RangeError('computeNpcPopulationFrame(): centerS must be finite')
  const minute = normalizeNpcMinute(request.minuteOfDay)
  const centerS = request.centerS
  const centerLateralM = Number.isFinite(request.centerLateralM ?? 0) ? (request.centerLateralM as number) : 0
  const applyAvoidance = request.applyAvoidance !== false
  const player = request.player === undefined
    ? { s: centerS, lateralM: centerLateralM }
    : request.player
  const maxLateral = roster.avoidance.maxLateralM

  interface Work {
    inst: NpcInstance
    activity: NpcActivity
    activityLabel: string
    color: [number, number, number]
    streetVisible: boolean
    baseS: number
    baseLateralM: number
    poseS: number
    poseLateralM: number
    sOffsetM: number
    lateralOffsetM: number
    displayS: number
    displayLateralM: number
    avoidance: NpcAvoidancePlan | null
  }

  const work: Work[] = []
  const byId = new Map<string, Work>()
  for (const inst of population.instances) {
    const activity = getNpcActivityAt(inst, roster, minute)
    const streetVisible = isNpcStreetVisible(activity)
    const pose = npcPopulationActivityPose(inst, activity, roster)
    const colorTuple = npcActivityMarkerColor(activity)
    const color: [number, number, number] = [colorTuple[0], colorTuple[1], colorTuple[2]]
    const w: Work = {
      inst,
      activity,
      activityLabel: NPC_ACTIVITY_LABELS[activity],
      color,
      streetVisible,
      baseS: inst.s,
      baseLateralM: inst.lateralM,
      poseS: pose.s,
      poseLateralM: pose.lateralM,
      sOffsetM: pose.sOffsetM,
      lateralOffsetM: pose.lateralOffsetM,
      displayS: pose.s,
      displayLateralM: pose.lateralM,
      avoidance: null,
    }
    work.push(w)
    byId.set(inst.instanceId, w)
  }

  const onShift = work.filter((w) => w.streetVisible)
  const actionCounts = zeroAvoidanceCounts()
  const engagedIds: string[] = []
  const idlePlan = (id: string, lateralM: number): NpcAvoidancePlan => ({
    instanceId: id,
    action: 'continue',
    lateralOffsetM: 0,
    targetLateralM: lateralM,
    speedScale: 1,
    blockingId: null,
    gapM: null,
  })

  if (applyAvoidance && onShift.length > 0) {
    const others = onShift.map((w) => ({
      instanceId: w.inst.instanceId,
      s: w.poseS,
      lateralM: w.poseLateralM,
      dir: 0 as const,
    }))
    const playerActor = player === null ? null : { instanceId: NPC_POPULATION_PLAYER_ID, s: player.s, lateralM: player.lateralM, dir: 0 as const, isPlayer: true }
    for (const w of onShift) {
      const self = { instanceId: w.inst.instanceId, s: w.poseS, lateralM: w.poseLateralM, dir: 0 as const }
      const crowd = others.filter((o) => o.instanceId !== self.instanceId)
      if (playerActor) crowd.push(playerActor)
      const plan = planNpcAvoidance(self, crowd, roster.avoidance)
      w.avoidance = plan
      actionCounts[plan.action] += 1
      if (plan.action !== 'continue') {
        engagedIds.push(w.inst.instanceId)
        // Lateral-only yield, clamped to the corridor. Never changes s.
        w.displayLateralM = round3(clamp(w.poseLateralM + plan.lateralOffsetM, -maxLateral, maxLateral))
      }
    }
  }
  for (const w of onShift) {
    if (w.avoidance === null) w.avoidance = idlePlan(w.inst.instanceId, w.poseLateralM)
  }

  // Posed population: the visible pool is built over the DISPLAY positions so the
  // distance ranking / tier classification describes what is really drawn.
  const posed: NpcPopulation = {
    ...population,
    instances: population.instances.map((inst) => {
      const w = byId.get(inst.instanceId) as Work
      return { ...inst, s: w.displayS, lateralM: w.displayLateralM }
    }),
  }
  const pool = buildNpcVisiblePool(posed, roster, {
    s: centerS,
    lateralM: centerLateralM,
    minuteOfDay: minute,
    previousTiers: request.previousTiers ?? null,
    ...(request.maxVisible === undefined || request.maxVisible === null ? {} : { maxVisible: request.maxVisible }),
    ...(request.viewDistanceM === undefined || request.viewDistanceM === null ? {} : { viewDistanceM: request.viewDistanceM }),
  })

  const entries: NpcPopulationFrameEntry[] = []
  const visibleIds: string[] = []
  const byActivity = zeroActivityCounts()
  const allByActivity = zeroActivityCounts()
  const activeIds: string[] = []
  const nextTiers: Record<string, NpcRenderedLodTier> = {}
  const tierById = new Map<string, NpcRenderedLodTier>()
  for (const w of work) {
    allByActivity[w.activity] += 1
    if (w.streetVisible) activeIds.push(w.inst.instanceId)
  }
  for (const e of pool.entries) {
    const w = byId.get(e.instanceId) as Work
    tierById.set(e.instanceId, e.tier)
    visibleIds.push(e.instanceId)
    byActivity[w.activity] += 1
    nextTiers[e.instanceId] = e.tier
    entries.push({
      instanceId: e.instanceId,
      name: e.name,
      title: e.title,
      named: e.named,
      professionId: e.professionId,
      lookId: e.lookId,
      zoneId: e.zoneId,
      slotId: w.inst.slotId,
      shiftTemplateId: w.inst.shiftTemplateId,
      activity: w.activity,
      activityLabel: w.activityLabel,
      color: w.color,
      baseS: w.baseS,
      baseLateralM: w.baseLateralM,
      s: w.displayS,
      lateralM: w.displayLateralM,
      sOffsetM: w.sOffsetM,
      lateralOffsetM: w.lateralOffsetM,
      distanceM: e.distanceM,
      tier: e.tier,
      rank: e.rank,
      avoidance: w.avoidance as NpcAvoidancePlan,
    })
  }

  const hiddenById = new Map<string, NpcHiddenEntry>()
  for (const h of pool.hidden) hiddenById.set(h.instanceId, h)
  const instances: NpcPopulationFrameInstance[] = work.map((w) => {
    const hidden = hiddenById.get(w.inst.instanceId)
    const tier = tierById.get(w.inst.instanceId) ?? null
    return {
      instanceId: w.inst.instanceId,
      name: w.inst.name,
      title: w.inst.title,
      named: w.inst.named,
      professionId: w.inst.professionId,
      lookId: w.inst.lookId,
      zoneId: w.inst.zoneId,
      slotId: w.inst.slotId,
      shiftTemplateId: w.inst.shiftTemplateId,
      activity: w.activity,
      activityLabel: w.activityLabel,
      color: w.color,
      streetVisible: w.streetVisible,
      visible: tier !== null,
      tier,
      hiddenReason: tier !== null ? null : (hidden?.reason ?? (w.streetVisible ? 'budget' : 'off-shift')),
      distanceM: tier !== null ? (pool.entries.find((e) => e.instanceId === w.inst.instanceId)?.distanceM ?? null) : (hidden?.distanceM ?? null),
      baseS: w.baseS,
      baseLateralM: w.baseLateralM,
      s: w.displayS,
      lateralM: w.displayLateralM,
      sOffsetM: w.sOffsetM,
      lateralOffsetM: w.lateralOffsetM,
      avoidance: w.avoidance,
    }
  })

  return {
    version: NPC_POPULATION_FRAME_VERSION,
    minuteOfDay: minute,
    clockText: pool.clockText,
    centerS,
    centerLateralM,
    viewDistanceM: pool.viewDistanceM,
    maxVisible: pool.maxVisible,
    minStreetVisible: pool.minStreetVisible,
    counts: pool.counts,
    meetsStreetMinimum: pool.meetsStreetMinimum,
    byTier: pool.byTier,
    byActivity,
    allByActivity,
    activeIds,
    visibleIds,
    entries,
    instances,
    hidden: pool.hidden,
    nextTiers,
    avoidance: { actionCounts, engagedIds, player },
    hysteresisApplied: request.previousTiers !== null && request.previousTiers !== undefined && Object.keys(request.previousTiers).length > 0,
  }
}
