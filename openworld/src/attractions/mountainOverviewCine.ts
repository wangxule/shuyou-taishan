/**
 * W34 (task-151) — 泰山全景飞览 · 南→北 · 低→高 · 26 站山岳长镜头。
 * W34b — 用户反馈定稿：保留原近景 focus 机位，站间改为水平直弦转场（不沿路线拐弯），见下方 schema v3 注释。
 *
 * Pure timeline + camera model (no DOM / no Babylon imports):
 *   - one beat per station, in the canonical south→north station order (26/26);
 *   - the camera arc-length s(t) advances monotonically from the 岱庙 south gate
 *     (s = −44, i.e. south of the 正阳门) to 日观峰 (s = sMax) while its altitude
 *     uses a monotonic envelope built from the route profile → 低→高 without dips;
 *   - while a station is in focus the camera looks at that station's anchor, and
 *     every beat has a non-empty [windowStartMs, windowEndMs) so each of the 26
 *     stations is the current station for a measurable stretch of the timeline;
 *   - a tiny deterministic playback state machine (start/tick/pause/resume/skip/
 *     exit/seek/rate) so the app can own timing while the model stays testable.
 *
 * The app drives the real camera from overviewCinePoseAt() and the DOM overlay from
 * MountainOverviewCinePlayback.snapshot(). Data source: ENTRY_VISTA.routeLine (the
 * 496-point 20 m full-route polyline) + MAP_STATIONS (26 canonical station s).
 */

import { MAP_FULL_ROUTE_S_MAX, MAP_STATIONS } from '../ui/mapData.ts'
import { ENTRY_VISTA } from './entryVista.ts'

export type Vec3Tuple = [number, number, number]
export type OverviewCinePhase = 'intro' | 'focus' | 'travel' | 'outro'
export type OverviewCineEndReason = 'completed' | 'skipped' | 'exited'
export type OverviewCineSource = 'auto' | 'button' | 'key' | 'api'

export const OVERVIEW_CINE_SCHEMA = 'mountain-overview-cine-v3'
export const OVERVIEW_CINE_STATION_COUNT = 26

/**
 * W34b — 用户 13:42 反馈后的定稿：**保留原来的近景视角与效果，只去掉沿路线拐弯**。
 *
 * - focus 段：完全沿用原版（W34a）路线近景机位 —— 相机在 `sLook − 70 m` 处（路线高 + 34–66 m 包络），
 *   看向该站 world.v3 hero lookAt（前 70 m 特写距离），focus 时沿路线缓推 24 m；
 * - travel 段：**不再沿路线 s 走**，而是从上一站 focus 结束机位到下一站 focus 开始机位的 **水平直弦**
 *   （`x,z` 线性 + smootherstep），只在竖直方向按烘焙的 `travelLiftM·sin(π·f)^0.5` 抬升以越过山脊
 *   （经石峪→壶天阁 1254 m 直弦会穿山，抬 86 m；见 OVERVIEW_CINE_TRAVEL_LIFT_M 注释）；
 * - lookAt：travel 期间两站 hero lookAt 做 smoothstep 混合；
 * - intro / outro 与原版一致：南端正阳门外 170 m 空镜 → 岱庙 focus；日观峰后沿路线到 sMax 抬 26 m / 东移 18 m，
 *   视线转向东侧天际。
 *
 * 结果：26 站仍是 70 m 级近景 hero 视角；站间不再有跟随御道回头弯的长镜头，而是直弦飞掠（切掉 15% 路程）。
 */
export interface OverviewCineTiming {
  introMs: number
  outroMs: number
  focusMs: number
  heroFocusMs: number
  travelMps: number
  travelMinMs: number
  travelMaxMs: number
  focusBackM: number
  focusCrawlM: number
  lookAheadM: number
  fovDeg: number
  introFovDeg: number
}
export const OVERVIEW_CINE_TIMING: Readonly<OverviewCineTiming> = Object.freeze({
  introMs: 2800,
  outroMs: 3200,
  focusMs: 850,
  heroFocusMs: 1400,
  travelMps: 210,
  travelMinMs: 600,
  travelMaxMs: 12000,
  focusBackM: 70,
  focusCrawlM: 24,
  lookAheadM: 70,
  fovDeg: 52,
  introFovDeg: 46,
})

