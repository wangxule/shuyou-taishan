/**
 * Panorama P2 — Taishan landscape backdrop + roadside vegetation unit tests (task-106).
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/landscapeBackdropVeg.test.mjs
 *
 * Covers: config resolution (full-route default, ?landscape switches), terrain manifest +
 * graded main/conflict-zone grid integrity, corridor clearance of the baked height field,
 * vertex-colour vegetation geometry, the s-zoned vegetation manifest (corridor + landmark
 * exclusion), a real NullEngine RoadsideVegetation binding (load by s, enable, dispose),
 * and static app.ts wiring guards.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'

import {
  LANDSCAPE_FAR_CLIP_M,
  LANDSCAPE_SCHEMA,
  LANDSCAPE_TERRAIN_MESH_NAME,
  buildTerrainBenchMeshArrays,
  buildTerrainBenchRimArrays,
  buildTerrainMeshArrays,
  buildTerrainZoneMeshArrays,
  benchBoundaryLoop,
  cornerUVFromXZ,
  cornerXZ,
  landscapeCameraMaxZ,
  landscapeConfigFor,
  resolveLandscapeConfig,
  terrainGridBounds,
  terrainUvAtXZ,
} from '../../src/game/landscapeBackdrop.ts'
import {
  VEGETATION_KINDS,
  buildVegetationGeometry,
  computeVegetationNormals,
  createRoadsideVegetation,
} from '../../src/game/roadsideVegetation.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LAND = resolve(ROOT, 'public/data/landscape')
const MANIFEST = JSON.parse(readFileSync(resolve(LAND, 'landscape.json'), 'utf8'))
const PROFILE = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const WORLD_V3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const HIGH = JSON.parse(readFileSync(resolve(LAND, MANIFEST.terrain.tiers.high.file), 'utf8'))
const STANDARD = JSON.parse(readFileSync(resolve(LAND, MANIFEST.terrain.tiers.standard.file), 'utf8'))
const VEG_MANIFEST = JSON.parse(readFileSync(resolve(LAND, 'vegetation/manifest.json'), 'utf8'))

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

function bilinearGrid(rows, cols, heights, fi, fj) {
  const i = Math.max(0, Math.min(cols - 2, Math.floor(fi)))
  const j = Math.max(0, Math.min(rows - 2, Math.floor(fj)))
  const fx = fi - i, fy = fj - j
  const a = heights[j * cols + i], b = heights[j * cols + i + 1]
  const c = heights[(j + 1) * cols + i], d = heights[(j + 1) * cols + i + 1]
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
}

/** W9 terrain-fusion bench height (triangle-exact; same split as the bench mesh builder). */
function benchH(tier, x, z) {
  for (const b of tier.benches || []) {
    if (x < b.x0 || x > b.x0 + (b.cols - 1) * b.dx || z < b.z0 || z > b.z0 + (b.rows - 1) * b.dz) continue
    const fi = Math.min(b.cols - 1 - 1e-9, Math.max(0, (x - b.x0) / b.dx))
    const fj = Math.min(b.rows - 1 - 1e-9, Math.max(0, (z - b.z0) / b.dz))
    const i = Math.min(b.cols - 2, Math.floor(fi)), j = Math.min(b.rows - 2, Math.floor(fj))
    const fx = fi - i, fy = fj - j
    const a = b.heights[j * b.cols + i], bb = b.heights[j * b.cols + i + 1]
    const cc = b.heights[(j + 1) * b.cols + i], d = b.heights[(j + 1) * b.cols + i + 1]
    if (fx + fy <= 1) return a + fx * (bb - a) + fy * (cc - a)
    return d + (1 - fy) * (bb - d) + (1 - fx) * (cc - d)
  }
  return null
}

/** Terrain height exactly as the rendered mesh interpolates it (benches first, then zones, else the main grid). */
function terrainH(tier, x, z) {
  const bh = benchH(tier, x, z)
  if (bh !== null) return bh
  for (const zn of tier.zones || []) {
    if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) {
      return bilinearGrid(zn.rows, zn.cols, zn.heights, (x - zn.x0) / zn.stepM, (z - zn.z0) / zn.stepM)
    }
  }
  const uv = cornerUVFromXZ(MANIFEST.terrain.cornersXZ, x, z)
  if (!uv) return NaN
  const us = tier.us, vs = tier.vs
  let lo = 0, hi = us.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (us[m] <= uv[0]) lo = m; else hi = m }
  const i = lo
  lo = 0; hi = vs.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (vs[m] <= uv[1]) lo = m; else hi = m }
  const j = lo
  return bilinearGrid(tier.rows, tier.cols, tier.heights, i + (uv[0] - us[i]) / (us[i + 1] - us[i]), j + (uv[1] - vs[j]) / (vs[j + 1] - vs[j]))
}

