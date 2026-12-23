/**
 * Panorama P1 TourDirector (task-94) — pure state machine for the four panorama modes:
 *
 *   walk     default first-person gameplay (the app's existing camera rig owns the camera)
 *   guided   station tour: the camera flies the attraction's authored views (arrival, hero, ...)
 *   orbit    bounded look-around at the current view eye (yaw / pitch offsets around the anchor)
 *   overview 26-station hotspot chooser (camera unowned; UI layer lists all stations)
 *
 * Guided/orbit ONLY change the camera. They never move the player capsule or gameplay state.
 * The app feeds the current walk camera (setExternalCamera) so guided transitions start from
 * where the player actually looks, and reads pose(now) every frame while guided/orbit owns it.
 *
 * No DOM / Babylon imports: unit-testable with a fake clock in Node.
 */
import type { WorldAttractionView } from '../world/worldContract.ts'
import type { AttractionRegistry, AttractionSummary } from './attractionRegistry.ts'

export const TOUR_MODES = ['walk', 'guided', 'orbit', 'overview'] as const
export type TourMode = (typeof TOUR_MODES)[number]

export const DEFAULT_TOUR_TRANSITION_MS = 700
export const DEFAULT_ORBIT_YAW_LIMIT_DEG = 110
export const DEFAULT_ORBIT_PITCH_MIN_DEG = -28
export const DEFAULT_ORBIT_PITCH_MAX_DEG = 34

const DEG = Math.PI / 180

export interface TourVec3 { x: number; y: number; z: number }

export interface TourCameraPose {
  position: TourVec3
  target: TourVec3
  /** Same convention as camera.ts: forward = (sin(yaw)cos(pitch), sin(pitch), cos(yaw)cos(pitch)). */
  yaw: number
  pitch: number
  /** Babylon FreeCamera.fov (radians). */
  fov: number
  fovDeg: number
}

export interface TourOrbitState {
  yawDeg: number
  pitchDeg: number
  yawLimitDeg: number
  pitchMinDeg: number
  pitchMaxDeg: number
}

export interface TourViewInfo {
  id: string
  name: string | null
  role: string | null
  fovDeg: number | null
  position: [number, number, number]
  lookAt: [number, number, number]
  active: boolean
}

export interface TourTransitionInfo {
  active: boolean
  progress: number
  durationMs: number
  toViewId: string | null
}

export interface TourSnapshot {
  mode: TourMode
  stationId: string | null
  /** Full registry summary for the active station (null in walk/overview without a previous station). */
  station: AttractionSummary | null
  viewId: string | null
  viewIndex: number
  viewIds: string[]
  views: TourViewInfo[]
  camera: TourCameraPose | null
  transition: TourTransitionInfo
  orbit: TourOrbitState | null
  overviewOpen: boolean
  photoActive: boolean
  lastAction: string | null
  /** All 26 attraction summaries (overview hotspot list). */
  stations: AttractionSummary[]
}

export interface TourEnterOptions {
  /** Arrival by default; any authored view id is accepted. */
  viewId?: string
  /** Default guided (touring); pass orbit to land in the bounded look-around mode. */
  mode?: 'guided' | 'orbit'
  transitionMs?: number
}

export interface TourSetViewOptions {
  mode?: 'guided' | 'orbit'
  transitionMs?: number
}

export interface TourDirectorOptions {
  now?: () => number
  transitionMs?: number
  orbitYawLimitDeg?: number
  orbitPitchMinDeg?: number
  orbitPitchMaxDeg?: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const smooth = (t: number): number => t * t * (3 - 2 * t)
const round3 = (v: number): number => Math.round(v * 1000) / 1000

function yawPitchFromDelta(dx: number, dy: number, dz: number): { yaw: number; pitch: number } {
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-9) return { yaw: 0, pitch: 0 }
  return { yaw: Math.atan2(dx, dz), pitch: Math.asin(clamp(dy / len, -1, 1)) }
}

