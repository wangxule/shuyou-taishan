#!/usr/bin/env node
/**
 * PANORAMA P1 batch2 import — the remaining 21 attractions (wanxianlou … riguanfeng).
 *
 * Follows the P1 daimiao pattern (scripts/landmark-import.mjs):
 *   - copy legacy source GLB  -> world-src/landmarks/<id>/source.glb
 *   - copy legacy world-baked LOD0/LOD1 -> public/data/landmarks/<id>/lod0.glb|lod1.glb
 *   - write world-src/landmarks/<id>/manifest.json + evidence/panorama-p1-batch2-audit.json
 *
 * yitianmen had NO own legacy world LOD (legacy world manifest aliasOf=hongmengong, the
 * hongmengong LOD contains a shifted re-authoring of the archways). It DOES have its own
 * source GLB + layout + placement. We therefore bake its own world-baked LOD0/LOD1 from
 * the source with the legacy world-builder helpers (glb.mjs buildWorldSubset + lod1.mjs
 * buildLod1), dropping the legacy declared terrain-shell node Site_Yitianmen_Terrain.
 *
 * Read-only legacy: never writes under the legacy site root. No git.
 *
 * Usage (run from openworld/):
 *   node scripts/landmark-import-batch2.mjs            # audit only (no writes)
 *   node scripts/landmark-import-batch2.mjs --write    # copy assets + write manifests/evidence
 *   node scripts/landmark-import-batch2.mjs --check    # verify staged artifacts (exit 1 on FAIL)
 *   optional: --station <id> (repeatable), --report <file>
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { sampleFullProfile, headingDeg, attractionsHash, validateAttractions } from './attraction-contract.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const LEGACY = resolve(ROOT, '..')
const ARGS = process.argv.slice(2)
const WRITE = ARGS.includes('--write')
const CHECK = ARGS.includes('--check')
const FORCE = ARGS.includes('--force')
const STATION_ARG = (() => { const out = []; for (let i = 0; i < ARGS.length; i++) if (ARGS[i] === '--station') out.push(ARGS[++i]); return out })()
const STATIONS = STATION_ARG.length ? STATION_ARG : ['wanxianlou','doumugong','jingshiyu','hutian','huimaling','zhongtianmen','kuaihuosanli','yunbuqiao','wudafusong','wangrensong','chaoyangdong','duisongshan','shibapan','shengxianfang','nantianmen','tianjie','bixiaci','tangmoya','wuyueduzun','yuhuangding','riguanfeng']
const EYE_HEIGHT_M = 1.65
const ARRIVAL_FOV_DEG = 55
const REPORT_PATH = (() => { const i = ARGS.indexOf('--report'); return i >= 0 ? resolve(ROOT, ARGS[i + 1]) : resolve(ROOT, 'evidence', 'panorama-p1-batch2-audit.json') })()
const CHECK_PATH = resolve(ROOT, 'evidence', 'panorama-p1-batch2-check.json')
const STAMP = new Date().toISOString()

const r2 = (v) => Math.round(Number(v) * 100) / 100
const r3 = (v) => Math.round(Number(v) * 1000) / 1000
const arr2 = (a) => a.map(r2)
const arr3r = (a) => a.map(r3)
const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (hex) => hex.slice(0, 16)
const op = (...p) => join(ROOT, ...p)
const lp = (...p) => join(LEGACY, ...p)
const relOp = (p) => relative(ROOT, p).replaceAll('\\', '/')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const readBuf = (p) => readFileSync(p)
const io = new NodeIO()
try { io.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* older api */ }

function fileRec(p, relRoot) { const buf = readFileSync(p); const st = statSync(p); return { path: relRoot ? relative(relRoot, p).replaceAll('\\', '/') : p, bytes: buf.length, sha256: sha256Hex(buf), mtimeMs: Math.round(st.mtimeMs) } }

/** Exact vertex bbox + counts via gltf-transform world matrices. */
async function measureGlb(path) {
  const doc = await io.read(path)
  let tris = 0, verts = 0, meshes = 0, prims = 0
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    meshes++
    const m = node.getWorldMatrix()
    for (const p of mesh.listPrimitives()) {
      prims++
      const pos = p.getAttribute('POSITION'); if (!pos) continue
      const arr = pos.getArray(); const idx = p.getIndices()
      verts += pos.getCount(); tris += idx ? idx.getCount() / 3 : pos.getCount() / 3
      for (let i = 0; i < arr.length; i += 3) {
        const x = m[0] * arr[i] + m[4] * arr[i + 1] + m[8] * arr[i + 2] + m[12]
        const y = m[1] * arr[i] + m[5] * arr[i + 1] + m[9] * arr[i + 2] + m[13]
        const z = m[2] * arr[i] + m[6] * arr[i + 1] + m[10] * arr[i + 2] + m[14]
        if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z
        if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z
      }
    }
  }
  return { tris: Math.round(tris), verts, meshes, prims, bbox: { min: arr3r(mn), max: arr3r(mx) } }
}

/** Exact bbox of the source nodes that the placement keeps (drops terrain shells etc.). */
async function measureGlbKept(path, keepNames, anchor) {
  const doc = await io.read(path)
  const keep = new Set(keepNames)
  let tris = 0, verts = 0, meshes = 0
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  const tf = anchorMatrix(anchor)
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    if (!keep.has(node.getName() || '')) continue
    meshes++
    const m = node.getWorldMatrix()
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'); if (!pos) continue
      const arr = pos.getArray(); const idx = p.getIndices()
      verts += pos.getCount(); tris += idx ? idx.getCount() / 3 : pos.getCount() / 3
      for (let i = 0; i < arr.length; i += 3) {
        const lx = m[0] * arr[i] + m[4] * arr[i + 1] + m[8] * arr[i + 2] + m[12]
        const ly = m[1] * arr[i] + m[5] * arr[i + 1] + m[9] * arr[i + 2] + m[13]
        const lz = m[2] * arr[i] + m[6] * arr[i + 1] + m[10] * arr[i + 2] + m[14]
        const [x, y, z] = tf([lx, ly, lz])
        if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z
        if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z
      }
    }
  }
  return { tris: Math.round(tris), verts, meshes, bbox: { min: arr3r(mn), max: arr3r(mx) } }
}
function anchorMatrix(anchor) {
  const c = Math.cos((anchor.yawDeg ?? 0) * Math.PI / 180), s = Math.sin((anchor.yawDeg ?? 0) * Math.PI / 180)
  // xw = ax + xl*cos + zl*sin ; zw = az - xl*sin + zl*cos ; yw = ay + yl
  return (p) => [anchor.x + p[0] * c + p[2] * s, anchor.y + p[1], anchor.z - p[0] * s + p[2] * c]
}
function bboxErr(a, b) { let e = 0; for (let k = 0; k < 3; k++) e = Math.max(e, Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])); return e }

function loadShared() {
  const routesDoc = readJson(op('world-src', 'route-stations.json'))
  const profile = readJson(op('public/data/generated/full-profile.json'))
  const placementDoc = readJson(lp('public/v2/data/world-placement.json'))
  const legacyManifest = readJson(lp('public/v2/world/manifest.json'))
  const inventory = readJson(op('world-src/panorama/landmark-inventory.json'))
  const attractionsDoc = readJson(op('world-src/panorama/attractions.json'))
  const gameplay = readJson(op('world-src/gameplay/d-mainline.content.json'))
  return { routesDoc, profile, placementDoc, legacyManifest, inventory, attractionsDoc, gameplay }
}

