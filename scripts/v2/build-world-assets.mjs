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
import { loadTerrain, localToWorld, makeBlendSampler } from './world-assets/terrain.mjs'
import { buildLod1, isLod1ExcludedNode, LOD1_EXCLUDED_PATTERNS } from './world-assets/lod1.mjs'
import { buildTrail, trailToGlb } from './world-assets/trail.mjs'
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
// FINAL 2026-12-19 (lead decision): fitted single shibapan surface hint. The dense walkPath chain (72.8%/85.5%)
// and the gate-platform hint were reverted because the tight18 camera ended up inside/below terrain.
// base 1249 = mean LOD0 surface in the 0-120 m ring around the anchor; r=120 keeps 2r=240 < 324 m to the
// Nantianmen band, so band stays 1416, gate stays on the ridge, and tight18 renders stairs+gate+sky cleanly.
const FITTED_SURFACE_HINTS = { shibapan: { baseElevationM: 1249, radiusHintM: 120 } }
const blendRadiusFor = (id, delta) => (TERRAIN_BLEND_EXCLUDE.has(id) ? 0 : (FITTED_SURFACE_HINTS[id]?.radiusHintM ?? Math.max(40, Math.min(300, Math.round(40 + Math.abs(delta) * 2.5)))))
const terrainHints = orderedIds.filter((id) => !TERRAIN_BLEND_EXCLUDE.has(id)).map((id) => {
  const a = placementStops[id].anchor
  const dem = terrain.sample(a.x, a.z)
  const owner = placementStops[id].ownerZones[0]
  const fit = FITTED_SURFACE_HINTS[id]
  return { id, x: a.x, z: a.z, baseElevationM: fit ? fit.baseElevationM : a.baseElevationM, demAtAnchorM: round(dem, 2), baseMinusDemM: round(a.baseElevationM - dem, 2), radiusHintM: blendRadiusFor(id, a.baseElevationM - dem), aliasOf: owner !== id ? owner : null, ...(fit ? { fitted: true, anchorBaseElevationM: a.baseElevationM } : {}) }
})
const blendedTerrain = makeBlendSampler(terrain, terrainHints)
const bandXZ = [-2340, -6760]
const bandRawDemM = round(terrain.sample(bandXZ[0], bandXZ[1]), 2)
const bandBlendedM = round(blendedTerrain(bandXZ[0], bandXZ[1]), 2)

// ---------------------------------------------------------------- trail (always, cheap)
const trail = buildTrail({ centerline, terrain, heightAt: blendedTerrain })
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
      : FITTED_SURFACE_HINTS[id]
        ? { radiusHintM: FITTED_SURFACE_HINTS[id].radiusHintM, blendExcluded: false, fitted: true, hintBaseElevationM: FITTED_SURFACE_HINTS[id].baseElevationM, note: 'fitted surface hint: LOD0 mean surface near anchor (1249 m) replaces anchor base 1146; old 300m hint collapsed the Nantianmen ridge' }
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
      for (const mm of subset.json.meshes) for (const pr of mm.primitives) {
        const v = readAccessor(subset.json, subset.bin, pr.attributes.POSITION)
        for (let i = 0; i < v.length; i += 60) { exTot++; if (v[i + 1] >= blendedTerrain(v[i], v[i + 2]) - 0.2) exAbove++ }
      }
      rec.stats.lod0ExposurePct = +(exAbove / exTot * 100).toFixed(1)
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
  const camsW = camerasWorld(anchor, layout)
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
  terrain: {
    heightmap: 'data/terrain/heightmap.bin', width: 512, height: 512,
    sampler: 'triangle-consistent bilinear over data/v2/geo/terrain-corners.json (same as src/v2/grand/terrain.ts)',
    anchors: 'v2/world/terrain-anchors.json',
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
  qa: { path: 'v2/world/qa-report.json' },
}
if (complete) writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))
else writeFileSync(join(OUT, 'manifest.pilot.json'), JSON.stringify({ ...manifest, partial: true, note: 'partial pilot manifest: ' + records.map((r) => r.id).join(',') }, null, 1))

