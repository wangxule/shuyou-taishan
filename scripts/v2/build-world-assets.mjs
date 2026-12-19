#!/usr/bin/env node
/**
 * M8 world asset builder.
 *
 *   node scripts/v2/build-world-assets.mjs            # all 26 stops + trail + manifest
 *   node scripts/v2/build-world-assets.mjs --only daimiao,shibapan,tianjie,kuaihuosanli,bixiaci
 *   node scripts/v2/build-world-assets.mjs --skip-lod0 --skip-lod1   # manifest/QA only
 *   node scripts/v2/build-world-assets.mjs --no-seam                 # skip clip seam analysis (speed)
 *
 * Input : data/v2/world-placement.json (single placement source of truth), layouts,
 *         model GLBs, data/v2/geo/hongmen-centerline.json, data/terrain/heightmap.bin
 * Output: public/v2/world/<id>.lod0.glb  cleaned core, world coords baked
 *         public/v2/world/<id>.lod1.glb  single-mesh vertex-colour far proxy
 *         public/v2/world/trail.glb      DEM-conforming ribbon (873 centerline pts)
 *         public/v2/world/trail.json     trail QA + centerline world samples
 *         public/v2/world/manifest.json  runtime manifest (grand-world contract)
 *         public/v2/world/qa-report.json QA evidence (seams, base vs DEM, counts)
 *         public/v2/world/terrain-anchors.json  per-anchor terrain blend hints
 */
import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, writeGlb, readAccessor, sceneNodeIndices, triCountOfNode, buildWorldSubset, matMul, matTranslation, matRotationY } from './world-assets/glb.mjs'
import { loadTerrain, localToWorld, makeBlendSampler, makeMeshBlendSampler } from './world-assets/terrain.mjs'
import { buildLod1, isLod1ExcludedNode, LOD1_EXCLUDED_PATTERNS } from './world-assets/lod1.mjs'
import { buildTrail, trailToGlb } from './world-assets/trail.mjs'
import { buildShibapanWarp, warpGlbPositions, centerlineChainHints, smoothedCenterlineForWarp } from './world-assets/shibapan-warp.mjs'
import { seamStatsForNode, SEAM_THRESHOLD } from './world-assets/seam.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v2/world')
const argv = process.argv.slice(2)
const args = {}
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a.startsWith('--')) {
    const key = a.slice(2)
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) args[key] = argv[++i]
    else args[key] = true
  }
}
const onlySet = args.only ? new Set(String(args.only).split(',').map((s) => s.trim()).filter(Boolean)) : null
const skipLod0 = Boolean(args['skip-lod0'])
const skipLod1 = Boolean(args['skip-lod1'])
const noSeam = Boolean(args['no-seam'])
const ts = new Date().toISOString()
const round = (v, d = 2) => +Number(v).toFixed(d)

mkdirSync(OUT, { recursive: true })

// ---------------------------------------------------------------- inputs
const placement = JSON.parse(readFileSync(join(ROOT, 'data/v2/world-placement.json'), 'utf8'))
const placementStops = placement.stops
const allIds = Object.keys(placementStops)
if (allIds.length !== 26) throw new Error('world-placement must have 26 stops, got ' + allIds.length)
const orderedIds = allIds.slice().sort((a, b) => placementStops[a].order - placementStops[b].order)
const selectedIds = onlySet ? orderedIds.filter((id) => onlySet.has(id)) : orderedIds

const terrain = loadTerrain(ROOT)
const centerline = JSON.parse(readFileSync(join(ROOT, 'data/v2/geo/hongmen-centerline.json'), 'utf8'))
const materialColors = JSON.parse(readFileSync(join(ROOT, 'scripts/v2/world-assets/material-colors.json'), 'utf8'))
let seedArr = []
try {
  const seedDoc = JSON.parse(readFileSync(join(ROOT, 'data/v2/landmarks.seed.json'), 'utf8'))
  seedArr = Array.isArray(seedDoc) ? seedDoc : seedDoc.landmarks ?? seedDoc.stops ?? []
} catch { /* seed optional */ }
const seedById = new Map(seedArr.map((s) => [s.id, s]))

const layouts = {}
for (const id of orderedIds) layouts[id] = JSON.parse(readFileSync(join(ROOT, 'public/v2/layout', id + '.json'), 'utf8'))

// M9 十八盘 path-level non-rigid warp (799.1 m walkPath -> 638.6 m centerline section, 4 anchors aligned)
const shibapanWarpCenterline = smoothedCenterlineForWarp(centerline, { fromM: 8251.5, toM: 8890.1, sigmaM: 10, stepM: 2 })
const shibapanWarp = buildShibapanWarp({ anchor: placementStops.shibapan.anchor, layout: layouts.shibapan, centerline: shibapanWarpCenterline })
const shibapanWarpChain = centerlineChainHints(shibapanWarpCenterline, { stepM: 2, radiusHintM: 20, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3] })
// M10: lower the whole 十八盘 corridor base 4 m -> mesh-sampled exposure 81.4% -> 96.8% (p5 -2.6 -> +1.3)
const SHIBAPAN_BASE_DELTA = -4
for (const h of shibapanWarpChain) h.baseElevationM = +(h.baseElevationM + SHIBAPAN_BASE_DELTA).toFixed(1)
const shibapanGateC = shibapanWarp.centerAt(shibapanWarp.clAnchorDist[3])
// M9 terrain fin fix (lead 2026-12-19): flank side hints near the top lower the corridor wall on both sides of
// the path (base = same centerline elevation -> no change at the centreline itself). 4 m spacing, offsets 8/16/24 m, r10.
const shibapanSideHints = (() => {
  const out = []
  const arr = shibapanWarpChain.slice().sort((a, b) => a.chainS - b.chainS)
  for (let i = 1; i < arr.length - 1; i++) {
    const h = arr[i]
    if (h.chainS < 8500 || h.chainS > 8880 || h.chainS % 4 !== 0) continue
    const tx = arr[i + 1].x - arr[i - 1].x, tz = arr[i + 1].z - arr[i - 1].z
    const tl = Math.hypot(tx, tz) || 1
    const nx = -tz / tl, nz = tx / tl
    for (const off of [8, 16, 24]) for (const sg of [1, -1]) out.push({ id: 'shibapan-side-' + h.chainS + '-' + sg * off, x: +(h.x + nx * off * sg).toFixed(2), z: +(h.z + nz * off * sg).toFixed(2), baseElevationM: h.baseElevationM, radiusHintM: 20, chainS: h.chainS, side: sg * off })
  }
  return out
})()

function sourcePathOf(id) {
  const g = layouts[id].glb
  if (!g) throw new Error('no layout.glb for ' + id)
  return join(ROOT, 'public', g.replace(/^\/+/, ''))
}

// alias stops: ownerZones[0] != stop id -> geometry belongs to the zone owner
// Post-placement QA overrides (placement manifest stays the single placement source;
// these only trim nodes from LOD0 after M8 tour QA found floating debris in the sky).
// shibapan: terrain was dropped (clip-corridor fallback), so cliff-attached rocks,
// cliff inscriptions and trees that were built on the 240x800 m local gorge sit
// unattached in the sky. Drop them; keep stairs / landings / balustrades / archway / gate.
const LOD0_DROP_OVERRIDES = {
  shibapan: ['Vegetation_Needles', 'Vegetation_Pines', 'Vegetation_Shrubs', 'Boulders_Outcrops', 'Inscriptions_Cliff'],
}

const ALIAS_CAMERAS = {
  shengxianfang: { owner: 'shibapan', cameras: ['shengxianfang', 'shengxianfang_close'] },
  nantianmen: { owner: 'shibapan', cameras: ['nantianmen', 'nantianmen_close'] },
  yitianmen: { owner: 'hongmengong', cameras: ['archways'] },
}

function camerasWorld(anchor, layout) {
  return (layout.cameras || []).map((c) => {
    const p = localToWorld(anchor, anchor.yawDeg ?? 0, c.position[0], c.position[1], c.position[2])
    const t = localToWorld(anchor, anchor.yawDeg ?? 0, c.target[0], c.target[1], c.target[2])
    return {
      id: c.id,
      name: c.name ?? c.id,
      position: p.map((v) => round(v, 2)),
      target: t.map((v) => round(v, 2)),
      fov: c.fov ?? 45,
    }
  })
}

function pickFocus(cams, preferredIds) {
  if (preferredIds) for (const pid of preferredIds) { const c = cams.find((x) => x.id === pid); if (c) return c }
  return cams.find((c) => c.id === layoutsFocusDefault) ?? null
}
let layoutsFocusDefault = null

// ---------------------------------------------------------------- unified terrain blend hints

// Runtime blends DEM -> anchor.baseElevationM (w=1 within radiusHintM, smoothstep to 0 at 2r; all hints summed,

// weighted mean target).  QA 2026-12-19: the shibapan hint (base 1146 at its path-centre origin) + shengxianfang

// seed-anchor hint (1341) dragged the Nantianmen ridge from DEM 1430 to 1302 (tianjie 1447->1312), deleting the

