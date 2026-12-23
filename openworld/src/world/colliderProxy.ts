/**
 * ColliderProxy v1 — world.v2 per-cell collision layer contract: types, parse helpers,
 * dependency-free structural / cross-field / geometry validation.
 *
 * Contract: docs/plans/B2-collision-contract.md
 * Schema:   world-src/schema/collider-proxy-v1.schema.json
 *
 * This module is browser-safe (no Node imports). scripts/validate-collider-proxy.mjs adds
 * file I/O, byte/sha256 binding, world.v2 ledger checks and the Q-01 Ajv 2020-12 JSON Schema
 * check on top of it.
 *
 * Covered here:
 *   - Q-01-equivalent structural validation (every constraint of the JSON Schema, no Ajv)
 *   - §4.7 cross-field + geometry rules: equal-length ramp columns, strict s, tangent unit
 *     tolerance, riser-row rejection, convex hull volume, trimesh indices / area / duplicates /
 *     triangle budgets, id uniqueness, portal references
 *   - optional Q-03 provenance checks when a sources / decisions ledger is supplied
 *   - static QA thresholds via validateColliderProxyQa (Q-06 portal W/H, Q-07e stair-ramp
 *     station spacing/|Δy| with boundary-station exemption, Q-07f all-ground-ramp slope,
 *     Q-04 overlap floor, Q-10 trimesh notice)
 *
 * Not covered here (need sampling / Havok): Q-04 coverage, Q-05 clearance raycast, Q-06
 * measured clearance, Q-07a-d/g/h visual-profile checks, Q-08/Q-09 physics tests.
 */

// ---------------------------------------------------------------------------
// 1. Frozen constants (contract §5.2 / §9.0)
// ---------------------------------------------------------------------------

export const COLLIDER_PROXY_SCHEMA_VERSION = 'collider-proxy-v1'
export const COLLIDER_PROXY_UNITS = 'm'

/** World layer membership bits — proxy.layer must equal the semantic's canonical bit. */
export const LAYER = { ground: 0x0001, solid: 0x0002, rail: 0x0004, door: 0x0008, water: 0x0010, trigger: 0x0020 } as const
export type ColliderSemantic = keyof typeof LAYER
export const COLLIDER_SEMANTICS: readonly ColliderSemantic[] = ['ground', 'solid', 'rail', 'door', 'water', 'trigger']

/** Consumer / contact channel memberships (contract §5.2). */
export const CONTACT = { player: 0x0100, npc: 0x0200, camera: 0x0400, probe: 0x0800 } as const
export const RAY_MASK = 0x000f
export const SENSOR_MASK = 0x0030
export const SOLID_MASK = 0x000e
/** proxy.mask for ground|solid|rail|door (0xF00). */
export const BLOCKING_MASK = 0x0f00
/** proxy.mask for water|trigger (0x300). */
export const SENSOR_CONTACT_MASK = 0x0300

export const SEMANTIC_LAYER: Readonly<Record<ColliderSemantic, number>> = {
  ground: LAYER.ground,
  solid: LAYER.solid,
  rail: LAYER.rail,
  door: LAYER.door,
  water: LAYER.water,
  trigger: LAYER.trigger,
}

export const SEMANTIC_MASK: Readonly<Record<ColliderSemantic, number>> = {
  ground: BLOCKING_MASK,
  solid: BLOCKING_MASK,
  rail: BLOCKING_MASK,
  door: BLOCKING_MASK,
  water: SENSOR_CONTACT_MASK,
  trigger: SENSOR_CONTACT_MASK,
}

// §4.7 geometry limits / §9.0 QA thresholds (frozen by the contract).
export const CONVEX_MIN_VOLUME_M3 = 1e-4
export const TRIMESH_MIN_TRIANGLE_AREA_M2 = 1e-6
export const TRIMESH_MAX_TRIANGLES_PER_PROXY = 2048
export const TRIMESH_MAX_TRIANGLES_PER_CELL = 4096
export const RAMP_MIN_ROWS = 2
export const RAMP_MAX_ROWS = 1024
export const RAMP_MIN_LATS = 2
export const RAMP_MAX_LATS = 16
export const RAMP_MAX_STEP_M = 5
export const RAMP_MAX_LAT_M = 30
export const RAMP_MAX_DY_M = 5
export const RAMP_TANGENT_TOLERANCE = 0.01
export const RAMP_RISER_MAX_DS_M = 0.05
export const RAMP_RISER_MAX_DY_M = 0.05
export const PORTAL_MIN_WIDTH_M = 1.5
export const PORTAL_MIN_HEIGHT_M = 2.0
export const MAX_SLOPE_DEG = 50
export const MIN_OVERLAP_M = 0.5
/** Ground-ramp proxy `kind` that Q-07e applies to (B2-adoption-plan F-04). */
export const STAIR_RAMP_KIND = 'stair-ramp'

// ---------------------------------------------------------------------------
// 2. Document types
// ---------------------------------------------------------------------------

export type Vec3 = [number, number, number]

export interface BoxShape {
  type: 'box'
  center: Vec3
  halfExtents: Vec3
  yawRad: number
}

export interface CylinderShape {
  type: 'cylinder'
  center: Vec3
  radius: number
  height: number
}

export interface CapsuleShape {
  type: 'capsule'
  a: Vec3
  b: Vec3
  radius: number
}

export interface ConvexShape {
  type: 'convex'
  points: Vec3[]
}

export interface RampRows {
  s: number[]
  x: number[]
  y: number[]
  z: number[]
  tx: number[]
  tz: number[]
}

export interface RampShape {
  type: 'ramp'
  rows: RampRows
  lats: number[]
  dys: number[]
}

export interface TrimeshShape {
  type: 'trimesh'
  vertices: Vec3[]
  indices: Array<[number, number, number]>
}

export type ColliderShape = BoxShape | CylinderShape | CapsuleShape | ConvexShape | RampShape | TrimeshShape
export type ColliderShapeType = ColliderShape['type']
export type ColliderConfidence = 'measured' | 'designed' | 'estimated'

export interface SourceRef {
  sourceId: string
  confidence: ColliderConfidence
  license: string
  decisionIds?: string[]
  pointer?: string
  note?: string
}

export interface ColliderProxy {
  id: string
  kind?: string
  semantic: ColliderSemantic
  layer: number
  mask: number
  shape: ColliderShape
  sourceRef: SourceRef
  portalId?: string
  featureId?: string
  groupId?: string
  notes?: string
}

export interface ColliderPortal {
  id: string
  name?: string
  s: number
  sRange: [number, number]
  clearWidthM: number
  clearHeightM: number
  center: Vec3
  yawRad?: number
  passable: boolean
  featureId?: string
  sourceRef: SourceRef
  notes?: string
}

export interface ColliderProxyDocument {
  schemaVersion: 'collider-proxy-v1'
  cellId: string
  routeId: string
  s: [number, number]
  units: 'm'
  overlapM: number
  generator?: string
  notes?: string[]
  portals: ColliderPortal[]
  proxies: ColliderProxy[]
}

// ---------------------------------------------------------------------------
// 3. Validation result types
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  /** Stable machine-readable code (e.g. 'missing_required', 'ramp_riser_row'). */
  code: string
  /** JSON-Pointer-like location inside the document ('' = document root). */
  path: string
  message: string
}

export interface ValidationResult {
  ok: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

export interface ColliderProxySourceEntry {
  id: string
  confidence: string
  license: string
}

export interface ColliderProxyValidationOptions {
  /** world.v2.sources[] (array or id-keyed map). Enables Q-03 sourceId / confidence / license checks. */
  sources?: readonly ColliderProxySourceEntry[] | Readonly<Record<string, ColliderProxySourceEntry>>
  /** world.v2.decisions[].id + world-src/decisions/*.json ids. Enables decisionIds resolution. */
  decisions?: readonly string[] | ReadonlySet<string> | Readonly<Record<string, unknown>>
  /** Optional RFC 6901 pointer existence resolver. Return false to report source_pointer_unresolved. */
  resolvePointer?: (sourceId: string, pointer: string) => boolean
}

export interface ColliderProxyQaOptions extends ColliderProxyValidationOptions {
  portalMinWidthM?: number
  portalMinHeightM?: number
  maxSlopeDeg?: number
  minOverlapM?: number
  /** When true a non-empty trimesh set is an error (initial B2 migration should contain 0). */
  requireZeroTrimesh?: boolean
  /**
   * Proxy `kind` that Q-07e treats as a stair ramp (default 'stair-ramp'). Q-07e's station
   * spacing / |Δy| checks apply ONLY to ground ramps with this kind; Q-07f slope stays global.
   */
  stairRampKind?: string
  /**
   * Q-07e boundary exemption (B2-adoption-plan F-05 / D-03): the first and last station of a
   * stair ramp are its coverage-window boundary stations (sLo / sHi; they may be linearly
   * interpolated and not source profile rows), so pairs touching them are exempt from the
   * Q-07e Δs > 0.05 and |Δy| <= 0.30 checks. Structural ramp_riser_row and Q-07f slope still
   * cover every pair. Default true; set false to apply Q-07e literally to all pairs.
   */
  exemptStairBoundaryStations?: boolean
}

export class ColliderProxyValidationError extends Error {
  errors: ValidationIssue[]

