/**
 * PANORAMA P2 — 沿途植被 / roadside vegetation (task-106).
 *
 * Thin-instanced, purely-visual roadside dressing along the full Taishan route:
 *   pine (松) · broadleaf · cypress (古柏) · shrub · grass tuft · rock · stone lantern (石灯)
 *
 * 8 s-zones (~1.24 km each) are fetched lazily around the player's route progress and each
 * zone owns its own thin-instance meshes; only the active window (current zone ± 1) is
 * enabled, so walking / teleporting streams the vegetation in and out by s.  All placement
 * comes from public/data/landscape/vegetation/*.json, baked by scripts/build-landscape.mjs:
 * deterministic, outside the 7.4 m corridor and outside every world.v3 attraction bounds.
 *
 * No Havok body, no collider, no navigation, no picking, no shadow: visual only.
 * Geometry is low-poly vertex-coloured (one shared StandardMaterial, no textures) and
 * instanced with mesh.thinInstanceSetBuffer(`matrix`).  High tier uses the full baked set;
 * the standard tier keeps ~65 % via a deterministic subsample; ?landscapeDensity scales it.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import type { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/core/Meshes/thinInstanceMesh.js'
import type { LandscapeTier } from './landscapeBackdrop'
import { createAncientPines, type AncientPines, type AncientPineSnapshot } from './ancientPines.ts'

export const VEGETATION_SCHEMA = 'taishan-vegetation-1'
export const VEGETATION_KINDS = ['pine', 'broadleaf', 'cypress', 'shrub', 'grass', 'rock', 'lantern'] as const
export type VegetationKind = (typeof VEGETATION_KINDS)[number]

/** Distance the base geometry sinks into the terrain (metres at scale 1). */
export const VEGETATION_SINK_M: Readonly<Record<VegetationKind, number>> = {
  pine: 0.22, broadleaf: 0.18, cypress: 0.16, shrub: 0.12, grass: 0.04, rock: 0.32, lantern: 0.05,
}

// ---------------------------------------------------------------------------
// Tiny vertex-colour geometry kit (pure arrays; no Babylon needed until applyToMesh)
// ---------------------------------------------------------------------------

type RGB = readonly [number, number, number]

export interface VegetationGeometry {
  kind: VegetationKind
  positions: Float32Array
  colors: Float32Array
  indices: Uint32Array
  triangleCount: number
  vertexCount: number
  /** Coarse size (w, h) for diagnostics. */
  size: { width: number; height: number }
}

class GeoBuilder {
  positions: number[] = []
  colors: number[] = []
  indices: number[] = []

  vertex(x: number, y: number, z: number, c: RGB): number {
    const i = this.positions.length / 3
    this.positions.push(x, y, z)
    this.colors.push(c[0], c[1], c[2], 1)
    return i
  }

  tri(a: number, b: number, c: number): void { this.indices.push(a, b, c) }
}