// route spatial grid for checks (step 4 m samples is plenty for nearest-distance checks)
const RCELL = 64
const RGRID = new Map()
for (let i = 0; i < PROFILE.s.length; i += 4) {
  const k = Math.floor(PROFILE.x[i] / RCELL) * 100003 + Math.floor(PROFILE.z[i] / RCELL)
  if (!RGRID.has(k)) RGRID.set(k, [])
  RGRID.get(k).push(i)
}
function nearestRouteDistance(x, z) {
  const cx = Math.floor(x / RCELL), cz = Math.floor(z / RCELL)
  let bd = Infinity
  for (let a = cx - 1; a <= cx + 1; a++) {
    for (let b = cz - 1; b <= cz + 1; b++) {
      const arr = RGRID.get(a * 100003 + b)
      if (!arr) continue
      for (const i of arr) { const d = Math.hypot(PROFILE.x[i] - x, PROFILE.z[i] - z); if (d < bd) bd = d }
    }
  }
  return bd
}

const EXCLUSIONS = (WORLD_V3.attractions || []).map((a) => a.bounds).filter((b) => b && Array.isArray(b.min)).map((b) => ({ minx: b.min[0], maxx: b.max[0], minz: b.min[2], maxz: b.max[2] }))
function inLandmark(x, z) { return EXCLUSIONS.some((e) => x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz) }

function nullScene() { const engine = new NullEngine(); return { engine, scene: new Scene(engine) } }

// ---------------------------------------------------------------------------
// 1. Config resolution
// ---------------------------------------------------------------------------

test('config: default ON for the full route only; street/stairs keep their old pixels', () => {
  const full = resolveLandscapeConfig('', 'full', 'high')
  assert.equal(full.enabled, true)
  assert.equal(full.tier, 'high')
  assert.equal(full.density, 1)
  assert.equal(full.terrain, true)
  assert.equal(full.vegetation, true)
  assert.equal(full.farClipM, LANDSCAPE_FAR_CLIP_M)
  assert.equal(full.source, 'default')

  assert.equal(resolveLandscapeConfig('', 'street', 'high').enabled, false)
  assert.equal(resolveLandscapeConfig('', 'stairs', 'standard').enabled, false)
  assert.equal(resolveLandscapeConfig('', 'full', 'standard').tier, 'standard')
})

test('config: ?landscape=1 forces on, ?landscape=0 disables, auto restores the default', () => {
  assert.equal(resolveLandscapeConfig('?landscape=1', 'street', 'standard').enabled, true)
  assert.equal(resolveLandscapeConfig('?landscape=true', 'street', 'high').source, 'query')
  assert.equal(resolveLandscapeConfig('?landscape=0', 'full', 'high').enabled, false)
  assert.equal(resolveLandscapeConfig('?landscape=off', 'full', 'high').enabled, false)
  assert.equal(resolveLandscapeConfig('?landscape=auto', 'street', 'high').enabled, false)
  assert.equal(resolveLandscapeConfig('?landscape=auto', 'full', 'high').enabled, true)
})

test('config: tier override, density clamp and terrain/vegetation switches', () => {
  const t = resolveLandscapeConfig('?landscapeTier=high', 'full', 'standard')
  assert.equal(t.tier, 'high'); assert.equal(t.source, 'query')
  const d = resolveLandscapeConfig('?landscapeDensity=0.5', 'full', 'high')
  assert.equal(d.density, 0.5); assert.equal(d.source, 'query')
  assert.equal(resolveLandscapeConfig('?landscapeDensity=9', 'full', 'high').density, 1.5)
  assert.equal(resolveLandscapeConfig('?landscapeDensity=0.001', 'full', 'high').density, 0.25)
  assert.equal(resolveLandscapeConfig('?landscapeDensity=abc', 'full', 'high').density, 1)
  assert.equal(resolveLandscapeConfig('?landscapeVegetation=0', 'full', 'high').vegetation, false)
  assert.equal(resolveLandscapeConfig('?landscapeTerrain=0', 'full', 'high').terrain, false)
  assert.equal(resolveLandscapeConfig('?landscapeVegetation=0', 'full', 'high').terrain, true)

  const cfg = landscapeConfigFor('standard', { density: 0.75 })
  assert.equal(cfg.enabled, true); assert.equal(cfg.tier, 'standard'); assert.equal(cfg.density, 0.75)
})