  constructor(errors: ValidationIssue[]) {
    super(
      'invalid collider-proxy document: ' + errors.length + ' error(s)'
      + (errors[0] ? ' — ' + (errors[0].path || '/') + ' ' + errors[0].code + ': ' + errors[0].message : ''),
    )
    this.name = 'ColliderProxyValidationError'
    this.errors = errors
  }
}

// ---------------------------------------------------------------------------
// 4. Geometry helpers (pure, exported for QA / bake reuse)
// ---------------------------------------------------------------------------

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function distSq(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0]
  const dy = a[1] - b[1]
  const dz = a[2] - b[2]
  return dx * dx + dy * dy + dz * dz
}

/** Triangle area in m² (§4.6: must be > 1e-6). */
export function triangleArea(a: Vec3, b: Vec3, c: Vec3): number {
  const n = cross(sub(b, a), sub(c, a))
  return Math.hypot(n[0], n[1], n[2]) / 2
}

/**
 * AABB of a yawed box per contract §4.3:
 *   ex = |cosθ|·hx + |sinθ|·hz ; ez = |sinθ|·hx + |cosθ|·hz
 * (+Y is unaffected by the yaw). Used by the migration's aabb ≤0.002 m assertion.
 */
export function boxAabb(box: Pick<BoxShape, 'center' | 'halfExtents' | 'yawRad'>): { min: Vec3; max: Vec3 } {
  const [cx, cy, cz] = box.center
  const [hx, hy, hz] = box.halfExtents
  const c = Math.cos(box.yawRad)
  const s = Math.sin(box.yawRad)
  const ex = Math.abs(c) * hx + Math.abs(s) * hz
  const ez = Math.abs(s) * hx + Math.abs(c) * hz
  return { min: [cx - ex, cy - hy, cz - ez], max: [cx + ex, cy + hy, cz + ez] }
}

/**
 * Expand a ramp to its world-space vertex grid per contract §4.5:
 *   (tx,tz) normalized ; nx = -tz, nz = tx ; P(i,j) = (x_i + nx·lat_j, y_i + dys_j, z_i + nz·lat_j)
 * Throws when a tangent is zero (call validateColliderProxyDocument first).
 */
export function expandRampGrid(shape: RampShape): Vec3[][] {
  const { rows, lats, dys } = shape
  const n = rows.s.length
  const grid: Vec3[][] = []
  for (let i = 0; i < n; i++) {
    const h = Math.hypot(rows.tx[i], rows.tz[i])
    if (!(h > 0)) throw new Error('ramp tangent at station ' + i + ' has zero length')
    const nx = -rows.tz[i] / h
    const nz = rows.tx[i] / h
    const row: Vec3[] = []
    for (let j = 0; j < lats.length; j++) {
      row.push([rows.x[i] + nx * lats[j], rows.y[i] + dys[j], rows.z[i] + nz * lats[j]])
    }
    grid.push(row)
  }
  return grid
}

export interface RampBoundaryStation {
  /** Index into rows.s. */
  index: number
  s: number
  /** sLo = first station; sHi = last station of the baked coverage window. */
  role: 'sLo' | 'sHi'
}

/**
 * Boundary stations of a baked ramp: its first and last station, i.e. the stations at the ends
 * of the cell's ground coverage window (sLo = max(route.sMin, cell.s0 - overlapM), sHi =
 * min(route.sMax, cell.s1 + overlapM)). B2-adoption-plan F-05 / D-03: these may be linearly
 * interpolated boundary stations that do not exist in the corridor profile, so QA exempts
 * them from Q-07e station-pair checks and Q-07h station→profile matching.
 * Structural ramp_riser_row and Q-07f slope still cover every pair, boundary included.
 */
export function rampBoundaryStations(rows: Pick<RampRows, 's'>): RampBoundaryStation[] {
  const n = rows.s.length
  if (n === 0) return []
  if (n === 1) return [{ index: 0, s: rows.s[0], role: 'sLo' }]
  return [
    { index: 0, s: rows.s[0], role: 'sLo' },
    { index: n - 1, s: rows.s[n - 1], role: 'sHi' },
  ]
}

/** Indices of the boundary stations returned by rampBoundaryStations (first + last station). */
export function rampBoundaryStationIndices(rows: Pick<RampRows, 's'>): number[] {
  return rampBoundaryStations(rows).map((b) => b.index)
}

type HullFace = { a: number; b: number; c: number }

function orientHullFace(face: HullFace, pts: readonly Vec3[], inside: Vec3): HullFace {
  const n = cross(sub(pts[face.b], pts[face.a]), sub(pts[face.c], pts[face.a]))
  if (dot(n, sub(pts[face.a], inside)) < 0) return { a: face.a, b: face.c, c: face.b }
  return face
}

/**
 * Volume of the 3-D convex hull of points (m³), via an incremental hull.
 * Returns 0 for collinear / coplanar / degenerate point sets.
 * Used to enforce contract §4.4: convex points must be non-coplanar with hull volume > 1e-4 m³.
 */
export function convexHullVolume(points: readonly Vec3[]): number {
  const n = points.length
  if (n < 4) return 0
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const p of points) {
    if (p[0] < minX) minX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[2] < minZ) minZ = p[2]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] > maxY) maxY = p[1]
    if (p[2] > maxZ) maxZ = p[2]
  }
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ)
  const eps = 1e-9 * Math.max(1, diag)

  // Seed tetrahedron: lexicographic extreme → farthest point → max-area triangle → max-height point.
  let i0 = 0
  for (let i = 1; i < n; i++) {
    const a = points[i]
    const b = points[i0]
    if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) i0 = i
  }
  let i1 = -1
  let bestD2 = 0
  for (let i = 0; i < n; i++) {
    if (i === i0) continue
    const d2 = distSq(points[i], points[i0])
    if (d2 > bestD2) { bestD2 = d2; i1 = i }
  }
  if (i1 < 0 || bestD2 <= eps * eps) return 0
  const base = sub(points[i1], points[i0])
  let i2 = -1
  let bestA2 = 0
  for (let i = 0; i < n; i++) {
    if (i === i0 || i === i1) continue
    const cr = cross(base, sub(points[i], points[i0]))
    const a2 = dot(cr, cr)
    if (a2 > bestA2) { bestA2 = a2; i2 = i }
  }
  if (i2 < 0) return 0
  const alt = Math.sqrt(bestA2) / Math.sqrt(bestD2)
  if (alt <= eps) return 0
  const planeNormal = cross(base, sub(points[i2], points[i0]))
  const planeLen = Math.hypot(planeNormal[0], planeNormal[1], planeNormal[2])
  if (!(planeLen > 0)) return 0
  let i3 = -1
  let bestH = 0
  for (let i = 0; i < n; i++) {
    if (i === i0 || i === i1 || i === i2) continue
    const h = Math.abs(dot(sub(points[i], points[i0]), planeNormal)) / planeLen
    if (h > bestH) { bestH = h; i3 = i }
  }
  if (i3 < 0 || bestH <= eps) return 0

  const inside: Vec3 = [
    (points[i0][0] + points[i1][0] + points[i2][0] + points[i3][0]) / 4,
    (points[i0][1] + points[i1][1] + points[i2][1] + points[i3][1]) / 4,
    (points[i0][2] + points[i1][2] + points[i2][2] + points[i3][2]) / 4,
  ]
  const seed: HullFace[] = [
    { a: i0, b: i1, c: i2 },
    { a: i0, b: i1, c: i3 },
    { a: i0, b: i2, c: i3 },
    { a: i1, b: i2, c: i3 },
  ]
  let faces: HullFace[] = seed.map((f) => orientHullFace(f, points, inside))
  const seedSet = new Set<number>([i0, i1, i2, i3])
  const areaEps = 1e-18 * Math.max(1, diag * diag)

  for (let q = 0; q < n; q++) {
    if (seedSet.has(q)) continue
    const p = points[q]
    const visible: HullFace[] = []
    for (const f of faces) {
      const nrm = cross(sub(points[f.b], points[f.a]), sub(points[f.c], points[f.a]))
      const nl = Math.hypot(nrm[0], nrm[1], nrm[2])
      if (nl <= 0) continue
      if (dot(nrm, sub(p, points[f.a])) > eps * nl) visible.push(f)
    }
    if (visible.length === 0) continue // inside or on the current hull

    const edgeCount = new Map<string, { u: number; v: number; count: number }>()
    for (const f of visible) {
      const tri: Array<[number, number]> = [[f.a, f.b], [f.b, f.c], [f.c, f.a]]
      for (const [u, v] of tri) {
        const key = u < v ? u + ',' + v : v + ',' + u
        const e = edgeCount.get(key)
        if (e) e.count++
        else edgeCount.set(key, { u, v, count: 1 })
      }
    }
    const visibleSet = new Set<HullFace>(visible)
    const kept = faces.filter((f) => !visibleSet.has(f))
    for (const e of edgeCount.values()) {
      if (e.count !== 1) continue // shared by two visible faces → interior edge
      const face = orientHullFace({ a: e.u, b: e.v, c: q }, points, inside)
      const nrm = cross(sub(points[face.b], points[face.a]), sub(points[face.c], points[face.a]))
      if (Math.hypot(nrm[0], nrm[1], nrm[2]) <= areaEps) continue
      kept.push(face)
    }
    faces = kept
  }

  let volume = 0
  for (const f of faces) {
    const A = sub(points[f.a], inside)
    const B = sub(points[f.b], inside)
    const C = sub(points[f.c], inside)
    volume += Math.abs(dot(A, cross(B, C))) / 6
  }
  return volume
}