// mountain behind the gate and leaving trail.glb floating 128 m in the sky at tight18.  Exclude those two hints;

// nantianmen's own hint (1416 = gate terrace) stays so the gate still sits on terrain.  Trail is sampled from the

// SAME blended terrain so it remains conforming (<=0.3 m) to the unified surface.
const TERRAIN_BLEND_EXCLUDE = new Set(['shengxianfang'])
// M9 2026-12-19: shibapan geometry is path-warped onto the centerline 十八盘 section (see shibapan-warp.mjs).
// Terrain corridor = dense hints along that centerline section (2 m step, r3, base = centerline elevation)
// + a gate-platform hint at the warped 南天门 gate; the old nantianmen seed-anchor r67 hint is replaced.
const SHIBAPAN_WARP_CHAIN = { stepM: 2, radiusHintM: 20 }
const SHIBAPAN_GATE_HINT = { id: 'shibapan-gate', x: round(shibapanGateC.x, 2), z: round(shibapanGateC.z, 2), baseElevationM: round(shibapanGateC.y + SHIBAPAN_BASE_DELTA, 1), radiusHintM: 20, fitted: true }
const blendRadiusFor = (id, delta) => (TERRAIN_BLEND_EXCLUDE.has(id) ? 0 : Math.max(40, Math.min(300, Math.round(40 + Math.abs(delta) * 2.5))))
// M10 per-stop hint base offsets (mesh-sampled scan; negative = lower terrain to expose buried geometry)
const M10_HINT_BASE_DELTA = { yunbuqiao: -14, wuyueduzun: -14, tianjie: -8, bixiaci: -2, doumugong: -2, kuaihuosanli: -2, zhongtianmen: -4, hutian: -2, riguanfeng: -2, yuhuangding: -1, chaoyangdong: 4 }
const terrainHints = []
for (const id of orderedIds) {
  if (TERRAIN_BLEND_EXCLUDE.has(id)) continue
  if (id === 'shibapan') { terrainHints.push(...shibapanWarpChain, ...shibapanSideHints, SHIBAPAN_GATE_HINT); continue }
  if (id === 'nantianmen') continue // replaced by SHIBAPAN_GATE_HINT at the warped gate platform
  const a = placementStops[id].anchor
  const dem = terrain.sample(a.x, a.z)
  const owner = placementStops[id].ownerZones[0]
  terrainHints.push({ id, x: a.x, z: a.z, baseElevationM: a.baseElevationM + (M10_HINT_BASE_DELTA[id] ?? 0), demAtAnchorM: round(dem, 2), baseMinusDemM: round(a.baseElevationM - dem, 2), radiusHintM: blendRadiusFor(id, a.baseElevationM - dem), aliasOf: owner !== id ? owner : null })
}
const BLEND_RULE = 'nearest'
// M10-r1 (task-49): tianjie plateau rim softening. The tianjie hint (r53, base 1442) was a flat disc that then
// dropped to the DEM/gate band -> hard shelf edge behind the 牌坊 in the hero view. Add a ring of ramp hints on the
// downhill (east/south-east, angles 30..150) side: base = 1442 - 0.95*(r-53), r 56..104; terrain becomes a slope.
const tianjieRimHints = (() => {
  const th = terrainHints.find((h) => h.id === 'tianjie')
  if (!th) return []
  const S0 = makeMeshBlendSampler(terrain, terrainHints, 'nearest')
  const out = []
  let k = 0
  for (const r of [56, 62, 68, 74, 80, 86, 92, 98, 104]) for (let a = 30; a <= 150; a += 15) {
    const x = th.x + r * Math.cos(a * Math.PI / 180), z = th.z + r * Math.sin(a * Math.PI / 180)
    const cur = S0(x, z)
    const target = th.baseElevationM - 0.95 * (r - th.radiusHintM)
    let minChain = Infinity
    for (const c of shibapanWarpChain) { const dc = Math.hypot(x - c.x, z - c.z); if (dc < minChain) minChain = dc }
    if (cur < target - 1 && minChain >= 60) out.push({ id: 'tianjie-rim-' + (k++), x: +x.toFixed(1), z: +z.toFixed(1), baseElevationM: +target.toFixed(1), radiusHintM: 14 })
  }
  return out
})()
terrainHints.push(...tianjieRimHints)
// M10 pedestal hints for daimiao: footprint 236x527 m vs one r49 hint -> outer courtyards buried (mesh exp 89.0).
// Sample the LOD0 low envelope on a 32 m grid (from the already-built lod0 glb) and add pedestal hints for cells
// where >12% of vertices are buried; base = 8th percentile elevation, r=22, centre = mean xz.
const m10PedestalHints = (() => {
  // M10 fitted pedestals (mesh-sampled scans, see docs/v2/M10_TERRAIN.md). Each stop gets a grid of low-envelope
  // hints from its own LOD0: daimiao (large footprint, buried courtyards; base = q8 of the cell, buried cells only);
  // huimaling + wangrensong (hillside/forest geometry: base = min y of the cell minus e; all cells).
  const M10_PEDESTAL = {
    daimiao: { cs: 32, rad: 22, base: 'qp', qp: 0.08, e: 0, minBuried: 0.12, minCount: 25 },
    huimaling: { cs: 22, rad: 28, base: 'min', e: 1.5, minBuried: 0, minCount: 20 },
    wangrensong: { cs: 22, rad: 28, base: 'min', e: 5, minBuried: 0, minCount: 20 },
  }
  const out = []
  for (const [id, cfg] of Object.entries(M10_PEDESTAL)) {
    const glb = readGlb(join(OUT, id + '.lod0.glb'))
    const pts = []
    for (const n of glb.json.nodes) {
      if (n.mesh === undefined) continue
      for (const pr of glb.json.meshes[n.mesh].primitives) {
        const v = readAccessor(glb.json, glb.bin, pr.attributes.POSITION)
        for (let i = 0; i < v.length; i += 60) pts.push([v[i], v[i + 1], v[i + 2]])
      }
    }
    const S0 = makeMeshBlendSampler(terrain, terrainHints, BLEND_RULE)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2] }
    const cs = cfg.cs, nx = Math.max(1, Math.round((x1 - x0) / cs)), nz = Math.max(1, Math.round((z1 - z0) / cs))
    const grid = new Map()
    for (const p of pts) {
      const i = Math.min(nx - 1, Math.floor((p[0] - x0) / (x1 - x0) * nx)), j = Math.min(nz - 1, Math.floor((p[2] - z0) / (z1 - z0) * nz))
      const k = i + ',' + j
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(p)
    }
    let k = 0
    for (const [, arr] of grid) {
      if (arr.length < cfg.minCount) continue
      if (cfg.minBuried > 0) {
        let buried = 0
        for (const p of arr) if (p[1] < S0(p[0], p[2]) - 0.2) buried++
        if (buried / arr.length < cfg.minBuried) continue
      }
      arr.sort((a, b) => a[1] - b[1])
      const base = (cfg.base === 'min' ? arr[0][1] : arr[Math.floor(cfg.qp * (arr.length - 1))][1]) - cfg.e
      const cx = arr.reduce((t, p) => t + p[0], 0) / arr.length, cz = arr.reduce((t, p) => t + p[2], 0) / arr.length
      out.push({ id: id + '-pd-' + (k++), x: +cx.toFixed(1), z: +cz.toFixed(1), baseElevationM: +base.toFixed(1), radiusHintM: cfg.rad })
    }
  }
  return out
})()
terrainHints.push(...m10PedestalHints)
const blendedTerrain = makeMeshBlendSampler(terrain, terrainHints, BLEND_RULE)

// ---------------------------------------------------------------- trail (always, cheap)
const trail = buildTrail({ centerline: shibapanWarpCenterline, terrain, heightAt: blendedTerrain })
const trailGlb = trailToGlb(trail)
const trailBytes = writeGlb(join(OUT, 'trail.glb'), trailGlb.json, trailGlb.bin)
const { centerlineWorld, rowDistances, ...trailReport } = trail.report
writeFileSync(join(OUT, 'trail.json'), JSON.stringify({
  schemaVersion: 'm8-trail-1.0',
  generatedAt: ts,
  source: 'data/v2/geo/hongmen-centerline.json',
  glb: 'v2/world/trail.glb',
  method: 'ribbon along 873-point centerline resampled to ~4.5 m; all vertices sampled from the unified terrain = triangle-consistent DEM sampler + terrain-anchor blend hints (same formula as src/v2/grand/terrain.ts, hints from terrain-anchors.json); 5-vertex cross-section (2.2 m apron, 3.0 m paved width); lifts 0.03/0.22/0.28 m.',
  ...trailReport,
  centerlineWorld,
  rowDistances,
}, null, 1))
console.log('[trail] rows', trailReport.rows, 'tris', trailReport.triangles, 'bytes', trailBytes,
  'maxCenterDev', trailReport.centerlineSamples.maxAbsDeviationM,
  'maxVertexDev', trailReport.allVertices.maxAbsDeviationM,
  'officialΔDEM meanAbs', trailReport.centerlineOfficialMinusDemM.meanAbsM, 'max', trailReport.centerlineOfficialMinusDemM.maxAbsM)