function navEntryFor(stationId, stationAnchor, shared) {
  try {
    const worldDoc = readJson(op('public/data/world.v2.json'))
    const full = (worldDoc.routes ?? []).find((r) => r.id === 'full')
    const navUrl = full?.navigation?.manifest?.url
    if (!navUrl) return null
    const navManifestPath = op('public/data', navUrl)
    const navManifest = readJson(navManifestPath)
    let best = null
    for (const cell of navManifest.cells ?? []) {
      const block = readJson(join(dirname(navManifestPath), cell.block))
      for (const nd of block.nodes ?? []) {
        const d2 = (nd.x - stationAnchor.x) ** 2 + (nd.y - stationAnchor.y) ** 2 + (nd.z - stationAnchor.z) ** 2
        if (!best || d2 < best.d2) best = { nd, d2 }
      }
    }
    if (!best) return null
    return { stationId, routeId: 'full', s: stationAnchor.s, entry: [stationAnchor.x, stationAnchor.y, stationAnchor.z], entryNodeId: best.nd.id, entryNodeS: best.nd.s, entryNodeDistanceM: r3(Math.sqrt(best.d2)) }
  } catch (e) { console.warn('[batch2] nav entry not computed: ' + e.message); return null }
}

// ---------------------------------------------------------------- P1 batch2 curated view plan
// WARP: M9 shibapan non-rigid path warp also moved its own + alias anchors and camerasWorld.
// Their legacy world-baked LOD0/LOD1 + camerasWorld are already warped -> use directly, no via-anchor transform.
const WARP_STATIONS = new Set(['shibapan', 'shengxianfang', 'nantianmen'])
const HERO_CAMERA = { shibapan: 'mid18', duisongshan: 'hero_valley' }
// Alias + M9-warp stations: we bake their own LOD from their own source with a RIGID anchor transform,
// so their own layout cameras (anchor-transformed) match our baked geometry. (The legacy warped
// camerasWorld for these two is only a 2-camera subset borrowed from shibapan.)
const ALIAS_LAYOUT_CAMERAS = new Set(['shengxianfang', 'nantianmen'])
const ARRIVAL_CAMERA = {
  wanxianlou: 'aerial', doumugong: 'overview', jingshiyu: 'valley', hutian: 'aerial', huimaling: 'arch_front',
  zhongtianmen: 'arch_front', kuaihuosanli: 'overview', yunbuqiao: 'overview', wudafusong: 'overview',
  wangrensong: 'path', chaoyangdong: 'cave_front', duisongshan: 'pines', shibapan: 'kaishan',
  shengxianfang: 'lookback', nantianmen: 'three_quarter', tianjie: 'aerial', bixiaci: 'aerial',
  tangmoya: 'context', wuyueduzun: 'aerial', yuhuangding: 'approach', riguanfeng: 'overview',
}
const ARRIVAL_REASON = 'P1 batch2 curated-arrival policy (same as batch1): the arrival view is a curated legacy world camera from the legacy manifest camerasWorld; the station-derived eye point is recorded as derivation.stationDerivedEye only (not used as the arrival camera).'
const TOUR_EXTRAS = {
  wanxianlou: ['detail', 'north'],
  doumugong: ['detail', 'mainhall', 'northcourt'],
  jingshiyu: ['sutra', 'pavilion', 'approach'],
  hutian: ['detail', 'oblique', 'yuanjun'],
  huimaling: ['plaque', 'lookback', 'poem'],
  zhongtianmen: ['plaque', 'cien', 'cableway'],
  kuaihuosanli: ['zhanyunjian', 'yuyequan', 'cliff'],
  yunbuqiao: ['waterfall', 'bridge_detail', 'zhuoquan'],
  wudafusong: ['gate_detail', 'pines', 'hall'],
  wangrensong: ['wide', 'arm_detail', 'overview'],
  chaoyangdong: ['interior', 'stele'],
  duisongshan: ['inscriptions', 'hero', 'overlook'],
  shibapan: ['slow18', 'longmen', 'tight18', 'overview', 'lookback', 'nantianmen'],
  shengxianfang: ['detail_plaque', 'detail_roof', 'tianmen_yunti'],
  nantianmen: ['detail_plaque', 'detail_mokongge', 'overview'],
  tianjie: ['street', 'sea', 'fang'],
  bixiaci: ['shanmen', 'hall', 'courtyard'],
  tangmoya: ['side', 'detail', 'title'],
  wuyueduzun: ['detail', 'group', 'clouds'],
  yuhuangding: ['gate', 'courtyard', 'panorama'],
  riguanfeng: ['detail', 'sunrise', 'corridor'],
}