test('camera clip: backdrop extends the far clip to 10 km, disabled leaves viewDistance untouched', () => {
  const on = landscapeConfigFor('high')
  assert.equal(landscapeCameraMaxZ(on, 1400), 10000)
  assert.equal(landscapeCameraMaxZ(on, 20000), 20000)
  assert.equal(landscapeCameraMaxZ(landscapeConfigFor('high', { enabled: false }), 1400), 1400)
  assert.equal(landscapeCameraMaxZ(landscapeConfigFor('high'), 600), 10000)
})

// ---------------------------------------------------------------------------
// 2. Manifest + baked terrain integrity
// ---------------------------------------------------------------------------

test('manifest: schema, tiers, textures and conflicted-zone metadata are present', () => {
  assert.equal(MANIFEST.schemaVersion, LANDSCAPE_SCHEMA)
  assert.equal(MANIFEST.terrain.tiers.high.denseStepM, 30)
  assert.equal(MANIFEST.terrain.tiers.standard.denseStepM, 30)
  assert.equal(MANIFEST.terrain.tiers.high.texture, 'satellite-2048.jpg')
  assert.equal(MANIFEST.terrain.tiers.standard.texture, 'satellite-1024.jpg')
  for (const tier of ['high', 'standard']) {
    const m = MANIFEST.terrain.tiers[tier]
    assert.ok(existsSync(resolve(LAND, m.texture)), 'missing texture ' + m.texture)
    assert.ok(statSync(resolve(LAND, m.texture)).size > 50000)
    assert.equal(m.zones.length, 5, 'five conflict-zone grids')
    for (const z of m.zones) {
      assert.ok(z.s1 > z.s0)
      assert.ok(z.bbox.x1 > z.bbox.x0 && z.bbox.z1 > z.bbox.z0)
      assert.equal(z.cols, z.cols | 0)
      assert.equal(z.stepM, 6)
    }
  }
  // route bbox is inside the dense window; the full DEM frame is covered by the graded grid
  const xs = [], zs = []
  for (let i = 0; i < PROFILE.x.length; i += 20) { xs.push(PROFILE.x[i]); zs.push(PROFILE.z[i]) }
  const dw = MANIFEST.terrain.denseWindow
  assert.ok(Math.min(...xs) >= dw.xMin && Math.max(...xs) <= dw.xMax)
  assert.ok(Math.min(...zs) >= dw.zMin && Math.max(...zs) <= dw.zMax)
  assert.ok(MANIFEST.terrain.fullBounds.xMax - MANIFEST.terrain.fullBounds.xMin > 23000)
  assert.ok(MANIFEST.terrain.farClipM >= 9000)
})

for (const [name, tier] of [['high', HIGH], ['standard', STANDARD]]) {
  test('terrain ' + name + ': graded grid dims, heights and vertex counts match the manifest', () => {
    const meta = MANIFEST.terrain.tiers[name]
    assert.equal(tier.cols, meta.cols); assert.equal(tier.rows, meta.rows)
    assert.equal(tier.heights.length, meta.cols * meta.rows)
    assert.equal(tier.zones.length, 5)
    assert.equal(tier.vertexCount, meta.vertexCount)
    assert.equal(tier.vertexCount, tier.cols * tier.rows + tier.zones.reduce((n, z) => n + z.cols * z.rows, 0))
    assert.equal(tier.triangleCount, meta.triangleCount)
    // W9 terrain-fusion benches: 20 site benches, tracked separately from the legacy main+zone counts
    assert.equal(tier.benches.length, 20)
    assert.equal(tier.benchVertexCount, tier.benches.reduce((n, b) => n + b.cols * b.rows, 0))
    assert.equal(tier.benchTriangleCount, tier.benches.reduce((n, b) => n + (b.cols - 1) * (b.rows - 1) * 2, 0))
    assert.equal(meta.benchVertexCount, tier.benchVertexCount)
    assert.equal(meta.benchTriangleCount, tier.benchTriangleCount)
    for (const b of tier.benches) {
      assert.equal(b.heights.length, b.cols * b.rows)
      assert.equal(b.rimDepths.length, 2 * (b.cols + b.rows - 2))
      assert.ok(b.rimDepths.every((d) => Number.isFinite(d) && d >= 2.5 && d <= 50))
    }
    let mn = Infinity, mx = -Infinity, bad = 0
    for (const h of tier.heights) { if (!Number.isFinite(h)) bad++; if (h < mn) mn = h; if (h > mx) mx = h }
    for (const z of tier.zones) for (const h of z.heights) { if (!Number.isFinite(h)) bad++; if (h < mn) mn = h; if (h > mx) mx = h }
    for (const b of tier.benches) for (const h of b.heights) { if (!Number.isFinite(h)) bad++; if (h < mn) mn = h; if (h > mx) mx = h }
    assert.equal(bad, 0)
    assert.ok(Math.abs(mn - meta.heightMin) < 0.05 && Math.abs(mx - meta.heightMax) < 0.05)
    // real Taishan altitudes: valley ~120 m, summit ~1530 m
    assert.ok(mn > 110 && mn < 140)
    assert.ok(mx > 1520 && mx < 1540)
    for (const z of tier.zones) {
      assert.equal(z.heights.length, z.cols * z.rows)
      assert.equal(z.stepM, 6)
      assert.ok(z.x1 - z.x0 === (z.cols - 1) * z.stepM || Math.abs(z.x1 - z.x0 - (z.cols - 1) * z.stepM) < 1e-6)
    }
  })
}

