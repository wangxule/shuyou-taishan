#!/usr/bin/env node
/**
 * W44 (task-161) — road-shoulder fusion: from the widened 13-column collision deck edge (±6.5 m,
 * y = row.y - 0.807) build a smooth shoulder band down/up to the terrain top, for both sides of
 * every full-route chunk. Adds a `road-shoulder` ground trimesh to each union chunk doc and a
 * matching GLB under public/data/spatial/shoulder/ (wired into cell.layers.visual.records by
 * build-world-v4). The band is 4 columns per side (edge + 2 blended + outer landing on terrain),
 * smoothstepped in height, so there is no void / no vertical cliff at the deck edge.
 *
 * NOTE: run AFTER build-walkable-union.mjs (wide ramp) and BEFORE build-spatial-graph / build-world-v4.
 * Usage: node scripts/build-w44-shoulder.mjs [--write]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { GroundSampler, ProfileIndex } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const UNION_DIR = path.join(DATA, 'spatial/union')
const OUT_DIR = path.join(DATA, 'spatial/shoulder')
const MANIFEST = path.join(OUT_DIR, 'w44-shoulder-manifest.json')
const EV = path.join(ROOT, 'evidence/pano-w44/shoulder-build.json')
const WRITE = process.argv.includes('--write')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const R3 = (v) => Math.round(v * 1000) / 1000
const smooth = (t) => t * t * (3 - 2 * t)

const unionPath = path.join(DATA, 'spatial/walkable-union.json')
const union = readJson(unionPath)
const PROFILE_A = readJson(path.join(DATA, 'generated/full-profile.json')).arrays
const AXIS = new ProfileIndex(PROFILE_A)
const unionBufBefore = fs.readFileSync(unionPath)
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const EDGE_LAT = 6.5
const COLUMN_T = [0, 1 / 3, 2 / 3, 1]
const SEA_LAT = [7.0, 7.5, 8.0, 9.0, 10.0, 11.0, 12.0, 14.0, 16.0, 18.0, 20.0, 24.0]
const GOOD_DIFF = 0.9
if (WRITE) fs.mkdirSync(OUT_DIR, { recursive: true })
const IO = new NodeIO()
try { IO.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* ignore */ }

async function makeGlb(vertices, indices, name) {
  const doc = new Document()
  const buf = doc.createBuffer()
  const pos = new Float32Array(vertices.length * 3)
  for (let i = 0; i < vertices.length; i++) { pos[i * 3] = vertices[i][0]; pos[i * 3 + 1] = vertices[i][1]; pos[i * 3 + 2] = vertices[i][2] }
  // per-vertex normals
  const nrm = new Float32Array(vertices.length * 3)
  for (let t = 0; t < indices.length; t += 3) {
    const a = vertices[indices[t]], b = vertices[indices[t + 1]], c = vertices[indices[t + 2]]
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    for (const k of [indices[t], indices[t + 1], indices[t + 2]]) { nrm[k * 3] += nx; nrm[k * 3 + 1] += ny; nrm[k * 3 + 2] += nz }
  }
  for (let i = 0; i < vertices.length; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l }
  const pa = doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf)
  const na = doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(buf)
  const ia = doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buf)
  const mat = doc.createMaterial('w44_shoulder_mossy_rock').setBaseColorFactor([0.36, 0.35, 0.28, 1]).setRoughnessFactor(0.96).setMetallicFactor(0)
  const prim = doc.createPrimitive().setAttribute('POSITION', pa).setAttribute('NORMAL', na).setIndices(ia).setMaterial(mat)
  const mesh = doc.createMesh(name).addPrimitive(prim)
  doc.createScene('w44-shoulder').addChild(doc.createNode(name).setMesh(mesh))
  const tmp = path.join(OUT_DIR, name + '.tmp.glb')
  await IO.write(tmp, doc)
  const b = fs.readFileSync(tmp); fs.unlinkSync(tmp)
  return b
}

