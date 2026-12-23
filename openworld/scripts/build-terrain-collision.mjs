/**
 * build-terrain-collision.mjs — W9 / W23 follow-up: walkable collision for the terrain corridor.
 *
 * User ask: remove the route side hard limits -> free roaming with real collision.  W25 fixed the
 * travelGuard side probe; this script provides the missing walkable surface: the final W9 terrain
 * (bench + 6 m conflict zones + 30 m main) cut to a corridor around the full-profile route.
 *
 * Output (collider-proxy-v1 docs, contract-limited: <=2048 tris/proxy, <=4096 tris/doc):
 *   public/data/landscape/terrain-collision/doc-NN.json     (validated collider-proxy-v1 docs)
 *   public/data/landscape/terrain-collision.json            (manifest: corridorM, hashes, totals, docs[])
 *
 * Notes:
 *  - bench triangles replace zone/main inside bench rects (visible surface = bench); zone/main
 *    triangles with centroid inside a bench rect are skipped (they are the eroded hidden DEM);
 *  - corridor includes bench + zone + main triangles whose centroid is <= corridorM of the
 *    full-profile centreline;
 *  - NOT wired into the app yet (W24/W25 to load via instantiateCollisionDocument + guard flag).
 *
 * Usage: node --experimental-strip-types scripts/build-terrain-collision.mjs [corridorM]
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as TF from './terrain-fusion-lib.mjs'
import { validateColliderProxyDocument } from '../src/world/colliderProxy.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LAND = resolve(ROOT, 'public/data/landscape')
const OUT_DIR = resolve(LAND, 'terrain-collision')
const manifest = JSON.parse(readFileSync(resolve(LAND, 'landscape.json'), 'utf8'))
const corners = manifest.terrain.cornersXZ
const tier = JSON.parse(readFileSync(resolve(LAND, 'terrain-high.json'), 'utf8'))
const profileDoc = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8'))
const prof = profileDoc.arrays
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const CORRIDOR_M = Number(process.argv[2] || 30)
const MAX_TRIS_PER_PROXY = 2048
const MAX_TRIS_PER_DOC = 4096
const sha = (b) => createHash('sha256').update(b).digest('hex')
const r3 = (v) => Math.round(v * 1000) / 1000

// --- route distance index (sample every 3 rows; cell 50 m) ---
const CELL = 50
const rg = new Map()
for (let k = 0; k < prof.s.length; k += 3) {
  const key = Math.floor(prof.x[k] / CELL) * 100003 + Math.floor(prof.z[k] / CELL)
  let a = rg.get(key); if (!a) { a = []; rg.set(key, a) }
  a.push(k)
}
function minDist(x, z, maxD) {
  const cc = Math.ceil(maxD / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL)
  let d = Infinity
  for (let a = cx - cc; a <= cx + cc; a++) for (let b = cz - cc; b <= cz + cc; b++) {
    const arr = rg.get(a * 100003 + b); if (!arr) continue
    for (const k of arr) { const dd = Math.hypot(prof.x[k] - x, prof.z[k] - z); if (dd < d) d = dd }
  }
  return d
}
const inZone = (x, z) => { for (const zn of tier.zones) if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) return true; return false }
const inBench = (x, z) => tier.benches.some((b) => x >= b.rect[0] && x <= b.rect[1] && z >= b.rect[2] && z <= b.rect[3])

// --- gather triangles (visible surface: bench > zone > main) in the corridor ---
const tris = [] // [ [x,y,z],[x,y,z],[x,y,z] ]
const counts = { main: 0, zone: 0, bench: 0 }
const bbox = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
function pushTri(a, b, c, kind) {
  const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3
  if (minDist(cx, cz, CORRIDOR_M) > CORRIDOR_M) return
  tris.push([a, b, c]); counts[kind]++
  for (const p of [a, b, c]) { if (p[0] < bbox.x0) bbox.x0 = p[0]; if (p[0] > bbox.x1) bbox.x1 = p[0]; if (p[2] < bbox.z0) bbox.z0 = p[2]; if (p[2] > bbox.z1) bbox.z1 = p[2] }
}
// main grid (same hole rule as buildTerrainMeshArrays: quad centre inside a zone bbox is skipped)
for (let j = 0; j < tier.rows - 1; j++) for (let i = 0; i < tier.cols - 1; i++) {
  const mc = TF.xzAtUV(corners, (tier.us[i] + tier.us[i + 1]) / 2, (tier.vs[j] + tier.vs[j + 1]) / 2)
  if (inZone(mc[0], mc[1])) continue
  const a = j * tier.cols + i, b = a + 1, c = a + tier.cols, d = c + 1
  const pa = TF.xzAtUV(corners, tier.us[i], tier.vs[j]), pb = TF.xzAtUV(corners, tier.us[i + 1], tier.vs[j])
  const pc = TF.xzAtUV(corners, tier.us[i], tier.vs[j + 1]), pd = TF.xzAtUV(corners, tier.us[i + 1], tier.vs[j + 1])
  const A = [pa[0], tier.heights[a], pa[1]], B = [pb[0], tier.heights[b], pb[1]], C = [pc[0], tier.heights[c], pc[1]], D = [pd[0], tier.heights[d], pd[1]]
  if (!inBench((A[0] + B[0] + C[0]) / 3, (A[2] + B[2] + C[2]) / 3)) pushTri(A, B, C, 'main')
  if (!inBench((B[0] + D[0] + C[0]) / 3, (B[2] + D[2] + C[2]) / 3)) pushTri(B, D, C, 'main')
}
// 6 m conflict zones
for (const zn of tier.zones) for (let j = 0; j < zn.rows - 1; j++) for (let i = 0; i < zn.cols - 1; i++) {
  const xa = zn.x0 + i * zn.stepM, xb = xa + zn.stepM, za = zn.z0 + j * zn.stepM, zb = za + zn.stepM
  const ia = j * zn.cols + i, ib = ia + 1, ic = ia + zn.cols, id = ic + 1
  const A = [xa, zn.heights[ia], za], B = [xb, zn.heights[ib], za], C = [xa, zn.heights[ic], zb], D = [xb, zn.heights[id], zb]
  const c1 = inBench((A[0] + B[0] + C[0]) / 3, (A[2] + B[2] + C[2]) / 3)
  const c2 = inBench((B[0] + D[0] + C[0]) / 3, (B[2] + D[2] + C[2]) / 3)
  if (!c1) pushTri(A, B, C, 'zone')
  if (!c2) pushTri(B, D, C, 'zone')
}
// site benches (the visible ground inside the 20 bench rects)
for (const b of tier.benches) for (let j = 0; j < b.rows - 1; j++) for (let i = 0; i < b.cols - 1; i++) {
  const xa = b.x0 + i * b.dx, xb = xa + b.dx, za = b.z0 + j * b.dz, zb = za + b.dz
  const ia = j * b.cols + i, ib = ia + 1, ic = ia + b.cols, id = ic + 1
  const A = [r3(xa), b.heights[ia], r3(za)], B = [r3(xb), b.heights[ib], r3(za)], C = [r3(xa), b.heights[ic], r3(zb)], D = [r3(xb), b.heights[id], r3(zb)]
  pushTri(A, B, C, 'bench'); pushTri(B, D, C, 'bench')
}
console.log('[terrain-collision] corridorM', CORRIDOR_M, 'triangles', tris.length, JSON.stringify(counts), 'bbox', JSON.stringify(bbox))

// --- chunk into collider-proxy-v1 docs (<=2048 tris/proxy, <=4096 tris/doc) ---
if (CORRIDOR_M !== 30) console.warn('[terrain-collision] note: manifest corridorM =', CORRIDOR_M, '(default 30)')
rmSync(OUT_DIR, { recursive: true, force: true }); mkdirSync(OUT_DIR, { recursive: true })
const proxies = []
for (let start = 0; start < tris.length; start += MAX_TRIS_PER_PROXY) {
  const slice = tris.slice(start, start + MAX_TRIS_PER_PROXY)
  const vmap = new Map(); const vertices = []; const indices = []
  for (const t of slice) {
    const tri = []
    for (const p of t) {
      const key = p[0].toFixed(3) + ',' + p[1].toFixed(3) + ',' + p[2].toFixed(3)
      let idx = vmap.get(key)
      if (idx === undefined) { idx = vertices.length; vmap.set(key, idx); vertices.push([p[0], p[1], p[2]]) }
      tri.push(idx)
    }
    indices.push(tri)
  }
  const n = proxies.length
  proxies.push({
    id: 'terrain-corridor:ground:' + String(n).padStart(2, '0'),
    kind: 'landscape-terrain-corridor',
    semantic: 'ground', layer: 1, mask: 3840,
    shape: { type: 'trimesh', vertices, indices },
    sourceRef: { sourceId: 'landscape-terrain-collision', confidence: 'estimated', license: 'MIT (project original; W9 terrain-fusion corridor collision)', note: 'W9 final terrain corridor triangle soup (bench + zone + main), <=2048 tris/proxy; estimated walkable ground for free-roam, not surveyed.' },
    notes: 'terrain-fusion corridor collision chunk ' + n + ' (' + indices.length + ' tris, corridor ' + CORRIDOR_M + ' m)',
  })
}
const docs = []
let docIdx = 0
for (let start = 0; start < proxies.length; start += 2) {
  const ps = proxies.slice(start, start + 2)
  const doc = {
    schemaVersion: 'collider-proxy-v1',
    cellId: 'terrain-corridor-' + String(docIdx).padStart(2, '0'),
    routeId: 'full', s: [0, r3(prof.s[prof.s.length - 1])], units: 'm', overlapM: 0,
    generator: 'scripts/build-terrain-collision.mjs (W9 task-119; W23/W28 state)',
    notes: ['W9 terrain corridor collision: final terrain-high (bench > zone > main, visible surface) within ' + CORRIDOR_M + ' m of the full-profile centreline.', 'Experimental / not wired into app: load with instantiateCollisionDocument + relax travelGuard to fallback (see W25).', 'estimated walkable terrain for free-roam; not surveyed.'],
    portals: [], proxies: ps,
  }
  const val = validateColliderProxyDocument(doc)
  if (!val.ok) throw new Error('doc ' + docIdx + ' invalid: ' + JSON.stringify(val.errors.slice(0, 5)))
  const buf = Buffer.from(JSON.stringify(doc) + '\n')
  const rel = 'terrain-collision/doc-' + String(docIdx).padStart(2, '0') + '.json'
  writeFileSync(resolve(LAND, rel), buf)
  docs.push({ cellId: doc.cellId, file: rel, bytes: buf.length, sha256: sha(buf), sha256_16: sha(buf).slice(0, 16), triangles: ps.reduce((n, p) => n + p.shape.indices.length, 0), proxies: ps.length })
  docIdx++
}
const out = {
  schemaVersion: 'taishan-terrain-collision-1', generatedAt: new Date().toISOString(),
  generator: 'scripts/build-terrain-collision.mjs',
  state: 'experimental-unwired',
  note: 'W9 terrain corridor collision for free-roam (collider-proxy-v1 docs; contract <=2048 tris/proxy, <=4096 tris/doc). Load with instantiateCollisionDocument(); W25 travelGuard can degrade to fallback. NOT wired into app yet (W24/W25).',
  corridorM: CORRIDOR_M,
  sources: { terrainHighSha256: sha(readFileSync(resolve(LAND, 'terrain-high.json'))), fullProfileSha256: sha(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'))), worldContentHash: world.contentHash, worldAttractionsHash: world.attractionsHash },
  totals: { docs: docs.length, proxies: proxies.length, triangles: proxies.reduce((n, p) => n + p.shape.indices.length, 0), vertices: proxies.reduce((n, p) => n + p.shape.vertices.length, 0), bytes: docs.reduce((n, d) => n + d.bytes, 0), ...counts },
  bbox: { x0: r3(bbox.x0), x1: r3(bbox.x1), z0: r3(bbox.z0), z1: r3(bbox.z1) },
  docs,
}
writeFileSync(resolve(LAND, 'terrain-collision.json'), JSON.stringify(out, null, 1))
console.log('[terrain-collision] docs', docs.length, 'proxies', proxies.length, 'tris', out.totals.triangles, 'bytes', out.totals.bytes, '→ public/data/landscape/terrain-collision.json')