const TAU = Math.PI * 2

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function scaleRgb(c: RGB, k: number): RGB {
  return [Math.min(1, Math.max(0, c[0] * k)), Math.min(1, Math.max(0, c[1] * k)), Math.min(1, Math.max(0, c[2] * k))]
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

interface CylinderOptions {
  cx?: number; cz?: number
  y0: number; y1: number
  r0: number; r1: number
  sides: number
  color: RGB
  topColor?: RGB
  leanX?: number; leanZ?: number
  rot?: number
  capTop?: boolean
}

/** Tapered cylinder with outward winding (normals come from VertexData.ComputeNormals). */
function addCylinder(g: GeoBuilder, o: CylinderOptions): void {
  const cx = o.cx ?? 0, cz = o.cz ?? 0
  const rot = o.rot ?? 0
  const leanX = o.leanX ?? 0, leanZ = o.leanZ ?? 0
  const bottom: number[] = [], top: number[] = []
  for (let i = 0; i < o.sides; i++) {
    const a = rot + (i / o.sides) * TAU
    const c = Math.cos(a), s = Math.sin(a)
    bottom.push(g.vertex(cx + c * o.r0, o.y0, cz + s * o.r0, o.color))
    top.push(g.vertex(cx + c * o.r1 + leanX, o.y1, cz + s * o.r1 + leanZ, o.topColor ?? o.color))
  }
  for (let i = 0; i < o.sides; i++) {
    const j = (i + 1) % o.sides
    g.tri(bottom[i], bottom[j], top[j])
    g.tri(bottom[i], top[j], top[i])
  }
  if (o.capTop) {
    const c = g.vertex(cx + leanX, o.y1, cz + leanZ, o.topColor ?? o.color)
    for (let i = 0; i < o.sides; i++) g.tri(c, top[i], top[(i + 1) % o.sides])
  }
}

interface ConeOptions {
  cx?: number; cz?: number
  y: number; height: number; radius: number
  sides: number
  color: RGB
  apexColor?: RGB
  baseColor?: RGB
  apexDx?: number; apexDz?: number
  rot?: number
  cap?: boolean
}

/** Cone roof / conifer tier: apex + ring, outward winding, optional darker underside fan. */
function addCone(g: GeoBuilder, o: ConeOptions): void {
  const cx = o.cx ?? 0, cz = o.cz ?? 0
  const rot = o.rot ?? 0
  const apex = g.vertex(cx + (o.apexDx ?? 0), o.y + o.height, cz + (o.apexDz ?? 0), o.apexColor ?? o.color)
  const ring: number[] = []
  for (let i = 0; i < o.sides; i++) {
    const a = rot + (i / o.sides) * TAU
    ring.push(g.vertex(cx + Math.cos(a) * o.radius, o.y, cz + Math.sin(a) * o.radius, o.color))
  }
  for (let i = 0; i < o.sides; i++) g.tri(apex, ring[i], ring[(i + 1) % o.sides])
  if (o.cap !== false) {
    // separate cap ring vertices so the smooth side normals are not polluted by the down-facing cap
    const capRing: number[] = []
    for (let i = 0; i < o.sides; i++) {
      const a = rot + (i / o.sides) * TAU
      capRing.push(g.vertex(cx + Math.cos(a) * o.radius, o.y, cz + Math.sin(a) * o.radius, o.baseColor ?? scaleRgb(o.color, 0.55)))
    }
    const c = g.vertex(cx, o.y, cz, o.baseColor ?? scaleRgb(o.color, 0.55))
    for (let i = 0; i < o.sides; i++) g.tri(c, capRing[(i + 1) % o.sides], capRing[i])
  }
}

interface IcoOptions {
  cx?: number; cy?: number; cz?: number
  rx: number; ry: number; rz: number
  color: RGB
  seed: number
  jitter?: number
  /** Lower/upper shading tint: faces facing down are darkened, faces facing up brightened. */
  shade?: number
}

const ICO_T = (1 + Math.sqrt(5)) / 2
const ICO_BASE: ReadonlyArray<readonly [number, number, number]> = [
  [-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0],
  [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T],
  [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1],
]
const ICO_FACES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]

/** Faceted low-poly blob (jittered icosahedron), flat-shaded per face. */
function addIco(g: GeoBuilder, o: IcoOptions): void {
  const cx = o.cx ?? 0, cy = o.cy ?? 0, cz = o.cz ?? 0
  const jitter = o.jitter ?? 0.16
  const shade = o.shade ?? 0.22
  const verts: Array<[number, number, number]> = ICO_BASE.map((v, i) => {
    const k = 1 + jitter * (hash01(i * 7.13 + o.seed * 13.7) - 0.5) * 2
    const len = Math.hypot(v[0], v[1], v[2])
    return [(v[0] / len) * k, (v[1] / len) * k, (v[2] / len) * k]
  }).map((p, i) => [p[0] * o.rx, p[1] * o.ry, p[2] * o.rz] as [number, number, number])
  for (let f = 0; f < ICO_FACES.length; f++) {
    const fi = ICO_FACES[f]
    let p0 = verts[fi[0]], p1 = verts[fi[1]], p2 = verts[fi[2]]
    let ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2]
    let vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const cxm = (p0[0] + p1[0] + p2[0]) / 3, cym = (p0[1] + p1[1] + p2[1]) / 3, czm = (p0[2] + p1[2] + p2[2]) / 3
    // standard (right-handed) cross above; ComputeNormals uses the opposite sign, so make
    // the standard cross point INWARD to get outward vertex normals after ComputeNormals.
    if (nx * cxm + ny * (cym) + nz * czm > 0) { p1 = verts[fi[2]]; p2 = verts[fi[1]] }
    const nlen = Math.hypot(nx, ny, nz) || 1
    const nyN = ny / nlen
    const k = 1 + shade * (Math.max(0, nyN) - 0.35) + 0.08 * (hash01(f * 3.17 + o.seed * 5.9) - 0.5)
    const c = scaleRgb(o.color, k)
    const a = g.vertex(cx + p0[0], cy + p0[1], cz + p0[2], c)
    const b = g.vertex(cx + p1[0], cy + p1[1], cz + p1[2], c)
    const d = g.vertex(cx + p2[0], cy + p2[1], cz + p2[2], c)
    g.tri(a, b, d)
  }
}

/** Flat quad with explicit outward direction (for boxy stone parts). */
function addQuad(g: GeoBuilder, a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], color: RGB, outward: [number, number, number]): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
  let pts = [a, b, c, d]
  if (nx * outward[0] + ny * outward[1] + nz * outward[2] > 0) pts = [a, d, c, b]
  const i0 = g.vertex(pts[0][0], pts[0][1], pts[0][2], color)
  const i1 = g.vertex(pts[1][0], pts[1][1], pts[1][2], color)
  const i2 = g.vertex(pts[2][0], pts[2][1], pts[2][2], color)
  const i3 = g.vertex(pts[3][0], pts[3][1], pts[3][2], color)
  g.tri(i0, i1, i2); g.tri(i0, i2, i3)
}

