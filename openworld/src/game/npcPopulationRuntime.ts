/**
 * E NPC population scene runtime (task-83) — roster cast → lightweight street markers.
 *
 * This is the app-side binding of the E roster population (task-80) + the pure frame
 * planner (npcPopulationFrame.ts). It is deliberately NOT a final-art NPC system:
 *   - full    (≤14 m, budget 6): body cylinder + head sphere (tinted by activity / look)
 *   - reduced (≤34 m, budget 10): one lower-poly tapered cylinder
 *   - billboard (≤120 m, budget 20): one camera-facing coloured card
 *   - culled / off-shift / budget / out-of-range: no mesh enabled
 * Meshes are non-colliding, non-pickable, have no physics body and never change the
 * player's collision / navigation. Activity tint comes from the existing C marker palette;
 * activity also moves the display pose (meal / closeStall) via npcPopulationFrame.ts.
 *
 * All placement is derived from `guide.atS(s)` + lateral (same convention as teleportAtS):
 *   x = p.x - p.tz * lateralM, z = p.z + p.tx * lateralM, y = p.y (ground).
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { RouteGuide } from './routeGuide'
import { NPC_ACTIVITIES, type NpcActivity } from '../gameplay/npcSchedule.ts'
import {
  NPC_LOD_TIERS,
  generateNpcPopulation,
  normalizeNpcMinute,
  validateNpcRoster,
  type NpcPopulation,
  type NpcRenderedLodTier,
  type NpcRoster,
} from './npcPopulation.ts'
import {
  NPC_POPULATION_LOD_RESET_M,
  computeNpcPopulationFrame,
  type NpcPopulationFrame,
  type NpcPopulationFrameEntry,
  type NpcPopulationFrameInstance,
} from './npcPopulationFrame.ts'
import { npcActivityMarkerColor } from './npcRuntime.ts'

export const NPC_POPULATION_RUNTIME_VERSION = 'e-npc-runtime-1' as const

let runtimeSeq = 0

const round3 = (v: number): number => Math.round(v * 1000) / 1000

function zeroCounts(): NpcPopulationFrame['counts'] {
  return { full: 0, reduced: 0, billboard: 0, visible: 0, inView: 0, streetVisible: 0, hidden: 0 }
}
function emptyByTier(): Record<NpcRenderedLodTier, string[]> {
  return { full: [], reduced: [], billboard: [] }
}
function zeroActivityCounts(): Record<NpcActivity, number> {
  const out = {} as Record<NpcActivity, number>
  for (const a of NPC_ACTIVITIES) out[a] = 0
  return out
}
function zeroAvoidance(): NpcPopulationFrame['avoidance'] {
  return {
    actionCounts: { continue: 0, 'sidestep-left': 0, 'sidestep-right': 0, slow: 0, hold: 0, 'yield-player': 0 },
    engagedIds: [],
    player: null,
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return [0.8, 0.75, 0.65]
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export type NpcPopulationRuntimeSource = 'default' | 'query' | 'api'

export interface NpcPopulationRuntimeOptions {
  scene: Scene
  guide: RouteGuide
  roster: NpcRoster
  population?: NpcPopulation
  source?: NpcPopulationRuntimeSource
  query?: string | null
  /** Override roster.lod.maxVisible (integer >= 0); undefined/null = roster default. */
  maxVisible?: number | null
  /** Override roster.lod.viewDistanceM; undefined/null = roster default. */
  viewDistanceM?: number | null
  enabled?: boolean
}

export interface NpcPopulationRuntimeInput {
  minuteOfDay: number
  centerS: number
  centerLateralM?: number
  reason?: string
}

export interface NpcPopulationMeshStats {
  /** All lightweight meshes owned by the runtime (4 per instance: 2 full + 1 reduced + 1 billboard). */
  total: number
  enabled: number
  /** Enabled mesh count by tier (actual mesh.isEnabled() after the last apply). */
  byTier: { full: number; reduced: number; billboard: number }
  /** Meshes drawn per visible entry, per tier (full = body + head = 2). */
  perEntry: { full: number; reduced: number; billboard: number }
}

export interface NpcPopulationDebugEntry extends NpcPopulationFrameEntry {
  world: { x: number; y: number; z: number }
  lookLabel: string
  heightM: number
}

export interface NpcPopulationDebugInstance extends NpcPopulationFrameInstance {
  world: { x: number; y: number; z: number } | null
  lookLabel: string
  heightM: number
}