const report = { schemaVersion: 'pano-w44-shoulder-build-1', task: 'task-161', generatedAt: new Date().toISOString(), write: WRITE, edgeLat: EDGE_LAT, columns: COLUMN_T, seaLat: SEA_LAT, goodDiff: GOOD_DIFF, chunks: {}, totals: {} }
const manifestChunks = []
let totalVerts = 0, totalTris = 0, totalBytes = 0, totalRows = 0, gapRows = 0, worstSlope = 0, hist = {}
function bucket(d){ const a=Math.abs(d); return a<=0.25?'<=0.25':a<=0.5?'<=0.5':a<=0.9?'<=0.9':a<=1.5?'<=1.5':a<=2.5?'<=2.5':a<=4?'<=4':'>4' }
const newDocs = new Map()

for (const c of fullChunks) {
  const docPath = path.join(DATA, union.chunks.find((x) => x.id === c.id).doc.url)
  const doc = readJson(docPath)
  const rg = doc.proxies.find((p) => p.kind === 'route-ground')
  // W43/W44 follow-up: W37 interior-footprint carve turns the 13-col ramp into a trimesh in 6 chunks,
  // but keeps rows/lats/dys metadata → the shoulder build still uses the same edge polyline.
  if (!rg || !rg.shape || !rg.shape.rows) continue // full-000 courtyard cut has no route-ground ramp
  if (rg.shape.type === 'ramp' && rg.shape.lats.length < 13) continue // W37 interior-protected chunk: pre-W44 3-col ramp, no shoulder
  const rows = rg.shape.rows; const dys = rg.shape.dys
  if (!Array.isArray(rows.s) || rows.s.length < 2) continue
  const dyEdge = dys[dys.length - 1] // -0.807 at ±6.5
  const gs = new GroundSampler(doc.proxies)
  const colCount = COLUMN_T.length
  const verts = []; const idx = []
  let rowOk = 0, rowGap = 0, sumAbs = 0, sumDiff = 0
  // per side build a strip: for each row a run of colCount verts, connected to the previous row when both exist
  for (const side of [-1, 1]) {
    let prevStart = -1
    for (let i = 0; i < rows.s.length; i++) {
      const nx = -rows.tz[i], nz = rows.tx[i]
      const ex = rows.x[i] + nx * side * EDGE_LAT, ez = rows.z[i] + nz * side * EDGE_LAT
      const yEdge = rows.y[i] + dyEdge
      // find a landing on the existing ground outside the deck edge (first acceptable, else closest)
      // Landing policy v2: accept the first lateral with gentle slope (<=0.55 ≈ 29°), else the gentlest
      // candidate within 12 m, else (cliff) the gentlest candidate out to 24 m; no candidate -> gap.
      const cands = []
      for (const lat of SEA_LAT) {
        // corridor guard: reject a landing whose band would cut into ANOTHER stretch of the route (hairpins)
        let intrudes = false
        for (const tt of [0.34, 0.67, 1]) { const ll = EDGE_LAT + (lat - EDGE_LAT) * tt; const nn = AXIS.nearest(rows.x[i] + nx * side * ll, rows.z[i] + nz * side * ll); if (nn.d < 4.5 && Math.abs(nn.s - rows.s[i]) > 4) { intrudes = true; break } }
        if (intrudes) continue
        const h = gs.ray(rows.x[i] + nx * side * lat, rows.z[i] + nz * side * lat, rows.y[i] + 4, rows.y[i] - 15)
        if (!h) continue
        const diff = h.y - yEdge; const slope = Math.abs(diff) / (lat - EDGE_LAT)
        cands.push({ lat, y: h.y, diff, score: Math.abs(diff), slope })
      }
      let pick = cands.find((c) => c.slope <= 0.55 && Math.abs(c.diff) <= 3)
      if (!pick) pick = cands.filter((c) => c.lat <= 12).sort((a, b) => a.slope - b.slope)[0] || cands.sort((a, b) => a.slope - b.slope)[0] || null
      if (!pick) { rowGap++; prevStart = -1; continue }
      const span = pick.lat - EDGE_LAT
      const slope = Math.abs(pick.diff) / span
      if (slope > worstSlope) worstSlope = slope
      hist[bucket(pick.diff)] = (hist[bucket(pick.diff)] || 0) + 1
      sumAbs += Math.abs(pick.diff); sumDiff += pick.diff
      const start = verts.length
      for (const t of COLUMN_T) {
        const lat = EDGE_LAT + span * t
        const x = rows.x[i] + nx * side * lat, z = rows.z[i] + nz * side * lat
        const y = yEdge + (pick.y - yEdge) * smooth(t)
        verts.push([R3(x), R3(y), R3(z)])
      }
      if (prevStart >= 0) {
        for (let k = 0; k < colCount - 1; k++) {
          const a = prevStart + k, b = prevStart + k + 1, d = start + k, e = start + k + 1
          // winding: normals up for both sides regardless of sign (swap if needed below by normal check)
          idx.push(a, d, b, b, d, e)
        }
      }
      prevStart = start
      rowOk++
    }
  }
  if (!verts.length) { console.log('[w44] no shoulder for', c.id, 'gaps', rowGap); continue }
  // fix winding: compute area-weighted normal sign; we want upward normals
  let ny = 0; for (let t = 0; t < idx.length; t += 3) { const a = verts[idx[t]], b = verts[idx[t + 1]], cc = verts[idx[t + 2]]; ny += (b[0] - a[0]) * (cc[2] - a[2]) - (b[2] - a[2]) * (cc[0] - a[0]) }
  // (2*area's y component sign check): cross((b-a),(c-a)).y = (b.z-a.z)(c.x-a.x) - (b.x-a.x)(c.z-a.z)
  let crossY = 0; for (let t = 0; t < idx.length; t += 3) { const a = verts[idx[t]], b = verts[idx[t + 1]], cc = verts[idx[t + 2]]; crossY += (b[2] - a[2]) * (cc[0] - a[0]) - (b[0] - a[0]) * (cc[2] - a[2]) }
  if (crossY < 0) for (let t = 0; t < idx.length; t += 3) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp }
  const tris = idx.length / 3
  const triIndices = []; for (let t = 0; t < idx.length; t += 3) triIndices.push([idx[t], idx[t + 1], idx[t + 2]])
  const glbName = 'w44-shoulder-' + c.id
  const glb = WRITE ? await makeGlb(verts, idx, glbName) : Buffer.from([])
  const glbUrl = 'spatial/shoulder/' + glbName + '.glb'
  if (WRITE) fs.writeFileSync(path.join(DATA, glbUrl), glb)
  const gh = sha256(glb)
  const proxy = { id: 'w44:shoulder:' + c.id, kind: 'road-shoulder', semantic: 'ground', layer: 1, mask: 3840, shape: { type: 'trimesh', vertices: verts, indices: triIndices }, sourceRef: { sourceId: 'pano-w44-shoulder', confidence: 'derived', license: 'project-original', note: 'W44 shoulder band: 13-col deck edge ±6.5 m (y=row−0.807) smoothstepped to terrain top; 4 columns per side' } }
  doc.proxies.push(proxy)
  doc.triangles = (doc.triangles || 0) + tris
  const fc = doc.familyCounts || (doc.familyCounts = {})
  fc['road-shoulder'] = (fc['road-shoulder'] || 0) + 1
  doc.notes = [...(doc.notes || []), 'W44 road-shoulder: 4-column shoulder band per side from deck edge (lateral ±6.5 m) to terrain top (65 full chunks, 1 road-shoulder trimesh per chunk).']
  newDocs.set(c.id, { docPath, doc, tris, verts: verts.length })
  manifestChunks.push({ id: c.id, url: glbUrl, sha256: sha16(glb), sha256Full: gh, bytes: glb.length, triangles: tris, vertices: verts.length, rows: rows.s.length, rowOk, rowGap, sFrom: R3(rows.s[0]), sTo: R3(rows.s[rows.s.length - 1]) })
  totalVerts += verts.length; totalTris += tris; totalBytes += glb.length; totalRows += rows.s.length; gapRows += rowGap
  report.chunks[c.id] = { triangles: tris, vertices: verts.length, rowGap, meanAbsLandingDiffM: R3(sumAbs / Math.max(1, rowOk)), meanLandingDiffM: R3(sumDiff / Math.max(1, rowOk)) }
}
console.log('[w44] shoulder chunks', manifestChunks.length, 'tris', totalTris, 'verts', totalVerts, 'glb bytes', totalBytes, 'gapRows', gapRows, 'worstSlope', worstSlope.toFixed(2), 'of', totalRows)
report.totals = { chunks: manifestChunks.length, triangles: totalTris, vertices: totalVerts, glbBytes: totalBytes, rows: totalRows, gapRows, worstSlope: R3(worstSlope), landingDiffHistogram: hist }