/** Axis-aligned box with flat shaded faces and no bottom (except optional). */
function addBox(g: GeoBuilder, cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, color: RGB, opts: { top?: boolean; bottom?: boolean; topColor?: RGB } = {}): void {
  const hx = sx / 2, hz = sz / 2
  const x0 = cx - hx, x1 = cx + hx, z0 = cz - hz, z1 = cz + hz, y1 = y0 + sy
  const topColor = opts.topColor ?? scaleRgb(color, 1.08)
  addQuad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, [0, 0, -1]) // south face ... see note below
  addQuad(g, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, [0, 0, 1])
  addQuad(g, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], scaleRgb(color, 0.94), [1, 0, 0])
  addQuad(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], scaleRgb(color, 0.9), [-1, 0, 0])
  if (opts.top !== false) addQuad(g, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], topColor, [0, 1, 0])
  if (opts.bottom) addQuad(g, [x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], scaleRgb(color, 0.65), [0, -1, 0])
}

/** Four-sided pyramid roof (stone lantern): apex over a rectangular eave. */
function addPyramid(g: GeoBuilder, cx: number, y: number, cz: number, half: number, height: number, color: RGB, apexColor: RGB): void {
  const apexY = y + height
  const apex = g.vertex(cx, apexY, cz, apexColor)
  const corners: Array<[number, number, number]> = [[cx - half, y, cz - half], [cx + half, y, cz - half], [cx + half, y, cz + half], [cx - half, y, cz + half]]
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4]
    const va = g.vertex(a[0], a[1], a[2], color)
    const vb = g.vertex(b[0], b[1], b[2], color)
    // outward winding: test standard normal vs. outward (a+b)/2 - center (xz)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx2 = cx - a[0], vy2 = apexY - a[1], vz2 = cz - a[2]
    const nx = uy * vz2 - uz * vy2, nz = ux * vy2 - uy * vx2
    const ox = (a[0] + b[0]) / 2 - cx, oz = (a[2] + b[2]) / 2 - cz
    if (nx * ox + nz * oz > 0) g.tri(va, apex, vb)
    else g.tri(va, vb, apex)
  }
  // eave underside
  const c0 = g.vertex(cx, y, cz, scaleRgb(color, 0.55))
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4]
    const va = g.vertex(a[0], a[1], a[2], scaleRgb(color, 0.6))
    const vb = g.vertex(b[0], b[1], b[2], scaleRgb(color, 0.6))
    g.tri(c0, vb, va)
  }
}

function buildPineGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  const trunk: RGB = [0.23, 0.16, 0.095]
  addCylinder(g, { y0: 0, y1: 2.7, r0: 0.27, r1: 0.12, sides: 5, color: scaleRgb(trunk, 0.8), topColor: trunk, leanX: 0.08 })
  const dark: RGB = [0.10, 0.21, 0.105]
  const mid: RGB = [0.125, 0.25, 0.12]
  addCone(g, { y: 2.1, height: 2.65, radius: 2.55, sides: 7, color: dark, apexColor: [0.16, 0.3, 0.15], apexDx: 0.18, rot: 0.2 })
  addCone(g, { y: 3.55, height: 2.5, radius: 1.95, sides: 6, color: mid, apexColor: [0.18, 0.33, 0.16], apexDx: -0.12, rot: 0.6 })
  addCone(g, { y: 5.05, height: 2.2, radius: 1.24, sides: 5, color: [0.14, 0.275, 0.13], apexColor: [0.2, 0.36, 0.17], apexDx: 0.05, rot: 0.9 })
  return finishGeometry('pine', g, { width: 5.1, height: 7.25 })
}

function buildBroadleafGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  addCylinder(g, { y0: 0, y1: 2.6, r0: 0.25, r1: 0.13, sides: 5, color: [0.21, 0.155, 0.095], topColor: [0.25, 0.18, 0.11] })
  addIco(g, { cx: 0, cy: 3.65, cz: 0, rx: 2.0, ry: 1.65, rz: 1.9, color: [0.2, 0.35, 0.135], seed: 3, jitter: 0.2 })
  addIco(g, { cx: 1.05, cy: 2.95, cz: 0.45, rx: 1.2, ry: 1.05, rz: 1.25, color: [0.17, 0.31, 0.12], seed: 7, jitter: 0.2 })
  addIco(g, { cx: -1.0, cy: 3.15, cz: -0.35, rx: 1.3, ry: 1.1, rz: 1.25, color: [0.19, 0.33, 0.13], seed: 11, jitter: 0.2 })
  return finishGeometry('broadleaf', g, { width: 4.2, height: 5.35 })
}

function buildCypressGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  addCylinder(g, { y0: 0, y1: 1.7, r0: 0.26, r1: 0.17, sides: 5, color: [0.19, 0.14, 0.09], topColor: [0.22, 0.16, 0.1] })
  addCone(g, { y: 0.85, height: 4.9, radius: 1.42, sides: 6, color: [0.075, 0.165, 0.095], apexColor: [0.11, 0.22, 0.12], rot: 0.3 })
  addCone(g, { y: 2.85, height: 5.0, radius: 1.12, sides: 6, color: [0.085, 0.185, 0.105], apexColor: [0.13, 0.245, 0.13], rot: 0.8 })
  addCone(g, { y: 4.85, height: 3.95, radius: 0.78, sides: 5, color: [0.095, 0.2, 0.11], apexColor: [0.15, 0.27, 0.14], rot: 0.1 })
  return finishGeometry('cypress', g, { width: 2.84, height: 8.8 })
}

function buildShrubGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  addIco(g, { cx: 0, cy: 0.55, cz: 0, rx: 0.88, ry: 0.62, rz: 0.82, color: [0.19, 0.33, 0.135], seed: 21, jitter: 0.24 })
  addIco(g, { cx: 0.5, cy: 0.4, cz: 0.2, rx: 0.55, ry: 0.44, rz: 0.55, color: [0.16, 0.29, 0.12], seed: 22, jitter: 0.24 })
  return finishGeometry('shrub', g, { width: 1.9, height: 1.2 })
}

function buildGrassGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  const blades = 7
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * TAU + hash01(b * 3.1 + 4.2) * 0.8
    const dirX = Math.cos(a), dirZ = Math.sin(a)
    const perpX = -dirZ, perpZ = dirX
    const baseR = 0.1 + hash01(b * 5.7 + 1.3) * 0.14
    const bx = dirX * baseR, bz = dirZ * baseR
    const height = 0.42 + hash01(b * 7.9 + 2.7) * 0.32
    const lean = 0.18 + hash01(b * 11.3 + 6.1) * 0.24
    const w0 = 0.05 + hash01(b * 2.3 + 9.1) * 0.025
    const baseC: RGB = [0.115, 0.2, 0.085]
    const tipC: RGB = [0.33, 0.44, 0.17]
    const v0 = g.vertex(bx - perpX * w0, 0, bz - perpZ * w0, baseC)
    const v1 = g.vertex(bx + perpX * w0, 0, bz + perpZ * w0, baseC)
    const tx = bx + dirX * lean, tz = bz + dirZ * lean
    const v2 = g.vertex(tx - perpX * 0.012, height, tz - perpZ * 0.012, tipC)
    const v3 = g.vertex(tx + perpX * 0.012, height, tz + perpZ * 0.012, tipC)
    g.tri(v0, v1, v3); g.tri(v0, v3, v2)
  }
  return finishGeometry('grass', g, { width: 0.6, height: 0.75 })
}

function buildRockGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  addIco(g, { cx: 0, cy: 0.34, cz: 0, rx: 0.86, ry: 0.6, rz: 0.78, color: [0.4, 0.39, 0.355], seed: 41, jitter: 0.38, shade: 0.32 })
  return finishGeometry('rock', g, { width: 1.7, height: 0.95 })
}

function buildLanternGeometry(): VegetationGeometry {
  const g = new GeoBuilder()
  const stone: RGB = [0.49, 0.47, 0.42]
  const stoneDark: RGB = [0.38, 0.365, 0.33]
  const warm: RGB = [0.95, 0.68, 0.32]
  // base slab + pedestal + platform
  addBox(g, 0, 0.0, 0, 0.62, 0.16, 0.62, stoneDark, { top: true })
  addBox(g, 0, 0.16, 0, 0.3, 0.52, 0.3, stone, { top: true })
  addBox(g, 0, 0.68, 0, 0.56, 0.1, 0.56, stone, { top: true })
  // fire box: stone body + four warm window insets (slightly proud quads)
  addBox(g, 0, 0.78, 0, 0.38, 0.36, 0.38, stone, { top: true })
  const w = 0.2, y0 = 0.83, y1 = 1.07, ex = 0.191
  addQuad(g, [-w, y0, ex], [w, y0, ex], [w, y1, ex], [-w, y1, ex], warm, [0, 0, 1])
  addQuad(g, [w, y0, -ex], [-w, y0, -ex], [-w, y1, -ex], [w, y1, -ex], warm, [0, 0, -1])
  addQuad(g, [ex, y0, -w], [ex, y0, w], [ex, y1, w], [ex, y1, -w], warm, [1, 0, 0])
  addQuad(g, [-ex, y0, w], [-ex, y0, -w], [-ex, y1, -w], [-ex, y1, w], warm, [-1, 0, 0])
  // roof (pyramid) + finial
  addPyramid(g, 0, 1.14, 0, 0.36, 0.26, stone, [0.56, 0.54, 0.48])
  addBox(g, 0, 1.4, 0, 0.12, 0.1, 0.12, stoneDark, { top: true })
  addBox(g, 0, 1.5, 0, 0.07, 0.14, 0.07, stone, { top: true })
  return finishGeometry('lantern', g, { width: 0.72, height: 1.68 })
}