test('terrain high: mesh arrays, normals, uv range, conflict-zone hole and zone mesh parity', () => {
  const corners = MANIFEST.terrain.cornersXZ
  const a = buildTerrainMeshArrays(HIGH, corners)
  assert.equal(a.positions.length / 3, HIGH.cols * HIGH.rows)
  assert.equal(a.uvs.length / 2, HIGH.cols * HIGH.rows)
  assert.equal(a.indices.length / 3, HIGH.triangleCount - HIGH.zones.reduce((n, z) => n + (z.cols - 1) * (z.rows - 1) * 2, 0))
  let minY = Infinity, maxY = -Infinity, maxIndex = -1, bad = 0, minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
  for (let i = 0; i < a.positions.length; i += 3) {
    const y = a.positions[i + 1]
    if (!Number.isFinite(a.positions[i]) || !Number.isFinite(y) || !Number.isFinite(a.positions[i + 2])) bad++
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  for (let i = 0; i < a.indices.length; i++) if (a.indices[i] > maxIndex) maxIndex = a.indices[i]
  for (let i = 0; i < a.uvs.length; i += 2) { minU = Math.min(minU, a.uvs[i]); maxU = Math.max(maxU, a.uvs[i]); minV = Math.min(minV, a.uvs[i + 1]); maxV = Math.max(maxV, a.uvs[i + 1]) }
  assert.equal(bad, 0)
  assert.equal(maxIndex, HIGH.cols * HIGH.rows - 1)
  assert.ok(maxIndex < a.positions.length / 3)
  assert.ok(minU >= 0 && maxU <= 1 && minV >= 0 && maxV <= 1)
  // the main mesh covers HIGH.heights only (zone grids are separate meshes); after the W9 erosion the
  // main-grid extremes can differ slightly from zone / bench extremes (still <= manifest heightMax)
  let mzMin = Infinity, mzMax = -Infinity
  for (const h of HIGH.heights) { if (h < mzMin) mzMin = h; if (h > mzMax) mzMax = h }
  assert.ok(Math.abs(minY - mzMin) < 0.05)
  assert.ok(Math.abs(maxY - mzMax) < 0.05)
  assert.ok(mzMax <= MANIFEST.terrain.tiers.high.heightMax + 0.05)

  const normals = new Float32Array(a.positions.length)
  VertexData.ComputeNormals(a.positions, a.indices, normals)
  let sumNy = 0
  for (let i = 1; i < normals.length; i += 3) sumNy += normals[i]
  assert.ok(sumNy > 0.6 * (normals.length / 3), 'terrain normals point up (sumNy ' + sumNy.toFixed(0) + ')')

  // every conflict zone gets its own 6 m mesh, covering its bbox exactly and UV-mapped
  const box = MANIFEST.terrain.raster.bbox
  let zVerts = 0, zTris = 0
  for (const z of HIGH.zones) {
    const za = buildTerrainZoneMeshArrays(z, corners, box)
    assert.equal(za.positions.length / 3, z.cols * z.rows)
    assert.equal(za.indices.length / 3, (z.cols - 1) * (z.rows - 1) * 2)
    assert.equal(za.uvs.length / 2, z.cols * z.rows)
    assert.ok(Math.abs(za.positions[0] - z.x0) < 1e-3 && Math.abs(za.positions[za.positions.length - 3] - z.x1) < 1e-3)
    assert.ok(Math.abs(za.positions[2] - z.z0) < 1e-3 && Math.abs(za.positions[za.positions.length - 1] - z.z1) < 1e-3)
    for (let i = 0; i < za.uvs.length; i++) assert.ok(za.uvs[i] >= 0 && za.uvs[i] <= 1)
    const zn = new Float32Array(za.positions.length)
    VertexData.ComputeNormals(za.positions, za.indices, zn)
    let s = 0; for (let i = 1; i < zn.length; i += 3) s += zn[i]
    assert.ok(s > 0, 'zone ' + z.id + ' normals up')
    zVerts += z.cols * z.rows; zTris += za.indices.length / 3
  }
  assert.equal(HIGH.vertexCount, HIGH.cols * HIGH.rows + zVerts)
  assert.equal(HIGH.triangleCount, a.indices.length / 3 + zTris)

  // main grid has a hole: no kept QUAD centre falls inside a conflict bbox (quads are 6 indices: a,b,c,b,d,c)
  for (let t = 0; t < a.indices.length; t += 6) {
    const ids = [a.indices[t], a.indices[t + 1], a.indices[t + 2], a.indices[t + 4]]
    let cx = 0, cz = 0
    for (const id of ids) { cx += a.positions[id * 3] / 4; cz += a.positions[id * 3 + 2] / 4 }
    for (const z of HIGH.zones) assert.ok(!(cx > z.x0 + 0.05 && cx < z.x1 - 0.05 && cz > z.z0 + 0.05 && cz < z.z1 - 0.05), 'quad centre inside conflict zone ' + z.id + ' at ' + cx.toFixed(1) + ',' + cz.toFixed(1))
  }
  // and the zone grids must cover every zone bbox fully (so the hole is filled)
  for (const z of HIGH.zones) {
    const xs = a.positions.filter((_, i) => i % 3 === 0), zs = a.positions.filter((_, i) => i % 3 === 2)
    // (cheap existence proof: a zone corner vertex is not covered by main quads -> handled by the zone mesh test above)
    assert.ok(z.x1 > z.x0 && z.z1 > z.z0 && Math.max(...xs) > z.x1 && Math.min(...xs) < z.x0 && Math.max(...zs) > z.z1 && Math.min(...zs) < z.z0)
  }
})

test('terrain-fusion benches: 20 exact site grids, mesh parity, rim strips and inward-facing normals', () => {
  const corners = MANIFEST.terrain.cornersXZ, box = MANIFEST.terrain.raster.bbox
  assert.equal(HIGH.benches.length, 20)
  let v = 0, t = 0, r = 0
  for (const b of HIGH.benches) {
    const ba = buildTerrainBenchMeshArrays(b, corners, box)
    assert.equal(ba.positions.length / 3, b.cols * b.rows)
    assert.equal(ba.indices.length / 3, (b.cols - 1) * (b.rows - 1) * 2)
    assert.equal(ba.uvs.length / 2, b.cols * b.rows)
    for (let i = 0; i < ba.uvs.length; i++) assert.ok(ba.uvs[i] >= 0 && ba.uvs[i] <= 1)
    const n = new Float32Array(ba.positions.length)
    VertexData.ComputeNormals(ba.positions, ba.indices, n)
    let up = 0; for (let i = 1; i < n.length; i += 3) up += n[i]
    assert.ok(up > 0, 'bench normals up ' + b.id)
    assert.ok(Math.abs(ba.positions[1] - b.heights[0]) < 1e-3)
    const loop = benchBoundaryLoop(b); assert.equal(loop.length, 2 * (b.cols + b.rows - 2))
    const rim = buildTerrainBenchRimArrays(b)
    assert.equal(rim.positions.length, loop.length * 2 * 3)
    assert.equal(rim.indices.length, loop.length * 6)
    v += b.cols * b.rows; t += ba.indices.length / 3; r += rim.indices.length / 3
  }
  assert.equal(v, HIGH.benchVertexCount)
  assert.equal(t, HIGH.benchTriangleCount)
  assert.equal(r, HIGH.benches.reduce((n, b) => n + 2 * (b.cols + b.rows - 2) * 2, 0))
})

// ---------------------------------------------------------------------------
// 3. Corridor clearance (the whole point of the route blend)
// ---------------------------------------------------------------------------

for (const [name, tier] of [['high', HIGH], ['standard', STANDARD]]) {
  test('clearance ' + name + ': baked terrain never walls across the route (|lat| <= 3 m)', () => {
    let worstRoute = -Infinity, worst3 = -Infinity, worst3At = 0, bad = 0, n = 0
    for (let k = 0; k < PROFILE.s.length; k += 4) {
      const ry = PROFILE.y[k]
      for (const lat of [0, -2, 2, -3, 3]) {
        const x = PROFILE.x[k] - PROFILE.tz[k] * lat
        const z = PROFILE.z[k] + PROFILE.tx[k] * lat
        const d = terrainH(tier, x, z) - ry
        if (!Number.isFinite(d)) bad++
        if (lat === 0) worstRoute = Math.max(worstRoute, d)
        if (d > worst3) { worst3 = d; worst3At = PROFILE.s[k] }
        if (d > 0.75) bad++
        n++
      }
    }
    assert.equal(bad, 0, 'clearance violations: ' + bad + '/' + n)
    assert.ok(worstRoute <= 0.5, 'worst terrain height at route centre: ' + worstRoute.toFixed(2) + ' m')
    assert.ok(worst3 <= 0.8, 'worst terrain height within ±3 m: ' + worst3.toFixed(2) + ' m @ s=' + Math.round(worst3At))
  })
}

test('clearance: conflict-zone grids actually engage at a switchback (s≈3520, lower branch pinned)', () => {
  const k = PROFILE.s.findIndex((s) => s >= 3523)
  const ry = PROFILE.y[k]
  for (const lat of [0, -3, 3]) {
    const x = PROFILE.x[k] - PROFILE.tz[k] * lat
    const z = PROFILE.z[k] + PROFILE.tx[k] * lat
    const d = terrainH(HIGH, x, z) - ry
    assert.ok(d < 0.8, 'switchback terrain at lat ' + lat + ' = ' + d.toFixed(2) + ' m above route')
  }
  const zone = HIGH.zones.find((z) => 3523 >= z.s0 && 3523 <= z.s1)
  assert.ok(zone, '3523 lands in a conflict-zone grid')
})

// ---------------------------------------------------------------------------
// 4. Vegetation geometry (pure vertex-colour meshes)
// ---------------------------------------------------------------------------

test('vegetation geometry: 7 kinds, finite, indexed, with usable normals', () => {
  assert.deepEqual([...VEGETATION_KINDS], ['pine', 'broadleaf', 'cypress', 'shrub', 'grass', 'rock', 'lantern'])
  const tris = {}
  for (const kind of VEGETATION_KINDS) {
    const g = buildVegetationGeometry(kind)
    assert.ok(g.triangleCount > 0 && g.vertexCount > 0)
    assert.equal(g.indices.length, g.triangleCount * 3)
    assert.equal(g.colors.length, g.vertexCount * 4)
    assert.equal(g.positions.length, g.vertexCount * 3)
    for (const v of g.positions) assert.ok(Number.isFinite(v))
    for (const c of g.colors) assert.ok(c >= 0 && c <= 1)
    let maxI = 0; for (const i of g.indices) { if (i > maxI) maxI = i; assert.ok(i >= 0) }
    assert.ok(maxI < g.vertexCount)
    const n = computeVegetationNormals(g)
    assert.equal(n.length, g.positions.length)
    let len = 0, up = 0
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]); len += l
      if (l > 0.5 && n[i + 1] > 0.2) up++
    }
    assert.ok(len / (n.length / 3) > 0.2, kind + ' has real normals')
    if (kind !== 'grass') assert.ok(up > 0, kind + ' has up-facing normals')
    tris[kind] = g.triangleCount
  }
  // sensible budgets
  assert.ok(tris.pine < 80 && tris.grass < 30 && tris.rock < 40 && tris.lantern < 100)
  assert.ok(tris.broadleaf > tris.pine, 'broadleaf blobs are heavier than the pine cones')
})