/** Hero stations get a longer look. Kept in the model so the timeline is deterministic. */
export const OVERVIEW_CINE_HERO_IDS: readonly string[] = Object.freeze([
  'daimiao', 'zhongtianmen', 'shibapan', 'nantianmen', 'tianjie', 'yuhuangding', 'riguanfeng',
])

/** One-line station tagline for the flyover caption (design-level copy). */
export const OVERVIEW_CINE_TAGLINES: Readonly<Record<string, string>> = Object.freeze({
  daimiao: '岱庙晨钟 · 山麓启程',
  daizongfang: '岱宗坊立 · 御道初启',
  guandimiao: '关帝庙前 · 红门街市',
  yitianmen: '一天门开 · 孔子登临',
  hongmengong: '红门宫深 · 松石入幽',
  wanxianlou: '万仙楼台 · 仙踪云起',
  doumugong: '斗母宫阙 · 幽谷听泉',
  jingshiyu: '经石峪中 · 金刚大字',
  hutian: '壶天阁上 · 别有洞天',
  huimaling: '回马岭峻 · 山势渐险',
  zhongtianmen: '中天门开 · 半山云起',
  kuaihuosanli: '快活三里 · 松风缓步',
  yunbuqiao: '云步桥畔 · 飞瀑流云',
  wudafusong: '五大夫松 · 秦封古柏',
  wangrensong: '望人松立 · 松涛迎客',
  chaoyangdong: '朝阳洞天 · 洞天福地',
  duisongshan: '对松山前 · 双峰对峙',
  shibapan: '十八盘上 · 云梯天险',
  shengxianfang: '升仙坊前 · 天门咫尺',
  nantianmen: '南天门开 · 天街在望',
  tianjie: '天街云上 · 市声入云',
  bixiaci: '碧霞祠深 · 碧霞元君',
  tangmoya: '唐摩崖上 · 纪泰山铭',
  wuyueduzun: '五岳独尊 · 岱顶刻石',
  yuhuangding: '玉皇顶上 · 登峰造极',
  riguanfeng: '日观峰巅 · 拱北石上',
})

/** Opening frame: low over the 岱庙 south axis (the W15 establishing-shot axis, 170 m instead of 216 m → 低起). */
export const OVERVIEW_CINE_SOUTH_POSE = Object.freeze({
  position: [46.62, 170, 369.07] as Vec3Tuple,
  lookAt: [8.15, 162, 64.49] as Vec3Tuple,
  fovDeg: 46,
})

/** Vertical clearance bump per travel leg (i → i+1): camera y += lift·sin(π·f)^0.5. 0 = chord already clear. */
export const OVERVIEW_CINE_TRAVEL_LIFT_M: readonly number[] = Object.freeze([
  0, 0, 0, 0, 0, 28, 0, 86, 0, 0, 0, 6, 0, 0, 6, 18, 0, 0, 0, 0, 0, 0, 0, 0, 0,
])

export interface OverviewCineBeat {
  index: number
  order: number
  id: string
  name: string
  chapter: string
  type: string
  altitudeM: number
  s: number
  x: number
  z: number
  tagline: string
  /** Focus look target (world space): the attraction's authored hero-view lookAt (or the station anchor). */
  lookAt: Vec3Tuple
  /** Arc-length of the route point nearest the focus target — the beat is timed around it (sLook − focusBackM). */
  sLook: number
  /** Station i is the current station for [windowStartMs, windowEndMs). */
  windowStartMs: number
  windowEndMs: number
  focusStartMs: number
  focusEndMs: number
  /** Time at the middle of the focus beat. */
  midMs: number
  /** Route arc-length covered while looking at the station anchor (focus); travel is NOT along this s. */
  focusStartS: number
  focusEndS: number
  /** Route arc-length covered by the following travel leg (== focusStartS for the last station). */
  travelEndS: number
  /** Vertical clearance bump (m) for the straight-chord travel leg i → i+1 (0 for the last beat). */
  travelLiftM: number
}