/** Convert an authored world.v3 view record into the app camera pose (fovDeg -> radians). */
export function viewPose(view: WorldAttractionView): TourCameraPose {
  const [px, py, pz] = view.position
  const [lx, ly, lz] = view.lookAt
  const { yaw, pitch } = yawPitchFromDelta(lx - px, ly - py, lz - pz)
  const fovDeg = typeof view.fovDeg === 'number' && Number.isFinite(view.fovDeg) && view.fovDeg > 0 ? view.fovDeg : 60
  return {
    position: { x: px, y: py, z: pz },
    target: { x: lx, y: ly, z: lz },
    yaw, pitch,
    fov: fovDeg * DEG,
    fovDeg,
  }
}

/** Build a pose from an app camera (used to seed guided transitions from the walk camera). */
export function cameraPose(position: TourVec3, target: TourVec3, fov: number): TourCameraPose {
  const { yaw, pitch } = yawPitchFromDelta(target.x - position.x, target.y - position.y, target.z - position.z)
  const f = Number.isFinite(fov) && fov > 0 ? fov : 1.18
  return {
    position: { x: position.x, y: position.y, z: position.z },
    target: { x: target.x, y: target.y, z: target.z },
    yaw, pitch, fov: f, fovDeg: f / DEG,
  }
}

export function lerpCameraPose(from: TourCameraPose, to: TourCameraPose, t: number): TourCameraPose {
  const u = smooth(clamp(t, 0, 1))
  const position = {
    x: from.position.x + (to.position.x - from.position.x) * u,
    y: from.position.y + (to.position.y - from.position.y) * u,
    z: from.position.z + (to.position.z - from.position.z) * u,
  }
  const target = {
    x: from.target.x + (to.target.x - from.target.x) * u,
    y: from.target.y + (to.target.y - from.target.y) * u,
    z: from.target.z + (to.target.z - from.target.z) * u,
  }
  const fov = from.fov + (to.fov - from.fov) * u
  const { yaw, pitch } = yawPitchFromDelta(target.x - position.x, target.y - position.y, target.z - position.z)
  return { position, target, yaw, pitch, fov, fovDeg: fov / DEG }
}

function samePose(a: TourCameraPose, b: TourCameraPose): boolean {
  const d = (p: TourVec3, q: TourVec3): number => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + Math.abs(p.z - q.z)
  return d(a.position, b.position) < 0.01 && d(a.target, b.target) < 0.01 && Math.abs(a.fov - b.fov) < 0.0001
}

/** Apply bounded yaw/pitch offsets around the current view eye (camera position never moves). */
export function applyOrbit(base: TourCameraPose, orbit: TourOrbitState): TourCameraPose {
  const yaw = base.yaw + orbit.yawDeg * DEG
  const pitch = clamp(base.pitch + orbit.pitchDeg * DEG, -1.3, 1.3)
  const dist = Math.max(0.01, Math.hypot(base.target.x - base.position.x, base.target.y - base.position.y, base.target.z - base.position.z))
  const cp = Math.cos(pitch)
  const target = {
    x: base.position.x + Math.sin(yaw) * cp * dist,
    y: base.position.y + Math.sin(pitch) * dist,
    z: base.position.z + Math.cos(yaw) * cp * dist,
  }
  return { position: { ...base.position }, target, yaw, pitch, fov: base.fov, fovDeg: base.fovDeg }
}

interface InternalTransition {
  from: TourCameraPose
  to: TourCameraPose
  startedAt: number
  durationMs: number
  toViewId: string | null
}

export class TourDirector {
  readonly registry: AttractionRegistry
  private readonly nowFn: () => number
  private readonly defaultTransitionMs: number
  private readonly yawLimitDeg: number
  private readonly pitchMinDeg: number
  private readonly pitchMaxDeg: number

  private _mode: TourMode = 'walk'
  private _stationId: string | null = null
  private _viewId: string | null = null
  private _viewIds: string[] = []
  private _orbit: TourOrbitState | null = null
  private _transition: InternalTransition | null = null
  private _external: TourCameraPose | null = null
  private _overviewReturn: TourMode = 'walk'
  private _photoActive = false
  private _lastAction: string | null = null

