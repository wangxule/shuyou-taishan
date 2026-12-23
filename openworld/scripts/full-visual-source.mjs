/**
 * B1 G4 — full 66-cell same-source visual re-loft.
 *
 * Reads public/data/generated/full-profile.json (the candidate guide/collision source) and
 * replays the v3 13-column corridor sweep with the candidate x/y/z/tx/tz/s arrays:
 *
 *   N  = (-tz[i], tx[i])
 *   P  = [x[i] + N.x*lat, y[i] + crossSectionDy[j], z[i] + N.z*lat]
 *   uv = [lat/4, s[i]/4]
 *   col = lift(v3 procedural colour(i,j))  -> 0.82 + 0.2*c  (riser rows darkened, like v3)
 *   nrm = area-weighted face normals computed on the WHOLE 13,042-row grid, then sliced
 *
 * Output: 66 GLBs under public/data/generated/full-visual/, manifest
 * public/data/generated/full-visual-manifest.json, and world.v2 full-cell visual records +
 * provenance. The raw v3/v4 allpaving assets are NOT modified or deleted.
 *
 * Hooked at the end of scripts/build-world.mjs (after applyV4Overlay).
 * Usage: node scripts/full-visual-source.mjs [--check|--write]
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const DATA = join(ROOT, 'public', 'data')
const GEN_REL = 'scripts/full-visual-source.mjs'
const SCHEMA = 'b1-full-visual-source-1'
const CHUNK_ROWS = 200
const COLS = 13
const VARIANTS = ['granite_paving', 'granite_paving_b', 'granite_paving_c']
const MANIFEST_REL = 'generated/full-visual-manifest.json'
const VISUAL_DIR_REL = 'generated/full-visual'
const ART_SET = 'b1-full-visual-source'
const MATERIAL = 'v4_paving_slab_all'
const TEXTURE_ROOT = '../../v4/textures/granite_paving/'

const fullSha = (buf) => createHash('sha256').update(buf).digest('hex')
const pad3 = (n) => String(n).padStart(3, '0')

/** v3 procedural vertex colour (hash on GLOBAL row index i and column j). */
function colorFor(i, j, lat, isRiser) {
  const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
  const a = Math.abs(lat)
  let r, g, b
  if (a <= 2.3) { const n = (hash(i * 0.73, j * 1.7) - 0.5) * 0.08; r = 0.56 + n; g = 0.55 + n; b = 0.52 + n }
  else if (a <= 3.2) { r = 0.65; g = 0.63; b = 0.58 }
  else { const n = (hash(i * 0.31, j * 2.1) - 0.5) * 0.06; r = 0.33 + n; g = 0.35 + n; b = 0.27 + n }
  if (isRiser && a <= 3.2) { r *= 0.72; g *= 0.72; b *= 0.72 }
  return [0.82 + r * 0.2, 0.82 + g * 0.2, 0.82 + b * 0.2]
}

/** Cross-section sweep over ALL rows: positions, uv, colour, global area-weighted normals. */
export function computeFullVisualGrid(profile) {
  const A = profile.arrays || {}
  const N = Array.isArray(A.s) ? A.s.length : 0
  if (N !== 13042) throw new Error('full-visual-source: expected 13042 rows, got ' + N)
  for (const k of ['x', 'y', 'z', 'tx', 'tz', 's', 'riser']) {
    if (!Array.isArray(A[k]) || A[k].length !== N) throw new Error('full-visual-source: arrays.' + k + ' length mismatch')
  }
  const L = profile.lats; const DY = profile.crossSectionDy
  if (!Array.isArray(L) || L.length !== COLS || !Array.isArray(DY) || DY.length !== COLS) throw new Error('full-visual-source: expected 13-column lats/crossSectionDy')
  const V = N * COLS
  const pos = new Float64Array(V * 3)
  const uv = new Float64Array(V * 2)
  const col = new Float64Array(V * 3)
  for (let i = 0; i < N; i++) {
    const nx = -A.tz[i], nz = A.tx[i]
    for (let j = 0; j < COLS; j++) {
      const k = i * COLS + j
      pos[k * 3] = A.x[i] + nx * L[j]
      pos[k * 3 + 1] = A.y[i] + DY[j]
      pos[k * 3 + 2] = A.z[i] + nz * L[j]
      uv[k * 2] = L[j] / 4
      uv[k * 2 + 1] = A.s[i] / 4
      const c = colorFor(i, j, L[j], !!A.riser[i])
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2]
    }
  }
  // area-weighted face normals over the whole grid (never per chunk: no shading seam)
  const nrm = new Float64Array(V * 3)
  const addTri = (a, b, c) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2]
    const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2]
    const cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2]
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
    for (const q of [a, b, c]) { nrm[q * 3] += nx; nrm[q * 3 + 1] += ny; nrm[q * 3 + 2] += nz }
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < COLS - 1; j++) {
    const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1
    addTri(a, c, b); addTri(b, c, d)
  }
  for (let k = 0; k < V; k++) { const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l }
  return { N, V, pos, uv, col, nrm }
}