export interface OverviewCinePlan {
  schemaVersion: string
  totalMs: number
  introMs: number
  outroMs: number
  stationCount: number
  stationIds: string[]
  routeSMax: number
  totalDistanceM: number
  southPose: { position: Vec3Tuple; lookAt: Vec3Tuple; fovDeg: number }
  beats: OverviewCineBeat[]
  /** Stations with a non-empty current-station window and a focus beat (must be 26). */
  coverageCount: number
  /** W34b transit stats: travel = straight horizontal chords between focus poses (not route-following). */
  transit: { mode: 'straight-chord'; chordTotalM: number; routeTotalM: number; cutM: number; liftApplied: number }
}

export interface OverviewCinePose {
  tMs: number
  progress: number
  phase: OverviewCinePhase
  stationIndex: number
  stationId: string
  stationOrder: number
  stationName: string
  /** Stream anchor arc-length (station-order s progression; intro starts at −spawnToStationS0M). */
  s: number
  position: Vec3Tuple
  lookAt: Vec3Tuple
  fovDeg: number
  altitudeM: number
  /** Compass bearing the camera looks at (0 = north, 90 = east). */
  bearingDeg: number
  /** 3D distance from the camera to the current beat's look target (m). */
  stationDistanceM: number
}

// ---------------------------------------------------------------------------
// Route sampling (full-route polyline from ENTRY_VISTA.routeLine, 20 m step)
// ---------------------------------------------------------------------------

const ROUTE_POINTS = ENTRY_VISTA.routeLine.points as ReadonlyArray<ReadonlyArray<number>>
const ROUTE_STEP_M = ENTRY_VISTA.routeLine.stepM
const ROUTE_LAST_INDEX = ROUTE_POINTS.length - 1
const ROUTE_S_MAX = MAP_FULL_ROUTE_S_MAX
const INTRO_START_S = -ENTRY_VISTA.distances.spawnToStationS0M
const ALT_STEP_M = 1
const ALT_LIFT_BASE_M = 34
const ALT_LIFT_RISE_M = 32

export function overviewCineRoutePointAt(s: number): Vec3Tuple {
  if (s <= 0) {
    const a = ROUTE_POINTS[0]
    const b = ROUTE_POINTS[1]
    const k = s / ROUTE_STEP_M
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
  }
  if (s >= ROUTE_LAST_INDEX * ROUTE_STEP_M) {
    const p = ROUTE_POINTS[ROUTE_LAST_INDEX]
    return [p[0], p[1], p[2]]
  }
  const f = s / ROUTE_STEP_M
  const i = Math.floor(f)
  const u = f - i
  const a = ROUTE_POINTS[i]
  const b = ROUTE_POINTS[i + 1]
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
}

function routeTangentAt(s: number): { tx: number; tz: number } {
  const a = overviewCineRoutePointAt(s - 5)
  const b = overviewCineRoutePointAt(s + 5)
  let tx = b[0] - a[0]
  let tz = b[2] - a[2]
  const len = Math.hypot(tx, tz) || 1
  tx /= len
  tz /= len
  return { tx, tz }
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v }
function lerp(a: number, b: number, u: number): number { return a + (b - a) * u }
function smooth01(t: number): number { const u = clamp01(t); return u * u * (3 - 2 * u) }
function smoother01(t: number): number { const u = clamp01(t); return u * u * u * (u * (u * 6 - 15) + 10) }
function mix3(a: Vec3Tuple, b: Vec3Tuple, u: number): Vec3Tuple {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
}
function dirAngles(dx: number, dy: number, dz: number): { yaw: number; pitch: number; dist: number } {
  const dist = Math.hypot(dx, dy, dz) || 1
  return { yaw: Math.atan2(dx, dz), pitch: Math.asin(Math.max(-1, Math.min(1, dy / dist))), dist }
}
function lerpAngle(a: number, b: number, u: number): number {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * u
}

function bearingOf(position: Vec3Tuple, lookAt: Vec3Tuple): number {
  const dx = lookAt[0] - position[0]
  const dz = lookAt[2] - position[2]
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI
  return (deg + 360) % 360
}