export interface NpcPopulationDebugView {
  version: typeof NPC_POPULATION_RUNTIME_VERSION
  /** True while the population is being rendered (false after setEnabled(false)). */
  enabled: boolean
  source: NpcPopulationRuntimeSource
  query: string | null
  rosterId: string
  populationSeed: number
  populationSize: number
  minuteOfDay: number | null
  clockText: string | null
  centerS: number | null
  centerLateralM: number | null
  /** On-shift (street-visible) count, whole cast: same as counts.streetVisible. */
  active: number
  activeIds: string[]
  /** Rendered / visible pool count (after view distance, maxVisible, tier budgets). */
  visible: number
  visibleIds: string[]
  counts: NpcPopulationFrame['counts']
  meetsStreetMinimum: boolean
  byTier: Record<NpcRenderedLodTier, string[]>
  byActivity: Record<NpcActivity, number>
  allByActivity: Record<NpcActivity, number>
  entries: NpcPopulationDebugEntry[]
  instances: NpcPopulationDebugInstance[]
  hidden: NpcPopulationFrame['hidden']
  lod: {
    viewDistanceM: number
    maxVisible: number
    minStreetVisible: number
    hysteresisM: number
    tiers: NpcRoster['lod']['tiers']
  }
  config: {
    maxVisibleOverride: number | null
    viewDistanceOverride: number | null
    defaults: { maxVisible: number; viewDistanceM: number }
  }
  meshStats: NpcPopulationMeshStats
  avoidance: NpcPopulationFrame['avoidance']
  hysteresis: { applied: boolean; trackedTiers: number; hysteresisM: number; resetM: number }
  sync: { count: number; lastReason: string; key: string | null }
}

interface InstanceView {
  instanceId: string
  lookId: string
  lookLabel: string
  lookColor: [number, number, number]
  heightM: number
  fullHeightM: number
  fullBody: Mesh
  fullHead: Mesh
  reducedBody: Mesh
  billboard: Mesh
}

export class NpcPopulationRuntime {
  readonly roster: NpcRoster
  readonly population: NpcPopulation
  readonly source: NpcPopulationRuntimeSource
  readonly query: string | null
  readonly tag: string
  private readonly scene: Scene
  private readonly guide: RouteGuide
  private readonly views = new Map<string, InstanceView>()
  private readonly activityMats = new Map<NpcActivity, StandardMaterial>()
  private readonly headMats = new Map<string, StandardMaterial>()
  private readonly lookById = new Map<string, NpcRoster['looks'][number]>()
  private readonly lookLabelById = new Map<string, string>()
  private readonly heightById = new Map<string, number>()
  private readonly worldByInstance = new Map<string, { x: number; y: number; z: number }>()

  private enabled: boolean
  private maxVisibleOverride: number | null
  private viewDistanceOverride: number | null

  private lastFrame: NpcPopulationFrame | null = null
  private previousTiers: Record<string, NpcRenderedLodTier> | null = null
  private hystCenterS: number | null = null
  private lastKey: string | null = null
  private lastMinute: number | null = null
  private lastCenterS: number | null = null
  private lastCenterLateralM: number | null = null
  private syncCount = 0
  private lastReason = 'init'
  private lastHysteresisApplied = false

  constructor(options: NpcPopulationRuntimeOptions) {
    this.scene = options.scene
    this.guide = options.guide
    this.roster = options.roster
    const issues = validateNpcRoster(this.roster)
    if (issues.length > 0) throw new Error('NpcPopulationRuntime: invalid roster: ' + issues.slice(0, 4).join('; '))
    this.population = options.population ?? generateNpcPopulation(this.roster)
    this.source = options.source ?? 'default'
    this.query = options.query ?? null
    this.tag = 'e-npc-pop-' + (++runtimeSeq)
    this.enabled = options.enabled !== false
    this.maxVisibleOverride = options.maxVisible ?? null
    this.viewDistanceOverride = options.viewDistanceM ?? null
    for (const look of this.roster.looks) {
      this.lookById.set(look.id, look)
      this.lookLabelById.set(look.id, look.label)
      this.heightById.set(look.id, look.heightM)
    }
    this.buildMeshes()
  }

  get isEnabled(): boolean { return this.enabled }
  get maxVisible(): number { return this.maxVisibleOverride ?? this.roster.lod.maxVisible }
  get viewDistanceM(): number { return this.viewDistanceOverride ?? this.roster.lod.viewDistanceM }

  // ------------------------------------------------------------------ mesh build