/**
 * §5.3 contact filter rule: (A.layer & B.mask) !== 0 && (B.layer & A.mask) !== 0.
 * Handy for Q-08 truth-table tests: player(0x100) vs ground etc.
 */
export function contactsMatch(a: { layer: number; mask: number }, b: { layer: number; mask: number }): boolean {
  return (a.layer & b.mask) !== 0 && (b.layer & a.mask) !== 0
}

// ---------------------------------------------------------------------------
// 5. Validation core
// ---------------------------------------------------------------------------

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const KIND_PATTERN = /^[a-z0-9][a-z0-9._-]{0,47}$/
const POINTER_PATTERN = /^\/.*$/

const TOP_LEVEL_KEYS: readonly string[] = ['schemaVersion', 'cellId', 'routeId', 's', 'units', 'overlapM', 'generator', 'notes', 'portals', 'proxies']
const TOP_LEVEL_REQUIRED: readonly string[] = ['schemaVersion', 'cellId', 'routeId', 's', 'units', 'overlapM', 'portals', 'proxies']
const PROXY_KEYS: readonly string[] = ['id', 'kind', 'semantic', 'layer', 'mask', 'shape', 'sourceRef', 'portalId', 'featureId', 'groupId', 'notes']
const PROXY_REQUIRED: readonly string[] = ['id', 'semantic', 'layer', 'mask', 'shape', 'sourceRef']
const PORTAL_KEYS: readonly string[] = ['id', 'name', 's', 'sRange', 'clearWidthM', 'clearHeightM', 'center', 'yawRad', 'passable', 'featureId', 'sourceRef', 'notes']
const PORTAL_REQUIRED: readonly string[] = ['id', 's', 'sRange', 'clearWidthM', 'clearHeightM', 'center', 'passable', 'sourceRef']
const SOURCE_REF_KEYS: readonly string[] = ['sourceId', 'confidence', 'license', 'decisionIds', 'pointer', 'note']
const SOURCE_REF_REQUIRED: readonly string[] = ['sourceId', 'confidence', 'license']
const BOX_KEYS: readonly string[] = ['type', 'center', 'halfExtents', 'yawRad']
const CYLINDER_KEYS: readonly string[] = ['type', 'center', 'radius', 'height']
const CAPSULE_KEYS: readonly string[] = ['type', 'a', 'b', 'radius']
const CONVEX_KEYS: readonly string[] = ['type', 'points']
const RAMP_KEYS: readonly string[] = ['type', 'rows', 'lats', 'dys']
const ROW_KEYS: readonly string[] = ['s', 'x', 'y', 'z', 'tx', 'tz']
const TRIMESH_KEYS: readonly string[] = ['type', 'vertices', 'indices']
const SHAPE_TYPES: readonly string[] = ['box', 'cylinder', 'capsule', 'convex', 'ramp', 'trimesh']
const LAYER_VALUES: readonly number[] = [1, 2, 4, 8, 16, 32]
const MASK_VALUES: readonly number[] = [768, 3840]

interface ValidationCtx {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  options: ColliderProxyValidationOptions
  sourceMap: Map<string, ColliderProxySourceEntry> | null
  decisionSet: Set<string> | null
}

interface ShapeValidationState {
  trimeshCount: number
  trimeshTriangles: number
}

function issue(list: ValidationIssue[], code: string, path: string, message: string): void {
  list.push({ code, path, message })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isColliderSemantic(value: unknown): value is ColliderSemantic {
  return typeof value === 'string' && (COLLIDER_SEMANTICS as readonly string[]).includes(value)
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function joinPath(path: string, key: string | number): string {
  return path + '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1')
}

function checkClosedObject(obj: Record<string, unknown>, allowed: readonly string[], path: string, errors: ValidationIssue[], label: string): void {
  for (const key of Object.keys(obj)) {
    if (allowed.includes(key)) continue
    const low = key.toLowerCase()
    if (low === 'url' || low.includes('glb') || low.includes('gltf')) {
      issue(errors, 'forbidden_key', joinPath(path, key), label + ' must not contain "' + key + '" (N1/Q-10: collision documents never reference visual GLB/GLTF URLs)')
    } else {
      issue(errors, 'unknown_property', joinPath(path, key), label + ' has unknown property "' + key + '"')
    }
  }
}

function checkRequired(obj: Record<string, unknown>, required: readonly string[], path: string, errors: ValidationIssue[], label: string): void {
  for (const key of required) {
    if (!hasOwn(obj, key)) issue(errors, 'missing_required', joinPath(path, key), label + ' is missing required property "' + key + '"')
  }
}

function checkPatternString(value: unknown, path: string, errors: ValidationIssue[], label: string, pattern: RegExp): value is string {
  if (typeof value !== 'string') {
    issue(errors, 'expected_string', path, label + ' must be a string')
    return false
  }
  if (!pattern.test(value)) {
    issue(errors, 'pattern_mismatch', path, label + ' does not match ' + String(pattern))
    return false
  }
  return true
}

interface NumberRule {
  label: string
  min?: number
  max?: number
  exclusiveMin?: number
  exclusiveMax?: number
  integer?: boolean
}

function checkNumber(value: unknown, path: string, errors: ValidationIssue[], rule: NumberRule): value is number {
  if (!isFiniteNumber(value)) {
    issue(errors, 'expected_number', path, rule.label + ' must be a finite number')
    return false
  }
  if (rule.integer && !Number.isInteger(value)) {
    issue(errors, 'expected_integer', path, rule.label + ' must be an integer')
    return false
  }
  if (rule.exclusiveMin !== undefined && !(value > rule.exclusiveMin)) {
    issue(errors, 'out_of_range', path, rule.label + ' must be > ' + rule.exclusiveMin + ' (got ' + value + ')')
    return false
  }
  if (rule.min !== undefined && value < rule.min) {
    issue(errors, 'out_of_range', path, rule.label + ' must be >= ' + rule.min + ' (got ' + value + ')')
    return false
  }
  if (rule.max !== undefined && value > rule.max) {
    issue(errors, 'out_of_range', path, rule.label + ' must be <= ' + rule.max + ' (got ' + value + ')')
    return false
  }
  if (rule.exclusiveMax !== undefined && !(value < rule.exclusiveMax)) {
    issue(errors, 'out_of_range', path, rule.label + ' must be < ' + rule.exclusiveMax + ' (got ' + value + ')')
    return false
  }
  return true
}

function checkVec3(value: unknown, path: string, errors: ValidationIssue[], label: string, positive = false): value is Vec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    issue(errors, 'expected_vec3', path, label + ' must be an array of 3 finite numbers')
    return false
  }
  let ok = true
  for (let i = 0; i < 3; i++) {
    const v = value[i]
    if (!isFiniteNumber(v)) {
      issue(errors, 'expected_number', joinPath(path, i), label + '[' + i + '] must be a finite number')
      ok = false
    } else if (positive && !(v > 0)) {
      issue(errors, 'must_be_positive', joinPath(path, i), label + '[' + i + '] must be > 0 (got ' + v + ')')
      ok = false
    }
  }
  return ok
}

function checkYaw(value: unknown, path: string, errors: ValidationIssue[], label: string): void {
  if (!checkNumber(value, path, errors, { label })) return
  if (value < -Math.PI || value > Math.PI) issue(errors, 'out_of_range', path, label + ' must be within [-π, π] radians (got ' + value + ')')
}

function checkStringLength(value: unknown, path: string, errors: ValidationIssue[], label: string, minLen: number, maxLen: number): value is string {
  if (typeof value !== 'string') {
    issue(errors, 'expected_string', path, label + ' must be a string')
    return false
  }
  if (value.length < minLen || value.length > maxLen) {
    issue(errors, 'string_length', path, label + ' length must be ' + minLen + '..' + maxLen + ' (got ' + value.length + ')')
    return false
  }
  return true
}

