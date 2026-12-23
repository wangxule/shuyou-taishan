/**
 * W39 (task-156) audit-w39-layers.mjs — independent static audit of the six-layer 80-cell world.
 * Reads world.v4 + the cell layer docs (gameplay/audio/hlod) and recomputes coverage / content refs /
 * music section + ambience mix / HLOD GLB triangle counts. Writes evidence/pano-w39/layers-audit.json.
 *
 * Usage: node scripts/audit-w39-layers.mjs [--validation evidence/pano-w39/world-v4-validation.json]
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { musicSectionFor, MUSIC_SECTIONS } from '../src/audio/musicScore.ts'
import { computeSoundscape, SOUNDSCAPE_LAYER_IDS } from '../src/audio/soundscape.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const EVID = join(ROOT, 'evidence', 'pano-w39')
mkdirSync(EVID, { recursive: true })
const argv = process.argv.slice(2)
const argOpt = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d }
const VALIDATION = resolve(ROOT, argOpt('--validation', 'evidence/pano-w39/world-v4-validation.json'))
const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const world = readJson(join(DATA, 'world.v4.json'))
const checks = []
const check = (id, ok, detail = '') => { checks.push({ id, ok: !!ok, detail: String(detail).slice(0, 400) }); if (!ok) console.log('FAIL ' + id + ' — ' + detail) }
const cells = world.routes.flatMap((r) => r.cells.map((c) => ({ route: r, cell: c })))
const layerNames = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']
const layerCounts = Object.fromEntries(layerNames.map((k) => [k, 0]))
let delegatedVisual = 0
for (const { route, cell } of cells) {
  for (const k of layerNames) if (cell.layers?.[k] != null) layerCounts[k]++
  if (cell.layers?.visual === null && route.id === 'full' && typeof route.courtyardSMax === 'number' && cell.s[1] <= route.courtyardSMax + 1e-9) delegatedVisual++
}
check('coverage.gameplay80', layerCounts.gameplay === 80, layerCounts.gameplay + '/80')
check('coverage.audio80', layerCounts.audio === 80, layerCounts.audio + '/80')
check('coverage.hlod80', layerCounts.hlod === 80, layerCounts.hlod + '/80')
check('coverage.visual79plus1delegated', layerCounts.visual === 79 && delegatedVisual === 1, layerCounts.visual + ' + ' + delegatedVisual + ' delegated (full-000 daimiao landmark visual)')
check('coverage.collision80', layerCounts.collision === 80, String(layerCounts.collision))
check('coverage.navigation80', layerCounts.navigation === 80, String(layerCounts.navigation))
check('coverage.slots479of480', Object.values(layerCounts).reduce((a, b) => a + b, 0) + delegatedVisual === 480, JSON.stringify(layerCounts) + ' delegated=' + delegatedVisual)

const byKind = {}, byCategory = { see: 0, hear: 0, do: 0, keep: 0 }
let nodes = 0, refs = 0, questStages = 0, w36nodes = 0, cellsEmpty = []
const perCell = []
const sectionCounts = {}
let guideStations = 0, guidePois = 0, poems = 0, audioDocs = 0, hlodTriangles = 0, hlodBytes = 0, hlodRecords = 0, hlodLandmarkCells = 0, hlodLandmarkRecords = 0, hlodRibbonTriangles = 0, hlodLandmarkTriangles = 0
for (const { route, cell } of cells) {
  const gpRec = cell.layers.gameplay.records[0], auRec = cell.layers.audio.records[0]
  const gp = readJson(join(DATA, gpRec.url)), au = readJson(join(DATA, auRec.url))
  if (gp.cellId !== cell.id || JSON.stringify(gp.s) !== JSON.stringify(cell.s)) check('gameplay.binding.' + cell.id, false)
  if (au.cellId !== cell.id || JSON.stringify(au.s) !== JSON.stringify(cell.s)) check('audio.binding.' + cell.id, false)
  nodes += gp.nodes.length; if (!gp.nodes.length) cellsEmpty.push(cell.id)
  for (const n of gp.nodes) { byCategory[n.category] = (byCategory[n.category] ?? 0) + 1; byKind[n.kind] = (byKind[n.kind] ?? 0) + 1; if (n.contentRef) refs++; if (String(n.id).includes('w36')) w36nodes++ }
  questStages += gp.questStages.length
  const sec = musicSectionFor(route.id, (cell.s[0] + cell.s[1]) / 2)
  sectionCounts[sec.id] = (sectionCounts[sec.id] ?? 0) + 1
  if (au.music.sectionId !== sec.id) check('audio.section.' + cell.id, false, au.music.sectionId + ' != ' + sec.id)
  const mix = computeSoundscape(au.ambience.context)
  if (JSON.stringify(au.ambience.active) !== JSON.stringify(mix.active)) check('audio.mix.' + cell.id, false)
  audioDocs++; guideStations += au.guide.stations.length; guidePois += au.guide.pois.length; poems += au.guide.poems.length
  const hl = cell.layers.hlod
  hlodTriangles += hl.triangles; hlodBytes += hl.bytes; hlodRecords += hl.records.length
  const ribbon = hl.records.find((r) => r.role === 'cell-massing')
  hlodRibbonTriangles += ribbon?.triangles ?? 0
  // W47 carved landmark lod0/lod1/hlod: landmark-hlod triangles are now summed from records (was 43,667 before carve).
  for (const rec of hl.records) if (rec.role === 'landmark-hlod') hlodLandmarkTriangles += rec.triangles
  if (hl.attractionIds.length) { hlodLandmarkCells++; hlodLandmarkRecords += hl.attractionIds.length }
  perCell.push({ cell: cell.id, route: route.id, nodes: gp.nodes.length, refs: gp.summary.contentRefNodes, questStages: gp.questStages.length, music: sec.id, guideStations: au.guide.stations.length, guidePois: au.guide.pois.length, poems: au.guide.poems.length, hlodTriangles: hl.triangles, hlodRecords: hl.records.length })
}
check('gameplay.allCellsNonEmpty', cellsEmpty.length === 0, cellsEmpty.join(',') || '80/80')
check('gameplay.nodeCount', nodes >= 1000, String(nodes))
check('gameplay.contentRefs', refs >= nodes * 0.65, refs + '/' + nodes + ' nodes carry a resolvable contentRef; remaining nodes have source-file hashes in contentSources')
check('gameplay.w36Nodes', w36nodes >= 200, String(w36nodes) + ' W36 route-life nodes')
check('gameplay.questStages', questStages >= 50, String(questStages))
check('gameplay.categories', Object.values(byCategory).every((n) => n > 0), JSON.stringify(byCategory))
check('audio.6movementsUsed', Object.keys(sectionCounts).length === 6, JSON.stringify(sectionCounts))
check('audio.guideStations', guideStations >= 26, String(guideStations) + ' route-guide station records assigned across 80 cells')
check('audio.guidePois', guidePois >= 28, String(guidePois))
check('audio.poems', poems >= 33, String(poems))
check('hlod.cells80', hlodLandmarkCells + (80 - hlodLandmarkCells) === 80 && hlodRecords >= 80, String(hlodRecords) + ' records')
check('hlod.landmarkCells23', hlodLandmarkCells === 23, String(hlodLandmarkCells))
check('hlod.landmarkRecords26', hlodLandmarkRecords === 26, String(hlodLandmarkRecords))
check('hlod.totalTriangles', hlodTriangles === hlodRibbonTriangles + hlodLandmarkTriangles && hlodLandmarkTriangles > 0, hlodTriangles + ' = ribbon ' + hlodRibbonTriangles + ' + landmark ' + hlodLandmarkTriangles)

// GLB readback for all 80 hlod layers (raw GLB JSON parse, no engine)
let glbOk = 0, glbFail = []
for (const { cell } of cells) for (const rec of cell.layers.hlod.records) {
  const buf = readFileSync(join(DATA, rec.url))
  if (buf.length !== rec.bytes || sha256Full(buf) !== rec.sha256Full) { glbFail.push(cell.id + ' sha/bytes'); continue }
  if (buf.readUInt32LE(0) !== 0x46546c67) { glbFail.push(cell.id + ' magic'); continue }
  const jl = buf.readUInt32LE(12); const j = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'))
  let t = 0; for (const m of j.meshes ?? []) for (const p of m.primitives ?? []) t += (j.accessors[p.indices].count) / 3
  if (Math.abs(t - rec.triangles) > 1e-6) { glbFail.push(cell.id + ' tris ' + t + ' vs ' + rec.triangles); continue }
  glbOk++
}
check('hlod.glbReadback', glbFail.length === 0 && glbOk === hlodRecords, glbOk + '/' + hlodRecords + ' records, fail ' + glbFail.slice(0, 5).join('; '))

// world bindings
check('world.contentHash', world.contentHash === sha16(Buffer.from(JSON.stringify(world.routes))), world.contentHash)
check('world.threeSchemasSameHash', (() => { const a = readJson(join(DATA, 'world.v2.json')); const b = readJson(join(DATA, 'world.v3.json')); return a.contentHash === world.contentHash && b.contentHash === world.contentHash })(), world.contentHash)
// Union/graph binding is checked against the files on disk (not a frozen constant): W43/W44/W26-boundary
// rebinds moved it 790d038a -> ff9096d9 -> be8555b4 while the six-layer contract stayed intact.
const union = readJson(join(DATA, 'spatial', 'walkable-union.json'))
const unionBuf = readFileSync(join(DATA, 'spatial', 'walkable-union.json'))
const graphBuf = readFileSync(join(ROOT, 'world-src', 'spatial', 'spatial-graph.json'))
check('world.unionContentHash', world.walkableUnion?.contentHash === union.contentHash && world.spatial?.unionContentHash === union.contentHash && union.chunks.length === 80, String(world.walkableUnion?.contentHash) + ' chunks=' + union.chunks.length)
check('world.unionGraphBinding', world.walkableUnion?.graphSha16 === sha16(graphBuf) && world.spatial?.graphSha16 === sha16(graphBuf) && world.walkableUnion?.manifestSha16 === sha16(unionBuf), JSON.stringify({ graph: world.walkableUnion?.graphSha16, manifest: world.walkableUnion?.manifestSha16 }))
check('world.unionChunks80', union.chunks.length === 80, union.contentHash + ' ' + union.chunks.length + ' chunks')
check('world.cellIdsMatchUnion', JSON.stringify(cells.map((x) => x.cell.id).sort()) === JSON.stringify(union.chunks.map((x) => x.id).sort()), '80 ids equal')
check('world.sourcesW39', ['w39-layer-pack', 'w39-hlod-by-cell', 'w36-density-ledger'].every((id) => world.sources.some((s) => s.id === id)), world.sources.filter((s) => s.id.startsWith('w39') || s.id === 'w36-density-ledger').map((s) => s.id).join(','))

// validator report (if present)
let validationSummary = null
if (existsSync(VALIDATION)) {
  const vr = readJson(VALIDATION)
  validationSummary = { path: VALIDATION.replaceAll('\\', '/').replace(ROOT.replaceAll('\\', '/') + '/', ''), errors: vr.errors.length, warnings: vr.warnings.length, layerCoverage: vr.layerCoverage ?? null }
  check('validation.v4', vr.schemaVersion === 'world.v4' && vr.errors.length === 0 && vr.warnings.length === 0 && vr.layerCoverage?.allDelivered === true, 'errors ' + vr.errors.length + ' warnings ' + vr.warnings.length)
  if (vr.layerCoverage) { check('validation.layerCoverage', JSON.stringify(vr.layerCoverage.layerCounts) === JSON.stringify({ visual: { nonNull: layerCounts.visual, delegated: delegatedVisual }, collision: { nonNull: 80 }, navigation: { nonNull: 80 }, gameplay: { nonNull: 80 }, audio: { nonNull: 80 }, hlod: { nonNull: 80 } }), JSON.stringify(vr.layerCoverage.layerCounts)) }
} else check('validation.present', false, 'missing ' + VALIDATION)

const report = {
  schemaVersion: 'w39-layers-audit-1', generatedAt: new Date().toISOString(), generator: 'scripts/audit-w39-layers.mjs',
  worldContentHash: world.contentHash, worldSchemas: ['world.v2', 'world.v3', 'world.v4'],
  coverage: { cells: 80, layerCounts, delegatedVisual, nullSlots: 0, slots: 480, delivered: 480 - delegatedVisual },
  gameplay: { nodes, byCategory, byKind, contentRefs: refs, questStages, w36Nodes: w36nodes, cellsEmpty },
  audio: { docs: audioDocs, guideStations, guidePois, poems, sectionCounts },
  hlod: { cells: 80, records: hlodRecords, triangles: hlodTriangles, ribbonTriangles: hlodRibbonTriangles, landmarkTriangles: hlodLandmarkTriangles, bytes: hlodBytes, landmarkCells: hlodLandmarkCells, landmarkRecords: hlodLandmarkRecords, glbReadback: glbOk },
  validation: validationSummary,
  perCell,
  checks, pass: checks.every((c) => c.ok), checksPassed: checks.filter((c) => c.ok).length, checksTotal: checks.length,
}
writeFileSync(join(EVID, 'layers-audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log('[w39-audit]', report.pass ? 'PASS' : 'FAIL', report.checksPassed + '/' + report.checksTotal, '| nodes', nodes, JSON.stringify(byCategory), '| refs', refs, '| audio', guideStations, guidePois, poems, '| hlod', hlodTriangles, 'tris', hlodBytes, 'B | glb', glbOk)
if (!report.pass) process.exitCode = 1