  private buildMeshes(): void {
    for (const inst of this.population.instances) {
      const look = this.lookById.get(inst.lookId)
      const heightM = look?.heightM ?? 1.6
      const hex = look?.palette.primary ?? '#d8c8a8'
      const lookColor = hexToRgb(hex)
      const lookLabel = this.lookLabelById.get(inst.lookId) ?? inst.lookId
      const bodyD = 0.3 + heightM * 0.075
      const fullHeightM = heightM * 0.76
      const fullBody = CreateCylinder(this.tag + ':' + inst.instanceId + ':full-body', {
        height: fullHeightM,
        diameterTop: bodyD * 0.82,
        diameterBottom: bodyD * 1.15,
        tessellation: 8,
        subdivisions: 1,
      }, this.scene)
      const fullHead = CreateSphere(this.tag + ':' + inst.instanceId + ':full-head', { diameter: 0.27, segments: 6 }, this.scene)
      const reducedBody = CreateCylinder(this.tag + ':' + inst.instanceId + ':reduced', {
        height: heightM,
        diameterTop: bodyD * 0.58,
        diameterBottom: bodyD * 1.2,
        tessellation: 6,
        subdivisions: 1,
      }, this.scene)
      const billboard = CreatePlane(this.tag + ':' + inst.instanceId + ':billboard', {
        width: 0.62,
        height: fullHeightM,
        sideOrientation: Mesh.DOUBLESIDE,
      }, this.scene)
      billboard.billboardMode = Mesh.BILLBOARDMODE_ALL
      for (const mesh of [fullBody, fullHead, reducedBody, billboard]) {
        mesh.isPickable = false
        mesh.receiveShadows = false
        mesh.alwaysSelectAsActiveMesh = false
        mesh.metadata = { eNpcPopulation: true, instanceId: inst.instanceId, tier: mesh === fullBody || mesh === fullHead ? 'full' : mesh === reducedBody ? 'reduced' : 'billboard' }
        mesh.setEnabled(false)
      }
      this.views.set(inst.instanceId, {
        instanceId: inst.instanceId,
        lookId: inst.lookId,
        lookLabel,
        lookColor,
        heightM,
        fullHeightM,
        fullBody,
        fullHead,
        reducedBody,
        billboard,
      })
    }
  }

  private activityMaterial(activity: NpcActivity): StandardMaterial {
    let mat = this.activityMats.get(activity)
    if (mat) return mat
    const c = npcActivityMarkerColor(activity)
    mat = new StandardMaterial(this.tag + ':act:' + activity, this.scene)
    mat.diffuseColor = new Color3(c[0], c[1], c[2])
    mat.emissiveColor = new Color3(c[0] * 0.22, c[1] * 0.22, c[2] * 0.22)
    mat.specularColor = new Color3(0, 0, 0)
    this.activityMats.set(activity, mat)
    return mat
  }

  private headMaterial(view: InstanceView): StandardMaterial {
    let mat = this.headMats.get(view.lookId)
    if (mat) return mat
    const c = view.lookColor
    mat = new StandardMaterial(this.tag + ':look:' + view.lookId, this.scene)
    mat.diffuseColor = new Color3(c[0], c[1], c[2])
    mat.emissiveColor = new Color3(c[0] * 0.18, c[1] * 0.18, c[2] * 0.18)
    mat.specularColor = new Color3(0, 0, 0)
    this.headMats.set(view.lookId, mat)
    return mat
  }

  // ------------------------------------------------------------------ update / apply

  /**
   * Recompute + apply one frame. Cheap no-op when (minute, camera s/lateral, config) is
   * unchanged since the last apply. Returns true when a frame was applied.
   */
  update(input: NpcPopulationRuntimeInput, force = false): boolean {
    if (!Number.isFinite(input.minuteOfDay) || !Number.isFinite(input.centerS)) return false
    const minute = Math.floor(normalizeNpcMinute(input.minuteOfDay))
    const centerS = input.centerS
    const centerLateralM = Number.isFinite(input.centerLateralM ?? 0) ? (input.centerLateralM as number) : 0
    this.lastMinute = minute
    this.lastCenterS = centerS
    this.lastCenterLateralM = centerLateralM
    const q = (v: number): number => Math.round(v * 10) / 10
    const key = [minute, q(centerS), q(centerLateralM), this.maxVisible, this.viewDistanceM, this.enabled ? 1 : 0].join('|')
    if (!force && key === this.lastKey) return false
    this.lastKey = key
    this.syncCount += 1
    this.lastReason = input.reason ?? 'tick'
    if (!this.enabled) {
      this.disableAllMeshes()
      this.lastHysteresisApplied = false
      return true
    }
    const usePrevious = this.hystCenterS !== null && Math.abs(centerS - this.hystCenterS) <= NPC_POPULATION_LOD_RESET_M
    const previousTiers = usePrevious ? this.previousTiers : null
    const frame = computeNpcPopulationFrame(this.population, this.roster, {
      minuteOfDay: minute,
      centerS,
      centerLateralM,
      previousTiers,
      maxVisible: this.maxVisibleOverride,
      viewDistanceM: this.viewDistanceOverride,
    })
    this.lastHysteresisApplied = frame.hysteresisApplied
    this.previousTiers = frame.nextTiers
    this.hystCenterS = centerS
    this.applyFrame(frame)
    this.lastFrame = frame
    return true
  }