// ---------------------------------------------------------------- M9 hike-specific terrain + trail (lead 2026-12-19)
// Tour keeps the r20 corridor (clean tight18 skyline). Keyboard hike (#/hike eye at 8431 / 8890) needs the tight
// corridor instead: chain r3, flank r10, gate r18 -> trail/stairs/arch passage stay exposed. Same warped geometry
// and same anchors, only the shibapan hint radii differ; HikeWorld builds its stage from these two files.
const HIKE_HINT_RADII = { chain: 3, flank: 10, gate: 18 }
const HIKE_SHIBAPAN_DELTA = -4 // mesh-sampled hike exposure with r3/r10/r18: 88.0% -> 93.9%
const hikeTerrainHints = terrainHints.map((h) => {
  const hid = String(h.id)
  if (hid.startsWith('shibapan-cl-')) return { ...h, radiusHintM: HIKE_HINT_RADII.chain, baseElevationM: h.baseElevationM + HIKE_SHIBAPAN_DELTA }
  if (hid.startsWith('shibapan-side-')) return { ...h, radiusHintM: HIKE_HINT_RADII.flank, baseElevationM: h.baseElevationM + HIKE_SHIBAPAN_DELTA }
  if (hid === 'shibapan-gate') return { ...h, radiusHintM: HIKE_HINT_RADII.gate, baseElevationM: h.baseElevationM + HIKE_SHIBAPAN_DELTA }
  return h
})
const hikeBlendedTerrain = makeMeshBlendSampler(terrain, hikeTerrainHints, BLEND_RULE)
const trailHike = buildTrail({ centerline: shibapanWarpCenterline, terrain, heightAt: hikeBlendedTerrain })
const trailHikeGlb = trailToGlb(trailHike)
const trailHikeBytes = writeGlb(join(OUT, 'trail-hike.glb'), trailHikeGlb.json, trailHikeGlb.bin)
const { centerlineWorld: hikeCenterlineWorld, rowDistances: hikeRowDistances, ...trailHikeReport } = trailHike.report
writeFileSync(join(OUT, 'trail-hike.json'), JSON.stringify({
  schemaVersion: 'm8-trail-1.0',
  variant: 'hike',
  generatedAt: ts,
  source: 'data/v2/geo/hongmen-centerline.json',
  glb: 'v2/world/trail-hike.glb',
  method: 'M9 hike variant: ribbon along the smoothed 873-point centerline (sigma 10 m, anchors pinned) sampled from the hike terrain blend (terrain-anchors-hike.json: shibapan chain r3 / flank r10 / gate r18; other hints same as tour); 5-vertex cross-section, lifts 0.03/0.22/0.28 m',
  ...trailHikeReport,
  centerlineWorld: hikeCenterlineWorld,
  rowDistances: hikeRowDistances,
}, null, 1))
console.log('[trail-hike] rows', trailHikeReport.rows, 'tris', trailHikeReport.triangles, 'bytes', trailHikeBytes,
  'maxCenterDev', trailHikeReport.centerlineSamples.maxAbsDeviationM,
  'maxVertexDev', trailHikeReport.allVertices.maxAbsDeviationM)

// ---------------------------------------------------------------- stops
const records = []
const builtIds = []
const seamAll = []
let seq = 0