/** chunk ranges: r0=200c, r1=min(N-1,200(c+1)); 66 chunks (65x201 rows + 42 rows). */
export function chunkRanges(N) {
  const out = []
  for (let c = 0; c * CHUNK_ROWS < N - 1; c++) out.push([c * CHUNK_ROWS, Math.min(N - 1, (c + 1) * CHUNK_ROWS)])
  return out
}

function writeGlbBuffer(json, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const jsonLen = jsonBuf.length + jsonPad
  const binPad = (4 - (bin.length % 4)) % 4
  const binLen = bin.length + binPad
  const total = 12 + 8 + jsonLen + (binLen > 0 ? 8 + binLen : 0)
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonLen, 12); out.writeUInt32LE(0x4e4f534a, 16)
  jsonBuf.copy(out, 20)
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20
  const b0 = 20 + jsonLen
  out.writeUInt32LE(binLen, b0); out.writeUInt32LE(0x004e4942, b0 + 4); bin.copy(out, b0 + 8)
  return out
}

function buildChunkGlb(grid, r0, r1, c) {
  const { pos, uv, col, nrm } = grid
  const nr = r1 - r0 + 1
  const nv = nr * COLS
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), co = new Float32Array(nv * 3)
  for (let i = 0; i < nr; i++) for (let j = 0; j < COLS; j++) {
    const gi = (r0 + i) * COLS + j, li = i * COLS + j
    for (let d = 0; d < 3; d++) { p[li * 3 + d] = pos[gi * 3 + d]; n[li * 3 + d] = nrm[gi * 3 + d]; co[li * 3 + d] = col[gi * 3 + d] }
    u[li * 2] = uv[gi * 2]; u[li * 2 + 1] = uv[gi * 2 + 1]
  }
  const idx = new Uint32Array((nr - 1) * (COLS - 1) * 6)
  let q = 0
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < COLS - 1; j++) {
    const a = i * COLS + j, b = a + 1, cc = a + COLS, d = cc + 1
    idx[q++] = a; idx[q++] = cc; idx[q++] = b; idx[q++] = b; idx[q++] = cc; idx[q++] = d
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < nv; k++) for (let d = 0; d < 3; d++) { if (p[k * 3 + d] < mn[d]) mn[d] = p[k * 3 + d]; if (p[k * 3 + d] > mx[d]) mx[d] = p[k * 3 + d] }
  const mn3 = mn.map((v) => Math.floor(v * 1000) / 1000), mx3 = mx.map((v) => Math.ceil(v * 1000) / 1000)
  const pb = Buffer.from(p.buffer), nb = Buffer.from(n.buffer), ub = Buffer.from(u.buffer), cb = Buffer.from(co.buffer), ib = Buffer.from(idx.buffer)
  const bin = Buffer.concat([pb, nb, ub, cb, ib])
  let off = 0; const bvs = []
  for (const b of [pb, nb, ub, cb, ib]) { bvs.push({ buffer: 0, byteOffset: off, byteLength: b.length, target: 34962 }); off += b.length }
  bvs[4].target = 34963
  const vn = VARIANTS[c % VARIANTS.length]
  const gltf = {
    asset: { version: '2.0', generator: 'shuyou-taishan B1 full-visual-source (13-col reloft from generated/full-profile.json)' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'FullVisual_' + pad3(c), mesh: 0 }],
    meshes: [{ name: 'full_visual_chunk_' + c, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0 }] }],
    materials: [{ name: MATERIAL, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 1, scale: 1 }, doubleSided: true }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: nv, type: 'VEC3', min: mn3, max: mx3 },
      { bufferView: 1, componentType: 5126, count: nv, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: nv, type: 'VEC2' },
      { bufferView: 3, componentType: 5126, count: nv, type: 'VEC3' },
      { bufferView: 4, componentType: 5125, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: bvs, buffers: [{ byteLength: bin.length }],
    textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }, { source: 2, sampler: 0 }],
    images: [
      { uri: TEXTURE_ROOT + vn + '_albedo.png' },
      { uri: TEXTURE_ROOT + vn + '_normal.png' },
      { uri: TEXTURE_ROOT + vn + '_orm.png' },
    ],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  }
  return { buf: writeGlbBuffer(gltf, bin), verts: nv, tris: idx.length / 3, variant: vn, mn: mn3, mx: mx3 }
}

