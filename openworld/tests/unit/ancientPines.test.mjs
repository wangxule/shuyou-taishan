/**
 * W11 — 泰山古松精模单元测试 (task-121).
 *
 * Run: node --experimental-strip-types --test tests/unit/ancientPines.test.mjs
 *
 * Covers: manifest/schema (6 high-poly assets, two tiers), binary bundle integrity + decoding
 * (positions/normals/colours/indices, not a billboard), placement audit (corridor / terrain /
 * slope / landmark obstacles / spacing), low-poly exclusion circles, s-window streaming via
 * NullEngine AncientPines, standard-tier LOD, RoadsideVegetation integration + enable/dispose.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'

import {
  ANCIENT_PINES_SCHEMA,
  ANCIENT_PINE_MESH_PREFIX,
  AncientPines,
  createAncientPines,
  decodeAncientPineTier,
} from '../../src/game/ancientPines.ts'
import { createRoadsideVegetation } from '../../src/game/roadsideVegetation.ts'
import { cornerUVFromXZ } from '../../src/game/landscapeBackdrop.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TREES = resolve(ROOT, 'public/data/trees')
const MANIFEST = JSON.parse(readFileSync(resolve(TREES, 'manifest.json'), 'utf8'))
const BUILD = JSON.parse(readFileSync(resolve(ROOT, 'evidence/pano-w11/pines-build.json'), 'utf8'))
const LAND = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/landscape.json'), 'utf8'))
const HIGH = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/terrain-high.json'), 'utf8'))
const PROFILE = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const VEG = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/vegetation/manifest.json'), 'utf8'))
const ZONES = VEG.zones.map((z) => JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape', z.file), 'utf8')))
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const ROADSIDE_SRC = readFileSync(resolve(ROOT, 'src/game/roadsideVegetation.ts'), 'utf8')
const ANCIENT_SRC = readFileSync(resolve(ROOT, 'src/game/ancientPines.ts'), 'utf8')

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const r2 = (v) => Math.round(v * 100) / 100
const TAU = Math.PI * 2

// ---- terrain sampler (same field as the rendered mesh; zones first) ----
function bilinearGrid(rows, cols, heights, fi, fj) {
  const i = Math.max(0, Math.min(cols - 2, Math.floor(fi)))
  const j = Math.max(0, Math.min(rows - 2, Math.floor(fj)))
  const fx = fi - i, fy = fj - j
  const a = heights[j * cols + i], b = heights[j * cols + i + 1]
  const c = heights[(j + 1) * cols + i], d = heights[(j + 1) * cols + i + 1]
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
}
/** W9 site bench overlay: triangulated aligned grid (same as scripts/terrain-fusion-lib.mjs sampleTerrainTier). */
function alignedGridH(g, x, z) {
  const dx = g.dx ?? g.stepM, dz = g.dz ?? g.stepM
  if (x < g.x0 || x > g.x0 + (g.cols - 1) * dx || z < g.z0 || z > g.z0 + (g.rows - 1) * dz) return null
  const fi = Math.min(g.cols - 1 - 1e-9, Math.max(0, (x - g.x0) / dx))
  const fj = Math.min(g.rows - 1 - 1e-9, Math.max(0, (z - g.z0) / dz))
  const i = Math.min(g.cols - 2, Math.floor(fi)), j = Math.min(g.rows - 2, Math.floor(fj))
  const fx = fi - i, fy = fj - j
  const a = j * g.cols + i, bb = a + 1, c = a + g.cols, d = c + 1
  const ha = g.heights[a], hb = g.heights[bb], hc = g.heights[c], hd = g.heights[d]
  if (fx + fy <= 1) return ha + fx * (hb - ha) + fy * (hc - ha)
  return hd + (1 - fy) * (hb - hd) + (1 - fx) * (hc - hd)
}
function terrainH(x, z) {
  // W9 precedence: bench overlay → conflict zones → main graded grid
  for (const bench of HIGH.benches || []) { const bh = alignedGridH(bench, x, z); if (bh != null) return bh }
  for (const zn of HIGH.zones || []) {
    if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) {
      return bilinearGrid(zn.rows, zn.cols, zn.heights, (x - zn.x0) / zn.stepM, (z - zn.z0) / zn.stepM)
    }
  }
  const uv = cornerUVFromXZ(LAND.terrain.cornersXZ, x, z)
  if (!uv) return NaN
  const us = HIGH.us, vs = HIGH.vs
  let lo = 0, hi = us.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (us[m] <= uv[0]) lo = m; else hi = m }
  const i = lo
  lo = 0; hi = vs.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (vs[m] <= uv[1]) lo = m; else hi = m }
  const j = lo
  return bilinearGrid(HIGH.rows, HIGH.cols, HIGH.heights, (uv[0] - us[i]) / (us[i + 1] - us[i]) + i, (uv[1] - vs[j]) / (vs[j + 1] - vs[j]) + j)
}
function slopeAt(x, z) {
  const e = 2.5
  return Math.hypot((terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e), (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e))
}
function nearestRouteM(x, z) {
  let best = Infinity
  for (let i = 0; i < PROFILE.s.length; i += 2) {
    const dx = PROFILE.x[i] - x, dz = PROFILE.z[i] - z
    const d = dx * dx + dz * dz
    if (d < best) best = d
  }
  return Math.sqrt(best)
}
const obstacleCache = new Map()
function obstacleBoxes(spotId) {
  if (obstacleCache.has(spotId)) return obstacleCache.get(spotId)
  let out = []
  const f = resolve(ROOT, 'public/data/landmarks', spotId, 'collision.json')
  if (existsSync(f)) {
    const c = JSON.parse(readFileSync(f, 'utf8'))
    out = (c.proxies || []).filter((q) => q.kind === 'landmark-obstacle').map((q) => ({ c: q.shape.center, h: q.shape.halfExtents, y: q.shape.yawRad || 0 }))
  }
  obstacleCache.set(spotId, out)
  return out
}
function hitsObstacle(spotId, x, z, pad = 1.2) {
  for (const o of obstacleBoxes(spotId)) {
    const dx = x - o.c[0], dz = z - o.c[2]
    const ca = Math.cos(-o.y), sa = Math.sin(-o.y)
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca
    if (Math.abs(lx) <= o.h[0] + pad && Math.abs(lz) <= o.h[2] + pad) return true
  }
  return false
}