const shouldWrite = WRITE
if (shouldWrite) {
  // write changed union docs + recompute union manifest hashes/contentHash exactly like build-walkable-union.mjs
  let unionHashInput = ''
  const byId = new Map(union.chunks.map((x) => [x.id, x]))
  for (const m of manifestChunks) {
    const nd = newDocs.get(m.id); const buf = Buffer.from(JSON.stringify(nd.doc)); fs.writeFileSync(nd.docPath, buf)
    const h = sha256(buf); const c = byId.get(m.id)
    c.doc = { url: c.doc.url, bytes: buf.length, sha256: h.slice(0, 16), sha256Full: h }
    c.proxies = nd.doc.proxies.length; c.triangles = (c.triangles || 0) + m.triangles
    c.familyCounts = { ...(c.familyCounts || {}), 'road-shoulder': 1 }
    unionHashInput += h + '|' + c.id + '\n'
  }
  // chunks without shoulder contribute their (unchanged) old hash — rebuild full hash input in original manifest order
  let fullInput = ''
  for (const c of union.chunks) { if (newDocs.has(c.id)) fullInput += c.doc.sha256Full + '|' + c.id + '\n'; else fullInput += c.doc.sha256Full + '|' + c.id + '\n' }
  union.contentHash = sha16(fullInput)
  union.totals.proxies += manifestChunks.length; union.totals.triangles += totalTris; union.totals.bytes = union.chunks.reduce((s, c) => s + c.doc.bytes, 0)
  union.totals.byFamily['road-shoulder'] = manifestChunks.length
  union.w44Shoulder = { schemaVersion: 'pano-w44-shoulder-1', manifest: 'spatial/shoulder/w44-shoulder-manifest.json', chunks: manifestChunks.length, triangles: totalTris, vertices: totalVerts, glbBytes: totalBytes, edgeLat: EDGE_LAT, columnT: COLUMN_T, note: 'W44 shoulder band from deck edge ±6.5 m to terrain top; 4 columns per side; 1 road-shoulder trimesh per full chunk' }
  fs.writeFileSync(unionPath, JSON.stringify(union, null, 1))
  const sm = { schemaVersion: 'pano-w44-shoulder-manifest-1', task: 'task-161', generatedAt: new Date().toISOString(), generator: 'scripts/build-w44-shoulder.mjs', edgeLat: EDGE_LAT, columnT: COLUMN_T, seaLat: SEA_LAT, goodDiff: GOOD_DIFF, sourceUnionContentHashBefore: report.sourceUnionContentHashBefore, unionContentHash: union.contentHash, artSet: 'w44-shoulder', material: 'w44_shoulder_mossy_rock', totals: report.totals, chunks: manifestChunks }
  fs.writeFileSync(MANIFEST, JSON.stringify(sm, null, 1))
  report.unionContentHash = union.contentHash
} 

report.sourceUnionContentHashBefore = sha16(unionBufBefore)
fs.mkdirSync(path.dirname(EV), { recursive: true }); fs.writeFileSync(EV, JSON.stringify(report, null, 2) + '\n')
console.log('[w44] union contentHash', report.unionContentHash || '(dry)', 'manifest', path.relative(ROOT, MANIFEST))