function finishGeometry(kind: VegetationKind, g: GeoBuilder, size: { width: number; height: number }): VegetationGeometry {
  return {
    kind,
    positions: new Float32Array(g.positions),
    colors: new Float32Array(g.colors),
    indices: new Uint32Array(g.indices),
    triangleCount: g.indices.length / 3,
    vertexCount: g.positions.length / 3,
    size,
  }
}

const geometryCache = new Map<VegetationKind, VegetationGeometry>()

/** Build (and cache) the low-poly vertex-coloured geometry for one vegetation kind. */
export function buildVegetationGeometry(kind: VegetationKind): VegetationGeometry {
  const hit = geometryCache.get(kind)
  if (hit) return hit
  let geo: VegetationGeometry
  switch (kind) {
    case 'pine': geo = buildPineGeometry(); break
    case 'broadleaf': geo = buildBroadleafGeometry(); break
    case 'cypress': geo = buildCypressGeometry(); break
    case 'shrub': geo = buildShrubGeometry(); break
    case 'grass': geo = buildGrassGeometry(); break
    case 'rock': geo = buildRockGeometry(); break
    case 'lantern': geo = buildLanternGeometry(); break
  }
  geometryCache.set(kind, geo)
  return geo
}

/** Compute vertex normals from positions+indices exactly like the Babylon mesh path does. */
export function computeVegetationNormals(geo: VegetationGeometry): Float32Array {
  const normals = new Float32Array(geo.positions.length)
  VertexData.ComputeNormals(geo.positions, geo.indices, normals)
  return normals
}

// ---------------------------------------------------------------------------
// Manifest types
// ---------------------------------------------------------------------------

export interface VegetationZoneManifest {
  id: string
  s0: number
  s1: number
  file: string
  counts?: Record<string, number>
  total?: number
}

export interface VegetationManifest {
  schemaVersion: string
  zoneCount: number
  sMax: number
  zoneLengthM: number
  kindNames: string[]
  zones: VegetationZoneManifest[]
  totals: Record<string, number>
}

/** item row: [kindIndex, s, x, y, z, rotYawRad, scale, heightScale] */
export type VegetationItemRow = [number, number, number, number, number, number, number, number]

interface ZoneFile {
  zoneId: string
  s0: number
  s1: number
  count: number
  items: VegetationItemRow[]
}

// ---------------------------------------------------------------------------
// Runtime snapshot
// ---------------------------------------------------------------------------

export interface VegetationZoneSnapshot {
  id: string
  s0: number
  s1: number
  state: 'idle' | 'loading' | 'loaded' | 'error'
  active: boolean
  meshes: number
  instances: number
  visibleInstances: number
  triangles: number
  error: string | null
}

export interface RoadsideVegetationSnapshot {
  version: 1
  active: boolean
  enabled: boolean
  tier: LandscapeTier
  density: number
  effectiveDensity: number
  zoneCount: number
  zoneLengthM: number
  s: number
  activeZone: number
  activeZones: string[]
  loadedZones: string[]
  loadingZones: string[]
  failedZones: string[]
  meshCount: number
  visibleMeshCount: number
  instanceCount: number
  visibleInstanceCount: number
  visibleTriangles: number
  totalTriangles: number
  byKind: Record<string, { instances: number; visible: number; meshes: number; trianglesPerInstance: number }>
  zones: VegetationZoneSnapshot[]
  loadMs: number
  fetchCount: number
  fetchBytes: number
  errors: string[]
  windowZones: number
  config: { tier: LandscapeTier; density: number; windowZones: number; baseUrl: string }
  /** W11: high-poly ancient pines (null when disabled via ?pines=0 or failed to load manifest). */
  ancientPines: AncientPineSnapshot | null
  ancientPineError: string | null
}

// ---------------------------------------------------------------------------
// RoadsideVegetation
// ---------------------------------------------------------------------------

export interface RoadsideVegetationOptions {
  tier: LandscapeTier
  density: number
  /** Base URL for landscape data (default './data/landscape/'). */
  baseUrl?: string
  /** Number of neighbouring zones loaded on each side (default 1 -> current ± 1). */
  windowZones?: number
  /** W11 泰山古松精模: true (default) attaches the AncientPines runtime; ?pines=0 also disables it. */
  ancientPines?: boolean
  /** Base URL for the baked ancient-pine data (default './data/trees/'). */
  treesBaseUrl?: string
}

function clampInt(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v }

export class RoadsideVegetation {
  readonly scene: Scene
  readonly manifest: VegetationManifest
  readonly material: StandardMaterial
  readonly tier: LandscapeTier
  readonly density: number
  readonly effectiveDensity: number
  readonly windowZones: number
  readonly baseUrl: string
  /** W11: 高模古松 runtime（由 createRoadsideVegetation 一并创建；可为 null）。 */
  readonly ancientPines: AncientPines | null
  readonly ancientPineError: string | null

