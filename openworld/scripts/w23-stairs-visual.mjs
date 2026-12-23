/**
 * W23 visual: rebuild the `full` route visuals from the W23 full-profile:
 *   - 40 stair-bearing cells: one man18-arc GLB (w23stair_XXX.glb, 6249 steps total) + 13-col paving trims for non-stair rows
 *   - 26 non-stair cells: 13-col paving chunks (new grid, N=19999 rows)
 * Writes public/data/generated/full-visual-w23/*.glb + w23-full-visual-manifest.json, and patches
 * world.v2 / world.v3 full layers (visual only; collision/nav are baked by separate scripts).
 * Usage: node scripts/w23-stairs-visual.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const OUT = join(DATA, 'generated', 'full-visual-w23')
const PROF = join(DATA, 'generated', 'full-profile.json')
const MANPATH = join(DATA, 'v4', 'corridor', 'w23stair-full-manifest.json')
const W2 = join(DATA, 'world.v2.json'), W3 = join(DATA, 'world.v3.json')
const DRY = process.argv.includes('--dry-run')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const profBuf = readFileSync(PROF); const prof = JSON.parse(profBuf.toString('utf8')); const A = prof.arrays; const N = A.s.length
const profileSha = sha256(profBuf)
const manBuf = readFileSync(MANPATH); const man = JSON.parse(manBuf.toString('utf8')); const manSha = sha256(manBuf)
if (man.qa.profileSha256 !== profileSha) throw new Error('W23 visual: manifest profileSha != current')
if (man.chunks.length !== 40 || man.totals.steps !== 6249) throw new Error('W23 visual: manifest shape')
const worldV2 = JSON.parse(readFileSync(W2, 'utf8')); const worldV3 = JSON.parse(readFileSync(W3, 'utf8'))
const full = worldV2.routes.find((r) => r.id === 'full'); if (!full) throw new Error('no full route')
const oldV2 = JSON.parse(readFileSync(join(ROOT, '.tmp', 'pano-w23', 'backup', 'public__data__world.v2.json'), 'utf8'))
const COLS = 13; const VARIANTS = ['granite_paving', 'granite_paving_b', 'granite_paving_c']; const TEXTURE_ROOT = '../../v4/textures/granite_paving/'
const L = prof.lats, DY = prof.crossSectionDy; if (!L || L.length !== COLS || !DY || DY.length !== COLS) throw new Error('lats')
const lb = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m } return lo }
// P2 B courtyard cut: full-visual paving must also be suppressed for s < courtyardSMax (old W16 started at s=284.302).
const CUT_S = full.courtyardSMax ?? full.courtyardCut?.sMax ?? 0
const CUT_ROW = CUT_S > 0 ? lb(A.s, CUT_S) : 0

// ---- 13-col paving grid (adapted from full-visual-source.computeFullVisualGrid; any N) ----
function colorFor(i, j, lat, isRiser) {
  const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
  const a = Math.abs(lat); let r, g, b
  if (a <= 2.3) { const n = (hash(i * 0.73, j * 1.7) - 0.5) * 0.08; r = 0.56 + n; g = 0.55 + n; b = 0.52 + n }
  else if (a <= 3.2) { r = 0.65; g = 0.63; b = 0.58 }
  else { const n = (hash(i * 0.31, j * 2.1) - 0.5) * 0.06; r = 0.33 + n; g = 0.35 + n; b = 0.27 + n }
  if (isRiser && a <= 3.2) { r *= 0.72; g *= 0.72; b *= 0.72 }
  return [0.82 + r * 0.2, 0.82 + g * 0.2, 0.82 + b * 0.2]
}
function computeGrid() {
  const V = N * COLS; const pos = new Float64Array(V * 3), uv = new Float64Array(V * 2), col = new Float64Array(V * 3)
  for (let i = 0; i < N; i++) { const nx = -A.tz[i], nz = A.tx[i]; for (let j = 0; j < COLS; j++) { const k = i * COLS + j; pos[k*3] = A.x[i] + nx * L[j]; pos[k*3+1] = A.y[i] + DY[j]; pos[k*3+2] = A.z[i] + nz * L[j]; uv[k*2] = L[j] / 4; uv[k*2+1] = A.s[i] / 4; const c = colorFor(i, j, L[j], !!A.riser[i]); col[k*3] = c[0]; col[k*3+1] = c[1]; col[k*3+2] = c[2] } }
  const nrm = new Float64Array(V * 3)
  const addTri = (a, b, c) => { const ax = pos[a*3], ay = pos[a*3+1], az = pos[a*3+2], bx = pos[b*3], by = pos[b*3+1], bz = pos[b*3+2], cx = pos[c*3], cy = pos[c*3+1], cz = pos[c*3+2]; const e1x = bx-ax, e1y = by-ay, e1z = bz-az, e2x = cx-ax, e2y = cy-ay, e2z = cz-az; const nx = e1y*e2z - e1z*e2y, ny = e1z*e2x - e1x*e2z, nz = e1x*e2y - e1y*e2x; for (const q of [a,b,c]) { nrm[q*3] += nx; nrm[q*3+1] += ny; nrm[q*3+2] += nz } }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i*COLS+j, b = a+1, c = a+COLS, d = c+1; addTri(a,c,b); addTri(b,c,d) }
  for (let k = 0; k < V; k++) { const l = Math.hypot(nrm[k*3], nrm[k*3+1], nrm[k*3+2]) || 1; nrm[k*3] /= l; nrm[k*3+1] /= l; nrm[k*3+2] /= l }
  return { pos, uv, col, nrm }
}
function writeGlbBuffer(json, bin) { const jb = Buffer.from(JSON.stringify(json), 'utf8'); const jp = (4 - jb.length % 4) % 4, jl = jb.length + jp; const bp = (4 - bin.length % 4) % 4, bl = bin.length + bp; const total = 12 + 8 + jl + (bl > 0 ? 8 + bl : 0); const out = Buffer.alloc(total); out.writeUInt32LE(0x46546c67,0); out.writeUInt32LE(2,4); out.writeUInt32LE(total,8); out.writeUInt32LE(jl,12); out.writeUInt32LE(0x4e4f534a,16); jb.copy(out,20); for(let i=0;i<jp;i++) out[20+jb.length+i]=0x20; const b0=20+jl; out.writeUInt32LE(bl,b0); out.writeUInt32LE(0x004e4942,b0+4); bin.copy(out,b0+8); return out }
function buildPaving(grid, r0, r1, c) {
  if (r1 - r0 < 1) return null
  const { pos, uv, col, nrm } = grid; const nr = r1 - r0 + 1, nv = nr * COLS
  const p = new Float32Array(nv*3), n = new Float32Array(nv*3), u = new Float32Array(nv*2), co = new Float32Array(nv*3)
  for (let i = 0; i < nr; i++) for (let j = 0; j < COLS; j++) { const gi = (r0+i)*COLS+j, li = i*COLS+j; for (let d=0; d<3; d++) { p[li*3+d] = pos[gi*3+d]; n[li*3+d] = nrm[gi*3+d]; co[li*3+d] = col[gi*3+d] } u[li*2] = uv[gi*2]; u[li*2+1] = uv[gi*2+1] }
  const idx = new Uint32Array((nr-1)*(COLS-1)*6); let q=0; for(let i=0;i<nr-1;i++) for(let j=0;j<COLS-1;j++){ const a=i*COLS+j,b=a+1,cc=a+COLS,d=cc+1; idx[q++]=a; idx[q++]=cc; idx[q++]=b; idx[q++]=b; idx[q++]=cc; idx[q++]=d }
  const mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9]; for(let k=0;k<nv;k++) for(let d=0;d<3;d++){ if(p[k*3+d]<mn[d])mn[d]=p[k*3+d]; if(p[k*3+d]>mx[d])mx[d]=p[k*3+d] }
  const mn3=mn.map(v=>Math.floor(v*1000)/1000), mx3=mx.map(v=>Math.ceil(v*1000)/1000)
  const pb=Buffer.from(p.buffer), nb=Buffer.from(n.buffer), ub=Buffer.from(u.buffer), cb=Buffer.from(co.buffer), ib=Buffer.from(idx.buffer); const bin=Buffer.concat([pb,nb,ub,cb,ib])
  let off=0; const bvs=[]; for(const b of [pb,nb,ub,cb,ib]){ bvs.push({buffer:0,byteOffset:off,byteLength:b.length,target:34962}); off+=b.length } bvs[4].target=34963
  const vn=VARIANTS[c % VARIANTS.length]
  const gltf={asset:{version:'2.0',generator:'shuyou-taishan W23 13-col paving chunk'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'W23Paving_'+c,mesh:0}],meshes:[{name:'w23_paving_'+c,primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2,COLOR_0:3},indices:4,material:0}]}],materials:[{name:'v4_paving_slab_all',pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:2},metallicFactor:1,roughnessFactor:1,baseColorFactor:[1,1,1,1]},normalTexture:{index:1,scale:1},doubleSided:true}],accessors:[{bufferView:0,componentType:5126,count:nv,type:'VEC3',min:mn3,max:mx3},{bufferView:1,componentType:5126,count:nv,type:'VEC3'},{bufferView:2,componentType:5126,count:nv,type:'VEC2'},{bufferView:3,componentType:5126,count:nv,type:'VEC3'},{bufferView:4,componentType:5125,count:idx.length,type:'SCALAR'}],bufferViews:bvs,buffers:[{byteLength:bin.length}],textures:[{source:0,sampler:0},{source:1,sampler:0},{source:2,sampler:0}],images:[{uri:TEXTURE_ROOT+vn+'_albedo.png'},{uri:TEXTURE_ROOT+vn+'_normal.png'},{uri:TEXTURE_ROOT+vn+'_orm.png'}],samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}]}
  return { buf: writeGlbBuffer(gltf, bin), verts: nv, tris: idx.length / 3, variant: vn }
}

if (!DRY) mkdirSync(OUT, { recursive: true })
let grid = null
const manByCell = new Map(man.chunks.map((c) => [c.cellId, c]))
const oldCells = new Map((oldV2.routes.find(r=>r.id==='full').cells).map(c=>[c.id,c]))
const cellOut = []; let sumPavTris=0, sumPavBytes=0, sumManTris=0, sumManBytes=0; let nPav=0, nMan=0
for (let ci = 0; ci < full.cells.length; ci++) {
  const cell = full.cells[ci]; const cidx = Number(cell.id.slice(-3)); let r0 = lb(A.s, cell.s[0]); let r1 = lb(A.s, cell.s[1]); if (r1 >= N) r1 = N - 1; if (r1 < r0) r1 = r0
  // W23 fix: honour the courtyard cut prefix (full-000 is nulled below; full-001 must start at s>=CUT_S).
  if (CUT_ROW > r0) r0 = CUT_ROW
  if (cell.id === 'full-000') { cell.layers.visual = null; cell.stats = cell.stats || {}; cell.stats.visualBytes = 0; cell.stats.triangles = 0; cell.stats.w23Steps = 0; cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers))); cellOut.push({ id: cell.id, suppressed: true, reason: 'P2 B courtyard cut' }); continue }
  // stair blocks (rows with stepIdx>=0, contiguous)
  const stairBlocks = []; for (let i = r0; i <= r1;) { if (A.stepIdx[i] >= 0) { let j = i; while (j + 1 <= r1 && A.stepIdx[j + 1] >= 0) j++; stairBlocks.push([i, j]); i = j + 1 } else i++ }
  // non-stair blocks -> paving ranges, extended by one row so seams overlap the stair ends
  let pavBlocks = []; for (let i = r0; i <= r1;) { if (A.stepIdx[i] < 0) { let j = i; while (j + 1 <= r1 && A.stepIdx[j + 1] < 0) j++; pavBlocks.push([Math.max(r0, i - 1), Math.min(r1, j + 1)]); i = j + 1 } else i++ }
  pavBlocks.sort((a,b)=>a[0]-b[0]); const merged=[]; for (const b of pavBlocks) { const l = merged[merged.length-1]; if (l && b[0] <= l[1]) l[1] = Math.max(l[1], b[1]); else merged.push(b.slice()) } pavBlocks = merged
  const recs = []
  const mch = manByCell.get(cell.id) || null
  if (mch) { const rec = { schemaVersion: 'gltf2', triangles: mch.tris, steps: mch.steps, artSet: 'w23-man18-arc', url: mch.file, bytes: mch.bytes, sha256: mch.sha256.slice(0, 16), sFrom: mch.sFrom, sTo: mch.sTo }; recs.push(rec); sumManTris += mch.tris; sumManBytes += mch.bytes; nMan++ }
  if (!grid) grid = computeGrid()
  for (let k = 0; k < pavBlocks.length; k++) { const [a0, a1] = pavBlocks[k]; const g = buildPaving(grid, a0, a1, cidx); if (!g) continue; const fname = 'w23-paving-' + cell.id + '-' + k + '.glb'; if (!DRY) writeFileSync(join(OUT, fname), g.buf); const rec = { schemaVersion: 'gltf2', triangles: g.tris, artSet: 'w23-paving', material: 'v4_paving_slab_all', url: 'generated/full-visual-w23/' + fname, bytes: g.buf.length, sha256: sha16(g.buf), rowFrom: a0, rowTo: a1 }; recs.push(rec); sumPavTris += g.tris; sumPavBytes += g.buf.length; nPav++ }
  recs.sort((a,b)=> ((a.sFrom !== undefined ? a.sFrom : A.s[a.rowFrom]) - (b.sFrom !== undefined ? b.sFrom : A.s[b.rowFrom])))
  const artSetOrdered = [recs.some(r=>r.artSet.startsWith('w23-man18')) ? 'w23-man18-arc' : null, recs.some(r=>r.artSet==='w23-paving') ? 'w23-paving' : null].filter(Boolean).join('+')
  const materials = []; if (recs.some(r=>r.artSet.startsWith('w23-man18'))) materials.push('v4_granite_face_a','v4_granite_face_b','v4_granite_face_c','v4_seam_dirt'); if (recs.some(r=>r.artSet==='w23-paving')) materials.push('v4_paving_slab_all')
  const manual = mch ? { stepFrom: mch.stepFrom, stepTo: mch.stepTo, steps: mch.steps } : null
  const layer = { format: recs.length > 1 ? 'glb-set' : 'glb', bytes: recs.reduce((a,r)=>a+r.bytes,0), records: recs, triangles: recs.reduce((a,r)=>a+r.triangles,0), artSet: artSetOrdered, materials, steps: mch ? mch.steps : 0, provenance: { schemaVersion: 'w23-stairs-visual-1', generator: 'scripts/build-w23-man18-arc.mjs + scripts/w23-stairs-visual.mjs', mode: 'w23-man18-arc + 13col-paving-trims', source: 'generated/full-profile.json', sourceSha256: profileSha, cellId: cell.id, stairBlocks: stairBlocks.length, pavingBlocks: pavBlocks.length, man18: mch ? { file: mch.file, sFrom: mch.sFrom, sTo: mch.sTo, stepFrom: mch.stepFrom, stepTo: mch.stepTo, steps: mch.steps } : null } }
  cell.layers.visual = layer; cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
  cell.stats = cell.stats || {}; cell.stats.visualBytes = layer.bytes; cell.stats.triangles = layer.triangles; cell.stats.w23Steps = layer.steps
  cellOut.push({ id: cell.id, artSet: layer.artSet, records: recs.length, bytes: layer.bytes, triangles: layer.triangles, steps: layer.steps })
}
// world-level metadata
const artSetCounts = {}; for (const c of full.cells) { const a = c.layers.visual ? c.layers.visual.artSet : 'none'; artSetCounts[a] = (artSetCounts[a] || 0) + 1 }
const manifest = { schemaVersion: 'w23-full-visual-1', generatedAt: new Date().toISOString(), generator: 'scripts/w23-stairs-visual.mjs', source: { url: 'generated/full-profile.json', sha256: profileSha, bytes: profBuf.length, rows: N, sMax: A.s[N-1] }, man18: { manifest: 'v4/corridor/w23stair-full-manifest.json', sha256: manSha, bytes: manBuf.length, chunks: 40, steps: 6249 }, columns: COLS, lats: L, crossSectionDy: DY, material: 'v4_paving_slab_all', textureRoot: TEXTURE_ROOT, counts: { cells: full.cells.length, withMan18: nMan, withPaving: nPav, pavTris: sumPavTris, pavBytes: sumPavBytes, manTris: sumManTris, manBytes: sumManBytes, artSetCounts }, cells: cellOut }
const manOut = JSON.stringify(manifest, null, 2) + '\n'
if (!DRY) writeFileSync(join(DATA, 'generated', 'w23-full-visual-manifest.json'), manOut)
const manOutSha = sha16(Buffer.from(manOut)), manOutBytes = Buffer.byteLength(manOut)
full.artSet = 'w23-man18-arc+w23-paving'
full.visualSource = { schemaVersion: 'w23-full-visual-source-1', mode: 'w23-stairs-man18-arc + 13col-paving-trims', generator: 'scripts/w23-stairs-visual.mjs', generatorSha256: sha256(readFileSync(join(ROOT,'scripts','w23-stairs-visual.mjs'))), source: { url: 'generated/full-profile.json', sha256: profileSha, bytes: profBuf.length, rows: N, sMax: A.s[N-1] }, manifest: { url: 'generated/w23-full-visual-manifest.json', sha256: manOutSha, bytes: manOutBytes }, columns: COLS, lats: L, crossSectionDy: DY, counts: { cells: full.cells.length, withMan18: nMan, withPaving: nPav, man18Bytes: sumManBytes, pavingBytes: sumPavBytes, artSetCounts } }
worldV2.w23StairsVisual = { schemaVersion: 'w23-stairs-visual-2', task: 'task-141', generatedAt: new Date().toISOString(), generator: 'scripts/build-w23-man18-arc.mjs + scripts/w23-stairs-visual.mjs', sourceProfile: { url: 'generated/full-profile.json', sha256: profileSha, bytes: profBuf.length, rows: N, sMax: A.s[N-1] }, man18Manifest: { url: 'v4/corridor/w23stair-full-manifest.json', sha256: manSha, bytes: manBuf.length }, visualManifest: { url: 'generated/w23-full-visual-manifest.json', sha256: manOutSha, bytes: manOutBytes }, steps: 6249, newSteps: 4616, existingSteps: 1633, stairSections: 15, stairCells: 40, artSetCounts, counts: { man18Chunks: nMan, pavingChunks: nPav, man18Bytes: sumManBytes, pavingBytes: sumPavBytes, visualBytes: sumManBytes + sumPavBytes, man18Tris: sumManTris, pavingTris: sumPavTris } }
if (worldV2.w16StairsVisual) worldV2.w16StairsVisual = { ...worldV2.w16StairsVisual, supersededBy: 'w23StairsVisual', note: 'W16 18盘 man18 visuals were re-generated in W23 as part of the 40-chunk w23stair man18 arc; old man18arc_*.glb files remain on disk but are no longer referenced by world.v2.' }
// source ledger + sourceIds
const srcId = 'w23-man18-arc-manifest'; const srcPath = 'public/data/v4/corridor/w23stair-full-manifest.json'
worldV2.sources = (worldV2.sources || []).filter(s => s.id !== srcId); worldV2.sources.push({ id: srcId, path: srcPath, role: 'w23-man18-arc-manifest', license: 'MIT-project-original', confidence: 'designed', bytes: manBuf.length, sha256: manSha.slice(0, 16) })
if (!full.sourceIds.includes(srcId)) full.sourceIds.push(srcId)
const vsrcId = 'w23-full-visual-manifest'; const vsrcPath = 'public/data/generated/w23-full-visual-manifest.json'
worldV2.sources = worldV2.sources.filter(s => s.id !== vsrcId); worldV2.sources.push({ id: vsrcId, path: vsrcPath, role: 'w23-full-visual-manifest', license: 'MIT-project-original', confidence: 'designed', bytes: manOutBytes, sha256: sha16(Buffer.from(manOut)) })
if (!full.sourceIds.includes(vsrcId)) full.sourceIds.push(vsrcId)
worldV2.contentHash = sha16(Buffer.from(JSON.stringify(worldV2.routes)))
worldV3.routes = worldV2.routes; worldV3.contentHash = worldV2.contentHash
if (!DRY) { writeFileSync(W2, JSON.stringify(worldV2, null, 2) + '\n'); writeFileSync(W3, JSON.stringify(worldV3, null, 2) + '\n') }
console.log('W23 visuals:', JSON.stringify({ nMan, nPav, sumManBytes, sumPavBytes, sumManTris, sumPavTris, artSetCounts, contentHash: worldV2.contentHash }))