function activeAt(s) {
  const w = MANIFEST.windowM
  return MANIFEST.placements.filter((p) => Math.abs(p.s - s) <= (p.windowM ?? w)).map((p) => p.id).sort()
}
function sumTri(ids, tier) {
  let n = 0
  for (const id of ids) {
    const p = MANIFEST.placements.find((q) => q.id === id)
    n += MANIFEST.assets.find((a) => a.id === p.assetId).tiers[tier].triangleCount
  }
  return n
}

function nullScene() { const engine = new NullEngine(); return { engine, scene: new Scene(engine) } }
async function withFileFetch(fn) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const p = resolve(ROOT, 'public', String(url).replace(/^\.?\//, ''))
    if (!existsSync(p)) return new Response('not found', { status: 404 })
    if (p.endsWith('.json')) return new Response(readFileSync(p, 'utf8'), { status: 200 })
    return new Response(readFileSync(p), { status: 200 })
  }
  try { return await fn() } finally { globalThis.fetch = original }
}

// ---------------------------------------------------------------------------
// 1. manifest / content
// ---------------------------------------------------------------------------

test('manifest: 6 ancient-pine assets, official facts, high-poly counts, two tiers', () => {
  assert.equal(MANIFEST.schemaVersion, ANCIENT_PINES_SCHEMA)
  assert.equal(MANIFEST.assets.length, 6, '4–6 high-poly ancient pine assets')
  assert.equal(new Set(MANIFEST.assets.map((a) => a.id)).size, 6)
  for (const id of ['wangren-song', 'wudaifu-song-a', 'wudaifu-song-b', 'duisong-song-tall', 'duisong-song-spread', 'ancient-pine']) {
    assert.ok(MANIFEST.assets.some((a) => a.id === id), 'missing asset ' + id)
  }
  for (const a of MANIFEST.assets) {
    assert.ok(a.name && a.nameEn && a.ageYears >= 100, a.id + ' must be an ancient pine')
    assert.ok(a.heightM >= 5 && a.heightM <= 12, a.id + ' height source target')
    assert.ok(Array.isArray(a.sourceRefs) && a.sourceRefs.length >= 1, a.id + ' needs a public source')
    assert.ok(a.tiers.high.triangleCount >= 30000, a.id + ' high tier must be high-poly, got ' + a.tiers.high.triangleCount)
    assert.ok(a.tiers.standard.triangleCount < a.tiers.high.triangleCount * 0.35, a.id + ' standard tier must be a real LOD')
    assert.ok(a.tiers.high.parts.some((p) => p.material === 'bark') && a.tiers.high.parts.some((p) => p.material === 'needles'))
    assert.ok(a.tiers.high.barkTriangles > 5000 && a.tiers.high.needleTriangles > 10000, a.id + ' needs trunk/branch + needle geometry')
  }
  const totalHigh = MANIFEST.assets.reduce((n, a) => n + a.tiers.high.triangleCount, 0)
  assert.ok(totalHigh > 250000, 'total high triangles ' + totalHigh)
  assert.equal(MANIFEST.totals.highTrianglesAllAssets, totalHigh)
  assert.ok(MANIFEST.totals.excludedLowPolyPines > 0, 'low-poly pines must be replaced around hero spots')
  assert.ok(BUILD.ok === true, 'build report must be ok')
  assert.equal(BUILD.totals.highTrianglesAllAssets, totalHigh)
  assert.ok(BUILD.checks.highMinTriangles >= 30000)
})