  constructor(registry: AttractionRegistry, options: TourDirectorOptions = {}) {
    this.registry = registry
    this.nowFn = options.now ?? (() => performance.now())
    this.defaultTransitionMs = options.transitionMs ?? DEFAULT_TOUR_TRANSITION_MS
    this.yawLimitDeg = options.orbitYawLimitDeg ?? DEFAULT_ORBIT_YAW_LIMIT_DEG
    this.pitchMinDeg = options.orbitPitchMinDeg ?? DEFAULT_ORBIT_PITCH_MIN_DEG
    this.pitchMaxDeg = options.orbitPitchMaxDeg ?? DEFAULT_ORBIT_PITCH_MAX_DEG
  }

  get mode(): TourMode { return this._mode }
  get activeStationId(): string | null { return this._stationId }
  get activeViewId(): string | null { return this._viewId }
  get photoActive(): boolean { return this._photoActive }
  /** True while the tour owns the app camera (guided / orbit). */
  get cameraOwned(): boolean { return this._mode === 'guided' || this._mode === 'orbit' }

  setPhotoActive(active: boolean): void { this._photoActive = !!active }

  /** The app's current walk camera. Used as the "from" pose for guided transitions. */
  setExternalCamera(pose: TourCameraPose | null): void { this._external = pose }

  now(): number { return this.nowFn() }

  private freshOrbit(): TourOrbitState {
    return { yawDeg: 0, pitchDeg: 0, yawLimitDeg: this.yawLimitDeg, pitchMinDeg: this.pitchMinDeg, pitchMaxDeg: this.pitchMaxDeg }
  }

  private currentView(): WorldAttractionView | null {
    if (!this._stationId || !this._viewId) return null
    // tour views include the curated legacy cameras appended by tourViews(); using registry.view()
    // here would return null for them and pose() would report no camera after the transition.
    return this.registry.tourViews(this._stationId).find((v) => v.id === this._viewId) ?? null
  }

  private basePose(): TourCameraPose | null {
    const view = this.currentView()
    return view ? viewPose(view) : null
  }

  private pruneTransition(now: number): void {
    const tr = this._transition
    if (tr && now - tr.startedAt >= tr.durationMs) this._transition = null
  }

  /** Current effective tour camera pose at `now` (null in walk / overview: the app owns the camera). */
  pose(now: number = this.nowFn()): TourCameraPose | null {
    this.pruneTransition(now)
    const tr = this._transition
    if (tr) return lerpCameraPose(tr.from, tr.to, (now - tr.startedAt) / tr.durationMs)
    if (!this.cameraOwned) return null
    const base = this.basePose()
    if (!base) return null
    if (this._mode === 'orbit' && this._orbit) return applyOrbit(base, this._orbit)
    return base
  }

  private currentEffective(now: number): TourCameraPose | null {
    return this.pose(now) ?? this._external
  }

  private beginTransition(from: TourCameraPose | null, to: TourCameraPose, durationMs: number | undefined, toViewId: string | null): void {
    const ms = durationMs ?? this.defaultTransitionMs
    if (!from || !(ms > 0) || samePose(from, to)) { this._transition = null; return }
    this._transition = { from, to, startedAt: this.nowFn(), durationMs: ms, toViewId }
  }

  private stationSummary(): AttractionSummary | null {
    return this._stationId ? this.registry.summary(this._stationId) : null
  }