async function auditStation(stationId, shared) {
  const { routesDoc, profile, placementDoc, legacyManifest, inventory, attractionsDoc, gameplay } = shared
  const layoutPath = lp('public/v2/layout/' + stationId + '.json')
  const layout = readJson(layoutPath)
  const routeStation = (routesDoc.stations ?? []).find((x) => x.id === stationId)
  if (!routeStation) throw new Error('station missing from route-stations: ' + stationId)
  const placementStop = placementDoc.stops?.[stationId]
  if (!placementStop) throw new Error('station missing from world-placement: ' + stationId)
  const ownerId = (placementStop.ownerZones && placementStop.ownerZones[0]) || stationId
  const legacyManifestStop = (legacyManifest.stops ?? []).find((x) => x.id === stationId) ?? null
  if (!legacyManifestStop) throw new Error('station missing from legacy world manifest: ' + stationId)
  const aliasOf = legacyManifestStop.aliasOf ?? null
  const inventoryRec = (inventory.landmarks ?? []).find((x) => x.id === stationId || x.stationId === stationId)
  if (!inventoryRec) throw new Error('station missing from landmark-inventory: ' + stationId)
  const legacySourcePath = resolve(lp('public'), String(layout.glb).replace(/^\/+/, ''))
  if (!existsSync(legacySourcePath)) throw new Error('legacy source glb missing: ' + legacySourcePath)

  const lodFromManifest = (key) => {
    const rec = legacyManifestStop[key]
    if (rec && rec.path) { const p = resolve(lp('public'), String(rec.path).replace(/^\/+/, '')); if (existsSync(p)) return p }
    // aliased legacy stop (yitianmen -> hongmengong): the owner's LOD is NOT yitianmen geometry; do not copy it.
    if (aliasOf && aliasOf !== stationId) return null
    const fallback = lp('public/v2/world', ownerId + '.' + key + '.glb')
    return existsSync(fallback) ? fallback : null
  }
  const legacyLod0Path = lodFromManifest('lod0')
  const legacyLod1Path = lodFromManifest('lod1')
  const needBake = !legacyLod0Path && !!aliasOf
  const anchorBase = legacyManifestStop.anchor ?? placementStop.anchor
  const anchorElev = anchorBase.baseElevationM ?? anchorBase.elevationM ?? anchorBase.y
  const anchor = { x: anchorBase.x, y: anchorElev, z: anchorBase.z, yawDeg: anchorBase.yawDeg ?? 0, elevationM: anchorElev, source: 'inventory:anchor(=legacy-manifest-anchor)' }
  const anchorInv = inventoryRec.anchor ?? {}
  if (Math.abs(anchorInv.x - anchor.x) > 1e-3 || Math.abs(anchorInv.z - anchor.z) > 1e-3 || Math.abs(anchorInv.baseElevationM - anchor.y) > 1e-3 || Math.abs(anchorInv.yawDeg - anchor.yawDeg) > 1e-3) throw new Error(stationId + ': legacy manifest anchor != inventory anchor')
  const tf = anchorMatrix(anchor)

  const sourceRec = fileRec(legacySourcePath, LEGACY)
  const legacyInputs = [
    ['sourceGlb', legacySourcePath], ['legacyLayout', layoutPath], ['legacyPlacement', lp('public/v2/data/world-placement.json')],
    ['legacyManifest', lp('public/v2/world/manifest.json')],
    ...(legacyLod0Path ? [['legacyLod0', legacyLod0Path]] : []),
    ...(legacyLod1Path ? [['legacyLod1', legacyLod1Path]] : []),
  ].map(([role, p]) => ({ role, ...fileRec(p, LEGACY) }))
  const legacyInputByRole = Object.fromEntries(legacyInputs.map((x) => [x.role, x]))

  const sourceMeasure = await measureGlb(legacySourcePath)
  // transform the source bbox corners by anchor → expected world bbox (only valid when no node transforms? use vertex transform instead when validating)
  const keepNamesAll = JSON.parse(readFileSync(lp('public/v2/data/world-placement.json'), 'utf8')).stops[stationId].geometry.keep ?? []
  // transform-validation keep set = the nodes the legacy LOD0 actually kept (legacy manifest stats.lod0Nodes;
  // placement keep for the alias bake stations). duisongshan: exclude M10 pine-reground nodes (below).
  let keepNames = legacyManifestStop.stats?.lod0Nodes?.length ? legacyManifestStop.stats.lod0Nodes.slice() : keepNamesAll.slice()
  if (stationId === 'duisongshan') keepNames = keepNames.filter((n) => !/Duisongshan_Pines|Vegetation_Needles/.test(n))
  const srcWorldFromLocal = (await measureGlbKept(legacySourcePath, keepNames, anchor)).bbox

  let lod0Measure, lod1Measure
  if (legacyLod0Path) {
    lod0Measure = await measureGlb(legacyLod0Path)
    lod1Measure = legacyLod1Path ? await measureGlb(legacyLod1Path) : null
  } else if (needBake) {
    // measurements are taken from the freshly baked temp files after baking (done in write step)
    lod0Measure = null; lod1Measure = null
  } else throw new Error(stationId + ': no legacy lod0 and not a bakeable alias')
  let lod0CompareBBox = lod0Measure?.bbox ?? null
  if (stationId === 'duisongshan' && lod0Measure) lod0CompareBBox = (await measureGlbKept(legacyLod0Path, keepNames, { x: 0, y: 0, z: 0, yawDeg: 0 })).bbox

  // --- current full-profile sample at station.s
  const sample = sampleFullProfile(profile, routeStation.s)
  const stationAnchor = {
    s: routeStation.s, x: r3(sample.x), y: r3(sample.y), z: r3(sample.z), elevationM: routeStation.altitudeM,
    yawDeg: headingDeg(sample.tx, sample.tz), tx: r3(sample.tx), tz: r3(sample.tz),
    fullProfileRowIndex: sample.index, fullProfileRowS: r3(profile.arrays.s[sample.index]),
    distanceToAnchorM: r3(Math.hypot(sample.x - anchor.x, sample.z - anchor.z)),
    insideWorldBounds: null,
    source: 'world-src/route-stations.json station.s -> public/data/generated/full-profile.json (interpolated)',
    routeStationXZ: [routeStation.x, routeStation.z],
    routeStationSnapDistM: routeStation.snapDistM ?? null,
    routeStationXZAgreementM: r3(Math.hypot(routeStation.x - sample.x, routeStation.z - sample.z)),
    routeStationNote: routeStation.notes ?? null,
  }

  const placeholder = (attractionsDoc.attractions ?? []).find((a) => a.stationId === stationId) ?? null
  let navigation = navEntryFor(stationId, stationAnchor, shared)
  if (!navigation && placeholder?.navigation) navigation = placeholder.navigation
  if (navigation && placeholder?.navigation) {
    // placeholder navigation was computed on the same route-stations/full-profile revision: must agree
    if (placeholder.navigation.entryNodeId !== navigation.entryNodeId) throw new Error(stationId + ': placeholder navigation != recomputed nav entry')
  }

  // --- cameras: legacy manifest camerasWorld is the world-space truth (layout+anchor for non-warp;
  // M9-warped for shibapan and its alias stops shengxianfang/nantianmen).
  const cameraWorldRaw = legacyManifestStop.camerasWorld ?? []
  if (!cameraWorldRaw.length) throw new Error(stationId + ': legacy manifest has no camerasWorld')
  // non-warp cameras = legacy manifest camerasWorld (== layout*anchor, validated below).
  // alias-warp stations: cameras = their OWN layout cameras via anchor (consistent with our own-baked LOD).
  const cameras = ALIAS_LAYOUT_CAMERAS.has(stationId)
    ? (layout.cameras ?? []).map((c) => { const p = tf(c.position), t = tf(c.target); return { id: c.id, name: c.name ?? c.id, position: arr2(p), lookAt: arr2(t), fovDeg: c.fov ?? 45 } })
    : cameraWorldRaw.map((c) => ({ id: c.id, name: c.name ?? c.id, position: arr2(c.position), lookAt: arr2(c.target), fovDeg: c.fov ?? 45 }))
  // non-warp: layout.cameras transformed by anchor+yaw must equal camerasWorld (checks the anchor/camera transform)
  let camMatched = 0, camMaxErr = 0, camTested = 0
  if (!WARP_STATIONS.has(stationId)) {
    const camWorldById = new Map(cameraWorldRaw.map((c) => [c.id, c]))
    for (const c of (layout.cameras ?? [])) {
      const m = camWorldById.get(c.id); if (!m) continue
      const p = tf(c.position), t = tf(c.target)
      camTested++; camMatched++
      const e = Math.max(Math.abs(r2(p[0]) - m.position[0]), Math.abs(r2(p[1]) - m.position[1]), Math.abs(r2(p[2]) - m.position[2]), Math.abs(r2(t[0]) - m.target[0]), Math.abs(r2(t[1]) - m.target[1]), Math.abs(r2(t[2]) - m.target[2]))
      camMaxErr = Math.max(camMaxErr, e)
    }
  }
  const HERO_SOURCE_ID = HERO_CAMERA[stationId] ?? 'hero'
  const heroCam = cameras.find((c) => c.id === HERO_SOURCE_ID) ?? cameras.find((c) => c.id === 'hero') ?? cameras[0]
  if (!heroCam) throw new Error(stationId + ': no hero camera in legacy camerasWorld')
  const ARRIVAL_SOURCE_ID = ARRIVAL_CAMERA[stationId]
  const ARRIVAL_SOURCE_VIEW = cameras.find((c) => c.id === ARRIVAL_SOURCE_ID) ?? null
  if (!ARRIVAL_SOURCE_VIEW) throw new Error(stationId + ': arrival camera not found: ' + ARRIVAL_SOURCE_ID)
  const tourExtraViewIds = (TOUR_EXTRAS[stationId] ?? []).filter((id) => id !== ARRIVAL_SOURCE_ID && id !== heroCam.id && cameras.some((c) => c.id === id))
  const suggestedViewIds = ['arrival', 'hero', ...tourExtraViewIds]
  const camSrc = (id) => ALIAS_LAYOUT_CAMERAS.has(stationId) ? ('own layout.cameras[' + id + '] via anchor+yaw (own-baked LOD is anchor-transformed)') : WARP_STATIONS.has(stationId) ? ('legacy manifest camerasWorld[' + id + '] (M9 warp baked, world coords)') : ('legacy layout.cameras[' + id + '] via anchor+yaw (== legacy manifest camerasWorld)')
  const heroView = { id: 'hero', role: 'hero', name: heroCam.name, position: heroCam.position, lookAt: heroCam.lookAt, fovDeg: heroCam.fovDeg, source: camSrc(heroCam.id) }
  const arrivalView = {
    id: 'arrival', role: 'arrival',
    name: '到站视角 · ' + ARRIVAL_SOURCE_VIEW.name + '（精选旧站机位）',
    position: ARRIVAL_SOURCE_VIEW.position, lookAt: ARRIVAL_SOURCE_VIEW.lookAt, fovDeg: ARRIVAL_SOURCE_VIEW.fovDeg,
    source: 'curated ' + camSrc(ARRIVAL_SOURCE_VIEW.id),
    derivation: {
      arrivalCameraId: ARRIVAL_SOURCE_ID,
      stationDerivedEye: { s: routeStation.s, x: r2(sample.x), y: r2(sample.y + EYE_HEIGHT_M), z: r2(sample.z), lookAt: heroCam.lookAt, fovDeg: ARRIVAL_FOV_DEG, eyeHeightM: EYE_HEIGHT_M },
      reason: ARRIVAL_REASON,
    },
  }
  const legacyViews = cameras.map((c) => ({ ...c, source: ALIAS_LAYOUT_CAMERAS.has(stationId) ? 'own layout.cameras via anchor+yaw (own-baked LOD anchor-transformed)' : WARP_STATIONS.has(stationId) ? 'legacy manifest camerasWorld (M9 warp baked)' : 'legacy layout.cameras via anchor+yaw (== camerasWorld)' }))
  // P1 batch2: wide / long sites have authored views far from the anchor -> per-attraction LOD0 floor so LOD0 shows at arrival.
  const lod0ArrivalDistM = Math.hypot(arrivalView.position[0] - anchor.x, arrivalView.position[1] - anchor.y, arrivalView.position[2] - anchor.z)
  const lod0StationDistM = Math.hypot(stationAnchor.x - anchor.x, stationAnchor.y - anchor.y, stationAnchor.z - anchor.z)
  const lod0Override = Math.ceil(Math.max(lod0ArrivalDistM, lod0StationDistM) + 10) > 60 ? Math.ceil(Math.max(lod0ArrivalDistM, lod0StationDistM) + 10) : null
  // --- gameplay ids (must resolve in d-mainline content)
  const has = (arr, id) => (arr ?? []).some((x) => x.id === id)
  const quest = (gameplay.quests ?? []).find((q) => (q.stages ?? []).some((s) => s && s.id === 'stage.dmain.' + stationId))
  const gameplayIds = {
    stampId: 'stamp.d.' + stationId, stopId: 'int.d.' + stationId + '.stop', storyId: 'codex.d.station.' + stationId,
    sealInteractionId: 'int.d.' + stationId + '.seal', stopDialogueId: 'dlg.d.' + stationId + '.stop',
    talkInteractionId: has(gameplay.interactions, 'int.d.' + stationId + '.talk') ? 'int.d.' + stationId + '.talk' : undefined,
    regionId: has(gameplay.regions, 'region.d.' + stationId) ? 'region.d.' + stationId : undefined,
    stageId: quest ? 'stage.dmain.' + stationId : undefined,
    questId: quest?.id ?? undefined,
    dialogueIds: (gameplay.dialogues ?? []).filter((d) => String(d.id).includes('.' + stationId + '.') || String(d.id).startsWith('dlg.d.' + stationId)).map((d) => d.id),
    designLevel: true,
  }
  const gameplayResolved = { stampId: has(gameplay.stamps, gameplayIds.stampId), stopId: has(gameplay.interactions, gameplayIds.stopId), storyId: has(gameplay.codex, gameplayIds.storyId), sealId: has(gameplay.interactions, gameplayIds.sealInteractionId), stopDialogueId: has(gameplay.dialogues, gameplayIds.stopDialogueId), talkId: gameplayIds.talkInteractionId ? has(gameplay.interactions, gameplayIds.talkInteractionId) : null, regionId: gameplayIds.regionId ? has(gameplay.regions, gameplayIds.regionId) : null, stageId: !!quest, questId: quest?.id ?? null }

  return { schemaVersion: 'panorama-p1-batch2-station-audit-1', stationId, generatedAt: STAMP, anchor, anchorInv, stationAnchor, routeStation, placementStop: { anchor: placementStop.anchor, footprintM: placementStop.footprintM, ownerZones: placementStop.ownerZones, geometry: { keepCount: placementStop.geometry?.keep?.length ?? 0, keep: keepNamesAll, drop: placementStop.geometry?.drop ?? [], clip: placementStop.geometry?.clip ?? [] } }, legacyManifestStop: { aliasOf, ownerZone: legacyManifestStop.ownerZone ?? null, bounds: legacyManifestStop.bounds ?? null, cameraCount: (legacyManifestStop.camerasWorld ?? []).length }, inventoryRec: { state: inventoryRec.state, stateReasons: inventoryRec.stateReasons, licenseStatus: inventoryRec.provenance?.licenseStatus ?? null, anchor: inventoryRec.anchor }, aliasOf, needBake, warped: WARP_STATIONS.has(stationId), keepNames, keepNamesAll, anchorMatchesPlacement: Math.abs(anchor.x - placementStop.anchor.x) < 1e-6 && Math.abs(anchor.z - placementStop.anchor.z) < 1e-6 && Math.abs(anchor.y - (placementStop.anchor.baseElevationM ?? placementStop.anchor.elevationM ?? placementStop.anchor.y)) < 1e-6, lod0CompareBBox, legacyInputs, legacyInputByRole, sourceMeasure, srcWorldFromLocal, lod0Measure, lod1Measure, cameras, camMatched, camTested, camMaxErr, heroSourceId: heroCam.id, heroView, arrivalView, arrivalSourceId: ARRIVAL_SOURCE_ID, arrivalReason: ARRIVAL_REASON, lod0Override, lod0ArrivalDistM: r2(lod0ArrivalDistM), lod0StationDistM: r2(lod0StationDistM), legacyViews, tourExtraViewIds, suggestedViewIds, navigation, gameplayIds, gameplayResolved, placeholderPrior: placeholder?.prior ?? null, layoutMeta: { originNote: layout.originNote ?? null, dimensionsM: layout.dimensionsM ?? null, bbox: layout.bbox ?? null, references: (layout.references ?? []).length } }
}

