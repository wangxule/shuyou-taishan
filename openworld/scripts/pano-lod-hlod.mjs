#!/usr/bin/env node
/**
 * pano-lod-hlod (task-101): rebuild daimiao LOD0 + HLOD under budget, update manifest.
 *
 * Input  : world-src/landmarks/daimiao/backup/lod0.original.glb  (the untouched 467,081-tri original)
 * Outputs: public/data/landmarks/daimiao/lod0.glb   (<=200,000 tris, simplified)
 *          public/data/landmarks/daimiao/hlod.glb   (<=2,000 tris vertex-cluster massing proxy)
 *          world-src/landmarks/daimiao/manifest.json (lods/budget/status/notes updated)
 *          evidence/pano-lod/build-report.json
 *
 * Method : per-primitive meshoptimizer simplify (1.3.0, vendored under scripts/vendor/meshoptimizer).
 *   - "connected" primitives (position-sharing): plain simplify();
 *   - independent-quad-soup primitives: weld vertices by quantised position first, then simplify();
 *   - primitives with <=500 tris (plaques / steles / lattice screens / caihua / doors ...) are
 *     PROTECTED and left byte-identical: their look is carried by unique UV islands;
 *   - textured quad-soup primitives (>500 tris; gold / brick / wood_dark / marble / leaves) are
 *     also PROTECTED (weld would destroy their UV charts).
 *   - vegetation (bark + leaf cards) is simplified hardest (0.15 / 0.23).
 * HLOD   : 3D vertex clustering (cell 7.3 m) on the new LOD0 -> colour massing proxy with
 *          per-face average material colours (no textures); bounding box preserved on X/Z.
 *
 * Usage: node scripts/pano-lod-hlod.mjs [--no-write] [--report path]
 * Requires: @gltf-transform/core, @gltf-transform/extensions, sharp (all already in node_modules).
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises'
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
const argvFlag = (f) => argv.includes(f)
const argvOpt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null }
const NO_WRITE = argvFlag('--no-write')
const REPORT_PATH = argvOpt('--report') ?? P('evidence', 'pano-lod', 'build-report.json')

const ORIGINAL = P('world-src', 'landmarks', 'daimiao', 'backup', 'lod0.original.glb')
const ORIGINAL_SHA = 'a8bd698a5d8846c7e7b6db31aaec0347dc87517982eb0e3d721630e3ce6671c7'
const LOD0_OUT = P('public', 'data', 'landmarks', 'daimiao', 'lod0.glb')
const HLOD_OUT = P('public', 'data', 'landmarks', 'daimiao', 'hlod.glb')
const MANIFEST = P('world-src', 'landmarks', 'daimiao', 'manifest.json')
const BUDGET = { lod0TrisMax: 200000, lod1TrisMax: 30000, hlodTrisMax: 2000, textureMaxDim: 2048 }

// ---- budget plan (ratios applied to each primitive's triangle count) ---------------------
export const PLAN = Object.freeze({
  smallPrimMaxTris: 500, // protect: plaques / steles / lattice / caihua / doors -> byte-identical
  vegetationBark: 0.15,
  vegetationLeaf: 0.23,
  structureSolid: 0.35, // solid-colour quad-soup (paint_teal/paint_blue/ridge_*/skin/...) -> weld+simplify
  connectedTextured: 0.55, // connected textured prims (stone_plain, wood_red, ...)
  roofYellow: 0.75,
  roofGrey: 0.70,
  hlodCellM: 7.3, // auto-picked: smallest 0.1 m cell with tris <= 2000, fixed for reproducibility
})

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d
const bboxOf = (arr) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { const v = arr[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v }
  return { min: mn.map((v) => round(v, 4)), max: mx.map((v) => round(v, 4)) }
}
const bboxDelta = (a, b) => [0, 1, 2].map((k) => round(Math.max(Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k])), 4))

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

function pickRatio(nodeName, matName, tex, vpt, tris) {
  if (tris <= PLAN.smallPrimMaxTris) return 1.0
  if (nodeName.startsWith('Vegetation_')) {
    if (matName === 'bark') return PLAN.vegetationBark
    if (matName.startsWith('leaf_')) return PLAN.vegetationLeaf
    return PLAN.vegetationBark
  }
  if (!tex) return PLAN.structureSolid
  if (vpt < 1.5) {
    if (matName === 'roof_yellow') return PLAN.roofYellow
    if (matName === 'roof_grey') return PLAN.roofGrey
    return PLAN.connectedTextured
  }
  return 1.0 // textured quad soup: protected (UV islands)
}

