#!/usr/bin/env node
/**
 * pano-hlod-batch (task-103): HLOD for the remaining 25 panorama landmarks + bixiaci LOD0
 * simplification, manifest/budget updates, build report.
 *
 * Pipeline (same as daimiao task-101, scripts/pano-lod-hlod.mjs):
 *   HLOD  = 3D vertex-cluster massing of the LOD1 vertex-colour proxy, per-face average vertex
 *           colour (single material + COLOR_0, no textures), <= 2,000 tris; cell = smallest
 *           0.1 m cell with tris <= 2000 (scanned from 0.1 upward per station).
 *   LOD0  = only bixiaci is over the 200k budget (252,554 tris): gentle per-primitive
 *           meshoptimizer simplify (same protections as task-101: <=500-tri prims and
 *           textured quad-soup protected; vegetation hardest; light ratios elsewhere).
 *
 * Inputs : world-src/landmarks/<id>/manifest.json  (+ backup/manifest.original.json)
 *          world-src/landmarks/bixiaci/backup/lod0.original.glb (untouched original)
 *          public/data/landmarks/<id>/lod0.glb
 * Outputs: public/data/landmarks/<id>/hlod.glb   (25 files)
 *          public/data/landmarks/bixiaci/lod0.glb (simplified, backup kept)
 *          world-src/landmarks/<id>/manifest.json  (lods/budget/status/notes)
 *          evidence/pano-hlod-batch/build-report.json
 *
 * Usage: node scripts/pano-hlod-batch.mjs [--only id,id] [--report path]
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { MeshoptSimplifier } from './vendor/meshoptimizer/meshopt_simplifier.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = (...a) => join(ROOT, ...a)
const REL = (p) => relative(ROOT, p).replaceAll('\\', '/')
const argv = process.argv.slice(2)
const opt = (name) => { const p = argv.find((a) => a.startsWith(name + '=')); if (p) return p.slice(name.length + 1); const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null }
const onlyArg = opt('--only')
const ONLY = onlyArg ? onlyArg.split(',').map((s) => s.trim()).filter(Boolean) : null
const REPORT_PATH = opt('--report') ? resolve(ROOT, opt('--report')) : P('evidence', 'pano-hlod-batch', 'build-report.json')

const BUDGET = { lod0TrisMax: 200000, lod1TrisMax: 30000, hlodTrisMax: 2000, textureMaxDim: 2048 }
const TASK = 'task-103'
const BIXIACI = 'bixiaci'
const BIXIACI_ORIGINAL_SHA = '82b692d18c52849ce3ac9ff3009b82ae949f04249bf384fb5d250fab2540a82f'

/**
 * bixiaci LOD0 plan v2 (task-103): only ~21% must go, so most materials stay byte-identical.
 * v1 (uniform 0.765/0.865/0.91 + vegetation 0.425/0.525, 198,728 tris) failed the task-101 A/B bar on
 * the hall close-up (SSIM 0.874, foreground IoU 0.926: statue robes/curtains/lattice degraded) and
 * shanmen (SSIM 0.802, IoU 0.850: foreground pine). v2 keeps all interior/statue/lattice materials
 * 100% intact and cuts mainly the solid-colour paints (paint_teal/paint_blue -> 0.5), roofs (0.85/0.9)
 * and vegetation more gently (bark 0.6, leaf_pine 0.7) -> 196,340 tris; A/B min SSIM 0.957 / IoU 0.996.
 */
export const BIXIACI_PLAN = Object.freeze({
  smallPrimMaxTris: 500,
  vegetationBark: 0.6,
  vegetationLeaf: 0.7,
  structureSolid: 1.0,
  connectedTextured: 1.0,
  roofYellow: 0.9,
  roofGrey: 0.85,
  ratioOverrides: { paint_teal: 0.5, paint_blue: 0.5, roof_bronze: 0.85 },
})

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d
const bboxOf = (arr) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { const v = arr[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v }
  return { min: mn.map((v) => round(v, 4)), max: mx.map((v) => round(v, 4)) }
}
const bboxDelta = (a, b) => [0, 1, 2].map((k) => round(Math.max(Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])), 4))
const jsonRead = async (p) => JSON.parse(await readFile(p, 'utf8'))
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