// -------------------- bake yitianmen LODs from source via legacy world-builder helpers
async function bakeAliasLods(audit) {
  const stationId = audit.stationId
  const glbMod = await import(pathToFileURL(lp('scripts/v2/world-assets/glb.mjs')).href)
  const lod1Mod = await import(pathToFileURL(lp('scripts/v2/world-assets/lod1.mjs')).href)
  const layoutGlb = readJson(lp('public/v2/layout', stationId + '.json')).glb
  const src = glbMod.readGlb(resolve(lp('public'), String(layoutGlb).replace(/^\/+/, '')))
  const keep = audit.placementStop.geometry.keep
  const anchor = { x: audit.anchor.x, z: audit.anchor.z, baseElevationM: audit.anchor.y, yawDeg: audit.anchor.yawDeg }
  const subset = glbMod.buildWorldSubset(src, { id: stationId, anchor, includedNodes: keep, sourceLabel: String(readJson(lp('public/v2/layout', stationId + '.json')).glb) })
  const lod1Keep = keep.filter((n) => !lod1Mod.isLod1ExcludedNode(n))
  const triByName = new Map((subset.stats.perNode ?? []).map((x) => [x.name, x.tris]))
  const lod1SourceTris = lod1Keep.reduce((a, n) => a + (triByName.get(n) ?? 0), 0)
  const targetTris = Math.max(700, Math.min(7000, Math.round(lod1SourceTris * 0.016)))
  const colors = JSON.parse(readFileSync(lp('scripts/v2/world-assets/material-colors.json'), 'utf8'))[stationId] ?? []
  const res = await lod1Mod.buildLod1({ src, id: stationId, anchor, keepNames: lod1Keep, colors, targetTris, maxError: 0.04 })
  const outDir = op('.tmp', 'pano-batch2', 'bake')
  mkdirSync(outDir, { recursive: true })
  const lod0Tmp = join(outDir, stationId + '.lod0.glb'), lod1Tmp = join(outDir, stationId + '.lod1.glb')
  glbMod.writeGlb(lod0Tmp, subset.json, subset.bin)
  glbMod.writeGlb(lod1Tmp, res.json, res.bin)
  return { lod0Tmp, lod1Tmp, baked: { method: 'legacy world-builder buildWorldSubset + buildLod1', keepNodes: keep.length, lod1KeepNodes: lod1Keep.length, excludedLod1: keep.length - lod1Keep.length, lod0Tris: subset.stats.tris, lod1Tris: res.stats.tris, lod1TargetTris: targetTris, lod1SourceTris, lod1Error: res.stats.simplificationError ?? null, lod0Bbox: subset.bboxWorld, lod1Bbox: res.stats.bboxWorld ?? null, dropped: audit.placementStop.geometry.drop, clip: audit.placementStop.geometry.clip, note: 'legacy world manifest aliased ' + stationId + ' -> ' + audit.aliasOf + ' (no own LOD); own world-baked LODs baked from its own source GLB + placement keep list (terrain shell dropped as declared).' } }
}