  private disposed = false
  private enabled = true
  private s = 0
  private lastZone = -1
  private readonly zoneStates: Array<'idle' | 'loading' | 'loaded' | 'error'> = []
  private readonly zoneErrors: Array<string | null> = []
  private readonly zoneItems: Array<VegetationItemRow[] | null> = []
  private readonly zoneMeshes: Array<Array<{ mesh: Mesh; kind: VegetationKind; instances: number; triangles: number }>> = []
  private readonly zonePromises: Array<Promise<void> | null> = []
  private readonly active: boolean[] = []
  private fetchCount = 0
  private fetchBytes = 0
  private loadMs = 0
  private readonly errors: string[] = []

  constructor(scene: Scene, manifest: VegetationManifest, opts: RoadsideVegetationOptions, ancientPines: AncientPines | null = null, ancientPineError: string | null = null) {
    this.scene = scene
    this.manifest = manifest
    this.ancientPines = ancientPines
    this.ancientPineError = ancientPineError
    this.tier = opts.tier
    this.density = opts.density
    this.effectiveDensity = Math.max(0, Math.min(1, opts.density * (opts.tier === 'standard' ? 0.65 : 1)))
    this.windowZones = Math.max(0, Math.min(3, Math.floor(opts.windowZones ?? 1)))
    this.baseUrl = (opts.baseUrl ?? './data/landscape/').replace(/\/?$/, '/')
    const n = manifest.zoneCount
    for (let i = 0; i < n; i++) { this.zoneStates.push('idle'); this.zoneErrors.push(null); this.zoneItems.push(null); this.zoneMeshes.push([]); this.zonePromises.push(null); this.active.push(false) }
    const mat = new StandardMaterial('landscape:vegetation-material', scene)
    mat.diffuseColor = new Color3(1, 1, 1)
    mat.specularColor = new Color3(0.035, 0.035, 0.03)
    mat.specularPower = 8
    mat.ambientColor = new Color3(0.1, 0.12, 0.09)
    mat.backFaceCulling = false
    mat.fogEnabled = true
    mat.maxSimultaneousLights = 4
    this.material = mat
  }

  get isDisposed(): boolean { return this.disposed }
  get activeZoneIndex(): number { return this.lastZone }

  private zoneForS(s: number): number {
    const zl = this.manifest.zoneLengthM
    return clampInt(Math.floor(s / zl), 0, this.manifest.zoneCount - 1)
  }

  private desiredZones(s: number): number[] {
    const z = this.zoneForS(s)
    const out: number[] = []
    for (let i = z - this.windowZones; i <= z + this.windowZones; i++) {
      if (i >= 0 && i < this.manifest.zoneCount) out.push(i)
    }
    return out
  }

  private hashKeep(idx: number, zone: number, kind: number): boolean {
    if (this.effectiveDensity >= 1) return true
    const h = hash01((idx + 1) * 12.9898 + kind * 78.233 + zone * 37.719)
    return h < this.effectiveDensity
  }