// ---------------------------------------------------------------------------
// geometry gathering (same conventions as scripts/pano-lod-hlod.mjs)
// ---------------------------------------------------------------------------
function gatherGeometry(root) {
  const V = [], T = [], TC = []
  let cid = 0, nodes = 0, nonIdentityWorldNodes = 0
  for (const node of root.listNodes().filter((n) => n.getMesh())) {
    nodes++
    const wm = node.getWorldMatrix()
    const isId = wm.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-6)
    if (!isId) nonIdentityWorldNodes++
    for (const p of node.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION')?.getArray()
      const idx = p.getIndices()?.getArray()
      if (!pos || !idx) throw new Error('primitive without POSITION/indices in ' + node.getName())
      const base = V.length / 3
      for (let i = 0; i < pos.length; i += 3) V.push(pos[i], pos[i + 1], pos[i + 2])
      for (let i = 0; i < idx.length; i += 3) { T.push(base + idx[i], base + idx[i + 1], base + idx[i + 2]); TC.push(cid) }
      cid++
    }
  }
  return { V, T, TC, prims: cid, meshNodes: nodes, nonIdentityWorldNodes }
}

function countHlod(geom, cell) {
  const { V, T, TC } = geom
  const cmap = new Map(); const vc = new Int32Array(V.length / 3); let n = 0
  for (let i = 0; i < V.length; i += 3) {
    const k = Math.floor(V[i] / cell) + ',' + Math.floor(V[i + 1] / cell) + ',' + Math.floor(V[i + 2] / cell)
    let c = cmap.get(k); if (c === undefined) { c = n++; cmap.set(k, c) }
    vc[i / 3] = c
  }
  const seen = new Set(); let cnt = 0
  for (let i = 0; i < T.length; i += 3) {
    const a = vc[T[i]], b = vc[T[i + 1]], c = vc[T[i + 2]]
    if (a === b || b === c || a === c) continue
    const s = [a, b, c].sort((x, y) => x - y)
    const key = s[0] + ',' + s[1] + ',' + s[2] + '|' + TC[i / 3]
    if (seen.has(key)) continue
    seen.add(key); cnt++
  }
  return { clusters: n, tris: cnt }
}

function gatherLod1Geometry(root) {
  const V = [], T = [], COL = []
  let prims = 0
  for (const node of root.listNodes().filter((n) => n.getMesh())) for (const p of node.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION')?.getArray()
    const colAcc = p.getAttribute('COLOR_0')
    const idx = p.getIndices()?.getArray()
    if (!pos || !idx) throw new Error('LOD1 primitive without POSITION/indices')
    if (!colAcc) throw new Error('LOD1 primitive without COLOR_0 (HLOD source must be a vertex-colour proxy)')
    const col = colAcc.getArray(); const ncomp = col.length / colAcc.getCount()
    const base = V.length / 3
    for (let i = 0; i < pos.length; i += 3) V.push(pos[i], pos[i + 1], pos[i + 2])
    for (let i = 0; i < colAcc.getCount(); i++) COL.push(col[i * ncomp], col[i * ncomp + 1], col[i * ncomp + 2])
    for (let i = 0; i < idx.length; i += 3) T.push(base + idx[i], base + idx[i + 1], base + idx[i + 2])
    prims++
  }
  return { V, T, COL, TC: new Array(T.length / 3).fill(0), prims, meshNodes: root.listNodes().filter((n) => n.getMesh()).length, verts: V.length / 3, tris: T.length / 3 }
}

async function textureStats(root) {
  let maxDim = 0, imageBytes = 0, count = 0; const over = []
  for (const t of root.listTextures()) {
    const buf = Buffer.from(t.getImage()); imageBytes += buf.length; count++
    try {
      const m = await sharp(buf).metadata(); const d = Math.max(m.width || 0, m.height || 0)
      if (d > maxDim) maxDim = d
      if (d > BUDGET.textureMaxDim) over.push((t.getName() || '?') + ' ' + m.width + 'x' + m.height)
    } catch (e) { over.push('unreadable ' + (t.getName() || '?') + ': ' + String(e).slice(0, 60)) }
  }
  return { maxDim, imageBytes, count, over }
}