function isValidPointerEscapes(pointer: string): boolean {
  for (let i = 0; i < pointer.length; i++) {
    if (pointer[i] === '~') {
      const next = pointer[i + 1]
      if (next !== '0' && next !== '1') return false
      i++
    }
  }
  return true
}

function buildSourceMap(sources: ColliderProxyValidationOptions['sources']): Map<string, ColliderProxySourceEntry> | null {
  if (!sources) return null
  const map = new Map<string, ColliderProxySourceEntry>()
  if (Array.isArray(sources)) {
    for (const s of sources) {
      if (s && typeof s.id === 'string') map.set(s.id, s)
    }
  } else {
    for (const [id, s] of Object.entries(sources)) {
      if (s && typeof s === 'object') map.set(id, { ...s, id: typeof s.id === 'string' ? s.id : id })
    }
  }
  return map
}

function buildDecisionSet(decisions: ColliderProxyValidationOptions['decisions']): Set<string> | null {
  if (!decisions) return null
  const set = new Set<string>()
  if (Array.isArray(decisions)) {
    for (const d of decisions) if (typeof d === 'string') set.add(d)
  } else if (typeof (decisions as ReadonlySet<string>).has === 'function') {
    for (const d of decisions as ReadonlySet<string>) set.add(d)
  } else {
    for (const key of Object.keys(decisions as Record<string, unknown>)) set.add(key)
  }
  return set
}

function createCtx(options: ColliderProxyValidationOptions): ValidationCtx {
  return {
    errors: [],
    warnings: [],
    options,
    sourceMap: buildSourceMap(options.sources),
    decisionSet: buildDecisionSet(options.decisions),
  }
}

function validateSourceRef(value: unknown, path: string, ctx: ValidationCtx): void {
  const errors = ctx.errors
  if (!isRecord(value)) {
    issue(errors, 'expected_object', path, 'sourceRef must be an object')
    return
  }
  checkClosedObject(value, SOURCE_REF_KEYS, path, errors, 'sourceRef')
  checkRequired(value, SOURCE_REF_REQUIRED, path, errors, 'sourceRef')

  let sourceId: string | null = null
  if (hasOwn(value, 'sourceId') && checkPatternString(value.sourceId, joinPath(path, 'sourceId'), errors, 'sourceRef.sourceId', ID_PATTERN)) {
    sourceId = value.sourceId
  }
  const confidence = value.confidence
  if (hasOwn(value, 'confidence') && confidence !== 'measured' && confidence !== 'designed' && confidence !== 'estimated') {
    issue(errors, 'invalid_enum', joinPath(path, 'confidence'), 'sourceRef.confidence must be measured|designed|estimated')
  }
  if (hasOwn(value, 'license')) {
    const lic = value.license
    if (typeof lic !== 'string') issue(errors, 'expected_string', joinPath(path, 'license'), 'sourceRef.license must be a string')
    else if (lic.length < 1 || lic.length > 120) issue(errors, 'string_length', joinPath(path, 'license'), 'sourceRef.license length must be 1..120')
  }

  if (hasOwn(value, 'decisionIds')) {
    const ids = value.decisionIds
    if (!Array.isArray(ids)) {
      issue(errors, 'expected_array', joinPath(path, 'decisionIds'), 'sourceRef.decisionIds must be an array')
    } else {
      if (ids.length > 16) issue(errors, 'too_many_items', joinPath(path, 'decisionIds'), 'sourceRef.decisionIds maxItems is 16 (got ' + ids.length + ')')
      const seen = new Set<string>()
      for (let i = 0; i < ids.length; i++) {
        const idPath = joinPath(joinPath(path, 'decisionIds'), i)
        const id = ids[i]
        if (typeof id !== 'string') {
          issue(errors, 'expected_string', idPath, 'decision id must be a string')
          continue
        }
        if (!ID_PATTERN.test(id)) issue(errors, 'pattern_mismatch', idPath, 'decision id does not match the id pattern')
        if (seen.has(id)) issue(errors, 'duplicate_item', idPath, 'duplicate decision id: ' + id)
        seen.add(id)
        if (ctx.decisionSet && !ctx.decisionSet.has(id)) {
          issue(errors, 'decision_unknown', idPath, 'decisionId "' + id + '" is not in world.v2.decisions[] nor world-src/decisions/*.json')
        }
      }
    }
  }

  if (hasOwn(value, 'pointer')) {
    const p = value.pointer
    if (typeof p !== 'string') {
      issue(errors, 'expected_string', joinPath(path, 'pointer'), 'sourceRef.pointer must be a string')
    } else {
      let ok = true
      if (p.length > 512) { issue(errors, 'string_length', joinPath(path, 'pointer'), 'sourceRef.pointer length must be <= 512'); ok = false }
      if (!POINTER_PATTERN.test(p)) { issue(errors, 'pattern_mismatch', joinPath(path, 'pointer'), 'sourceRef.pointer must start with "/"'); ok = false }
      else if (!isValidPointerEscapes(p)) { issue(errors, 'source_pointer_invalid', joinPath(path, 'pointer'), 'sourceRef.pointer has an invalid RFC 6901 "~" escape'); ok = false }
      if (ok && ctx.options.resolvePointer && sourceId) {
        let resolved = false
        try { resolved = ctx.options.resolvePointer(sourceId, p) } catch { resolved = false }
        if (!resolved) issue(errors, 'source_pointer_unresolved', joinPath(path, 'pointer'), 'JSON pointer ' + JSON.stringify(p) + ' does not resolve in source "' + sourceId + '"')
      }
    }
  }

  if (hasOwn(value, 'note')) {
    const note = value.note
    if (typeof note !== 'string') issue(errors, 'expected_string', joinPath(path, 'note'), 'sourceRef.note must be a string')
    else if (note.length > 400) issue(errors, 'string_length', joinPath(path, 'note'), 'sourceRef.note length must be <= 400')
  }

  if (ctx.sourceMap && sourceId) {
    const ledger = ctx.sourceMap.get(sourceId)
    if (!ledger) {
      issue(errors, 'source_unknown', joinPath(path, 'sourceId'), 'sourceId "' + sourceId + '" is not in world.v2.sources[]')
    } else {
      if (typeof confidence === 'string' && ledger.confidence !== confidence) {
        issue(errors, 'source_confidence_mismatch', joinPath(path, 'confidence'), 'sourceRef.confidence "' + confidence + '" != ledger "' + ledger.confidence + '" for source ' + sourceId)
      }
      if (typeof value.license === 'string' && ledger.license !== value.license) {
        issue(errors, 'source_license_mismatch', joinPath(path, 'license'), 'sourceRef.license "' + value.license + '" != ledger "' + ledger.license + '" for source ' + sourceId)
      }
      if (ledger.license === 'unreviewed') {
        issue(errors, 'source_license_unreviewed', joinPath(path, 'license'), 'source "' + sourceId + '" license is unreviewed (S2 requires a reviewed licence)')
      }
    }
  }
}

// ---- shape validators ------------------------------------------------------

function validateBoxShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[]): void {
  checkClosedObject(shape, BOX_KEYS, path, errors, 'box shape')
  checkRequired(shape, ['center', 'halfExtents', 'yawRad'], path, errors, 'box shape')
  if (hasOwn(shape, 'center')) checkVec3(shape.center, joinPath(path, 'center'), errors, 'box.center')
  if (hasOwn(shape, 'halfExtents')) checkVec3(shape.halfExtents, joinPath(path, 'halfExtents'), errors, 'box.halfExtents', true)
  if (hasOwn(shape, 'yawRad')) checkYaw(shape.yawRad, joinPath(path, 'yawRad'), errors, 'box.yawRad')
}

function validateCylinderShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[]): void {
  checkClosedObject(shape, CYLINDER_KEYS, path, errors, 'cylinder shape')
  checkRequired(shape, ['center', 'radius', 'height'], path, errors, 'cylinder shape')
  if (hasOwn(shape, 'center')) checkVec3(shape.center, joinPath(path, 'center'), errors, 'cylinder.center')
  if (hasOwn(shape, 'radius')) checkNumber(shape.radius, joinPath(path, 'radius'), errors, { label: 'cylinder.radius', exclusiveMin: 0 })
  if (hasOwn(shape, 'height')) checkNumber(shape.height, joinPath(path, 'height'), errors, { label: 'cylinder.height', exclusiveMin: 0 })
}

function validateCapsuleShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[]): void {
  checkClosedObject(shape, CAPSULE_KEYS, path, errors, 'capsule shape')
  checkRequired(shape, ['a', 'b', 'radius'], path, errors, 'capsule shape')
  const aOk = hasOwn(shape, 'a') ? checkVec3(shape.a, joinPath(path, 'a'), errors, 'capsule.a') : false
  const bOk = hasOwn(shape, 'b') ? checkVec3(shape.b, joinPath(path, 'b'), errors, 'capsule.b') : false
  if (hasOwn(shape, 'radius')) checkNumber(shape.radius, joinPath(path, 'radius'), errors, { label: 'capsule.radius', exclusiveMin: 0 })
  if (aOk && bOk) {
    const a = shape.a as Vec3
    const b = shape.b as Vec3
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    if (!(dist > 0)) issue(errors, 'capsule_zero_length', joinPath(path, 'b'), 'capsule endpoints a and b coincide: |b−a| must be > 0 (use convex or cylinder for a sphere)')
  }
}

function validateConvexShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[]): void {
  checkClosedObject(shape, CONVEX_KEYS, path, errors, 'convex shape')
  checkRequired(shape, ['points'], path, errors, 'convex shape')
  if (!hasOwn(shape, 'points')) return
  const pts = shape.points
  if (!Array.isArray(pts)) {
    issue(errors, 'expected_array', joinPath(path, 'points'), 'convex.points must be an array of 4..64 vec3')
    return
  }
  if (pts.length < 4) issue(errors, 'too_few_items', path, 'convex.points needs 4..64 points (got ' + pts.length + ')')
  if (pts.length > 64) issue(errors, 'too_many_items', path, 'convex.points needs 4..64 points (got ' + pts.length + ')')
  if (pts.length < 4 || pts.length > 64) return
  let allOk = true
  for (let i = 0; i < pts.length; i++) {
    if (!checkVec3(pts[i], joinPath(joinPath(path, 'points'), i), errors, 'convex.points[' + i + ']')) allOk = false
  }
  if (!allOk) return
  const volume = convexHullVolume(pts as Vec3[])
  if (volume <= 1e-9) {
    issue(errors, 'convex_coplanar', path, 'convex.points are coplanar/degenerate (hull volume 0); require a non-coplanar hull with volume > 1e-4 m³')
  } else if (volume <= CONVEX_MIN_VOLUME_M3) {
    issue(errors, 'convex_volume_too_small', path, 'convex hull volume ' + volume.toExponential(3) + ' m³ <= 1e-4 m³')
  }
}

function readNumberArray(value: unknown, path: string, errors: ValidationIssue[], label: string, minLen: number, maxLen: number): number[] | null {
  if (!Array.isArray(value)) {
    issue(errors, 'expected_array', path, label + ' must be an array')
    return null
  }
  let ok = true
  if (value.length < minLen) { issue(errors, 'too_few_items', path, label + ' needs at least ' + minLen + ' item(s) (got ' + value.length + ')'); ok = false }
  if (value.length > maxLen) { issue(errors, 'too_many_items', path, label + ' allows at most ' + maxLen + ' item(s) (got ' + value.length + ')'); ok = false }
  for (let i = 0; i < value.length; i++) {
    if (!isFiniteNumber(value[i])) { issue(errors, 'expected_number', joinPath(path, i), label + '[' + i + '] must be a finite number'); ok = false }
  }
  return ok ? (value as number[]) : null
}

function validateRampShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[]): void {
  checkClosedObject(shape, RAMP_KEYS, path, errors, 'ramp shape')
  checkRequired(shape, ['rows', 'lats', 'dys'], path, errors, 'ramp shape')

  if (hasOwn(shape, 'rows')) {
    const rows = shape.rows
    if (!isRecord(rows)) {
      issue(errors, 'expected_object', joinPath(path, 'rows'), 'ramp.rows must be an object of six equal-length number columns')
    } else {
      const rowsPath = joinPath(path, 'rows')
      checkClosedObject(rows, ROW_KEYS, rowsPath, errors, 'ramp.rows')
      checkRequired(rows, ROW_KEYS, rowsPath, errors, 'ramp.rows')
      const rawLens: Array<number | null> = ROW_KEYS.map((k) => (Array.isArray(rows[k]) ? (rows[k] as unknown[]).length : null))
      if (rawLens.every((n) => n !== null) && new Set(rawLens).size !== 1) {
        issue(errors, 'ramp_rows_length_mismatch', rowsPath, 'ramp.rows columns must be equal length (got ' + ROW_KEYS.map((k, i) => k + '=' + rawLens[i]).join(', ') + ')')
      }
      const cols: Record<string, number[] | null> = {}
      for (const k of ROW_KEYS) {
        if (!hasOwn(rows, k)) { cols[k] = null; continue }
        cols[k] = readNumberArray(rows[k], joinPath(rowsPath, k), errors, 'ramp.rows.' + k, RAMP_MIN_ROWS, RAMP_MAX_ROWS)
      }
      const coherent = ROW_KEYS.every((k) => cols[k] !== null) && new Set(ROW_KEYS.map((k) => (cols[k] as number[]).length)).size === 1
      if (coherent) {
        const s = cols.s as number[]
        const y = cols.y as number[]
        const tx = cols.tx as number[]
        const tz = cols.tz as number[]
        for (let i = 1; i < s.length; i++) {
          const ds = s[i] - s[i - 1]
          if (!(s[i] > s[i - 1])) {
            issue(errors, 'ramp_s_not_increasing', joinPath(joinPath(rowsPath, 's'), i), 'ramp.rows.s must be strictly increasing: s[' + i + ']=' + s[i] + ' <= s[' + (i - 1) + ']=' + s[i - 1])
            continue
          }
          if (ds > RAMP_MAX_STEP_M) {
            issue(errors, 'ramp_s_step_too_large', joinPath(joinPath(rowsPath, 's'), i), 'ramp Δs must be in (0, 5] m (got ' + ds + ' at station ' + i + ')')
          }
          const dy = y[i] - y[i - 1]
          if (ds < RAMP_RISER_MAX_DS_M && Math.abs(dy) > RAMP_RISER_MAX_DY_M) {
            issue(errors, 'ramp_riser_row', joinPath(joinPath(rowsPath, 's'), i), 'vertical riser at station ' + i + ': Δs=' + ds + ' < 0.05 and |Δy|=' + Math.abs(dy) + ' > 0.05; riser rows must be omitted from collision ramps')
          }
        }
        for (let i = 0; i < s.length; i++) {
          const h = Math.hypot(tx[i], tz[i])
          if (Math.abs(h - 1) > RAMP_TANGENT_TOLERANCE) {
            issue(errors, 'ramp_tangent_not_unit', joinPath(joinPath(rowsPath, 'tx'), i), 'ramp tangent at station ' + i + ' has hypot(tx,tz)=' + h + ' (must be within 0.01 of 1)')
          }
        }
      }
    }
  }

  let lats: number[] | null = null
  if (hasOwn(shape, 'lats')) {
    lats = readNumberArray(shape.lats, joinPath(path, 'lats'), errors, 'ramp.lats', RAMP_MIN_LATS, RAMP_MAX_LATS)
    if (lats) {
      for (let j = 0; j < lats.length; j++) {
        if (Math.abs(lats[j]) > RAMP_MAX_LAT_M) issue(errors, 'ramp_lat_out_of_range', joinPath(joinPath(path, 'lats'), j), 'ramp.lats[' + j + '] must satisfy |lat| <= 30 (got ' + lats[j] + ')')
        if (j > 0 && !(lats[j] > lats[j - 1])) issue(errors, 'ramp_lats_not_increasing', joinPath(joinPath(path, 'lats'), j), 'ramp.lats must be strictly increasing: lats[' + j + ']=' + lats[j] + ' <= lats[' + (j - 1) + ']=' + lats[j - 1])
      }
    }
  }
  let dys: number[] | null = null
  if (hasOwn(shape, 'dys')) {
    dys = readNumberArray(shape.dys, joinPath(path, 'dys'), errors, 'ramp.dys', RAMP_MIN_LATS, RAMP_MAX_LATS)
    if (dys) {
      for (let j = 0; j < dys.length; j++) {
        if (Math.abs(dys[j]) > RAMP_MAX_DY_M) issue(errors, 'ramp_dy_out_of_range', joinPath(joinPath(path, 'dys'), j), 'ramp.dys[' + j + '] must satisfy |dy| <= 5 (got ' + dys[j] + ')')
      }
    }
  }
  if (lats && dys && lats.length !== dys.length) {
    issue(errors, 'ramp_lats_dys_length_mismatch', path, 'ramp.lats and ramp.dys must have the same length (got ' + lats.length + ' vs ' + dys.length + ')')
  }
}