  private disableAllMeshes(): void {
    for (const v of this.views.values()) {
      v.fullBody.setEnabled(false)
      v.fullHead.setEnabled(false)
      v.reducedBody.setEnabled(false)
      v.billboard.setEnabled(false)
    }
  }

  private applyFrame(frame: NpcPopulationFrame): void {
    const stateById = new Map<string, NpcPopulationFrameInstance>()
    for (const inst of frame.instances) stateById.set(inst.instanceId, inst)
    for (const inst of this.population.instances) {
      const v = this.views.get(inst.instanceId)
      const state = stateById.get(inst.instanceId)
      if (!v || !state) continue
      const p = this.guide.atS(state.s)
      const wx = p.x - p.tz * state.lateralM
      const wz = p.z + p.tx * state.lateralM
      const wy = p.y
      this.worldByInstance.set(inst.instanceId, { x: round3(wx), y: round3(wy), z: round3(wz) })
      const tier = state.visible ? state.tier : null
      const isFull = tier === 'full'
      const isReduced = tier === 'reduced'
      const isBillboard = tier === 'billboard'
      v.fullBody.setEnabled(isFull)
      v.fullHead.setEnabled(isFull)
      v.reducedBody.setEnabled(isReduced)
      v.billboard.setEnabled(isBillboard)
      if (!tier) continue
      const actMat = this.activityMaterial(state.activity)
      if (isFull) {
        v.fullBody.position.set(wx, wy + v.fullHeightM / 2 + 0.02, wz)
        v.fullHead.position.set(wx, wy + v.fullHeightM + 0.15, wz)
        v.fullBody.material = actMat
        v.fullHead.material = this.headMaterial(v)
      } else if (isReduced) {
        v.reducedBody.position.set(wx, wy + v.heightM / 2 + 0.02, wz)
        v.reducedBody.material = actMat
      } else {
        v.billboard.position.set(wx, wy + v.fullHeightM / 2 + 0.05, wz)
        v.billboard.material = actMat
      }
    }
  }

  // ------------------------------------------------------------------ setters / reset

  setEnabled(enabled: boolean): boolean {
    this.enabled = !!enabled
    if (!this.enabled) {
      this.disableAllMeshes()
      this.lastHysteresisApplied = false
    } else {
      // Fresh LOD classification when re-enabled (hysteresis state is stale after a pause).
      this.previousTiers = null
      this.hystCenterS = null
    }
    this.lastKey = null
    return this.enabled
  }

  setMaxVisible(maxVisible: number | null): boolean {
    if (maxVisible === null) {
      this.maxVisibleOverride = null
    } else {
      if (!Number.isFinite(maxVisible) || maxVisible < 0) return false
      this.maxVisibleOverride = Math.max(0, Math.floor(maxVisible))
    }
    this.lastKey = null
    return true
  }

  setViewDistance(viewDistanceM: number | null): boolean {
    if (viewDistanceM === null) {
      this.viewDistanceOverride = null
    } else {
      if (!Number.isFinite(viewDistanceM) || viewDistanceM <= 0) return false
      this.viewDistanceOverride = viewDistanceM
    }
    this.lastKey = null
    return true
  }

  /** Drop hysteresis state so the next frame re-classifies every tier from distance. */
  resetLod(): void {
    this.previousTiers = null
    this.hystCenterS = null
    this.lastKey = null
  }

  // ------------------------------------------------------------------ debug view

  private meshStats(): NpcPopulationMeshStats {
    let enabled = 0
    let full = 0
    let reduced = 0
    let billboard = 0
    for (const v of this.views.values()) {
      if (v.fullBody.isEnabled()) { enabled += 1; full += 1 }
      if (v.fullHead.isEnabled()) { enabled += 1; full += 1 }
      if (v.reducedBody.isEnabled()) { enabled += 1; reduced += 1 }
      if (v.billboard.isEnabled()) { enabled += 1; billboard += 1 }
    }
    return { total: this.views.size * 4, enabled, byTier: { full, reduced, billboard }, perEntry: { full: 2, reduced: 1, billboard: 1 } }
  }