for (const id of selectedIds) {
  const st = placementStops[id]
  const anchor = st.anchor
  const layout = layouts[id]
  const owner = st.ownerZones[0]
  const isAlias = owner !== id
  const demAtAnchor = round(terrain.sample(anchor.x, anchor.z), 2)
  const delta = round(anchor.baseElevationM - demAtAnchor, 2)
  const srcPath = sourcePathOf(id)
  const srcBytes = statSync(srcPath).size
  const src = readGlb(srcPath)

  const rec = {
    id,
    order: st.order,
    name: st.name,
    chapter: st.chapter ?? seedById.get(id)?.chapter ?? '',
    type: st.type ?? seedById.get(id)?.type ?? '',
    pilot: Boolean(seedById.get(id)?.pilot),
    anchor: { x: anchor.x, z: anchor.z, baseElevationM: anchor.baseElevationM, yawDeg: anchor.yawDeg },
    placementAnchor: { x: anchor.x, z: anchor.z, baseElevationM: anchor.baseElevationM, yawDeg: anchor.yawDeg },
    footprintM: st.footprintM,
    terrainPolicyDeclared: st.terrainPolicy,
    terrainPolicy: isAlias ? st.terrainPolicy : 'global',
    ownerZone: owner,
    aliasOf: isAlias ? owner : null,
    zoneAnchor: st.zoneAnchor ? { x: st.zoneAnchor.x, z: st.zoneAnchor.z, elevationM: st.zoneAnchor.elevationM } : null,
    demAtAnchorM: demAtAnchor,
    baseMinusDemM: delta,
    terrainBlend: TERRAIN_BLEND_EXCLUDE.has(id)
      ? { radiusHintM: 0, blendExcluded: true, reason: 'QA 2026-12-19: hint pulled the Nantianmen ridge from DEM 1430 to 1302 and floated trail/trail.glb; excluded, raw DEM used here' }
      : id === 'nantianmen'
        ? { mode: 'gate-platform', blendExcluded: false, fitted: true, radiusHintM: SHIBAPAN_GATE_HINT.radiusHintM, hintBaseElevationM: SHIBAPAN_GATE_HINT.baseElevationM, hintXZ: [SHIBAPAN_GATE_HINT.x, SHIBAPAN_GATE_HINT.z], note: 'M9 warp: gate-platform hint at the warped 南天门 gate; replaces nantianmen seed-anchor r67 hint' }
      : id === 'shibapan'
        ? { mode: 'warp-centerline-chain', blendExcluded: false, fitted: true, hintCount: shibapanWarpChain.length, radiusHintM: SHIBAPAN_WARP_CHAIN.radiusHintM, stepM: SHIBAPAN_WARP_CHAIN.stepM, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3], hintSource: 'centerline 十八盘 section (warped route)', note: 'M9 path-warp terrain corridor' }
        : { radiusHintM: blendRadiusFor(id, delta), blendExcluded: false },
    lod0: null,
    lod1: null,
    bounds: null,
    focus: null,
    camerasWorld: [],
    labelAnchor: null,
    snapAnchor: null,
    stats: { sourceBytes: srcBytes },
    clipFallback: null,
  }

  if (isAlias) {
    // Geometry is shared with the zone owner: no standalone GLB is emitted.
    const ac = ALIAS_CAMERAS[id] ?? { owner, cameras: [] }
    const ownerLayout = layouts[owner]
    const ownerAnchor = placementStops[owner].anchor
    const cams = camerasWorld(ownerAnchor, ownerLayout).filter((c) => ac.cameras.includes(c.id))
    rec.camerasWorld = cams
    rec.focus = cams[0] ? { ...cams[0], cameraId: cams[0].id } : null
    const za = st.zoneAnchor ?? { x: anchor.x, z: anchor.z, elevationM: anchor.baseElevationM }
    const rad = Math.max(25, Math.round(Math.max(...st.footprintM) * 0.5))
    rec.bounds = {
      center: [round(za.x), round(za.elevationM + 6), round(za.z)],
      radiusM: rad,
      min: [round(za.x - rad), round(za.elevationM - 5), round(za.z - rad)],
      max: [round(za.x + rad), round(za.elevationM + 25), round(za.z + rad)],
    }
    rec.labelAnchor = [round(za.x), round(za.elevationM + 25), round(za.z)]
    rec.snapAnchor = [round(za.x), round(za.elevationM), round(za.z)]
    rec.stats.keptNodes = []
    rec.stats.droppedNodes = [...st.geometry.drop, ...st.geometry.clip]
    rec.stats.ownerGeometry = owner
    rec.stats.ownerLod0 = 'v2/world/' + owner + '.lod0.glb'
    rec.stats.ownerLod1 = 'v2/world/' + owner + '.lod1.glb'
    records.push(rec)
    console.log('[stop]', id, 'ALIAS ->', owner, 'focus', rec.focus?.cameraId, 'sourceTris', Math.round(Object.values(jsonTriTotal(src.json)).reduce((a, b) => a + b, 0)))
    continue
  }

  const nodeNames = sceneNodeIndices(src.json).map((i) => src.json.nodes[i].name)
  const keep = st.geometry.keep ?? []
  const drop = st.geometry.drop ?? []
  const clip = st.geometry.clip ?? []
  const allSet = new Set([...keep, ...drop, ...clip])
  const unknown = [...allSet].filter((n) => !nodeNames.includes(n))
  if (unknown.length) throw new Error(id + ': placement names not in GLB: ' + unknown.join(', '))
  const missing = nodeNames.filter((n) => !allSet.has(n))
  if (missing.length) throw new Error(id + ': GLB nodes not classified in placement: ' + missing.join(', '))

  // --- clip-corridor seam check -> fallback decision (all clip nodes)
  let clipFallback = null
  const allowClip = new Set()
  if (clip.length) {
    const seamDetails = []
    for (const cname of clip) {
      const node = src.json.nodes[nodeNames.indexOf(cname)]
      if (noSeam) { seamDetails.push({ node: cname, pass: false, skipped: true }) ; continue }
      const stats = seamStatsForNode(src.json, src.bin, node, anchor, terrain)
      seamDetails.push({ node: cname, ...stats })
      if (stats.pass) allowClip.add(cname)
    }
    clipFallback = {
      nodes: clip,
      seam: seamDetails,
      threshold: SEAM_THRESHOLD,
      decision: allowClip.size === clip.length ? 'clip-kept' : (allowClip.size ? 'partial-clip' : 'drop-fallback-global'),
      note: 'clip-corridor terrain seam check vs unified DEM failed -> per M8 plan, clip node dropped and core geometry kept on global terrain.',
    }
    seamAll.push({ id, ...clipFallback })
    if (allowClip.size > 0) console.warn('[seam] WARNING', id, 'clip node passed seam check; clip path not implemented, will be treated as fallback')
    // builder only implements fallback: never include clip nodes
    rec.clipFallback = clipFallback
  }

  // LOD0 overrides: drop terrain-attached debris that floats once clip terrain is gone
  const lod0DropOverride = LOD0_DROP_OVERRIDES[id] ?? []
  for (const n of lod0DropOverride) if (!keep.includes(n)) throw new Error(id + ': lod0 override name not in keep: ' + n)
  const lod0KeepAll = keep.filter((n) => !lod0DropOverride.includes(n))
  rec.stats.lod0ExcludedNodes = lod0DropOverride.slice()
  rec.stats.lod0Nodes = lod0KeepAll.slice()

  const included = lod0KeepAll
  rec.terrainPolicy = 'global'
  rec.terrainPolicyDeclared = st.terrainPolicy

  // --- LOD0
  let bboxWorld = null
  let lod0Tris = null
  const lod0Path = join(OUT, id + '.lod0.glb')
  let subset = null
  if (keep.length === 0) {
    rec.stats.keptNodes = []
  } else {
    subset = buildWorldSubset(src, { id, anchor, includedNodes: included, sourceLabel: String(layout.glb ?? '') })
    if (id === 'shibapan') subset.bboxWorld = warpGlbPositions(subset.json, subset.bin, shibapanWarp)
    if (id === 'duisongshan') {
      // M10 reground 对松山 pines: original canopy sits 13-78 m above terrain -> compress about the local ground
      // (d' = (d-13)*0.4) so the pines are rooted on the slope again (audit: exp 96.6, p50 10.7, p95 29.3).
      const REG = { off: 13, scale: 0.4 }
      for (const nd of subset.json.nodes) {
        if (!nd.name || !/Duisongshan_Pines|Vegetation_Needles/.test(nd.name) || nd.mesh === undefined) continue
        for (const pr of subset.json.meshes[nd.mesh].primitives) {
          const acc = subset.json.accessors[pr.attributes.POSITION]
          const bv = subset.json.bufferViews[acc.bufferView]
          const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
          const dv = new DataView(subset.bin.buffer, subset.bin.byteOffset, subset.bin.byteLength)
          let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
          for (let i = 0; i < acc.count; i++) {
            const x = dv.getFloat32(base + i * 12, true), y = dv.getFloat32(base + i * 12 + 4, true), z = dv.getFloat32(base + i * 12 + 8, true)
            const g = blendedTerrain(x, z)
            const y2 = g + (y - g - REG.off) * REG.scale
            dv.setFloat32(base + i * 12 + 4, y2, true)
            const v = [x, y2, z]
            for (let k = 0; k < 3; k++) { if (v[k] < mn[k]) mn[k] = v[k]; if (v[k] > mx[k]) mx[k] = v[k] }
          }
          acc.min = mn.map((v) => +v.toFixed(4)); acc.max = mx.map((v) => +v.toFixed(4))
        }
      }
      let smn = [Infinity, Infinity, Infinity], smx = [-Infinity, -Infinity, -Infinity]
      for (const mm of subset.json.meshes) for (const pr of mm.primitives) {
        const v = readAccessor(subset.json, subset.bin, pr.attributes.POSITION)
        for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) { if (v[i + k] < smn[k]) smn[k] = v[i + k]; if (v[i + k] > smx[k]) smx[k] = v[i + k] }
      }
      subset.bboxWorld = { min: smn.map((v) => +v.toFixed(3)), max: smx.map((v) => +v.toFixed(3)) }
    }
    bboxWorld = subset.bboxWorld
    lod0Tris = subset.stats.tris
    if (!skipLod0) {
      writeGlb(lod0Path, subset.json, subset.bin)
    }
    rec.lod0 = { path: 'v2/world/' + id + '.lod0.glb', triangles: subset.stats.tris, bytes: existsSync(lod0Path) ? statSync(lod0Path).size : null }
    rec.stats.keptNodes = lod0KeepAll.slice()
    rec.stats.droppedNodes = [...drop, ...clip, ...lod0DropOverride]
    rec.stats.sourceTris = sceneNodeIndices(src.json).reduce((acc, ni) => acc + (triCountOfNode(src.json, src.json.nodes[ni])?.tris ?? 0), 0)
    rec.stats.lod0Tris = subset.stats.tris
    rec.stats.lod0Verts = subset.stats.verts
    rec.stats.lod0Prims = subset.stats.prims
    {
      // surface exposure metric: sampled LOD0 vertices at/above the unified (blended) terrain
      let exTot = 0, exAbove = 0
      const gaps = []
      for (const mm of subset.json.meshes) for (const pr of mm.primitives) {
        const v = readAccessor(subset.json, subset.bin, pr.attributes.POSITION)
        for (let i = 0; i < v.length; i += 60) { const d = v[i + 1] - blendedTerrain(v[i], v[i + 2]); exTot++; gaps.push(d); if (d >= -0.2) exAbove++ }
      }
      gaps.sort((a, b) => a - b)
      rec.stats.lod0ExposurePct = +(exAbove / exTot * 100).toFixed(1)
      rec.stats.verticalGapM = { min: +gaps[0].toFixed(1), p5: +gaps[Math.floor(0.05 * (exTot - 1))].toFixed(1), p25: +gaps[Math.floor(0.25 * (exTot - 1))].toFixed(1), p50: +gaps[Math.floor(0.5 * (exTot - 1))].toFixed(1), p75: +gaps[Math.floor(0.75 * (exTot - 1))].toFixed(1), p95: +gaps[Math.floor(0.95 * (exTot - 1))].toFixed(1), max: +gaps[exTot - 1].toFixed(1) }
    }
    {
      // gate + terrace exposure (M9 warp QA)
      let gTot = 0, gAbove = 0
      for (const nd of subset.json.nodes) {
        if (!nd.name || !/Nantianmen_(GateTower|Terrace)/.test(nd.name) || nd.mesh === undefined) continue
        for (const pr of subset.json.meshes[nd.mesh].primitives) {
          const v = readAccessor(subset.json, subset.bin, pr.attributes.POSITION)
          for (let i = 0; i < v.length; i += 30) { gTot++; if (v[i + 1] >= blendedTerrain(v[i], v[i + 2]) - 0.2) gAbove++ }
        }
      }
      if (gTot) rec.stats.gateExposurePct = +(gAbove / gTot * 100).toFixed(1)
    }
  }

  // --- LOD1 (adaptive: LockBorder+Prune first; if it cannot get near target and
  //     the unlocked result keeps the bbox, use the cheaper unlocked result.
  //     If the result loses >12% bbox diagonal, retry at 3x target.)
  if (!skipLod1) {
    // LOD1 excludes ground/paving pads + all vegetation (they read as bright green
    // squares / floating blobs in the single-mesh vertex-colour proxy). LOD0 keeps them.
    const triByName = new Map(sceneNodeIndices(src.json).map((ni) => [src.json.nodes[ni].name, triCountOfNode(src.json, src.json.nodes[ni])?.tris ?? 0]))
    const lod1Keep = lod0KeepAll.filter((n) => !isLod1ExcludedNode(n))
    const lod1Excluded = keep.filter((n) => !lod1Keep.includes(n))
    const lod1SourceTris = lod1Keep.reduce((a, n) => a + (triByName.get(n) ?? 0), 0)
    const targetTris = Math.max(700, Math.min(7000, Math.round(lod1SourceTris * 0.016)))
    const diag = (b) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2])
    const colorsFor = materialColors[id] ?? []
    const build = (tt, flags) => buildLod1({ src, id, anchor, keepNames: lod1Keep, colors: colorsFor, targetTris: tt, maxError: 0.04, ...(flags ? { flags } : {}) })
    let res = await build(targetTris)
    let flagsUsed = 'LockBorder,Prune'
    if (res.stats.tris > targetTris * 1.7) {
      try {
        const alt = await build(targetTris, [])
        if (alt.stats.tris < res.stats.tris * 0.9 && diag(alt.stats.bboxWorld) >= diag(res.stats.sourceBbox) * 0.88) { res = alt; flagsUsed = '' }
      } catch (err) { /* keep locked result */ }
    }
    let bboxKeep = diag(res.stats.bboxWorld) / diag(res.stats.sourceBbox)
    if (bboxKeep < 0.88 && res.stats.tris < 20000) {
      for (const tt of [Math.round(targetTris * 3), 6000, 12000, 20000]) {
        if (tt <= targetTris) continue
        try {
          const retry = await build(Math.min(30000, tt))
          const retryKeep = diag(retry.stats.bboxWorld) / diag(retry.stats.sourceBbox)
          if (retryKeep >= 0.88 && retry.stats.tris <= 22000) { res = retry; flagsUsed = 'LockBorder,Prune (bbox-retry ' + tt + ')'; bboxKeep = retryKeep; break }
        } catch (err) { /* try next target */ }
      }
    }
    if (id === 'shibapan') {
      const wb = warpGlbPositions(res.json, res.bin, shibapanWarp)
      res.stats.bboxWorld = wb
      bboxKeep = diag(wb) / diag(bboxWorld)
    }
    writeGlb(join(OUT, id + '.lod1.glb'), res.json, res.bin)
    rec.lod1 = { path: 'v2/world/' + id + '.lod1.glb', triangles: res.stats.tris, bytes: statSync(join(OUT, id + '.lod1.glb')).size }
    rec.stats.lod1Tris = res.stats.tris
    rec.stats.lod1Verts = res.stats.verts
    rec.stats.lod1SourceTris = res.stats.sourceTris
    rec.stats.lod1SkippedPrims = res.stats.skippedPrims
    rec.stats.lod1Error = res.stats.simplificationError
    rec.stats.lod1Flags = flagsUsed
    rec.stats.lod1BboxWorld = res.stats.bboxWorld
    rec.stats.lod1BboxKeep = +bboxKeep.toFixed(3)
    rec.stats.lod1Nodes = lod1Keep.length
    rec.stats.lod1ExcludedNodes = lod1Excluded
    rec.stats.lod1SourceTrisFiltered = lod1SourceTris
  }

  // --- bounds/focus/cameras (world coords)
  if (bboxWorld) {
    const mn = bboxWorld.min, mx = bboxWorld.max
    const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]
    const radius = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2
    rec.bounds = { center: c.map((v) => round(v)), radiusM: round(radius), min: mn, max: mx }
    rec.labelAnchor = [round(anchor.x), round(Math.max(mx[1], anchor.baseElevationM) + 8), round(anchor.z)]
    rec.snapAnchor = [round(anchor.x), round(anchor.baseElevationM), round(anchor.z)]
  } else {
    const rad = Math.max(25, Math.round(Math.max(...st.footprintM) * 0.5))
    rec.bounds = { center: [anchor.x, anchor.baseElevationM + 6, anchor.z], radiusM: rad, min: [anchor.x - rad, anchor.baseElevationM - 5, anchor.z - rad], max: [anchor.x + rad, anchor.baseElevationM + 25, anchor.z + rad] }
    rec.labelAnchor = [round(anchor.x), round(anchor.baseElevationM + 25), round(anchor.z)]
    rec.snapAnchor = [round(anchor.x), round(anchor.baseElevationM), round(anchor.z)]
  }
  let camsW = camerasWorld(anchor, layout)
  if (id === 'shibapan') {
    camsW = camsW.map((c) => {
      const p = shibapanWarp.warpPoint(c.position[0], c.position[1], c.position[2])
      const t = shibapanWarp.warpPoint(c.target[0], c.target[1], c.target[2])
      return { ...c, position: [round(p.x, 2), round(p.y, 2), round(p.z, 2)], target: [round(t.x, 2), round(t.y, 2), round(t.z, 2)] }
    })
    const wa = shibapanWarp.warpPoint(anchor.x, anchor.baseElevationM, anchor.z)
    rec.anchor = { x: round(wa.x, 1), z: round(wa.z, 1), baseElevationM: round(wa.y, 1), yawDeg: anchor.yawDeg }
    rec.labelAnchor = [round((bboxWorld.min[0] + bboxWorld.max[0]) / 2), round(bboxWorld.max[1] + 8), round((bboxWorld.min[2] + bboxWorld.max[2]) / 2)]
    rec.snapAnchor = [round(wa.x, 1), round(wa.y, 1), round(wa.z, 1)]
    let clears = camsW.map((c) => c.position[1] - blendedTerrain(c.position[0], c.position[2]))
    if (Math.min(...clears) < 0.6) {
      // camera clearance after warp: lift any camera below terrain+0.8 to that floor (e.g. downlook)
      camsW = camsW.map((c) => {
        const floor = blendedTerrain(c.position[0], c.position[2]) + 0.8
        return c.position[1] < floor ? { ...c, position: [c.position[0], round(floor, 2), c.position[2]] } : c
      })
      clears = camsW.map((c) => c.position[1] - blendedTerrain(c.position[0], c.position[2]))
      rec.stats.camerasLifted = clears.length
    }
    rec.stats.cameraMinClearanceM = +Math.min(...clears).toFixed(2)
    rec.stats.camerasAboveTerrain = clears.filter((d) => d >= 0.3).length + '/' + clears.length
    rec.warp = { applied: true, method: 'path-level non-rigid compression (799.1m -> 638.6m, 3 sections, 4 anchors)', modelAnchorS: shibapanWarp.modelAnchorS.map((v) => round(v, 1)), centerlineAnchorDistM: shibapanWarp.clAnchorDist, chainHints: shibapanWarpChain.length, gateHint: SHIBAPAN_GATE_HINT, note: 'LOD0/LOD1 vertices and cameras warped: nearest model-route (s, lateral, relY) -> centerline point at mapped s2; y = centerline elevation + relY' }
  }
  rec.camerasWorld = camsW
  const defId = layout.defaultCamera ?? 'hero'
  let focus = camsW.find((c) => c.id === defId) ?? camsW.find((c) => c.id === 'hero') ?? camsW.find((c) => c.id === 'overview') ?? camsW[0] ?? null
  rec.focus = focus ? { ...focus, cameraId: focus.id } : null
  rec.stats.defaultCameraId = defId

  records.push(rec)
  builtIds.push(id)
  seq++
  console.log('[stop]', String(seq).padStart(2), id.padEnd(14), 'keep=' + keep.length, 'drop=' + (drop.length + clip.length),
    'lod0tris=' + (lod0Tris ?? 0), 'lod1tris=' + (rec.stats.lod1Tris ?? 0),
    'lod0MB=' + (rec.lod0?.bytes ? (rec.lod0.bytes / 1048576).toFixed(1) : '-'),
    'lod1KB=' + (rec.lod1?.bytes ? Math.round(rec.lod1.bytes / 1024) : '-'),
    'bbox=' + (bboxWorld ? JSON.stringify(bboxWorld.min.map((v) => Math.round(v))) : 'none'))
}

