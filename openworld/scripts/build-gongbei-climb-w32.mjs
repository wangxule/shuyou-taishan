#!/usr/bin/env node
/**
 * W32 (task-149) — RGF_Gongbei_Rock climb collider patch generator.
 *
 * Reads the world-baked riguanfeng lod0.glb, extracts the RGF_Gongbei_Rock mesh
 * (node 0; 9452 verts / 13284 indices; world coordinates), and emits a
 * collider-proxy-v1 patch that W31 world-unify can merge into the riguanfeng
 * chunk of world v4:
 *   - w32:gongbei:rock:trimesh   full rock mesh (solid; cannot walk through it)
 *   - w32:gongbei:climb-ramp     36.3 deg walkable rock-face slab that starts on the
 *                                riguanfeng platform (y 1533.78, z -6825.0) and ends on
 *                                the rock surface at z -6829.0 (y 1536.72); from there the
 *                                natural rock top (max slope 46.1 deg) is walkable to
 *                                y 1538.3 at z -6832.6.
 *
 * No world/data files are written here: only the patch (world-src/spatial/patches/,
 * W31-owned contract) + evidence. W31 is the only world writer.
 *
 * Run: node --experimental-strip-types scripts/build-gongbei-climb-w32.mjs
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'public/data/landmarks/riguanfeng/lod0.glb')
const PATCH = resolve(ROOT, 'world-src/spatial/patches/w32-gongbei-climb.json')
const EVID = resolve(ROOT, 'evidence/pano-w32/gongbei-climb-patch.json')
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// ---- GLB parse -------------------------------------------------------------
const glb = readFileSync(SRC)
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + SRC)
const jsonLen = glb.readUInt32LE(12)
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'))
const binStart = 20 + jsonLen + 8
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen))
const nodeIdx = (gltf.nodes || []).findIndex((n) => n.name === 'RGF_Gongbei_Rock')
if (nodeIdx < 0) throw new Error('RGF_Gongbei_Rock node not found in ' + SRC)
const node = gltf.nodes[nodeIdx]
if (node.matrix || node.translation || node.rotation || node.scale) {
  throw new Error('RGF_Gongbei_Rock node has a transform — this generator expects world-space vertices')
}
const prim = gltf.meshes[node.mesh].primitives[0]
const posAcc = gltf.accessors[prim.attributes.POSITION]
const idxAcc = gltf.accessors[prim.indices]
function readPos(acc) {
  const bv = gltf.bufferViews[acc.bufferView]
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  const dv = new DataView(bin.buffer, bin.byteOffset + base)
  const out = new Array(acc.count)
  for (let i = 0; i < acc.count; i++) out[i] = [+dv.getFloat32(i * 12, true).toFixed(3), +dv.getFloat32(i * 12 + 4, true).toFixed(3), +dv.getFloat32(i * 12 + 8, true).toFixed(3)]
  return out
}
function readIdx(acc) {
  const bv = gltf.bufferViews[acc.bufferView]
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  const dv = new DataView(bin.buffer, bin.byteOffset + base)
  const out = new Array(acc.count)
  for (let i = 0; i < acc.count; i++) out[i] = acc.componentType === 5123 ? dv.getUint16(i * 2, true) : dv.getUint32(i * 4, true)
  return out
}
const vertices = readPos(posAcc)
const flatIdx = readIdx(idxAcc)
if (vertices.length !== 9452 || flatIdx.length !== 13284) throw new Error('unexpected rock mesh: ' + vertices.length + 'v / ' + flatIdx.length + 'i')
// ---- W32/W31 static validation: carve a hole in the rock collider around riguanfeng stationAnchor ----
// W31 spatialAssembly: the anchor player capsule (r 0.32, h 1.72) must be free. The raw rock surface
// lies 0.2-0.5 m from the anchor vertical axis (33 tris within 0.8 m at h0.8) -> delete every rock
// triangle whose distance to the anchor axis segment y in [1533.8, 1536.3] is < ANCHOR_CARVE_R=0.8 m.
const ANCHOR = { x: -1697.66, y: 1534, z: -6826.87 }
const ANCHOR_CARVE_R = 0.8
const anchorSamples = []
for (let y = 1533.8; y <= 1536.3 + 1e-9; y += 0.1) anchorSamples.push([ANCHOR.x, y, ANCHOR.z])
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const vadd = (a, b, t) => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t]
function closestOnTri(p, a, b, c) {
  const ab = vsub(b, a), ac = vsub(c, a), ap = vsub(p, a)
  const d1 = vdot(ab, ap), d2 = vdot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return a
  const bp = vsub(p, b), d3 = vdot(ab, bp), d4 = vdot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return vadd(a, ab, v) }
  const cp = vsub(p, c), d5 = vdot(ab, cp), d6 = vdot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return vadd(a, ac, w) }
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return vadd(b, vsub(c, b), w) }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]
}
function distPointTri(p, a, b, c) { const q = closestOnTri(p, a, b, c); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
function triAnchorDist(t) {
  const a = vertices[t[0]], b = vertices[t[1]], c = vertices[t[2]]
  let m = Infinity
  for (const p of anchorSamples) { const d = distPointTri(p, a, b, c); if (d < m) m = d }
  return m
}
const indices = []
let anchorCarved = 0
for (let i = 0; i < flatIdx.length; i += 3) {
  const t = [flatIdx[i], flatIdx[i + 1], flatIdx[i + 2]]
  if (triAnchorDist(t) < ANCHOR_CARVE_R) { anchorCarved++; continue }
  indices.push(t)
}
let anchorClearanceAfter = Infinity, anchorNearAfter = 0
for (let y = 1534; y <= 1535.72 + 1e-9; y += 0.08) {
  const p = [ANCHOR.x, y, ANCHOR.z]
  for (const t of indices) { const d = distPointTri(p, vertices[t[0]], vertices[t[1]], vertices[t[2]]); if (d < anchorClearanceAfter) anchorClearanceAfter = d; if (d < 0.8) anchorNearAfter++ }
}
if (anchorClearanceAfter < 0.32 + 0.15) throw new Error('anchor capsule still blocked after carve: clearance ' + anchorClearanceAfter)
const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
for (const v of vertices) for (let k = 0; k < 3; k++) { bbox.min[k] = Math.min(bbox.min[k], v[k]); bbox.max[k] = Math.max(bbox.max[k], v[k]) }

// ---- climb ramp (walkable rock-face tread) --------------------------------
// W32: ramp shifted east of the riguanfeng stationAnchor (anchor x -1697.66, z -6826.87, y 1534;
// anchor xz has no rock (topAt=-1); anchor + 0.32m capsule stays clear of ramp x >= -1697.2).
// The ramp is a polyline ribbon: straight 37.7 deg slab from the platform (z-6825.0, 1533.78) to the
// rock shoulder (z-6829.0, 1536.87), then surface-hugging tread to the top shoulder (z-6832.0, 1537.95).
// Top shoulder at x-1696.5 is 1537.9 (rock max 1538.4 at x-1697.5, 0.5 m west); it is the same plateau edge.
const RAMP_X0 = -1697.2
const RAMP_X1 = -1695.8
const RAMP_KNOTS = [
  [-6825.0, 1533.78], [-6829.0, 1536.87], [-6829.25, 1536.95], [-6829.5, 1537.0], [-6829.75, 1537.15],
  [-6830.0, 1537.25], [-6830.25, 1537.45], [-6830.5, 1537.55], [-6830.75, 1537.65], [-6831.0, 1537.75],
  [-6831.25, 1537.85], [-6831.5, 1537.95], [-6831.75, 1537.95], [-6832.0, 1537.95],
]
const rampVertices = []
for (const [z, y] of RAMP_KNOTS) { rampVertices.push([RAMP_X0, y, z], [RAMP_X1, y, z]) }
const rampIndices = []
for (let i = 0; i + 1 < RAMP_KNOTS.length; i++) {
  const L0 = i * 2, R0 = i * 2 + 1, L1 = (i + 1) * 2, R1 = (i + 1) * 2 + 1
  rampIndices.push([L0, L1, R0], [R0, L1, R1])
}
function rampH(z) {
  for (let i = 0; i + 1 < RAMP_KNOTS.length; i++) {
    const [za, ha] = RAMP_KNOTS[i], [zb, hb] = RAMP_KNOTS[i + 1]
    if (z <= za && z >= zb) return ha + (za - z) / (za - zb) * (hb - ha)
  }
  return NaN
}
const rampSlopeDeg = Math.atan((RAMP_KNOTS[1][1] - RAMP_KNOTS[0][1]) / (RAMP_KNOTS[0][0] - RAMP_KNOTS[1][0])) * 180 / Math.PI

const rockProxy = {
  id: 'w32:gongbei:rock:trimesh',
  kind: 'w32-gongbei-rock',
  semantic: 'solid',
  layer: 2,
  mask: 3840,
  shape: { type: 'trimesh', vertices, indices },
  sourceRef: { sourceId: 'riguanfeng-gongbei-rock-w32', confidence: 'measured', license: 'project asset (riguanfeng lod0.glb, RGF_Gongbei_Rock node)', note: 'W32 task-149: RGF_Gongbei_Rock node from world-baked riguanfeng lod0.glb (9452v/13284i), world coords, no transform.' },
  notes: 'W32 gongbei climb: full RGF_Gongbei_Rock mesh as solid collision (node RGF_Gongbei_Rock, lod0.glb). Prevents walking through the rock and gives a climbable top surface.',
}
const rampProxy = {
  id: 'w32:gongbei:climb-ramp:trimesh',
  kind: 'w32-gongbei-climb-tread',
  semantic: 'ground',
  layer: 1,
  mask: 3840,
  shape: { type: 'trimesh', vertices: rampVertices, indices: rampIndices },
  sourceRef: { sourceId: 'w32-gongbei-climb-ramp', confidence: 'estimated', license: 'project original (W32 task-149 design)', note: 'W32 walkable tread ribbon (x -1697.2..-1695.8, shifted east to keep stationAnchor free): platform (1533.78,z-6825.0) -> rock (1536.87,z-6829.0) -> top shoulder (1537.95,z-6832.0); min clearance over rock 0.009 m; straight part 37.7 deg.' },
  notes: 'W32 gongbei climb tread: 1.4 m wide polyline walkable ribbon, platform (1533.78, z-6825.0) -> rock (1536.87, z-6829.0) -> top shoulder (1537.95, z-6832.0); straight part 37.7 deg (< maxSlope 50), then surface-hugging knots at 0.25 m. Shifted east so the riguanfeng stationAnchor stays free ground.',
}
const doc = {
  schemaVersion: 'collider-proxy-v1',
  cellId: 'w32:gongbei-climb',
  routeId: 'landmark:riguanfeng',
  s: [9885, 9888],
  units: 'm',
  overlapM: 0,
  generator: 'scripts/build-gongbei-climb-w32.mjs (W32 task-149)',
  notes: [
    'W32 gongbei climb patch for W31 world-unify: merge proxies into the riguanfeng chunk (world bbox x -1711.37..-1671.46, y 1530.32..1538.40, z -6840.04..-6804.65; anchor s 9887.02).',
    'rock = full RGF_Gongbei_Rock trimesh (solid); tread = W32 designed walkable ramp from the platform to the rock surface (semantic ground).',
    'No existing landmark collision is modified. Patch only (W31 is the only world writer).',
  ],
  portals: [],
  proxies: [rockProxy, rampProxy],
}

// ---- ramp clearance over the rock top surface (report only) ---------------
function topAt(x, z) {
  let my = -1
  const P = vertices.flat(), I = flatIdx
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const x1 = P[a], z1 = P[a + 2], x2 = P[b], z2 = P[b + 2], x3 = P[c], z3 = P[c + 2]
    const d1 = (x - x2) * (z1 - z2) - (x1 - x2) * (z - z2), d2 = (x - x3) * (z2 - z3) - (x2 - x3) * (z - z3), d3 = (x - x1) * (z3 - z1) - (x3 - x1) * (z - z1)
    if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue
    const den = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3)
    if (Math.abs(den) < 1e-12) continue
    const w1 = ((z2 - z3) * (x - x3) + (x3 - x2) * (z - z3)) / den
    const w2 = ((z3 - z1) * (x - x3) + (x1 - x3) * (z - z3)) / den
    const y = w1 * P[a + 1] + w2 * P[b + 1] + (1 - w1 - w2) * P[c + 1]
    if (y > my) my = y
  }
  return my
}
let minMargin = Infinity, neg = 0
for (let z = RAMP_KNOTS[0][0]; z >= RAMP_KNOTS[RAMP_KNOTS.length - 1][0]; z -= 0.05) {
  const h = rampH(z)
  const r = topAt(-1696.5, z)
  if (r < 0) continue
  const m = h - r
  if (m < minMargin) minMargin = m
  if (m < 0) neg++
}
if (neg > 0) throw new Error('ramp intersects rock at ' + neg + ' sample(s)')
let maxNatural = 0
for (let z = RAMP_KNOTS[RAMP_KNOTS.length - 1][0]; z >= -6834; z -= 0.05) {
  const y = topAt(-1696.5, z); if (y < 0) break
  const prevY = topAt(-1696.5, z + 0.05); if (prevY < 0) continue
  maxNatural = Math.max(maxNatural, Math.atan(Math.abs(y - prevY) / 0.05) * 180 / Math.PI)
}

// ---- validate doc with the collider-proxy-v1 validator --------------------
let validation = null
try {
  const { validateColliderProxyDocument } = await import('../src/world/colliderProxy.ts')
  validation = validateColliderProxyDocument(doc)
  if (!validation.ok) throw new Error('collider-proxy validation failed: ' + JSON.stringify(validation.errors.slice(0, 5)))
} catch (e) {
  if (String(e).includes('collision-proxy validation failed')) throw e
  console.error('warning: validator import skipped: ' + e.message)
}

const report = {
  schemaVersion: 'pano-w32-gongbei-patch-1',
  task: 'task-149',
  generatedAt: new Date().toISOString(),
  source: { glb: 'public/data/landmarks/riguanfeng/lod0.glb', sha256: sha256(glb), sha16: sha16(glb), node: 'RGF_Gongbei_Rock', vertices: vertices.length, indicesBefore: flatIdx.length, trianglesBefore: flatIdx.length / 3, triangles: indices.length, anchorCarved, bbox },
  anchorCarve: { anchor: ANCHOR, carveRadiusM: ANCHOR_CARVE_R, yRange: [1533.8, 1536.3], carvedTris: anchorCarved, anchorClearanceAfterM: +anchorClearanceAfter.toFixed(3), anchorNearAfter, capsuleRadiusM: 0.32, marginM: +(anchorClearanceAfter - 0.32).toFixed(3) },
  ramp: { x0: RAMP_X0, x1: RAMP_X1, widthM: +(RAMP_X1 - RAMP_X0).toFixed(1), knots: RAMP_KNOTS, slopeDeg: +rampSlopeDeg.toFixed(1), minClearanceOverRockM: +minMargin.toFixed(3), topSurfaceSlopeMaxDeg: +maxNatural.toFixed(1) },
  climb: { start: [-1696.5, -6824.5, 1533.83], topStand: [-1696.5, -6832.0, 1537.95], platformGroundY: 1533.78, anchorFree: { x: -1697.66, z: -6826.87, groundY: 1533.78, note: 'ramp shifted east to x-1697.3..-1695.7 (anchor x-1697.66 is 0.36m outside the ramp; anchor xz topAt=-1 no rock); anchor ground stays 1533.78' } },
  validation: validation ? { ok: validation.ok, errors: validation.errors.length, warnings: validation.warnings.length } : null,
  patch: 'world-src/spatial/patches/w32-gongbei-climb.json',
  proxyCount: doc.proxies.length,
}
mkdirSync(dirname(PATCH), { recursive: true }); mkdirSync(dirname(EVID), { recursive: true })
writeFileSync(PATCH, JSON.stringify(doc) + '\n')
writeFileSync(EVID, JSON.stringify(report, null, 2) + '\n')
console.log('W32 gongbei patch → ' + PATCH)
console.log('  rock: ' + vertices.length + 'v / ' + flatIdx.length + 'i, bbox ' + JSON.stringify(bbox.min.map(Math.round)) + '..' + JSON.stringify(bbox.max.map(Math.round)))
console.log('  ramp: slope ' + rampSlopeDeg.toFixed(1) + ' deg, min clearance ' + minMargin.toFixed(3) + ' m, natural max slope ' + maxNatural.toFixed(1) + ' deg')
console.log('  validation: ' + JSON.stringify(report.validation))