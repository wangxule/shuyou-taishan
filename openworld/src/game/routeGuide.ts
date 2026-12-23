import type { CorridorProfile, StreetColliderData, Vec3 } from './data'
import { nearestStreetRow, streetAtS, nearestCorridorRow, corridorAtS } from './data'

export interface RouteSample {
  s: number
  x: number
  y: number
  z: number
  tx: number
  tz: number
  lateral?: number
}

export interface RouteGuide {
  sMin: number
  sMax: number
  length: number
  atS(s: number): RouteSample
  nearest(x: number, z: number, hintS?: number | null): RouteSample & { lateral: number }
  /** Yaw for a camera whose forward is (sin(yaw), 0, cos(yaw)). */
  yawTo(sample: RouteSample): number
}

export function createStreetGuide(data: StreetColliderData): RouteGuide {
  return {
    sMin: data.lane.fromS,
    sMax: data.lane.toS,
    length: data.lane.toS - data.lane.fromS,
    atS(s: number) {
      return streetAtS(data, Math.max(data.lane.fromS, Math.min(data.lane.toS, s)))
    },
    nearest(x: number, z: number, hintS?: number | null) {
      if (hintS == null) return nearestStreetRow(data, x, z)
      const pts = data.lane.points
      const lo = Math.max(0, Math.floor(hintS - data.lane.fromS) - 4)
      const hi = Math.min(pts.length - 1, Math.ceil(hintS - data.lane.fromS) + 12)
      let best = -1
      let bestD = Infinity
      for (let i = lo; i <= hi; i++) {
        const dx = pts[i][1] - x
        const dz = pts[i][3] - z
        const d = dx * dx + dz * dz
        if (d < bestD) { bestD = d; best = i }
      }
      // If a caller teleports far away, the local progress window is meaningless.
      if (best < 0 || bestD > 36) return nearestStreetRow(data, x, z)
      const p = pts[best]
      const lateral = (x - p[1]) * -p[5] + (z - p[3]) * p[4]
      return { index: best, s: p[0], x: p[1], y: p[2], z: p[3], tx: p[4], tz: p[5], lateral }
    },
    yawTo(sample: RouteSample) {
      return Math.atan2(sample.tx, sample.tz)
    },
  }
}

/** @param sMin/sMax optional route slice; clamps atS/guide.sMax to the route's own s range (default full profile). */
export function createCorridorGuide(profile: CorridorProfile, sMin = 0, sMax = profile.lengthM): RouteGuide {
  const clamp = (s: number) => Math.max(sMin, Math.min(sMax, s))
  return {
    sMin,
    sMax,
    length: sMax - sMin,
    atS(s: number) {
      const p = corridorAtS(profile, clamp(s))
      return { s: p.s, x: p.x, y: p.y, z: p.z, tx: p.tx, tz: p.tz }
    },
    nearest(x: number, z: number, hintS?: number | null) {
      return nearestCorridorRow(profile, x, z, hintS ?? undefined)
    },
    yawTo(sample: RouteSample) {
      return Math.atan2(sample.tx, sample.tz)
    },
  }
}