// ---------------------------------------------------------------------------
// 5. Vegetation manifest: s-zones, corridor + landmark exclusion, planted on terrain
// ---------------------------------------------------------------------------

test('vegetation manifest: 8 s-zones cover the route; totals and per-zone counts add up', () => {
  assert.equal(VEG_MANIFEST.schemaVersion, 'taishan-vegetation-1')
  assert.equal(VEG_MANIFEST.zoneCount, 8)
  assert.deepEqual(VEG_MANIFEST.kindNames, [...VEGETATION_KINDS])
  assert.ok(Math.abs(VEG_MANIFEST.sMax - PROFILE.s[PROFILE.s.length - 1]) < 0.5)
  assert.equal(VEG_MANIFEST.zones.length, 8)
  const sum = {}
  for (let i = 0; i < 8; i++) {
    const zm = VEG_MANIFEST.zones[i]
    assert.equal(zm.id, 'vz-' + i)
    assert.ok(existsSync(resolve(LAND, zm.file)))
    const file = JSON.parse(readFileSync(resolve(LAND, zm.file), 'utf8'))
    assert.equal(file.items.length, zm.total)
    assert.equal(file.items.length, file.count)
    for (const row of file.items) {
      assert.equal(row.length, 8)
      assert.ok(row[0] >= 0 && row[0] < VEGETATION_KINDS.length)
      assert.ok(row[1] >= zm.s0 - 0.11 && row[1] <= zm.s1 + 0.11, 'item s in zone: ' + row[1] + ' vs ' + zm.s0 + '..' + zm.s1)
      for (let j = 2; j < 8; j++) assert.ok(Number.isFinite(row[j]))
      assert.ok(row[6] > 0.3 && row[6] < 2, 'scale sane')
      sum[VEGETATION_KINDS[row[0]]] = (sum[VEGETATION_KINDS[row[0]]] || 0) + 1
    }
  }
  for (const k of VEGETATION_KINDS) {
    assert.equal(sum[k] || 0, VEG_MANIFEST.totals[k], 'totals mismatch for ' + k)
    assert.ok(VEG_MANIFEST.totals[k] > 20, 'kind ' + k + ' has instances')
  }
  assert.ok(VEG_MANIFEST.totals.pine > 500)
  assert.ok(VEG_MANIFEST.totals.lantern >= 30)
  assert.ok(VEG_MANIFEST.totals.grass > 1000)
})

