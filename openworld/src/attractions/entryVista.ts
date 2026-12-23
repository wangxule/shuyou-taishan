/**
 * Panorama entry vista (task-110) — pure data + helpers for the "岱庙正阳门外" start.
 *
 * The full route's initial spawn no longer starts inside the courtyard (guide s=0 at
 * 26.56,-4.30). It starts on the 岱庙 axis south of 岱庙坊, 48 m in front of the
 * 正阳门中券门, facing north at the gate + the 泰山 skyline.
 *
 * No historical station s value is changed: the spawn sits off the guide (nearest
 * guide point -> s=0); the canonical arc-length axis is untouched.
 *
 * Data: world-src/panorama/entry-vista.json (built by scripts/build-entry-vista.mjs).
 */

import entryVistaRaw from '../../world-src/panorama/entry-vista.json' with { type: 'json' }
import { MAP_STATIONS } from '../ui/mapData.ts'

export interface EntryVistaWgs84 { lat: number; lon: number }

export interface EntryVistaGate {
  id: string
  name: string
  local: [number, number, number]
  world: [number, number]
  wgs84: EntryVistaWgs84
  southFaceWorldZ: number
  source: string
}

export interface EntryVistaSpawn {
  x: number
  y: number
  z: number
  yawRad: number
  yawDeg: number
  pitchRad: number
  bearingDeg: number
  wgs84: EntryVistaWgs84
  description: string
}

export interface EntryVistaShot {
  id: string
  name: string
  position: [number, number, number]
  lookAt: [number, number, number]
  fovDeg: number | null
  source: string
  note?: string
}

export interface EntryVistaStation {
  id: string
  order: number
  name: string
  s: number
  altitudeM: number
}

export interface EntryVistaDef {
  schemaVersion: string
  generatedAt: string
  generatedBy: string
  id: string
  stationId: string
  name: string
  subtitle: string
  gate: EntryVistaGate
  spawn: EntryVistaSpawn
  distances: {
    spawnToGateCentreM: number
    spawnToGateSouthFaceM: number
    spawnToDaimiaoFangM: number
    spawnToStationS0M: number
    note: string
  }
  shots: { establishing: EntryVistaShot; ground: EntryVistaShot }
  routeLine: { stepM: number; points: number[][]; liftM: number; unit: string; note: string }
  stations: EntryVistaStation[]
  sources: Array<{ id: string; claim: string; path?: string; url?: string }>
  notes: string[]
}

export const ENTRY_VISTA = entryVistaRaw as unknown as EntryVistaDef

/** Timing for the opening sequence: establishing shot holds until the user confirms. */
export const ENTRY_VISTA_HANDOFF_MS = 900
/** Camera fly-down easing duration of the establishing shot after the start click (gentle push-in). */
export const ENTRY_VISTA_DRIFT_MS = 6500

/** Compass labels matching the app HUD (clockwise from north). */
export const ENTRY_VISTA_CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const

export type EntryVistaPhase = 'off' | 'establishing' | 'handoff' | 'overview'

/** Spawn pose in world coordinates (feet + yaw/pitch radians). */
export function entryVistaSpawnPose(): { x: number; y: number; z: number; yaw: number; pitch: number } {
  const s = ENTRY_VISTA.spawn
  return { x: s.x, y: s.y, z: s.z, yaw: s.yawRad, pitch: s.pitchRad }
}

/** App compass convention: yaw=0 faces +Z (south), yaw=PI faces -Z (north); bearing is clockwise from north. */
export function bearingDegFromYaw(yawRad: number): number {
  const yawDeg = (((yawRad * 180) / Math.PI) % 360 + 360) % 360
  return (180 - yawDeg + 360) % 360
}

export function compassLabelForBearing(bearingDeg: number): string {
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8
  return ENTRY_VISTA_CARDINALS[idx]
}

/**
 * The entry vista is the default full-route start. Disable for QA/debug with ?vista=0
 * (or ?vista=off / ?entryVista=0) — the old in-courtyard spawn is then used again.
 */
export function entryVistaEnabledFor(zoneId: string, search = ''): boolean {
  if (zoneId !== 'full') return false
  let q: URLSearchParams
  try { q = new URLSearchParams(search) } catch { return true }
  const off = (q.get('vista') ?? q.get('entryVista') ?? q.get('entryvista') ?? '').trim().toLowerCase()
  if (off === '0' || off === 'off' || off === 'false' || off === 'no') return false
  return true
}

/** True for phases where the app camera is owned by the entry vista (capsule frozen). */
export function entryVistaOwnsCamera(phase: EntryVistaPhase): boolean {
  return phase === 'establishing' || phase === 'handoff' || phase === 'overview'
}

/** The establishing pose used by the app camera (degree -> radian fov). */
export function entryVistaEstablishingPose(): { position: [number, number, number]; lookAt: [number, number, number]; fovRad: number } {
  const shot = ENTRY_VISTA.shots.establishing
  return { position: shot.position, lookAt: shot.lookAt, fovRad: ((shot.fovDeg ?? 45) * Math.PI) / 180 }
}

// ---------------------------------------------------------------------------
// Route overview geometry (pure; used by both the SVG panel and its unit test)
// ---------------------------------------------------------------------------