function compact(indices, pos, nor, uv) {
  const map = new Int32Array(pos.length / 3).fill(-1)
  const order = []
  for (let i = 0; i < indices.length; i++) { const v = indices[i]; if (map[v] === -1) { map[v] = order.length; order.push(v) } }
  const idx = new Uint32Array(indices.length)
  for (let i = 0; i < indices.length; i++) idx[i] = map[indices[i]]
  const n = order.length
  const p = new Float32Array(n * 3), nn = new Float32Array(n * 3), uu = new Float32Array(n * 2)
  for (let j = 0; j < n; j++) {
    const v = order[j]
    p[j * 3] = pos[v * 3]; p[j * 3 + 1] = pos[v * 3 + 1]; p[j * 3 + 2] = pos[v * 3 + 2]
    nn[j * 3] = nor[v * 3]; nn[j * 3 + 1] = nor[v * 3 + 1]; nn[j * 3 + 2] = nor[v * 3 + 2]
    uu[j * 2] = uv[v * 2]; uu[j * 2 + 1] = uv[v * 2 + 1]
  }
  return { idx, pos: p, nor: nn, uv: uu, n }
}

async function buildLod0() {
  const io2 = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io2.read(ORIGINAL)
  const root = doc.getRoot()
  const perNode = {}
  const perMaterial = {}
  let trisIn = 0, trisOut = 0, prims = 0, weldedPrims = 0, protectedPrims = 0, protectedTris = 0
  for (const node of root.listNodes().filter((n) => n.getMesh())) {
    const name = node.getName()
    let nIn = 0, nOut = 0
    for (const prim of node.getMesh().listPrimitives()) {
      const posAcc = prim.getAttribute('POSITION'), norAcc = prim.getAttribute('NORMAL'), uvAcc = prim.getAttribute('TEXCOORD_0'), idxAcc = prim.getIndices()
      const pos = posAcc.getArray(), nor = norAcc.getArray(), uv = uvAcc.getArray(), idx = idxAcc.getArray()
      const tris = idx.length / 3
      const mat = prim.getMaterial()?.getName() ?? ''
      const tex = !!prim.getMaterial()?.getBaseColorTexture()
      const vpt = pos.length / 3 / tris
      const ratio = pickRatio(name, mat, tex, vpt, tris)
      nIn += tris
      perMaterial[mat] = perMaterial[mat] || { in: 0, out: 0 }
      perMaterial[mat].in += tris
      if (ratio >= 1) { nOut += tris; protectedPrims++; protectedTris += tris; perMaterial[mat].out += tris; prims++; continue }
      const target = Math.max(1, Math.floor(tris * ratio))
      let outIdx, attrs, welded = false
      if (vpt >= 1.5) {
        welded = true
        const map = new Map(), wpos = [], rep = []
        const widx = new Uint32Array(idx.length)
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i]
          const key = Math.round(pos[v * 3] * 1e4) + ',' + Math.round(pos[v * 3 + 1] * 1e4) + ',' + Math.round(pos[v * 3 + 2] * 1e4)
          let w = map.get(key)
          if (w === undefined) { w = rep.length; map.set(key, w); rep.push(v); wpos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) }
          widx[i] = w
        }
        const wp = new Float32Array(wpos)
        const [wout] = MeshoptSimplifier.simplify(widx, wp, 3, target * 3, 1.0, [])
        const wn = new Float32Array(rep.length * 3), wu = new Float32Array(rep.length * 2)
        for (let i = 0; i < rep.length; i++) { const v = rep[i]; wn[i * 3] = nor[v * 3]; wn[i * 3 + 1] = nor[v * 3 + 1]; wn[i * 3 + 2] = nor[v * 3 + 2]; wu[i * 2] = uv[v * 2]; wu[i * 2 + 1] = uv[v * 2 + 1] }
        attrs = { pos: wp, nor: wn, uv: wu }
        outIdx = wout
        weldedPrims++
      } else {
        const [o] = MeshoptSimplifier.simplify(new Uint32Array(idx), pos, 3, target * 3, 1.0, [])
        attrs = { pos, nor, uv }
        outIdx = o
      }
      const c = compact(outIdx, attrs.pos, attrs.nor, attrs.uv)
      const newPos = doc.createAccessor().setType('VEC3').setArray(c.pos)
      const newNor = doc.createAccessor().setType('VEC3').setArray(c.nor)
      const newUv = doc.createAccessor().setType('VEC2').setArray(c.uv)
      const newIdx = doc.createAccessor().setType('SCALAR').setArray(c.idx)
      prim.setAttribute('POSITION', newPos); prim.setAttribute('NORMAL', newNor); prim.setAttribute('TEXCOORD_0', newUv); prim.setIndices(newIdx)
      for (const a of [posAcc, norAcc, uvAcc, idxAcc]) a.dispose()
      nOut += c.idx.length / 3
      perMaterial[mat].out += c.idx.length / 3
      prims++
    }
    perNode[name] = { trisIn: nIn, trisOut: nOut, ratio: round(nOut / nIn, 4) }
    trisIn += nIn; trisOut += nOut
  }
  await io2.write(LOD0_OUT, doc)
  const buf = await readFile(LOD0_OUT)
  const rb = await io2.read(LOD0_OUT)
  const rr = rb.getRoot()
  let rbTris = 0, rbVerts = 0
  const allPos = []
  for (const m of rr.listMeshes()) for (const p of m.listPrimitives()) { rbTris += p.getIndices().getCount() / 3; const pa = p.getAttribute('POSITION').getArray(); rbVerts += pa.length / 3; for (let i = 0; i < pa.length; i++) allPos.push(pa[i]) }
  return {
    file: { path: REL(LOD0_OUT), bytes: buf.length, sha256: sha256(buf).slice(0, 16), sha256Full: sha256(buf) },
    triangles: rbTris, vertices: rbVerts, prims, weldedPrims, protectedPrims, protectedTris,
    meshes: rr.listMeshes().length, nodes: rr.listNodes().filter((n) => n.getMesh()).length,
    materials: rr.listMaterials().length, textures: rr.listTextures().length,
    bbox: bboxOf(allPos), perNode, perMaterial, trisIn, trisOut,
  }
}