  private ensureZone(zi: number): Promise<void> {
    if (this.zoneStates[zi] === 'loaded' || this.zoneStates[zi] === 'error') return Promise.resolve()
    if (this.zonePromises[zi]) return this.zonePromises[zi] as Promise<void>
    const file = this.manifest.zones[zi].file
    this.zoneStates[zi] = 'loading'
    const p = (async () => {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
      try {
        const res = await fetch(this.baseUrl + file)
        if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + file)
        const text = await res.text()
        this.fetchCount += 1
        this.fetchBytes += text.length
        const data = JSON.parse(text) as ZoneFile
        if (!Array.isArray(data.items)) throw new Error('zone file has no items: ' + file)
        this.zoneItems[zi] = data.items
        if (this.disposed) return
        this.buildZoneMeshes(zi)
        this.zoneStates[zi] = 'loaded'
      } catch (error) {
        if (this.disposed) return
        const msg = error instanceof Error ? error.message : String(error)
        this.zoneStates[zi] = 'error'
        this.zoneErrors[zi] = msg
        this.errors.push('vegetation-zone-' + zi + ': ' + msg)
      } finally {
        this.loadMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10 + this.loadMs
        this.zonePromises[zi] = null
      }
    })()
    this.zonePromises[zi] = p
    return p
  }

  private buildZoneMeshes(zi: number): void {
    const items = this.zoneItems[zi] || []
    const grouped: VegetationItemRow[][] = VEGETATION_KINDS.map(() => [])
    for (const row of items) {
      const k = row[0]
      if (k >= 0 && k < grouped.length) grouped[k].push(row)
    }
    for (let k = 0; k < VEGETATION_KINDS.length; k++) {
      const rows = grouped[k]
      if (!rows.length) continue
      const kind = VEGETATION_KINDS[k]
      let kept = rows.filter((_, idx) => this.hashKeep(idx, zi, k))
      // W11: replace fake roadside pines/broadleaf near hero ancient pines (baked exclusion circles)
      if (this.ancientPines && this.ancientPines.exclusions.length && this.ancientPines.exclusionKinds.includes(kind)) {
        const ex = this.ancientPines.exclusions
        kept = kept.filter((row) => {
          for (const e of ex) { const dx = row[2] - e.x, dz = row[4] - e.z; if (dx * dx + dz * dz <= e.r * e.r) return false }
          return true
        })
      }
      if (!kept.length) continue
      const geo = buildVegetationGeometry(kind)
      const vd = new VertexData()
      vd.positions = geo.positions
      vd.indices = geo.indices
      vd.colors = geo.colors
      const normals = new Float32Array(geo.positions.length)
      VertexData.ComputeNormals(geo.positions, geo.indices, normals)
      vd.normals = normals
      const mesh = new Mesh('landscape:veg:' + this.manifest.zones[zi].id + ':' + kind, this.scene)
      vd.applyToMesh(mesh, false)
      mesh.material = this.material
      mesh.isPickable = false
      mesh.checkCollisions = false
      mesh.receiveShadows = false
      mesh.alwaysSelectAsActiveMesh = true
      mesh.metadata = { landscape: true, role: 'vegetation', kind, zoneId: this.manifest.zones[zi].id }
      const mats = new Float32Array(kept.length * 16)
      const sink = VEGETATION_SINK_M[kind]
      for (let i = 0; i < kept.length; i++) {
        const row = kept[i]
        const x = row[2], y = row[3], z = row[4], rot = row[5], sc = row[6], hs = row[7]
        const m = Matrix.Compose(
          new Vector3(sc, sc * hs, sc),
          Quaternion.RotationYawPitchRoll(rot, 0, 0),
          new Vector3(x, y - sink * sc, z),
        )
        m.copyToArray(mats, i * 16)
      }
      mesh.thinInstanceSetBuffer('matrix', mats, 16, true)
      mesh.setEnabled(this.enabled && this.active[zi])
      this.zoneMeshes[zi].push({ mesh, kind, instances: kept.length, triangles: geo.triangleCount * kept.length })
    }
  }

  private applyZoneVisibility(): void {
    for (let zi = 0; zi < this.zoneMeshes.length; zi++) {
      const on = this.enabled && this.active[zi]
      for (const entry of this.zoneMeshes[zi]) entry.mesh.setEnabled(on)
    }
  }

  private setActiveZones(zones: number[]): void {
    for (let i = 0; i < this.active.length; i++) this.active[i] = false
    for (const z of zones) this.active[z] = true
    this.applyZoneVisibility()
  }

  /**
   * Sync hook: called every rendered frame with the player's current route s.
   * Only when the zone (or active window) changes does it start loading / toggle meshes.
   */
  tick(s: number): void {
    if (this.disposed) return
    if (!Number.isFinite(s)) return
    this.s = s
    const z = this.zoneForS(s)
    if (z !== this.lastZone) {
      this.lastZone = z
      const desired = this.desiredZones(s)
      this.setActiveZones(desired)
      for (const zi of desired) {
        if (this.zoneStates[zi] === 'idle') void this.ensureZone(zi)
      }
    }
    // W11: ancient pines have their own ±windowM placement window (not tied to the veg zones).
    if (this.ancientPines) {
      try { this.ancientPines.tick(s) } catch (error) {
        this.errors.push('ancient-pines-tick: ' + (error instanceof Error ? error.message : String(error)))
      }
    }
  }

  /** W18: forward wind sway to the hero ancient pines (thin instance matrices; additive). */
  tickWind(dt: number, wind01: number): void {
    if (this.disposed || !this.ancientPines) return
    try { this.ancientPines.tickWind(dt, wind01) } catch (error) {
      if (this.errors.length < 20) this.errors.push('ancient-pines-wind: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  /** Set the s position and await the loading of its active zone window (init / teleport helper). */
  async activateForS(s: number): Promise<void> {
    this.tick(s)
    const desired = this.desiredZones(s)
    await Promise.all(desired.map((zi) => this.ensureZone(zi)))
    if (!this.disposed) this.setActiveZones(desired)
    if (this.ancientPines && !this.disposed) {
      try { await this.ancientPines.activateForS(s) } catch (error) {
        this.errors.push('ancient-pines-load: ' + (error instanceof Error ? error.message : String(error)))
      }
    }
  }

  /** Load a specific zone now (debug / e2e prefetch). */
  async ensureZoneLoaded(zi: number): Promise<void> {
    await this.ensureZone(zi)
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed) return
    this.enabled = !!enabled
    this.applyZoneVisibility()
    this.ancientPines?.setEnabled(this.enabled)
  }

  snapshot(): RoadsideVegetationSnapshot {
    const byKind: RoadsideVegetationSnapshot['byKind'] = {}
    for (const kind of VEGETATION_KINDS) {
      byKind[kind] = { instances: 0, visible: 0, meshes: 0, trianglesPerInstance: buildVegetationGeometry(kind).triangleCount }
    }
    const zones: VegetationZoneSnapshot[] = []
    let meshCount = 0, visibleMeshCount = 0, instanceCount = 0, visibleInstanceCount = 0, visibleTriangles = 0, totalTriangles = 0
    for (let zi = 0; zi < this.manifest.zoneCount; zi++) {
      const meta = this.manifest.zones[zi]
      let zMeshes = 0, zInst = 0, zVis = 0, zTri = 0
      for (const e of this.zoneMeshes[zi]) {
        zMeshes += 1; zInst += e.instances; zTri += e.triangles
        byKind[e.kind].instances += e.instances
        byKind[e.kind].meshes += 1
        if (this.enabled && this.active[zi]) {
          zVis += e.instances
          visibleMeshCount += 1
          byKind[e.kind].visible += e.instances
          visibleTriangles += e.triangles
        }
      }
      meshCount += zMeshes; instanceCount += zInst; visibleInstanceCount += zVis; totalTriangles += zTri
      zones.push({
        id: meta.id, s0: meta.s0, s1: meta.s1,
        state: this.zoneStates[zi], active: !!this.active[zi],
        meshes: zMeshes, instances: zInst, visibleInstances: zVis, triangles: zTri,
        error: this.zoneErrors[zi],
      })
    }
    return {
      version: 1,
      active: !this.disposed,
      enabled: this.enabled,
      tier: this.tier,
      density: this.density,
      effectiveDensity: Math.round(this.effectiveDensity * 1000) / 1000,
      zoneCount: this.manifest.zoneCount,
      zoneLengthM: Math.round(this.manifest.zoneLengthM * 10) / 10,
      s: Math.round(this.s * 10) / 10,
      activeZone: this.lastZone,
      activeZones: this.manifest.zones.filter((_, i) => this.active[i]).map((z) => z.id),
      loadedZones: this.manifest.zones.filter((_, i) => this.zoneStates[i] === 'loaded').map((z) => z.id),
      loadingZones: this.manifest.zones.filter((_, i) => this.zoneStates[i] === 'loading').map((z) => z.id),
      failedZones: this.manifest.zones.filter((_, i) => this.zoneStates[i] === 'error').map((z) => z.id),
      meshCount,
      visibleMeshCount,
      instanceCount,
      visibleInstanceCount,
      visibleTriangles,
      totalTriangles,
      byKind,
      zones,
      loadMs: Math.round(this.loadMs * 10) / 10,
      fetchCount: this.fetchCount,
      fetchBytes: this.fetchBytes,
      errors: this.errors.slice(),
      windowZones: this.windowZones,
      config: { tier: this.tier, density: this.density, windowZones: this.windowZones, baseUrl: this.baseUrl },
      ancientPines: this.ancientPines ? this.ancientPines.snapshot() : null,
      ancientPineError: this.ancientPineError,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const list of this.zoneMeshes) {
      for (const e of list) { try { e.mesh.dispose(false, false) } catch { /* best effort */ } }
      list.length = 0
    }
    try { this.material.dispose(false, false) } catch { /* best effort */ }
    try { this.ancientPines?.dispose() } catch { /* best effort */ }
  }
}

/** Load the vegetation manifest and build the roadside runtime (does not load zones yet). */
export async function createRoadsideVegetation(scene: Scene, opts: RoadsideVegetationOptions): Promise<RoadsideVegetation> {
  const base = (opts.baseUrl ?? './data/landscape/').replace(/\/?$/, '/')
  const res = await fetch(base + 'vegetation/manifest.json')
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for vegetation/manifest.json')
  const manifest = (await res.json()) as VegetationManifest
  if (manifest.schemaVersion !== VEGETATION_SCHEMA) throw new Error('unexpected vegetation schemaVersion: ' + String(manifest.schemaVersion))
  if (!Array.isArray(manifest.zones) || manifest.zones.length !== manifest.zoneCount) throw new Error('vegetation manifest zone table invalid')

  // W11 — attach the high-poly ancient pine runtime (independent s-window; optional via ?pines=0).
  let ancientPines: AncientPines | null = null
  let ancientPineError: string | null = null
  let pinesOn = opts.ancientPines !== false
  if (pinesOn && typeof location !== 'undefined') {
    try {
      const flag = (new URLSearchParams(location.search || '').get('pines') || '').toLowerCase()
      if (flag === '0' || flag === 'off' || flag === 'false') pinesOn = false
    } catch { /* ignore malformed query */ }
  }
  if (pinesOn) {
    try {
      ancientPines = await createAncientPines(scene, { tier: opts.tier, baseUrl: opts.treesBaseUrl ?? './data/trees/' })
    } catch (error) {
      ancientPineError = error instanceof Error ? error.message : String(error)
    }
  }
  return new RoadsideVegetation(scene, manifest, { ...opts, baseUrl: base }, ancientPines, ancientPineError)
}