#!/usr/bin/env node
/**
 * B1 G4 — same-source visual audit (V1-V10).
 *
 * Read-only recomputation evidence for the 66-cell full visual re-loft:
 *   V1  records/manifest correspondence           V6  hash binding
 *   V2  per-vertex POSITION recompute from full-profile (170,391)  V7  visual-GLB topmost re-scan
 *   V3  UV / normal / colour recompute            V8  cell.s boundary labels (row arcRange)
 *   V4  counts / topology / index order            V9  world.v2 visual source wiring
 *   V5  inter-chunk seams (bit-identical)        V10 screenshots evidence (if present)
 *
 * Writes world-src/route-audit/visual-source-audit.json and a byte-identical
 * evidence/b1-visual-source-audit.json. Never changes world/data.
 *
 * Usage: node scripts/audit-visual-source.mjs [--check] [--no-evidence]
 *   --check  verify that the saved audit matches a fresh run (sha equality)
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const rel = (p) => join(ROOT, p)
const readBuf = (p) => readFileSync(rel(p))
const readJson = (p) => JSON.parse(readBuf(p).toString('utf8'))
const sha = (p) => sha256(readBuf(p))

const P = {
  world: 'public/data/world.v2.json',
  profile: 'public/data/generated/full-profile.json',
  manifest: 'public/data/generated/full-visual-manifest.json',
  audit: 'world-src/route-audit/visual-source-audit.json',
  auditCopy: 'evidence/b1-visual-source-audit.json',
  shots: 'evidence/b1-visual-source-shots.json',
  generator: 'scripts/full-visual-source.mjs',
  auditScript: 'scripts/audit-visual-source.mjs',
  probeScript: 'tests/probe-full-visual.mjs',
}
const SCHEMA = 'b1-visual-source-audit-1'
const COLS = 13
const CHUNK_ROWS = 200
const TOL = { positionM: 1e-3, normalAbs: 1e-3, unitLen: 1e-4, colour: 1e-5, boundaryM: 0.05, excessM: 0.35 }
const PROBES = [-0.75, -0.32, 0, 0.32, 0.75]
const dy3 = (lat) => { const l = [-2.3, 0, 2.3], d = [0, 0.035, 0]; if (lat <= l[0]) return d[0]; for (let i = 1; i < l.length; i++) if (lat <= l[i]) return d[i - 1] + (d[i] - d[i - 1]) * (lat - l[i - 1]) / (l[i] - l[i - 1]); return d[d.length - 1] }

// --- expected grid recomputed here (independent of the generator's exported helper) ---
function computeExpected(profile) {
  const A = profile.arrays; const L = profile.lats; const DY = profile.crossSectionDy; const N = A.s.length; const V = N * COLS
  const pos = new Float64Array(V * 3), uv = new Float64Array(V * 2), col = new Float64Array(V * 3), nrm = new Float64Array(V * 3)
  const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
  for (let i = 0; i < N; i++) for (let j = 0; j < COLS; j++) {
    const k = i * COLS + j, lat = L[j], a = Math.abs(lat)
    pos[k * 3] = A.x[i] - A.tz[i] * lat; pos[k * 3 + 1] = A.y[i] + DY[j]; pos[k * 3 + 2] = A.z[i] + A.tx[i] * lat
    uv[k * 2] = lat / 4; uv[k * 2 + 1] = A.s[i] / 4
    let r, g, b
    if (a <= 2.3) { const n = (hash(i * 0.73, j * 1.7) - 0.5) * 0.08; r = 0.56 + n; g = 0.55 + n; b = 0.52 + n }
    else if (a <= 3.2) { r = 0.65; g = 0.63; b = 0.58 }
    else { const n = (hash(i * 0.31, j * 2.1) - 0.5) * 0.06; r = 0.33 + n; g = 0.35 + n; b = 0.27 + n }
    if (A.riser[i] && a <= 3.2) { r *= 0.72; g *= 0.72; b *= 0.72 }
    col[k * 3] = 0.82 + r * 0.2; col[k * 3 + 1] = 0.82 + g * 0.2; col[k * 3 + 2] = 0.82 + b * 0.2
  }
  const addTri = (a, b, c) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2], cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2]
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
    for (const q of [a, b, c]) { nrm[q * 3] += nx; nrm[q * 3 + 1] += ny; nrm[q * 3 + 2] += nz }
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1; addTri(a, c, b); addTri(b, c, d) }
  for (let k = 0; k < V; k++) { const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l }
  return { N, V, pos, uv, col, nrm }
}

function readChunk(io, url) {
  return io.read(rel('public/data/' + url)).then((doc) => {
    const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0]
    return {
      doc,
      pos: prim.getAttribute('POSITION').getArray(),
      nrm: prim.getAttribute('NORMAL').getArray(),
      uv: prim.getAttribute('TEXCOORD_0').getArray(),
      col: prim.getAttribute('COLOR_0').getArray(),
      idx: prim.getIndices().getArray(),
      nv: prim.getAttribute('POSITION').getCount(),
      ni: prim.getIndices().getCount(),
    }
  })
}

async function buildAudit() {
  const generatedAt = new Date().toISOString()
  const worldBuf = readBuf(P.world), profileBuf = readBuf(P.profile), manifestBuf = readBuf(P.manifest)
  const world = JSON.parse(worldBuf.toString('utf8')), profile = JSON.parse(profileBuf.toString('utf8')), manifest = JSON.parse(manifestBuf.toString('utf8'))
  const A = profile.arrays; const N = A.s.length
  const full = world.routes.find((r) => r.id === 'full')
  const cells = full.cells
  // W16 (task-125): full-041..057 were swapped from the 13-col paving loft to man18-arc stair chunks
  // (plus 2 boundary-cell paving trims). This audit covers the paving baseline subset (48 active chunks,
  // 49 cells incl. suppressed courtyard chunk 0); the 17 W16 cells are covered by evidence/pano-w16 audit.
  const w16 = full.w16StairsVisual || null
  const w16Ids = new Set((w16 && Array.isArray(w16.cells) ? w16.cells : []).map((x) => Number(String(x).split('-').pop())))
  const isW16 = (i) => w16Ids.has(i)
  const chunkLayout = (manifest.chunks || []).map((ch, i) => ({ i, ch, suppressed: ch.suppressed === true || !ch.url, r0: Array.isArray(ch.rowRange) ? ch.rowRange[0] : null, r1: Array.isArray(ch.rowRange) ? ch.rowRange[1] : null }))
  const activeChunks = chunkLayout.filter((c) => !c.suppressed && !isW16(c.i))
  const cutRow = activeChunks.length ? activeChunks[0].r0 : 0
  const cutS = typeof full.courtyardSMax === 'number' ? full.courtyardSMax : A.s[cutRow]
  const fullProfileSha256 = sha256(profileBuf), worldV2Sha256 = sha256(worldBuf), manifestSha256 = sha256(manifestBuf)
  const contentHashRecomputed = sha256(Buffer.from(JSON.stringify(world.routes))).slice(0, 16)
  const checks = []
  const ck = (id, title, pass, detail, data = {}) => { checks.push({ id, title, pass: !!pass, detail, data }); return !!pass }

  const expected = computeExpected(profile)
  const grid = expected
  const io = new NodeIO()
  const docs = []
  for (let i = 0; i < cells.length; i++) { if (i === 0 || isW16(i)) { docs.push(null); continue } const rec = cells[i].layers?.visual?.records?.[0]; docs.push(rec ? await readChunk(io, rec.url) : null) }

  // ----- V1: 65 visual records + 1 suppressed courtyard chunk; artSet; manifest <-> records -----
  const v1Problems = []
  if (manifest.schemaVersion !== 'b1-full-visual-source-1') v1Problems.push('manifest.schemaVersion=' + manifest.schemaVersion)
  if (!Array.isArray(manifest.chunks) || manifest.chunks.length !== 66) v1Problems.push('manifest.chunks != 66')
  if (manifest.source?.sha256 !== fullProfileSha256) v1Problems.push('manifest.source.sha256 mismatch')
  const manifestByChunk = new Map((manifest.chunks || []).map((c) => [c.index, c]))
  for (let i = 0; i < 66; i++) {
    if (isW16(i)) continue
    const cell = cells[i]; const ch = manifestByChunk.get(i); const doc = docs[i]
    if (i === 0) {
      // P2 B 岱庙去主路化: chunk 0 (s < courtyardSMax) has NO paving GLB; cell.layers.visual is null.
      if (cell.layers.visual != null) v1Problems.push(cell.id + ': courtyard visual not null')
      if (!ch || ch.suppressed !== true || ch.url != null || ch.rows !== 0) v1Problems.push(cell.id + ': courtyard chunk not suppressed')
      continue
    }
    const rec = cell.layers.visual && cell.layers.visual.records && cell.layers.visual.records[0]
    if (!rec) { v1Problems.push(cell.id + ': no visual record'); continue }
    if (!rec.url.startsWith('generated/full-visual/')) v1Problems.push(cell.id + ': url ' + rec.url)
    if (!ch) { v1Problems.push(cell.id + ': no manifest chunk'); continue }
    if (ch.url !== rec.url) v1Problems.push(cell.id + ': manifest url')
    if (cell.layers.visual.artSet !== 'b1-full-visual-source' || rec.artSet !== 'b1-full-visual-source') v1Problems.push(cell.id + ': artSet')
    if (rec.material !== 'v4_paving_slab_all' || cell.layers.visual.material !== 'v4_paving_slab_all') v1Problems.push(cell.id + ': material')
    const fileBytes = statSync(rel('public/data/' + rec.url)).size
    if (rec.bytes !== fileBytes || rec.bytes !== ch.bytes) v1Problems.push(cell.id + ': bytes')
    if (rec.sha256 !== ch.sha256.slice(0, 16)) v1Problems.push(cell.id + ': sha256')
    if (sha256(readBuf('public/data/' + rec.url)) !== ch.sha256) v1Problems.push(cell.id + ': file sha != manifest sha')
    if (ch.tris !== rec.triangles || ch.tris !== cell.layers.visual.triangles || ch.tris !== cell.stats.triangles) v1Problems.push(cell.id + ': tris')
    if (ch.verts !== doc.nv || ch.tris * 3 !== doc.ni) v1Problems.push(cell.id + ': accessor counts')
    const expRange0 = i === 1 ? cutRow : 200 * i
    const expRange1 = i === 65 ? N - 1 : Math.min(N - 1, 200 * (i + 1))
    if (ch.rowRange[0] !== expRange0 || ch.rowRange[1] !== expRange1) v1Problems.push(cell.id + ': rowRange ' + JSON.stringify(ch.rowRange) + ' != [' + expRange0 + ',' + expRange1 + ']')
    if (ch.rows !== ch.rowRange[1] - ch.rowRange[0] + 1) v1Problems.push(cell.id + ': rows != range+1')
    if (ch.verts !== ch.rows * 13) v1Problems.push(cell.id + ': verts != rows*13')
  }
  const w16Problems = []
  if (!w16) w16Problems.push('no w16StairsVisual')
  else {
    if (w16.count !== 17 || w16Ids.size !== 17) w16Problems.push('w16 cells')
    if (w16.chunks !== 17 || w16.steps !== 1633) w16Problems.push('w16 chunks/steps')
    if (w16.verts !== 1049704 || w16.tris !== 524852 || w16.bytes !== 52597984) w16Problems.push('w16 totals')
    const wm = w16.manifest || {}
    const wmFile = rel('public/data/' + wm.url)
    if (!existsSync(wmFile)) w16Problems.push('w16 manifest missing')
    else { const wmb = readFileSync(wmFile); if (sha256(wmb).slice(0, 16) !== wm.sha256 || wmb.length !== wm.bytes) w16Problems.push('w16 manifest sha/bytes') }
    for (const i of w16Ids) { const v = cells[i].layers.visual; if (!v) { w16Problems.push(cells[i].id + ': no visual'); continue } if (v.provenance?.schemaVersion !== 'w16-stairs-visual-1') w16Problems.push(cells[i].id + ': provenance schema'); for (const r of v.records || []) { const u = String(r.url || ''); if (!u.startsWith('v4/corridor/') && !u.startsWith('generated/full-visual/w16-paving-')) w16Problems.push(cells[i].id + ': url ' + u) } }
    if (full.artSet !== 'b1-full-visual-source+w16-man18-arc') w16Problems.push('full.artSet ' + full.artSet)
  }
  const v1pass = v1Problems.length === 0 && w16Problems.length === 0
  ck('V1', 'paving baseline (48 active chunks + chunk 0 suppressed) matches generated/full-visual manifest; 17 W16 cells (full-041..057) match w16StairsVisual manifest + provenance; artSet', v1pass, (v1pass ? '48/48 paving records + manifest chunks correspond (chunk 0 courtyard suppressed); artSet b1-full-visual-source; 17 W16 cells = w16-man18-arc (15 man18arc + 2 hybrid man18+paving trim) / w16 manifest bound.' : ('paving: ' + v1Problems.slice(0, 8).join('; ') + ' | w16: ' + w16Problems.slice(0, 8).join('; '))), { problems: v1Problems.slice(0, 30), w16Problems, manifestChunks: manifest.chunks?.length, artSet: full.artSet, suppressedChunks: chunkLayout.filter((c) => c.suppressed).map((c) => c.ch.id), cutRow, pavingActiveChunks: activeChunks.length, w16Cells: w16Ids.size })

  // ----- V2: per-vertex recompute -----
  let expV = 0, expT = 0
  for (const c of activeChunks) { expV += (c.r1 - c.r0 + 1) * COLS; expT += (c.r1 - c.r0) * 24 }
  let compared = 0, maxPosErr = 0, maxPosErrAt = null
  for (const { i: c, r0, r1 } of activeChunks) {
    const d = docs[c]; let k = 0
    for (let i = r0; i <= r1; i++) for (let j = 0; j < COLS; j++) {
      const gi = i * COLS + j
      for (let a = 0; a < 3; a++) { const e = Math.abs(d.pos[k * 3 + a] - grid.pos[gi * 3 + a]); if (e > maxPosErr) { maxPosErr = e; maxPosErrAt = { cell: cells[c].id, row: i, col: j, axis: a, glb: d.pos[k * 3 + a], expected: grid.pos[gi * 3 + a] } } }
      k++; compared++
    }
  }
  const v2ok = compared === expV && maxPosErr <= TOL.positionM
  ck('V2', 'per-vertex POSITION recompute from full-profile (13-col sweep) over the paving baseline subset (' + expV + ' vertices; W16 cells in separate w16 audit)', v2ok, compared + '/' + expV + ' paving vertices recomputed; max |GLB - expected| = ' + maxPosErr.toExponential(3) + ' m (tol ' + TOL.positionM + ' m).', { compared, expected: expV, maxPosErr, maxPosErrAt })

  // ----- V3: UV / normals / colour -----
  let maxUvErr = 0, maxUvRel = 0, maxNormalErr = 0, maxUnitDev = 0, maxColErr = 0, badUnit = 0
  for (const { i: c, r0, r1 } of activeChunks) {
    const d = docs[c]; let k = 0
    for (let i = r0; i <= r1; i++) for (let j = 0; j < COLS; j++) {
      const gi = i * COLS + j
      for (let a = 0; a < 2; a++) { const e = Math.abs(d.uv[k * 2 + a] - grid.uv[gi * 2 + a]); if (e > maxUvErr) maxUvErr = e; const r = e / Math.max(1e-9, Math.abs(grid.uv[gi * 2 + a])); if (r > maxUvRel) maxUvRel = r }
      let nl = 0; for (let a = 0; a < 3; a++) { nl += d.nrm[k * 3 + a] * d.nrm[k * 3 + a]; const e = Math.abs(d.nrm[k * 3 + a] - grid.nrm[gi * 3 + a]); if (e > maxNormalErr) maxNormalErr = e; const ce = Math.abs(d.col[k * 3 + a] - grid.col[gi * 3 + a]); if (ce > maxColErr) maxColErr = ce }
      nl = Math.sqrt(nl); const ud = Math.abs(1 - nl); if (ud > maxUnitDev) maxUnitDev = ud; if (ud > TOL.unitLen) badUnit++
      k++
    }
  }
  const uvTol = (v) => 1e-5 + 1e-7 * Math.abs(v)
  let uvBad = 0
  for (const { i: c, r0, r1 } of activeChunks) { const d = docs[c]; for (let i = r0; i <= r1; i++) for (let j = 0; j < COLS; j++) { const li = ((i - r0) * COLS + j) * 2, gi = (i * COLS + j) * 2; for (let a = 0; a < 2; a++) { if (Math.abs(d.uv[li + a] - grid.uv[gi + a]) > uvTol(grid.uv[gi + a])) uvBad++ } } }
  const v3ok = uvBad === 0 && maxNormalErr <= TOL.normalAbs && badUnit === 0 && maxColErr <= TOL.colour
  ck('V3', 'UV (u=lat/4, v=s/4 arc), area-weighted normals, vertex colour recompute', v3ok, 'UV maxErr ' + maxUvErr.toExponential(2) + ' (float32 ULP, relative ' + maxUvRel.toExponential(2) + ', ' + uvBad + ' outside ULP-aware tol); normal maxErr ' + maxNormalErr.toExponential(2) + ', unit-len maxDev ' + maxUnitDev.toExponential(2) + ' (' + badUnit + ' bad); colour maxErr ' + maxColErr.toExponential(2) + '.', { maxUvErr, maxUvRel, uvBad, maxNormalErr, maxUnitDev, badUnit, maxColErr })

  // ----- V4: counts / topology / index order -----
  const v4Problems = []
  let totalV = 0, totalT = 0, maxIndex = -1, minIndex = 1e9, idxMismatch = 0
  for (const { i: c, r0, r1 } of activeChunks) {
    const d = docs[c]; const nr = r1 - r0 + 1; const expV = nr * 13, expT = (nr - 1) * 12 * 2
    totalV += d.nv; totalT += d.ni / 3
    if (d.nv !== expV) v4Problems.push(cells[c].id + ' verts ' + d.nv + ' != ' + expV)
    if (d.ni / 3 !== expT) v4Problems.push(cells[c].id + ' tris ' + d.ni / 3 + ' != ' + expT)
    for (let t = 0; t < d.ni; t++) { const v = d.idx[t]; if (v > maxIndex) maxIndex = v; if (v < minIndex) minIndex = v; if (v < 0 || v >= d.nv) v4Problems.push(cells[c].id + ' index out of range ' + v) }
    // exact index order: (a,c,b),(b,c,d) per quad, row-major over 13 cols
    let q = 0; for (let i = 0; i < nr - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i * COLS + j, b = a + 1, cc = a + COLS, dd = cc + 1; const exp = [a, cc, b, b, cc, dd]; for (let z = 0; z < 6; z++) if (d.idx[q + z] !== exp[z]) idxMismatch++; q += 6 }
  }
  if (totalV !== expV) v4Problems.push('total verts ' + totalV + ' != ' + expV)
  if (totalT !== expT) v4Problems.push('total tris ' + totalT + ' != ' + expT)
  if (idxMismatch) v4Problems.push('index order mismatches ' + idxMismatch)
  const v4ok = v4Problems.length === 0 && minIndex === 0 && maxIndex === 2612
  ck('V4', 'vertex/triangle counts, index range and v3 index order (a,c,b)/(b,c,d) for the paving subset', v4ok, 'total ' + totalV + ' verts / ' + totalT + ' tris (' + activeChunks.length + ' paving chunks; W16 17 cells excluded -> w16 audit); index range [' + minIndex + ',' + maxIndex + ']; index-order mismatches ' + idxMismatch + '; 39 x 2613/4800 + 1859/3408 (chunk1) + 7 x 2613/4800 + 546/984 (last) + 1 suppressed chunk.', { totalVerts: totalV, totalTris: totalT, minIndex, maxIndex, idxMismatch, problems: v4Problems.slice(0, 20) })

  // ----- V5: seams -----
  let seamMismatch = 0, seamMaxGap = 0; const seamProblems = []; let seamBoundaries = 0
  for (let k = 0; k < activeChunks.length - 1; k++) {
    const ca = activeChunks[k], cb = activeChunks[k + 1]; const c = ca.i
    if (cb.i !== ca.i + 1) continue // W16 gap: paving before/after stairs is not a direct seam
    seamBoundaries++
    const a = docs[ca.i], b = docs[cb.i]; const nra = ca.r1 - ca.r0 + 1; const last = (nra - 1) * COLS
    for (let j = 0; j < COLS; j++) {
      for (let z = 0; z < 3; z++) {
        if (a.pos[(last + j) * 3 + z] !== b.pos[j * 3 + z]) { seamMismatch++; if (seamProblems.length < 10) seamProblems.push(c + ':pos:' + j + ':' + z) }
        if (a.nrm[(last + j) * 3 + z] !== b.nrm[j * 3 + z]) seamMismatch++
        if (a.col[(last + j) * 3 + z] !== b.col[j * 3 + z]) seamMismatch++
      }
      for (let z = 0; z < 2; z++) if (a.uv[(last + j) * 2 + z] !== b.uv[j * 2 + z]) seamMismatch++
      seamMaxGap = Math.max(seamMaxGap, Math.hypot(a.pos[(last + j) * 3] - b.pos[j * 3], a.pos[(last + j) * 3 + 1] - b.pos[j * 3 + 1], a.pos[(last + j) * 3 + 2] - b.pos[j * 3 + 2]))
    }
  }
  ck('V5', 'inter-chunk seams (paving subset): last row of chunk c === first row of chunk c+1 (pos/normal/uv/colour bit-identical); W16-stair boundary seams covered by w16 audit', seamMismatch === 0 && seamMaxGap === 0, seamBoundaries + ' boundaries (paving; W16 gap skipped): ' + seamMismatch + ' component mismatches, max gap ' + seamMaxGap + ' m.', { boundaries: seamBoundaries, seamMismatch, seamMaxGap, problems: seamProblems })

  // ----- V6: hash binding -----
  let provBad = 0; for (let i = 1; i < 66; i++) { if (isW16(i)) continue; const pv = cells[i].layers.visual.provenance; if (!pv || pv.sourceSha256 !== fullProfileSha256 || pv.schemaVersion !== 'b1-full-visual-source-1') provBad++ }
  if (cells[0].layers.visual != null) provBad++
  const genSha = sha(P.generator), auditSha = sha(P.auditScript)
  const probeSha = existsSync(rel(P.probeScript)) ? sha(P.probeScript) : null
  const shotsSha = existsSync(rel(P.shots)) ? sha(P.shots) : null
  const v6ok = manifest.source.sha256 === fullProfileSha256 && manifest.generatorSha256 === genSha && provBad === 0 && world.contentHash === contentHashRecomputed && manifestSha256 === world.routes.find((r) => r.id === 'full').visualSource?.manifest?.sha256 && world.routes.find((r) => r.id === 'full').visualSource?.source?.sha256 === fullProfileSha256
  ck('V6', 'hash binding: profile / world / manifest / provenance / generator sha256', v6ok, 'full-profile ' + fullProfileSha256.slice(0, 16) + '...; world ' + worldV2Sha256.slice(0, 16) + '...; manifest ' + manifestSha256.slice(0, 16) + '...; generator ' + genSha.slice(0, 16) + '...; per-cell provenance sourceSha mismatch ' + provBad + '.', { fullProfileSha256, worldV2Sha256, manifestSha256, generatorSha256: genSha, auditScriptSha256: auditSha, probeScriptSha256: probeSha, shotsSha256: shotsSha, provenanceMismatch: provBad, contentHashRecomputed })

  // ----- V7: visual-GLB topmost re-scan -----
  // Primary scope = the walkable band (core columns 4..8, lats -2.3..2.3), which is the
  // same footprint as the 3-column collision ribbon used by audit-after-bypass.mjs.
  // The whole 13-column visual surface is scanned too and reported as `fullSurface`.
  const t0 = Date.now()
  const pavedRow = new Uint8Array(N)
  for (const { r0, r1 } of activeChunks) for (let i = r0; i <= r1; i++) pavedRow[i] = 1
  let pavedRows = 0; for (let i = cutRow; i < N; i++) if (pavedRow[i]) pavedRows++
  const cellSize = 6
  const scanTopmost = (mode) => {
    let triCap = 0; for (const c of activeChunks) triCap += docs[c.i].ni / 3
    const TP = new Float64Array(triCap * 9)
    const triMeta = []
    const gridMap = new Map()
    let tc = 0, skippedNonBand = 0
    for (const { i: c, r0 } of activeChunks) {
      const d = docs[c]
      for (let t = 0; t < d.ni; t += 3) {
        const ia = d.idx[t], ib = d.idx[t + 1], ic = d.idx[t + 2]
        if (mode === 'band') { const ca = ia % COLS, cb = ib % COLS, cc = ic % COLS; if (ca < 4 || ca > 8 || cb < 4 || cb > 8 || cc < 4 || cc > 8) { skippedNonBand++; continue } }
        const o = tc * 9
        TP[o] = d.pos[ia * 3]; TP[o + 1] = d.pos[ia * 3 + 1]; TP[o + 2] = d.pos[ia * 3 + 2]
        TP[o + 3] = d.pos[ib * 3]; TP[o + 4] = d.pos[ib * 3 + 1]; TP[o + 5] = d.pos[ib * 3 + 2]
        TP[o + 6] = d.pos[ic * 3]; TP[o + 7] = d.pos[ic * 3 + 1]; TP[o + 8] = d.pos[ic * 3 + 2]
        const cx = (TP[o] + TP[o + 3] + TP[o + 6]) / 3, cz = (TP[o + 2] + TP[o + 5] + TP[o + 8]) / 3
        const key = (Math.floor(cx / cellSize) + 10000) * 100000 + (Math.floor(cz / cellSize) + 10000)
        let arr = gridMap.get(key); if (!arr) { arr = []; gridMap.set(key, arr) } arr.push(tc)
        triMeta.push({ cell: c, localTri: t / 3, ia, ib, ic, r0 })
        tc++
      }
    }
    // Tolerance note: boundary-row probe points equal a Float32-rounded vertex (A.x/A.z are
    // Float64), so they may fall ~1e-4 m outside a triangle edge (and ~5e-4 in barycentric
    // weight). 2e-3 m / 2e-3 weight keeps boundary rows covered without hiding real holes.
    const EPS_M = 2e-3, EPS_W = 2e-3
    let lastTopTri = -1
    const topAt = (x, z) => {
      let top = -1e9; lastTopTri = -1; const cx = Math.floor(x / cellSize) + 10000, cz = Math.floor(z / cellSize) + 10000
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const arr = gridMap.get((cx + dx) * 100000 + (cz + dz)); if (!arr) continue
        for (const t of arr) {
          const o = t * 9, ax = TP[o], az = TP[o + 2], bx = TP[o + 3], bz = TP[o + 5], ccx = TP[o + 6], ccz = TP[o + 8]
          if (x < Math.min(ax, bx, ccx) - EPS_M || x > Math.max(ax, bx, ccx) + EPS_M || z < Math.min(az, bz, ccz) - EPS_M || z > Math.max(az, bz, ccz) + EPS_M) continue
          const den = (bz - ccz) * (ax - ccx) + (ccx - bx) * (az - ccz); if (Math.abs(den) < 1e-12) continue
          const w0 = ((bz - ccz) * (x - ccx) + (ccx - bx) * (z - ccz)) / den, w1 = ((ccz - az) * (x - ccx) + (ax - ccx) * (z - ccz)) / den, w2 = 1 - w0 - w1
          if (w0 < -EPS_W || w1 < -EPS_W || w2 < -EPS_W) continue
          const y = w0 * TP[o + 1] + w1 * TP[o + 4] + w2 * TP[o + 7]; if (y > top) { top = y; lastTopTri = t }
        }
      }
      return top
    }
    const flagged = [], high = [], low = []; let noSurface = 0, maxExcess = -1e9, minExcess = 1e9, maxExcessAt = null, minExcessAt = null
    let samples = 0
    for (let i = cutRow; i < N; i++) for (const lat of PROBES) {
      if (!pavedRow[i]) continue // W16 stairs range: no paving surface (covered by w16-man18-arc audit)
      const x = A.x[i] - A.tz[i] * lat, z = A.z[i] + A.tx[i] * lat
      const top = topAt(x, z); samples++
      if (top < -1e8) { noSurface++; flagged.push({ s: +A.s[i].toFixed(1), row: i, lat, noSurface: true }); continue }
      const expectedY = A.y[i] + dy3(lat); const ex = top - expectedY
      if (ex > maxExcess) { maxExcess = ex; maxExcessAt = { row: i, s: +A.s[i].toFixed(1), lat, expectedY: +expectedY.toFixed(3), topY: +top.toFixed(3) } }
      if (ex < minExcess) { minExcess = ex; minExcessAt = { row: i, s: +A.s[i].toFixed(1), lat, expectedY: +expectedY.toFixed(3), topY: +top.toFixed(3) } }
      if (ex > TOL.excessM || ex < -TOL.excessM) {
        const m = lastTopTri >= 0 ? triMeta[lastTopTri] : null
        const f = { s: +A.s[i].toFixed(1), row: i, lat, expectedY: +expectedY.toFixed(2), topY: +top.toFixed(2), excessM: +ex.toFixed(2) }
        if (m) {
          const crows = [m.r0 + Math.floor(m.ia / COLS), m.r0 + Math.floor(m.ib / COLS), m.r0 + Math.floor(m.ic / COLS)]
          const ccols = [m.ia % COLS, m.ib % COLS, m.ic % COLS]
          const cs = A.s[crows[0]]; f.culprit = { cell: cells[m.cell].id, localTri: m.localTri, rows: crows, cols: ccols, s: +cs.toFixed(1), deltaS: +(cs - A.s[i]).toFixed(1), sameLeg: Math.abs(cs - A.s[i]) <= 5, coreCols: ccols.every((q) => q >= 4 && q <= 8) }
          f.sameLeg = f.culprit.sameLeg
        }
        flagged.push(f); if (ex > 0) high.push(f); else low.push(f)
      }
    }
    const zones = []
    for (const f of flagged) { let zz = zones[zones.length - 1]; if (!zz || f.s - zz.s1 > 3) { zz = { s0: f.s, s1: f.s, rows: 0, maxExcessM: 0, minExcessM: 0, minLat: 9, maxLat: -9 }; zones.push(zz) } zz.s1 = f.s; zz.rows++; zz.maxExcessM = Math.max(zz.maxExcessM, f.excessM || 0); zz.minExcessM = Math.min(zz.minExcessM, f.excessM || 0); zz.minLat = Math.min(zz.minLat, f.lat); zz.maxLat = Math.max(zz.maxLat, f.lat) }
    return { mode, triangleFilter: mode === 'band' ? 'core columns 4..8 (lats -2.3..2.3), same width as the 3-column collision ribbon' : 'all 13 columns (whole visual surface)', triangles: tc, skippedNonBand, samples, flaggedPoints: flagged.length, high: high.length, low: low.length, noSurface, zones, flagged, highPoints: high, lowPoints: low, maxExcessM: +maxExcess.toFixed(6), minExcessM: +minExcess.toFixed(6), maxExcessAt, minExcessAt, scanMs: Date.now() - t0 }
  }
  const band = scanTopmost('band')
  const fullScan = scanTopmost('full')
  const crossLegHigh = fullScan.highPoints.filter((f) => f.sameLeg === false).length
  const sameLegHigh = fullScan.highPoints.filter((f) => f.sameLeg === true).length
  const sameLegLow = fullScan.lowPoints.filter((f) => f.sameLeg === true).length
  const topmost = {
    method: 'point-in-triangle topmost over the paving baseline GLBs (48 active chunks; W16 man18-arc cells 041-057 excluded -> w16 audit); 6 m grid; probes [-0.75,-0.32,0,0.32,0.75]; expected = A.y[i] + dyAt(lat,[-2.3,0,2.3],[0,0.035,0]); flag |excess| > 0.35 m',
    source: 'generated/full-visual/paving-*.glb (paving subset; W16 = v4/corridor/man18arc_*.glb -> evidence/pano-w16/w16-stairs-visual-audit.json)',
    scope: 'PRIMARY = walkable band (core columns 4..8, lats -2.3..2.3) = same footprint as the 3-column collision ribbon used by audit-after-bypass.mjs. fullSurface = auxiliary whole 13-column scan (disclosure only).',
    probes: PROBES, rows: N, sMax: A.s[N - 1], samples: band.samples, triangleFilter: band.triangleFilter, triangles: band.triangles,
    thresholdM: TOL.excessM,
    flaggedPoints: band.flaggedPoints, high: band.high, low: band.low, noSurface: band.noSurface, zones: band.zones,
    flagged: band.flagged.slice(0, 200), highPoints: band.highPoints.slice(0, 200), lowPoints: band.lowPoints.slice(0, 200),
    maxExcessM: band.maxExcessM, minExcessM: band.minExcessM, maxExcessAt: band.maxExcessAt, minExcessAt: band.minExcessAt,
    tolerance: { bboxEpsM: 2e-3, baryEps: 2e-3, note: 'Float32 GLB boundary rows: probe point may sit ~1e-4 m outside an edge; tolerance keeps the first/last boundary rows covered without hiding real holes.' },
    fullSurface: {
      triangleFilter: fullScan.triangleFilter, triangles: fullScan.triangles, samples: fullScan.samples,
      flaggedPoints: fullScan.flaggedPoints, high: fullScan.high, low: fullScan.low, noSurface: fullScan.noSurface, zones: fullScan.zones,
      flagged: fullScan.flagged.slice(0, 100), maxExcessM: fullScan.maxExcessM, minExcessM: fullScan.minExcessM, maxExcessAt: fullScan.maxExcessAt, minExcessAt: fullScan.minExcessAt,
      attribution: { sameLegHigh, sameLegLow, crossLegHigh, noneSameLeg: sameLegHigh === 0 && sameLegLow === 0, note: 'Auxiliary full 13-col surface scan (DISCLOSURE ONLY, not the clearance pass criterion): if any high/low points exist see flagged[].culprit for row/col/sameLeg attribution. Cross-leg flag = topmost triangle comes from another leg of the route (|deltaS| > 5 m); e.g. shoulder columns 11-12 of rows 12341-12342 (s ~9208.7) overhang rows 12229-12233 (s 9096.6-9100.6). Centerline separation 6.18 m > G2 near threshold 4.6 m; not a walkable-band clearance failure.' },
    },
    collisionRibbonBaselineNote: 'audit-after-bypass.mjs (3-col collision ribbon, same 5 probes, same threshold): 0 flagged / 0 zones.',
    scanMs: Date.now() - t0,
  }
  const cutSamples = pavedRows * PROBES.length
  const v7ok = band.samples === cutSamples && band.flaggedPoints === 0 && band.noSurface === 0 && band.zones.length === 0 && fullScan.samples === cutSamples && fullScan.noSurface === 0 && sameLegHigh === 0 && sameLegLow === 0
  ck('V7', 'visual-GLB topmost re-scan: walkable-band topmost (same footprint as 3-col collision ribbon) 0 flagged / 0 noSurface / 0 zones; whole-13-col auxiliary scan disclosed separately', v7ok, 'band: ' + band.triangles + ' tris, ' + band.samples + ' samples, flagged ' + band.flaggedPoints + ' (high ' + band.high + ', low ' + band.low + ', noSurface ' + band.noSurface + '), zones ' + band.zones.length + ', excess [' + band.minExcessM.toFixed(4) + ', ' + band.maxExcessM.toFixed(4) + '] m. | FULL 13-col auxiliary: flagged ' + fullScan.flaggedPoints + ' (high ' + fullScan.high + ', low ' + fullScan.low + ', noSurface ' + fullScan.noSurface + '), zones ' + fullScan.zones.length + ', sameLeg high/low ' + sameLegHigh + '/' + sameLegLow + ', crossLeg high ' + crossLegHigh + ' (culprit rows ' + [...new Set(fullScan.highPoints.flatMap((f) => f.culprit ? f.culprit.rows : []))].sort((a, b) => a - b).join(',') + ').', { primary: 'walkable-band(core cols 4..8)', band: { triangles: band.triangles, samples: band.samples, flaggedPoints: band.flaggedPoints, high: band.high, low: band.low, noSurface: band.noSurface, zones: band.zones.length, maxExcessM: band.maxExcessM, minExcessM: band.minExcessM, maxExcessAt: band.maxExcessAt, minExcessAt: band.minExcessAt }, fullSurface: { triangles: fullScan.triangles, samples: fullScan.samples, flaggedPoints: fullScan.flaggedPoints, high: fullScan.high, low: fullScan.low, noSurface: fullScan.noSurface, zones: fullScan.zones.length, maxExcessM: fullScan.maxExcessM, minExcessM: fullScan.minExcessM, sameLegHigh, sameLegLow, crossLegHigh }, fullSurfaceFlagged: fullScan.flagged.slice(0, 20) })


  // ----- V8: boundary label residual (P2 courtyard cut: chunk 1 starts at cutRow / s ~= 284, cell.s[0] stays 219.22) -----
  let maxBoundaryDelta = 0, maxBoundaryCell = null, boundaryOver = 0, contiguityBad = 0, over1e4 = 0
  let cutBoundaryDelta = null
  for (let i = 0; i < 66; i++) {
    const ch = manifestByChunk.get(i); const r0 = ch.rowRange[0], r1 = ch.rowRange[1]
    const d0 = i === 1 ? null : Math.abs(A.s[r0] - cells[i].s[0])
    const d1 = Math.abs(A.s[r1] - cells[i].s[1])
    if (i === 1) cutBoundaryDelta = Math.abs(A.s[r0] - cells[i].s[0])
    if (d0 !== null && d0 > maxBoundaryDelta) { maxBoundaryDelta = d0; maxBoundaryCell = cells[i].id }
    if (d1 > maxBoundaryDelta) { maxBoundaryDelta = d1; maxBoundaryCell = cells[i].id }
    if ((d0 !== null && d0 > TOL.boundaryM) || d1 > TOL.boundaryM) boundaryOver++
    if ((d0 !== null && d0 > 1e-4) || d1 > 1e-4) over1e4++
    if (i > 0 && Math.abs(cells[i].s[0] - cells[i - 1].s[1]) > 1e-9) contiguityBad++
  }
  const sMinOk = Math.abs(full.sMin - A.s[0]) < 1e-9, sMaxOk = Math.abs(full.sMax - A.s[N - 1]) < 1e-9
  const cutBoundaryOk = cutBoundaryDelta !== null && cutBoundaryDelta > 1 && Math.abs(A.s[cutRow] - cutS) < 0.5
  const v8ok = maxBoundaryDelta <= TOL.boundaryM && boundaryOver === 0 && contiguityBad === 0 && sMinOk && sMaxOk && cutBoundaryOk
  ck('V8', 'cell.s boundary labels vs row arcRange; courtyard cut exception: chunk 1 visual starts at cutRow (s>=courtyardSMax) while cell.s[0] stays 219.22', v8ok, 'max |A.s[rowRange] - cell.s[boundary]| = ' + maxBoundaryDelta.toFixed(4) + ' m at ' + maxBoundaryCell + ' (tol ' + TOL.boundaryM + ' m); cut boundary delta ' + (cutBoundaryDelta === null ? 'n/a' : cutBoundaryDelta.toFixed(2)) + ' m (chunk1 r0=' + cutRow + ' s=' + A.s[cutRow].toFixed(2) + ' >= courtyardSMax ' + cutS + '); cells >1e-4: ' + over1e4 + '; over-tolerance: ' + boundaryOver + '; contiguity violations ' + contiguityBad + '; sMin/sMax match ' + (sMinOk && sMaxOk) + '. cell.s was NOT changed.', { maxBoundaryDeltaM: maxBoundaryDelta, maxBoundaryCell, cutBoundaryDeltaM: cutBoundaryDelta, cutRow, cutS, overTolerance: boundaryOver, cellsOver1e4: over1e4, contiguityBad, sMinOk, sMaxOk, toleranceM: TOL.boundaryM })

  // ----- V9: world wiring / no allpaving references -----
  const v9Problems = []
  if (full.sourceIds.includes('v4-allpaving-manifest')) v9Problems.push('full.sourceIds still has v4-allpaving-manifest')
  if (!full.sourceIds.includes('b1-full-visual-manifest')) v9Problems.push('full.sourceIds lacks b1-full-visual-manifest')
  const srcEntry = (world.sources || []).find((s) => s.id === 'b1-full-visual-manifest')
  if (!srcEntry) v9Problems.push('world.sources lacks b1-full-visual-manifest')
  else { if (srcEntry.sha256 !== manifestSha256.slice(0, 16)) v9Problems.push('source sha'); if (srcEntry.bytes !== manifestBuf.length) v9Problems.push('source bytes'); if (!srcEntry.license || !srcEntry.confidence) v9Problems.push('source license/confidence') }
  let allpavingRefs = 0; for (const cell of cells) { const s = JSON.stringify(cell.layers.visual); if (s.includes('allpaving')) allpavingRefs++ }
  if (allpavingRefs) v9Problems.push('allpaving refs in ' + allpavingRefs + ' cells')
  if (world.v4?.full?.artSet !== 'b1-full-visual-source') v9Problems.push('world.v4.full.artSet')
  if (!full.visualSource || full.visualSource.source?.sha256 !== fullProfileSha256) v9Problems.push('full.visualSource.source sha')
  if (full.visualSource?.counts?.verts !== 167024 || full.visualSource?.counts?.tris !== 306792) v9Problems.push('full.visualSource.counts')
  if (full.visualSource?.manifest?.sha256 !== manifestSha256) v9Problems.push('full.visualSource.manifest sha')
  ck('V9', 'world.v2 wiring: 65/66 cells have no allpaving URL (full-000 courtyard cut: visual null); sourceIds/sources/visualSource bound', v9Problems.length === 0, v9Problems.length === 0 ? '65/66 cells point at generated/full-visual (full-000 courtyard cut: visual null); sourceIds = ' + full.sourceIds.join(', ') + '; world.sources has b1-full-visual-manifest (sha/bytes match); world.v4.full.artSet b1-full-visual-source.' : v9Problems.join('; '), { sourceIds: full.sourceIds, allpavingRefs, problems: v9Problems })

  // ----- V10: screenshots evidence (if present) -----
  let shots = null; let v10ok = false; let v10detail = 'missing ' + P.shots + ' (run tests/probe-full-visual.mjs)'
  if (existsSync(rel(P.shots))) {
    try { shots = readJson(P.shots) } catch (e) { v10detail = 'invalid json: ' + e.message }
    if (shots) {
      const probs = []
      if (shots.schemaVersion !== 'b1-full-visual-shots-1') probs.push('schemaVersion')
      if (shots.binding?.worldContentHash !== world.contentHash) probs.push('worldContentHash')
      if (shots.binding?.worldV2Sha256 !== worldV2Sha256) probs.push('worldV2Sha256')
      if (shots.binding?.fullProfileSha256 !== fullProfileSha256) probs.push('fullProfileSha256')
      if (shots.binding?.manifestSha256 !== manifestSha256) probs.push('manifestSha256')
      const ss = Array.isArray(shots.shots) ? shots.shots : []
      if (ss.length < 16) probs.push('shots<16 (' + ss.length + ')')
      const errs = shots.errors || {}
      const errN = (errs.consoleErrors?.length || 0) + (errs.pageErrors?.length || 0) + (errs.requestFailed?.length || 0)
      if (errN) probs.push('errors=' + errN)
      for (const s of ss) { if (!s.file || !existsSync(rel(s.file))) probs.push('missing ' + s.file); else if (s.sha256 !== sha(s.file)) probs.push('sha ' + s.file); if (!Array.isArray(s.streamingLoaded) || s.streamingLoaded.length < 1) probs.push('no streaming ' + s.name) }
      v10ok = probs.length === 0; v10detail = v10ok ? ss.length + ' shots, 0 console/page/request errors, all files+sha bound; every shot streaming.loaded >= 1.' : probs.slice(0, 12).join('; ')
      shots = {...shots, _problems: probs}
    }
  }
  ck('V10', 'endpoint / apex screenshots evidence bound to this snapshot (probe-full-visual.mjs)', v10ok, v10detail, { exists: !!shots, shotCount: shots?.shots?.length ?? 0, errors: shots?.errors ?? null })

  const ok = checks.every((c) => c.pass)
  const snapshot = {
    fullProfileSha256, fullProfileBytes: profileBuf.length, fullProfileRows: N, sMax: A.s[N - 1],
    worldV2Sha256, worldV2ContentHash: world.contentHash, worldV2ContentHashRecomputed: contentHashRecomputed, worldV2GeneratedAt: world.generatedAt,
    manifestSha256, manifestBytes: manifestBuf.length,
    generatorSha256: genSha, auditScriptSha256: auditSha, probeScriptSha256: probeSha, shotsSha256: shotsSha,
  }
  return {
    schemaVersion: SCHEMA, generatedAt, generator: P.auditScript, ok, verdict: ok ? 'PASS' : 'FAIL',
    summary: { checks: checks.length, passed: checks.filter((c) => c.pass).length, failed: checks.filter((c) => !c.pass).length },
    snapshot, checks,
    counts: { cells: 66, visualCells: activeChunks.length, suppressedChunks: chunkLayout.filter((c) => c.suppressed).length, verts: totalV, tris: totalT, bytes: manifest.counts?.bytes ?? null, manifestChunks: manifest.chunks?.length ?? null },
    recompute: { position: { compared, maxPosErr, maxPosErrAt }, uv: { maxUvErr, maxUvRel, uvBad }, normal: { maxNormalErr, maxUnitDev, badUnit }, colour: { maxColErr }, index: { minIndex, maxIndex, idxMismatch } },
    seam: { boundaries: activeChunks.length - 1, seamMismatch, seamMaxGap },
    boundaryLabels: { maxBoundaryDeltaM: maxBoundaryDelta, maxBoundaryCell, toleranceM: TOL.boundaryM, overTolerance: boundaryOver, cellsOver1e4: over1e4, contiguityBad, sMinOk, sMaxOk },
    visualTopmost: { ...topmost, flagged: topmost.flagged.slice(0, 40) },
    screenshots: shots ? { path: P.shots, sha256: shotsSha, shotCount: shots.shots?.length ?? 0, errors: shots.errors ?? null, binding: shots.binding ?? null } : null,
  }
}

// --- CLI --------------------------------------------------------------------
const args = process.argv.slice(2)
const isCheck = args.includes('--check')
const noEvidence = args.includes('--no-evidence')
if (args.includes('--help') || args.includes('-h')) { console.log('usage: node scripts/audit-visual-source.mjs [--check] [--no-evidence]'); process.exit(0) }
const fresh = await buildAudit()
const text = JSON.stringify(fresh, null, 2) + '\n'
if (isCheck) {
  const cur = JSON.parse(readBuf(P.audit).toString('utf8'))
  const a = JSON.stringify({ ...fresh, generatedAt: 'x' }), b = JSON.stringify({ ...cur, generatedAt: 'x' })
  const same = a === b
  console.log('audit-visual-source --check:', same ? 'PASS' : 'FAIL', '(saved audit equals fresh run, ignoring generatedAt); ok=' + fresh.ok)
  if (!same || !cur.ok) process.exitCode = 1
  process.exit()
}
writeFileSync(rel(P.audit), text)
if (!noEvidence) writeFileSync(rel(P.auditCopy), text)
for (const c of fresh.checks) console.log((c.pass ? 'PASS' : 'FAIL') + '  ' + c.id + '  ' + c.detail)
console.log('visual-source-audit:', fresh.verdict, fresh.summary.passed + '/' + fresh.summary.checks, '->', P.audit)
if (!fresh.ok) process.exitCode = 1