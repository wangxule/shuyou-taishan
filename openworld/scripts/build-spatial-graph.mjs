/**
 * W31 build-spatial-graph.mjs — world v4 spatial root (world-src/spatial/spatial-graph.json).
 *
 * Roots the world at a spatial graph: axis (route centreline + 26 stations + edges), 80 chunks,
 * surfaces, placements (landmarks / street furniture / trees / rails), portals (street portals +
 * gate corridor masks), views, ambient and gameplay nodes. Every record carries source +
 * confidence/license provenance (directly or through a sourceRef pointer).
 *
 * Reads: public/data/world.v3.json, public/data/generated/full-profile.json,
 *        public/data/spatial/walkable-union.json + union docs, world-src/panorama/site-arrival-landings.json
 * Writes: world-src/spatial/spatial-graph.json, evidence/pano-w31/spatial-graph-build.json
 *
 * Usage: node scripts/build-spatial-graph.mjs [--report path]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public', 'data')
const OUT = path.join(ROOT, 'world-src/spatial/spatial-graph.json')
const REPORT = (() => { const i = process.argv.indexOf('--report'); return path.resolve(ROOT, i >= 0 ? process.argv[i + 1] : 'evidence/pano-w31/spatial-graph-build.json') })()
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const R = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n

const world = readJson(path.join(DATA, 'world.v3.json'))
const union = readJson(path.join(DATA, 'spatial/walkable-union.json'))
const profile = readJson(path.join(DATA, 'generated/full-profile.json'))
const landingsPath = path.join(ROOT, 'world-src/panorama/site-arrival-landings.json')
const landings = fs.existsSync(landingsPath) ? readJson(landingsPath) : null
const routes = Object.fromEntries(world.routes.map((r) => [r.id, r]))
const fpMeta = fs.statSync(path.join(DATA, 'generated/full-profile.json'))

// ---- sources: every input the graph/union is derived from, hash-bound -----------------------
const sourceFiles = [
  ['full-profile', 'public/data/generated/full-profile.json', 'route centreline axis (22,246 rows / 6,249 steps W23)', 'project-original', 'measured'],
  ['route-stations', 'world-src/route-stations.json', '26 station s anchors / names', 'project-original', 'measured'],
  ['attractions', 'world-src/panorama/attractions.json', '26 attraction placements, views, gameplay, collisions', 'project-original', 'estimated'],
  ['terrain-high', 'public/data/landscape/terrain-high.json', 'terrain height source (W9)', 'project-original', 'estimated'],
  ['terrain-collision', 'public/data/landscape/terrain-collision.json', 'W9 terrain corridor collision manifest (folded into union)', 'project-original', 'estimated'],
  ['walkable-union', 'public/data/spatial/walkable-union.json', 'W31 combined walkable collider per chunk', 'project-original', 'estimated'],
  ['street-layout', 'public/data/street/street-layout.json', 'street portals / street zone design', 'MIT-project-original', 'designed'],
  ['street-c-mainline', 'public/data/street-c-mainline/manifest.json', 'W18 street C mainline (s 1723.7-1841.6)', 'project-original', 'designed'],
  ['city-street', 'public/data/city-street/manifest.json', 'W4 city street (s 292-650)', 'projective-original-design', 'designed'],
  ['world-v3', 'public/data/world.v3.json', 'pre-v4 route/cell contract mirror (attractions + cells)', 'project-original', 'estimated'],
]
const sources = sourceFiles.filter(([, p]) => fs.existsSync(path.join(ROOT, p))).map(([id, p, role, license, confidence]) => {
  const b = fs.readFileSync(path.join(ROOT, p))
  return { id, path: p, role, license, confidence, bytes: b.length, sha16: sha16(b) }
})

// ---- axis: 26 station nodes + route edges ---------------------------------------------------
const stations = world.attractions.slice().sort((a, b) => a.s - b.s).map((a) => {
  const c = union.chunks.find((x) => x.zone === 'full' && a.s >= x.s[0] && a.s < x.s[1]) || union.chunks.filter((x) => x.zone === 'full').slice(-1)[0]
  const sa = a.stationAnchor
  return {
    id: a.stationId, name: a.name, order: a.order, s: a.s, chapter: a.area,
    stationAnchor: [R(sa.x, 4), R(sa.y, 4), R(sa.z, 4)],
    anchor: [R(a.anchor.x, 4), R(a.anchor.y, 4), R(a.anchor.z, 4)],
    anchorYawDeg: a.anchor.yawDeg,
    bounds: { min: a.bounds.min.map((v) => R(v)), max: a.bounds.max.map((v) => R(v)) },
    chunkId: c.id, sourceRef: a.sourceRef || a.source || 'attractions.json', confidence: 'estimated',
  }
})
const edges = []
for (let i = 0; i < stations.length - 1; i++) {
  const a = stations[i], b = stations[i + 1]
  const rows = profile.arrays.s
  let n = 0; for (let k = 0; k < rows.length; k++) if (rows[k] >= a.s && rows[k] <= b.s) n++
  edges.push({ id: 'edge:' + a.id + '->' + b.id, from: a.id, to: b.id, sRange: [a.s, b.s], lengthM: R(b.s - a.s, 2), rows: n, surfaceKind: a.s > 7900 && b.s < 8920 ? 'stairs' : (a.s < 1900 ? 'stone-ramp-street' : 'stone-ramp'), bidirectional: true, sourceRef: 'full-profile' })
}
const stairWindows = (profile.stairSections || []).map((x) => ({ id: x.id, name: x.name, fromM: x.fromM, toM: x.toM, steps: x.steps, riseM: x.riseM }))

// ---- chunks: 80 cells, bounds + composition from the union manifest --------------------------
const unionChunks = union.chunks.map((c) => ({
  id: c.id, zone: c.zone, routeId: c.routeId, title: c.title, s: c.s,
  bounds: c.bounds, center: c.center,
  unionDoc: c.doc.url, unionSha16: c.doc.sha256, unionBytes: c.doc.bytes,
  proxies: c.proxies, triangles: c.triangles, semanticCounts: c.semanticCounts, familyCounts: c.familyCounts,
  stationIds: c.stationIds, portalIds: c.portalIds,
  surfaceKinds: [...new Set(Object.keys(c.familyCounts || {}).filter((k) => k === 'route:full' || k === 'route:street' || k === 'route:stairs').map(() => 'route-ground'))],
}))

// ---- surfaces: the walkable surface families that the union composes ------------------------
const surfaces = [
  { id: 'surface:route-ground', kind: 'route-ground', description: 'full-profile ramp (1 m rows, 3 lats, crossSectionDy) + street/stairs route ramps', chunks: unionChunks.filter((c) => c.familyCounts['route:full'] || c.familyCounts['route:street'] || c.familyCounts['route:stairs']).map((c) => c.id), sourceRef: 'full-profile / collision route docs', confidence: 'measured' },
  { id: 'surface:terrain-corridor', kind: 'terrain-corridor', description: 'W9 terrain corridor trimesh (30 m around centreline), triangle-partitioned by nearest-s', chunks: unionChunks.filter((c) => c.familyCounts.terrain).map((c) => c.id), sourceRef: 'landscape/terrain-collision + terrain-high', confidence: 'estimated' },
  { id: 'surface:landmark-ground', kind: 'landmark-ground-terrace', description: '25 station ground terraces + daimiao courtyard slab + exit connector', chunks: unionChunks.filter((c) => (c.familyCounts['landmark'] || c.familyCounts['landmark:daimiao'])).map((c) => c.id), sourceRef: 'landmarks/*/collision.json ground proxies', confidence: 'estimated' },
  { id: 'surface:landmark-shell', kind: 'landmark-structure', description: 'landmark structure shells (walls, columns, stairs, gate jambs) + courtyard boundary walls (physicalRoam keeps courtyard walls)', chunks: unionChunks.filter((c) => c.familyCounts.landmark).map((c) => c.id), sourceRef: 'landmarks/*/collision.json shell trimesh', confidence: 'estimated' },
  { id: 'surface:stairs', kind: 'stair-ramp', description: 'W23 6,249-step stair ramps (11 stairs chunks) + guardrails', chunks: unionChunks.filter((c) => c.zone === 'stairs').map((c) => c.id), sourceRef: 'full-profile stairSections / stairs-XX collision', confidence: 'measured' },
  { id: 'surface:street', kind: 'street', description: 'W4 city street (s 292-650), W18 street C mainline (s 1723.7-1841.6) and street-zone shops (s 1652.6-1897.5)', chunks: unionChunks.filter((c) => c.familyCounts.city || c.familyCounts.streetc || c.familyCounts['route:street']).map((c) => c.id), sourceRef: 'city-street + street-c-mainline + street collision', confidence: 'designed' },
]
for (const s of surfaces) s.chunkCount = s.chunks.length