/** Altitude envelope above the route: prefix max of routeY(s) + 34 + 32·smoothstep(s/sMax), 1 m samples. */
function liftAt(s: number): number { return ALT_LIFT_BASE_M + ALT_LIFT_RISE_M * smooth01(s / ROUTE_S_MAX) }
const ALTITUDE_ENVELOPE: number[] = (() => {
  const out: number[] = []
  let maxY = Number.NEGATIVE_INFINITY
  for (let s = -OVERVIEW_CINE_TIMING.focusBackM; s <= ROUTE_S_MAX + 1e-6; s += ALT_STEP_M) {
    const raw = overviewCineRoutePointAt(s)[1] + liftAt(s)
    if (raw > maxY) maxY = raw
    out.push(maxY)
  }
  return out
})()

export function overviewCineAltitudeAt(s: number): number {
  const f = Math.max(0, Math.min(ALTITUDE_ENVELOPE.length - 1, s + OVERVIEW_CINE_TIMING.focusBackM))
  const i = Math.floor(f)
  const u = f - i
  const a = ALTITUDE_ENVELOPE[i]
  const b = ALTITUDE_ENVELOPE[Math.min(ALTITUDE_ENVELOPE.length - 1, i + 1)]
  return a + (b - a) * u
}

/** Close-up focus camera position for route arc-length s: route point + 6 m lateral sway + altitude envelope. */
function pathPositionAt(s: number): Vec3Tuple {
  const p = overviewCineRoutePointAt(s)
  const { tx, tz } = routeTangentAt(s)
  const lat = 6 * Math.sin((s + 36) / 240)
  return [p[0] - tz * lat, overviewCineAltitudeAt(s), p[2] + tx * lat]
}

/** Arc-length of the route point nearest to a world-space focus target (horizontal distance). */
export function nearestRouteArcS(target: ReadonlyArray<number>): number {
  let bestI = 0
  let bestD = Number.POSITIVE_INFINITY
  for (let i = 0; i < ROUTE_POINTS.length; i++) {
    const p = ROUTE_POINTS[i]
    const dx = p[0] - target[0]
    const dz = p[2] - target[2]
    const d = dx * dx + dz * dz
    if (d < bestD) { bestD = d; bestI = i }
  }
  const coarse = bestI * ROUTE_STEP_M
  let bestS = Math.min(ROUTE_S_MAX, coarse)
  let bestFine = bestD
  for (let ds = -ROUTE_STEP_M; ds <= ROUTE_STEP_M; ds += 0.5) {
    const s = Math.max(0, Math.min(ROUTE_S_MAX, coarse + ds))
    const p = overviewCineRoutePointAt(s)
    const dx = p[0] - target[0]
    const dz = p[2] - target[2]
    const d = dx * dx + dz * dz
    if (d < bestFine) { bestFine = d; bestS = s }
  }
  return Math.round(bestS * 1000) / 1000
}

// ---------------------------------------------------------------------------
// Plan builder
// ---------------------------------------------------------------------------

export interface BuildMountainOverviewCineOptions {
  timing?: Partial<OverviewCineTiming>
  /**
   * Per-station focus look targets in world space (e.g. world.v3 hero-view lookAt, which frames the real
   * attraction — several stations' route anchor is 30–90 m from the landmark itself). Missing → station anchor + 8 m.
   */
  focusTargets?: Readonly<Record<string, Vec3Tuple>>
}