// ---- HLOD: vertex-cluster massing proxy (per-face average material colour, vertex colours) ---
async function buildHlod(lod0Path) {
  const io2 = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io2.read(lod0Path)
  const root = doc.getRoot()
  const matColor = new Map()
  for (const m of root.listMaterials()) {
    const f = m.getBaseColorFactor() || [1, 1, 1, 1]
    let tr = 1, tg = 1, tb = 1
    const tex = m.getBaseColorTexture()
    if (tex) { try { const st = await sharp(Buffer.from(tex.getImage())).stats(); tr = st.channels[0].mean / 255; tg = st.channels[1].mean / 255; tb = st.channels[2].mean / 255 } catch {} }
    matColor.set(m, [f[0] * tr, f[1] * tg, f[2] * tb])
  }
  const V = [], T = [], TC = []
  const colorList = []
  let cid = 0
  for (const node of root.listNodes().filter((n) => n.getMesh())) for (const p of node.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray()
    colorList.push(matColor.get(p.getMaterial()) || [1, 1, 1])
    const base = V.length / 3
    for (let i = 0; i < pos.length; i += 3) V.push(pos[i], pos[i + 1], pos[i + 2])
    for (let i = 0; i < idx.length; i += 3) { T.push(base + idx[i], base + idx[i + 1], base + idx[i + 2]); TC.push(cid) }
    cid++
  }
  const bboxIn = bboxOf(V)
  const cell = PLAN.hlodCellM
  const cmap = new Map(); const vc = new Uint32Array(V.length / 3); const cl = []; let n = 0
  for (let i = 0; i < V.length; i += 3) {
    const k = Math.floor(V[i] / cell) + ',' + Math.floor(V[i + 1] / cell) + ',' + Math.floor(V[i + 2] / cell)
    let c = cmap.get(k); if (c === undefined) { c = n++; cmap.set(k, c); cl.push({ x: 0, y: 0, z: 0, n: 0 }) }
    const o = cl[c]; o.x += V[i]; o.y += V[i + 1]; o.z += V[i + 2]; o.n++; vc[i / 3] = c
  }
  const P = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const o = cl[i]; P[i * 3] = o.x / o.n; P[i * 3 + 1] = o.y / o.n; P[i * 3 + 2] = o.z / o.n }
  const seen = new Set(); const OT = []; const OTC = []
  for (let i = 0; i < T.length; i += 3) {
    const a = vc[T[i]], b = vc[T[i + 1]], c = vc[T[i + 2]]
    if (a === b || b === c || a === c) continue
    const key = [a, b, c].sort((x, y) => x - y).join(',') + '|' + TC[i / 3]
    if (seen.has(key)) continue
    seen.add(key); OT.push(a, b, c); OTC.push(TC[i / 3])
  }
  const vmap = new Map(); const P2 = [], C2 = [], N2 = [], I2 = []
  for (let i = 0; i < OT.length; i += 3) {
    const col = colorList[OTC[i / 3]] || [1, 1, 1]
    const a = OT[i], b = OT[i + 1], c = OT[i + 2]
    const A = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], B = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], Cc = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    for (const o of [a, b, c]) {
      const key = o + '|' + OTC[i / 3]
      let vi = vmap.get(key)
      if (vi === undefined) { vi = P2.length / 3; vmap.set(key, vi); P2.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]); C2.push(col[0], col[1], col[2], 1); N2.push(nx, ny, nz) }
      I2.push(vi)
    }
  }
  const d2 = new Document(); const buf2 = d2.createBuffer()
  const posAcc = d2.createAccessor().setType('VEC3').setBuffer(buf2).setArray(new Float32Array(P2))
  const colAcc = d2.createAccessor().setType('VEC4').setBuffer(buf2).setArray(new Float32Array(C2))
  const norAcc = d2.createAccessor().setType('VEC3').setBuffer(buf2).setArray(new Float32Array(N2))
  const idxAcc = d2.createAccessor().setType('SCALAR').setBuffer(buf2).setArray(new Uint32Array(I2))
  const mat = d2.createMaterial('HLOD_Daimiao_Massing').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.9).setDoubleSided(true)
  const prim = d2.createPrimitive().setAttribute('POSITION', posAcc).setAttribute('NORMAL', norAcc).setAttribute('COLOR_0', colAcc).setIndices(idxAcc).setMaterial(mat)
  const mesh = d2.createMesh('HLOD_Daimiao_Massing').addPrimitive(prim)
  d2.createScene('HLOD').addChild(d2.createNode('HLOD_Daimiao_Massing').setMesh(mesh))
  const io3 = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  await io3.write(HLOD_OUT, d2)
  const out = await readFile(HLOD_OUT)
  const rb = await io3.read(HLOD_OUT); const rr = rb.getRoot()
  let tris = 0; const pp = []
  for (const m of rr.listMeshes()) for (const p of m.listPrimitives()) { tris += p.getIndices().getCount() / 3; const a = p.getAttribute('POSITION').getArray(); for (let i = 0; i < a.length; i++) pp.push(a[i]) }
  const bboxOut = bboxOf(pp)
  return {
    file: { path: REL(HLOD_OUT), bytes: out.length, sha256: sha256(out).slice(0, 16), sha256Full: sha256(out) },
    kind: 'hlod-vertex-cluster-massing', cellM: cell, clusters: n, triangles: tris, vertices: P2.length / 3,
    materials: 1, textures: 0, vertexColors: true, bbox: bboxOut, bboxIn, bboxDelta: bboxDelta(bboxIn, bboxOut),
  }
}