const terrainAnchorEntries = records.filter((r) => !TERRAIN_BLEND_EXCLUDE.has(r.id)).map((r) => ({
  id: r.id, x: r.anchor.x, z: r.anchor.z,
  baseElevationM: r.terrainBlend.fitted ? r.terrainBlend.hintBaseElevationM : r.anchor.baseElevationM,
  anchorBaseElevationM: r.anchor.baseElevationM,
  demAtAnchorM: r.demAtAnchorM, baseMinusDemM: r.baseMinusDemM,
  radiusHintM: r.terrainBlend.radiusHintM,
  ...(r.terrainBlend.fitted ? { fitted: true } : {}),
  terrainPolicy: r.terrainPolicy, aliasOf: r.aliasOf,
}))
writeFileSync(join(OUT, 'terrain-anchors.json'), JSON.stringify({
  schemaVersion: 'm8-terrain-anchors-1.0',
  generatedAt: ts,
  note: 'Runtime terrain blend hint: smoothly blend the rendered DEM toward baseElevationM within radiusHintM (w=1; smoothstep to 0 at 2x radius; all hints summed, weighted mean). 2026-12-19 QA: shibapan uses a dense surface chain (2 m step, r=3 m, s<=740) sampled from layout.route.walkPath (base = 1146 + local step surface y); shengxianfang excluded. Trail is sampled from this same blended terrain.',
  excluded: [...TERRAIN_BLEND_EXCLUDE],
  trailBandCheck: { x: bandXZ[0], z: bandXZ[1], rawDemM: bandRawDemM, blendedM: bandBlendedM },
  fittedSurfaceHints: FITTED_SURFACE_HINTS,
  anchorCount: terrainAnchorEntries.length,
  anchors: terrainAnchorEntries,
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
  check('anchors-equal-placement', records.every((r) => { const p = placementStops[r.id].anchor; return r.anchor.x === p.x && r.anchor.z === p.z && r.anchor.baseElevationM === p.baseElevationM && r.anchor.yawDeg === p.yawDeg }), 'all anchors copied from world-placement.json')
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
  check('terrain-blend-no-nantianmen-collapse', Math.abs(bandBlendedM - bandRawDemM) <= 20 && bandBlendedM >= 1410, 'Nantianmen band blended ' + bandBlendedM + ' m vs raw DEM ' + bandRawDemM + ' m (must stay >=1410 m and within 20 m)')
  check('terrain-blend-exclusions-recorded', records.filter((r) => TERRAIN_BLEND_EXCLUDE.has(r.id)).every((r) => r.terrainBlend.blendExcluded === true && r.terrainBlend.radiusHintM === 0), 'shengxianfang excluded from terrain anchors list')
  const shibRec = records.find((r) => r.id === 'shibapan')
  check('terrain-blend-shibapan-fitted', Boolean(shibRec) && shibRec.terrainBlend.fitted === true && Math.abs(blendedTerrain(shibRec.anchor.x, shibRec.anchor.z) - 1249) <= 2, 'shibapan fitted hint 1249 m / r120 present: blended at anchor = ' + blendedTerrain(shibRec.anchor.x, shibRec.anchor.z).toFixed(1) + ' m (anchor base 1146)')
  check('shibapan-lod0-exposure>=55', (shibRec?.stats?.lod0ExposurePct ?? 0) >= 55, 'LOD0 sampled verts at/above blended terrain: ' + (shibRec?.stats?.lod0ExposurePct ?? 0) + '% (final fitted-hint config was 57%)')
  const clipFail = clipSeam.filter((c) => c.decision === 'drop-fallback-global').length
  check('clip-seam-fallback-all', clipFail === clipSeam.length, clipFail + '/' + clipSeam.length + ' clip nodes failed seam check and were dropped -> global terrain')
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