export function buildMountainOverviewCine(options: BuildMountainOverviewCineOptions = {}): OverviewCinePlan {
  const cfg: OverviewCineTiming = { ...OVERVIEW_CINE_TIMING, ...options.timing }
  const stations = MAP_STATIONS
  const n = stations.length
  const hero = new Set(OVERVIEW_CINE_HERO_IDS)
  const focusTargets = options.focusTargets ?? {}
  const lookAtOf = (i: number): Vec3Tuple => {
    const custom = focusTargets[stations[i].id]
    if (custom && custom.length === 3 && custom.every((v) => Number.isFinite(v))) return [custom[0], custom[1], custom[2]]
    return [stations[i].x, stations[i].altitudeM + 8, stations[i].z]
  }
  const sLookArr = stations.map((_, i) => nearestRouteArcS(lookAtOf(i)))

  // Close-up focus windows (same as W34a): stop `focusBackM` before the arc point nearest the hero target,
  // look at it, crawl `focusCrawlM`; close station pairs share the available arc (monotonic s).
  const focusStartS = new Array<number>(n)
  const focusEndS = new Array<number>(n)
  let cursorS = -cfg.focusBackM
  for (let i = 0; i < n; i++) {
    const sLook = sLookArr[i]
    const desired = sLook - cfg.focusBackM
    let start = Math.max(desired, cursorS)
    if (start > sLook - 2) start = Math.max(cursorS, sLook - 2)
    const end = Math.min(start + cfg.focusCrawlM, Math.max(start, sLook - 2))
    focusStartS[i] = start
    focusEndS[i] = Math.max(start, end)
    cursorS = focusEndS[i]
  }

  const beats: OverviewCineBeat[] = []
  let t = cfg.introMs
  for (let i = 0; i < n; i++) {
    const st = stations[i]
    const focusStartMs = t
    const focusMs = hero.has(st.id) ? cfg.heroFocusMs : cfg.focusMs
    const focusEndMs = focusStartMs + focusMs
    t = focusEndMs
    let travelEndMs = t
    let travelEndS = focusEndS[i]
    if (i < n - 1) {
      const legM = Math.max(0, focusStartS[i + 1] - focusEndS[i])
      const legMs = Math.max(cfg.travelMinMs, Math.min(cfg.travelMaxMs, (legM / cfg.travelMps) * 1000))
      t += legMs
      travelEndMs = t
      travelEndS = focusStartS[i + 1]
    }
    beats.push({
      index: i,
      order: st.order,
      id: st.id,
      name: st.name,
      chapter: st.chapter,
      type: st.type,
      altitudeM: st.altitudeM,
      s: st.s,
      x: st.x,
      z: st.z,
      tagline: OVERVIEW_CINE_TAGLINES[st.id] ?? '',
      lookAt: lookAtOf(i),
      sLook: sLookArr[i],
      windowStartMs: focusStartMs,
      windowEndMs: travelEndMs,
      focusStartMs,
      focusEndMs,
      midMs: Math.round(focusStartMs + focusMs * 0.5),
      focusStartS: focusStartS[i],
      focusEndS: focusEndS[i],
      travelEndS,
      travelLiftM: i < n - 1 ? OVERVIEW_CINE_TRAVEL_LIFT_M[i] : 0,
    })
  }
  beats[0].windowStartMs = 0 // the intro previews the first station (岱庙)
  for (let i = 0; i < n - 1; i++) beats[i].windowEndMs = beats[i + 1].focusStartMs
  const totalMs = t + cfg.outroMs
  beats[n - 1].windowEndMs = totalMs

  // Transit stats: straight horizontal chords between focus poses vs the route arc they replace.
  let chordTotalM = 0
  let routeTotalM = 0
  let liftApplied = 0
  for (let i = 0; i < n - 1; i++) {
    const a = pathPositionAt(focusEndS[i])
    const b = pathPositionAt(focusStartS[i + 1])
    chordTotalM += Math.hypot(b[0] - a[0], b[2] - a[2])
    routeTotalM += Math.max(0, focusStartS[i + 1] - focusEndS[i])
    if (beats[i].travelLiftM > 0) liftApplied++
  }
  const round1 = (v: number) => Math.round(v * 10) / 10
  const coverageCount = beats.filter((b) => b.windowEndMs > b.windowStartMs && b.focusEndMs > b.focusStartMs).length

  return {
    schemaVersion: OVERVIEW_CINE_SCHEMA,
    totalMs,
    introMs: cfg.introMs,
    outroMs: cfg.outroMs,
    stationCount: n,
    stationIds: beats.map((b) => b.id),
    routeSMax: ROUTE_S_MAX,
    totalDistanceM: Math.round(ROUTE_S_MAX),
    southPose: {
      position: [OVERVIEW_CINE_SOUTH_POSE.position[0], OVERVIEW_CINE_SOUTH_POSE.position[1], OVERVIEW_CINE_SOUTH_POSE.position[2]],
      lookAt: [OVERVIEW_CINE_SOUTH_POSE.lookAt[0], OVERVIEW_CINE_SOUTH_POSE.lookAt[1], OVERVIEW_CINE_SOUTH_POSE.lookAt[2]],
      fovDeg: OVERVIEW_CINE_SOUTH_POSE.fovDeg,
    },
    beats,
    coverageCount,
    transit: {
      mode: 'straight-chord',
      chordTotalM: round1(chordTotalM),
      routeTotalM: round1(routeTotalM),
      cutM: round1(routeTotalM - chordTotalM),
      liftApplied,
    },
  }
}