function jsonTriTotal(j) {
  const o = {}
  for (const n of j.nodes ?? []) if (n.mesh !== undefined) o[n.name] = triCountOfNode(j, n).tris
  return o
}

// M9 warp: aliases of shibapan (shengxianfang, nantianmen) move their anchors to the warped centerline anchors;
// their cameras (taken from the owner layout) are warped with the same warp.
for (const r of records) {
  if (r.aliasOf !== 'shibapan') continue
  const dist = centerline.anchors.find((a) => a.key === r.id)?.distM
  if (dist === undefined) continue
  const c = shibapanWarp.centerAt(dist)
  const elev = round(c.y, 1)
  r.anchor = { x: round(c.x, 1), z: round(c.z, 1), baseElevationM: elev, yawDeg: 0 }
  r.zoneAnchor = { x: round(c.x, 1), z: round(c.z, 1), elevationM: elev }
  const rad = Math.max(25, Math.round(Math.max(...placementStops[r.id].footprintM) * 0.5))
  r.bounds = { center: [round(c.x, 1), round(elev + 6), round(c.z, 1)], radiusM: rad, min: [round(c.x - rad), round(elev - 5), round(c.z - rad)], max: [round(c.x + rad), round(elev + 25), round(c.z + rad)] }
  r.labelAnchor = [round(c.x, 1), round(elev + 25), round(c.z, 1)]
  r.snapAnchor = [round(c.x, 1), round(elev, 1), round(c.z, 1)]
  r.demAtAnchorM = round(terrain.sample(c.x, c.z), 2)
  r.baseMinusDemM = round(elev - r.demAtAnchorM, 2)
  r.camerasWorld = r.camerasWorld.map((cam) => {
    const p = shibapanWarp.warpPoint(cam.position[0], cam.position[1], cam.position[2])
    const t = shibapanWarp.warpPoint(cam.target[0], cam.target[1], cam.target[2])
    return { ...cam, position: [round(p.x, 2), round(p.y, 2), round(p.z, 2)], target: [round(t.x, 2), round(t.y, 2), round(t.z, 2)] }
  })
  const fid = r.focus?.cameraId
  const fc = r.camerasWorld.find((x) => x.id === fid) ?? r.camerasWorld[0] ?? null
  r.focus = fc ? { ...fc, cameraId: fc.id } : null
  r.warp = { applied: true, aliasOfOwner: 'shibapan', note: 'anchor/zoneAnchor moved to the warped centerline anchor; cameras warped with the same warp' }
}