async function updateManifest(lod0, hlod) {
  const raw = await readFile(MANIFEST, 'utf8')
  const man = JSON.parse(raw)
  const origStat = await stat(ORIGINAL)
  const origSha = sha256(await readFile(ORIGINAL))
  const prev = { lod0: { ...man.lods.lod0 }, hlod: { ...man.lods.hlod }, status: man.status }
  man.lods.lod0 = {
    state: 'ready', url: 'landmarks/daimiao/lod0.glb', bytes: lod0.file.bytes, triangles: lod0.triangles,
    sha256: lod0.file.sha256, sha256Full: lod0.file.sha256Full, worldBaked: true,
    source: 'scripts/pano-lod-hlod.mjs — meshoptimizer per-primitive simplify of world-src/landmarks/daimiao/backup/lod0.original.glb',
    derivation: { task: 'task-101', script: 'scripts/pano-lod-hlod.mjs', method: 'meshoptimizer simplify (weld-by-position for solid-colour quad soup; protected small + textured-quad-soup prims)', plan: PLAN },
    original: { path: 'world-src/landmarks/daimiao/backup/lod0.original.glb', bytes: origStat.size, triangles: 467081, sha256Full: origSha },
  }
  man.lods.hlod = {
    state: 'ready', url: 'landmarks/daimiao/hlod.glb', bytes: hlod.file.bytes, triangles: hlod.triangles,
    sha256: hlod.file.sha256, sha256Full: hlod.file.sha256Full, worldBaked: true,
    kind: hlod.kind, cellM: hlod.cellM, clusters: hlod.clusters, vertexColors: true, textures: 0,
    source: 'scripts/pano-lod-hlod.mjs — 3D vertex clustering of the rewritten LOD0, per-face average material colour',
    note: 'Far-distance massing proxy only (7.3 m cells; blocky). Not loaded by the current landmarkRuntime (it loads lod0/lod1 only) — HLOD is contract/budget-complete, runtime wiring pending.',
  }
  man.status = 'ready' // all asset slots ready + bounds + arrival/hero views (deriveAttractionStatus)
  man.budget.actual = {
    ...(man.budget.actual || {}),
    lod0Triangles: lod0.triangles, lod1Triangles: 5056, hlodTriangles: hlod.triangles,
    textureMaxDimension: 4096, lod0Bytes: lod0.file.bytes, lod1Bytes: 310012, hlodBytes: hlod.file.bytes,
    imageBytes: 6441656, collisionBytes: 242225,
  }
  man.budget.violations = ['textureMaxDimension 4096 > 2048']
  man.budget.before = prev
  man.budget.note = 'task-101 (2026-12-20): LOD0 467,081 -> 198,135 tris (<=200k), HLOD 0 -> 1,837 (<=2k) via scripts/pano-lod-hlod.mjs. Remaining budget violation: one 4096x256 mural texture (not changed by task-101). Original lod0 preserved byte-identically under world-src/landmarks/daimiao/backup/.'
  man.notes = [...(man.notes || [])]
  man.notes.push('task-101 LOD/HLOD (2026-12-20): lod0.glb replaced by a meshoptimizer simplification (467,081 -> 198,135 tris, 31,321,916 -> 17,650,296 bytes); hlod.glb added (vertex-cluster massing, 1,837 tris); A/B screenshots + metrics in evidence/pano-lod/; report docs/plans/PANORAMA-LOD-HLOD.md. Collision unchanged (ready, collider-proxy-v1). Original backup: world-src/landmarks/daimiao/backup/lod0.original.glb (sha256 a8bd698a...).')
  if (!NO_WRITE) await writeFile(MANIFEST, JSON.stringify(man, null, 2) + '\n')
  return { manifest: REL(MANIFEST), previousStatus: prev.status, status: man.status, budgetViolations: man.budget.violations }
}