export const MOUNTAIN_OVERVIEW_CINE: OverviewCinePlan = buildMountainOverviewCine()

/** The current station at time t: the last beat whose focus has begun (intro → station 0). */
export function overviewCineStationIndexAt(plan: OverviewCinePlan, tMs: number): number {
  const t = Math.max(0, Math.min(plan.totalMs, tMs))
  let idx = 0
  for (let i = 0; i < plan.beats.length; i++) {
    if (t >= plan.beats[i].focusStartMs) idx = i
    else break
  }
  return idx
}

export function overviewCinePhaseAt(plan: OverviewCinePlan, tMs: number): { phase: OverviewCinePhase; index: number } {
  const t = Math.max(0, Math.min(plan.totalMs, tMs))
  const i = overviewCineStationIndexAt(plan, t)
  const b = plan.beats[i]
  if (t < plan.introMs) return { phase: 'intro', index: 0 }
  if (t < b.focusEndMs) return { phase: 'focus', index: i }
  if (i < plan.beats.length - 1 && t < plan.beats[i + 1].focusStartMs) return { phase: 'travel', index: i }
  return { phase: 'outro', index: plan.beats.length - 1 }
}

/** Deterministic camera pose at time t: close-up focus poses + straight-chord travel (with clearance lift). */
export function overviewCinePoseAt(plan: OverviewCinePlan, rawT: number): OverviewCinePose {
  const t = Math.max(0, Math.min(plan.totalMs, rawT))
  const beats = plan.beats
  const n = beats.length
  const prog = clamp01(t / plan.totalMs)
  const { phase, index } = overviewCinePhaseAt(plan, t)
  const beat = beats[index]
  let s: number
  let position: Vec3Tuple
  let lookAt: Vec3Tuple
  let fovDeg = OVERVIEW_CINE_TIMING.fovDeg

  if (phase === 'intro') {
    const e = smooth01(t / Math.max(1, plan.introMs))
    position = mix3(plan.southPose.position, pathPositionAt(beats[0].focusStartS), e)
    lookAt = mix3(plan.southPose.lookAt, beats[0].lookAt, e)
    fovDeg = lerp(plan.southPose.fovDeg, OVERVIEW_CINE_TIMING.fovDeg, e)
    s = lerp(INTRO_START_S, beats[0].focusStartS, e)
  } else if (phase === 'focus') {
    const e = smooth01(clamp01((t - beat.focusStartMs) / Math.max(1, beat.focusEndMs - beat.focusStartMs)))
    s = lerp(beat.focusStartS, beat.focusEndS, e)
    position = pathPositionAt(s)
    lookAt = beat.lookAt
  } else if (phase === 'travel') {
    const next = beats[index + 1]
    const tt = clamp01((t - beat.focusEndMs) / Math.max(1, next.focusStartMs - beat.focusEndMs))
    const f = smoother01(tt)
    s = lerp(beat.focusEndS, next.focusStartS, f)
    const a = pathPositionAt(beat.focusEndS)
    const b = pathPositionAt(next.focusStartS)
    // W34b: straight horizontal chord + baked clearance bump — NOT following the winding route.
    const bump = beat.travelLiftM > 0 ? beat.travelLiftM * Math.sqrt(Math.max(0, Math.sin(Math.PI * f))) : 0
    position = [lerp(a[0], b[0], f), lerp(a[1], b[1], f) + bump, lerp(a[2], b[2], f)]
    // Look direction: blend yaw/pitch from the current hero target to the next hero target instead of
    // lerping the look-at POINT — on the long ridge-crossing chords (经石峪→壶天阁) the point lerp passes
    // straight through the camera and snaps the view 82°/16ms. Directional blend keeps it smooth and
    // still lands exactly on beat.lookAt (start) and next.lookAt (end).
    const dA = dirAngles(beat.lookAt[0] - a[0], beat.lookAt[1] - a[1], beat.lookAt[2] - a[2])
    const dB = dirAngles(next.lookAt[0] - b[0], next.lookAt[1] - b[1], next.lookAt[2] - b[2])
    const w = smooth01(tt)
    const yaw = lerpAngle(dA.yaw, dB.yaw, w)
    const pitch = lerp(dA.pitch, dB.pitch, w)
    const dist = lerp(dA.dist, dB.dist, w)
    const cp = Math.cos(pitch)
    lookAt = [position[0] + Math.sin(yaw) * cp * dist, position[1] + Math.sin(pitch) * dist, position[2] + Math.cos(yaw) * cp * dist]
  } else {
    const last = beats[n - 1]
    const tt = clamp01((t - last.focusEndMs) / Math.max(1, plan.totalMs - last.focusEndMs))
    const e = 1 - Math.pow(1 - tt, 3)
    s = lerp(last.focusEndS, ROUTE_S_MAX, e)
    const base = pathPositionAt(s)
    position = [base[0] + 18 * e, base[1] + 26 * e, base[2]]
    const horizon: Vec3Tuple = [last.x + 250, last.altitudeM + 34, last.z - 40]
    const h = smooth01((tt - 0.18) / 0.62)
    lookAt = mix3(last.lookAt, horizon, h)
    fovDeg = lerp(OVERVIEW_CINE_TIMING.fovDeg, 46, h)
  }

  return {
    tMs: t,
    progress: prog,
    phase,
    stationIndex: index,
    stationId: beat.id,
    stationOrder: beat.order,
    stationName: beat.name,
    s,
    position,
    lookAt,
    fovDeg,
    altitudeM: position[1],
    bearingDeg: bearingOf(position, lookAt),
    stationDistanceM: Math.hypot(position[0] - beat.lookAt[0], position[1] - beat.lookAt[1], position[2] - beat.lookAt[2]),
  }
}