// ---- placements: 26 landmark placements + aggregate street/tree/rail census -----------------
const placements = world.attractions.slice().sort((a, b) => a.s - b.s).map((a) => ({
  id: a.stationId, kind: 'landmark', name: a.name, s: a.s,
  anchor: [R(a.anchor.x, 4), R(a.anchor.y, 4), R(a.anchor.z, 4)],
  stationAnchor: [R(a.stationAnchor.x, 4), R(a.stationAnchor.y, 4), R(a.stationAnchor.z, 4)],
  bounds: { min: a.bounds.min.map((v) => R(v)), max: a.bounds.max.map((v) => R(v)) },
  collisionSource: a.collision?.url ?? null, collisionSha16: a.collision?.sha256 ?? null,
  visualLod0: a.lods?.lod0?.url ?? null, visualLod0Sha16: a.lods?.lod0?.sha256 ?? null,
  unionChunkIds: unionChunks.filter((c) => (c.familyCounts['landmark:' + a.stationId] || 0) > 0).map((c) => c.id),
  sourceRef: 'attractions.json', confidence: 'estimated', license: 'project-original',
}))

// ---- counts of non-landmark placement classes from union proxy kinds -------------------------
const kindCensus = {}
const kindByChunk = {}
for (const c of unionChunks) {
  const doc = readJson(path.join(DATA, c.unionDoc.replace(/^spatial\//, 'spatial/')))
  const kc = {}
  for (const p of doc.proxies) { const k = p.kind || 'unknown'; kc[k] = (kc[k] || 0) + 1 }
  kindByChunk[c.id] = kc
  for (const [k, v] of Object.entries(kc)) kindCensus[k] = (kindCensus[k] || 0) + v
}
const placementClasses = [
  { kind: 'landmark', count: placements.length, proxyKinds: ['landmark-ground-terrace', 'landmark-structure-trimesh'], provenance: 'attractions.json' },
  { kind: 'tree', count: (kindCensus['landmark-tree-trunk'] || 0) + (kindCensus.tree || 0), proxyKinds: ['landmark-tree-trunk', 'tree', 'planter'], provenance: 'landmark shell W8 trees + street-c tree boxes' },
  { kind: 'rail', count: (kindCensus.guardrail || 0), proxyKinds: ['guardrail'], provenance: 'stairs guardrails (B2 stairs-guardrail-design)' },
  { kind: 'street-furniture', count: ['bay', 'stall', 'post', 'bollard', 'step', 'lamp', 'stele'].reduce((n, k) => n + (kindCensus[k] || 0), 0), proxyKinds: ['bay', 'stall', 'post', 'bollard', 'step', 'lamp', 'stele'], provenance: 'city-street + street-c-mainline + street collision' },
]

// ---- portals: from the union manifest portalMasks + street portals --------------------------
const portals = union.portalMasks.map((m) => ({
  id: m.id, kind: m.kind, name: m.name || m.stationId || m.id, zone: m.zone, s: m.s, sRange: m.sRange,
  center: m.center.map((v) => R(v)), yawRad: R(m.yawRad, 4), clearWidthM: m.clearWidthM, clearHeightM: m.clearHeightM,
  passable: m.passable, stationId: m.stationId || null, portalId: m.portalId || null,
  mask: m.mask ? (m.mask.kind === 'guide-corridor' ? { kind: m.mask.kind, sRange: m.mask.sRange, lateralHalfM: m.mask.lateralHalfM, clearHeightM: m.mask.clearHeightM } : { kind: m.mask.kind, widthM: m.mask.widthM, heightM: m.mask.heightM, depthM: m.mask.depthM, baseY: m.mask.baseY }) : null,
  sourceRef: m.sourceRef, chunkIds: unionChunks.filter((c) => c.zone !== 'stairs' && m.sRange[1] >= c.s[0] - 1e-6 && m.sRange[0] <= c.s[1] + 1e-6 && (c.zone === 'street' || c.zone === 'full')).map((c) => c.id),
}))

// ---- views: arrival + hero (+ extras) straight from the attraction contract -----------------
const views = []
for (const a of world.attractions) {
  for (const v of a.views || []) views.push({ id: a.stationId + ':' + v.id, stationId: a.stationId, role: v.role || 'extra', name: v.name, position: v.position, lookAt: v.lookAt, fovDeg: v.fovDeg, source: v.source || 'attractions.json' })
}
const arrivalLandings = landings?.sites ? Object.fromEntries(Object.entries(landings.sites).map(([id, v]) => [id, { s: v.s, anchor: v.anchor, dAnchor: v.dAnchor ?? null, validated: v.validated ?? null }])) : {}

// ---- ambient: audio zones + time/weather anchors (references into existing systems) ---------
const ambient = {
  weather: { source: 'src/world/timeWeather.ts', anchor: 'taishan', note: 'single world, shared time-of-day/weather; no per-chunk ambient assets yet (W31 scope: graph slots only)' },
  audio: { source: 'world-src/audio/taishan-guide.json', stationAudioZones: Object.fromEntries(world.attractions.map((a) => [a.stationId, a.audioZoneId || null])), note: 'W31 attaches existing audioZoneId per station; no new audio authored' },
  elevationM: { min: Math.min(...stations.map((s) => s.stationAnchor[1])), max: Math.max(...stations.map((s) => s.stationAnchor[1])) },
}

// ---- gameplay: existing attraction gameplay node ids (no new content) ------------------------
const gameplay = world.attractions.map((a) => ({ stationId: a.stationId, s: a.s, gameplay: a.gameplay || null, regionId: a.gameplay?.regionId || null }))

const graph = {
  schemaVersion: 'world.v4.spatial-1',
  worldId: 'shuyou-taishan',
  title: '数游泰山 world v4 spatial graph (W31) — one world, one walkable union per chunk',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-spatial-graph.mjs (W31 task-148)',
  units: 'metres',
  crs: 'local x=east,y=up,z=south; metres',
  status: 'W31 candidate (not frozen until spatialAssembly PASS + app wiring window)',
  roots: {
    union: { schemaVersion: union.schemaVersion, manifest: 'public/data/spatial/walkable-union.json', contentHash: union.contentHash, sha16: sha16(fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'))) },
    fullProfile: { path: 'public/data/generated/full-profile.json', sha16: sha16(fs.readFileSync(path.join(DATA, 'generated/full-profile.json'))), bytes: fpMeta.size, lengthM: profile.lengthM, rows: profile.arrays.s.length, stairSections: profile.stairSections?.length ?? null },
    routes: Object.fromEntries(world.routes.map((r) => [r.id, { sMin: r.sMin, sMax: r.sMax, cells: r.cells.length, kind: r.kind }])),
  },
  sources,
  axis: {
    fullProfile: { path: 'public/data/generated/full-profile.json', lengthM: profile.lengthM, stepM: profile.stepM, rows: profile.arrays.s.length, lats: profile.lats, crossSectionDy: profile.crossSectionDy, stairSections: stairWindows },
    guides: Object.fromEntries(world.routes.map((r) => [r.id, r.guide])),
    stations,
    edges,
  },
  chunks: unionChunks,
  surfaces,
  placements: { landmarks: placements, classes: placementClasses, kindCensus, byChunk: kindByChunk },
  portals,
  views: { arrivalLandings, list: views },
  ambient,
  gameplay,
  provenance: {
    license: 'project-original / MIT-project-original per sourceRef; no external assets added by W31',
    confidence: 'measured=full-profile rows & W27 walk evidence; estimated=terrain/landmark collision proxies; designed=street furniture',
    policy: 'every spatial record points to a sourceRef or is derived from a hash-bound source listed in sources[]',
  },
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
const buf = Buffer.from(JSON.stringify(graph, null, 1))
fs.writeFileSync(OUT, buf)
fs.mkdirSync(path.dirname(REPORT), { recursive: true })
fs.writeFileSync(REPORT, JSON.stringify({ schemaVersion: 'pano-w31-spatial-graph-build-1', generatedAt: graph.generatedAt, path: 'world-src/spatial/spatial-graph.json', sha16: sha16(buf), bytes: buf.length, chunks: unionChunks.length, stations: stations.length, edges: edges.length, views: views.length, portals: portals.length, sources: sources.length, unionContentHash: union.contentHash }, null, 2) + '\n')
console.log('[spatial-graph] chunks', unionChunks.length, 'stations', stations.length, 'views', views.length, 'portals', portals.length, 'sha16', sha16(buf), 'bytes', buf.length, '→ world-src/spatial/spatial-graph.json')