function validateTrimeshShape(shape: Record<string, unknown>, path: string, errors: ValidationIssue[], state: ShapeValidationState): void {
  checkClosedObject(shape, TRIMESH_KEYS, path, errors, 'trimesh shape')
  checkRequired(shape, ['vertices', 'indices'], path, errors, 'trimesh shape')
  state.trimeshCount += 1

  let vertices: Vec3[] | null = null
  if (hasOwn(shape, 'vertices')) {
    const vertsVal = shape.vertices
    if (!Array.isArray(vertsVal)) {
      issue(errors, 'expected_array', joinPath(path, 'vertices'), 'trimesh.vertices must be an array of vec3')
    } else {
      if (vertsVal.length < 3) issue(errors, 'too_few_items', joinPath(path, 'vertices'), 'trimesh.vertices needs 3..4096 vertices (got ' + vertsVal.length + ')')
      if (vertsVal.length > 4096) issue(errors, 'too_many_items', joinPath(path, 'vertices'), 'trimesh.vertices needs 3..4096 vertices (got ' + vertsVal.length + ')')
      let allOk = vertsVal.length >= 3
      for (let i = 0; i < vertsVal.length; i++) {
        if (!checkVec3(vertsVal[i], joinPath(joinPath(path, 'vertices'), i), errors, 'trimesh.vertices[' + i + ']')) allOk = false
      }
      if (allOk) vertices = vertsVal as Vec3[]
    }
  }

  if (hasOwn(shape, 'indices')) {
    const ind = shape.indices
    if (!Array.isArray(ind)) {
      issue(errors, 'expected_array', joinPath(path, 'indices'), 'trimesh.indices must be an array of index triples')
    } else {
      state.trimeshTriangles += ind.length
      if (ind.length < 1) issue(errors, 'too_few_items', joinPath(path, 'indices'), 'trimesh.indices needs at least 1 triangle')
      if (ind.length > TRIMESH_MAX_TRIANGLES_PER_PROXY) issue(errors, 'trimesh_proxy_tri_budget_exceeded', joinPath(path, 'indices'), 'trimesh per-proxy triangle budget is 2048 (got ' + ind.length + ')')
      const seen = new Set<string>()
      for (let t = 0; t < ind.length; t++) {
        const tri = ind[t]
        const triPath = joinPath(joinPath(path, 'indices'), t)
        if (!Array.isArray(tri) || tri.length !== 3) {
          issue(errors, 'expected_triangle', triPath, 'trimesh.indices[' + t + '] must be an array of 3 non-negative integers')
          continue
        }
        let triOk = true
        for (let k = 0; k < 3; k++) {
          const idx = tri[k]
          if (!isFiniteNumber(idx) || !Number.isInteger(idx) || idx < 0) {
            issue(errors, 'invalid_triangle_index', joinPath(triPath, k), 'trimesh triangle index must be a non-negative integer (got ' + JSON.stringify(idx) + ')')
            triOk = false
            continue
          }
          if (vertices && idx >= vertices.length) {
            issue(errors, 'trimesh_index_out_of_range', joinPath(triPath, k), 'trimesh index ' + idx + ' >= vertices.length ' + vertices.length)
            triOk = false
          }
        }
        if (!triOk || !vertices) continue
        const [a, b, c] = tri as [number, number, number]
        const area = triangleArea(vertices[a], vertices[b], vertices[c])
        if (!(area > TRIMESH_MIN_TRIANGLE_AREA_M2)) {
          issue(errors, 'trimesh_degenerate_triangle', triPath, 'trimesh triangle ' + t + ' area ' + area.toExponential(3) + ' m² <= 1e-6 m²')
        }
        const key = [a, b, c].sort((x, y) => x - y).join(',')
        if (seen.has(key)) issue(errors, 'trimesh_duplicate_triangle', triPath, 'duplicate triangle (ignoring winding): ' + key)
        seen.add(key)
      }
    }
  }
}

function validateShape(shape: unknown, path: string, ctx: ValidationCtx, state: ShapeValidationState): string | null {
  const errors = ctx.errors
  if (!isRecord(shape)) {
    issue(errors, 'expected_object', path, 'shape must be an object')
    return null
  }
  if (!hasOwn(shape, 'type')) {
    issue(errors, 'missing_required', joinPath(path, 'type'), 'shape is missing required property "type"')
    return null
  }
  const type = shape.type
  if (typeof type !== 'string' || !SHAPE_TYPES.includes(type)) {
    issue(errors, 'invalid_shape_type', joinPath(path, 'type'), 'shape.type must be one of box|cylinder|capsule|convex|ramp|trimesh')
    return null
  }
  switch (type) {
    case 'box': validateBoxShape(shape, path, errors); break
    case 'cylinder': validateCylinderShape(shape, path, errors); break
    case 'capsule': validateCapsuleShape(shape, path, errors); break
    case 'convex': validateConvexShape(shape, path, errors); break
    case 'ramp': validateRampShape(shape, path, errors); break
    case 'trimesh': validateTrimeshShape(shape, path, errors, state); break
  }
  return type
}

// ---- portal / proxy validators --------------------------------------------

function validatePortal(value: unknown, index: number, ctx: ValidationCtx): string | null {
  const errors = ctx.errors
  const path = '/portals/' + index
  if (!isRecord(value)) {
    issue(errors, 'expected_object', path, 'portal must be an object')
    return null
  }
  checkClosedObject(value, PORTAL_KEYS, path, errors, 'portal')
  checkRequired(value, PORTAL_REQUIRED, path, errors, 'portal')

  let id: string | null = null
  if (hasOwn(value, 'id') && checkPatternString(value.id, joinPath(path, 'id'), errors, 'portal.id', ID_PATTERN)) id = value.id
  if (hasOwn(value, 'name')) checkStringLength(value.name, joinPath(path, 'name'), errors, 'portal.name', 1, 80)
  if (hasOwn(value, 's')) checkNumber(value.s, joinPath(path, 's'), errors, { label: 'portal.s' })

  if (hasOwn(value, 'sRange')) {
    const r = value.sRange
    if (!Array.isArray(r) || r.length !== 2) {
      issue(errors, 'expected_span', joinPath(path, 'sRange'), 'portal.sRange must be [s0, s1]')
    } else {
      const a = isFiniteNumber(r[0])
      const b = isFiniteNumber(r[1])
      if (!a) issue(errors, 'expected_number', joinPath(joinPath(path, 'sRange'), 0), 'portal.sRange[0] must be a finite number')
      if (!b) issue(errors, 'expected_number', joinPath(joinPath(path, 'sRange'), 1), 'portal.sRange[1] must be a finite number')
      if (a && b && !(r[0] < r[1])) issue(errors, 'invalid_range', joinPath(path, 'sRange'), 'portal.sRange must satisfy sRange[0] < sRange[1]')
    }
  }
  if (hasOwn(value, 'clearWidthM')) checkNumber(value.clearWidthM, joinPath(path, 'clearWidthM'), errors, { label: 'portal.clearWidthM', exclusiveMin: 0, max: 20 })
  if (hasOwn(value, 'clearHeightM')) checkNumber(value.clearHeightM, joinPath(path, 'clearHeightM'), errors, { label: 'portal.clearHeightM', exclusiveMin: 0, max: 20 })
  if (hasOwn(value, 'center')) checkVec3(value.center, joinPath(path, 'center'), errors, 'portal.center')
  if (hasOwn(value, 'yawRad')) checkYaw(value.yawRad, joinPath(path, 'yawRad'), errors, 'portal.yawRad')
  if (hasOwn(value, 'passable') && typeof value.passable !== 'boolean') issue(errors, 'expected_boolean', joinPath(path, 'passable'), 'portal.passable must be a boolean')
  if (hasOwn(value, 'featureId')) checkPatternString(value.featureId, joinPath(path, 'featureId'), errors, 'portal.featureId', ID_PATTERN)
  if (hasOwn(value, 'sourceRef')) validateSourceRef(value.sourceRef, joinPath(path, 'sourceRef'), ctx)
  if (hasOwn(value, 'notes')) {
    if (typeof value.notes !== 'string') issue(errors, 'expected_string', joinPath(path, 'notes'), 'portal.notes must be a string')
    else if (value.notes.length > 400) issue(errors, 'string_length', joinPath(path, 'notes'), 'portal.notes length must be <= 400')
  }
  return id
}