export interface OverviewCineStartOptions {
  auto?: boolean
  source?: OverviewCineSource
  atMs?: number
  rate?: number
  now?: number
}

export interface OverviewCinePlaybackSnapshot {
  active: boolean
  paused: boolean
  tMs: number
  totalMs: number
  progress: number
  phase: OverviewCinePhase
  stationIndex: number
  stationId: string
  stationOrder: number
  stationName: string
  s: number
  rate: number
  auto: boolean
  source: OverviewCineSource | null
  skipped: boolean
  startedAt: number | null
  endedAt: number | null
  endReason: OverviewCineEndReason | null
  pose: OverviewCinePose | null
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1
  return Math.max(0.25, Math.min(32, rate))
}

export class MountainOverviewCinePlayback {
  readonly plan: OverviewCinePlan
  private _active = false
  private _paused = false
  private _tMs = 0
  private _rate = 1
  private _auto = false
  private _source: OverviewCineSource | null = null
  private _skipped = false
  private _startedAt: number | null = null
  private _endedAt: number | null = null
  private _endReason: OverviewCineEndReason | null = null
  private _everStarted = false

  constructor(plan: OverviewCinePlan = MOUNTAIN_OVERVIEW_CINE) { this.plan = plan }

  get active(): boolean { return this._active }
  get paused(): boolean { return this._paused }
  get tMs(): number { return this._tMs }
  get rate(): number { return this._rate }
  get everStarted(): boolean { return this._everStarted }