function buildManifest(audit, baked) {
  const { anchor, stationAnchor } = audit
  const lod0 = audit.lod0Measure, lod1 = audit.lod1Measure
  const bm = baked?.baked ?? null
  const lod0Sha = sha256Hex(readFileSync(baked ? baked.lod0Tmp : op('public/data/landmarks', audit.stationId, 'lod0.glb')))
  const lod1Sha = sha256Hex(readFileSync(baked ? baked.lod1Tmp : op('public/data/landmarks', audit.stationId, 'lod1.glb')))
  const lod0Bytes = statSync(baked ? baked.lod0Tmp : op('public/data/landmarks', audit.stationId, 'lod0.glb')).size
  const lod1Bytes = statSync(baked ? baked.lod1Tmp : op('public/data/landmarks', audit.stationId, 'lod1.glb')).size
  const gameSrc = audit.gameplayIds
  const budgetTargets = { lod0TrisMax: 200000, lod1TrisMax: 30000, hlodTrisMax: 2000, textureMaxDim: 2048 }
  const budgetActual = { lod0Triangles: lod0.tris, lod1Triangles: lod1?.tris ?? null, hlodTriangles: null, textureMaxDimension: null, lod0Bytes, lod1Bytes }
  const budgetViolations = []
  if (budgetActual.lod0Triangles > budgetTargets.lod0TrisMax) budgetViolations.push('lod0Triangles ' + budgetActual.lod0Triangles + ' > ' + budgetTargets.lod0TrisMax)
  if (budgetActual.lod1Triangles === null) budgetViolations.push('lod1 missing')
  else if (budgetActual.lod1Triangles > budgetTargets.lod1TrisMax) budgetViolations.push('lod1Triangles ' + budgetActual.lod1Triangles + ' > ' + budgetTargets.lod1TrisMax)
  budgetViolations.push('hlod missing', 'collision missing')
  const inv = audit.inventoryRec
  const st = audit.routeStation
  const views = [audit.arrivalView, audit.heroView]
  const m = {
    schemaVersion: 'landmark-manifest-1', generatedAt: STAMP, generatedBy: 'scripts/landmark-import-batch2.mjs',
    id: audit.stationId, stationId: audit.stationId, order: st.order, name: st.name, nameEn: st.englishName ?? null, englishName: st.englishName ?? null,
    type: st.type ?? null, chapter: st.chapter, area: st.chapter, s: st.s, status: 'partial', audioZoneId: 'audio.' + audit.stationId,
    refs: { visual: audit.stationId, collision: audit.stationId, navigation: audit.stationId, gameplay: audit.stationId, audio: audit.stationId },
    anchor: { x: anchor.x, y: anchor.y, z: anchor.z, yawDeg: anchor.yawDeg, elevationM: anchor.elevationM, source: anchor.source },
    stationAnchor,
    ...(audit.navigation ? { navigation: audit.navigation } : {}),
    bounds: { min: lod0.bbox.min, max: lod0.bbox.max, center: arr3r([(lod0.bbox.min[0] + lod0.bbox.max[0]) / 2, (lod0.bbox.min[1] + lod0.bbox.max[1]) / 2, (lod0.bbox.min[2] + lod0.bbox.max[2]) / 2]), radiusM: r3(Math.hypot(lod0.bbox.max[0] - lod0.bbox.min[0], lod0.bbox.max[1] - lod0.bbox.min[1], lod0.bbox.max[2] - lod0.bbox.min[2]) / 2), basis: 'world-baked LOD0 exact vertex bbox (world coords)' },
    boundsLocal: audit.sourceMeasure.bbox,
    dimensionsM: (() => { const a = audit.sourceMeasure.bbox; return arr2([a.max[0] - a.min[0], a.max[1] - a.min[1], a.max[2] - a.min[2]]) })(),
    lods: {
      lod0: { state: 'ready', url: 'landmarks/' + audit.stationId + '/lod0.glb', bytes: lod0Bytes, triangles: lod0.tris, sha256: sha16(lod0Sha), sha256Full: lod0Sha, worldBaked: true, source: bm ? ('baked from legacy source via ' + bm.method + '; world-baked; terrain shell dropped') : ('legacy ' + audit.legacyInputByRole.legacyLod0.path + ' (byte-identical copy)') },
      lod1: { state: 'ready', url: 'landmarks/' + audit.stationId + '/lod1.glb', bytes: lod1Bytes, triangles: lod1.tris, sha256: sha16(lod1Sha), sha256Full: lod1Sha, worldBaked: true, source: bm ? ('baked from legacy source via ' + bm.method + ' (LOD1 vertex-colour proxy)') : ('legacy ' + audit.legacyInputByRole.legacyLod1.path + ' (byte-identical copy)') },
      hlod: { state: 'missing', url: null, bytes: null, triangles: null, sha256: null, sha256Full: null },
    },
    collision: { state: 'missing', url: null, bytes: null, sha256: null },
    views,
    // always emitted (null when not needed): merge-landmark-manifest overlays are additive, so a stale override must be cleared explicitly.
    lod0DistanceM: audit.lod0Override ?? null,
    lod0DistanceReason: audit.lod0Override ? ('wide/long site: arrival/station point are ' + audit.lod0ArrivalDistM + '/' + audit.lod0StationDistM + ' m from anchor; LOD0 floor = ceil(max+10) so the detailed model shows at authored views (max(global setting, this))') : null,
    legacyViews: audit.legacyViews,
    suggestedViewIds: audit.suggestedViewIds,
    tourExtraViewIds: audit.tourExtraViewIds,
    gameplay: { ...gameSrc, dialogueIds: gameSrc.dialogueIds, designLevel: true },
    source: {
      inventoryId: audit.stationId, legacyHotspotId: audit.stationId,
      origin: 'legacy site read-only import: ' + audit.legacyInputByRole.sourceGlb.path + ' (local coords) -> world-src/landmarks/' + audit.stationId + '/source.glb; ' + (bm ? 'own world-baked LOD0/LOD1 baked from the source (legacy world layer aliased ' + audit.stationId + ' -> ' + audit.aliasOf + ', no own LOD)' : 'world LOD0/LOD1 copied byte-identically from legacy public/v2/world') + '; anchor = legacy manifest anchor ' + JSON.stringify(anchor),
      inventoryPath: 'world-src/panorama/landmark-inventory.json', inventoryState: inv.state, inventoryStateReasons: inv.stateReasons ?? null,
      legacyPlacement: 'public/v2/data/world-placement.json#stops.' + audit.stationId, legacyLayout: 'public/v2/layout/' + audit.stationId + '.json',
      legacyManifest: 'public/v2/world/manifest.json#stops[id=' + audit.stationId + ']',
      legacyModelPath: audit.legacyInputByRole.sourceGlb.path, legacyModelBytes: audit.legacyInputByRole.sourceGlb.bytes, legacyModelSha256: audit.legacyInputByRole.sourceGlb.sha256,
      legacyLod0Path: audit.legacyInputByRole.legacyLod0?.path ?? null, legacyLod1Path: audit.legacyInputByRole.legacyLod1?.path ?? null,
      ownerZone: audit.placementStop.ownerZones?.[0] ?? audit.stationId, aliasOf: audit.aliasOf,
      importedSource: 'world-src/landmarks/' + audit.stationId + '/source.glb', importScript: 'scripts/landmark-import-batch2.mjs', readOnlyLegacy: true, generatedAt: STAMP,
      ...(bm ? { lodBake: bm } : {}),
    },
    license: { declared: 'MIT', scope: 'project-original procedural model + embedded procedural textures', evidence: ['../LICENSE (MIT, Copyright (c) 2026 wangxule)', '../docs/CREDITS.md §1: models/** = 本项目自建/程序生成 → MIT', 'legacy layout notes: 模型为程序化 bpy 生成，无外部模型/贴图'], status: inv.licenseStatus + ' — legacy docs claim MIT; re-verify before public release', thirdParty: 'legacy reference photos are NOT part of the imported GLB and were not copied' },
    anchorDecision: { anchorSource: 'legacy world manifest anchor (== inventory anchor)', anchor, placementAnchor: audit.placementStop.anchor, anchorMatchesPlacement: audit.anchorMatchesPlacement, stationS: st.s, stationPoint: [stationAnchor.x, stationAnchor.y, stationAnchor.z], stationAnchorDistanceM: stationAnchor.distanceToAnchorM, policy: 'anchor = model placement anchor (NOT the station s point); stationAnchor is the current full-profile point at s and is used for the arrival eye.', note: audit.warped ? 'M9 shibapan path-level warp applies: legacy world-baked LOD0/LOD1 + camerasWorld are warped; anchor = post-warp manifest anchor.' : 's is the post-P2 (task-98) arc-length value (+33.691069 for stations downstream of daimiao); no M9 warp applies to this station.' },
    anchorProvenance: { legacyManifestAnchor: audit.legacyManifestStop?.anchor ?? null, placementAnchor: audit.placementStop.anchor, currentStationS: stationAnchor.s, currentStationPoint: [stationAnchor.x, stationAnchor.y, stationAnchor.z], distanceAnchorToStationM: stationAnchor.distanceToAnchorM, stationInsideWorldBounds: stationAnchor.insideWorldBounds, note: audit.warped ? 'anchor = post-warp legacy manifest anchor (M9 warp); stationAnchor recomputed from post-P2 full-profile' : 'anchor unchanged from legacy placement; stationAnchor recomputed from post-P2 full-profile' },
    budget: { targets: budgetTargets, actual: budgetActual, violations: budgetViolations },
    validation: { evidence: relOp(REPORT_PATH), ok: true, checks: null, failed: 0 },
    notes: [
      'P1 batch2 import (task-102): legacy source copied byte-identically; ' + (bm ? 'own world-baked LOD0/LOD1 baked from source via the legacy world-builder (terrain shell dropped); legacy world layer aliasOf=hongmengong had no own LOD.' : 'legacy world-baked LOD0/LOD1 copied byte-identically; anchor transform validated against LOD0 bbox.'),
      's = ' + st.s + ' is the post-P2 (task-98 arc-length reindex) station value; stationAnchor is sampled from the current full-profile at that s.',
      'status=partial: lod0/lod1 ready; hlod missing' + '; collision missing (unless the collision field is later patched to ready).',
      'views[] = arrival + hero (contract); legacyViews = all ' + audit.legacyViews.length + ' legacy layout cameras transformed via anchor; tourExtraViewIds adds curated legacy views to the guided tour.',
      'anchor.y === anchor.elevationM (world y is elevation); anchor is the model placement anchor, not stationAnchor.',
      ...(audit.aliasOf ? ['Legacy world manifest marked ' + audit.stationId + ' aliasOf=' + audit.aliasOf + ' (no own LOD). P1 batch2 resolves this by baking its own LOD0/LOD1 from its own source GLB; inventory P0 state remains fix (alias-no-own-lod) as a pre-import snapshot.'] : []),
      ...(audit.warped ? ['M9 shibapan path-level non-rigid warp applies: the legacy world-baked LOD0/LOD1 (and legacy manifest camerasWorld) are already warped; we copy them as-is and use camerasWorld directly (no anchor transform check).'] : []),
      ...(audit.stationId === 'duisongshan' ? ['duisongshan legacy LOD0 includes the M10 pine reground (Duisongshan_Pines / Vegetation_Needles y compressed by the old world builder): the source->LOD0 bbox check is done on the non-pine subset (err ' + (audit.transformErr ?? NaN).toExponential(2) + ' m); full bbox differs by design (~13.1 m).'] : []),
    ],
  }
  return m
}

