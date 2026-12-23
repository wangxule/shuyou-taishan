/**
 * W31 build-world-v4.mjs — project the spatial root + walkable union into world.v4 (and, with
 * --project, the world.v2/world.v3 runtime mirrors app.ts already loads).
 *
 * Every route cell's `layers.collision` becomes ONE collider-proxy-v1 record pointing at
 * public/data/spatial/union/<cell>.collider-proxy.json (the combined walkable union). contentHash
 * is recomputed over routes; world.v4 carries `walkableUnion` + `spatial` pointers so src/world
 * can activate union mode and suppress the superseded legacy collision documents.
 *
 * Usage: node scripts/build-world-v4.mjs [--project] [--report evidence/pano-w31/world-v4-build.json]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public', 'data')
const PROJECT = process.argv.includes('--project')
const REPORT = (() => { const i = process.argv.indexOf('--report'); return path.resolve(ROOT, i >= 0 ? process.argv[i + 1] : 'evidence/pano-w31/world-v4-build.json') })()
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

const w3 = readJson(path.join(DATA, 'world.v3.json'))
const union = readJson(path.join(DATA, 'spatial/walkable-union.json'))
const graphBuf = fs.readFileSync(path.join(ROOT, 'world-src/spatial/spatial-graph.json'))
const unionBuf = fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'))
const uById = new Map(union.chunks.map((c) => [c.id, c]))

// deep copy routes so world.v3 stays untouched until we write the projection
const routes = JSON.parse(JSON.stringify(w3.routes))
let changed = 0, portalLayers = 0, gateLayers = 0
for (const r of routes) {
  for (const cell of r.cells) {
    const uc = uById.get(cell.id)
    if (!uc) throw new Error('union has no chunk for cell ' + cell.id)
    const doc = readJson(path.join(DATA, uc.doc.url))
    const layer = {
      format: 'collider-proxy-v1',
      bytes: uc.doc.bytes,
      records: [{ schemaVersion: 'collider-proxy-v1', url: uc.doc.url, bytes: uc.doc.bytes, sha256: uc.doc.sha256, sha256Full: uc.doc.sha256Full }],
      proxies: uc.proxies,
      semanticCounts: uc.semanticCounts,
      portals: doc.portals.length,
      overlapM: r.streaming.groundOverlapM,
      union: { schemaVersion: union.schemaVersion, contentHash: union.contentHash, generator: union.generator, familyCounts: uc.familyCounts, portalMaskIds: uc.portalIds },
    }
    cell.layers = { ...cell.layers, collision: layer }
    cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
    cell.stats = { ...(cell.stats || {}), colliderBodies: uc.proxies, colliderProxies: uc.proxies, collisionBytes: uc.doc.bytes }
    changed++
    portalLayers += doc.portals.length
    gateLayers += (uc.portalIds || []).filter((id) => id.startsWith('gate:')).length
  }
  r.collisionUnion = { schemaVersion: union.schemaVersion, contentHash: union.contentHash, chunks: r.cells.length }
}
// ---- W44 shoulder visual records (cell.layers.visual.records ← spatial/shoulder GLB) --------------
const shoulderManifestPath = path.join(DATA, 'spatial/shoulder/w44-shoulder-manifest.json')
const shoulderMan = fs.existsSync(shoulderManifestPath) ? readJson(shoulderManifestPath) : null
let shoulderRecords = 0
{
  // Iterate ALL cells (not only manifest chunks): W37-protected chunks (6) had a road-shoulder record in
  // earlier builds but are absent from the 59-chunk manifest → strip the stale record so world records == manifest.
  const manById = new Map((shoulderMan?.chunks || []).map((c) => [c.id, c]))
  for (const r of routes) for (const cell of r.cells) {
    const vis = cell.layers?.visual; if (!vis?.records) continue
    const prev = vis.records.filter((x) => x.role === 'road-shoulder')
    const srec = manById.get(cell.id)
    if (!prev.length && !srec) continue
    if (prev.length) {
      vis.records = vis.records.filter((x) => x.role !== 'road-shoulder')
      const pb = prev.reduce((s, x) => s + (x.bytes || 0), 0), pt = prev.reduce((s, x) => s + (x.triangles || 0), 0)
      vis.bytes = (vis.bytes || 0) - pb; vis.triangles = (vis.triangles || 0) - pt
      cell.stats = { ...(cell.stats || {}), visualBytes: (cell.stats?.visualBytes || 0) - pb, triangles: (cell.stats?.triangles || 0) - pt }
    }
    if (srec) {
      vis.records.push({ schemaVersion: 'gltf2', triangles: srec.triangles, artSet: 'w44-shoulder', materials: ['w44_shoulder_mossy_rock'], url: srec.url, bytes: srec.bytes, sha256: srec.sha256, rowFrom: 0, rowTo: Math.max(0, (srec.rows || 1) - 1), sFrom: srec.sFrom, sTo: srec.sTo, steps: 0, role: 'road-shoulder' })
      vis.bytes = (vis.bytes || 0) + srec.bytes
      vis.triangles = (vis.triangles || 0) + srec.triangles
      vis.materials = [...new Set([...(vis.materials || []), 'w44_shoulder_mossy_rock'])]
      cell.stats = { ...(cell.stats || {}), visualBytes: (cell.stats?.visualBytes || 0) + srec.bytes, triangles: (cell.stats?.triangles || 0) + srec.triangles }
      shoulderRecords++
    } else {
      vis.materials = (vis.materials || []).filter((m) => m !== 'w44_shoulder_mossy_rock')
    }
    cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
  }
}
const contentHash = sha16(Buffer.from(JSON.stringify(routes)))
const chunkIds = union.chunks.map((c) => c.id)

const w4 = { ...w3 }
w4.schemaVersion = 'world.v4'
w4.generatedAt = new Date().toISOString()
w4.generatedBy = 'scripts/build-world-v4.mjs (W31 task-148) + world-src/spatial/spatial-graph.json'
w4.contentHash = contentHash
w4.routes = routes
w4.walkableUnion = {
  active: true,
  schemaVersion: union.schemaVersion,
  manifest: 'spatial/walkable-union.json',
  manifestSha16: sha16(unionBuf),
  contentHash: union.contentHash,
  graph: 'world-src/spatial/spatial-graph.json',
  graphSha16: sha16(graphBuf),
  chunkCount: union.chunks.length,
  chunkIds,
  policy: 'one combined walkable collider per cell; legacy terrain/landmark/city-street/street-C collision documents are superseded and suppressed by src/world/walkableUnion.ts',
}
w4.w44Shoulder = shoulderMan ? { schemaVersion: 'pano-w44-shoulder-1', manifest: 'spatial/shoulder/w44-shoulder-manifest.json', chunks: shoulderMan.chunks.length, triangles: shoulderMan.totals.triangles, edgeLat: shoulderMan.edgeLat } : undefined
w4.spatial = {
  schemaVersion: 'world.v4.spatial-1',
  graph: 'world-src/spatial/spatial-graph.json',
  graphSha16: sha16(graphBuf),
  unionManifest: 'spatial/walkable-union.json',
  unionContentHash: union.contentHash,
  chunks: union.chunks.length,
  portalMasks: union.portalMasks.length,
  gates: union.portalMasks.filter((m) => m.kind === 'gate-corridor-mask').length,
  onroutePortals: union.portalMasks.filter((m) => m.kind === 'onroute-portal').length,
  streetPortals: union.portalMasks.filter((m) => m.kind === 'street-portal').length,
}
w4.sources = [...(w4.sources || []).filter((s) => s.id !== 'walkable-union' && s.id !== 'spatial-graph'),
  { id: 'walkable-union', path: 'public/data/spatial/walkable-union.json', role: 'W31 combined walkable collider manifest (80 chunks)', license: 'project-original', confidence: 'estimated', bytes: unionBuf.length, sha256: sha16(unionBuf) },
  { id: 'spatial-graph', path: 'world-src/spatial/spatial-graph.json', role: 'W31 world v4 spatial root graph', license: 'project-original', confidence: 'estimated', bytes: graphBuf.length, sha256: sha16(graphBuf) },
  ...(shoulderMan ? [{ id: 'w44-shoulder', path: 'public/data/spatial/shoulder/w44-shoulder-manifest.json', role: 'W44 road-shoulder visual manifest (65 full chunks)', license: 'project-original', confidence: 'derived', bytes: fs.statSync(shoulderManifestPath).size, sha256: sha16(fs.readFileSync(shoulderManifestPath)) }] : []),
]
const w4Buf = Buffer.from(JSON.stringify(w4, null, 1) + '\n')
fs.writeFileSync(path.join(DATA, 'world.v4.json'), w4Buf)

const report = {
  schemaVersion: 'pano-w31-world-v4-build-1',
  generatedAt: w4.generatedAt,
  projected: PROJECT,
  contentHash,
  worldV4Sha16: sha16(w4Buf),
  worldV4Bytes: w4Buf.length,
  unionContentHash: union.contentHash,
  spatialGraphSha16: sha16(graphBuf),
  cellsChanged: changed,
  portalLayerRecords: portalLayers,
  gateMaskLayers: gateLayers,
  shoulderVisualRecords: shoulderRecords,
  before: { worldV2ContentHash: w3.contentHash, worldV3ContentHash: w3.contentHash },
}

if (PROJECT) {
  const bk = path.join(ROOT, '.tmp/pano-w31/backup-before-v4')
  fs.mkdirSync(bk, { recursive: true })
  for (const f of ['world.v2.json', 'world.v3.json']) if (!fs.existsSync(path.join(bk, f))) fs.copyFileSync(path.join(DATA, f), path.join(bk, f))
  const w2 = { ...w3, schemaVersion: 'world.v2', generatedAt: w4.generatedAt, generatedBy: w4.generatedBy, contentHash, routes }
  delete w2.attractions; delete w2.attractionsHash; delete w2.panorama
  w2.walkableUnion = w4.walkableUnion; w2.spatial = w4.spatial; w2.w44Shoulder = w4.w44Shoulder
  w2.sources = [...(w2.sources || []).filter((s) => s.id !== 'walkable-union' && s.id !== 'spatial-graph'), ...w4.sources.slice(-2)]
  const w3m = { ...w4, schemaVersion: 'world.v3' }
  fs.writeFileSync(path.join(DATA, 'world.v2.json'), JSON.stringify(w2, null, 1) + '\n')
  fs.writeFileSync(path.join(DATA, 'world.v3.json'), JSON.stringify(w3m, null, 1) + '\n')
  report.projected = true
  report.worldV2Sha16 = sha16(fs.readFileSync(path.join(DATA, 'world.v2.json')))
  report.worldV3Sha16 = sha16(fs.readFileSync(path.join(DATA, 'world.v3.json')))
  const ps = readJson(path.join(ROOT, 'world-src/route-stations.json'))
  if (ps.snapshot) console.log('[world-v4] NOTE route-stations.snapshot still references old contentHash; rebind derived as follow-up')
}

fs.mkdirSync(path.dirname(REPORT), { recursive: true })
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log('[world-v4] contentHash', contentHash, 'v4sha16', report.worldV4Sha16, 'cells', changed, 'projected', PROJECT, '→ public/data/world.v4.json')