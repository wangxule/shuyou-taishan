/**
 * W39 (task-156) build-w39-hlod.mjs — per-cell HLOD massing proxies for all 80 cells.
 *
 * Two real parts per cell:
 *   1) public/data/hlod/cells/<cellId>.hlod.glb — a coarse route-corridor massing ribbon
 *      sampled from the cell's own guide (full-profile for full, corridor profile for stairs,
 *      street lane for street). Flat-shaded vertex colours, doubleSided, no textures.
 *   2) for the 23 full cells that carry a station: the existing ready landmark HLOD GLB(s)
 *      (public/data/landmarks/<id>/hlod.glb) are added as landmark-hlod records (not copied).
 *
 * Outputs: public/data/hlod/cells/*.hlod.glb, world-src/layers/w39-hlod.by-cell.json,
 *          evidence/pano-w39/hlod-build.json. Does NOT modify world.v4/v2/v3 (build-w39-layers --apply does).
 *
 * Usage: node scripts/build-w39-hlod.mjs
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const HDIR = join(DATA, 'hlod', 'cells')
const LAYERS = join(ROOT, 'world-src', 'layers')
const EVID = join(ROOT, 'evidence', 'pano-w39')
mkdirSync(HDIR, { recursive: true }); mkdirSync(LAYERS, { recursive: true }); mkdirSync(EVID, { recursive: true })

const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r4 = (n) => Math.round(n * 10000) / 10000
const r3 = (n) => Math.round(n * 1000) / 1000

const world = readJson(join(DATA, 'world.v4.json'))
const sg = readJson(join(ROOT, 'world-src', 'spatial', 'spatial-graph.json'))
const sgChunks = new Map(sg.chunks.map((c) => [c.id, c]))
const attrByStation = new Map()
for (const a of world.attractions ?? []) attrByStation.set(a.stationId ?? a.id, a)

// ---- guide series per route: s, x, y, z, tx, tz -----------------------------
const seriesCache = new Map()
function guideSeries(route) {
  if (seriesCache.has(route.id)) return seriesCache.get(route.id)
  const g = readJson(join(DATA, route.guide.url))
  let s, x, y, z, tx, tz
  if (Array.isArray(g.lane?.points)) {
    const pts = g.lane.points
    s = pts.map((p) => p[0]); x = pts.map((p) => p[1]); y = pts.map((p) => p[2]); z = pts.map((p) => p[3]); tx = pts.map((p) => p[4]); tz = pts.map((p) => p[5])
  } else {
    const a = g.arrays
    s = a.s; x = a.x; y = a.y; z = a.z; tx = a.tx; tz = a.tz
  }
  const out = { s, x, y, z, tx, tz, n: s.length }
  seriesCache.set(route.id, out)
  return out
}
function lowerBound(arr, v) { let lo = 0, hi = arr.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m } return lo }
function sampleAt(series, s) {
  const i = lowerBound(series.s, s)
  let j = i + 1 < series.n ? i + 1 : i
  // pick nearer of i/j by s
  if (j !== i && Math.abs(series.s[j] - s) < Math.abs(series.s[i] - s)) { /* j nearer */ } else j = i
  const k = j
  let ttx = series.tx[k], ttz = series.tz[k]
  const tl = Math.hypot(ttx, ttz) || 1
  return { s: series.s[k], x: series.x[k], y: series.y[k], z: series.z[k], tx: ttx / tl, tz: ttz / tl }
}