test('vegetation placement: never inside the 7.4 m corridor or a landmark; planted on the baked terrain', () => {
  let count = 0, minLat = Infinity, offTerrain = 0, inSite = 0, offCorr = 0
  for (const zm of VEG_MANIFEST.zones) {
    const file = JSON.parse(readFileSync(resolve(LAND, zm.file), 'utf8'))
    for (const row of file.items) {
      count++
      const x = row[2], y = row[3], z = row[4]
      const d = nearestRouteDistance(x, z)
      if (d < minLat) minLat = d
      if (d < 7.3) offCorr++
      if (inLandmark(x, z)) inSite++
      const expected = terrainH(HIGH, x, z)
      if (!(Math.abs(expected - y) <= 0.06)) offTerrain++
    }
  }
  assert.ok(count > 5000)
  assert.equal(offCorr, 0, 'items inside corridor: ' + offCorr)
  assert.equal(inSite, 0, 'items inside landmark bounds: ' + inSite)
  assert.equal(offTerrain, 0, 'items off the terrain surface: ' + offTerrain)
  assert.ok(minLat >= 7.4, 'nearest item is ' + minLat.toFixed(2) + ' m from the centreline')
})

// ---------------------------------------------------------------------------
// 6. RoadsideVegetation binding on a real NullEngine Scene (fetch stubbed to disk)
// ---------------------------------------------------------------------------