function validateProxy(value: unknown, index: number, ctx: ValidationCtx, state: ShapeValidationState, portalIds: Set<string>, seenProxyIds: Set<string>): void {
  const errors = ctx.errors
  const path = '/proxies/' + index
  if (!isRecord(value)) {
    issue(errors, 'expected_object', path, 'proxy must be an object')
    return
  }
  checkClosedObject(value, PROXY_KEYS, path, errors, 'proxy')
  checkRequired(value, PROXY_REQUIRED, path, errors, 'proxy')

  if (hasOwn(value, 'id') && checkPatternString(value.id, joinPath(path, 'id'), errors, 'proxy.id', ID_PATTERN)) {
    if (seenProxyIds.has(value.id)) issue(errors, 'duplicate_proxy_id', joinPath(path, 'id'), 'duplicate proxy id in document: ' + value.id)
    seenProxyIds.add(value.id)
  }
  if (hasOwn(value, 'kind')) checkPatternString(value.kind, joinPath(path, 'kind'), errors, 'proxy.kind', KIND_PATTERN)

  let semantic: ColliderSemantic | null = null
  if (hasOwn(value, 'semantic')) {
    if (isColliderSemantic(value.semantic)) semantic = value.semantic
    else issue(errors, 'invalid_enum', joinPath(path, 'semantic'), 'proxy.semantic must be ground|solid|rail|door|water|trigger')
  }

  if (hasOwn(value, 'layer')) {
    const layer = value.layer
    if (!isFiniteNumber(layer) || !Number.isInteger(layer)) {
      issue(errors, 'expected_integer', joinPath(path, 'layer'), 'proxy.layer must be an integer membership bit')
    } else if (!LAYER_VALUES.includes(layer)) {
      issue(errors, 'invalid_enum', joinPath(path, 'layer'), 'proxy.layer must be one of 1,2,4,8,16,32 (got ' + layer + ')')
    } else if (semantic && layer !== SEMANTIC_LAYER[semantic]) {
      issue(errors, 'semantic_layer_mismatch', joinPath(path, 'layer'), 'semantic "' + semantic + '" requires layer ' + SEMANTIC_LAYER[semantic] + ' (got ' + layer + ')')
    }
  }
  if (hasOwn(value, 'mask')) {
    const mask = value.mask
    if (!isFiniteNumber(mask) || !Number.isInteger(mask)) {
      issue(errors, 'expected_integer', joinPath(path, 'mask'), 'proxy.mask must be an integer contact bitmask')
    } else if (!MASK_VALUES.includes(mask)) {
      issue(errors, 'invalid_enum', joinPath(path, 'mask'), 'proxy.mask must be 3840 (blocking) or 768 (sensor) (got ' + mask + ')')
    } else if (semantic && mask !== SEMANTIC_MASK[semantic]) {
      issue(errors, 'semantic_mask_mismatch', joinPath(path, 'mask'), 'semantic "' + semantic + '" requires mask ' + SEMANTIC_MASK[semantic] + ' (got ' + mask + ')')
    }
  }

  let shapeType: string | null = null
  if (hasOwn(value, 'shape')) shapeType = validateShape(value.shape, joinPath(path, 'shape'), ctx, state)

  if (hasOwn(value, 'sourceRef')) validateSourceRef(value.sourceRef, joinPath(path, 'sourceRef'), ctx)

  if (hasOwn(value, 'portalId')) {
    if (checkPatternString(value.portalId, joinPath(path, 'portalId'), errors, 'proxy.portalId', ID_PATTERN)) {
      if (!portalIds.has(value.portalId)) issue(errors, 'portal_ref_not_found', joinPath(path, 'portalId'), 'proxy.portalId "' + value.portalId + '" does not match any portals[].id in this document')
    }
    if (semantic && semantic !== 'door') issue(ctx.warnings, 'portal_id_on_non_door', joinPath(path, 'portalId'), 'portalId is only meaningful for semantic "door" (got semantic "' + semantic + '")')
  } else if (semantic === 'door') {
    issue(errors, 'door_portal_missing', joinPath(path, 'portalId'), 'semantic "door" proxies require portalId referencing portals[].id in this document')
  }

  if (hasOwn(value, 'featureId')) checkPatternString(value.featureId, joinPath(path, 'featureId'), errors, 'proxy.featureId', ID_PATTERN)
  if (hasOwn(value, 'groupId')) checkPatternString(value.groupId, joinPath(path, 'groupId'), errors, 'proxy.groupId', ID_PATTERN)

  if (hasOwn(value, 'notes')) {
    if (typeof value.notes !== 'string') issue(errors, 'expected_string', joinPath(path, 'notes'), 'proxy.notes must be a string')
    else if (value.notes.length > 400) issue(errors, 'string_length', joinPath(path, 'notes'), 'proxy.notes length must be <= 400')
  }
  if (shapeType === 'trimesh') {
    if (!hasOwn(value, 'notes')) {
      issue(errors, 'trimesh_notes_required', joinPath(path, 'notes'), 'trimesh proxy requires notes (>= 8 chars) explaining why it is dedicated collision geometry')
    } else if (typeof value.notes === 'string' && value.notes.length < 8) {
      issue(errors, 'trimesh_notes_too_short', joinPath(path, 'notes'), 'trimesh proxy notes must be >= 8 chars explaining why it is dedicated collision geometry')
    }
  }
}

// ---------------------------------------------------------------------------
// 6. Public entry points
// ---------------------------------------------------------------------------

/**
 * Validate one collider-proxy document value (parsed JSON object).
 * Returns errors + warnings; never throws for malformed data.
 */
export function validateColliderProxyDocument(input: unknown, options: ColliderProxyValidationOptions = {}): ValidationResult {
  const ctx = createCtx(options)
  const errors = ctx.errors
  if (!isRecord(input)) {
    issue(errors, 'expected_object', '', 'collider-proxy document must be a JSON object')
    return { ok: false, errors, warnings: ctx.warnings }
  }
  const doc = input
  checkClosedObject(doc, TOP_LEVEL_KEYS, '', errors, 'collider-proxy document')
  checkRequired(doc, TOP_LEVEL_REQUIRED, '', errors, 'collider-proxy document')

  if (hasOwn(doc, 'schemaVersion') && doc.schemaVersion !== COLLIDER_PROXY_SCHEMA_VERSION) {
    issue(errors, 'invalid_const', '/schemaVersion', 'schemaVersion must be "' + COLLIDER_PROXY_SCHEMA_VERSION + '" (got ' + JSON.stringify(doc.schemaVersion) + ')')
  }
  if (hasOwn(doc, 'cellId')) checkPatternString(doc.cellId, '/cellId', errors, 'cellId', ID_PATTERN)
  if (hasOwn(doc, 'routeId')) checkPatternString(doc.routeId, '/routeId', errors, 'routeId', ID_PATTERN)

  if (hasOwn(doc, 's')) {
    const s = doc.s
    if (!Array.isArray(s) || s.length !== 2) {
      issue(errors, 'expected_span', '/s', 's must be [s0, s1]')
    } else {
      const a = isFiniteNumber(s[0])
      const b = isFiniteNumber(s[1])
      if (!a) issue(errors, 'expected_number', '/s/0', 's[0] must be a finite number')
      if (!b) issue(errors, 'expected_number', '/s/1', 's[1] must be a finite number')
      if (a && b && !(s[0] < s[1])) issue(errors, 'invalid_range', '/s', 's must satisfy s[0] < s[1]')
    }
  }
  if (hasOwn(doc, 'units') && doc.units !== COLLIDER_PROXY_UNITS) {
    issue(errors, 'invalid_const', '/units', 'units must be "' + COLLIDER_PROXY_UNITS + '" (got ' + JSON.stringify(doc.units) + ')')
  }
  if (hasOwn(doc, 'overlapM')) checkNumber(doc.overlapM, '/overlapM', errors, { label: 'overlapM', min: 0, max: 2.5 })
  if (hasOwn(doc, 'generator')) checkStringLength(doc.generator, '/generator', errors, 'generator', 1, 200)

  if (hasOwn(doc, 'notes')) {
    const notes = doc.notes
    if (!Array.isArray(notes)) issue(errors, 'expected_array', '/notes', 'notes must be an array of strings')
    else {
      if (notes.length > 32) issue(errors, 'too_many_items', '/notes', 'notes maxItems is 32 (got ' + notes.length + ')')
      for (let i = 0; i < notes.length; i++) {
        if (typeof notes[i] !== 'string') issue(errors, 'expected_string', '/notes/' + i, 'notes[' + i + '] must be a string')
      }
    }
  }

  const portalIds = new Set<string>()
  if (hasOwn(doc, 'portals')) {
    const portals = doc.portals
    if (!Array.isArray(portals)) {
      issue(errors, 'expected_array', '/portals', 'portals must be an array')
    } else {
      if (portals.length > 64) issue(errors, 'too_many_items', '/portals', 'portals maxItems is 64 (got ' + portals.length + ')')
      const seenPortalIds = new Set<string>()
      for (let i = 0; i < portals.length; i++) {
        const id = validatePortal(portals[i], i, ctx)
        if (id) {
          if (seenPortalIds.has(id)) issue(errors, 'duplicate_portal_id', '/portals/' + i + '/id', 'duplicate portal id in document: ' + id)
          seenPortalIds.add(id)
          portalIds.add(id)
        }
      }
    }
  }

  const state: ShapeValidationState = { trimeshCount: 0, trimeshTriangles: 0 }
  if (hasOwn(doc, 'proxies')) {
    const proxies = doc.proxies
    if (!Array.isArray(proxies)) {
      issue(errors, 'expected_array', '/proxies', 'proxies must be an array')
    } else {
      if (proxies.length < 1) issue(errors, 'too_few_items', '/proxies', 'proxies needs at least 1 item')
      if (proxies.length > 20000) issue(errors, 'too_many_items', '/proxies', 'proxies maxItems is 20000 (got ' + proxies.length + ')')
      const seenProxyIds = new Set<string>()
      for (let i = 0; i < proxies.length; i++) validateProxy(proxies[i], i, ctx, state, portalIds, seenProxyIds)
      if (state.trimeshTriangles > TRIMESH_MAX_TRIANGLES_PER_CELL) {
        issue(errors, 'trimesh_cell_tri_budget_exceeded', '/proxies', 'single-cell trimesh triangle budget is 4096 (got ' + state.trimeshTriangles + ')')
      }
      if (state.trimeshCount > 0) {
        issue(ctx.warnings, 'trimesh_present', '/proxies', 'document contains ' + state.trimeshCount + ' trimesh proxy(ies), ' + state.trimeshTriangles + ' triangle(s); initial B2 migration expects 0 — QA report must list each reason (Q-10)')
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings: ctx.warnings }
}

/**
 * Parse + validate. Accepts an already-parsed object or a JSON string.
 * Throws ColliderProxyValidationError (with .errors) when invalid; returns the typed document when valid.
 */
export function parseColliderProxyDocument(input: unknown, options: ColliderProxyValidationOptions = {}): ColliderProxyDocument {
  let value = input
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new ColliderProxyValidationError([{ code: 'invalid_json', path: '', message: 'document is not valid JSON: ' + msg }])
    }
  }
  const result = validateColliderProxyDocument(value, options)
  if (!result.ok) throw new ColliderProxyValidationError(result.errors)
  return value as ColliderProxyDocument
}