// ---- ribbon geometry: top strip + two side skirts (flat shaded, vertex colours) ----
const PALETTE = {
  full: { top: [0.56, 0.52, 0.44], side: [0.36, 0.32, 0.26] },
  stairs: { top: [0.6, 0.56, 0.48], side: [0.38, 0.34, 0.28] },
  street: { top: [0.47, 0.43, 0.38], side: [0.3, 0.27, 0.23] },
}
function buildRibbon(cell, route) {
  const series = guideSeries(route)
  const s0 = cell.s[0], s1 = cell.s[1]
  const span = s1 - s0
  const n = Math.max(2, Math.min(24, Math.ceil(span / (route.id === 'stairs' ? 4 : 10))))
  const halfW = route.id === 'stairs' ? 4.6 : route.id === 'street' ? 5.0 : 5.4
  const depth = route.id === 'stairs' ? 1.8 : 1.4
  const topOff = 0.08
  const pal = PALETTE[route.id] ?? PALETTE.full
  const stations = []
  for (let i = 0; i <= n; i++) {
    const s = i === n ? s1 - 1e-6 : s0 + (span * i) / n
    const p = sampleAt(series, Math.max(s, s0))
    const px = -p.tz, pz = p.tx // left perpendicular in xz
    stations.push({
      s: p.s,
      tl: [p.x + px * halfW, p.y + topOff, p.z + pz * halfW],
      tr: [p.x - px * halfW, p.y + topOff, p.z - pz * halfW],
      bl: [p.x + px * halfW, p.y + topOff - depth, p.z + pz * halfW],
      br: [p.x - px * halfW, p.y + topOff - depth, p.z - pz * halfW],
    })
  }
  const P = [], N = [], C = [], I = []
  const addTri = (a, b, c, color, wantUp) => {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    if (wantUp && ny < 0) { [b, c] = [c, b]; ux = b[0] - a[0]; uy = b[1] - a[1]; uz = b[2] - a[2]; vx = c[0] - a[0]; vy = c[1] - a[1]; vz = c[2] - a[2]; nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(color[0], color[1], color[2], 1); I.push(I.length) }
  }
  for (let i = 0; i < n; i++) {
    const a = stations[i], b = stations[i + 1]
    addTri(a.tl, a.tr, b.tl, pal.top, true); addTri(a.tr, b.tr, b.tl, pal.top, true)
    addTri(a.tl, b.tl, b.bl, pal.side, false); addTri(a.tl, b.bl, a.bl, pal.side, false)
    addTri(a.tr, a.br, b.br, pal.side, false); addTri(a.tr, b.br, b.tr, pal.side, false)
  }
  return { P, N, C, I, n, halfW, depth, samplingM: r3(span / n), stations: stations.length }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
async function writeRibbonGlb(cell, geom, outPath) {
  const d = new Document()
  const buf = d.createBuffer()
  const posAcc = d.createAccessor().setType('VEC3').setBuffer(buf).setArray(new Float32Array(geom.P))
  const norAcc = d.createAccessor().setType('VEC3').setBuffer(buf).setArray(new Float32Array(geom.N))
  const colAcc = d.createAccessor().setType('VEC4').setBuffer(buf).setArray(new Float32Array(geom.C))
  const idxAcc = d.createAccessor().setType('SCALAR').setBuffer(buf).setArray(new Uint32Array(geom.I))
  const matName = 'HLOD_' + cell.id + '_RB'
  const mat = d.createMaterial(matName).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.95).setDoubleSided(true)
  const prim = d.createPrimitive().setAttribute('POSITION', posAcc).setAttribute('NORMAL', norAcc).setAttribute('COLOR_0', colAcc).setIndices(idxAcc).setMaterial(mat)
  const mesh = d.createMesh(matName).addPrimitive(prim)
  d.createScene('HLOD_' + cell.id).addChild(d.createNode(matName).setMesh(mesh))
  const bin = await io.writeBinary(d)
  writeFileSync(outPath, bin)
  return Buffer.from(bin)
}