async function withFileFetch(fn) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const p = resolve(ROOT, 'public', String(url).replace(/^\.?\//, ''))
    if (!existsSync(p)) return new Response('not found', { status: 404 })
    return new Response(readFileSync(p, 'utf8'), { status: 200 })
  }
  try { return await fn() } finally { globalThis.fetch = original }
}

test('RoadsideVegetation (NullEngine): s-zoned load, thin instances, enable toggle, dispose', async () => {
  await withFileFetch(async () => {
    const { engine, scene } = nullScene()
    const veg = await createRoadsideVegetation(scene, { tier: 'high', density: 1, baseUrl: './data/landscape/' })
    await veg.activateForS(100)
    let snap = veg.snapshot()
    assert.equal(snap.zoneCount, 8)
    assert.deepEqual(snap.loadedZones, ['vz-0', 'vz-1'])
    assert.deepEqual(snap.activeZones, ['vz-0', 'vz-1'])
    assert.ok(snap.visibleInstanceCount > 500 && snap.visibleInstanceCount === snap.instanceCount)
    assert.ok(snap.visibleMeshCount > 4 && snap.meshCount === snap.visibleMeshCount)
    assert.equal(snap.byKind.pine.trianglesPerInstance, buildVegetationGeometry('pine').triangleCount)
    assert.ok(snap.visibleTriangles > 20000)
    assert.ok(snap.errors.length === 0)
    const vegMeshes = scene.meshes.filter((m) => m.name.startsWith('landscape:veg:'))
    assert.equal(vegMeshes.length, snap.meshCount)
    for (const m of vegMeshes) {
      assert.equal(m.isPickable, false)
      assert.equal(m.checkCollisions, false)
      assert.equal(m.alwaysSelectAsActiveMesh, true)
      assert.ok(m.thinInstanceCount > 0)
      assert.equal(m.metadata.role, 'vegetation')
    }
    assert.ok(!scene.getPhysicsEngine || !scene.getPhysicsEngine(), 'no physics engine was enabled by the vegetation')

    // walking to another zone streams the next s-block in (vz-2 .. vz-4), old ones disable
    await veg.activateForS(4000)
    snap = veg.snapshot()
    assert.deepEqual(snap.activeZones, ['vz-2', 'vz-3', 'vz-4'])
    assert.ok(snap.loadedZones.includes('vz-3'))
    assert.ok(snap.visibleInstanceCount > 1000)
    assert.ok(snap.fetchCount >= 5)

    // visibility toggle (pixel-compare e2e path)
    veg.setEnabled(false)
    snap = veg.snapshot()
    assert.equal(snap.visibleInstanceCount, 0)
    assert.equal(snap.visibleMeshCount, 0)
    assert.ok(snap.instanceCount > 0)
    veg.setEnabled(true)
    assert.ok(veg.snapshot().visibleInstanceCount > 0)

    veg.dispose()
    assert.equal(scene.meshes.filter((m) => m.name.startsWith('landscape:veg:')).length, 0)
    const after = veg.snapshot()
    assert.equal(after.active, false)
    assert.equal(after.meshCount, 0)
    engine.dispose()
  })
})