// ---------------------------------------------------------------------------
// HLOD: vertex-cluster massing proxy (same algorithm as task-101 buildHlod)
// ---------------------------------------------------------------------------
async function buildHlod(id, lod1Path, outPath, cellM, geom) {
  const { V, T, COL } = geom
  const bboxIn = bboxOf(V)
  const cell = cellM
  const cmap = new Map(); const vc = new Uint32Array(V.length / 3); const cl = []; let n = 0
  for (let i = 0; i < V.length; i += 3) {
    const k = Math.floor(V[i] / cell) + ',' + Math.floor(V[i + 1] / cell) + ',' + Math.floor(V[i + 2] / cell)
    let c = cmap.get(k); if (c === undefined) { c = n++; cmap.set(k, c); cl.push({ x: 0, y: 0, z: 0, n: 0 }) }
    const o = cl[c]; o.x += V[i]; o.y += V[i + 1]; o.z += V[i + 2]; o.n++; vc[i / 3] = c
  }
  const P = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const o = cl[i]; P[i * 3] = o.x / o.n; P[i * 3 + 1] = o.y / o.n; P[i * 3 + 2] = o.z / o.n }
  const seen = new Set(); const P2 = [], C2 = [], N2 = [], I2 = []
  let skipped = 0
  for (let i = 0; i < T.length; i += 3) {
    const a = vc[T[i]], b = vc[T[i + 1]], c = vc[T[i + 2]]
    if (a === b || b === c || a === c) { skipped++; continue }
    const key = [a, b, c].sort((x, y) => x - y).join(',')
    if (seen.has(key)) { skipped++; continue }
    seen.add(key)
    const ia = T[i], ib = T[i + 1], ic = T[i + 2]
    const cr = (COL[ia * 3] + COL[ib * 3] + COL[ic * 3]) / 3
    const cg = (COL[ia * 3 + 1] + COL[ib * 3 + 1] + COL[ic * 3 + 1]) / 3
    const cb = (COL[ia * 3 + 2] + COL[ib * 3 + 2] + COL[ic * 3 + 2]) / 3
    const A = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], B = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], Cc = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    for (const o of [a, b, c]) { P2.push(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]); C2.push(cr, cg, cb, 1); N2.push(nx, ny, nz); I2.push(I2.length) }
  }
  const d2 = new Document(); const buf2 = d2.createBuffer()
  const posAcc = d2.createAccessor().setType('VEC3').setBuffer(buf2).setArray(new Float32Array(P2))
  const colAcc = d2.createAccessor().setType('VEC4').setBuffer(buf2).setArray(new Float32Array(C2))
  const norAcc = d2.createAccessor().setType('VEC3').setBuffer(buf2).setArray(new Float32Array(N2))
  const idxAcc = d2.createAccessor().setType('SCALAR').setBuffer(buf2).setArray(new Uint32Array(I2))
  const hlodMatName = 'HLOD_' + id + '_Massing'
  const mat = d2.createMaterial(hlodMatName).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.9).setDoubleSided(true)
  const prim = d2.createPrimitive().setAttribute('POSITION', posAcc).setAttribute('NORMAL', norAcc).setAttribute('COLOR_0', colAcc).setIndices(idxAcc).setMaterial(mat)
  const mesh = d2.createMesh(hlodMatName).addPrimitive(prim)
  d2.createScene('HLOD').addChild(d2.createNode(hlodMatName).setMesh(mesh))
  const io3 = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  await io3.write(outPath, d2)
  const out = await readFile(outPath)
  const rb = await io3.read(outPath); const rr = rb.getRoot()
  let tris = 0; const pp = []; let rbSem = null
  for (const m of rr.listMeshes()) for (const p of m.listPrimitives()) { tris += p.getIndices().getCount() / 3; rbSem = p.listSemantics(); const a = p.getAttribute('POSITION').getArray(); for (let i = 0; i < a.length; i++) pp.push(a[i]) }
  const bboxOut = bboxOf(pp)
  const delta = bboxDelta(bboxIn, bboxOut)
  const ext = [0, 1, 2].map((k) => bboxIn.max[k] - bboxIn.min[k])
  const shrinkPct = [0, 1, 2].map((k) => round(ext[k] > 0 ? (delta[k] / ext[k]) * 100 : 0, 2))
  return {
    file: { path: REL(outPath), bytes: out.length, sha256: sha256(out).slice(0, 16), sha256Full: sha256(out) },
    kind: 'hlod-vertex-cluster-massing', sourceLod: 'lod1', cellM: cell, clusters: n, triangles: tris, vertices: P2.length / 3,
    materials: rr.listMaterials().length, textures: rr.listTextures().length,
    vertexColors: rbSem.includes('COLOR_0'), materialName: hlodMatName, bbox: bboxOut, bboxIn, bboxDelta: delta, bboxShrinkPct: shrinkPct,
    sourceTriangles: geom.tris, sourceVertices: geom.verts, trianglesBeforeClusterDedupe: T.length / 3, skippedByClusterDedupe: skipped,
  }
}

// ---------------------------------------------------------------------------
// bixiaci LOD0 simplification (same protection scheme / code shape as task-101)
// ---------------------------------------------------------------------------
function pickBixiaciRatio(nodeName, matName, tex, vpt, tris) {
  const p = BIXIACI_PLAN
  if (tris <= p.smallPrimMaxTris) return 1.0
  if (p.ratioOverrides && p.ratioOverrides[matName] !== undefined) return p.ratioOverrides[matName]
  if (nodeName.startsWith('Vegetation_')) {
    if (matName === 'bark') return p.vegetationBark
    if (matName.startsWith('leaf_')) return p.vegetationLeaf
    return p.vegetationBark
  }
  if (!tex) return p.structureSolid
  if (vpt < 1.5) {
    if (matName === 'roof_yellow') return p.roofYellow
    if (matName === 'roof_grey') return p.roofGrey
    return p.connectedTextured
  }
  return 1.0 // textured quad soup: protected
}

