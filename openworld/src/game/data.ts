export type Vec3 = [number, number, number]

export interface StreetCollider {
  id: string
  kind: string
  center: Vec3
  halfExtents: Vec3
  yawRad: number
}

export interface StreetColliderData {
  lane: {
    halfWidthM: number
    widthM: number
    fromS: number
    toS: number
    sampleStepM: number
    /** [s, x, y, z, tx, tz] */
    points: number[][]
  }
  openings: { id: string; name?: string; sCenter: number; clearanceS?: [number, number]; portalWidthM?: number }[]
  counts: Record<string, number>
  validation?: Record<string, unknown>
  colliders: StreetCollider[]
}

export interface CorridorProfile {
  lengthM: number
  stepM: number
  rows: number
  arrays: {
    s: number[]
    x: number[]
    y: number[]
    z: number[]
    tx: number[]
    tz: number[]
    stepIdx: number[]
    zoneIdx: number[]
    riser: number[]
  }
  lats: number[]
  crossSectionDy: number[]
  stairSections: { id: string; name: string; fromM: number; toM: number; steps: number }[]
}

export interface CorridorChunk {
  index: number
  id: string
  glb: string
  fromM: number
  toM: number
  rows: number
  verts: number
  tris: number
  bytes: number
  bounds: { min: Vec3; max: Vec3 }
}

export interface CorridorManifest {
  lengthM: number
  chunks: CorridorChunk[]
  counts: { chunks: number; rows: number; verts: number; tris: number; glbBytes: number }
}

export interface LaneSample {
  index: number
  s: number
  x: number
  y: number
  z: number
  tx: number
  tz: number
  lateral: number
}

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return (await response.json()) as T
}

/** Interpolate a lane row at s from [s,x,y,z,tx,tz] points. Tangents are re-normalised. */
export function streetAtS(data: StreetColliderData, s: number) {
  const pts = data.lane.points
  let i = 0
  while (i < pts.length - 2 && pts[i + 1][0] < s) i++
  const a = pts[i]
  const b = pts[Math.min(i + 1, pts.length - 1)]
  const span = Math.max(1e-6, b[0] - a[0])
  const t = Math.max(0, Math.min(1, (s - a[0]) / span))
  const x = a[1] + (b[1] - a[1]) * t
  const y = a[2] + (b[2] - a[2]) * t
  const z = a[3] + (b[3] - a[3]) * t
  let tx = a[4] + (b[4] - a[4]) * t
  let tz = a[5] + (b[5] - a[5]) * t
  const len = Math.hypot(tx, tz) || 1
  tx /= len
  tz /= len
  return { s, x, y, z, tx, tz }
}

/** Nearest lane row in XZ; works only for the small 245-row street lane. */
export function nearestStreetRow(data: StreetColliderData, x: number, z: number): LaneSample {
  const pts = data.lane.points
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][1] - x
    const dz = pts[i][3] - z
    const d = dx * dx + dz * dz
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  const p = pts[best]
  // Signed lateral: + is right of the up-slope tangent.
  const lateral = (x - p[1]) * -p[5] + (z - p[3]) * p[4]
  return { index: best, s: p[0], x: p[1], y: p[2], z: p[3], tx: p[4], tz: p[5], lateral }
}

/** Nearest corridor row using its 1 m (or step-row) centerline. Coarse stride then refine. */
export function nearestCorridorRow(profile: CorridorProfile, x: number, z: number, aroundS?: number) {
  const a = profile.arrays
  let lo = 0
  let hi = a.s.length - 1
  if (aroundS != null) {
    let l = 0
    let r = a.s.length - 1
    while (l < r) {
      const m = (l + r) >> 1
      if (a.s[m] < aroundS - 0.5) l = m + 1
      else r = m
    }
    lo = l
    // Keep the hint window very narrow: folded legs can be tens of s apart in
    // parameter but only metres apart in xz. Even a 60-row window let the
    // walker slide onto another leg around 3860. Normal tick progress is
    // ~0.04 m, so 12 m behind / 20 m ahead is already generous.
    // Window is in *metres of s*, not rows: stairs have 2 rows per 0.3–0.5 m
    // step, so a 20-row window ended before the current s and stalled at 8254.
    hi = Math.min(a.s.length - 1, corridorRowAtS(profile, aroundS + 2))
  }
  const stride = hi - lo > 400 ? 6 : 1
  let best = lo
  let bestD = Infinity
  for (let i = lo; i <= hi; i += stride) {
    const dx = a.x[i] - x
    const dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  const start = Math.max(lo, best - stride)
  const end = Math.min(hi, best + stride)
  for (let i = start; i <= end; i++) {
    const dx = a.x[i] - x
    const dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  const lateral = (x - a.x[best]) * -a.tz[best] + (z - a.z[best]) * a.tx[best]
  return { index: best, s: a.s[best], x: a.x[best], y: a.y[best], z: a.z[best], tx: a.tx[best], tz: a.tz[best], lateral }
}

export function corridorRowAtS(profile: CorridorProfile, s: number): number {
  const a = profile.arrays
  let lo = 0
  let hi = a.s.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (a.s[mid] < s) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function corridorAtS(profile: CorridorProfile, s: number) {
  const i = corridorRowAtS(profile, s)
  const a = profile.arrays
  return { index: i, s: a.s[i], x: a.x[i], y: a.y[i], z: a.z[i], tx: a.tx[i], tz: a.tz[i] }
}