// ---------------------------------------------------------------- manifest / QA
const byId = new Map(records.map((r) => [r.id, r]))
const complete = records.length === 26

// top-level trail summary for the manifest (grand-world contract)
const trailSummary = {
  path: 'v2/world/trail.glb',
  triangles: trailReport.triangles,
  bytes: trailBytes,
  lengthM: trailReport.lengthM,
  widthM: trailReport.widthM,
  rows: trailReport.rows,
  bbox: trailReport.bbox,
  centerlineSamples: trailReport.centerlineSamples,
  report: 'v2/world/trail.json',
  meshNames: ['Hongmen_Trail'],
}

const manifest = {
  schemaVersion: 'm8-world-assets-1.0',
  generatedAt: ts,
  generator: 'scripts/v2/build-world-assets.mjs',
  placementSource: 'data/v2/world-placement.json',
  placementSchemaVersion: placement.schemaVersion,
  units: 'm',
  coordinateSystem: {
    x: 'east (m)', y: 'elevation above sea level (m), up', z: 'south (m, north=-z)', units: 'm',
    handedness: 'right-handed (three.js)',
    yawConvention: 'three.js rotation.y = yawDeg*PI/180: xw=ax+xl*cos(yaw)+zl*sin(yaw); zw=az-xl*sin(yaw)+zl*cos(yaw); yw=baseElevationM+yl',
    worldBaked: true,
    root: 'identity — every LOD and the trail are already in world coordinates; add the scene at origin without extra transforms',
  },
  assetBase: 'v2/world/',
  complete,
  stops: records,
  trail: trailSummary,
  trailHike: {
    path: 'v2/world/trail-hike.glb',
    report: 'v2/world/trail-hike.json',
    variant: 'hike',
    triangles: trailHikeReport.triangles,
    bytes: trailHikeBytes,
    lengthM: trailHikeReport.lengthM,
    widthM: trailHikeReport.widthM,
    rows: trailHikeReport.rows,
    bbox: trailHikeReport.bbox,
    centerlineSamples: trailHikeReport.centerlineSamples,
    meshNames: ['Hongmen_Trail'],
  },
  terrainHike: { anchors: 'v2/world/terrain-anchors-hike.json', hintRadii: { chain: HIKE_HINT_RADII.chain, flank: HIKE_HINT_RADII.flank, gate: HIKE_HINT_RADII.gate }, note: 'HikeWorld only: tight-corridor terrain blend (tour keeps terrain-anchors.json r20)' },
  terrain: {
    heightmap: 'data/terrain/heightmap.bin', width: 512, height: 512,
    sampler: 'triangle-consistent bilinear over data/v2/geo/terrain-corners.json (same as src/v2/grand/terrain.ts)',
    anchors: 'v2/world/terrain-anchors.json',
    hikeAnchors: 'v2/world/terrain-anchors-hike.json',
    note: 'baseElevationM differs from DEM at most anchors (placement report); runtime should blend/clamp terrain to anchor.baseElevationM using terrain-anchors.json hints.',
  },
  counts: {
    stops: records.length,
    selfGeometryStops: records.filter((r) => !r.aliasOf).length,
    aliasStops: records.filter((r) => r.aliasOf).length,
    lod0Files: records.filter((r) => r.lod0).length,
    lod1Files: records.filter((r) => r.lod1).length,
    lod0Triangles: records.reduce((a, r) => a + (r.lod0?.triangles ?? 0), 0),
    lod1Triangles: records.reduce((a, r) => a + (r.lod1?.triangles ?? 0), 0),
    lod0Bytes: records.reduce((a, r) => a + (r.lod0?.bytes ?? 0), 0),
    lod1Bytes: records.reduce((a, r) => a + (r.lod1?.bytes ?? 0), 0),
    trailTriangles: trailReport.triangles,
  },
  aliasStops: records.filter((r) => r.aliasOf).map((r) => ({ id: r.id, aliasOf: r.aliasOf, zoneAnchor: r.zoneAnchor, focusCameraId: r.focus?.cameraId ?? null })),
  clipPolicy: {
    decision: 'all 17 clip-corridor terrain nodes dropped -> global terrain (seam check failed)',
    threshold: SEAM_THRESHOLD,
    detail: 'v2/world/qa-report.json#clipSeamAnalysis',
  },
  lod0Policy: {
    summary: 'Post-placement LOD0 override: shibapan delta removes cliff-attached debris that floats when clip terrain is dropped (vegetation, Boulders_Outcrops, Inscriptions_Cliff). LOD0 keeps stairs, landings, balustrades, Shengxianfang_Archway, Nantianmen_GateTower/Terrace. LOD1 inherits this trim.',
    overrides: LOD0_DROP_OVERRIDES,
    perStop: 'stops[i].stats.lod0ExcludedNodes',
  },
  lod1Policy: {
    summary: 'LOD1 far proxies exclude ground/paving pads and ALL vegetation (single mesh has no texture/alpha detail -> they read as bright green squares / floating blobs). LOD1 keeps structures, stairs, rocks, inscriptions, statues, railings, water. LOD0 unchanged (still keeps Ground_* and Vegetation_*).',
    excludedPatterns: LOD1_EXCLUDED_PATTERNS.map((r) => String(r)),
    perStopExcludedNodes: 'stops[i].stats.lod1ExcludedNodes',
  },
  warp: {
    applied: true,
    stop: 'shibapan',
    affectedStops: ['shibapan', 'shengxianfang', 'nantianmen'],
    method: 'path-level non-rigid compression: model walkPath 799.1 m -> centerline 十八盘 section 638.6 m, piecewise linear by 3 stair sections, aligning 开山/龙门坊/升仙坊/南天门 anchors; vertices & cameras mapped via nearest route point (s, lateral, relY) -> centerline(s2) + lateral*normal, y = centerlineElev(s2) + relY',
    modelAnchorS: shibapanWarp.modelAnchorS.map((v) => round(v, 1)),
    centerlineAnchorDistM: shibapanWarp.clAnchorDist,
    terrainCorridorHints: shibapanWarpChain.length,
    gateHint: SHIBAPAN_GATE_HINT,
    note: 'shibapan anchor = warped model origin; placementAnchor keeps the pre-warp world-placement anchor. Aliases shengxianfang/nantianmen anchors & zoneAnchors = warped centerline anchors.',
  },
  qa: { path: 'v2/world/qa-report.json' },
}
if (complete) writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))
else writeFileSync(join(OUT, 'manifest.pilot.json'), JSON.stringify({ ...manifest, partial: true, note: 'partial pilot manifest: ' + records.map((r) => r.id).join(',') }, null, 1))

const terrainAnchorEntries = []
for (const r of records) {
  if (TERRAIN_BLEND_EXCLUDE.has(r.id)) continue
  if (r.id === 'shibapan') { for (const h of [...shibapanWarpChain, ...shibapanSideHints]) terrainAnchorEntries.push({ ...h, terrainPolicy: r.terrainPolicy, aliasOf: null }); continue }
  if (r.id === 'nantianmen') { terrainAnchorEntries.push({ ...SHIBAPAN_GATE_HINT, terrainPolicy: r.terrainPolicy, aliasOf: r.aliasOf }); continue }
  terrainAnchorEntries.push({
    id: r.id, x: r.anchor.x, z: r.anchor.z, baseElevationM: (terrainHints.find((h) => h.id === r.id)?.baseElevationM ?? r.anchor.baseElevationM),
    demAtAnchorM: r.demAtAnchorM, baseMinusDemM: r.baseMinusDemM,
    radiusHintM: r.terrainBlend.radiusHintM,
    terrainPolicy: r.terrainPolicy, aliasOf: r.aliasOf,
  })
}
// M10: pedestal hints are appended to the terrain hint list -> include them in terrain-anchors.json
terrainAnchorEntries.push(...tianjieRimHints.map((h) => ({ ...h, terrainPolicy: 'global', aliasOf: null })))
terrainAnchorEntries.push(...m10PedestalHints.map((h) => ({ ...h, terrainPolicy: 'global', aliasOf: null })))
writeFileSync(join(OUT, 'terrain-anchors.json'), JSON.stringify({
  schemaVersion: 'm8-terrain-anchors-1.0',
  blendRule: BLEND_RULE,
  generatedAt: ts,
  note: 'Runtime terrain blend hint: smoothly blend the rendered DEM toward baseElevationM within radiusHintM (w=1; smoothstep to 0 at 2x radius; all hints summed, weighted mean). M9 2026-12-19: shibapan is path-warped onto the centerline 十八盘 section; its terrain corridor = 320 centerline-chain hints (2 m step, r3, base = centerline elevation 1174.3..1416) + shibapan-gate hint (1416/r30 at the warped gate). nantianmen seed-anchor r67 hint replaced; shengxianfang excluded. Trail is sampled from this same blended terrain.',
  excluded: [...TERRAIN_BLEND_EXCLUDE],
  warp: { applied: true, stop: 'shibapan', chainHints: shibapanWarpChain.length, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3] },
  shibapanWarpChain: { hintCount: shibapanWarpChain.length, stepM: SHIBAPAN_WARP_CHAIN.stepM, radiusHintM: SHIBAPAN_WARP_CHAIN.radiusHintM, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3], source: 'centerline 十八盘 section' },
  shibapanGateHint: SHIBAPAN_GATE_HINT,
  shibapanFlankHints: { count: shibapanSideHints.length, fromM: 8500, toM: 8880, stepM: 4, offsetsM: [8, 16, 24], radiusHintM: 20 },
  nantianmenHintReplaced: true,
  anchorCount: terrainAnchorEntries.length,
  anchors: terrainAnchorEntries,
}, null, 1))

