/**
 * B2 collider QA — shared pure math (no Babylon, no DOM).
 *
 * Contract references: docs/plans/B2-collision-contract.md §9.0 (groundY primitive),
 * §9.2 (Q-04 sampling grid), §9.3 (Q-05 clearance band).
 *
 * Imported by BOTH:
 *   - scripts/b2-collider-qa.mjs (Node static QA; Node 24 strips types on import of .ts)
 *   - src/qa/b2ColliderFixture.ts (browser Havok fixture, which uses it to place rays)
 *
 * This is a deliberate second implementation of groundY (the bake has its own
 * `rampGroundY` / `computeQ04Audit`); the QA script must not simply echo the bake's
 * own self-check. Both are the contract formula, and the two agree (see B2-qa-status).
 */

export const Q04_STEP_M = 0.25
export const Q04_LAMBDAS: readonly number[] = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]
/** Coverage / endpoint tolerance (same 1e-9 convention as the validator's sameValue). */
export const COVERAGE_TOL = 1e-9

export const SEAM_Y_TOL_M = 0.01
export const CLEARANCE_MIN_M = 2.0
export const CLEAR_TOL_M = 0.02
export const WALK_BAND_HALF_M = 0.75
export const PLAYER_RADIUS_M = 0.32
export const PLAYER_HEIGHT_M = 1.72
export const MAX_STEP_HEIGHT_M = 0.26
export const STEP_RISE_MAX_M = 0.2
export const STEP_RUN_MIN_M = 0.3
export const MAX_SLOPE_DEG = 50
export const PORTAL_MIN_WIDTH_M = 1.5
export const PORTAL_MIN_HEIGHT_M = 2.0
export const PORTAL_TOL_M = 0.05
export const PORTAL_ENVELOPE_INSET_M = 0.02
export const RAMP_VISUAL_MAX_M = 0.2

/** Minimal structural shapes (kept loose so docs parsed from JSON work without casts). */
export interface RampShapeLike {
  type: 'ramp'
  rows: { s: number[]; x: number[]; y: number[]; z: number[]; tx: number[]; tz: number[] }
  lats: number[]
  dys: number[]
}
export interface ProxyLike {
  id?: string
  semantic?: string
  kind?: string
  shape?: { type?: string }
}
export interface DocLike {
  cellId?: string
  s?: [number, number]
  proxies?: ProxyLike[]
}

export interface GroundRamp {
  cellId: string
  proxyId: string
  shape: RampShapeLike
  sMin: number
  sMax: number
  latMin: number
  latMax: number
}

export interface GroundHit {
  /** y of the first covering ramp (contract groundY). */
  y: number
  /** world sample point P.x from the same covering ramp. */
  x: number
  /** world sample point P.z from the same covering ramp. */
  z: number
  cellId: string
  proxyId: string
  /** y of every ramp covering (s, lambda). */
  yAll: number[]
  /** max - min over yAll (0 when a single ramp covers). */
  spreadY: number
}

/** Collect the semantic:'ground' ramps of one document (order preserved). */
export function collectGroundRamps(doc: DocLike, cellId: string): GroundRamp[] {
  const out: GroundRamp[] = []
  const proxies = Array.isArray(doc.proxies) ? doc.proxies : []
  for (const p of proxies) {
    if (!p || p.semantic !== 'ground' || !p.shape || p.shape.type !== 'ramp') continue
    const shape = p.shape as RampShapeLike
    const n = shape.rows.s.length
    out.push({
      cellId,
      proxyId: String(p.id ?? cellId + ':ramp'),
      shape,
      sMin: shape.rows.s[0],
      sMax: shape.rows.s[n - 1],
      latMin: shape.lats[0],
      latMax: shape.lats[shape.lats.length - 1],
    })
  }
  return out
}

function lowerBoundS(sArr: number[], s: number): number {
  let lo = 0
  let hi = sArr.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sArr[mid] < s) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * Contract §9.0 groundY for one ramp. Returns null when (s, lambda) is not covered.
 * The caller must have validated the ramp rows (strictly increasing s, equal lengths, ...).
 */