test('binary bundles: sha256, layout, index bounds, decoded normals/colours, non-billboard extents', () => {
  for (const a of MANIFEST.assets) {
    for (const tierName of ['high', 'standard']) {
      const t = a.tiers[tierName]
      const file = resolve(TREES, t.file)
      assert.ok(existsSync(file), t.file)
      const buf = readFileSync(file)
      assert.equal(buf.length, t.bytes, t.file + ' bytes')
      assert.equal(sha256(buf), t.sha256, t.file + ' sha256')
      assert.equal(t.layout.positionByte, 0)
      assert.equal(t.layout.colorByte, t.vertexCount * 3 * 4)
      assert.equal(t.layout.indexByte, t.layout.colorByte + t.vertexCount * 4)
      assert.equal(t.layout.indexByte + t.triangleCount * 3 * 4, t.bytes, t.file + ' layout must cover the file')
      assert.equal(t.layout.indexByte % 4, 0)
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      const parts = decodeAncientPineTier(ab, t)
      assert.equal(parts.length, 2)
      let tri = 0, vc = 0
      for (const part of parts) {
        tri += part.indices.length / 3
        vc += part.positions.length / 3
        assert.equal(part.normals.length, part.positions.length)
        assert.equal(part.colors.length, (part.positions.length / 3) * 4)
        let maxIdx = 0
        for (const v of part.indices) { assert.ok(Number.isInteger(v) && v >= 0); if (v > maxIdx) maxIdx = v }
        assert.ok(maxIdx < part.positions.length / 3)
        for (let i = 0; i < part.positions.length; i++) assert.ok(Number.isFinite(part.positions[i]))
        for (let i = 0; i < part.normals.length; i++) assert.ok(Number.isFinite(part.normals[i]))
        for (let i = 0; i < part.normals.length; i += 3) {
          const l = Math.hypot(part.normals[i], part.normals[i + 1], part.normals[i + 2])
          assert.ok(l > 0.5 && l < 1.5, 'usable normal length ' + l)
        }
        for (let i = 0; i < part.colors.length; i++) assert.ok(part.colors[i] >= 0 && part.colors[i] <= 1)
      }
      assert.equal(tri, t.triangleCount)
      assert.equal(vc, t.vertexCount)
      for (const part of t.parts) {
        assert.equal(part.indexStart % 3, 0)
        assert.equal(part.indexCount % 3, 0)
        assert.ok(part.vertexStart + part.vertexCount <= t.vertexCount)
        assert.ok(part.indexStart + part.indexCount <= t.triangleCount * 3)
      }
      // 3-D crown, not a billboard: at least 8 m wide in both horizontal axes for the big pines
      assert.ok(t.bounds.max[0] - t.bounds.min[0] > 6, a.id + ' ' + tierName + ' width X')
      assert.ok(t.bounds.max[2] - t.bounds.min[2] > 6, a.id + ' ' + tierName + ' width Z')
      assert.ok(t.bounds.max[1] - t.bounds.min[1] > 6, a.id + ' ' + tierName + ' height')
    }
  }
  assert.ok(!/Billboard|billboard|Texture|texture|AlphaCutoff|alphaCutoff/.test(ANCIENT_SRC), 'pines are pure geometry, no billboard/texture')
})