/**
 * Structural validation plus the static (non-sampling, non-Havok) QA thresholds that can be
 * evaluated from one document alone:
 *   - Q-04/O-10 min overlapM >= 0.5
 *   - Q-06 passable portal hard thresholds clearWidthM >= 1.5, clearHeightM >= 2.0
 *   - Q-06 soft s-window check (warning when |s - sRange| > 1)
 *   - Q-07e ONLY for ground ramps whose kind === stairRampKind (default 'stair-ramp'): adjacent
 *     station Δs > 0.05 and |Δy| <= 0.30. Pairs touching a boundary station (first/last station
 *     = sLo/sHi) are exempt when exemptStairBoundaryStations !== false (B2-adoption-plan F-05).
 *   - Q-07f all ground ramps: slope <= 50°
 *   - Q-10 requireZeroTrimesh option
 * Sampling-based Q-04 coverage, Q-05 clearance, Q-06 measured width/height, Q-07a-d/g/h and
 * Q-08/Q-09 physics remain a separate QA harness.
 */
export function validateColliderProxyQa(input: unknown, options: ColliderProxyQaOptions = {}): ValidationResult {
  const structural = validateColliderProxyDocument(input, options)
  const errors = structural.errors.slice()
  const warnings = structural.warnings.slice()
  if (errors.length > 0) return { ok: false, errors, warnings }

  const doc = input as ColliderProxyDocument
  const minOverlap = options.minOverlapM ?? MIN_OVERLAP_M
  if (doc.overlapM < minOverlap) {
    issue(errors, 'qa_overlap_too_small', '/overlapM', 'overlapM ' + doc.overlapM + ' < ' + minOverlap + ' (Q-04 requires at least 0.5 m seam overlap)')
  }

  const minW = options.portalMinWidthM ?? PORTAL_MIN_WIDTH_M
  const minH = options.portalMinHeightM ?? PORTAL_MIN_HEIGHT_M
  for (let i = 0; i < doc.portals.length; i++) {
    const p = doc.portals[i]
    if (!p.passable) continue
    if (p.clearWidthM < minW) issue(errors, 'qa_portal_too_narrow', '/portals/' + i + '/clearWidthM', 'passable portal ' + p.id + ' clearWidthM ' + p.clearWidthM + ' < ' + minW + ' (Q-06)')
    if (p.clearHeightM < minH) issue(errors, 'qa_portal_too_low', '/portals/' + i + '/clearHeightM', 'passable portal ' + p.id + ' clearHeightM ' + p.clearHeightM + ' < ' + minH + ' (Q-06)')
    if (p.s < p.sRange[0] - 1 || p.s > p.sRange[1] + 1) {
      issue(warnings, 'qa_portal_s_out_of_window', '/portals/' + i + '/s', 'portal ' + p.id + ' s=' + p.s + ' lies more than 1 m outside sRange [' + p.sRange[0] + ', ' + p.sRange[1] + '] (Q-06 soft check)')
    }
  }

  const maxSlope = options.maxSlopeDeg ?? MAX_SLOPE_DEG
  const stairKind = options.stairRampKind ?? STAIR_RAMP_KIND
  const exemptBoundary = options.exemptStairBoundaryStations !== false
  for (let i = 0; i < doc.proxies.length; i++) {
    const proxy = doc.proxies[i]
    if (proxy.semantic !== 'ground' || proxy.shape.type !== 'ramp') continue
    const s = proxy.shape.rows.s
    const y = proxy.shape.rows.y
    const isStairRamp = proxy.kind === stairKind
    const boundary = isStairRamp && exemptBoundary ? new Set(rampBoundaryStationIndices(proxy.shape.rows)) : null
    for (let k = 1; k < s.length; k++) {
      const ds = s[k] - s[k - 1]
      const dy = y[k] - y[k - 1]
      const absDy = Math.abs(dy)
      if (!(ds > 0)) continue
      const where = '/proxies/' + i + '/shape/rows/s/' + k
      const boundaryPair = boundary !== null && (boundary.has(k - 1) || boundary.has(k))
      if (isStairRamp && !boundaryPair) {
        if (ds <= 0.05) issue(errors, 'qa_ramp_station_spacing', where, 'stair-ramp station pair ' + (k - 1) + '→' + k + ' Δs=' + ds + ' <= 0.05 m (Q-07e requires > 0.05)')
        if (absDy > 0.30) issue(errors, 'qa_ramp_step_dy_exceeded', where, 'stair-ramp station pair ' + (k - 1) + '→' + k + ' |Δy|=' + absDy + ' > 0.30 m (Q-07e)')
      }
      const angle = Math.atan2(absDy, ds) * 180 / Math.PI
      if (angle > maxSlope) issue(errors, 'qa_ramp_slope_exceeded', where, 'ground ramp slope ' + angle.toFixed(2) + '° > ' + maxSlope + '° at station ' + k + ' (Q-07f)')
    }
  }

  if (options.requireZeroTrimesh) {
    const tris = doc.proxies.filter((p) => p.shape.type === 'trimesh')
    if (tris.length > 0) issue(errors, 'qa_trimesh_forbidden', '/proxies', 'requireZeroTrimesh: document has ' + tris.length + ' trimesh proxy(ies); B2 initial migration must be 0')
  }

  return { ok: errors.length === 0, errors, warnings }
}

// ---------------------------------------------------------------------------
// 7. Small summaries used by the CLI report
// ---------------------------------------------------------------------------

export interface ColliderProxyDocumentSummary {
  cellId: string
  routeId: string
  s: [number, number]
  overlapM: number
  proxies: number
  portals: number
  semanticCounts: Record<ColliderSemantic, number>
  shapeCounts: Record<ColliderShapeType, number>
  trimeshProxies: number
  trimeshTriangles: number
}

export function countProxiesBySemantic(proxies: readonly Pick<ColliderProxy, 'semantic'>[]): Record<ColliderSemantic, number> {
  const counts: Record<ColliderSemantic, number> = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  for (const p of proxies) if (isColliderSemantic(p.semantic)) counts[p.semantic] += 1
  return counts
}

export function summarizeColliderProxyDocument(doc: ColliderProxyDocument): ColliderProxyDocumentSummary {
  const shapeCounts: Record<ColliderShapeType, number> = { box: 0, cylinder: 0, capsule: 0, convex: 0, ramp: 0, trimesh: 0 }
  let trimeshProxies = 0
  let trimeshTriangles = 0
  for (const p of doc.proxies) {
    const t = p.shape?.type
    if (t && t in shapeCounts) shapeCounts[t] += 1
    if (t === 'trimesh') {
      trimeshProxies += 1
      trimeshTriangles += Array.isArray(p.shape.indices) ? p.shape.indices.length : 0
    }
  }
  return {
    cellId: doc.cellId,
    routeId: doc.routeId,
    s: doc.s,
    overlapM: doc.overlapM,
    proxies: doc.proxies.length,
    portals: doc.portals.length,
    semanticCounts: countProxiesBySemantic(doc.proxies),
    shapeCounts,
    trimeshProxies,
    trimeshTriangles,
  }
}
