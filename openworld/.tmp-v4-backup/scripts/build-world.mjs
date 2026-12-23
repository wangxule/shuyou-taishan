/**
 * P1 build step: turn raw prototype data into an explicit, versioned world bake.
 *
 *   raw street colliders  -> generated/street.normalized.json  (candidate hairpin fix)
 *   raw street GLB        -> street/cells/street-{a,b,c}.glb     (spatial cells)
 *   raw corridor profile  -> generated/stairs.collision.json     (smooth ramp proxy)
 *   cells.manifest.json   -> runtime read-only manifest
 *
 * The upstream Shuyou Taishan files are never modified; all decisions live in
 * this script and are recorded with source hashes in the manifest / metadata.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { cloneDocument, prune, weld } from '@gltf-transform/functions'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const data = join(root, 'public', 'data')
const generated = join(data, 'generated')
const decisions = JSON.parse(await readFile(join(root, 'world-src', 'decisions', 'data-repairs.json'), 'utf8'))
const sourceLedger = JSON.parse(await readFile(join(root, 'world-src', 'sources.json'), 'utf8'))
const routeConfig = JSON.parse(await readFile(join(root, 'world-src', 'routes.json'), 'utf8'))
const hairpinDecision = decisions.repairs.find((r) => r.id === 'hairpin-chord-candidate')
if (!hairpinDecision) throw new Error('world-src decision hairpin-chord-candidate missing')
if (!decisions.repairs.some((r) => r.id === 'stairs-riser-omit')) throw new Error('world-src decision stairs-riser-omit missing')
await mkdir(generated, { recursive: true })
await mkdir(join(data, 'street', 'cells'), { recursive: true })
await mkdir(join(data, 'corridor', 'cells'), { recursive: true })
await mkdir(join(generated, 'full'), { recursive: true })

const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const shaFile = async (p) => sha(await readFile(p))
const writeJson = async (p, obj) => writeFile(p, JSON.stringify(obj, null, 2) + '\n')

// ---------------------------------------------------------------------------
// 1. Normalize street route (candidate hairpin fix, see P0_GATE.md)
// ---------------------------------------------------------------------------
const rawCollidersPath = join(data, 'street', 'street-colliders.json')
const rawColliderText = await readFile(rawCollidersPath, 'utf8')
const rawColliders = JSON.parse(rawColliderText)

const rawPoints = rawColliders.lane.points
function atS(points, s) {
  let i = 0
  while (i < points.length - 1 && points[i + 1][0] < s) i++
  if (points[i][0] === s) return points[i].slice()
  const a = points[i]
  const b = points[Math.min(i + 1, points.length - 1)]
  const t = (s - a[0]) / Math.max(1e-9, b[0] - a[0])
  return [s, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4], a[5]]
}

const FIX_FROM = hairpinDecision.fromS
const FIX_TO = hairpinDecision.toS
{
  const a = atS(rawPoints, FIX_FROM)
  const b = atS(rawPoints, FIX_TO)
  const dx = b[1] - a[1]
  const dz = b[3] - a[3]
  const len = Math.hypot(dx, dz)
  const tx = dx / len
  const tz = dz / len
  const out = []
  let inserted = false
  for (const p of rawPoints) {
    if (p[0] < FIX_FROM - 1e-6 || p[0] > FIX_TO + 1e-6) { out.push(p.slice()); continue }
    if (!inserted) {
      inserted = true
      const n = Math.round(FIX_TO - FIX_FROM)
      for (let i = 0; i <= n; i++) {
        const t = i / n
        out.push([FIX_FROM + (FIX_TO - FIX_FROM) * t, a[1] + dx * t, a[2] + (b[2] - a[2]) * t, a[3] + dz * t, tx, tz])
      }
    }
  }
  rawColliders.normalizedLane = out
}

const normalized = {
  schemaVersion: 'p1-normalized-street-1',
  source: 'street/street-colliders.json',
  sourceHash: sha(rawColliderText),
  repairs: [
    {
      id: 'hairpin-chord-candidate',
      fromS: FIX_FROM,
      toS: FIX_TO,
      reason: 'raw lane out-and-back spur (0.16 m between branches) folds a 5.4 m ribbon',
      method: 'replace s 1874.6–1896.6 centreline with straight chord; chord clears all collider AABBs by 3.7 m; s values unchanged',
      status: 'candidate-pending-field-validation',
    },
  ],
  lane: { ...rawColliders.lane, points: rawColliders.normalizedLane, repaired: true },
  colliders: rawColliders.colliders,
  openings: rawColliders.openings,
  counts: rawColliders.counts,
  validation: rawColliders.validation,
}
await writeJson(join(generated, 'street.normalized.json'), normalized)
console.log('normalized street:', normalized.lane.points.length, 'lane rows; repair', FIX_FROM, '->', FIX_TO)

// ---------------------------------------------------------------------------
// 2. Spatial cells for street: split every GLB primitive by triangle centroid s
// ---------------------------------------------------------------------------
const STREET_CELLS = [
  { id: 'street-a', s0: 1652.6, s1: 1733, title: '关帝庙—烟火街前段' },
  { id: 'street-b', s0: 1733, s1: 1846.15, title: '街市核心—一天门/孔子登临处' },
  { id: 'street-c', s0: 1846.15, s1: 1897.5, title: '天阶坊—红门宫' },
]

const rawLanePoints = rawPoints.map((p) => [p[1], p[3]])
function nearestS(x, z) {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < rawLanePoints.length; i++) {
    const dx = rawLanePoints[i][0] - x
    const dz = rawLanePoints[i][1] - z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = i }
  }
  return rawPoints[best][0]
}

const cellOfS = (s) => STREET_CELLS.findIndex((c) => s >= c.s0 && s < c.s1)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const sourceGlbPath = join(data, 'street', 'street-full.glb')
const sourceDoc = await io.read(sourceGlbPath)
const sourceRoot = sourceDoc.getRoot()
const sourceMesh = sourceRoot.listMeshes()[0]
const sourcePrims = sourceMesh.listPrimitives()

// Precompute triangle memberships once on the source doc.
const membership = sourcePrims.map((prim) => {
  const pos = prim.getAttribute('POSITION').getArray()
  const idx = prim.getIndices().getArray()
  const boxes = STREET_CELLS.map(() => [])
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const cx = (pos[a] + pos[b] + pos[c]) / 3
    const cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3
    const s = nearestS(cx, cz)
    boxes[cellOfS(s)].push(idx[t], idx[t + 1], idx[t + 2])
  }
  return boxes
})

const cellRecords = []
for (let ci = 0; ci < STREET_CELLS.length; ci++) {
  const cell = STREET_CELLS[ci]
  const doc = cloneDocument(sourceDoc)
  const root2 = doc.getRoot()
  const mesh2 = root2.listMeshes()[0]
  const prims2 = mesh2.listPrimitives()
  const buf = root2.listBuffers()[0]
  let triCount = 0
  for (let p = 0; p < prims2.length; p++) {
    const arr = membership[p][ci]
    if (!arr.length) { mesh2.removePrimitive(prims2[p]); prims2[p].dispose(); continue }
    const accessor = doc.createAccessor('cell_index_' + ci + '_' + p).setType('SCALAR').setArray(new Uint32Array(arr)).setBuffer(buf)
    prims2[p].setIndices(accessor)
    triCount += arr.length / 3
  }
  // Filtering indices leaves the full shared vertex accessors behind. Weld
  // rebuilds compact per-cell vertex buffers before pruning stale accessors.
  await doc.transform(weld(), prune())
  const glb = await io.writeBinary(doc)
  const file = `street/cells/${cell.id}.glb`
  await writeFile(join(data, file), glb)
  const cellColliders = rawColliders.colliders.filter((c) => {
    const s = nearestS(c.center[0], c.center[2])
    return s >= cell.s0 && s < cell.s1
  })
  const colliderFile = `street/cells/${cell.id}.colliders.json`
  await writeJson(join(data, colliderFile), { ...rawColliders, normalized: true, cell: cell.id, colliders: cellColliders, counts: { ...rawColliders.counts, total: cellColliders.length } })
  const rec = {
    id: cell.id, title: cell.title, s0: cell.s0, s1: cell.s1,
    visual: file, visualBytes: glb.length, visualTris: triCount,
    colliders: colliderFile, colliderBodies: cellColliders.length,
  }
  cellRecords.push(rec)
  console.log('cell', cell.id, 'tris', triCount, 'bytes', glb.length, 'colliders', cellColliders.length)
}
console.log('colliders total in cells:', cellRecords.reduce((a, c) => a + c.colliderBodies, 0), 'raw:', rawColliders.colliders.length)

// ---------------------------------------------------------------------------
// 3. Stairs collision strip: drop profile riser rows, keep only 3 lateral cols
// ---------------------------------------------------------------------------
const profilePath = join(data, 'corridor', 'profile.json')
const profileText = await readFile(profilePath, 'utf8')
const profile = JSON.parse(profileText)
const i0 = profile.arrays.s.findIndex((s) => s >= 8250)
let i1 = i0
while (i1 + 1 < profile.arrays.s.length && profile.arrays.s[i1 + 1] <= 8342) i1++
const rowIds = []
for (let i = i0; i <= i1; i++) if (!profile.arrays.riser[i]) rowIds.push(i)
const a = profile.arrays
const stairsCollision = {
  schemaVersion: 'p1-stairs-collision-1',
  source: 'corridor/profile.json',
  sourceHash: sha(profileText),
  sRange: [8250, 8342],
  lats: [-2.3, 0, 2.3],
  dys: [-0.0, 0.018, 0.0],
  rows: rowIds.length,
  data: {
    s: rowIds.map((i) => a.s[i]), x: rowIds.map((i) => a.x[i]), y: rowIds.map((i) => a.y[i]),
    z: rowIds.map((i) => a.z[i]), tx: rowIds.map((i) => a.tx[i]), tz: rowIds.map((i) => a.tz[i]),
  },
  notes: ['riser=1 rows removed so the capsule follows a continuous 17° ramp; visual still uses corridor chunks'],
}
await writeJson(join(generated, 'stairs.collision.json'), stairsCollision)
console.log('stairs collision rows:', rowIds.length, 'of', i1 - i0 + 1)

// ---------------------------------------------------------------------------
// 3b. Stairs cells: two corridor chunks + split props + per-cell collision JSON
// ---------------------------------------------------------------------------
const STAIRS_CELLS = [
  { id: 'stairs-a', s0: 8250, s1: 8292.9, chunk: 'corridor-041.glb' },
  { id: 'stairs-b', s0: 8292.9, s1: 8342, chunk: 'corridor-042.glb' },
]
const corridorManifest = JSON.parse(await readFile(join(data, 'corridor', 'manifest.json'), 'utf8'))
const profileValues = profile.arrays
function nearestProfileS(x, z) {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < profileValues.x.length; i += 8) {
    const dx = profileValues.x[i] - x, dz = profileValues.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = i }
  }
  const lo = Math.max(0, best - 8), hi = Math.min(profileValues.x.length - 1, best + 8)
  for (let i = lo; i <= hi; i++) {
    const dx = profileValues.x[i] - x, dz = profileValues.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = i }
  }
  return profileValues.s[best]
}

const propsPath = join(data, 'corridor', 'props-shibapan.glb')
const propsDoc = await io.read(propsPath)
const propPrim = propsDoc.getRoot().listMeshes()[0].listPrimitives()[0]
const propPos = propPrim.getAttribute('POSITION').getArray()
const propIdx = propPrim.getIndices().getArray()
const propBuckets = STAIRS_CELLS.map(() => [])
let propsKept = 0
for (let t = 0; t < propIdx.length; t += 3) {
  const i0p = propIdx[t] * 3, i1p = propIdx[t + 1] * 3, i2p = propIdx[t + 2] * 3
  const cx = (propPos[i0p] + propPos[i1p] + propPos[i2p]) / 3
  const cz = (propPos[i0p + 2] + propPos[i1p + 2] + propPos[i2p + 2]) / 3
  const s = nearestProfileS(cx, cz)
  const ci = STAIRS_CELLS.findIndex((c) => s >= c.s0 && s < c.s1)
  if (ci >= 0) { propBuckets[ci].push(propIdx[t], propIdx[t + 1], propIdx[t + 2]); propsKept++ }
}

const stairsCellRecords = []
for (let ci = 0; ci < STAIRS_CELLS.length; ci++) {
  const cell = STAIRS_CELLS[ci]
  const chunk = corridorManifest.chunks.find((c) => c.glb.endsWith(cell.chunk))
  const chunkPath = join(data, 'corridor', cell.chunk)
  const chunkBytes = (await stat(chunkPath)).size
  const docP = cloneDocument(propsDoc)
  const meshP = docP.getRoot().listMeshes()[0]
  const primP = meshP.listPrimitives()[0]
  const indices = propBuckets[ci]
  const acc = docP.createAccessor('props_cell_index_' + ci).setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(docP.getRoot().listBuffers()[0])
  primP.setIndices(acc)
  await docP.transform(weld(), prune())
  const propGlb = await io.writeBinary(docP)
  const propRel = `corridor/cells/${cell.id}.props.glb`
  await writeFile(join(data, propRel), propGlb)

  // Per-cell ramp collision rows (keep 1.2 m overlap at boundaries).
  const keep = []
  for (let i = 0; i < profileValues.s.length; i++) {
    if (profileValues.riser[i]) continue
    if (profileValues.s[i] >= cell.s0 - 1.2 && profileValues.s[i] <= cell.s1 + 1.2) keep.push(i)
  }
  const collisionFile = `generated/${cell.id}.collision.json`
  await writeJson(join(data, collisionFile), {
    schemaVersion: 'p1-stairs-collision-cell-1', cell: cell.id, sRange: [cell.s0, cell.s1],
    lats: stairsCollision.lats, dys: stairsCollision.dys, rows: keep.length,
    data: { s: keep.map((i) => profileValues.s[i]), x: keep.map((i) => profileValues.x[i]), y: keep.map((i) => profileValues.y[i]), z: keep.map((i) => profileValues.z[i]), tx: keep.map((i) => profileValues.tx[i]), tz: keep.map((i) => profileValues.tz[i]) },
  })
  const rec = {
    id: cell.id, s0: cell.s0, s1: cell.s1,
    visuals: [
      { file: 'corridor/' + cell.chunk, bytes: chunkBytes },
      { file: propRel, bytes: propGlb.length },
    ],
    visualBytes: chunkBytes + propGlb.length,
    visualsTris: (chunk?.tris ?? 0) + indices.length / 3,
    collision: collisionFile,
  }
  stairsCellRecords.push(rec)
  console.log('stairs cell', cell.id, 'visualBytes', rec.visualBytes, 'tris', rec.visualsTris, 'propsTris', indices.length / 3, 'collisionRows', keep.length)
}
console.log('stairs props kept', propsKept, 'of', propIdx.length / 3)

// ---------------------------------------------------------------------------
// 4. Manifest
// ---------------------------------------------------------------------------
const manifest = {
  schemaVersion: 'p1-cells-1',
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/build-world.mjs',
  units: 'metres',
  sources: {
    streetGlb: await shaFile(sourceGlbPath),
    streetColliders: sha(rawColliderText),
    corridorProfile: sha(profileText),
  },
  zones: [
    {
      id: 'street', title: '关帝庙—红门宫古街', kind: 'street', sRange: [1652.6, 1897.5],
      guide: 'generated/street.normalized.json',
      cells: cellRecords,
      lookaheadM: 85, unloadBehindM: 40, groundOverlapM: 1.2,
      notes: [
        'Cells are spatial slices of the source street GLB by triangle-centroid s; materials and textures are cloned per cell.',
        'Cell boundaries 1733 / 1846.15 are aligned to bay/portal gaps and avoid the repaired hairpin chord (1874.6–1896.6).',
        'Collider partitions sum to the source 457 OBBs; cell colliders are selected by nearest source-lane s.',
      ],
    },
    {
      id: 'stairs', title: '十八盘 · 天梯段', kind: 'stairs', sRange: [8250, 8342],
      guide: 'corridor/profile.json', cells: stairsCellRecords,
      lookaheadM: 55, unloadBehindM: 15, groundOverlapM: 1.2,
      notes: [
        'Stairs cells contain one corridor chunk + a spatially filtered props GLB, each with its own generated 3-column smooth ramp collision.',
        'Collision riser rows are dropped at build time; visual steps remain in the GLBs.',
      ],
    },
  ],
}
manifest.deprecatedBy = 'world.v2.json'
await writeJson(join(data, 'cells.manifest.json'), manifest)
console.log('wrote cells.manifest.json')

// ---------------------------------------------------------------------------
// 5. world.v2 · runtime contract (A stage). Routes[] until B joins them to one
//    canonical 0–10412.2 route. Every leaf asset is content-addressed below.
// ---------------------------------------------------------------------------
async function layerRecord(url, extra = {}) {
  const buf = await readFile(join(data, url))
  return { ...extra, url, bytes: buf.length, sha256: sha(buf) }
}
const worldSources = []
for (const s of sourceLedger.sources) {
  const buf = await readFile(resolve(root, s.path))
  worldSources.push({ ...s, bytes: buf.length, sha256: sha(buf) })
}

const v2Routes = []
for (const rc of routeConfig.routes) {
  const z = manifest.zones.find((zz) => zz.id === rc.id)
  if (!z) throw new Error('route config has no manifest zone: ' + rc.id)
  const guide = await layerRecord(z.guide, { schemaVersion: 'guide-1' })
  if (rc.id === 'street') {
    const cells = []
    for (const c of z.cells) {
      const visualRec = await layerRecord(c.visual, { schemaVersion: 'gltf2', triangles: c.visualTris })
      const collisionRec = await layerRecord(c.colliders, { schemaVersion: 'street-obbs-v1' })
      const layers = {
        visual: { format: 'glb', bytes: visualRec.bytes, records: [visualRec], triangles: c.visualTris },
        collision: {
          format: 'street-obbs-v1', bytes: collisionRec.bytes, records: [collisionRec], bodies: c.colliderBodies,
          ground: { derivedFrom: 'route.guide', halfWidthM: rawColliders.lane.halfWidthM, crownM: 0.035, overlapM: rc.groundOverlapM },
        },
        gameplay: null, navigation: null, audio: null, hlod: null,
      }
      cells.push({
        id: c.id, title: c.title, routeId: rc.id, s: [c.s0, c.s1], contentHash: sha(JSON.stringify(layers)), layers,
        stats: { visualBytes: c.visualBytes, triangles: c.visualTris, colliderBodies: c.colliderBodies },
      })
    }
    v2Routes.push({ id: rc.id, title: z.title, kind: z.kind, sMin: rc.sMin, sMax: rc.sMax, guide, spawn: { s: rc.spawnS }, streaming: { lookaheadM: rc.lookaheadM, unloadBehindM: rc.unloadBehindM, groundOverlapM: rc.groundOverlapM }, sourceIds: ['street-full-glb', 'street-colliders', 'street-layout'], cells, notes: z.notes })
  } else if (rc.id === 'stairs') {
    const cells = []
    for (let i = 0; i < z.cells.length; i++) {
      const c = z.cells[i]
      const visRecs = []
      for (const v of c.visuals) visRecs.push(await layerRecord(v.file, { schemaVersion: 'gltf2' }))
      const collisionRec = await layerRecord(c.collision, { schemaVersion: 'stairs-ramp-rows-v1' })
      const colData = JSON.parse(await readFile(join(data, c.collision), 'utf8'))
      const layers = {
        visual: { format: 'glb-set', bytes: c.visualBytes, records: visRecs, triangles: c.visualsTris },
        collision: { format: 'stairs-ramp-rows-v1', bytes: collisionRec.bytes, records: [collisionRec], rows: colData.rows, ground: { lats: colData.lats, dys: colData.dys, note: 'riser rows omitted at build time; hidden 3-column ramp' } },
        gameplay: null, navigation: null, audio: null, hlod: null,
      }
      cells.push({
        id: c.id, title: `${z.title} ${i + 1}`, routeId: rc.id, s: [c.s0, c.s1], contentHash: sha(JSON.stringify(layers)), layers,
        stats: { visualBytes: c.visualBytes, triangles: c.visualsTris },
      })
    }
    v2Routes.push({ id: rc.id, title: z.title, kind: z.kind, sMin: rc.sMin, sMax: rc.sMax, guide, spawn: { s: rc.spawnS }, streaming: { lookaheadM: rc.lookaheadM, unloadBehindM: rc.unloadBehindM, groundOverlapM: rc.groundOverlapM }, sourceIds: ['corridor-profile', 'corridor-manifest', 'corridor-041', 'corridor-042', 'props-shibapan-glb'], cells, notes: z.notes })
  }
}

// ---------------------------------------------------------------------------
// 5b. B1/B2 full-route candidate collision cells. These are a *probe* layer:
//     every 200 m chunk gets a 3-column strip built from profile rows with
//     riser rows omitted (steps become ramps). No runtime gate is claimed yet.
// ---------------------------------------------------------------------------
{
  const fullCells = []
  const fullLats = [-2.3, 0, 2.3]
  const fullDys = fullLats.map((lat) => {
    const i = profile.lats.findIndex((v) => Math.abs(v - lat) < 1e-9)
    if (i < 0) throw new Error('profile.lats missing ' + lat)
    return profile.crossSectionDy[i]
  })
  // B1 candidate hairpin chord: the raw profile centreline still follows the
  // old out-and-back spur at ~1875. For the full-route probe we derive a
  // *separate* guide + collision profile where the s 1874.6–1896.6 rows are
  // replaced by the ADR 0002 chord points. The raw profile is not edited.
  const fa = profile.arrays
  const fpRows = []
  const fullChordEndS = Number(process.env.FULL_CHORD_END_S || hairpinDecision.fullExtensionToS || hairpinDecision.toS)
  const rawAt = (s) => {
    let hi = 0; while (hi < fa.s.length - 1 && fa.s[hi + 1] < s) hi++
    const lo = hi, hi2 = Math.min(fa.s.length - 1, hi + 1)
    const t = Math.max(0, Math.min(1, (s - fa.s[lo]) / Math.max(1e-9, fa.s[hi2] - fa.s[lo])))
    const near = (s - fa.s[lo] < fa.s[hi2] - s) ? lo : hi2
    return { x: fa.x[lo] + (fa.x[hi2] - fa.x[lo]) * t, y: fa.y[lo] + (fa.y[hi2] - fa.y[lo]) * t, z: fa.z[lo] + (fa.z[hi2] - fa.z[lo]) * t, tx: fa.tx[near], tz: fa.tz[near] }
  }
  for (let i = 0; i < fa.s.length; i++) {
    if (fa.s[i] >= hairpinDecision.fromS - 1e-6 && fa.s[i] <= fullChordEndS + 1e-6) continue
    fpRows.push({ s: fa.s[i], x: fa.x[i], y: fa.y[i], z: fa.z[i], tx: fa.tx[i], tz: fa.tz[i], stepIdx: fa.stepIdx[i], zoneIdx: fa.zoneIdx[i], riser: fa.riser[i] })
  }
  for (const q of normalized.lane.points) {
    if (q[0] < hairpinDecision.fromS - 1e-6 || q[0] > hairpinDecision.toS + 1e-6) continue
    fpRows.push({ s: q[0], x: q[1], y: q[2], z: q[3], tx: q[4], tz: q[5], stepIdx: 0, zoneIdx: 0, riser: 0 })
  }
  if (fullChordEndS > hairpinDecision.toS + 1e-6) {
    const oldEnd = normalized.lane.points[normalized.lane.points.length - 1]
    if (Math.abs(oldEnd[0] - hairpinDecision.toS) > 1e-6) throw new Error('normalized chord endpoint mismatch')
    const endPt = rawAt(fullChordEndS)
    const dx = endPt.x - oldEnd[1], dy = endPt.y - oldEnd[2], dz = endPt.z - oldEnd[3]
    const len = Math.hypot(dx, dz)
    const tx = dx / len, tz = dz / len
    for (let s = hairpinDecision.toS + 1; s < fullChordEndS - 1e-6; s += 1) {
      const t = (s - hairpinDecision.toS) / (fullChordEndS - hairpinDecision.toS)
      fpRows.push({ s, x: oldEnd[1] + dx * t, y: oldEnd[2] + dy * t, z: oldEnd[3] + dz * t, tx, tz, stepIdx: 0, zoneIdx: 0, riser: 0 })
    }
    fpRows.push({ s: fullChordEndS, x: endPt.x, y: endPt.y, z: endPt.z, tx, tz, stepIdx: 0, zoneIdx: 0, riser: 0 })
  }
  // B1 full-route bypass candidates from decisions (currently the 3800
  // switchback). They only modify generated/full-profile.json.
  for (const by of decisions.fullBypasses ?? []) {
    const s0 = rawAt(by.fromS), s1 = rawAt(by.toS)
    for (let k = fpRows.length - 1; k >= 0; k--) if (fpRows[k].s >= by.fromS - 1e-6 && fpRows[k].s <= by.toS + 1e-6) fpRows.splice(k, 1)
    const dx = s1.x - s0.x, dy = s1.y - s0.y, dz = s1.z - s0.z, len = Math.hypot(dx, dz)
    const tx = dx / len, tz = dz / len
    const n = Math.max(1, Math.round(by.toS - by.fromS))
    for (let i = 0; i <= n; i++) {
      const s = by.fromS + (by.toS - by.fromS) * (i / n), t = i / n
      fpRows.push({ s, x: s0.x + dx * t, y: s0.y + dy * t, z: s0.z + dz * t, tx, tz, stepIdx: 0, zoneIdx: 0, riser: 0 })
    }
  }
  // B1 smooth U-turn candidates: cubic Bezier aligned to incoming/outgoing
  // tangents. Only modifies generated/full-profile.json.
  for (const cv0 of decisions.fullCurves ?? []) {
    const pullOverride = Number(process.env.FULL_UTURN_PULL || 0)
    const cv = pullOverride ? { ...cv0, pull0: pullOverride, pull1: pullOverride } : cv0
    const p0 = rawAt(cv.fromS), p3 = rawAt(cv.toS)
    for (let k = fpRows.length - 1; k >= 0; k--) if (fpRows[k].s >= cv.fromS - 1e-6 && fpRows[k].s <= cv.toS + 1e-6) fpRows.splice(k, 1)
    const p1 = { x: p0.x + p0.tx * cv.pull0, z: p0.z + p0.tz * cv.pull0 }
    const p2 = { x: p3.x - p3.tx * cv.pull1, z: p3.z - p3.tz * cv.pull1 }
    const n = Math.round(cv.toS - cv.fromS)
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t
      const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x
      const z = u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z
      const dx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x)
      const dz = 3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z)
      const tl = Math.hypot(dx, dz) || 1
      fpRows.push({ s: cv.fromS + (cv.toS - cv.fromS) * t, x, y: p0.y + (p3.y - p0.y) * t, z, tx: dx / tl, tz: dz / tl, stepIdx: 0, zoneIdx: 0, riser: 0 })
    }
  }
  fpRows.sort((a, b) => a.s - b.s)
  const fullProfile = { ...profile, rows: fpRows.length, arrays: { s: fpRows.map((r) => r.s), x: fpRows.map((r) => r.x), y: fpRows.map((r) => r.y), z: fpRows.map((r) => r.z), tx: fpRows.map((r) => r.tx), tz: fpRows.map((r) => r.tz), stepIdx: fpRows.map((r) => r.stepIdx), zoneIdx: fpRows.map((r) => r.zoneIdx), riser: fpRows.map((r) => r.riser) } }
  await writeJson(join(data, 'generated', 'full-profile.json'), fullProfile)
  const fullGuide = await layerRecord('generated/full-profile.json', { schemaVersion: 'guide-1-candidate-chord' })
  for (const c of corridorManifest.chunks) {
    const keep = []
    for (let i = 0; i < fullProfile.arrays.s.length; i++) {
      if (fullProfile.arrays.riser[i]) continue
      if (fullProfile.arrays.s[i] >= c.fromM - 1e-6 && fullProfile.arrays.s[i] <= c.toM + 1e-6) keep.push(i)
    }
    const fullData = { s: [], x: [], y: [], z: [], tx: [], tz: [] }
    for (const i of keep) {
      fullData.s.push(fullProfile.arrays.s[i])
      fullData.x.push(fullProfile.arrays.x[i]); fullData.y.push(fullProfile.arrays.y[i]); fullData.z.push(fullProfile.arrays.z[i]); fullData.tx.push(fullProfile.arrays.tx[i]); fullData.tz.push(fullProfile.arrays.tz[i])
    }
    const collision = {
      schemaVersion: 'p1-full-route-collision-probe-1', cell: c.id, sRange: [c.fromM, c.toM],
      lats: fullLats, dys: fullDys, rows: keep.length,
      data: fullData,
      notes: [`B1 probe: non-riser rows from generated/full-profile.json; 3-column strip; s 1874.6–${fullChordEndS} uses ADR 0002 candidate chord + ${fullChordEndS > hairpinDecision.toS ? 'B1 extension experiment' : 'base chord'}; not runtime-accepted yet`],
    }
    const collisionRel = 'generated/full/' + c.id + '.collision.json'
    await writeJson(join(data, collisionRel), collision)
    const collisionRec = await layerRecord(collisionRel, { schemaVersion: 'full-route-collision-probe-1' })
    const visualUrl = 'corridor/' + c.glb.split('/').pop()
    const visualRec = await layerRecord(visualUrl, { schemaVersion: 'gltf2', triangles: c.tris })
    const layers = {
      visual: { format: 'glb', bytes: visualRec.bytes, records: [visualRec], triangles: c.tris },
      collision: { format: 'corridor-ramp-strip-probe-v1', bytes: collisionRec.bytes, records: [collisionRec], rows: keep.length, bodies: 1, ground: { lats: fullLats, dys: fullDys, note: '3-column strip from profile; riser rows omitted' } },
      gameplay: null, navigation: null, audio: null, hlod: null,
    }
    fullCells.push({ id: 'full-' + c.id.replace('corridor-', ''), title: `全御道 QA ${c.fromM}–${c.toM}`, routeId: 'full', s: [c.fromM, c.toM], contentHash: sha(JSON.stringify(layers)), layers, stats: { visualBytes: visualRec.bytes, triangles: c.tris, colliderBodies: 1 } })
  }
  v2Routes.push({ id: 'full', title: '泰山御道 · 全路线 QA 探针', kind: 'corridor-full-probe', sMin: 0, sMax: profile.lengthM, guide: fullGuide, spawn: { s: 0.5 }, streaming: { lookaheadM: 300, unloadBehindM: 100, groundOverlapM: 1.2 }, sourceIds: ['corridor-profile', 'corridor-manifest'], cells: fullCells, notes: ['B1/B2 probe collision from profile rows; not exposed as a user-facing zone until walk gate passes'] })
  console.log('added full-route probe:', fullCells.length, 'cells,', fullCells.reduce((a, c) => a + c.layers.visual.bytes, 0), 'visual bytes')
}

const worldV2 = {
  schemaVersion: 'world.v2', worldId: 'shuyou-taishan', generatedAt: new Date().toISOString(), generatedBy: 'scripts/build-world.mjs',
  units: 'metres', crs: 'local x=east,y=up,z=south; metres',
  contentHash: sha(JSON.stringify(v2Routes)), routes: v2Routes, sources: worldSources, decisions: decisions.repairs,
  validation: { validator: 'scripts/validate-world.mjs' },
}
await writeJson(join(data, 'world.v2.json'), worldV2)
console.log('wrote world.v2.json contentHash', worldV2.contentHash, 'routes', v2Routes.length, 'cells', v2Routes.reduce((a, r) => a + r.cells.length, 0))