function compact(indices, pos, nor, uv) {
  const map = new Int32Array(pos.length / 3).fill(-1); const order = []
  for (let i = 0; i < indices.length; i++) { const v = indices[i]; if (map[v] === -1) { map[v] = order.length; order.push(v) } }
  const idx = new Uint32Array(indices.length); for (let i = 0; i < indices.length; i++) idx[i] = map[indices[i]]
  const n = order.length; const p = new Float32Array(n * 3), nn = new Float32Array(n * 3), uu = new Float32Array(n * 2)
  for (let j = 0; j < n; j++) { const v = order[j]; p[j * 3] = pos[v * 3]; p[j * 3 + 1] = pos[v * 3 + 1]; p[j * 3 + 2] = pos[v * 3 + 2]; nn[j * 3] = nor[v * 3]; nn[j * 3 + 1] = nor[v * 3 + 1]; nn[j * 3 + 2] = nor[v * 3 + 2]; uu[j * 2] = uv[v * 2]; uu[j * 2 + 1] = uv[v * 2 + 1] }
  return { idx, pos: p, nor: nn, uv: uu, n }
}

async function simplifyBixiaci() {
  const origPath = P('world-src', 'landmarks', BIXIACI, 'backup', 'lod0.original.glb')
  const outPath = P('public', 'data', 'landmarks', BIXIACI, 'lod0.glb')
  const origBuf = await readFile(origPath)
  const origSha = sha256(origBuf)
  if (origSha !== BIXIACI_ORIGINAL_SHA) throw new Error('bixiaci original backup sha mismatch: ' + origSha)
  const doc = await io.read(origPath)
  const root = doc.getRoot()
  const perNode = {}; const perMaterial = {}
  let trisIn = 0, trisOut = 0, prims = 0, weldedPrims = 0, protectedPrims = 0, protectedTris = 0
  const posBefore = []
  for (const node of root.listNodes().filter((n) => n.getMesh())) {
    const name = node.getName(); let nIn = 0, nOut = 0
    for (const prim of node.getMesh().listPrimitives()) {
      const posAcc = prim.getAttribute('POSITION'), norAcc = prim.getAttribute('NORMAL'), uvAcc = prim.getAttribute('TEXCOORD_0'), idxAcc = prim.getIndices()
      const pos = posAcc.getArray(), nor = norAcc.getArray(), uv = uvAcc.getArray(), idx = idxAcc.getArray()
      if (!nor || !uv) throw new Error('bixiaci prim missing NORMAL/TEXCOORD_0: ' + name)
      const tris = idx.length / 3; const mat = prim.getMaterial()?.getName() ?? ''
      const tex = !!prim.getMaterial()?.getBaseColorTexture(); const vpt = pos.length / 3 / tris
      const ratio = pickBixiaciRatio(name, mat, tex, vpt, tris)
      nIn += tris; perMaterial[mat] = perMaterial[mat] || { in: 0, out: 0 }; perMaterial[mat].in += tris
      if (ratio >= 1) { nOut += tris; protectedPrims++; protectedTris += tris; perMaterial[mat].out += tris; prims++; continue }
      const target = Math.max(1, Math.floor(tris * ratio))
      let outIdx, attrs
      if (vpt >= 1.5) {
        weldedPrims++
        const map = new Map(), wpos = [], rep = []; const widx = new Uint32Array(idx.length)
        for (let i = 0; i < idx.length; i++) { const v = idx[i]; const key = Math.round(pos[v * 3] * 1e4) + ',' + Math.round(pos[v * 3 + 1] * 1e4) + ',' + Math.round(pos[v * 3 + 2] * 1e4); let w = map.get(key); if (w === undefined) { w = rep.length; map.set(key, w); rep.push(v); wpos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) } widx[i] = w }
        const wp = new Float32Array(wpos)
        const [wout] = MeshoptSimplifier.simplify(widx, wp, 3, target * 3, 1.0, [])
        const wn = new Float32Array(rep.length * 3), wu = new Float32Array(rep.length * 2)
        for (let i = 0; i < rep.length; i++) { const v = rep[i]; wn[i * 3] = nor[v * 3]; wn[i * 3 + 1] = nor[v * 3 + 1]; wn[i * 3 + 2] = nor[v * 3 + 2]; wu[i * 2] = uv[v * 2]; wu[i * 2 + 1] = uv[v * 2 + 1] }
        attrs = { pos: wp, nor: wn, uv: wu }; outIdx = wout
      } else {
        const [o] = MeshoptSimplifier.simplify(new Uint32Array(idx), pos, 3, target * 3, 1.0, [])
        attrs = { pos, nor, uv }; outIdx = o
      }
      const c = compact(outIdx, attrs.pos, attrs.nor, attrs.uv)
      const newPos = doc.createAccessor().setType('VEC3').setArray(c.pos)
      const newNor = doc.createAccessor().setType('VEC3').setArray(c.nor)
      const newUv = doc.createAccessor().setType('VEC2').setArray(c.uv)
      const newIdx = doc.createAccessor().setType('SCALAR').setArray(c.idx)
      prim.setAttribute('POSITION', newPos); prim.setAttribute('NORMAL', newNor); prim.setAttribute('TEXCOORD_0', newUv); prim.setIndices(newIdx)
      for (const a of [posAcc, norAcc, uvAcc, idxAcc]) a.dispose()
      nOut += c.idx.length / 3; perMaterial[mat].out += c.idx.length / 3; prims++
    }
    perNode[name] = { trisIn: nIn, trisOut: nOut, ratio: round(nOut / nIn, 4) }
    trisIn += nIn; trisOut += nOut
  }
  await io.write(outPath, doc)
  const buf = await readFile(outPath)
  const rb = await io.read(outPath); const rr = rb.getRoot()
  let rbTris = 0, rbVerts = 0; const allPos = []
  for (const m of rr.listMeshes()) for (const p of m.listPrimitives()) { rbTris += p.getIndices().getCount() / 3; const a = p.getAttribute('POSITION').getArray(); rbVerts += a.length / 3; for (let i = 0; i < a.length; i++) allPos.push(a[i]) }
  return {
    file: { path: REL(outPath), bytes: buf.length, sha256: sha256(buf).slice(0, 16), sha256Full: sha256(buf) },
    triangles: rbTris, vertices: rbVerts, prims, weldedPrims, protectedPrims, protectedTris,
    meshes: rr.listMeshes().length, nodes: rr.listNodes().filter((n) => n.getMesh()).length,
    materials: rr.listMaterials().length, textures: rr.listTextures().length,
    bbox: bboxOf(allPos), perNode, perMaterial, trisIn, trisOut,
    original: { path: REL(origPath), bytes: origBuf.length, sha256: origSha, sha256Full: origSha, triangles: 252554 },
  }
}