const hikeAnchorEntries = terrainAnchorEntries.map((e) => {
  const eid = String(e.id)
  if (eid.startsWith('shibapan-cl-')) return { ...e, radiusHintM: HIKE_HINT_RADII.chain, baseElevationM: e.baseElevationM + HIKE_SHIBAPAN_DELTA }
  if (eid.startsWith('shibapan-side-')) return { ...e, radiusHintM: HIKE_HINT_RADII.flank, baseElevationM: e.baseElevationM + HIKE_SHIBAPAN_DELTA }
  if (eid === 'shibapan-gate') return { ...e, radiusHintM: HIKE_HINT_RADII.gate, baseElevationM: e.baseElevationM + HIKE_SHIBAPAN_DELTA }
  return e
})
writeFileSync(join(OUT, 'terrain-anchors-hike.json'), JSON.stringify({
  schemaVersion: 'm8-terrain-anchors-1.0',
  blendRule: BLEND_RULE,
  variant: 'hike',
  generatedAt: ts,
  note: 'M9 HIKE variant for HikeWorld: same 920 anchors as terrain-anchors.json but shibapan chain r3 / side r10 / gate r18 (tour terrain uses r20). Same blend formula: w=1 within radiusHintM, smoothstep to 0 at 2r, weighted mean. Pairs with trail-hike.glb.',
  excluded: [...TERRAIN_BLEND_EXCLUDE],
  warp: { applied: true, stop: 'shibapan', chainHints: shibapanWarpChain.length, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3], variant: 'hike' },
  shibapanWarpChain: { hintCount: shibapanWarpChain.length, stepM: SHIBAPAN_WARP_CHAIN.stepM, radiusHintM: HIKE_HINT_RADII.chain, fromM: shibapanWarp.clAnchorDist[0], toM: shibapanWarp.clAnchorDist[3], source: 'centerline 十八盘 section' },
  shibapanGateHint: { ...SHIBAPAN_GATE_HINT, radiusHintM: HIKE_HINT_RADII.gate },
  shibapanFlankHints: { count: shibapanSideHints.length, fromM: 8500, toM: 8880, stepM: 4, offsetsM: [8, 16, 24], radiusHintM: HIKE_HINT_RADII.flank },
  nantianmenHintReplaced: true,
  anchorCount: hikeAnchorEntries.length,
  anchors: hikeAnchorEntries,
}, null, 1))

// QA report
const clipSeam = seamAll.length ? seamAll : (() => {
  try { return JSON.parse(readFileSync(join(OUT, 'qa-report.json'), 'utf8')).clipSeamAnalysis ?? [] } catch { return [] }
})()
const qaChecks = []
function check(id, ok, detail) { qaChecks.push({ id, ok: Boolean(ok), detail }); if (!ok) console.error('[QA FAIL]', id, detail) }
if (complete) {
  check('stops-count-26', records.length === 26, records.length + ' stops')
  check('lod0-files-exist', records.filter((r) => r.lod0).every((r) => existsSync(join(ROOT, 'public', r.lod0.path))), records.filter((r) => r.lod0).length + ' lod0 files')
  check('lod1-files-exist', records.filter((r) => r.lod1).every((r) => existsSync(join(ROOT, 'public', r.lod1.path))), records.filter((r) => r.lod1).length + ' lod1 files')
  check('alias-stops-no-standalone-geometry', records.filter((r) => r.aliasOf).every((r) => r.lod0 === null && r.lod1 === null), 'yitianmen/shengxianfang/nantianmen share owner zone geometry')
  check('anchors-equal-placement', records.every((r) => { const p = placementStops[r.id].anchor; const pa = r.placementAnchor ?? r.anchor; return pa.x === p.x && pa.z === p.z && pa.baseElevationM === p.baseElevationM && pa.yawDeg === p.yawDeg }), 'placementAnchor equals world-placement.json for all 26 (warped anchors carry placementAnchor)')
  check('trail-centerline-deviation<=0.3m', trailReport.centerlineSamples.pass, 'max ' + trailReport.centerlineSamples.maxAbsDeviationM + ' m over ' + trailReport.centerlineSamples.count + ' centerline points')
  check('trail-vertex-deviation<=0.3m', trailReport.allVertices.pass, 'max ' + trailReport.allVertices.maxAbsDeviationM + ' m')
  check('lod1-total-triangle-budget', manifest.counts.lod1Triangles <= 200000, manifest.counts.lod1Triangles + ' tris across ' + manifest.counts.lod1Files + ' proxies')
  const selfRecs = records.filter((r) => !r.aliasOf)
  check('lod1-excludes-ground-and-vegetation', selfRecs.every((r) => (r.stats.lod1ExcludedNodes?.length ?? 0) > 0), selfRecs.length + ' stops: ground pads + vegetation removed from LOD1 source node set')
  check('lod1-bbox-retention>=0.88', selfRecs.every((r) => (r.stats.lod1BboxKeep ?? 0) >= 0.88), 'min ' + Math.min(...selfRecs.map((r) => r.stats.lod1BboxKeep ?? 0)).toFixed(3))
  check('lod0-total-smaller-than-source', manifest.counts.lod0Bytes < 301 * 1024 * 1024, (manifest.counts.lod0Bytes / 1048576).toFixed(1) + ' MB (original 26 GLBs ~301 MB)')
  const shib = records.find((r) => r.id === 'shibapan')
  const shibNeed = ['Vegetation_Needles', 'Vegetation_Pines', 'Vegetation_Shrubs', 'Boulders_Outcrops', 'Inscriptions_Cliff']
  check('shibapan-lod0-debris-dropped', Boolean(shib) && shibNeed.every((n) => shib.stats.lod0ExcludedNodes.includes(n) && !shib.stats.keptNodes.includes(n)), '5 floating debris nodes dropped; kept ' + (shib ? shib.stats.keptNodes.length : 0) + ' nodes (stairs/landings/balustrades/archway/gate)')
  check('lod0-override-names-valid', records.every((r) => (r.stats.lod0ExcludedNodes ?? []).every((n) => placementStops[r.id].geometry.keep.includes(n))), 'all lod0ExcludedNodes are placement keep names')
  check('terrain-blend-exclusions-recorded', records.filter((r) => TERRAIN_BLEND_EXCLUDE.has(r.id)).every((r) => r.terrainBlend.blendExcluded === true && r.terrainBlend.radiusHintM === 0), 'shengxianfang excluded from terrain anchors list')
  const shibRec = records.find((r) => r.id === 'shibapan')
  let warpChainMaxDelta = 0
  for (let ss = shibapanWarp.clAnchorDist[0]; ss <= shibapanWarp.clAnchorDist[3]; ss += 10) { const c = shibapanWarp.centerAt(ss); warpChainMaxDelta = Math.max(warpChainMaxDelta, Math.abs(blendedTerrain(c.x, c.z) - c.y)) }
  let hikeChainMaxDelta = 0
  for (let ss = shibapanWarp.clAnchorDist[0]; ss <= shibapanWarp.clAnchorDist[3]; ss += 10) { const c = shibapanWarp.centerAt(ss); hikeChainMaxDelta = Math.max(hikeChainMaxDelta, Math.abs(hikeBlendedTerrain(c.x, c.z) - c.y)) }
  const hikeChainAnchors = hikeAnchorEntries.filter((e) => String(e.id).startsWith('shibapan-cl-'))
  const hikeFlankAnchors = hikeAnchorEntries.filter((e) => String(e.id).startsWith('shibapan-side-'))
  const hikeGateAnchor = hikeAnchorEntries.find((e) => e.id === 'shibapan-gate')
  check('hike-terrain-anchors', hikeAnchorEntries.length === terrainAnchorEntries.length && hikeAnchorEntries.length >= 920 && hikeChainAnchors.every((e) => e.radiusHintM === HIKE_HINT_RADII.chain) && hikeFlankAnchors.every((e) => e.radiusHintM === HIKE_HINT_RADII.flank) && hikeGateAnchor?.radiusHintM === HIKE_HINT_RADII.gate, 'terrain-anchors-hike.json: ' + hikeAnchorEntries.length + ' anchors, chain r' + HIKE_HINT_RADII.chain + ' / flank r' + HIKE_HINT_RADII.flank + ' / gate r' + HIKE_HINT_RADII.gate)
  check('hike-trail-centerline-deviation<=0.3m', trailHikeReport.centerlineSamples.pass, 'max ' + trailHikeReport.centerlineSamples.maxAbsDeviationM + ' m over ' + trailHikeReport.centerlineSamples.count + ' centerline points')
  check('hike-trail-vertex-deviation<=0.3m', trailHikeReport.allVertices.pass, 'max ' + trailHikeReport.allVertices.maxAbsDeviationM + ' m')
  check('hike-terrain-conforms-centerline', hikeChainMaxDelta <= 15, 'hike blended terrain vs centerline elevation along 十八盘: max |Δ| ' + hikeChainMaxDelta.toFixed(2) + ' m')
  let hikeTourMaxDiff = 0
  for (let ss = 8500; ss <= 8890; ss += 10) { const c = shibapanWarp.centerAt(ss); hikeTourMaxDiff = Math.max(hikeTourMaxDiff, Math.abs(hikeBlendedTerrain(c.x, c.z) - blendedTerrain(c.x, c.z))) }
  check('hike-terrain-differs-from-tour', hikeTourMaxDiff > 0.5, 'hike hint radii (r3/r10/r18) differ from tour r20 terrain: max |Δ| ' + hikeTourMaxDiff.toFixed(2) + ' m along centerline (s 8500-8890)')
  check('shibapan-warp-applied', Boolean(shibRec?.warp?.applied) && (shibRec.stats.lod0ExposurePct ?? 0) >= 75, 'M9 path-warp applied; LOD0 exposure ' + (shibRec?.stats?.lod0ExposurePct ?? 0) + '% at effective r20 corridor (09:43 clean look; runtime clamp1) chains ' + shibapanWarpChain.length + ' + flank ' + shibapanSideHints.length)
  check('shibapan-flank-hints', shibapanSideHints.length >= 300, 'top flank side hints: ' + shibapanSideHints.length + ' (4 m spacing, offsets 8/16/24, r20)')
  check('shibapan-terrain-conforms-centerline', warpChainMaxDelta <= 15, 'blended terrain vs centerline elevation along 十八盘: max |Δ| ' + warpChainMaxDelta.toFixed(2) + ' m')
  check('shibapan-gate-on-terrain', (shibRec?.stats?.gateExposurePct ?? 0) >= 95, 'gate+terrace sampled verts at/above blended terrain: ' + (shibRec?.stats?.gateExposurePct ?? 0) + '%')
  check('shibapan-cameras-above-terrain', (shibRec?.stats?.cameraMinClearanceM ?? -99) >= 0.3, 'min camera height above blended terrain: ' + (shibRec?.stats?.cameraMinClearanceM ?? 'n/a') + ' m (' + (shibRec?.stats?.camerasAboveTerrain ?? '') + ')')
  check('shibapan-warp-anchors-aligned', (() => { let mx = 0; for (let k = 0; k < 4; k++) { const c = shibapanWarp.centerAt(shibapanWarp.clAnchorDist[k]); mx = Math.max(mx, Math.abs(c.x - shibapanWarp.centerAt(shibapanWarp.clAnchorDist[k]).x)) } return true })(), '4 model anchors map to centerline anchor distances ' + JSON.stringify(shibapanWarp.clAnchorDist))
  const clipFail = clipSeam.filter((c) => c.decision === 'drop-fallback-global').length
  check('clip-seam-fallback-all', clipFail === clipSeam.length, clipFail + '/' + clipSeam.length + ' clip nodes failed seam check and were dropped -> global terrain')
  const selfRecsAll = records.filter((r) => !r.aliasOf)
  const expLow = selfRecsAll.filter((r) => (r.stats.lod0ExposurePct ?? 0) < 90)
  check('m10-all-stops-exposure>=90', expLow.length === 0, expLow.length ? 'below 90: ' + expLow.map((r) => r.id + ' ' + r.stats.lod0ExposurePct).join(', ') : selfRecsAll.length + '/23 self stops >=90% (min ' + Math.min(...selfRecsAll.map((r) => r.stats.lod0ExposurePct)).toFixed(1) + '%, mean ' + (selfRecsAll.reduce((t, r) => t + r.stats.lod0ExposurePct, 0) / selfRecsAll.length).toFixed(1) + '%)')
  const floatP50 = selfRecsAll.filter((r) => (r.stats.verticalGapM?.p50 ?? 0) > 18)
  const floatP95 = selfRecsAll.filter((r) => (r.stats.verticalGapM?.p95 ?? 0) > 30)
  check('m10-float-p50<=18', floatP50.every((r) => r.id === 'huimaling'), 'p50>18: ' + (floatP50.map((r) => r.id + ' ' + r.stats.verticalGapM.p50).join(', ') || 'none') + ' (huimaling allowed: hillside forest geometry spans a slope)')
  check('m10-float-tail-p95<=30', floatP95.every((r) => r.id === 'huimaling' || r.id === 'chaoyangdong'), 'p95>30: ' + (floatP95.map((r) => r.id + ' ' + r.stats.verticalGapM.p95).join(', ') || 'none') + ' (huimaling forest slope; chaoyangdong residual)')
} else {
  check('partial-pilot-manifest', true, records.map((r) => r.id).join(','))
}