  snapshot(now: number = this.nowFn()): TourSnapshot {
    const tr = this._transition
    let transition: TourTransitionInfo = { active: false, progress: 1, durationMs: 0, toViewId: null }
    if (tr) {
      const elapsed = now - tr.startedAt
      if (elapsed < tr.durationMs) {
        transition = { active: true, progress: round3(clamp(elapsed / tr.durationMs, 0, 1)), durationMs: tr.durationMs, toViewId: tr.toViewId }
      }
    }
    const camera = this.pose(now)
    const station = this.stationSummary()
    const views: TourViewInfo[] = this._stationId ? this.registry.tourViews(this._stationId).map((v) => ({
      id: v.id, name: v.name ?? null, role: v.role ?? null, fovDeg: typeof v.fovDeg === 'number' ? v.fovDeg : null,
      position: [v.position[0], v.position[1], v.position[2]], lookAt: [v.lookAt[0], v.lookAt[1], v.lookAt[2]],
      active: v.id === this._viewId,
    })) : []
    return {
      mode: this._mode,
      stationId: this._stationId,
      station,
      viewId: this._viewId,
      viewIndex: this._viewId ? this._viewIds.indexOf(this._viewId) : -1,
      viewIds: this._viewIds.slice(),
      views,
      camera,
      transition,
      orbit: this._orbit ? { ...this._orbit } : null,
      overviewOpen: this._mode === 'overview',
      photoActive: this._photoActive,
      lastAction: this._lastAction,
      stations: this.registry.summaries(),
    }
  }

  /** All 26 station summaries in canonical order (overview hotspot list). */
  list(): AttractionSummary[] { return this.registry.summaries() }

  private requireStationId(id: string | undefined | null): string {
    if (!id) throw new Error('tour-director: stationId is required')
    return id
  }

  enterStation(stationId: string, options: TourEnterOptions = {}): TourSnapshot {
    const id = this.requireStationId(stationId)
    const attr = this.registry.require(id)
    const views = this.registry.tourViews(id)
    if (!views.length) throw new Error('tour-director: attraction-not-visitable: ' + id + ' has no views (status ' + attr.status + ')')
    const ids = views.map((v) => v.id)
    const now = this.nowFn()
    const from = this.currentEffective(now)
    const viewId = options.viewId ?? (ids.includes('arrival') ? 'arrival' : ids[0])
    if (!ids.includes(viewId)) throw new Error('tour-director: unknown view "' + viewId + '" for ' + id + ' (views: ' + ids.join(', ') + ')')
    this._mode = options.mode === 'orbit' ? 'orbit' : 'guided'
    this._stationId = id
    this._viewId = viewId
    this._viewIds = ids
    this._orbit = this._mode === 'orbit' ? this.freshOrbit() : null
    this._overviewReturn = 'walk'
    this._lastAction = 'enterStation:' + id
    const to = viewPose(views.find((v) => v.id === viewId)!)
    this.beginTransition(from, to, options.transitionMs, viewId)
    return this.snapshot(now)
  }

  leave(): TourSnapshot {
    this._mode = 'walk'
    this._stationId = null
    this._viewId = null
    this._viewIds = []
    this._orbit = null
    this._transition = null
    this._overviewReturn = 'walk'
    this._lastAction = 'leave'
    return this.snapshot()
  }

  setView(viewId: string, options: TourSetViewOptions = {}): TourSnapshot {
    if (!this._stationId) throw new Error('tour-director: setView needs an active station (enterStation first)')
    const views = this.registry.tourViews(this._stationId)
    const hit = views.find((v) => v.id === viewId)
    if (!hit) throw new Error('tour-director: unknown view "' + viewId + '" (views: ' + views.map((v) => v.id).join(', ') + ')')
    const now = this.nowFn()
    const from = this.currentEffective(now)
    this._mode = options.mode === 'orbit' ? 'orbit' : 'guided'
    this._viewId = viewId
    this._orbit = this._mode === 'orbit' ? this.freshOrbit() : null
    this._lastAction = 'setView:' + viewId
    this.beginTransition(from, viewPose(hit), options.transitionMs, viewId)
    return this.snapshot(now)
  }

  nextView(options: { transitionMs?: number } = {}): TourSnapshot {
    if (!this._viewIds.length) throw new Error('tour-director: no active station for nextView')
    const i = Math.max(0, this._viewIds.indexOf(this._viewId ?? ''))
    const next = this._viewIds[(i + 1) % this._viewIds.length]
    return this.setView(next, { mode: 'guided', transitionMs: options.transitionMs })
  }