// ---------------------------------------------------------------------------
// manifest / budget update
// ---------------------------------------------------------------------------
function buildViolations(actual, targets) {
  const v = []
  if (actual.lod0Triangles > targets.lod0TrisMax) v.push('lod0Triangles ' + actual.lod0Triangles + ' > ' + targets.lod0TrisMax)
  if (actual.lod1Triangles > targets.lod1TrisMax) v.push('lod1Triangles ' + actual.lod1Triangles + ' > ' + targets.lod1TrisMax)
  if (actual.hlodTriangles > targets.hlodTrisMax) v.push('hlodTriangles ' + actual.hlodTriangles + ' > ' + targets.hlodTrisMax)
  if (actual.textureMaxDimension > targets.textureMaxDim) v.push('textureMaxDimension ' + actual.textureMaxDimension + ' > ' + targets.textureMaxDim)
  return v
}

function updateManifest(origMan, id, hlod, lod0, tex) {
  const man = structuredClone(origMan)
  const prevLod0 = structuredClone(man.lods.lod0)
  const prevHlod = structuredClone(man.lods.hlod)
  const prevStatus = man.status
  const prevActual = structuredClone(man.budget.actual)
  const targets = man.budget.targets
  if (id === BIXIACI) {
    man.lods.lod0 = {
      state: 'ready', url: 'landmarks/bixiaci/lod0.glb', bytes: lod0.file.bytes, triangles: lod0.triangles,
      sha256: lod0.file.sha256, sha256Full: lod0.file.sha256Full, worldBaked: true,
      source: 'scripts/pano-hlod-batch.mjs — meshoptimizer per-primitive simplify of world-src/landmarks/bixiaci/backup/lod0.original.glb',
      derivation: { task: TASK, script: 'scripts/pano-hlod-batch.mjs', method: 'meshoptimizer simplify (weld-by-position for solid-colour quad soup; protected small + textured-quad-soup prims; gentle budget-tuned ratios)', plan: BIXIACI_PLAN },
      original: { path: 'world-src/landmarks/bixiaci/backup/lod0.original.glb', bytes: lod0.original.bytes, triangles: lod0.original.triangles, sha256Full: lod0.original.sha256Full },
    }
  }
  man.lods.hlod = {
    state: 'ready', url: 'landmarks/' + id + '/hlod.glb', bytes: hlod.file.bytes, triangles: hlod.triangles,
    sha256: hlod.file.sha256, sha256Full: hlod.file.sha256Full, worldBaked: true,
    kind: hlod.kind, sourceLod: 'lod1', cellM: hlod.cellM, clusters: hlod.clusters, vertexColors: true, textures: 0,
    source: 'scripts/pano-hlod-batch.mjs — 3D vertex clustering of the LOD1 vertex-colour proxy, per-face average vertex colour',
    note: 'Far-distance massing proxy only (' + hlod.cellM + ' m cells; blocky). Built from the LOD1 proxy (single material + COLOR_0) rather than the full LOD0, because LOD0-level clustering leaves sparse floating triangles. Not loaded by the current landmarkRuntime (it loads lod0/lod1 only) — HLOD is contract/budget-complete, runtime wiring pending.',
  }
  const actual = {
    ...prevActual,
    lod0Triangles: lod0.triangles, lod1Triangles: man.lods.lod1.triangles, hlodTriangles: hlod.triangles,
    textureMaxDimension: tex.maxDim, lod0Bytes: lod0.file.bytes, lod1Bytes: man.lods.lod1.bytes,
    imageBytes: tex.imageBytes, hlodBytes: hlod.file.bytes,
  }
  man.budget.actual = actual
  man.budget.violations = buildViolations(actual, targets)
  man.budget.before = { status: prevStatus, lod0: prevLod0, hlod: prevHlod }
  man.budget.note = id === BIXIACI
    ? 'task-103 (2026-12-20): LOD0 252,554 -> ' + lod0.triangles + ' tris (<=200k) via scripts/pano-hlod-batch.mjs; HLOD 0 -> ' + hlod.triangles + ' (<=2k, cellM ' + hlod.cellM + '). budget.actual textureMaxDimension now measured (' + tex.maxDim + '). Remaining violations: ' + (man.budget.violations.length ? man.budget.violations.join('; ') : 'none') + '. Original lod0 preserved byte-identically under world-src/landmarks/bixiaci/backup/.'
    : 'task-103 (2026-12-20): HLOD 0 -> ' + hlod.triangles + ' tris (<=2k, cellM ' + hlod.cellM + ') via scripts/pano-hlod-batch.mjs; LOD0 unchanged (' + lod0.triangles + ' tris). budget.actual textureMaxDimension now measured (' + tex.maxDim + '). Remaining violations: ' + (man.budget.violations.length ? man.budget.violations.join('; ') : 'none') + '.'
  man.status = 'ready'
  man.notes = [...(man.notes || [])]
  const suffix = id === BIXIACI
    ? ' LOD0 simplified 252,554 -> ' + lod0.triangles + ' tris (' + lod0.file.bytes + ' B, sha256 ' + lod0.file.sha256 + '); backup: world-src/landmarks/bixiaci/backup/lod0.original.glb. A/B: evidence/pano-hlod-batch/ab/.'
    : ''
  man.notes.push('task-103 LOD/HLOD batch (2026-12-20): hlod.glb added (' + hlod.kind + ' from LOD1 proxy, ' + hlod.triangles + ' tris, cellM ' + hlod.cellM + ', ' + hlod.file.bytes + ' B, sha256 ' + hlod.file.sha256 + '); status ' + prevStatus + ' -> ready.' + suffix + ' Remaining budget: ' + (man.budget.violations.length ? man.budget.violations.join('; ') : 'none') + '. report docs/plans/PANORAMA-LOD-HLOD.md; evidence/pano-hlod-batch/.')
  return man
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
await MeshoptSimplifier.ready
const stationsDoc = await jsonRead(P('world-src', 'route-stations.json'))
const ALL_IDS = stationsDoc.stations.map((s) => s.id)
let batchIds = ALL_IDS.filter((id) => id !== 'daimiao')
if (ONLY) { for (const s of ONLY) if (!batchIds.includes(s)) throw new Error('bad --only id: ' + s); batchIds = batchIds.filter((id) => ONLY.includes(id)) }
if (batchIds.length === 0) throw new Error('no ids selected')
console.log('[pano-hlod-batch] ' + batchIds.length + ' station(s): ' + batchIds.join(','))

const report = {
  schemaVersion: 'pano-hlod-batch-report-1', task: TASK, generatedAt: new Date().toISOString(),
  generator: 'scripts/pano-hlod-batch.mjs', budget: BUDGET, plan: { hlodSource: 'lod1 vertex-colour proxy', hlodCellRule: 'scan 0.1,0.2,... first cell with cluster-deduped tris <= 2000', bixiaciPlan: BIXIACI_PLAN },
  stations: [], counts: null, checks: null,
}

for (const id of batchIds) {
  const t0 = Date.now()
  const manifestPath = P('world-src', 'landmarks', id, 'manifest.json')
  const backupDir = P('world-src', 'landmarks', id, 'backup')
  const backupManifestPath = join(backupDir, 'manifest.original.json')
  await mkdir(backupDir, { recursive: true })
  try { await stat(backupManifestPath) } catch { await copyFile(manifestPath, backupManifestPath) }
  const origManBuf = await readFile(backupManifestPath)
  const origMan = JSON.parse(origManBuf.toString('utf8'))
  if (origMan.stationId !== id) throw new Error(id + ': backup manifest stationId mismatch')

  const lod0Path = P('public', 'data', 'landmarks', id, 'lod0.glb')
  const hlodPath = P('public', 'data', 'landmarks', id, 'hlod.glb')
  const entry = { id, order: origMan.order, name: origMan.name, previousStatus: origMan.status, statusAfter: null, lod0: null, hlod: null, budget: null, timings: {} }

  let lod0Stats = null
  if (id === BIXIACI) {
    const ta = Date.now()
    lod0Stats = await simplifyBixiaci()
    entry.timings.simplifyMs = Date.now() - ta
    entry.lod0 = { changed: true, before: { bytes: origMan.lods.lod0.bytes, triangles: origMan.lods.lod0.triangles, sha256: origMan.lods.lod0.sha256, sha256Full: origMan.lods.lod0.sha256Full }, after: lod0Stats.file, triangles: lod0Stats.triangles, vertices: lod0Stats.vertices, prims: lod0Stats.prims, weldedPrims: lod0Stats.weldedPrims, protectedPrims: lod0Stats.protectedPrims, protectedTris: lod0Stats.protectedTris, nodes: lod0Stats.nodes, materials: lod0Stats.materials, textures: lod0Stats.textures, bbox: lod0Stats.bbox, perNode: lod0Stats.perNode, perMaterial: lod0Stats.perMaterial }
    entry.lod0.readback = { triangles: lod0Stats.triangles, vertices: lod0Stats.vertices, prims: lod0Stats.prims, nodes: lod0Stats.nodes, materials: lod0Stats.materials, textures: lod0Stats.textures }
    if (lod0Stats.triangles > BUDGET.lod0TrisMax) throw new Error(id + ': LOD0 still over budget: ' + lod0Stats.triangles)
    const shaLod0 = sha256(await readFile(lod0Path))
    if (shaLod0 !== lod0Stats.file.sha256Full) throw new Error(id + ': simplified lod0 sha mismatch')
  } else {
    entry.lod0 = { changed: false, before: { bytes: origMan.lods.lod0.bytes, triangles: origMan.lods.lod0.triangles, sha256: origMan.lods.lod0.sha256, sha256Full: origMan.lods.lod0.sha256Full }, after: { path: REL(lod0Path), bytes: origMan.lods.lod0.bytes, sha256: origMan.lods.lod0.sha256, sha256Full: origMan.lods.lod0.sha256Full }, triangles: origMan.lods.lod0.triangles }
    const shaLod0 = sha256(await readFile(lod0Path))
    if (shaLod0 !== origMan.lods.lod0.sha256Full) throw new Error(id + ': LOD0 unchanged expected but sha differs: ' + shaLod0)
  }
  const lod0Info = id === BIXIACI ? lod0Stats : { triangles: origMan.lods.lod0.triangles, file: entry.lod0.after }

  // LOD0 is read for texture budget stats + world-matrix sanity only (HLOD source = LOD1 proxy).
  const lod0Doc = await io.read(lod0Path)
  const lod0Root = lod0Doc.getRoot()
  const geom = gatherGeometry(lod0Root)
  if (geom.nonIdentityWorldNodes) throw new Error(id + ': ' + geom.nonIdentityWorldNodes + ' mesh nodes have non-identity world matrix — HLOD assumes world-baked coords')
  const tex = await textureStats(lod0Root)
  entry.texture = tex

  // task-103 HLOD source = LOD1 vertex-colour proxy (single material + COLOR_0). Clustering the full
  // LOD0 (foliage + roof fragments) at <=2k leaves sparse floating triangles; the LOD1 proxy already
  // drops micro detail and yields a recognisably blocky far-distance massing (preview evidence).
  const lod1Path = P('public', 'data', 'landmarks', id, 'lod1.glb')
  const lod1Doc = await io.read(lod1Path)
  const lod1Root = lod1Doc.getRoot()
  if (lod1Root.listMaterials().length !== 1 || lod1Root.listTextures().length !== 0) throw new Error(id + ': LOD1 is not a single untextured material proxy')
  const geom1 = gatherLod1Geometry(lod1Root)
  let cellM = null
  for (let c = 1; c <= 100; c++) {
    const r = countHlod(geom1, c / 10)
    if (r.tris <= BUDGET.hlodTrisMax) { cellM = c / 10; entry.hlodCellScan = { cell: cellM, tris: r.tris, clusters: r.clusters, scanStart: 0.1, step: 0.1 }; break }
  }
  if (!cellM) throw new Error(id + ': no LOD1 hlod cell <= 2000')
  entry.hlodSource = { lod: 'lod1', triangles: geom1.tris, vertices: geom1.verts, materials: lod1Root.listMaterials().length, textures: 0, vertexColors: true }

  const ta = Date.now()
  const hlod = await buildHlod(id, lod1Path, hlodPath, cellM, geom1)
  entry.timings.hlodMs = Date.now() - ta
  if (hlod.triangles > BUDGET.hlodTrisMax) throw new Error(id + ': HLOD over budget: ' + hlod.triangles)
  if (!hlod.vertexColors) throw new Error(id + ': HLOD missing COLOR_0')
  if (hlod.materials !== 1 || hlod.textures !== 0) throw new Error(id + ': HLOD must be a single untextured material')
  entry.hlod = hlod

  const newMan = updateManifest(origMan, id, hlod, lod0Info, tex)
  await writeFile(manifestPath, JSON.stringify(newMan, null, 2) + '\n')
  entry.statusAfter = newMan.status
  entry.budget = { actual: newMan.budget.actual, violations: newMan.budget.violations, targets: newMan.budget.targets }
  entry.manifest = { path: REL(manifestPath), bytes: (await stat(manifestPath)).size, sha256: sha256(await readFile(manifestPath)), originalBackup: REL(backupManifestPath), originalSha256: sha256(origManBuf) }
  entry.durationMs = Date.now() - t0
  report.stations.push(entry)
  console.log('[pano-hlod-batch] ' + id + ': hlod ' + hlod.triangles + ' tris cell ' + cellM + '; lod0 ' + (id === BIXIACI ? (origMan.lods.lod0.triangles + ' -> ' + lod0Stats.triangles) : String(entry.lod0.triangles)) + '; violations ' + JSON.stringify(newMan.budget.violations) + '; status ' + entry.statusAfter + ' (' + (entry.durationMs / 1000).toFixed(1) + 's)')
  await mkdir(dirname(REPORT_PATH), { recursive: true })
  await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n')
}

report.plan.hlodCellPlan = Object.fromEntries(report.stations.map((s) => [s.id, s.hlod.cellM]))
report.counts = {
  stations: report.stations.length,
  hlodReady: report.stations.filter((s) => s.hlod && s.hlod.triangles <= BUDGET.hlodTrisMax).length,
  hlodMaxTriangles: Math.max(...report.stations.map((s) => s.hlod.triangles)),
  hlodMinTriangles: Math.min(...report.stations.map((s) => s.hlod.triangles)),
  statusReady: report.stations.filter((s) => s.statusAfter === 'ready').length,
  budgetViolations: report.stations.reduce((n, s) => n + s.budget.violations.length, 0),
  zeroViolationStations: report.stations.filter((s) => s.budget.violations.length === 0).length,
}
report.checks = {
  allHlodWithin2000: report.stations.every((s) => s.hlod.triangles <= BUDGET.hlodTrisMax),
  allStatusReady: report.stations.every((s) => s.statusAfter === 'ready'),
  allHlodVertexColors: report.stations.every((s) => s.hlod.vertexColors === true),
  allHlodSingleUntexturedMaterial: report.stations.every((s) => s.hlod.materials === 1 && s.hlod.textures === 0),
  bixiaciLod0Within200k: report.stations.filter((s) => s.id === BIXIACI).every((s) => s.lod0.triangles <= BUDGET.lod0TrisMax),
  lod0UnchangedForOthers: report.stations.filter((s) => s.id !== BIXIACI).every((s) => !s.lod0.changed),
}
await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n')
console.log('[pano-hlod-batch] wrote ' + REL(REPORT_PATH))
console.log('[pano-hlod-batch] counts ' + JSON.stringify(report.counts))
console.log('[pano-hlod-batch] checks ' + JSON.stringify(report.checks))

if (report.counts.stations === 25) {
  console.log('next: for id in ...; do node scripts/merge-landmark-manifest.mjs $id; done && node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs')
}