export function groundYOnRamp(ramp: GroundRamp, s: number, lambda: number): { y: number; x: number; z: number } | null {
  const { shape } = ramp
  const R = shape.rows
  const n = R.s.length
  if (s < R.s[0] - COVERAGE_TOL || s > R.s[n - 1] + COVERAGE_TOL) return null
  if (lambda < ramp.latMin - 1e-12 || lambda > ramp.latMax + 1e-12) return null
  const i = Math.min(n - 2, Math.max(0, lowerBoundS(R.s, s) - (lowerBoundS(R.s, s) > 0 ? 1 : 0)))
  const denom = R.s[i + 1] - R.s[i]
  const t = denom > 0 ? Math.min(1, Math.max(0, (s - R.s[i]) / denom)) : 0
  const cy = R.y[i] + (R.y[i + 1] - R.y[i]) * t
  const cx = R.x[i] + (R.x[i + 1] - R.x[i]) * t
  const cz = R.z[i] + (R.z[i + 1] - R.z[i]) * t
  let tx = R.tx[i] + (R.tx[i + 1] - R.tx[i]) * t
  let tz = R.tz[i] + (R.tz[i + 1] - R.tz[i]) * t
  const h = Math.hypot(tx, tz)
  if (!(h > 0)) return null
  tx /= h
  tz /= h
  const nx = -tz
  const nz = tx
  const lats = shape.lats
  const dys = shape.dys
  let j = 0
  while (j < lats.length - 2 && lambda > lats[j + 1]) j += 1
  const ld = lats[j + 1] - lats[j]
  const u = ld > 0 ? Math.min(1, Math.max(0, (lambda - lats[j]) / ld)) : 0
  const y = cy + dys[j] + (dys[j + 1] - dys[j]) * u
  return { y, x: cx + lambda * nx, z: cz + lambda * nz }
}

/**
 * Contract groundY across a set of ground ramps (e.g. all ground ramps of a route).
 * Returns null if no ramp covers (s, lambda); also reports the y spread across all covering
 * ramps so callers can enforce "multiple ramps over the same (s,lambda) agree within 0.01 m".
 */
export function groundYAt(grounds: GroundRamp[], s: number, lambda: number): GroundHit | null {
  let first: { y: number; x: number; z: number; cellId: string; proxyId: string } | null = null
  const ys: number[] = []
  for (const g of grounds) {
    const hit = groundYOnRamp(g, s, lambda)
    if (!hit) continue
    ys.push(hit.y)
    if (!first) first = { ...hit, cellId: g.cellId, proxyId: g.proxyId }
  }
  if (!first) return null
  let mn = Infinity
  let mx = -Infinity
  for (const v of ys) { if (v < mn) mn = v; if (v > mx) mx = v }
  return { ...first, yAll: ys, spreadY: mx - mn }
}

/** Round to 9 decimals — same as the bake's round9 helper (for s-grid construction only). */
export function round9(x: number): number {
  return Math.round(x * 1e9) / 1e9
}

/** s-grid for a [lo, hi] window at 0.25 m (always includes both ends). */
export function gridS(lo: number, hi: number, step = Q04_STEP_M): number[] {
  const out: number[] = []
  for (let k = 0; ; k++) {
    const s = round9(lo + k * step)
    if (s > hi + 1e-9) break
    out.push(s)
    if (s >= hi - 1e-12) return out
  }
  out.push(round9(hi))
  return out
}

/** Linear interpolation of the centreline y at s for one ramp (rows.y only; no crown dys). */
export function rampCenterlineY(ramp: GroundRamp, s: number): number | null {
  const R = ramp.shape.rows
  const n = R.s.length
  if (s < R.s[0] - COVERAGE_TOL || s > R.s[n - 1] + COVERAGE_TOL) return null
  const lb = lowerBoundS(R.s, s)
  let i = lb
  if (i >= n - 1) i = n - 2
  if (i > 0 && R.s[i] > s + 1e-12) i -= 1
  const denom = R.s[i + 1] - R.s[i]
  const t = denom > 0 ? Math.min(1, Math.max(0, (s - R.s[i]) / denom)) : 0
  return R.y[i] + (R.y[i + 1] - R.y[i]) * t
}