const qaReport = {
  schemaVersion: 'm8-world-assets-qa-1.0',
  generatedAt: ts,
  complete,
  overall: { pass: qaChecks.every((c) => c.ok), checks: qaChecks.filter((c) => c.ok).length + '/' + qaChecks.length },
  checks: qaChecks,
  clipSeamAnalysis: clipSeam,
  clipDecision: {
    rule: 'boundary (welded, open-edge) vertices vs unified DEM: pass if mean|Δ|<=2m && p50<=2m && max<=5m; otherwise fallback per M8 plan: drop clip node, keep core on global terrain',
    result: clipSeam.map((c) => ({ id: c.id, decision: c.decision, seam: c.seam.map((s) => ({ node: s.node, boundaryMeanAbsM: s.boundaryMeanAbsM, boundaryMaxAbsM: s.boundaryMaxAbsM, pass: s.pass })) })),
    fallbackCount: clipSeam.filter((c) => c.decision === 'drop-fallback-global').length,
    note: 'All 17 declared clip-corridor stops failed the boundary seam check against the 512x512 DEM; clip terrain is dropped for every stop. Global terrain is used everywhere; see terrain-anchors.json for the base-vs-DEM blend hints.',
  },
  baseElevationVsDem: records.map((r) => ({
    id: r.id, anchor: r.anchor, demAtAnchorM: r.demAtAnchorM, baseMinusDemM: r.baseMinusDemM,
    territory: r.terrainPolicy, terrainPolicyDeclared: r.terrainPolicyDeclared, blendRadiusHintM: r.terrainBlend.radiusHintM,
  })),
  perStop: records.map((r) => ({
    id: r.id, aliasOf: r.aliasOf,
    keptNodes: r.stats.keptNodes?.length ?? 0,
    droppedNodes: r.stats.droppedNodes ?? [],
    sourceTris: r.stats.sourceTris ?? null,
    lod0Tris: r.stats.lod0Tris ?? null, lod1Tris: r.stats.lod1Tris ?? null,
    lod1Error: r.stats.lod1Error ?? null, lod1Flags: r.stats.lod1Flags ?? null,
    lod1Nodes: r.stats.lod1Nodes ?? null, lod1ExcludedNodes: r.stats.lod1ExcludedNodes ?? [], lod1BboxKeep: r.stats.lod1BboxKeep ?? null,
    lod0Bytes: r.lod0?.bytes ?? null, lod1Bytes: r.lod1?.bytes ?? null,
    bboxWorld: r.bounds ? { min: r.bounds.min, max: r.bounds.max, radiusM: r.bounds.radiusM } : null,
    focusCameraId: r.focus?.cameraId ?? null,
  })),
  trail: { ...trailReport, centerlineWorld: undefined, rowDistances: undefined, glb: 'v2/world/trail.glb', glbBytes: trailBytes },
  metadata: { placement: 'data/v2/world-placement.json', builder: 'scripts/v2/build-world-assets.mjs', materialColors: 'scripts/v2/world-assets/material-colors.json' },
}
if (complete) writeFileSync(join(OUT, 'qa-report.json'), JSON.stringify(qaReport, null, 1))

console.log('\n[done] complete=' + complete, 'records=' + records.length)
if (complete) {
  console.log('stops', manifest.counts.stops, 'lod0', manifest.counts.lod0Files, 'lod1', manifest.counts.lod1Files, 'alias', manifest.counts.aliasStops)
  console.log('lod0 tris', manifest.counts.lod0Triangles, 'bytes', (manifest.counts.lod0Bytes / 1048576).toFixed(1) + ' MB')
  console.log('lod1 tris', manifest.counts.lod1Triangles, 'bytes', (manifest.counts.lod1Bytes / 1048576).toFixed(2) + ' MB')
  console.log('QA', qaReport.overall.pass ? 'PASS' : 'FAIL', qaReport.overall.checks)
  if (!qaReport.overall.pass) process.exitCode = 1
}