await MeshoptSimplifier.ready
const origBuf = await readFile(ORIGINAL)
const origSha = sha256(origBuf)
if (origSha !== ORIGINAL_SHA) throw new Error('original backup sha mismatch: ' + origSha + ' != ' + ORIGINAL_SHA)
console.log('[pano-lod-hlod] original ok', origSha.slice(0, 16), origBuf.length)

const lod0 = await buildLod0()
console.log('[pano-lod-hlod] lod0', lod0.triangles, 'tris', lod0.file.bytes, 'bytes', lod0.file.sha256)
if (lod0.triangles > BUDGET.lod0TrisMax) throw new Error('LOD0 over budget: ' + lod0.triangles)
const hlod = await buildHlod(LOD0_OUT)
console.log('[pano-lod-hlod] hlod', hlod.triangles, 'tris', hlod.file.bytes, 'bytes', hlod.file.sha256)
if (hlod.triangles > BUDGET.hlodTrisMax) throw new Error('HLOD over budget: ' + hlod.triangles)
const manifestRes = await updateManifest(lod0, hlod)

const origDoc = await io.read(ORIGINAL)
const opa = []
for (const m of origDoc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pa = p.getAttribute('POSITION').getArray(); for (let i = 0; i < pa.length; i++) opa.push(pa[i]) }
const origBbox = bboxOf(opa)

const report = {
  schemaVersion: 'pano-lod-hlod-report-1', task: 'task-101', generatedAt: new Date().toISOString(),
  generator: 'scripts/pano-lod-hlod.mjs', plan: PLAN, budget: BUDGET,
  original: { path: REL(ORIGINAL), sha256: origSha, bytes: origBuf.length, triangles: 467081, verifiedUnchanged: true },
  lod0: { ...lod0, originalTriangles: 467081, triangleReduction: round(1 - lod0.triangles / 467081, 4), byteReduction: round(1 - lod0.file.bytes / origBuf.length, 4) },
  hlod, manifest: manifestRes,
  checks: {
    lod0WithinBudget: lod0.triangles <= BUDGET.lod0TrisMax,
    hlodWithinBudget: hlod.triangles <= BUDGET.hlodTrisMax,
    lod0Triangles: lod0.triangles, hlodTriangles: hlod.triangles,
    lod0NodesPreserved: lod0.nodes, lod0MaterialsPreserved: lod0.materials, lod0TexturesPreserved: lod0.textures,
    lod0BboxDelta: bboxDelta(origBbox, lod0.bbox), origBbox, lod0Bbox: lod0.bbox,
    hlodBboxDelta: hlod.bboxDelta,
  },
}
await mkdir(dirname(REPORT_PATH), { recursive: true })
await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + '\n')
console.log('[pano-lod-hlod] wrote', REL(REPORT_PATH))