async function main() {
  const byCell = {}
  const report = { schemaVersion: 'w39-hlod-build-1', generatedAt: new Date().toISOString(), baseWorldContentHash: world.contentHash, method: 'coarse route-corridor ribbon (guide sampled) + existing landmark hlod.glb records', cells: 0, routeTotals: {}, totals: { bytes: 0, triangles: 0, ribbonTriangles: 0, landmarkTriangles: 0 }, warnings: [] }
  for (const route of world.routes) {
    let rt = report.routeTotals[route.id] = { cells: 0, bytes: 0, triangles: 0 }
    for (const cell of route.cells) {
      const geom = buildRibbon(cell, route)
      const outPath = join(HDIR, cell.id + '.hlod.glb')
      const buf = await writeRibbonGlb(cell, geom, outPath)
      // readback with gltf-transform: triangle count + semantics
      const rb = await io.read(outPath); let rbTris = 0, rbVerts = 0, rbSem = []
      for (const m of rb.getRoot().listMeshes()) for (const p of m.listPrimitives()) { rbTris += p.getIndices().getCount() / 3; rbVerts += p.getAttribute('POSITION').getCount(); rbSem = p.listSemantics() }
      const expectedTris = geom.I.length / 3
      if (rbTris !== expectedTris) throw new Error('hlod readback triangle mismatch for ' + cell.id + ': ' + rbTris + ' vs ' + expectedTris)
      const triCount = rbTris
      const recs = [{
        schemaVersion: 'hlod-cell-massing-v1', role: 'cell-massing', url: 'hlod/cells/' + cell.id + '.hlod.glb',
        bytes: buf.length, sha256: sha16(buf), sha256Full: sha256Full(buf), triangles: triCount, vertices: rbVerts,
        samplingM: geom.samplingM, halfWidthM: geom.halfW, skirtDepthM: geom.depth, colors: true, textures: 0,
        source: 'guide centerline sampled at ' + geom.samplingM + ' m; vertex-colour ribbon (' + geom.n + ' segments)',
      }]
      const sc = sgChunks.get(cell.id)
      const attractionIds = []
      for (const stationId of sc?.stationIds ?? []) {
        const a = attrByStation.get(stationId); if (!a) { report.warnings.push(cell.id + ': no attraction for station ' + stationId); continue }
        const h = a.lods?.hlod
        if (!h || h.state !== 'ready' || !h.url) { report.warnings.push(cell.id + ': attraction ' + a.id + ' hlod not ready; only ribbon'); continue }
        const hPath = join(DATA, h.url)
        if (!existsSync(hPath)) { report.warnings.push(cell.id + ': missing landmark hlod ' + h.url); continue }
        const hb = readFileSync(hPath)
        if (hb.length !== h.bytes || sha256Full(hb) !== h.sha256Full) throw new Error('landmark hlod sha/bytes mismatch ' + h.url)
        attractionIds.push(a.id)
        recs.push({ schemaVersion: 'gltf2', role: 'landmark-hlod', attractionId: a.id, stationId, url: h.url, bytes: h.bytes, sha256: h.sha256, sha256Full: h.sha256Full, triangles: h.triangles, cellM: h.cellM, clusters: h.clusters, vertexColors: true, textures: 0 })
      }
      const totalBytes = recs.reduce((s, r) => s + r.bytes, 0)
      const totalTris = recs.reduce((s, r) => s + (r.triangles ?? 0), 0)
      const layer = {
        format: 'hlod-glb-set-v1', schemaVersion: 'cell-hlod-v1', strategy: 'coarse-route-ribbon-v1+landmark-hlod',
        bytes: totalBytes, triangles: totalTris, records: recs, attractionIds,
        budget: { hlodTrianglesMax: 12000, note: 'cell HLOD is a far-distance massing proxy: ribbon + ready landmark HLODs only; never a replacement for near-field visual/LOD0-1' },
        note: 'Loaded by the W39 hlod streamer loader (hidden by default; optional far-view massing; never gates).',
      }
      byCell[cell.id] = layer
      rt.cells++; rt.bytes += totalBytes; rt.triangles += totalTris
      report.cells++; report.totals.bytes += totalBytes; report.totals.triangles += totalTris
      report.totals.ribbonTriangles += triCount; report.totals.landmarkTriangles += totalTris - triCount
    }
  }
  const doc = { schemaVersion: 'w39-hlod-by-cell-1', generatedAt: report.generatedAt, generator: 'scripts/build-w39-hlod.mjs', baseWorldContentHash: world.contentHash, cellCount: world.routes.reduce((n, r) => n + r.cells.length, 0), cells: byCell }
  writeFileSync(join(LAYERS, 'w39-hlod.by-cell.json'), JSON.stringify(doc, null, 2) + '\n')
  report.hlodByCellSha16 = sha16(readFileSync(join(LAYERS, 'w39-hlod.by-cell.json')))
  report.cellCount = Object.keys(byCell).length
  report.landmarkHlodCells = Object.values(byCell).filter((l) => l.attractionIds.length).length
  report.landmarkHlodRecords = Object.values(byCell).reduce((n, l) => n + l.attractionIds.length, 0)
  writeFileSync(join(EVID, 'hlod-build.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('[w39-hlod] cells', report.cellCount, 'bytes', report.totals.bytes, 'tris', report.totals.triangles, 'ribbonTris', report.totals.ribbonTriangles, 'landmarkTris', report.totals.landmarkTriangles, 'landmarkCells', report.landmarkHlodCells, 'warnings', report.warnings.length)
  for (const w of report.warnings.slice(0, 10)) console.log('  WARN', w)
}
main().catch((e) => { console.error(e); process.exit(1) })