// ---------------------------------------------------------------------------
// 2. placement audit
// ---------------------------------------------------------------------------

test('placements: 15 instances at 7 spots cover 望人松 / 五大夫松 / 对松山 and roadside', () => {
  const spots = new Map(MANIFEST.spots.map((s) => [s.id, s]))
  const bySpot = {}
  for (const p of MANIFEST.placements) bySpot[p.spotId] = (bySpot[p.spotId] || 0) + 1
  assert.equal(MANIFEST.placements.length, 15)
  assert.ok(bySpot.wudafusong >= 2, '五大夫松 pair + companion')
  assert.ok(bySpot.wangrensong >= 2, '望人松 hero + companion')
  assert.ok(bySpot.duisongshan >= 5, '对松山 pine-sea grove')
  assert.ok(bySpot.kuaihuosanli >= 1 && bySpot.zhongtianmen >= 1 && bySpot.yunbuqiao >= 1 && bySpot.shibapan >= 1)
  assert.equal(new Set(MANIFEST.placements.map((p) => p.id)).size, MANIFEST.placements.length)
  for (const p of MANIFEST.placements) {
    assert.ok(spots.has(p.spotId), 'unknown spot ' + p.spotId)
    assert.ok(p.role === 'hero' || p.role === 'companion' || p.role === 'roadside')
    assert.ok(p.label && p.assetId)
  }
  const heroes = MANIFEST.placements.filter((p) => p.role === 'hero')
  assert.ok(heroes.length >= 8, 'hero placements: ' + heroes.length)
  assert.ok(heroes.some((p) => p.assetId === 'wangren-song'))
  assert.ok(heroes.some((p) => p.assetId === 'wudaifu-song-a') && heroes.some((p) => p.assetId === 'wudaifu-song-b'))
  assert.ok(heroes.filter((p) => p.assetId.startsWith('duisong-song-')).length >= 5)
})