  prevView(options: { transitionMs?: number } = {}): TourSnapshot {
    if (!this._viewIds.length) throw new Error('tour-director: no active station for prevView')
    const i = Math.max(0, this._viewIds.indexOf(this._viewId ?? ''))
    const prev = this._viewIds[(i - 1 + this._viewIds.length) % this._viewIds.length]
    return this.setView(prev, { mode: 'guided', transitionMs: options.transitionMs })
  }

  /** Start / restart the station guided tour at its first authored view (arrival). */
  startTour(options: { transitionMs?: number } = {}): TourSnapshot {
    if (!this._stationId) throw new Error('tour-director: startTour needs an active station (enterStation first)')
    const first = this._viewIds[0] ?? 'arrival'
    return this.setView(first, { mode: 'guided', transitionMs: options.transitionMs })
  }

  setMode(mode: TourMode): TourSnapshot {
    if (!(TOUR_MODES as readonly string[]).includes(mode)) throw new Error('tour-director: unknown mode ' + String(mode))
    if (mode === 'walk') return this.leave()
    if (mode === 'overview') {
      if (this._mode !== 'overview') { this._overviewReturn = this._mode; this._transition = null; this._mode = 'overview'; this._lastAction = 'overview' }
      return this.snapshot()
    }
    if (!this._stationId) throw new Error('tour-director: mode ' + mode + ' needs an active station (enterStation first)')
    if (!this._viewId) {
      const ids = this._viewIds.length ? this._viewIds : this.registry.tourViewIds(this._stationId)
      this._viewId = ids.includes('arrival') ? 'arrival' : ids[0] ?? null
      this._viewIds = ids
      if (!this._viewId) throw new Error('tour-director: attraction-not-visitable: ' + this._stationId)
    }
    const now = this.nowFn()
    const from = this.currentEffective(now)
    this._mode = mode
    this._orbit = mode === 'orbit' ? this.freshOrbit() : null
    this._lastAction = 'setMode:' + mode
    const base = this.basePose()
    if (base) this.beginTransition(from, base, undefined, this._viewId)
    return this.snapshot(now)
  }

  /** Close the overview and restore the mode it was opened from (guided/orbit) or walk. */
  closeOverview(): TourSnapshot {
    if (this._mode !== 'overview') return this.snapshot()
    const ret = this._overviewReturn
    this._overviewReturn = 'walk'
    if ((ret === 'guided' || ret === 'orbit') && this._stationId && this._viewId) return this.setMode(ret)
    return this.leave()
  }

  setOrbit(yawDeg: number, pitchDeg: number): TourSnapshot {
    if (!this._stationId) throw new Error('tour-director: orbit needs an active station')
    if (this._mode !== 'orbit') this.setMode('orbit')
    this._transition = null
    const o = this._orbit ?? this.freshOrbit()
    this._orbit = {
      ...o,
      yawDeg: clamp(Number.isFinite(yawDeg) ? yawDeg : 0, -this.yawLimitDeg, this.yawLimitDeg),
      pitchDeg: clamp(Number.isFinite(pitchDeg) ? pitchDeg : 0, this.pitchMinDeg, this.pitchMaxDeg),
    }
    this._lastAction = 'setOrbit'
    return this.snapshot()
  }

  orbitBy(deltaYawDeg: number, deltaPitchDeg: number): TourSnapshot {
    if (!this._stationId) throw new Error('tour-director: orbit needs an active station')
    if (this._mode !== 'orbit') this.setMode('orbit')
    const o = this._orbit ?? this.freshOrbit()
    return this.setOrbit(o.yawDeg + (Number.isFinite(deltaYawDeg) ? deltaYawDeg : 0), o.pitchDeg + (Number.isFinite(deltaPitchDeg) ? deltaPitchDeg : 0))
  }
}