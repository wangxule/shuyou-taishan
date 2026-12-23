/**
 * w16-stairs-visual.mjs — W16: make the mainline `full` 十八盘 segment show the man18 stone-step + stone-parapet look.
 *
 * Why a new generator instead of re-using man18_000..010.glb directly:
 *   - man18_*.glb were generated from raw source-s geometry (public/v3/corridor/profile.json, same as
 *     public/data/corridor/profile.json).  Current full-profile was arc-reparameterised and then three
 *     fullStairBypasses re-draped/requantised its x/z (max |Δ| 26.25 m).  Direct reuse would float / clip.
 *   - build-w16-man18-arc.mjs regenerates the SAME M22 look (granite_face a/b/c + seam_dirt + parapet)
 *     from the CURRENT full-profile arc-s geometry, split at the full-cell boundaries full-041..full-057.
 *
 * This script:
 *   1) builds two trimmed paving remainders for the partially-stair boundary cells (041 tail, 057 head)
 *      from the same 13-column full-visual grid (same material/UV as the rest of the full route);
 *   2) replaces the visual layer of full-041..full-057 with the man18-arc records (boundary cells keep
 *      a trimming paving record + man18 record);
 *   3) updates stats/contentHash, full.w16StairsVisual, worldV2.w16StairsVisual, source ledger,
 *      and the full route's visual budget (32 MB -> 64 MB; 400 m man18 window is ~35-42 MB) — see notes;
 *   4) copies the same routes/contentHash/visual fields into world.v3.json (attractions untouched).
 *
 * Usage: node scripts/w16-stairs-visual.mjs [--write]   (default: dry-run report only; --write patches world)
 * Writes only: public/data/generated/full-visual/w16-paving-041-tail.glb, w16-paving-057-head.glb,
 *              public/data/world.v2.json, public/data/world.v3.json, evidence/pano-w16/w16-stairs-visual-apply.json.
 * Never touches world-src / collision / guide / gates.
 *
 * RE-RUN NOTE: re-running after build-world rebuilds the world will lose the visual patch; re-run this script
 * (it reads man18arc manifest + current profile).  W8 (site25-y-reprofile) changed full-profile y; this script
 * was written against post-W8 full-profile 2d09eb06… .
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeFullVisualGrid } from './full-visual-source.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const WRITE = process.argv.includes('--write')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (buf) => sha256(buf).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

const profileBuf = readFileSync(join(DATA, 'generated', 'full-profile.json'))
const profileSha = sha256(profileBuf)
const profile = JSON.parse(profileBuf.toString('utf8'))
const A = profile.arrays
const manBuf = readFileSync(join(DATA, 'v4', 'corridor', 'man18arc-full-manifest.json'))
const man = JSON.parse(manBuf.toString('utf8'))
const fvm = readJson(join(DATA, 'generated', 'full-visual-manifest.json'))
const worldPath = join(DATA, 'world.v2.json')
const worldV3Path = join(DATA, 'world.v3.json')
const worldV2 = readJson(worldPath)
const worldV3 = readJson(worldV3Path)
const full = worldV2.routes.find((r) => r.id === 'full')
if (!full) throw new Error('W16: world.v2 has no full route')

// ---- baseline guards: make sure we are patching the geometry the manifest was generated for ----
if (man.qa?.profileSha256 !== profileSha) throw new Error('W16: man18arc manifest profileSha256 ' + man.qa?.profileSha256 + ' != current ' + profileSha)
if (man.chunks.length !== 17) throw new Error('W16: expected 17 chunks')
let firstStep = -1, lastStep = -1
for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) { if (firstStep < 0) firstStep = i; lastStep = i }
const stairS0 = A.s[firstStep], stairS1 = A.s[lastStep]
if (Math.abs(stairS0 - 7913.993299787744) > 1e-6 || Math.abs(stairS1 - 8523.388048157478) > 1e-6) throw new Error('W16: unexpected stair range ' + stairS0 + '..' + stairS1)

// ---- 13-column paving writer (verbatim copy of full-visual-source buildChunkGlb, kept local to avoid
//      touching that generator / its sha256 recorded in full-visual-manifest) ----
const COLS = 13
const PAVING_VARIANTS = ['granite_paving', 'granite_paving_b', 'granite_paving_c']
const PAVING_TEXTURE_ROOT = '../../v4/textures/granite_paving/'
function writeGlbBuffer(json, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4, jsonLen = jsonBuf.length + jsonPad
  const binPad = (4 - (bin.length % 4)) % 4, binLen = bin.length + binPad
  const total = 12 + 8 + jsonLen + (binLen > 0 ? 8 + binLen : 0)
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonLen, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20)
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20
  const b0 = 20 + jsonLen; out.writeUInt32LE(binLen, b0); out.writeUInt32LE(0x004e4942, b0 + 4); bin.copy(out, b0 + 8)
  return out
}
function buildPavingChunkGlb(grid, r0, r1, c) {
  const { pos, uv, col, nrm } = grid
  const nr = r1 - r0 + 1, nv = nr * COLS
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), co = new Float32Array(nv * 3)
  for (let i = 0; i < nr; i++) for (let j = 0; j < COLS; j++) {
    const gi = (r0 + i) * COLS + j, li = i * COLS + j
    for (let d = 0; d < 3; d++) { p[li * 3 + d] = pos[gi * 3 + d]; n[li * 3 + d] = nrm[gi * 3 + d]; co[li * 3 + d] = col[gi * 3 + d] }
    u[li * 2] = uv[gi * 2]; u[li * 2 + 1] = uv[gi * 2 + 1]
  }
  const idx = new Uint32Array((nr - 1) * (COLS - 1) * 6); let q = 0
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
  const vn = PAVING_VARIANTS[c % PAVING_VARIANTS.length]
  const gltf = {
    asset: { version: '2.0', generator: 'shuyou-taishan W16 trimmed full-visual paving (13-column sweep)' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'W16Paving_' + String(c).padStart(3, '0'), mesh: 0 }],
    meshes: [{ name: 'w16_paving_chunk_' + c, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0 }] }],
    materials: [{ name: 'v4_paving_slab_all', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 1, scale: 1 }, doubleSided: true }],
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
      { uri: PAVING_TEXTURE_ROOT + vn + '_albedo.png' },
      { uri: PAVING_TEXTURE_ROOT + vn + '_normal.png' },
      { uri: PAVING_TEXTURE_ROOT + vn + '_orm.png' },
    ],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  }
  return { buf: writeGlbBuffer(gltf, bin), verts: nv, tris: idx.length / 3, variant: vn, mn: mn3, mx: mx3 }
}

// ---- 1) boundary paving trims (full-041 tail before the stairs; full-057 head after the stairs) ----
// full-041 rowRange 8200..8400; stairs start at row 8253 (step0 riser row) / last non-stair row 8252.
// full-057 rowRange 11400..11600; stairs end at row 11518 (last step tread); rows 11519..11600 are post-stair.
const c41 = fvm.chunks.find((c) => c.chunkId === 'full-041')
const c57 = fvm.chunks.find((c) => c.chunkId === 'full-057')
if (!c41 || !c57) throw new Error('W16: full-visual manifest missing 041/057')
const trimDefs = [
  { cellId: 'full-041', r0: c41.rowRange[0], r1: firstStep - 1, c: 41, tag: 'tail', name: 'w16-paving-041-tail.glb' },
  { cellId: 'full-057', r0: lastStep, r1: c57.rowRange[1], c: 57, tag: 'head', name: 'w16-paving-057-head.glb' },
]
let grid = null
const trims = []
for (const td of trimDefs) {
  if (!grid) grid = computeFullVisualGrid(profile)
  const g = buildPavingChunkGlb(grid, td.r0, td.r1, td.c)
  const rel = 'generated/full-visual/' + td.name
  trims.push({ ...td, rel, ...g, bytes: g.buf.length, sha16: sha16(g.buf) })
  console.log('W16 paving trim', td.cellId, td.tag, 'rows', td.r0 + '..' + td.r1, 'arc', A.s[td.r0].toFixed(3) + '..' + A.s[td.r1].toFixed(3), 'verts', g.verts, 'tris', g.tris, 'bytes', g.buf.length)
}

// ---- 2) compose visual layers ----
let budgetChanged = null
const stairCells = man.chunks.map((c) => c.cellId)
const patched = []
for (const ch of man.chunks) {
  const cell = full.cells.find((c) => c.id === ch.cellId)
  if (!cell) throw new Error('W16: full cell missing ' + ch.cellId)
  const rel = ch.file
  const buf = readFileSync(join(DATA, rel))
  if (buf.length !== ch.bytes || sha16(buf) !== ch.sha256.slice(0, 16)) throw new Error('W16: man18arc chunk bytes/sha mismatch ' + rel)
  const manRec = { schemaVersion: 'gltf2', triangles: ch.tris, steps: ch.steps, artSet: 'w16-man18-arc', url: rel, bytes: buf.length, sha256: sha16(buf) }
  const records = [manRec]
  let triangles = ch.tris, bytes = buf.length
  const tr = trims.find((t) => t.cellId === ch.cellId)
  if (tr) {
    const pavRec = { schemaVersion: 'gltf2', triangles: tr.tris, artSet: 'b1-full-visual-source', material: 'v4_paving_slab_all', url: tr.rel, bytes: tr.bytes, sha256: tr.sha16 }
    records.push(pavRec)
    triangles += tr.tris; bytes += tr.bytes
  }
  const format = records.length > 1 ? 'glb-set' : 'glb'
  const visual = {
    format, bytes, records, triangles,
    artSet: records.length > 1 ? 'w16-man18-arc+b1-full-visual-source' : 'w16-man18-arc',
    materials: ['v4_granite_face_a', 'v4_granite_face_b', 'v4_granite_face_c', 'v4_seam_dirt'],
    steps: ch.steps,
    provenance: {
      schemaVersion: 'w16-stairs-visual-1', generator: 'scripts/build-w16-man18-arc.mjs', mode: 'man18-arc-from-full-profile',
      source: 'generated/full-profile.json', sourceSha256: profileSha, chunk: basename(rel), cellId: ch.cellId,
      stepFrom: ch.stepFrom, stepTo: ch.stepTo, sFrom: ch.sFrom, sTo: ch.sTo, centerTopDev: ch.centerTopDev,
      ...(tr ? { pavingTrim: { url: tr.rel, rows: [tr.r0, tr.r1], arc: [Number(A.s[tr.r0].toFixed(3)), Number(A.s[tr.r1].toFixed(3))] } } : {}),
    },
  }
  cell.layers.visual = visual
  cell.stats.visualBytes = bytes
  cell.stats.triangles = triangles
  cell.stats.w16Steps = ch.steps
  cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
  patched.push({ cellId: cell.id, format, bytes, triangles, records: records.map((r) => r.url), steps: ch.steps, sFrom: ch.sFrom, sTo: ch.sTo })
}

// ---- 3) route-level W16 metadata + budgets ----
const w16 = {
  schemaVersion: 'w16-stairs-visual-1', task: 'task-125', generatedAt: new Date().toISOString(),
  generator: 'scripts/build-w16-man18-arc.mjs + scripts/w16-stairs-visual.mjs',
  mode: 'man18-arc-from-full-profile',
  sourceProfile: { url: 'generated/full-profile.json', sha256: profileSha, bytes: profileBuf.length, rows: A.s.length, sMax: A.s[A.s.length - 1] },
  arcRange: { sFrom: Number(stairS0.toFixed(3)), sTo: Number(stairS1.toFixed(3)), lengthM: Number((stairS1 - stairS0).toFixed(3)) },
  steps: 1633, cells: stairCells, count: stairCells.length,
  chunks: 17, verts: man.totals.verts, tris: man.totals.tris, bytes: man.totals.bytes, totalBytesWithTrims: patched.reduce((a, p) => a + p.bytes, 0),
  manifest: { url: 'v4/corridor/man18arc-full-manifest.json', sha256: sha16(manBuf), bytes: manBuf.length },
  originalMan18: { manifest: 'v4/corridor/man18-full-manifest.json', note: 'raw source-s geometry (8251.5..8890.1) for legacy stairs route; NOT used by full route', maxOffsetVsFullM: 26.25 },
  budget: { maxVisualBytes: full.streaming?.budgets?.maxVisualBytes ?? null, maxTotalBytes: full.streaming?.budgets?.maxTotalBytes ?? null },
  notes: [
    'W16: full-041..full-057 visual replaced by man18-arc (same M22 granite_face + seam_dirt + parapet look, generated from current full-profile arc-s x/y/z).',
    'Chunk boundaries = step boundaries; may differ from full-cell s by at most 0.55 m (full-cell boundary rows fall inside steps).',
    'Boundary cells full-041 / full-057 keep trimmed 13-column paving remainders (w16-paving-041-tail / w16-paving-057-head).',
    'collision / navigation / guide / s arrays are untouched.',
  ],
}
worldV2.w16StairsVisual = w16
full.w16StairsVisual = w16
if (!Array.isArray(full.notes)) full.notes = []
const note = 'W16 (task-125): full-041..full-057 use w16 man18-arc visual re-fit to current arc-s geometry (17 chunks, 1633 steps); was b1-full-visual-source paving.'
if (!full.notes.includes(note)) full.notes.push(note)
full.sourceIds = [...new Set([...(full.sourceIds || []), 'w16-man18-arc-manifest'])]
const srcId = 'w16-man18-arc-manifest'
worldV2.sources = (worldV2.sources || []).filter((s) => s.id !== srcId)
worldV2.sources.push({ id: srcId, path: 'public/data/v4/corridor/man18arc-full-manifest.json', role: 'visual-source-manifest', license: 'MIT-project-original', confidence: 'designed', bytes: manBuf.length, sha256: sha16(manBuf) })

// Budget: lookaheadM 300 + behind 100 = up to ~400 m of man18 geometry in the window (~35-42 MB) > old 32 MB maxVisual.
// Raise only the full route visual budget; keep total at 1.5x visual (same ratio as before).
if (full.streaming && full.streaming.budgets) {
  budgetChanged = { before: { ...full.streaming.budgets }, after: null }
  full.streaming.budgets.maxVisualBytes = Math.max(full.streaming.budgets.maxVisualBytes || 0, 64 * 1024 * 1024)
  full.streaming.budgets.maxTotalBytes = Math.max(full.streaming.budgets.maxTotalBytes || 0, 96 * 1024 * 1024)
  budgetChanged.after = { ...full.streaming.budgets }
  w16.budget = { ...budgetChanged.after, before: budgetChanged.before }
}

full.artSet = 'b1-full-visual-source+w16-man18-arc'
worldV2.contentHash = sha16(Buffer.from(JSON.stringify(worldV2.routes)))
worldV2.visualSource = { ...(worldV2.visualSource || {}), w16Stairs: w16 }

// ---- 4) mirror shared fields into world.v3 (keep attractions/attractionsHash/panorama untouched) ----
worldV3.routes = worldV2.routes
worldV3.contentHash = worldV2.contentHash
worldV3.sources = worldV2.sources
worldV3.visualSource = worldV2.visualSource
worldV3.w16StairsVisual = w16

const summary = {
  task: 'task-125', w16, patched, trims: trims.map((t) => ({ cellId: t.cellId, tag: t.tag, url: t.rel, rows: [t.r0, t.r1], arc: [Number(A.s[t.r0].toFixed(3)), Number(A.s[t.r1].toFixed(3))], verts: t.verts, tris: t.tris, bytes: t.bytes, sha256: t.sha16 })),
  budgetChanged, contentHash: worldV2.contentHash,
}
if (WRITE) {
  for (const t of trims) writeFileSync(join(DATA, t.rel), t.buf)
  writeFileSync(worldPath, JSON.stringify(worldV2, null, 2) + '\n')
  writeFileSync(worldV3Path, JSON.stringify(worldV3, null, 2) + '\n')
  summary.worldV2Sha256 = sha256(readFileSync(worldPath)); summary.worldV3Sha256 = sha256(readFileSync(worldV3Path))
  summary.worldV2Sha16 = summary.worldV2Sha256.slice(0, 16); summary.worldV3Sha16 = summary.worldV3Sha256.slice(0, 16)
  mkdirSync(join(ROOT, 'evidence', 'pano-w16'), { recursive: true })
  writeFileSync(join(ROOT, 'evidence', 'pano-w16', 'w16-stairs-visual-apply.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log('W16 --write: patched', patched.length, 'cells; contentHash', worldV2.contentHash, 'budget', JSON.stringify(budgetChanged), 'v2sha16', summary.worldV2Sha16, 'v3sha16', summary.worldV3Sha16)
} else {
  console.log('W16 dry-run: would patch', patched.length, 'cells; contentHash', worldV2.contentHash, 'budget', JSON.stringify(budgetChanged))
}