export interface EntryVistaOverview {
  totalM: number
  stationCount: number
  startAltitudeM: number
  endAltitudeM: number
  gainM: number
  routePointCount: number
  /** viewBox-space plan path (x -> right, z -> up: north is up). */
  planPath: string
  /** viewBox-space elevation profile path. */
  elevationPath: string
  elevationArea: string
  /** station dots in viewBox coordinates for plan + elevation. */
  stationDots: Array<{ id: string; order: number; name: string; s: number; altitudeM: number; chapter: string; planX: number; planY: number; elevX: number; elevY: number }>
}

/**
 * Build the full-route overview (plan + elevation) in a viewBox of W x H.
 * plan is 0..1 normalised into [pad, W-pad] x [pad, planH-pad]; elevation uses the same x axis.
 */
export function buildEntryVistaOverview(opts: { width?: number; height?: number; pad?: number; planHeight?: number } = {}): EntryVistaOverview {
  const W = opts.width ?? 420
  const H = opts.height ?? 330
  const pad = opts.pad ?? 18
  const planH = opts.planHeight ?? 150
  const pts = ENTRY_VISTA.routeLine.points
  const stations = ENTRY_VISTA.stations
  const sMax = stations[stations.length - 1]?.s ?? 0

  // ---- plan view (x east -> right; z south -> down, so north is up) ----
  let xMin = Infinity, xMax = -Infinity, zMin = Infinity, zMax = -Infinity
  for (const p of pts) { if (p[0] < xMin) xMin = p[0]; if (p[0] > xMax) xMax = p[0]; if (p[2] < zMin) zMin = p[2]; if (p[2] > zMax) zMax = p[2] }
  const spanX = Math.max(1, xMax - xMin), spanZ = Math.max(1, zMax - zMin)
  const scale = Math.min((W - pad * 2) / spanX, (planH - pad * 2) / spanZ)
  const planX = (x: number) => +(pad + (x - xMin) * scale + ((W - pad * 2) - spanX * scale) / 2).toFixed(1)
  const planY = (z: number) => +(pad + (z - zMin) * scale + ((planH - pad * 2) - spanZ * scale) / 2).toFixed(1)

  // ---- elevation profile ----
  const elevTop = planH + 52
  const elevBottom = H - 26
  const altMin = 140, altMax = 1560
  const elevX = (s: number) => +(pad + (s / sMax) * (W - pad * 2)).toFixed(1)
  const elevY = (y: number) => +(elevBottom - ((y - altMin) / (altMax - altMin)) * (elevBottom - elevTop)).toFixed(1)

  const planPath = pts.map((p, i) => (i === 0 ? 'M' : 'L') + planX(p[0]) + ' ' + planY(p[2])).join(' ')
  // elevation x from route sample s = index*stepM (uniform by construction; last point at sMax)
  const last = pts[pts.length - 1]
  const elevPts = pts.map((p, i) => {
    const s = i === pts.length - 1 ? sMax : Math.min(sMax, i * ENTRY_VISTA.routeLine.stepM)
    return [elevX(s), elevY(p[1])] as [number, number]
  })
  const elevationPath = elevPts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0] + ' ' + p[1]).join(' ')
  const elevationArea = elevationPath + ' L' + elevPts[elevPts.length - 1][0] + ' ' + elevBottom + ' L' + elevPts[0][0] + ' ' + elevBottom + ' Z'

  const stationDots = stations.map((st, idx) => {
    const i = Math.min(pts.length - 1, Math.max(0, Math.round(st.s / ENTRY_VISTA.routeLine.stepM)))
    const p = pts[i]
    return { id: st.id, order: st.order, name: st.name, s: st.s, altitudeM: st.altitudeM, chapter: MAP_STATIONS[idx]?.chapter ?? '', planX: planX(p[0]), planY: planY(p[2]), elevX: elevX(st.s), elevY: elevY(p[1]) }
  })

  return {
    totalM: Math.round(sMax),
    stationCount: stations.length,
    startAltitudeM: Math.round(pts[0]?.[1] ?? 154),
    endAltitudeM: Math.round(last?.[1] ?? 1534),
    gainM: Math.round((last?.[1] ?? 1534) - (pts[0]?.[1] ?? 154)),
    routePointCount: pts.length,
    planPath,
    elevationPath,
    elevationArea,
    stationDots,
  }
}

/** Key milestone labels for the overview (order -> label). */
export const ENTRY_VISTA_MILESTONES: Array<{ id: string; label: string }> = [
  { id: 'daimiao', label: '岱庙 · 起点 154 m' },
  { id: 'zhongtianmen', label: '中天门 843 m' },
  { id: 'nantianmen', label: '南天门 1416 m' },
  { id: 'yuhuangding', label: '玉皇顶 1532.7 m' },
  { id: 'riguanfeng', label: '日观峰 1534 m' },
]

/** Cross-check that the data file's station list mirrors the canonical mapData projection. */
export function entryVistaStationsMatchMapData(): boolean {
  if (ENTRY_VISTA.stations.length !== MAP_STATIONS.length) return false
  return ENTRY_VISTA.stations.every((st, i) => {
    const m = MAP_STATIONS[i]
    return st.id === m.id && st.order === m.order && st.name === m.name && Math.abs(st.s - m.s) < 0.11 && Math.abs(st.altitudeM - m.altitudeM) < 0.01
  })
}