test('placement audit: terrain, corridor >= 8.8 m, slope, landmark obstacles, spacing', () => {
  for (const p of MANIFEST.placements) {
    const h = terrainH(p.x, p.z)
    assert.ok(Number.isFinite(h), p.id + ' terrain' )
    assert.ok(Math.abs(h - p.groundY) <= 0.06, p.id + ' groundY ' + p.groundY + ' vs ' + h)
    assert.ok(Math.abs(p.y - r2(p.groundY - MANIFEST.sinkM)) <= 0.02, p.id + ' y = groundY - sinkM')
    const nr = nearestRouteM(p.x, p.z)
    assert.ok(nr >= 8.8, p.id + ' is inside the paving corridor: ' + nr.toFixed(2) + ' m')
    assert.ok(nr >= p.nearestRouteM - 0.2, p.id + ' nearestRouteM stale: ' + p.nearestRouteM + ' vs ' + nr)
    const sl = slopeAt(p.x, p.z)
    assert.ok(sl <= 0.46, p.id + ' slope ' + sl.toFixed(2))
    assert.ok(!hitsObstacle(p.spotId, p.x, p.z, 1.2), p.id + ' hits a landmark obstacle box')
    assert.ok(Math.abs(p.slope - r2(sl)) <= 0.06, p.id + ' slope field stale ' + p.slope + ' vs ' + sl)
  }
  for (let i = 0; i < MANIFEST.placements.length; i++) {
    for (let j = i + 1; j < MANIFEST.placements.length; j++) {
      const a = MANIFEST.placements[i], b = MANIFEST.placements[j]
      const d = Math.hypot(a.x - b.x, a.z - b.z)
      assert.ok(d >= 5.5, a.id + ' and ' + b.id + ' are only ' + d.toFixed(1) + ' m apart')
    }
  }
  assert.equal(BUILD.ok, true)
  assert.ok(Math.abs(BUILD.checks.corridorMinM - Math.min(...MANIFEST.placements.map((p) => p.nearestRouteM))) <= 0.15)
})

test('low-poly exclusion circles actually remove fake pines/broadleaf around hero spots', () => {
  assert.equal(MANIFEST.exclusions.length, MANIFEST.placements.length)
  assert.deepEqual([...MANIFEST.exclusionKinds].sort(), ['broadleaf', 'pine'])
  const hit = { pine: 0, broadleaf: 0 }
  for (const z of ZONES) {
    for (const row of z.items) {
      const kind = VEG.kindNames[row[0]]
      if (kind !== 'pine' && kind !== 'broadleaf') continue
      if (MANIFEST.exclusions.some((e) => Math.hypot(row[2] - e.x, row[4] - e.z) <= e.r)) hit[kind]++
    }
  }
  assert.equal(hit.pine, MANIFEST.totals.excludedLowPolyPines)
  assert.equal(hit.broadleaf, MANIFEST.totals.excludedLowPolyBroadleaf)
  assert.ok(hit.pine >= 6, 'should replace at least a handful of low-poly pines, got ' + hit.pine)
  assert.ok(hit.broadleaf >= 1)
})

// ---------------------------------------------------------------------------
// 3. AncientPines runtime (NullEngine, fetch → disk)
// ---------------------------------------------------------------------------

