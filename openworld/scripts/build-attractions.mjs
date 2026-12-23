/**
 * Build world-src/panorama/attractions.json — the world.v3 panorama attraction source table.
 *
 * Inputs (all inside openworld; legacy placement is read through the world-src snapshot only):
 *   world-src/route-stations.json                  26 station ids / order / name / s / chapter
 *   public/data/generated/full-profile.json         stationAnchor = full-profile sample at station.s
 *   world-src/panorama/attraction-anchor-prior.json legacy manifest anchor prior (26)
 *   world-src/gameplay/d-mainline.content.json      stamp / stop / story / seal / dialogue / quest ids
 *   public/data/world.v2.json (+ nav manifest)      full-route nav graph -> nearest entry node
 *   world-src/panorama/landmark-inventory.json      optional: inventory state / provenance / license
 *
 * Output: world-src/panorama/attractions.json (26 records, station order). P0 records are
 * status=contract-only: anchors/station anchors/nav entry/gameplay refs are real and verified,
 * while bounds=null, views=[], lods/collision state=missing (no landmark asset is claimed).
 * The asset layers are filled by P1+ (see docs/plans/PANORAMA-P0-CONTRACT.md).
 *
 * Usage: node scripts/build-attractions.mjs [--no-inventory]
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile, stat } from 'node:fs/promises'
import { dirname, join, resolve, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATTRACTION_CONTRACT, ATTRACTION_LOD_KEYS, ATTRACTION_ASSET_KEYS, deriveAttractionStatus, attractionsHash, sampleFullProfile, headingDeg } from './attraction-contract.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rel = (p) => p.replaceAll('\\', '/')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const r6 = (n) => Math.round(n * 1e6) / 1e6
const r3 = (n) => Math.round(n * 1000) / 1000
const noInventory = process.argv.includes('--no-inventory')

async function readJson(p) { return JSON.parse(await readFile(p, 'utf8')) }
async function fileMeta(p) {
  const buf = await readFile(p)
  return { path: rel(p), sha256: sha256(buf), bytes: buf.length, buf }
}

const text = (s) => JSON.stringify(s)

// ---- inputs ---------------------------------------------------------------
const stationPath = join(root, 'world-src', 'route-stations.json')
const priorPath = join(root, 'world-src', 'panorama', 'attraction-anchor-prior.json')
const profilePath = join(root, 'public', 'data', 'generated', 'full-profile.json')
const gameplayPath = join(root, 'world-src', 'gameplay', 'd-mainline.content.json')
const worldPath = join(root, 'public', 'data', 'world.v2.json')
const inventoryPath = join(root, 'world-src', 'panorama', 'landmark-inventory.json')
const outPath = join(root, 'world-src', 'panorama', 'attractions.json')

const stationDoc = await readJson(stationPath)
const stations = stationDoc.stations
const priorDoc = await readJson(priorPath)
const priorByStation = new Map(priorDoc.stations.map((s) => [s.stationId, s]))
const profile = await readJson(profilePath)
const gameplay = await readJson(gameplayPath)
const world = await readJson(worldPath)

let inventory = null
if (!noInventory) {
  try { inventory = await readJson(inventoryPath) } catch { inventory = null }
}
const invByStation = new Map((inventory?.landmarks ?? []).map((l) => [l.stationId, l]))

// ---- full-profile sampling at station.s (shared helper) -------------------
const sampleProfile = sampleFullProfile
const yawOf = headingDeg

// ---- full-route nav graph: nearest node to stationAnchor --------------------
const fullRoute = world.routes.find((r) => r.id === 'full')
if (!fullRoute) throw new Error('world.v2 has no full route')
const navManifestUrl = fullRoute.navigation?.manifest?.url
if (!navManifestUrl) throw new Error('world.v2 full route has no navigation manifest (B4 cutover missing)')
const dataDir = join(root, 'public', 'data')
const navManifestPath = resolve(dataDir, navManifestUrl)
const navManifest = await readJson(navManifestPath)
const navDir = dirname(navManifestPath).replaceAll('\\', '/')
const navNodes = []
for (const cell of navManifest.cells ?? []) {
  const block = await readJson(resolve(dirname(navManifestPath), cell.block))
  for (const nd of block.nodes ?? []) navNodes.push(nd)
}
if (!navNodes.length) throw new Error('full-route nav graph has no nodes')
function nearestNavNode(x, y, z) {
  let best = null
  for (const nd of navNodes) {
    const d2 = (nd.x - x) ** 2 + (nd.y - y) ** 2 + (nd.z - z) ** 2
    if (!best || d2 < best.d2) best = { nd, d2 }
  }
  return { node: best.nd, distanceM: r3(Math.sqrt(best.d2)) }
}

// ---- gameplay ids (d-mainline content) -------------------------------------
const findBy = (arr, id, what) => {
  const hit = (arr ?? []).find((x) => x.id === id)
  if (!hit) throw new Error('d-mainline content missing ' + what + ': ' + id)
  return hit
}
const quests = gameplay.quests ?? []
function gameplayFor(id) {
  const stamp = findBy(gameplay.stamps, 'stamp.d.' + id, 'stamp')
  if (stamp.stationId !== id) throw new Error('stamp stationId mismatch for ' + id)
  const seal = findBy(gameplay.interactions, 'int.d.' + id + '.seal', 'seal interaction')
  const stop = findBy(gameplay.interactions, 'int.d.' + id + '.stop', 'stop interaction')
  const story = findBy(gameplay.codex, 'codex.d.station.' + id, 'station codex story')
  if (story.category !== 'station') throw new Error('story is not a station codex entry: ' + story.id)
  let quest = null, stage = null
  for (const q of quests) for (const s of q.stages ?? []) if (s.id === 'stage.dmain.' + id) { quest = q; stage = s }
  if (!quest || !stage) throw new Error('d-mainline quest stage missing: stage.dmain.' + id)
  const gp = {
    stampId: stamp.id,
    stopId: stop.id,
    storyId: story.id,
    sealInteractionId: seal.id,
    stopDialogueId: stop.dialogue ?? null,
    questId: quest.id,
    stageId: stage.id,
  }
  if (gp.stopDialogueId !== null) findBy(gameplay.dialogues, gp.stopDialogueId, 'stop dialogue')
  else delete gp.stopDialogueId
  return gp
}

// ---- source / license / inventory binding ----------------------------------
const LICENSE_UNKNOWN = new Set(['unknown', 'unreviewed', 'unresolved', 'pending', 'pending-inventory-audit'])
function licenseFor(id, inv) {
  const prov = inv?.provenance ?? {}
  const rawStatus = typeof prov.licenseStatus === 'string' ? prov.licenseStatus : (typeof prov.license === 'string' ? prov.license : null)
  const status = rawStatus ?? 'pending-inventory-audit'
  return {
    status,
    license: prov.license ?? null,
    licenseEvidence: prov.licenseEvidence ?? null,
    source: 'world-src/panorama/landmark-inventory.json#landmarks.' + id + '.provenance',
    inventoryKnown: !LICENSE_UNKNOWN.has(status),
  }
}

function sourceFor(id, inv, prior) {
  const prov = inv?.provenance ?? {}
  return {
    inventoryId: id,
    inventoryPath: 'world-src/panorama/landmark-inventory.json',
    inventoryState: inv?.state ?? null,
    legacyHotspotId: id,
    legacyManifest: 'public/v2/world/manifest.json#stops.' + id,
    legacyPlacement: 'public/v2/data/world-placement.json#stops.' + id,
    legacyModelPath: prov.oldSiteModelPath ?? null,
    legacyLod0Path: prior?.legacyLod0?.path ?? null,
    legacyLod1Path: prior?.legacyLod1?.path ?? null,
    ownerZone: prior?.ownerZone ?? null,
    aliasOf: prior?.aliasOf ?? null,
    origin: prov.origin ?? 'legacy-site',
  }
}

function priorFor(prior) {
  return {
    note: 'legacy priors only: NOT measured bounds/views. P1+ replaces bounds/views with GLB-measured values.',
    anchorMatchesPlacement: prior.anchorMatchesPlacement,
    placementAnchor: prior.placementAnchor,
    boundsPrior: prior.boundsPrior,
    footprintM: prior.footprintM,
    terrainPolicy: prior.terrainPolicy,
    ownerZone: prior.ownerZone,
    aliasOf: prior.aliasOf,
    legacyLod0: prior.legacyLod0,
    legacyLod1: prior.legacyLod1,
    legacyViewCount: prior.legacyViewCount,
    legacyHero: prior.legacyHero,
  }
}

// ---- assemble 26 records ----------------------------------------------------
const attractions = []
const anchorMismatch = []
for (const st of stations) {
  const id = st.id
  const prior = priorByStation.get(id)
  if (!prior) throw new Error('anchor prior missing for station ' + id)
  const inv = invByStation.get(id) ?? null
  const pt = sampleProfile(profile, st.s)
  const stationAnchor = {
    s: st.s, x: pt.x, y: pt.y, z: pt.z, yawDeg: yawOf(pt.tx, pt.tz),
    elevationM: st.altitudeM, source: 'full-profile@arc-s',
  }
  // anchor: inventory.anchor (current manifest anchor) when available, else the prior snapshot.
  let anchor = { ...prior.anchor }
  let anchorSource = 'legacy-manifest-anchor'
  if (inv?.anchor && typeof inv.anchor.x === 'number' && typeof inv.anchor.z === 'number') {
    const ia = inv.anchor
    anchor = { x: r6(ia.x), y: r6(ia.baseElevationM), z: r6(ia.z), yawDeg: r6(ia.yawDeg), elevationM: r6(ia.baseElevationM) }
    anchorSource = 'inventory:anchor(=legacy-manifest-anchor)'
    if (Math.abs(anchor.x - prior.anchor.x) > 1e-3 || Math.abs(anchor.z - prior.anchor.z) > 1e-3 || Math.abs(anchor.elevationM - prior.anchor.elevationM) > 1e-3) {
      anchorMismatch.push(id)
    }
  }
  anchor.source = anchorSource
  const nn = nearestNavNode(stationAnchor.x, stationAnchor.y, stationAnchor.z)
  const navigation = {
    stationId: id,
    routeId: 'full',
    s: st.s,
    entry: [stationAnchor.x, stationAnchor.y, stationAnchor.z],
    entryNodeId: nn.node.id,
    entryNodeS: nn.node.s,
    entryNodeDistanceM: nn.distanceM,
  }
  const lods = {}
  for (const k of ATTRACTION_LOD_KEYS) lods[k] = { state: 'missing', url: null, bytes: null, triangles: null, sha256: null }
  const collision = { state: 'missing', url: null, bytes: null, sha256: null }
  const a = {
    id,
    stationId: id,
    order: st.order,
    name: st.name,
    englishName: st.englishName ?? null,
    type: st.type ?? null,
    s: st.s,
    area: st.chapter,
    status: 'contract-only',
    anchor,
    stationAnchor,
    bounds: null,
    lods,
    collision,
    views: [],
    audioZoneId: 'audio.' + id,
    gameplay: gameplayFor(id),
    refs: { visual: id, collision: id, navigation: id, gameplay: id, audio: id },
    navigation,
    source: sourceFor(id, inv, prior),
    license: licenseFor(id, inv),
    prior: priorFor(prior),
  }
  a.status = deriveAttractionStatus(a)
  attractions.push(a)
}
if (anchorMismatch.length) throw new Error('inventory anchor disagrees with legacy anchor prior: ' + anchorMismatch.join(', '))

// ---- counts / inputs ---------------------------------------------------------
const statusCounts = {}
for (const a of attractions) statusCounts[a.status] = (statusCounts[a.status] ?? 0) + 1
const assetState = (key) => {
  const c = { missing: 0, staged: 0, ready: 0 }
  for (const a of attractions) c[(key === 'collision' ? a.collision : a.lods[key]).state] += 1
  return c
}
const inputs = {
  stationSource: await fileMeta(stationPath),
  anchorPrior: await fileMeta(priorPath),
  fullProfile: await fileMeta(profilePath),
  gameplay: await fileMeta(gameplayPath),
  world: { path: 'public/data/world.v2.json', contentHash: world.contentHash, ...(await fileMeta(worldPath)) },
  navigationManifest: await fileMeta(navManifestPath),
  inventory: inventory ? { path: rel(inventoryPath), ...(await fileMeta(inventoryPath)) } : null,
}
for (const k of Object.keys(inputs)) if (inputs[k] && typeof inputs[k] === 'object') delete inputs[k].buf

const doc = {
  schemaVersion: ATTRACTION_CONTRACT,
  contract: ATTRACTION_CONTRACT,
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/build-attractions.mjs',
  title: 'world.v3 panorama attractions source (26 stations, station order)',
  note: 'P0 contract-only records: station/area/s/anchor/stationAnchor/nav entry/gameplay refs are verified against canonical inputs. bounds=null, views=[], lods/collision state=missing (no asset claim). status is derived, not aspirational.',
  areaBasis: 'area = world-src/route-stations.json stations[].chapter (山麓 4 / 红门幽境 6 / 中天云梯 10 / 岱顶天街 6). This is NOT the §3.4 asset-priority batch split (5/6/9/6): hongmengong, zhongtianmen, kuaihuosanli boundaries differ.',
  anchorBasis: 'anchor = landmark placement anchor in current world coords (= legacy M8-0 world manifest anchor; LOD0 baked with it; 3 M9-warp stations use current manifest anchor, not the pre-warp world-placement anchor). stationAnchor = full-profile sample at station.s (arc length). anchor.y = anchor.elevationM.',
  inventory: inventory ? { path: rel(inventoryPath), schemaVersion: inventory.schemaVersion ?? null, used: true } : { path: null, schemaVersion: null, used: false },
  inputs,
  counts: {
    attractions: attractions.length,
    byStatus: statusCounts,
    lods: Object.fromEntries(ATTRACTION_LOD_KEYS.map((k) => [k, assetState(k)])),
    collision: assetState('collision'),
    views: 0,
    audioZones: attractions.length,
    navigationEntries: attractions.filter((a) => a.navigation).length,
  },
  attractionsHash: attractionsHash(attractions),
  attractions,
}

await writeFile(outPath, JSON.stringify(doc, null, 2) + '\n')
console.log('wrote world-src/panorama/attractions.json:', attractions.length, 'attractions; status', JSON.stringify(statusCounts), '; hash', doc.attractionsHash, '; inventory', inventory ? 'bound' : 'absent')
console.log('nav entry nodes:', attractions.map((a) => a.stationId + '#' + a.navigation.entryNodeId + '@' + a.navigation.entryNodeDistanceM + 'm').join(' '))