  debugView(): NpcPopulationDebugView {
    const base: NpcPopulationDebugView = {
      version: NPC_POPULATION_RUNTIME_VERSION,
      enabled: this.enabled,
      source: this.source,
      query: this.query,
      rosterId: this.roster.id,
      populationSeed: this.population.seed,
      populationSize: this.population.size,
      minuteOfDay: this.lastMinute,
      clockText: null,
      centerS: this.lastCenterS,
      centerLateralM: this.lastCenterLateralM,
      active: 0,
      activeIds: [],
      visible: 0,
      visibleIds: [],
      counts: zeroCounts(),
      meetsStreetMinimum: false,
      byTier: emptyByTier(),
      byActivity: zeroActivityCounts(),
      allByActivity: zeroActivityCounts(),
      entries: [],
      instances: [],
      hidden: [],
      lod: {
        viewDistanceM: this.viewDistanceM,
        maxVisible: this.maxVisible,
        minStreetVisible: this.roster.lod.minStreetVisible,
        hysteresisM: this.roster.lod.hysteresisM,
        tiers: this.roster.lod.tiers,
      },
      config: {
        maxVisibleOverride: this.maxVisibleOverride,
        viewDistanceOverride: this.viewDistanceOverride,
        defaults: { maxVisible: this.roster.lod.maxVisible, viewDistanceM: this.roster.lod.viewDistanceM },
      },
      meshStats: this.meshStats(),
      avoidance: zeroAvoidance(),
      hysteresis: {
        applied: this.lastHysteresisApplied,
        trackedTiers: this.previousTiers ? Object.keys(this.previousTiers).length : 0,
        hysteresisM: this.roster.lod.hysteresisM,
        resetM: NPC_POPULATION_LOD_RESET_M,
      },
      sync: { count: this.syncCount, lastReason: this.lastReason, key: this.lastKey },
    }
    const frame = this.lastFrame
    if (!this.enabled || frame === null) return base

    const decorate = (e: NpcPopulationFrameEntry): NpcPopulationDebugEntry => {
      const view = this.views.get(e.instanceId)
      const world = this.worldByInstance.get(e.instanceId) ?? { x: 0, y: 0, z: 0 }
      return { ...e, world, lookLabel: view?.lookLabel ?? e.lookId, heightM: view?.heightM ?? 1.6 }
    }
    const decorateInstance = (i: NpcPopulationFrameInstance): NpcPopulationDebugInstance => {
      const view = this.views.get(i.instanceId)
      const world = this.worldByInstance.get(i.instanceId) ?? null
      return { ...i, world, lookLabel: view?.lookLabel ?? i.lookId, heightM: view?.heightM ?? 1.6 }
    }
    return {
      ...base,
      clockText: frame.clockText,
      minuteOfDay: frame.minuteOfDay,
      centerS: frame.centerS,
      centerLateralM: frame.centerLateralM,
      active: frame.counts.streetVisible,
      activeIds: frame.activeIds,
      visible: frame.counts.visible,
      visibleIds: frame.visibleIds,
      counts: frame.counts,
      meetsStreetMinimum: frame.meetsStreetMinimum,
      byTier: frame.byTier,
      byActivity: frame.byActivity,
      allByActivity: frame.allByActivity,
      entries: frame.entries.map(decorate),
      instances: frame.instances.map(decorateInstance),
      hidden: frame.hidden,
      avoidance: frame.avoidance,
      hysteresis: {
        applied: frame.hysteresisApplied,
        trackedTiers: Object.keys(this.previousTiers ?? {}).length,
        hysteresisM: this.roster.lod.hysteresisM,
        resetM: NPC_POPULATION_LOD_RESET_M,
      },
      meshStats: this.meshStats(),
    }
  }

  dispose(): void {
    this.disableAllMeshes()
    for (const v of this.views.values()) {
      v.fullBody.dispose()
      v.fullHead.dispose()
      v.reducedBody.dispose()
      v.billboard.dispose()
    }
    this.views.clear()
    for (const mat of this.activityMats.values()) mat.dispose()
    for (const mat of this.headMats.values()) mat.dispose()
    this.activityMats.clear()
    this.headMats.clear()
    this.lastFrame = null
  }
}