test('AncientPines (NullEngine): s-window streaming, thin instances, enable toggle, dispose', async () => {
  await withFileFetch(async () => {
    const { engine, scene } = nullScene()
    const ap = await createAncientPines(scene, { tier: 'high', baseUrl: './data/trees/' })
    let snap = ap.snapshot()
    assert.equal(snap.schemaVersion, ANCIENT_PINES_SCHEMA)
    assert.equal(snap.placementCount, 15)
    assert.deepEqual(snap.activePlacements, [])
    assert.equal(snap.visibleTriangles, 0)
    assert.equal(snap.fetchCount, 0)
    assert.equal(scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX)).length, 0)

    // ---- 望人松 window (5 placements, 4 assets) ----
    const ids = activeAt(7182)
    assert.equal(ids.length, 5)
    await ap.activateForS(7182)
    snap = ap.snapshot()
    assert.deepEqual([...snap.activePlacements].sort(), ids)
    assert.deepEqual([...snap.loadedAssets].sort(), ['ancient-pine', 'wangren-song', 'wudaifu-song-a', 'wudaifu-song-b'])
    assert.equal(snap.visibleTriangles, sumTri(ids, 'high'))
    assert.equal(snap.visibleInstances, 5)
    assert.equal(snap.visibleMeshCount, 8)
    assert.equal(snap.meshCount, 8)
    assert.equal(snap.errors.length, 0)
    assert.ok(snap.loadMs < 5000, 'decode/load ms ' + snap.loadMs)
    assert.equal(snap.fetchCount, 4)
    assert.equal(snap.lowPolyExcluded.pine, MANIFEST.totals.excludedLowPolyPines)
    assert.ok(snap.activeSpots.includes('wangrensong') && snap.activeSpots.includes('wudafusong'))

    const pineMeshes = scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX))
    assert.equal(pineMeshes.length, 8)
    for (const m of pineMeshes) {
      assert.equal(m.isPickable, false)
      assert.equal(m.checkCollisions, false)
      assert.equal(m.alwaysSelectAsActiveMesh, true)
      assert.equal(m.metadata.role, 'ancient-pine')
      assert.equal(m.isEnabled(), true)
      assert.ok(m.thinInstanceCount > 0)
      assert.ok(!m.physicsBody, 'ancient pine meshes must not own a physics body')
    }
    const byAsset = Object.fromEntries(pineMeshes.map((m) => [m.metadata.assetId, m]))
    assert.equal(byAsset['wangren-song'].thinInstanceCount, 1)
    assert.equal(byAsset['ancient-pine'].thinInstanceCount, 2)
    assert.equal(byAsset['wudaifu-song-a'].thinInstanceCount, 1)
    assert.equal(byAsset['wudaifu-song-b'].thinInstanceCount, 1)

    // ---- visibility toggle (same hook as landscapeSet({vegetation:false})) ----
    ap.setEnabled(false)
    snap = ap.snapshot()
    assert.equal(snap.visibleTriangles, 0)
    assert.equal(snap.visibleMeshCount, 0)
    assert.equal(snap.instances, 5)
    assert.equal(snap.enabled, false)
    assert.ok(pineMeshes.every((m) => !m.isEnabled()))
    ap.setEnabled(true)
    assert.equal(ap.snapshot().visibleTriangles, sumTri(ids, 'high'))
    assert.ok(pineMeshes.every((m) => m.isEnabled()))

    // ---- 对松山 window (6 placements, 2 assets) ----
    const ids2 = activeAt(7722)
    assert.equal(ids2.length, 6)
    await ap.activateForS(7722)
    snap = ap.snapshot()
    assert.deepEqual([...snap.activePlacements].sort(), ids2)
    assert.equal(snap.visibleTriangles, sumTri(ids2, 'high'))
    assert.equal(snap.visibleInstances, 6)
    assert.equal(snap.visibleMeshCount, 4)
    assert.equal(snap.fetchCount, 6, 'no refetch when streaming back within already loaded assets')
    assert.deepEqual([...snap.activeSpots], ['duisongshan'])
    const enabledNames = scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX) && m.isEnabled()).map((m) => m.name)
    assert.equal(enabledNames.length, 4)
    assert.ok(enabledNames.every((n) => n.includes('duisong-song-')))
    assert.equal(byAsset['ancient-pine'].isEnabled(), false)

    // ---- back to start: no placements, everything hidden ----
    await ap.activateForS(0)
    snap = ap.snapshot()
    assert.deepEqual(snap.activePlacements, [])
    assert.equal(snap.visibleTriangles, 0)
    assert.equal(snap.visibleMeshCount, 0)
    assert.equal(scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX) && m.isEnabled()).length, 0)

    ap.dispose()
    assert.equal(scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX)).length, 0)
    assert.equal(ap.snapshot().active, false)
    engine.dispose()
  })
})

test('AncientPines standard tier: same windows, real LOD geometry (much fewer triangles)', async () => {
  await withFileFetch(async () => {
    const { engine, scene } = nullScene()
    const ap = await createAncientPines(scene, { tier: 'standard', baseUrl: './data/trees/' })
    const ids = activeAt(7182)
    await ap.activateForS(7182)
    const snap = ap.snapshot()
    assert.equal(snap.tier, 'standard')
    assert.equal(snap.visibleTriangles, sumTri(ids, 'standard'))
    assert.ok(snap.visibleTriangles < sumTri(ids, 'high') * 0.25, 'standard window must be a real LOD')
    assert.equal(snap.visibleMeshCount, 8)
    ap.dispose(); engine.dispose()
  })
})