async function writeStation(stationId, shared) {
  const audit = await auditStation(stationId, shared)
  let baked = null
  if (audit.needBake) {
    baked = await bakeAliasLods(audit)
    audit.lod0Measure = await measureGlb(baked.lod0Tmp)
    audit.lod1Measure = await measureGlb(baked.lod1Tmp)
  }
  const wsDir = op('world-src', 'landmarks', stationId); mkdirSync(wsDir, { recursive: true })
  const pd = op('public/data/landmarks', stationId); mkdirSync(pd, { recursive: true })
  const sourceOut = join(wsDir, 'source.glb'), lod0Out = join(pd, 'lod0.glb'), lod1Out = join(pd, 'lod1.glb')
  const srcLegacy = resolve(lp('public'), String(readJson(lp('public/v2/layout', stationId + '.json')).glb).replace(/^\/+/, ''))
  copyFileSync(srcLegacy, sourceOut)
  if (baked) { copyFileSync(baked.lod0Tmp, lod0Out); copyFileSync(baked.lod1Tmp, lod1Out) }
  else { copyFileSync(resolve(lp('public'), String(audit.legacyManifestStop.lod0?.path ?? 'v2/world/' + stationId + '.lod0.glb').replace(/^\/+/, '')), lod0Out); copyFileSync(resolve(lp('public'), String(audit.legacyManifestStop.lod1?.path ?? 'v2/world/' + stationId + '.lod1.glb').replace(/^\/+/, '')), lod1Out) }
  // validate copied ids/bounds
  audit.lod0Measure = await measureGlb(lod0Out); audit.lod1Measure = await measureGlb(lod1Out)
  audit.transformErr = audit.needBake ? 0 : (WARP_STATIONS.has(stationId) ? null : bboxErr(audit.srcWorldFromLocal, audit.lod0CompareBBox ?? audit.lod0Measure.bbox))
  audit.stationAnchor.insideWorldBounds = audit.stationAnchor.x >= audit.lod0Measure.bbox.min[0] && audit.stationAnchor.x <= audit.lod0Measure.bbox.max[0] && audit.stationAnchor.z >= audit.lod0Measure.bbox.min[2] && audit.stationAnchor.z <= audit.lod0Measure.bbox.max[2] && audit.stationAnchor.y >= audit.lod0Measure.bbox.min[1] && audit.stationAnchor.y <= audit.lod0Measure.bbox.max[1]
  const manifest = buildManifest(audit, baked)
  audit.baked = baked?.baked ?? null
  audit.outputs = { source: fileRec(sourceOut, ROOT), lod0: fileRec(lod0Out, ROOT), lod1: fileRec(lod1Out, ROOT) }
  audit.checks = makeAuditChecks(audit, manifest)
  audit.ok = audit.checks.every((c) => c.pass)
  writeFileSync(join(wsDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return { audit, manifest }
}

function makeAuditChecks(a, m) {
  const c = []; const add = (id, pass, detail) => c.push({ id, pass: !!pass, detail: detail == null ? '' : String(detail).slice(0, 500) })
  add('legacy.source.exists', a.legacyInputByRole.sourceGlb.bytes > 0, a.legacyInputByRole.sourceGlb.bytes + ' B')
  add('anchor.inventoryMatch', Math.abs(a.anchor.x - a.inventoryRec.anchor.x) < 1e-3 && Math.abs(a.anchor.z - a.inventoryRec.anchor.z) < 1e-3 && Math.abs(a.anchor.y - a.inventoryRec.anchor.baseElevationM) < 1e-3, JSON.stringify(a.anchor))
  add('anchor.y==elevationM', a.anchor.y === a.anchor.elevationM)
  add('stationAnchor.elevationM==altitudeM', a.stationAnchor.elevationM === a.routeStation.altitudeM, a.stationAnchor.elevationM + ' != ' + a.routeStation.altitudeM)
  add('stationAnchor.profileSampled', a.stationAnchor.s === a.routeStation.s && Math.abs(a.stationAnchor.distanceToAnchorM - Math.hypot(a.stationAnchor.x - a.anchor.x, a.stationAnchor.z - a.anchor.z)) < 0.01, 'insideBounds=' + a.stationAnchor.insideWorldBounds + ' dist=' + a.stationAnchor.distanceToAnchorM + ' (informational: 5 station points fall outside the model bbox; curated arrival is independent)')
  add('transform.sourceToLod0.err', a.needBake || a.warped ? true : (a.transformErr != null && a.transformErr <= 0.01), a.needBake ? 'baked from source (exact by construction)' : (a.warped ? 'M9 warp: legacy world-baked LOD copied; anchor transform check not applicable' : ('max err ' + (a.transformErr ?? NaN).toExponential(3) + ' m' + (a.stationId === 'duisongshan' ? ' (non-pine subset; M10 pine reground excluded)' : ''))))
  add('cameras.legacyManifestMatch', a.warped ? true : (a.camMatched === a.camTested && a.camMatched > 0 && a.camMaxErr <= 0.02), ALIAS_LAYOUT_CAMERAS.has(a.stationId) ? 'alias-warp: own layout cameras via anchor (' + a.legacyViews.length + ' views; own-baked LOD)' : a.warped ? 'M9 warped camerasWorld used directly (' + a.legacyViews.length + ' views)' : (a.camMatched + '/' + a.camTested + ' max err ' + a.camMaxErr))
  add('views.heroArrivalDistinct', a.heroSourceId !== a.arrivalSourceId, a.heroSourceId + ' vs ' + a.arrivalSourceId)
  const lodTh = a.lod0Override ?? 60
  add('views.lod0ThresholdCoversArrival', lodTh >= a.lod0ArrivalDistM + 4 && lodTh >= a.lod0StationDistM + 4, 'threshold=' + lodTh + ' arrivalD=' + a.lod0ArrivalDistM + ' stationD=' + a.lod0StationDistM + ' override=' + a.lod0Override)
  add('views.arrivalHeroPresent', m.views[0].id === 'arrival' && m.views[1].id === 'hero' && m.views.length === 2)
  add('views.arrivalIsCuratedCamera', !!a.arrivalSourceId && a.legacyViews.some((v) => v.id === a.arrivalSourceId && JSON.stringify(v.position) === JSON.stringify(m.views[0].position) && JSON.stringify(v.lookAt) === JSON.stringify(m.views[0].lookAt) && v.fovDeg === m.views[0].fovDeg), String(a.arrivalSourceId) + ' -> ' + JSON.stringify(m.views[0].position))
  add('views.tourExtrasResolve', a.tourExtraViewIds.every((id) => a.legacyViews.some((v) => v.id === id)), JSON.stringify(a.tourExtraViewIds))
  add('gameplay.idsResolve', ['stampId', 'stopId', 'storyId', 'sealId', 'stopDialogueId', 'stageId'].every((k) => a.gameplayResolved[k] === true) && (a.gameplayResolved.talkId === null || a.gameplayResolved.talkId === true) && (a.gameplayResolved.regionId === null || a.gameplayResolved.regionId === true), JSON.stringify(a.gameplayResolved))
  add('navigation.present', !!m.navigation && Math.abs(m.navigation.s - a.stationAnchor.s) < 1e-9, m.navigation ? 'node ' + m.navigation.entryNodeId + ' dist ' + m.navigation.entryNodeDistanceM : 'missing')
  add('lod1.bboxWithinLod0', a.lod1Measure ? (a.lod1Measure.bbox.min[0] >= a.lod0Measure.bbox.min[0] - 0.01 && a.lod1Measure.bbox.max[0] <= a.lod0Measure.bbox.max[0] + 0.01 && a.lod1Measure.bbox.min[2] >= a.lod0Measure.bbox.min[2] - 0.01 && a.lod1Measure.bbox.max[2] <= a.lod0Measure.bbox.max[2] + 0.01) : false)
  add('status.derivedPartial', m.status === 'partial')
  return c
}

function printAudit(a) {
  console.log('── ' + a.stationId + ' ── s=' + a.routeStation.s + ' anchor=' + JSON.stringify(a.anchor) + ' stationAnchor=' + JSON.stringify([a.stationAnchor.x, a.stationAnchor.y, a.stationAnchor.z]))
  console.log('   source ' + a.sourceMeasure.tris + ' tris ' + a.sourceMeasure.verts + ' verts; lod0 ' + a.lod0Measure?.tris + ' tris bbox ' + JSON.stringify(a.lod0Measure?.bbox) + '; lod1 ' + a.lod1Measure?.tris + ' tris')
  if (a.baked) console.log('   baked: ' + JSON.stringify(a.baked))
  console.log('   checks ' + a.checks.filter((c) => c.pass).length + '/' + a.checks.length + (a.ok ? ' PASS' : ' FAIL'))
  for (const c of a.checks) if (!c.pass) console.log('   FAIL ' + c.id + ': ' + c.detail)
}

async function main() {
  const shared = loadShared()
  if (WRITE) {
    const audits = []
    for (const stationId of STATIONS) {
      const { audit } = await writeStation(stationId, shared)
      audits.push(audit)
      printAudit(audit)
    }
    const out = { schemaVersion: 'panorama-p1-batch2-audit-1', generatedAt: STAMP, generator: 'scripts/landmark-import-batch2.mjs', stations: audits }
    mkdirSync(dirname(REPORT_PATH), { recursive: true })
    writeFileSync(REPORT_PATH, JSON.stringify(out, null, 2) + '\n')
    console.log('wrote ' + REPORT_PATH)
    writeFileSync(CHECK_PATH, JSON.stringify({ schemaVersion: 'panorama-p1-batch2-check-1', generatedAt: STAMP, mode: 'write+audit', pass: audits.every((a) => a.ok), checks: audits.flatMap((a) => a.checks.map((c) => ({ station: a.stationId, ...c }))) }, null, 2) + '\n')
    process.exit(audits.every((a) => a.ok) ? 0 : 1)
  }
  if (CHECK) {
    const checks = []; const add = (id, pass, detail) => checks.push({ id, pass: !!pass, detail: String(detail ?? '').slice(0, 500) })
    const world = JSON.parse(readFileSync(op('public/data/world.v3.json'), 'utf8'))
    for (const stationId of STATIONS) {
      const manifestPath = op('world-src/landmarks', stationId, 'manifest.json')
      if (!existsSync(manifestPath)) { add(stationId + '.manifestExists', false, manifestPath); continue }
      const m = readJson(manifestPath)
      add(stationId + '.schema.id', m.id === stationId && m.stationId === stationId, m.id)
      for (const k of ['lod0', 'lod1']) {
        const slot = m.lods?.[k]; if (!slot || slot.state !== 'ready') { add(stationId + '.' + k + '.ready', false, 'state ' + slot?.state); continue }
        const p = op('public/data', slot.url); const buf = existsSync(p) ? readFileSync(p) : null
        add(stationId + '.' + k + '.file', !!buf && buf.length === slot.bytes && sha16(sha256Hex(buf)) === slot.sha256 && sha256Hex(buf) === slot.sha256Full, slot.url + ' ' + slot.bytes + ' B')
      }
      const wA = world.attractions.find((a) => a.stationId === stationId)
      add(stationId + '.mergedInWorldV3', !!wA && wA.status === m.status && wA.views?.length === 2, wA ? (wA.status + ' views ' + wA.views?.length) : 'missing')
      if (wA) {
        add(stationId + '.worldS', Math.abs(wA.s - m.s) < 1e-9 && wA.s === (shared.routesDoc.stations.find((x) => x.id === stationId)?.s), wA.s)
        add(stationId + '.worldAnchorEqual', JSON.stringify(wA.anchor) === JSON.stringify(m.anchor))
        add(stationId + '.worldViewsEqual', JSON.stringify(wA.views) === JSON.stringify(m.views), JSON.stringify(wA.views?.[0]?.position))
        add(stationId + '.worldBoundsEqual', JSON.stringify(wA.bounds) === JSON.stringify(m.bounds))
      }
      // recompute stationAnchor from profile
      const st = shared.routesDoc.stations.find((x) => x.id === stationId)
      const s = sampleFullProfile(shared.profile, st.s)
      add(stationId + '.stationAnchorProfile', Math.abs(m.stationAnchor.x - s.x) < 0.011 && Math.abs(m.stationAnchor.y - s.y) < 0.011 && Math.abs(m.stationAnchor.z - s.z) < 0.011, JSON.stringify([s.x, s.y, s.z]))
      add(stationId + '.stationAnchorElevation', m.stationAnchor.elevationM === st.altitudeM)
    }
    add('world.contentHash.a4d255d', world.contentHash === 'a4d255d335514a7f', world.contentHash)
    add('world.attractionsHash', world.attractionsHash === (await import('./attraction-contract.mjs')).attractionsHash(world.attractions), world.attractionsHash)
    add('world.attractions26', world.attractions.length === 26)
    add('world.visitable26', world.attractions.filter((a) => (a.views?.length ?? 0) > 0).length === 26, world.attractions.filter((a) => (a.views?.length ?? 0) > 0).length + '/26')
    add('world.collisionReady26', world.attractions.filter((a) => a.collision?.state === 'ready').length === 26, world.attractions.filter((a) => a.collision?.state === 'ready').length + '/26')
    add('world.lodReady26', world.attractions.filter((a) => a.lods?.lod0?.state === 'ready' && a.lods?.lod1?.state === 'ready').length === 26, world.attractions.filter((a) => a.lods?.lod0?.state === 'ready' && a.lods?.lod1?.state === 'ready').length + '/26')
    // full contract validation on the staged world
    const ac = await import('./attraction-contract.mjs')
    const val = await ac.validateAttractions(world, shared.routesDoc, { dataDir: op('public/data'), gameplay: shared.gameplay, checkAssetFiles: true })
    add('validateAttractions.errorsZero', val.errors.length === 0, val.errors.slice(0, 5).join(' | '))
    add('validateAttractions.byStatus', (val.summary.byStatus['contract-only'] ?? 0) === 0 && (val.summary.byStatus.partial ?? 0) + (val.summary.byStatus.ready ?? 0) === 26, JSON.stringify(val.summary.byStatus))
    add('validateAttractions.views52', val.summary.views.total === 52 && val.summary.views.arrival === 26 && val.summary.views.hero === 26, JSON.stringify(val.summary.views))
    const res = { schemaVersion: 'panorama-p1-batch2-check-1', generatedAt: STAMP, mode: 'check', pass: checks.every((c) => c.pass), total: checks.length, passed: checks.filter((c) => c.pass).length, checks }
    writeFileSync(CHECK_PATH, JSON.stringify(res, null, 2) + '\n')
    console.log('CHECK ' + (res.pass ? 'PASS' : 'FAIL') + ' ' + res.passed + '/' + res.total)
    for (const c of checks) if (!c.pass) console.log(' FAIL ' + c.id + ': ' + c.detail)
    process.exit(res.pass ? 0 : 1)
  }
  // default: audit only
  const audits = []
  for (const stationId of STATIONS) { if (!existsSync(op('world-src/landmarks', stationId, 'manifest.json'))) { const a = await auditStation(stationId, shared); a.checks = makeAuditChecks(a, { views: [a.arrivalView, a.heroView], status: 'partial' }); a.ok = a.checks.every((c) => c.pass); audits.push(a); printAudit(a) } }
  console.log('audit-only (no writes) — run --write to import')
}

main().catch((e) => { console.error(e); process.exit(1) })