function loadSourceLedgerEntry() {
  // world-src/sources.json is the canonical source ledger; the build adds the
  // manifest entry's bytes/sha after the manifest has been written.
  return { id: 'b1-full-visual-manifest', path: 'public/data/generated/full-visual-manifest.json', role: 'visual-source-manifest', license: 'MIT-project-original', confidence: 'designed' }
}

/**
 * Apply the re-loft to an in-memory world.v2 (already v4-overlay applied).
 * Writes 66 GLBs + manifest, rewrites full cell visual records/provenance and
 * returns the visualSource summary (also stored on worldV2.visualSource).
 */
export async function applyFullVisualSource(worldV2, ctx = {}) {
  const data = ctx.data || DATA
  const sha16 = ctx.sha || ((b) => fullSha(b).slice(0, 16))
  const layerRecord = ctx.layerRecord || (async (url, extra = {}) => { const buf = await readFile(join(data, url)); return { ...extra, url, bytes: buf.length, sha256: sha16(buf) } })
  const profBuf = await readFile(join(data, 'generated', 'full-profile.json'))
  const profileSha = fullSha(profBuf)
  const profile = JSON.parse(profBuf.toString('utf8'))
  const A = profile.arrays
  const N = A.s.length
  const generatorSha256 = fullSha(await readFile(join(ROOT, 'scripts', 'full-visual-source.mjs')))
  const full = worldV2.routes.find((r) => r.id === 'full')
  if (!full) throw new Error('full-visual-source: world.v2 has no full route')
  if (full.cells.length !== 66) throw new Error('full-visual-source: expected 66 full cells, got ' + full.cells.length)

  const grid = computeFullVisualGrid(profile)
  const ranges = chunkRanges(N)
  if (ranges.length !== 66) throw new Error('full-visual-source: expected 66 chunk ranges, got ' + ranges.length)
  const visualDirAbs = join(data, VISUAL_DIR_REL)
  await mkdir(visualDirAbs, { recursive: true })

  const cutS = typeof full.courtyardSMax === 'number' ? full.courtyardSMax : null
  const iCut = cutS !== null ? A.s.findIndex((v) => v >= cutS) : 0
  if (cutS !== null && iCut <= 0) throw new Error('full-visual-source: courtyardSMax ' + cutS + ' did not match any profile row')
  const chunks = []
  let totalBytes = 0, totalVerts = 0, totalTris = 0
  for (let c = 0; c < ranges.length; c++) {
    const [r0all, r1] = ranges[c]
    if (cutS !== null && r1 < iCut) {
      // P2 B 岱庙去主路化: this chunk lies entirely inside the Daimiao courtyard (s < courtyardSMax) — no paving.
      chunks.push({ index: c, id: 'paving-' + pad3(c), chunkId: 'full-' + pad3(c), name: null, url: null, suppressed: true,
        rowRange: [r0all, r1], rows: 0, arcRange: [A.s[r0all], A.s[r1]], verts: 0, tris: 0, bytes: 0, sha256: null, textureVariant: null, bounds: null,
        note: 'P2 B 岱庙去主路化: paving suppressed for the walkable Daimiao courtyard (no main road inside the temple).' })
      continue
    }
    const r0 = cutS !== null ? Math.max(r0all, iCut) : r0all
    const g = buildChunkGlb(grid, r0, r1, c)
    const name = 'paving-' + pad3(c) + '.glb'
    const url = VISUAL_DIR_REL + '/' + name
    await writeFile(join(data, url), g.buf)
    const chunk = {
      index: c, id: 'paving-' + pad3(c), chunkId: 'full-' + pad3(c), name, url,
      rowRange: [r0, r1], rows: r1 - r0 + 1, arcRange: [A.s[r0], A.s[r1]],
      verts: g.verts, tris: g.tris, bytes: g.buf.length,
      sha256: fullSha(g.buf), textureVariant: g.variant,
      bounds: { min: g.mn, max: g.mx },
      ...(r0 !== r0all ? { cutPrefixRows: iCut - r0all, note: 'P2 B 岱庙去主路化: rows ' + r0all + '..' + (iCut - 1) + ' (s < ' + cutS + ') suppressed; chunk starts at first row with s >= courtyardSMax' } : {}),
    }
    chunks.push(chunk)
    totalBytes += g.buf.length; totalVerts += g.verts; totalTris += g.tris
  }
  if (cutS === null && (totalVerts !== 170391 || totalTris !== 312984)) throw new Error('full-visual-source: unexpected totals ' + totalVerts + '/' + totalTris)
  if (cutS !== null) console.log('full-visual-source: courtyardSMax', cutS, 'iCut', iCut, 'suppressed chunk(s) before cut; totals', totalVerts, totalTris)

  const manifest = {
    schemaVersion: SCHEMA,
    generatedAt: worldV2.generatedAt || new Date().toISOString(),
    generator: GEN_REL,
    generatorSha256,
    title: 'B1 G4 full 66-cell same-source visual re-loft (13-column sweep from generated/full-profile.json)',
    status: 'candidate-level same-source visual rebuild; candidate-pending-field-validation; not owner-accepted',
    source: { path: 'generated/full-profile.json', url: 'generated/full-profile.json', sha256: profileSha, bytes: profBuf.length, rows: N, sMax: A.s[N - 1] },
    method: 'reloft-13col-from-full-profile',
    chunkRows: CHUNK_ROWS, columns: COLS,
    lats: profile.lats, crossSectionDy: profile.crossSectionDy,
    material: MATERIAL, textureVariants: VARIANTS, textureUriRoot: TEXTURE_ROOT,
    uv: 'u = lat/4; v = s[i]/4 (candidate arc-length s)',
    normalMethod: 'area-weighted face normals over the full 13042-row grid, then sliced per chunk',
    vertexColour: 'v3 procedural colour(i,j) with candidate riser row darkening, lifted 0.82 + 0.2*c',
    chunkIndexing: 'row index slice: r0=200c, r1=min(13041,200(c+1)); boundary rows shared by both chunks',
    counts: { cells: chunks.length, verts: totalVerts, tris: totalTris, bytes: totalBytes },
    chunks,
    notes: [
      'Replaces only the visual layer of the 66 full cells; collision/guide rows are untouched (same candidate full-profile).',
      'Old v4/corridor/allpaving GLBs remain on disk as read-only superseded source (no longer referenced by full cells).',
      'Cell s ranges are unchanged (mapped raw chunk boundaries); per-cell provenance.arcRange records the exact candidate row arc s.',
    ],
  }
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2) + '\n')
  await writeFile(join(data, MANIFEST_REL), manifestBuf)
  const manifestSha256 = fullSha(manifestBuf)
  const manifestMeta = { url: MANIFEST_REL, sha256: manifestSha256, bytes: manifestBuf.length }

  const visualSource = {
    schemaVersion: SCHEMA,
    mode: 'reloft-13col-from-full-profile',
    generator: GEN_REL,
    generatorSha256,
    source: { url: 'generated/full-profile.json', sha256: profileSha, bytes: profBuf.length, rows: N, sMax: A.s[N - 1] },
    manifest: manifestMeta,
    chunkRows: CHUNK_ROWS, columns: COLS,
    lats: profile.lats, crossSectionDy: profile.crossSectionDy,
    material: MATERIAL, textureVariants: VARIANTS,
    counts: { cells: chunks.length, verts: totalVerts, tris: totalTris, bytes: totalBytes },
    normalMethod: 'area-weighted-global',
  }

  for (let ci = 0; ci < full.cells.length; ci++) {
    const cell = full.cells[ci]
    const chunk = chunks[ci]
    if (chunk.suppressed) {
      cell.layers.visual = null
      cell.stats.visualBytes = 0
      cell.stats.triangles = 0
      cell.contentHash = sha16(JSON.stringify(cell.layers))
      continue
    }
    const rec = await layerRecord(chunk.url, { schemaVersion: 'gltf2', triangles: chunk.tris, artSet: ART_SET, material: MATERIAL })
    // layerRecord recomputes bytes/sha256 via the caller's sha (16-hex); trust it but assert binding.
    if (rec.bytes !== chunk.bytes || rec.sha256 !== chunk.sha256.slice(0, 16)) throw new Error('full-visual-source: layerRecord sha/bytes mismatch for ' + chunk.url)
    cell.layers.visual = {
      format: 'glb', bytes: rec.bytes, records: [rec], triangles: chunk.tris, artSet: ART_SET, material: MATERIAL,
      provenance: { schemaVersion: SCHEMA, method: 'reloft-13col-from-full-profile', source: 'generated/full-profile.json', sourceSha256: profileSha, generator: GEN_REL, chunk: chunk.id, rowRange: chunk.rowRange, arcRange: chunk.arcRange, columns: COLS },
    }
    cell.stats.visualBytes = rec.bytes
    cell.stats.triangles = chunk.tris
    cell.contentHash = sha16(JSON.stringify(cell.layers))
  }

  full.artSet = ART_SET
  full.visualSource = visualSource
  full.sourceIds = [...new Set([...(full.sourceIds || []).filter((x) => x !== 'v4-allpaving-manifest'), 'b1-full-visual-manifest'])]
  if (!full.sourceIds.includes('v4-textures-manifest')) full.sourceIds.push('v4-textures-manifest')
  if (worldV2.v4 && worldV2.v4.full) {
    worldV2.v4.full = { ...worldV2.v4.full, artSet: ART_SET, cells: 66, manifest: MANIFEST_REL, supersedes: 'm12-v4-allpaving', sourceProfile: 'generated/full-profile.json' }
  }
  // source ledger entry (bytes/sha256 computed from the just-written manifest)
  const srcEntry = loadSourceLedgerEntry()
  worldV2.sources = (worldV2.sources || []).filter((s) => s.id !== srcEntry.id)
  worldV2.sources.push({ ...srcEntry, bytes: manifestBuf.length, sha256: sha16(manifestBuf) })
  worldV2.visualSource = visualSource
  return visualSource
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
async function cli() {
  const arg = process.argv[2] || ''
  if (arg === '--help' || arg === '-h') { console.log('usage: node scripts/full-visual-source.mjs [--check|--write]'); return }
  const buf = await readFile(join(DATA, 'generated', 'full-profile.json'))
  const profile = JSON.parse(buf.toString('utf8'))
  if (arg === '--check') {
    const manBuf = await readFile(join(DATA, MANIFEST_REL))
    const man = JSON.parse(manBuf.toString('utf8'))
    let ok = man.schemaVersion === SCHEMA && man.chunks.length === 66 && man.counts.verts === 170391 && man.counts.tris === 312984
    for (const ch of man.chunks) { const b = await readFile(join(DATA, ch.url)); ok = ok && fullSha(b) === ch.sha256 && b.length === ch.bytes }
    const profSha = fullSha(buf)
    ok = ok && man.source.sha256 === profSha
    console.log('full-visual-source --check:', ok ? 'PASS' : 'FAIL', JSON.stringify(man.counts))
    if (!ok) process.exitCode = 1
    return
  }
  if (arg === '--write') {
    const worldPath = join(DATA, 'world.v2.json')
    const worldV2 = JSON.parse(await readFile(worldPath, 'utf8'))
    const vs = await applyFullVisualSource(worldV2, { data: DATA, sha: (b) => fullSha(b).slice(0, 16) })
    worldV2.contentHash = fullSha(Buffer.from(JSON.stringify(worldV2.routes))).slice(0, 16)
    await writeFile(worldPath, JSON.stringify(worldV2, null, 2) + '\n')
    console.log('full-visual-source --write: contentHash', worldV2.contentHash, JSON.stringify(vs.counts))
    return
  }
  const grid = computeFullVisualGrid(profile)
  console.log('full-visual-source: rows', grid.N, 'verts', grid.V, 'chunks', chunkRanges(grid.N).length, 'sMax', profile.arrays.s[grid.N - 1])
  console.log('run via node scripts/build-world.mjs (hooked there) or --write / --check.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli()