test('RoadsideVegetation integration: ancientPines attached, low-poly filtered, disabled/disposed with vegetation', async () => {
  await withFileFetch(async () => {
    const a = nullScene(); const b = nullScene()
    const veg = await createRoadsideVegetation(a.scene, { tier: 'high', density: 1, baseUrl: './data/landscape/' })
    const vegOff = await createRoadsideVegetation(b.scene, { tier: 'high', density: 1, baseUrl: './data/landscape/', ancientPines: false })
    await veg.activateForS(7182)
    await vegOff.activateForS(7182)
    const snap = veg.snapshot()
    const off = vegOff.snapshot()
    assert.ok(snap.ancientPines, 'vegetation snapshot carries ancientPines')
    assert.equal(snap.ancientPineError, null)
    assert.deepEqual([...snap.ancientPines.activePlacements].sort(), activeAt(7182))
    assert.equal(snap.ancientPines.visibleTriangles, sumTri(activeAt(7182), 'high'))
    assert.equal(off.ancientPines, null)
    assert.ok(snap.byKind.pine.instances < off.byKind.pine.instances, 'low-poly pines near hero spots should be replaced')
    assert.ok(snap.ancientPines.lowPolyExcluded.pine > 0)
    assert.equal(a.scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX)).length, 8)
    assert.equal(b.scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX)).length, 0)

    veg.setEnabled(false)
    assert.equal(veg.snapshot().visibleInstanceCount, 0)
    assert.equal(veg.snapshot().ancientPines.visibleTriangles, 0)
    assert.equal(a.scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX) && m.isEnabled()).length, 0)
    veg.setEnabled(true)
    assert.equal(veg.snapshot().ancientPines.visibleTriangles, sumTri(activeAt(7182), 'high'))

    veg.dispose(); vegOff.dispose()
    assert.equal(a.scene.meshes.filter((m) => m.name.startsWith(ANCIENT_PINE_MESH_PREFIX)).length, 0)
    a.engine.dispose(); b.engine.dispose()
  })
})

// ---------------------------------------------------------------------------
// 4. wiring / invariants
// ---------------------------------------------------------------------------

test('wiring: roadsideVegetation owns ancientPines; app.ts untouched; no physics; ?pines=0 switch', () => {
  for (const needle of [
    "from './ancientPines.ts'",
    'createAncientPines(scene',
    'this.ancientPines.tick(s)',
    'this.ancientPines.activateForS(s)',
    'this.ancientPines?.setEnabled(this.enabled)',
    'this.ancientPines?.dispose()',
    'ancientPines: this.ancientPines ? this.ancientPines.snapshot() : null',
    "get('pines')",
    'this.ancientPines.exclusionKinds.includes(kind)',
  ]) assert.ok(ROADSIDE_SRC.includes(needle), 'roadsideVegetation.ts missing: ' + needle)
  // app.ts keeps its existing createRoadsideVegetation call → no app.ts change needed for W11.
  assert.ok(APP_SRC.includes('createRoadsideVegetation(this.scene, { tier: config.tier, density: config.density })'))
  assert.ok(!/PhysicsBody|PhysicsAggregate|PhysicsShape|registerBeforeRender|enablePhysics/.test(ANCIENT_SRC), 'ancientPines must stay visual-only')
  assert.ok(!/PhysicsBody|PhysicsAggregate|PhysicsShape|registerBeforeRender|enablePhysics/.test(ROADSIDE_SRC))
  assert.ok(!/Billboard|Texture/.test(ANCIENT_SRC))
  assert.ok(ANCIENT_SRC.includes('twoSidedLighting'), 'needle material should use two-sided lighting for single-triangle needles')
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'))
  assert.ok(String(pkg.scripts['pano:pines:unit'] || '').includes('ancientPines.test.mjs'))
  assert.ok(String(pkg.scripts['pano:pines:e2e'] || '').includes('pano-pines-e2e.mjs'))
})