  start(opts: OverviewCineStartOptions = {}): boolean {
    if (this._active) return false
    this._active = true
    this._paused = false
    this._everStarted = true
    this._auto = opts.auto === true
    this._source = opts.source ?? (this._auto ? 'auto' : 'api')
    this._tMs = Math.max(0, Math.min(this.plan.totalMs - 1, opts.atMs ?? 0))
    this._rate = clampRate(opts.rate ?? 1)
    this._skipped = false
    this._startedAt = opts.now ?? Date.now()
    this._endedAt = null
    this._endReason = null
    return true
  }

  tick(dtMs: number, now: number = Date.now()): void {
    if (!this._active || this._paused) return
    this._tMs += Math.max(0, Number.isFinite(dtMs) ? dtMs : 0) * this._rate
    if (this._tMs >= this.plan.totalMs) {
      this._tMs = this.plan.totalMs
      this.finish('completed', now)
    }
  }

  pause(): boolean {
    if (!this._active || this._paused) return false
    this._paused = true
    return true
  }

  resume(): boolean {
    if (!this._active || !this._paused) return false
    this._paused = false
    return true
  }

  togglePause(): boolean {
    if (!this._active) return false
    if (this._paused) this.resume()
    else this.pause()
    return this._paused
  }

  skip(now: number = Date.now()): boolean {
    if (!this._active) return false
    this.finish('skipped', now)
    return true
  }

  exit(now: number = Date.now()): boolean {
    if (!this._active) return false
    this.finish('exited', now)
    return true
  }

  private finish(reason: OverviewCineEndReason, now: number): void {
    this._active = false
    this._paused = false
    this._endReason = reason
    this._skipped = reason === 'skipped'
    this._endedAt = now
  }

  seek(ms: number): boolean {
    if (!this._active) return false
    if (!Number.isFinite(ms)) return false
    this._tMs = Math.max(0, Math.min(this.plan.totalMs - 1, ms))
    return true
  }

  /** Jump to the middle of a station's focus beat (index 0..25 or station id). */
  seekStation(indexOrId: number | string): boolean {
    if (!this._active) return false
    let i = -1
    if (typeof indexOrId === 'number') i = Math.trunc(indexOrId)
    else i = this.plan.beats.findIndex((b) => b.id === indexOrId)
    if (!Number.isFinite(i) || i < 0 || i >= this.plan.beats.length) return false
    const b = this.plan.beats[i]
    this._tMs = Math.max(0, Math.min(this.plan.totalMs - 1, b.midMs))
    return true
  }

  nextStation(): boolean {
    if (!this._active) return false
    const i = overviewCineStationIndexAt(this.plan, this._tMs)
    return i < this.plan.beats.length - 1 ? this.seekStation(i + 1) : false
  }

  prevStation(): boolean {
    if (!this._active) return false
    const i = overviewCineStationIndexAt(this.plan, this._tMs)
    return i > 0 ? this.seekStation(i - 1) : false
  }

  setRate(rate: number): number {
    this._rate = clampRate(rate)
    return this._rate
  }

  pose(): OverviewCinePose | null {
    if (!this._everStarted) return null
    return overviewCinePoseAt(this.plan, this._tMs)
  }

  snapshot(): OverviewCinePlaybackSnapshot {
    const pose = this.pose()
    const stationIndex = pose ? pose.stationIndex : 0
    const beat = this.plan.beats[stationIndex]
    return {
      active: this._active,
      paused: this._paused,
      tMs: Math.round(this._tMs),
      totalMs: this.plan.totalMs,
      progress: this.plan.totalMs > 0 ? Math.min(1, this._tMs / this.plan.totalMs) : 0,
      phase: pose ? pose.phase : 'intro',
      stationIndex,
      stationId: beat?.id ?? '',
      stationOrder: beat?.order ?? 0,
      stationName: beat?.name ?? '',
      s: pose ? Math.round(pose.s * 10) / 10 : 0,
      rate: this._rate,
      auto: this._auto,
      source: this._source,
      skipped: this._skipped,
      startedAt: this._startedAt,
      endedAt: this._endedAt,
      endReason: this._endReason,
      pose,
    }
  }
}