test('RoadsideVegetation density: standard tier keeps ~65%, ?landscapeDensity scales the instances', async () => {
  await withFileFetch(async () => {
    const { engine, scene } = nullScene()
    const veg = await createRoadsideVegetation(scene, { tier: 'standard', density: 1, baseUrl: './data/landscape/' })
    await veg.activateForS(100)
    const s = veg.snapshot()
    assert.equal(s.effectiveDensity, 0.65)
    assert.ok(s.visibleInstanceCount < 1600 && s.visibleInstanceCount > 400)
    veg.dispose()
    engine.dispose()
  })
})

// ---------------------------------------------------------------------------
// 7. app.ts wiring guards
// ---------------------------------------------------------------------------

test('app wiring: init/tick/dispose/API hooks for the landscape backdrop + roadside vegetation', () => {
  for (const needle of [
    "from './landscapeBackdrop'",
    "from './roadsideVegetation'",
    'await this.initLandscape()',
    'createLandscapeBackdrop(this.scene, config)',
    'createRoadsideVegetation(this.scene, { tier: config.tier, density: config.density })',
    'this.roadside.activateForS(this.lastS)',
    'this.tickLandscape(dt)',
    'this.roadside.tick(this.streamAnchorS())',
    'applyLandscapeCameraClip()',
    'landscapeCameraMaxZ(this.landscapeConfig, s.viewDistanceM)',
    'landscape: () => this.landscapeDebugInfo()',
    'landscapeSet: (patch) => this.landscapeSet(patch)',
    'this.roadside?.dispose()',
    'this.landscape?.dispose()',
  ]) {
    assert.ok(APP_SRC.includes(needle), 'app.ts missing: ' + needle)
  }
  assert.ok(APP_SRC.includes('resolveLandscapeConfig(location.search, this.zone.id, tier)'))
  // the landscape is resolved for the active zone and enabled by default only for the full route
  const cfgSrc = readFileSync(resolve(ROOT, 'src/game/landscapeBackdrop.ts'), 'utf8')
  assert.ok(cfgSrc.includes("let enabled = zoneId === 'full'"))
  // no physics/collider calls in the landscape modules (pure visual)
  for (const f of ['src/game/landscapeBackdrop.ts', 'src/game/roadsideVegetation.ts']) {
    const src = readFileSync(resolve(ROOT, f), 'utf8')
    assert.ok(!/PhysicsBody|PhysicsAggregate|PhysicsShape|registerBeforeRender|enablePhysics/.test(src), f + ' must stay visual-only')
  }
})