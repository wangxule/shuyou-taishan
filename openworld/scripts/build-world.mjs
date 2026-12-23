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
// B2 O-6: new candidate decisions live in a separate ledger file; merged into worldV2.decisions below.
const b2CollisionDecisions = JSON.parse(await readFile(join(root, 'world-src', 'decisions', 'b2-collision.json'), 'utf8'))
if (!Array.isArray(b2CollisionDecisions.decisions) || !b2CollisionDecisions.decisions.some((d) => d.id === 'b2-stairs-guardrail-candidate')) throw new Error('world-src decisions b2-collision.json missing b2-stairs-guardrail-candidate')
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

// ---------------------------------------------------------------------------
// 1b. B2 D-02 street tail extension (2026-12-19): lane.toS and route.sMax are
//     1897.5, but the 1 m grid from 1652.6 ends at 1896.6 (245 rows). Append
//     the missing endpoint by continuing the repaired hairpin-chord tangent
//     for 0.9 m. Design-level candidate b2-street-tail-extension-candidate
//     (world-src/decisions/b2-collision.json) — NOT surveyed data.
// ---------------------------------------------------------------------------
const streetTailDecision = b2CollisionDecisions.decisions.find((d) => d.id === 'b2-street-tail-extension-candidate')
if (!streetTailDecision) throw new Error('world-src decisions b2-collision.json missing b2-street-tail-extension-candidate')
// Append the tail to a COPY: street/cells/*.colliders.json spread rawColliders
// (including its 245-row normalizedLane) and are still referenced by the canonical
// world.v2.json; mutating rawColliders.normalizedLane would make that hash chain
// stale. normalized.lane.points is the extended guide (246 rows).
const streetLanePoints = rawColliders.normalizedLane.slice()
{
  const last = streetLanePoints[streetLanePoints.length - 1]
  const prev = streetLanePoints[streetLanePoints.length - 2]
  const tailS = streetTailDecision.toS
  if (Math.abs(last[0] - tailS) > 1e-9) {
    if (last[0] !== streetTailDecision.fromS) throw new Error('street tail extension fromS mismatch: lane ends ' + last[0])
    const ds = Math.round((tailS - last[0]) * 1e9) / 1e9
    const dyPerM = (last[2] - prev[2]) / (last[0] - prev[0])
    const r9 = (v) => Math.round(v * 1e9) / 1e9
    streetLanePoints.push([tailS, r9(last[1] + last[4] * ds), r9(last[2] + dyPerM * ds), r9(last[3] + last[5] * ds), last[4], last[5]])
  }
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
    {
      id: 'b2-street-tail-extension-candidate',
      fromS: 1896.6,
      toS: 1897.5,
      reason: 'lane.toS / route.sMax 1897.5 but the 1 m grid from 1652.6 ends at 1896.6 (Q-04 tail gap)',
      method: 'append endpoint s=1897.5 = last lane row + 0.9 m along the repaired hairpin-chord tangent (y from last-segment slope, 8.10 deg); design-level candidate',
      status: 'candidate-pending-field-validation',
    },
  ],
  lane: { ...rawColliders.lane, points: streetLanePoints, repaired: true },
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
  // b1-full-visual-manifest is written later by full-visual-source.mjs (after the manifest exists);
  // its bytes/sha256 are appended there so the source ledger still validates against the final file.
  if (s.id === 'b1-full-visual-manifest') continue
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
//     B1 G2 (2026-12-19): the full guide s is arc length (cumulative horizontal
//     distance); cell boundaries are the mapped raw chunk boundaries.
// ---------------------------------------------------------------------------
let fullChunkBoundariesArc = null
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
    fpRows.push({ s: q[0], x: q[1], y: q[2], z: q[3], tx: q[4], tz: q[5], stepIdx: -1, zoneIdx: -1, riser: 0 })
  }
  if (fullChordEndS > hairpinDecision.toS + 1e-6) {
    // D-02 appended a tail endpoint at 1897.5 after hairpinDecision.toS; locate the chord endpoint by s.
    const oldEnd = normalized.lane.points.find((q) => Math.abs(q[0] - hairpinDecision.toS) <= 1e-6)
    if (!oldEnd) throw new Error('normalized chord endpoint mismatch')
    const endPt = rawAt(fullChordEndS)
    const dx = endPt.x - oldEnd[1], dy = endPt.y - oldEnd[2], dz = endPt.z - oldEnd[3]
    const len = Math.hypot(dx, dz)
    const tx = dx / len, tz = dz / len
    for (let s = hairpinDecision.toS + 1; s < fullChordEndS - 1e-6; s += 1) {
      const t = (s - hairpinDecision.toS) / (fullChordEndS - hairpinDecision.toS)
      fpRows.push({ s, x: oldEnd[1] + dx * t, y: oldEnd[2] + dy * t, z: oldEnd[3] + dz * t, tx, tz, stepIdx: -1, zoneIdx: -1, riser: 0 })
    }
    fpRows.push({ s: fullChordEndS, x: endPt.x, y: endPt.y, z: endPt.z, tx, tz, stepIdx: -1, zoneIdx: -1, riser: 0 })
  }
  // B1 full-route bypass candidates from decisions (currently the 3800
  // switchback). They only modify generated/full-profile.json.
  for (const by of (decisions.fullBypasses ?? []).filter((x) => x.status === 'candidate-pending-field-validation')) {
    const s0 = rawAt(by.fromS), s1 = rawAt(by.toS)
    for (let k = fpRows.length - 1; k >= 0; k--) if (fpRows[k].s >= by.fromS - 1e-6 && fpRows[k].s <= by.toS + 1e-6) fpRows.splice(k, 1)
    const dx = s1.x - s0.x, dy = s1.y - s0.y, dz = s1.z - s0.z, len = Math.hypot(dx, dz)
    const tx = dx / len, tz = dz / len
    const n = Math.max(1, Math.round(by.toS - by.fromS))
    for (let i = 0; i <= n; i++) {
      const s = by.fromS + (by.toS - by.fromS) * (i / n), t = i / n
      fpRows.push({ s, x: s0.x + dx * t, y: s0.y + dy * t, z: s0.z + dz * t, tx, tz, stepIdx: -1, zoneIdx: -1, riser: 0 })
    }
  }
  // -------------------------------------------------------------------------
  // B1 stairs R1 (task-20, 2026-12-19): stair-preserving bypasses.
  // The three stair-window fullBypasses (8588/8682/8871) are superseded by
  // fullStairBypasses: instead of splicing the window's stair rows out (they
  // carried 807 of the 1633 steps) the raw rows are kept and only x/z move
  // onto the same chord endpoints.  s/y/stepIdx/zoneIdx/riser are untouched.
  //   mode 'redrape'    - t = (s-fromS)/(toS-fromS): linear projection.
  //   mode 'requantize' - re-space the window's steps along the chord.  The
  //                       leading (partial) tread is placed so that its run is
  //                       `runM` (or at t=0 when the raw seam is already
  //                       >= runM); each riser/tread pair then advances `runM`.
  //                       Without `runM` the remaining chord is divided evenly
  //                       over the remaining complete runs (8682: 0.30095 m).
  //                       Trailing non-stair rows in the window are spread
  //                       from the last tread to the chord end (8871).
  //                       y/stepIdx/zoneIdx/riser stay exactly as raw.
  // -------------------------------------------------------------------------
  for (const sb of (decisions.fullStairBypasses ?? []).filter((x) => x.status === 'candidate-pending-field-validation')) {
    const p0 = rawAt(sb.fromS), p1 = rawAt(sb.toS)
    const dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz)
    const tx = dx / len, tz = dz / len
    const W = []
    for (let k = 0; k < fpRows.length; k++) if (fpRows[k].s >= sb.fromS - 1e-6 && fpRows[k].s <= sb.toS + 1e-6) W.push(k)
    W.sort((a, b) => fpRows[a].s - fpRows[b].s || fpRows[a].riser - fpRows[b].riser)
    if (!W.length) throw new Error('fullStairBypass window has no rows: ' + sb.id)
    const setT = (k, t) => { fpRows[k].x = p0.x + dx * t; fpRows[k].z = p0.z + dz * t; fpRows[k].tx = tx; fpRows[k].tz = tz }
    if (sb.mode === 'redrape') {
      for (const k of W) setT(k, (fpRows[k].s - sb.fromS) / (sb.toS - sb.fromS))
      console.log('fullStairBypass', sb.id, 'redrape rows', W.length, 'chord', len.toFixed(3))
      continue
    }
    if (sb.mode !== 'requantize') throw new Error('unknown fullStairBypass mode: ' + sb.mode)
    // 1) leading partial tread: its riser row is the step's riser just before the window
    let leadRiser = -1
    if (fpRows[W[0]].stepIdx >= 0 && fpRows[W[0]].riser === 0) {
      for (let k = 0; k < fpRows.length; k++) {
        if (fpRows[k].riser === 1 && fpRows[k].stepIdx === fpRows[W[0]].stepIdx && fpRows[k].zoneIdx === fpRows[W[0]].zoneIdx) leadRiser = k
      }
      if (leadRiser < 0) throw new Error('fullStairBypass leading tread has no riser row: ' + sb.id)
    }
    // 2) complete runs fully inside the window: riser (riser=1) -> tread (riser=0)
    const runs = []
    let trailingRiser = -1
    for (let i = 0; i < W.length; i++) {
      const k = W[i]
      if (fpRows[k].stepIdx < 0 || fpRows[k].riser !== 1) continue
      const nk = i + 1 < W.length ? W[i + 1] : -1
      if (nk >= 0 && fpRows[nk].riser === 0 && fpRows[nk].stepIdx === fpRows[k].stepIdx && fpRows[nk].zoneIdx === fpRows[k].zoneIdx) runs.push({ riser: k, tread: nk })
      else trailingRiser = k
    }
    if (!runs.length) throw new Error('fullStairBypass window has no complete runs: ' + sb.id)
    // 3) place the leading tread (distance from the fixed riser row -> chord point)
    let tCur = 0
    if (leadRiser >= 0) {
      const target = sb.runM ?? 0.30
      const distAt = (t) => Math.hypot(p0.x + dx * t - fpRows[leadRiser].x, p0.z + dz * t - fpRows[leadRiser].z)
      let t0 = 0
      if (distAt(0) < target) {
        let lo = 0, hi = 1
        for (let it = 0; it < 80; it++) { const m = (lo + hi) / 2; if (distAt(m) < target) lo = m; else hi = m }
        t0 = (lo + hi) / 2
      }
      setT(W[0], t0)
      tCur = t0
    }
    // 4) uniform run: fill the chord (no runM) or use the requested run
    const runTarget = sb.runM != null ? sb.runM : (1 - tCur) * len / runs.length
    for (const r of runs) {
      setT(r.riser, tCur)
      tCur += runTarget / len
      setT(r.tread, tCur)
    }
    // 5) trailing riser (its tread is outside the window): same position as last tread
    if (trailingRiser >= 0) setT(trailingRiser, tCur)
    // 6) trailing non-stair rows: spread from the last tread to the chord end
    const tail = W.filter((k) => fpRows[k].stepIdx < 0)
    for (let j = 0; j < tail.length; j++) setT(tail[j], tCur + (1 - tCur) * (j + 1) / tail.length)
    console.log('fullStairBypass', sb.id, 'requantize rows', W.length, 'runs', runs.length, 'tail', tail.length, 'runM', +runTarget.toFixed(5), 'tCur', +tCur.toFixed(5), 'chord', len.toFixed(3))
  }
  // B1 smooth U-turn candidates: cubic Bezier aligned to incoming/outgoing
  // tangents. Only modifies generated/full-profile.json.
  // fullCurves are applied after bypasses: use the current candidate profile's
  // endpoint tangents (not rawAt) so an arc can start inside an earlier bypass.
  const curAt = (s) => {
    let best = null, bd = Infinity
    for (const r of fpRows) { const d = Math.abs(r.s - s); if (d < bd) { bd = d; best = r } }
    if (!best || bd > 1e-3) throw new Error('fullCurve endpoint not in current candidate profile: ' + s)
    return best
  }
  // Local corner fillets (fullCurves entries with tangentMode !== 'raw'):
  // endpoints/tangents come from the *current* candidate profile instead of
  // rawAt, so a small Bezier can round a corner created by an earlier bypass
  // or curve without disturbing the rest of the span. 'geometric' derives the
  // tangents from neighbouring candidate points (stored tx/tz are unreliable
  // on the stair rows, which use duplicated riser rows).
  const geomTangent = (s, dir) => {
    const cur = curAt(s)
    let od = Infinity, other = null
    for (const r of fpRows) {
      if (dir > 0 ? r.s > s + 1e-6 : r.s < s - 1e-6) {
        const d = dir > 0 ? r.s - s : s - r.s
        if (d < od) { od = d; other = r }
      }
    }
    if (!other) throw new Error('fullCurve geometric tangent has no neighbour: ' + s)
    const dx = (other.x - cur.x) * dir, dz = (other.z - cur.z) * dir
    const l = Math.hypot(dx, dz) || 1
    return { tx: dx / l, tz: dz / l }
  }
  for (const cv0 of (decisions.fullCurves ?? []).filter((x) => x.status === 'candidate-pending-field-validation')) {
    const pullOverride = Number(process.env.FULL_UTURN_PULL || 0)
    const cv = pullOverride ? { ...cv0, pull0: pullOverride, pull1: pullOverride } : cv0
    const tangentMode = cv.tangentMode ?? 'raw'
    let p0, p3, t0, t3
    if (tangentMode === 'raw') {
      p0 = rawAt(cv.fromS); p3 = rawAt(cv.toS)
      t0 = { tx: p0.tx, tz: p0.tz }; t3 = { tx: p3.tx, tz: p3.tz }
    } else {
      p0 = curAt(cv.fromS); p3 = curAt(cv.toS)
      if (tangentMode === 'geometric') {
        t0 = geomTangent(cv.fromS, 1); t3 = geomTangent(cv.toS, -1)
      } else if (tangentMode === 'current') {
        t0 = { tx: p0.tx, tz: p0.tz }; t3 = { tx: p3.tx, tz: p3.tz }
      } else throw new Error('unknown fullCurve tangentMode: ' + tangentMode)
    }
    for (let k = fpRows.length - 1; k >= 0; k--) if (fpRows[k].s >= cv.fromS - 1e-6 && fpRows[k].s <= cv.toS + 1e-6) fpRows.splice(k, 1)
    const p1 = { x: p0.x + t0.tx * cv.pull0, z: p0.z + t0.tz * cv.pull0 }
    const p2 = { x: p3.x - t3.tx * cv.pull1, z: p3.z - t3.tz * cv.pull1 }
    const n = Math.round(cv.toS - cv.fromS)
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t
      const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x
      const z = u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z
      const dx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x)
      const dz = 3 * u * u * (p1.z - p0.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z)
      const tl = Math.hypot(dx, dz) || 1
      fpRows.push({ s: cv.fromS + (cv.toS - cv.fromS) * t, x, y: p0.y + (p3.y - p0.y) * t, z, tx: dx / tl, tz: dz / tl, stepIdx: -1, zoneIdx: -1, riser: 0 })
    }
  }
  // -------------------------------------------------------------------------
  // B1 station reroute (task-27, 2026-12-19): waypoint detours that reconnect
  // the 7 low-confidence stations to the guide (owner W-R1).
  // Each fullDetours entry replaces every row in its source-s window with an
  // n+1 sample fillet-polyline: anchors ([x,z] or [x,z,y]) are joined by
  // straight lines whose corners are rounded with circular arcs (radii[i]).
  // Sampling is equal ARC LENGTH (n = round(toS-fromS) -> same row count as the
  // window it replaces; arrays.s is then reparameterised to arc length below).
  // Optional y anchors are piecewise linear by arc length; without any y
  // anchor the height is linear between the two endpoint rows.
  // -------------------------------------------------------------------------
  const filletPolyline = (anchors, radii) => {
    const norm2 = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
    const pts = [{ x: anchors[0].x, z: anchors[0].z }]
    for (let i = 1; i < anchors.length - 1; i++) {
      const c = anchors[i], p = anchors[i - 1], q = anchors[i + 1]
      const uin = norm2([c.x - p.x, c.z - p.z]), uout = norm2([q.x - c.x, q.z - c.z])
      const phi = Math.acos(Math.max(-1, Math.min(1, uin[0] * uout[0] + uin[1] * uout[1])))
      if (phi < 1e-4) continue
      let r = Array.isArray(radii) ? radii[i - 1] : radii
      if (r == null || r <= 0) continue
      let t = r * Math.tan(phi / 2)
      const lin = Math.hypot(c.x - p.x, c.z - p.z), lout = Math.hypot(q.x - c.x, q.z - c.z)
      const cap = 0.45 * Math.min(lin, lout)
      if (t > cap) { t = cap; r = t / Math.tan(phi / 2) }
      const t1 = [c.x - uin[0] * t, c.z - uin[1] * t], t2 = [c.x + uout[0] * t, c.z + uout[1] * t]
      const b = norm2([uout[0] - uin[0], uout[1] - uin[1]])
      const cd = r / Math.cos(phi / 2)
      const cx = c.x + b[0] * cd, cz = c.z + b[1] * cd
      pts.push({ x: t1[0], z: t1[1] })
      const a1 = Math.atan2(t1[1] - cz, t1[0] - cx), a2 = Math.atan2(t2[1] - cz, t2[0] - cx)
      let da = a2 - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI
      const steps = Math.max(2, Math.ceil(Math.abs(da) * r / 0.15))
      for (let k = 1; k <= steps; k++) { const a = a1 + da * k / steps; pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }) }
    }
    pts.push({ x: anchors[anchors.length - 1].x, z: anchors[anchors.length - 1].z })
    const out = []
    for (const p of pts) { const last = out[out.length - 1]; if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-9) out.push(p) }
    let d = 0; out[0].d = 0
    for (let i = 1; i < out.length; i++) { d += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z); out[i].d = d }
    return { pts: out, length: d }
  }
  fpRows.sort((a, b) => a.s - b.s)
  for (const dt of (decisions.fullDetours ?? []).filter((x) => x.status === 'candidate-pending-field-validation')) {
    const i0 = fpRows.findIndex((r) => r.s >= dt.fromS - 1e-6)
    let i1 = -1; for (let i = fpRows.length - 1; i >= 0; i--) if (fpRows[i].s <= dt.toS + 1e-6) { i1 = i; break }
    if (i0 < 0 || i1 <= i0) throw new Error('fullDetour window not found: ' + dt.id)
    const n = Math.max(1, Math.round(dt.toS - dt.fromS))
    if (i1 - i0 + 1 !== n + 1) throw new Error('fullDetour row count mismatch: ' + dt.id + ' ' + (i1 - i0 + 1) + ' != ' + (n + 1))
    const p0 = fpRows[i0], p3 = fpRows[i1]
    const anchors = [{ x: p0.x, z: p0.z, y: p0.y }, ...dt.anchors.map((a) => ({ x: a[0], z: a[1], y: a.length > 2 ? a[2] : undefined })), { x: p3.x, z: p3.z, y: p3.y }]
    const path = filletPolyline(anchors, dt.radii)
    const P = path.pts, L = path.length
    const ad = anchors.map((a) => { let best = Infinity, bd = 0; for (const q of P) { const dd = Math.hypot(q.x - a.x, q.z - a.z); if (dd < best) { best = dd; bd = q.d } } return bd })
    const knots = anchors.map((a, i) => ({ d: ad[i], y: a.y }))
    const hasYNodes = anchors.some((a, i) => i > 0 && i < anchors.length - 1 && a.y !== undefined)
    let yAt
    if (hasYNodes) {
      for (let i = 0; i < knots.length; i++) if (knots[i].y === undefined) {
        let prev = -1, next = -1
        for (let j = i - 1; j >= 0; j--) if (knots[j].y !== undefined) { prev = j; break }
        for (let j = i + 1; j < knots.length; j++) if (knots[j].y !== undefined) { next = j; break }
        if (prev >= 0 && next >= 0) knots[i].y = knots[prev].y + (knots[next].y - knots[prev].y) * (knots[i].d - knots[prev].d) / (knots[next].d - knots[prev].d)
        else if (prev >= 0) knots[i].y = knots[prev].y
        else knots[i].y = knots[next].y
      }
      yAt = (dd) => { for (let i = 1; i < knots.length; i++) if (dd <= knots[i].d) { const a = knots[i - 1], b = knots[i]; const tt = (dd - a.d) / ((b.d - a.d) || 1); return a.y + (b.y - a.y) * Math.max(0, Math.min(1, tt)) } return knots[knots.length - 1].y }
    } else {
      yAt = (dd) => p0.y + (p3.y - p0.y) * (dd / L)
    }
    const newRows = []
    let j = 0
    for (let i = 0; i <= n; i++) {
      const dd = L * i / n
      while (j < P.length - 2 && P[j + 1].d < dd) j++
      const a = P[j], b = P[j + 1]; const tt = (b.d - a.d) > 1e-12 ? (dd - a.d) / (b.d - a.d) : 0
      const x = a.x + (b.x - a.x) * tt, z = a.z + (b.z - a.z) * tt
      const nx = P[Math.min(P.length - 1, j + 1)].x - P[Math.max(0, j - 1)].x
      const nz = P[Math.min(P.length - 1, j + 1)].z - P[Math.max(0, j - 1)].z
      const nl = Math.hypot(nx, nz) || 1
      newRows.push({ s: dt.fromS + (dt.toS - dt.fromS) * (i / n), x, y: yAt(dd), z, tx: nx / nl, tz: nz / nl, stepIdx: -1, zoneIdx: -1, riser: 0 })
    }
    fpRows.splice(i0, i1 - i0 + 1, ...newRows)
    console.log('fullDetour', dt.id, 'rows', newRows.length, 'pathLen', L.toFixed(1), 'anchors', anchors.length)
  }
  // B1 stair centerline smoothing (clear-05): keep every stair row (s, y,
  // riser, stepIdx/zoneIdx) and only round the horizontal centreline with a
  // Laplacian relaxation inside the window. Tangents are recomputed from the
  // smoothed geometry so the 3-column strip stays orthogonal to the path.
  for (const sm of (decisions.fullStairSmooths ?? []).filter((x) => x.status === 'candidate-pending-field-validation')) {
    const idxs = []
    for (let k = 0; k < fpRows.length; k++) if (fpRows[k].s >= sm.fromS - 1e-6 && fpRows[k].s <= sm.toS + 1e-6) idxs.push(k)
    if (!idxs.length) throw new Error('fullStairSmooth window has no rows: ' + sm.id)
    idxs.sort((a, b) => fpRows[a].s - fpRows[b].s)
    const groups = []
    for (const k of idxs) {
      const last = groups[groups.length - 1]
      if (last && Math.abs(last.s - fpRows[k].s) < 1e-6) last.rows.push(k)
      else groups.push({ s: fpRows[k].s, x: fpRows[k].x, z: fpRows[k].z, rows: [k] })
    }
    if (groups.length < 3) throw new Error('fullStairSmooth needs >=3 distinct s: ' + sm.id)
    const gx = groups.map((g) => g.x), gz = groups.map((g) => g.z)
    const lam = sm.lambda ?? 0.5
    for (let it = 0; it < (sm.iterations ?? 10); it++) {
      const nx = gx.slice(), nz = gz.slice()
      for (let j = 1; j < gx.length - 1; j++) {
        nx[j] = gx[j] * (1 - lam) + ((gx[j - 1] + gx[j + 1]) * lam) / 2
        nz[j] = gz[j] * (1 - lam) + ((gz[j - 1] + gz[j + 1]) * lam) / 2
      }
      for (let j = 0; j < gx.length; j++) { gx[j] = nx[j]; gz[j] = nz[j] }
    }
    for (let j = 0; j < groups.length; j++) for (const k of groups[j].rows) { fpRows[k].x = gx[j]; fpRows[k].z = gz[j] }
    for (let j = 0; j < groups.length; j++) {
      const jp = Math.max(0, j - 1), jn = Math.min(groups.length - 1, j + 1)
      const dx = gx[jn] - gx[jp], dz = gz[jn] - gz[jp], l = Math.hypot(dx, dz) || 1
      for (const k of groups[j].rows) { fpRows[k].tx = dx / l; fpRows[k].tz = dz / l }
    }
  }
  fpRows.sort((a, b) => a.s - b.s)

  // -------------------------------------------------------------------------
  // P2 B2 (task-98 follow-up) — minimum turning radius smoothing (>= 3 m).
  // The corridor baseline has 112 anchor corners with radius < 3 m (max single-row turn
  // 91.1 deg, min radius 0.61 m). Relax unique-position anchors (riser rows share their
  // tread's x,z) with a Laplacian filter until every anchor turn has radius >= 3 m.
  // y is untouched; slope is re-checked afterwards (max 36.49 deg, unchanged).
  // -------------------------------------------------------------------------
  {
    const MIN_TURN_RADIUS_M = process.env.FULL_MIN_TURN_RADIUS_M ? Number(process.env.FULL_MIN_TURN_RADIUS_M) : 3.0
    const anchors = []
    for (let i = 0; i < fpRows.length; i++) if (i === 0 || Math.hypot(fpRows[i].x - fpRows[i - 1].x, fpRows[i].z - fpRows[i - 1].z) > 1e-6) anchors.push(i)
    const m = anchors.length
    let x = fpRows.map((r) => r.x), z = fpRows.map((r) => r.z)
    const turnStats = () => {
      let bad = 0, maxTurn = 0, minR = Infinity
      const ds = new Array(m).fill(0)
      for (let i = 1; i < m; i++) ds[i] = Math.hypot(x[anchors[i]] - x[anchors[i - 1]], z[anchors[i]] - z[anchors[i - 1]])
      for (let i = 1; i < m - 1; i++) {
        const h0 = Math.atan2(x[anchors[i]] - x[anchors[i - 1]], z[anchors[i]] - z[anchors[i - 1]])
        const h1 = Math.atan2(x[anchors[i + 1]] - x[anchors[i]], z[anchors[i + 1]] - z[anchors[i]])
        let d = Math.abs(h1 - h0); if (d > Math.PI) d = 2 * Math.PI - d
        const rad = ((ds[i] + ds[i + 1]) / 2) / Math.max(d, 1e-9)
        if (rad < MIN_TURN_RADIUS_M) bad++
        if (d * 180 / Math.PI > maxTurn) maxTurn = d * 180 / Math.PI
        if (rad < minR) minR = rad
      }
      return { bad, maxTurn: +maxTurn.toFixed(1), minR: +minR.toFixed(2) }
    }
    const before = turnStats()
    let iters = 0
    for (; iters < 2000; iters++) {
      const ds = new Array(m).fill(0)
      for (let i = 1; i < m; i++) ds[i] = Math.hypot(x[anchors[i]] - x[anchors[i - 1]], z[anchors[i]] - z[anchors[i - 1]])
      const mark = new Uint8Array(m)
      let bad = 0
      for (let i = 1; i < m - 1; i++) {
        const h0 = Math.atan2(x[anchors[i]] - x[anchors[i - 1]], z[anchors[i]] - z[anchors[i - 1]])
        const h1 = Math.atan2(x[anchors[i + 1]] - x[anchors[i]], z[anchors[i + 1]] - z[anchors[i]])
        let d = Math.abs(h1 - h0); if (d > Math.PI) d = 2 * Math.PI - d
        const rad = ((ds[i] + ds[i + 1]) / 2) / Math.max(d, 1e-9)
        if (rad < MIN_TURN_RADIUS_M) { bad++; for (let k = Math.max(1, i - 4); k <= Math.min(m - 2, i + 4); k++) mark[k] = 1 }
      }
      if (!bad) break
      for (let k = 1; k < m - 1; k++) if (mark[k]) {
        const i = anchors[k]
        x[i] = x[i] * 0.5 + (x[anchors[k - 1]] + x[anchors[k + 1]]) * 0.25
        z[i] = z[i] * 0.5 + (z[anchors[k - 1]] + z[anchors[k + 1]]) * 0.25
      }
    }
    for (let k = 0; k < m; k++) {
      const i = anchors[k], j = k + 1 < m ? anchors[k + 1] : fpRows.length
      for (let q = i + 1; q < j; q++) { x[q] = x[i]; z[q] = z[i] }
    }
    for (let k = 0; k < m; k++) {
      const i = anchors[k], j = k + 1 < m ? anchors[k + 1] : fpRows.length
      const ip = anchors[Math.max(0, k - 1)], inx = anchors[Math.min(m - 1, k + 1)]
      let dx = x[inx] - x[ip], dz = z[inx] - z[ip]
      if (k === 0) { dx = x[anchors[1]] - x[anchors[0]]; dz = z[anchors[1]] - z[anchors[0]] }
      if (k === m - 1) { dx = x[anchors[m - 1]] - x[anchors[m - 2]]; dz = z[anchors[m - 1]] - z[anchors[m - 2]] }
      const l = Math.hypot(dx, dz) || 1
      const rtx = Math.round((dx / l) * 1e4) / 1e4, rtz = Math.round((dz / l) * 1e4) / 1e4
      for (let q = i; q < j; q++) { fpRows[q].x = x[i]; fpRows[q].z = z[i]; fpRows[q].tx = rtx; fpRows[q].tz = rtz }
    }
    // keep serialized profile values compact: round smoothed x/z to mm (same as the corridor data)
    for (let i = 0; i < fpRows.length; i++) { fpRows[i].x = Math.round(fpRows[i].x * 1000) / 1000; fpRows[i].z = Math.round(fpRows[i].z * 1000) / 1000; x[i] = fpRows[i].x; z[i] = fpRows[i].z }
    const after = turnStats()
    let maxSlope = 0
    for (let i = 1; i < fpRows.length; i++) {
      const dds = Math.hypot(fpRows[i].x - fpRows[i - 1].x, fpRows[i].z - fpRows[i - 1].z)
      const dy = Math.abs(fpRows[i].y - fpRows[i - 1].y)
      if (dds < 1e-9) continue
      maxSlope = Math.max(maxSlope, Math.atan2(dy, dds) * 180 / Math.PI)
    }
    if (after.bad !== 0) throw new Error('full turn smoothing did not converge: ' + JSON.stringify(after))
    if (maxSlope > 50) throw new Error('full turn smoothing slope > 50 deg: ' + maxSlope)
    console.log('full turn smoothing (min radius ' + MIN_TURN_RADIUS_M + ' m): anchors', m, 'before', JSON.stringify(before), 'after', JSON.stringify(after), 'iters', iters, 'maxSlope', maxSlope.toFixed(2))
  }

  // -------------------------------------------------------------------------
  // B1 G2 arc-length reparameterization (full probe guide only; 2026-12-19).
  // Everything above is expressed in the historical raw-profile parameter
  // ("source s", 0-10412.2). From here the full guide uses ARC LENGTH:
  //   s[i] = cumulative horizontal (x,z) distance along the candidate centreline
  // so delta s == horizontal step length and sMax is the real route length
  // (8902.465 m, previously 10412.2). Chunk boundaries and stairSections are
  // mapped through the same source-s -> arc table so every cell/chunk still
  // covers the same piece of visual geometry. Candidate decisions remain in
  // the source-s domain (they were applied above, before this mapping).
  // -------------------------------------------------------------------------
  const sourceS = fpRows.map((r) => r.s)
  const sourceSMax = sourceS[sourceS.length - 1]
  const arcS = new Array(fpRows.length)
  arcS[0] = 0
  let zeroLengthSteps = 0
  for (let i = 1; i < fpRows.length; i++) {
    const h = Math.hypot(fpRows[i].x - fpRows[i - 1].x, fpRows[i].z - fpRows[i - 1].z)
    arcS[i] = arcS[i - 1] + h
    if (h < 1e-6) zeroLengthSteps++
  }
  const arcAtSourceS = (q) => {
    if (q <= sourceS[0]) return 0
    if (q >= sourceSMax) return arcS[arcS.length - 1]
    let lo = 0, hi = sourceS.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (sourceS[m] < q) lo = m + 1; else hi = m }
    if (sourceS[lo] === q) return arcS[lo]
    const i0 = lo - 1
    const t = (q - sourceS[i0]) / (sourceS[lo] - sourceS[i0])
    return arcS[i0] + (arcS[lo] - arcS[i0]) * t
  }
  const chunkBoundariesArc = corridorManifest.chunks.map((c) => ({ from: arcAtSourceS(c.fromM), to: arcAtSourceS(c.toM) }))
  const stairSectionsArc = (profile.stairSections ?? []).map((ss) => ({ ...ss, fromM: arcAtSourceS(ss.fromM), toM: arcAtSourceS(ss.toM) }))
  const arcSMax = arcS[arcS.length - 1]
  for (let i = 0; i < fpRows.length; i++) fpRows[i].s = arcS[i]
  fullChunkBoundariesArc = chunkBoundariesArc
  // -------------------------------------------------------------------------
  // W8 (task-118): 25-site guide Y reprofile -> real lod0 floor height.
  // s is horizontal arc length; only y changes (x/z/s untouched). Table comes from
  // scripts/site25-y-reprofile.mjs -> world-src/panorama/site25-yadjust.json.
  // -------------------------------------------------------------------------
  if (!process.env.W8_SKIP_YADJUST) {
    try {
      const yadj = JSON.parse(await readFile(join(root, 'world-src/panorama/site25-yadjust.json'), 'utf8'))
      let nApplied = 0
      for (const w of yadj.windows ?? []) for (const r of w.rows ?? []) {
        if (Math.abs(fpRows[r.i].s - r.s) > 1e-6) throw new Error('W8 yadjust index mismatch ' + w.stationId + ' i=' + r.i + ' want s=' + r.s + ' got ' + fpRows[r.i].s)
        fpRows[r.i].y = r.yNew
        nApplied++
      }
      console.log('W8 y reprofile applied: ' + nApplied + ' rows across ' + (yadj.windows ?? []).length + ' station windows')
    } catch (e) { if (e && e.code === 'ENOENT') console.log('W8 y reprofile: site25-yadjust.json missing (skip)'); else throw e }
  }
  // -------------------------------------------------------------------------
  // B1 G1 full-route decision provenance (task-34, 2026-12-19).
  // Active candidate decisions were applied above in the SOURCE-s domain
  // (raw-profile parameter 0..sourceSMax). Their windows are mapped to arc-s
  // with the same arcAtSourceS table used for the guide and cell boundaries.
  // A full cell gets the ids of every active candidate window intersecting
  // its arc interval; cells with no such window get the explicit baseline
  // marker (unmodified corridor baseline rows). hairpin-chord-candidate is a
  // street repair whose full-route extension is [fromS, fullExtensionToS]
  // (see fullChordEndS above); stairs-riser-omit is a stairs collision filter
  // only and therefore is not a full-route decision id.
  // -------------------------------------------------------------------------
  const BASELINE_DECISION_ID = 'corridor-baseline-no-candidate-change'
  const fullRouteDecisionWindows = []
  for (const group of ['fullBypasses', 'fullCurves', 'fullStairSmooths', 'fullStairBypasses', 'fullDetours']) {
    for (const d of (decisions[group] ?? [])) {
      if (d.status !== 'candidate-pending-field-validation' || !Number.isFinite(d.fromS) || !Number.isFinite(d.toS)) continue
      fullRouteDecisionWindows.push({ id: d.id, group, fromS: d.fromS, toS: d.toS, arcFromS: arcAtSourceS(d.fromS), arcToS: arcAtSourceS(d.toS) })
    }
  }
  const hpFull = (decisions.repairs ?? []).find((d) => d.id === 'hairpin-chord-candidate')
  if (hpFull) {
    const hpToS = Number.isFinite(hpFull.fullExtensionToS) ? hpFull.fullExtensionToS : hpFull.toS
    fullRouteDecisionWindows.push({ id: hpFull.id, group: 'repairs.fullExtension', fromS: hpFull.fromS, toS: hpToS, arcFromS: arcAtSourceS(hpFull.fromS), arcToS: arcAtSourceS(hpToS) })
  }
  fullRouteDecisionWindows.sort((a, b) => (a.arcFromS - b.arcFromS) || a.id.localeCompare(b.id))
  if (new Set(fullRouteDecisionWindows.map((w) => w.id)).size !== fullRouteDecisionWindows.length) throw new Error('duplicate full-route candidate decision id')
  const fullRouteDecisionIds = fullRouteDecisionWindows.map((w) => w.id)
  const provenanceCellStats = { candidateCells: 0, baselineCells: 0 }
  // B1 stairs R1: after the re-drape/re-quantize the arc-space tread run
  // changed; refresh the full stairSections means from the actual stair
  // rows (stepRiseM is unchanged because y was untouched; steps/fromM/toM
  // already follow the mapped array).  runM is the arc-space mean tread run.
  {
    const zstats = new Map()
    for (let i = 0; i < fpRows.length; i++) {
      const r = fpRows[i]
      if (r.stepIdx < 0) continue
      if (!zstats.has(r.zoneIdx)) zstats.set(r.zoneIdx, new Map())
      const m = zstats.get(r.zoneIdx)
      if (!m.has(r.stepIdx)) m.set(r.stepIdx, {})
      const e = m.get(r.stepIdx)
      if (r.riser === 1) e.r = i; else e.t = i
    }
    for (let z = 0; z < stairSectionsArc.length; z++) {
      const m = zstats.get(z)
      if (!m) continue
      let sumRise = 0, sumRun = 0, n = 0
      for (const e of m.values()) { if (e.r == null || e.t == null || e.t < e.r) continue; sumRise += fpRows[e.r].y - fpRows[e.r - 1].y; sumRun += arcS[e.t] - arcS[e.r]; n++ }
      if (n > 0) { stairSectionsArc[z].stepRiseM = sumRise / n; stairSectionsArc[z].runM = sumRun / n }
    }
  }

  const fullProfile = {
    ...profile, rows: fpRows.length, lengthM: arcSMax,
    arrays: { s: arcS, x: fpRows.map((r) => r.x), y: fpRows.map((r) => r.y), z: fpRows.map((r) => r.z), tx: fpRows.map((r) => r.tx), tz: fpRows.map((r) => r.tz), stepIdx: fpRows.map((r) => r.stepIdx), zoneIdx: fpRows.map((r) => r.zoneIdx), riser: fpRows.map((r) => r.riser) },
    stairSections: stairSectionsArc,
    arcLength: {
      schemaVersion: 'arc-length-1',
      definition: 's = cumulative horizontal (x,z) distance along the candidate centreline',
      sMax: arcSMax, sourceSMax, zeroLengthSteps, rows: fpRows.length,
      note: 'candidate decision windows (fullBypasses/fullCurves/fullStairSmooths/fullStairBypasses fromS/toS) and stairSections source values are in the source-s domain; arrays.s / stairSections.fromM/toM in this file are arc length',
    },
    notes: [...(profile.notes ?? []), 'B1 G2 (2026-12-19): arrays.s reparameterized to cumulative horizontal (x,z) distance (arc length): source s 0-' + sourceSMax + ' -> arc 0-' + arcSMax.toFixed(3) + ' m. stairSections.fromM/toM are mapped to arc length; zero-length stair riser steps (h<1e-6) keep equal s.', 'B1 stairs R1 (2026-12-19): fullStairBypasses keep every raw stair row of the 8588/8682/8871 windows (s/y/stepIdx/zoneIdx/riser untouched, only x/z onto the chord); 8682/8871 re-space step runs >=0.30 m; non-stair generated rows use stepIdx/zoneIdx -1. stairSections.fromM/toM are derived from the re-space arc positions.'],
  }
  await writeJson(join(data, 'generated', 'full-profile.json'), fullProfile)
  const fullGuide = await layerRecord('generated/full-profile.json', { schemaVersion: 'full-profile-candidate-1' })
  for (let ci = 0; ci < corridorManifest.chunks.length; ci++) {
    const c = corridorManifest.chunks[ci]
    const cb = chunkBoundariesArc[ci]
    const keep = []
    for (let i = 0; i < fullProfile.arrays.s.length; i++) {
      if (fullProfile.arrays.riser[i]) continue
      if (fullProfile.arrays.s[i] >= cb.from - 1.2 && fullProfile.arrays.s[i] <= cb.to + 1.2) keep.push(i)
    }
    const fullData = { s: [], x: [], y: [], z: [], tx: [], tz: [] }
    for (const i of keep) {
      fullData.s.push(fullProfile.arrays.s[i])
      fullData.x.push(fullProfile.arrays.x[i]); fullData.y.push(fullProfile.arrays.y[i]); fullData.z.push(fullProfile.arrays.z[i]); fullData.tx.push(fullProfile.arrays.tx[i]); fullData.tz.push(fullProfile.arrays.tz[i])
    }
    const collision = {
      schemaVersion: 'p1-full-route-collision-probe-1', cell: c.id, sRange: [cb.from, cb.to],
      lats: fullLats, dys: fullDys, rows: keep.length,
      data: fullData,
      notes: [`B1 probe: non-riser rows from generated/full-profile.json (arc-length s); 3-column strip; candidate decision windows use source s (e.g. 1874.6–${fullChordEndS}) and are mapped to arc length at build; not runtime-accepted yet`],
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
    const cellDecisionWindows = fullRouteDecisionWindows
      .filter((w) => w.arcFromS <= cb.to && w.arcToS >= cb.from)
      .map((w) => ({ id: w.id, group: w.group, fromS: w.fromS, toS: w.toS, arcS: [w.arcFromS, w.arcToS], overlapM: Math.round(Math.max(0, Math.min(w.arcToS, cb.to) - Math.max(w.arcFromS, cb.from)) * 1000) / 1000 }))
    if (cellDecisionWindows.length) provenanceCellStats.candidateCells += 1
    else provenanceCellStats.baselineCells += 1
    const cellDecisionIds = cellDecisionWindows.length ? cellDecisionWindows.map((w) => w.id) : [BASELINE_DECISION_ID]
    const cellDecisionProvenance = cellDecisionWindows.length
      ? {
          schemaVersion: 'b1-decision-provenance-1', kind: 'candidate-window', baseline: false, baselineMarker: null,
          windows: cellDecisionWindows,
          note: 'decisionIds = active candidate decision windows from world-src/decisions/data-repairs.json (source-s fromS/toS mapped with arcAtSourceS) intersecting this cell arc interval [s0,s1].',
        }
      : {
          schemaVersion: 'b1-decision-provenance-1', kind: 'baseline', baseline: true, baselineMarker: BASELINE_DECISION_ID,
          windows: [],
          note: 'no active candidate decision window intersects this cell arc interval: geometry is the unmodified corridor baseline (raw profile rows, arc-length s), attributed to the baseline marker only.',
        }
    fullCells.push({ id: 'full-' + c.id.replace('corridor-', ''), title: `全御道 QA ${cb.from.toFixed(1)}–${cb.to.toFixed(1)}`, routeId: 'full', s: [cb.from, cb.to], contentHash: sha(JSON.stringify(layers)), layers, stats: { visualBytes: visualRec.bytes, triangles: c.tris, colliderBodies: 1 }, decisionIds: cellDecisionIds, decisionProvenance: cellDecisionProvenance })
  }
  if (provenanceCellStats.candidateCells + provenanceCellStats.baselineCells !== fullCells.length) throw new Error('provenance cell count mismatch')
  const baselineCellIds = fullCells.filter((c) => c.decisionProvenance.kind === 'baseline').map((c) => c.id)
  const fullRouteDecisionProvenance = {
    schemaVersion: 'b1-full-route-decision-provenance-1',
    method: 'active candidate decision windows are in source-s; mapped source-s -> arc-s with arcAtSourceS; cell.decisionIds = ids of windows intersecting cell.s; cells with no window carry baselineMarker only',
    sAxis: 'arc-s = full-profile arrays.s = cumulative horizontal (x,z) distance (0..' + arcSMax + ')',
    sourceSMax,
    source: 'world-src/decisions/data-repairs.json',
    baselineMarker: BASELINE_DECISION_ID,
    candidateWindowCount: fullRouteDecisionWindows.length,
    candidateCellCount: provenanceCellStats.candidateCells,
    baselineCellCount: provenanceCellStats.baselineCells,
    baselineCellIds,
    windows: fullRouteDecisionWindows.map((w) => ({ id: w.id, group: w.group, fromS: w.fromS, toS: w.toS, arcFromS: w.arcFromS, arcToS: w.arcToS })),
    excludedActiveCandidates: [{ id: 'stairs-riser-omit', reason: 'stairs route collision heightfield filter (appliesTo=stairs); no fromS/toS window and not applied to the full guide' }],
    note: 'decisionIds lists candidate-pending-field-validation decisions only; none is accepted. ' + provenanceCellStats.baselineCells + '/' + fullCells.length + ' cells have no candidate window and are marked ' + BASELINE_DECISION_ID + ' (unmodified corridor baseline geometry); ' + provenanceCellStats.candidateCells + '/' + fullCells.length + ' cells are attributed to ' + fullRouteDecisionWindows.length + ' active candidate windows.',
  }
  v2Routes.push({ id: 'full', title: '泰山御道 · 全路线 QA 探针', kind: 'corridor-full-probe', sMin: 0, sMax: arcSMax, courtyardSMax: 284, guide: fullGuide, spawn: { s: 0.5 }, streaming: { lookaheadM: 300, unloadBehindM: 100, groundOverlapM: 1.2 }, sourceIds: ['corridor-profile', 'corridor-manifest', 'b1-decision-ledger'], cells: fullCells, arcLength: fullProfile.arcLength, decisionIds: fullRouteDecisionIds, decisionProvenance: fullRouteDecisionProvenance, notes: ['B1/B2 probe collision from profile rows; not exposed as a user-facing zone until walk gate passes', 'B1 G2 (2026-12-19): route s is arc length (cumulative horizontal distance); sMax = ' + arcSMax.toFixed(3) + ' m (source-s was ' + sourceSMax + '). Cell s ranges are mapped raw chunk boundaries; collision sRange/data.s use the same arc s.', 'B1 G1 (2026-12-19, task-34): full route + 66 cells carry candidate decisionIds. ' + fullRouteDecisionWindows.length + ' active candidate windows mapped source-s -> arc-s; ' + provenanceCellStats.candidateCells + ' cells have overlapping candidate window ids, ' + provenanceCellStats.baselineCells + ' cells carry only ' + BASELINE_DECISION_ID + ' (no candidate window intersects).'] })
  // decision ledger source entry (sha/bytes bound by validate-world)
  if (!worldSources.some((s) => s.id === 'b1-decision-ledger')) {
    const dpath = 'world-src/decisions/data-repairs.json'
    const dbuf = await readFile(resolve(root, dpath))
    worldSources.push({ id: 'b1-decision-ledger', path: dpath, role: 'decision-ledger', license: 'MIT-project-original', confidence: 'designed', bytes: dbuf.length, sha256: sha(dbuf) })
  }
  console.log('added full-route probe:', fullCells.length, 'cells,', fullCells.reduce((a, c) => a + c.layers.visual.bytes, 0), 'visual bytes')
}

// B2 W1: env parsed before worldV2 so a staged bake can pin generatedAt to the
// canonical snapshot (the full visual manifest inherits it -> sha stays B1-stable).
const { adoptColliderProxyV1, resolveCollisionRoutes } = await import('./collision-proxy-bake.mjs')
const b2Routes = resolveCollisionRoutes(process.env.B2_COLLISION_ROUTES)
const b2Stage = process.env.B2_COLLISION_STAGE === '1'
let stageGeneratedAt = null
if (b2Stage) {
  try { stageGeneratedAt = JSON.parse(await readFile(join(data, 'world.v2.json'), 'utf8')).generatedAt || null } catch { stageGeneratedAt = null }
}
const worldV2 = {
  schemaVersion: 'world.v2', worldId: 'shuyou-taishan', generatedAt: stageGeneratedAt || new Date().toISOString(), generatedBy: 'scripts/build-world.mjs',
  units: 'metres', crs: 'local x=east,y=up,z=south; metres',
  contentHash: sha(JSON.stringify(v2Routes)), routes: v2Routes, sources: worldSources, decisions: [...decisions.repairs, ...(decisions.fullBypasses ?? []), ...(decisions.fullCurves ?? []), ...(decisions.rejectedBypasses ?? []), ...(decisions.fullStairSmooths ?? []), ...(decisions.fullStairBypasses ?? []), ...(decisions.fullDetours ?? []), ...(b2CollisionDecisions.decisions ?? [])],
  validation: { validator: 'scripts/validate-world.mjs' },
}
// ---------------------------------------------------------------------------
// 6. M13 v4 realistic art overlay (see scripts/v4-overlay.mjs and docs/B.md)
//    full  -> allpaving 66 chunks (v4 paving material, v3 geometry/collision)
//    stairs-> man18 11 chunks 8251.5–8890.1 (+ v4-aware per-cell ramp collision)
// ---------------------------------------------------------------------------
const { applyV4Overlay } = await import('./v4-overlay.mjs')
const v4Summary = await applyV4Overlay(worldV2, { data, io, sha, layerRecord, profile, fullChunkBoundariesArc })
worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
worldV2.v4 = v4Summary
// ---------------------------------------------------------------------------
// 7. B1 G4 full 66-cell same-source visual re-loft (task-32)
//    Replay the v3 13-column sweep from generated/full-profile.json (candidate
//    x/y/z/tx/tz/s) into generated/full-visual/paving-XXX.glb, then swap the
//    full route visual layer/provenance. Old v4 allpaving stays read-only.
// ---------------------------------------------------------------------------
const { applyFullVisualSource } = await import('./full-visual-source.mjs')
const visualSourceSummary = await applyFullVisualSource(worldV2, { data, io, sha, layerRecord })
worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
worldV2.visualSource = visualSourceSummary
// ---------------------------------------------------------------------------
// 8. B2 W1 collider-proxy-v1 adoption.
//    B2_COLLISION_ROUTES: '' / unset -> legacy no-op; street | stairs | full | csv | all
//    B2_COLLISION_STAGE=1 -> write public/data/world.v2.b2.json ONLY (world.v2.json untouched)
//    Atomic per route: every cell of a selected route switches together.
// ---------------------------------------------------------------------------
const canonicalWorldPath = join(data, 'world.v2.json')
let previousCanonicalBuf = null
try { previousCanonicalBuf = await readFile(canonicalWorldPath) } catch { previousCanonicalBuf = null }
let b2Summary = null
if (b2Routes.length > 0) {
  b2Summary = await adoptColliderProxyV1(worldV2, undefined, { routes: b2Routes, stage: b2Stage })
  // P2 B 岱庙去主路化: cut route collision for s < full.courtyardSMax (284) — no route ramp in the courtyard.
  const courtyardCut = b2Routes.includes('full') ? (await import('./collision-proxy-bake.mjs')).applyFullCourtyardCut(worldV2) : null
  if (courtyardCut) console.log('P2 B courtyard cut:', JSON.stringify(courtyardCut))
  if (courtyardCut && b2Summary) {
    const fullRs = b2Summary.routeSummaries.find((x) => x.id === 'full')
    if (fullRs) fullRs.collisionBytes = worldV2.routes.find((r) => r.id === 'full').cells.reduce((s2, c) => s2 + ((c.layers.collision && c.layers.collision.bytes) || 0), 0)
  }
  worldV2.contentHash = sha(JSON.stringify(worldV2.routes))

  const b2InputRels = [
    'public/data/generated/street.normalized.json',
    'public/data/street/street-layout.json',
    'public/data/street/street-colliders.json',
    ...(worldV2.routes.find((r) => r.id === 'street').cells.map((c) => 'public/data/street/cells/' + c.id + '.colliders.json')),
    'public/data/corridor/profile.json',
    'public/data/generated/full-profile.json',
    'world-src/collision-design/stairs-guardrail.json',
    'world-src/collision-design/stairs-fold-mitigation.json',
    'world-src/collision-design/street-fold-mitigation.json',
    'world-src/decisions/b2-collision.json',
    'world-src/decisions/data-repairs.json',
    'world-src/sources.json',
    'public/data/collision-candidate/street-a.collider-proxy.json',
    'public/data/collision-candidate/street-b.collider-proxy.json',
    'public/data/collision-candidate/street-c.collider-proxy.json',
    'scripts/collision-proxy-bake.mjs',
    'scripts/build-world.mjs',
  ]
  const b2InputSha256 = {}
  for (const rel of b2InputRels) {
    const buf = await readFile(join(root, rel))
    b2InputSha256[rel] = { bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') }
  }

  const CONTRACT_BUDGETS = { street: 621639, stairs: 232891, full: 1571617 }
  let prevWorld = null
  try { prevWorld = JSON.parse(previousCanonicalBuf.toString('utf8')) } catch { prevWorld = null }
  const budgetRoutes = b2Summary.routeSummaries.map((rs) => {
    const prevRoute = prevWorld && prevWorld.routes ? prevWorld.routes.find((r) => r.id === rs.id) : null
    const oldBytes = prevRoute ? prevRoute.cells.reduce((a, c) => a + ((c.layers && c.layers.collision && c.layers.collision.bytes) || 0), 0) : null
    const limit = CONTRACT_BUDGETS[rs.id]
    return {
      id: rs.id,
      collisionBytes: rs.collisionBytes,
      previousCanonicalCollisionBytes: oldBytes,
      contractBudgetBytes: limit,
      withinContractBudget: rs.collisionBytes <= limit,
      ratioToContractBudget: limit ? Math.round((rs.collisionBytes / limit) * 1000) / 1000 : null,
    }
  })
  const maxCellBytes = b2Summary.docs.reduce((m, d) => Math.max(m, d.bytes), 0)
  b2Summary.stage = b2Stage
  b2Summary.worldOut = 'public/data/' + (b2Stage ? 'world.v2.b2.json' : 'world.v2.json')
  b2Summary.previousCanonical = previousCanonicalBuf
    ? { bytes: previousCanonicalBuf.length, sha256: createHash('sha256').update(previousCanonicalBuf).digest('hex'), contentHash: prevWorld ? prevWorld.contentHash : null }
    : null
  b2Summary.inputSha256 = b2InputSha256
  b2Summary.budget = {
    contract: 'B2-collision-contract section 8.6 read-time fixed budgets (street 621639, stairs 232891, full 1571617); single cell limit 250000 bytes',
    routes: budgetRoutes,
    singleCell: { maxBytes: maxCellBytes, limitBytes: 250000, pass: maxCellBytes <= 250000 },
    stairsOverBudgetReason: '360 stairs rail boxes (B1/B2 candidate guardrails) moved from runtime code into the data document; contract section 8.5 requires them in the bake. Needs lead waiver D-04 (recorded as over budget, not silently passed).',
  }
}

// ---------------------------------------------------------------------------
// 9. B3 streaming contract (additive, docs/plans/B3-streamer-v2.md section 4).
//    Explicit legacy requiredLayers ("collision") + prefetch window, timeouts,
//    retry and byte budgets for every route. Content hash is recomputed last.
//    NOTE: re-running build-world changes the canonical contentHash and therefore
//    requires a B1 evidence re-freeze; the frozen canonical snapshot is untouched
//    until that is done (public/data/world.v2.b3.json is the staged B3 manifest).
// ---------------------------------------------------------------------------
{
  const { applyB3StreamingToRoutes } = await import('./b3-streaming-config.mjs')
  applyB3StreamingToRoutes(worldV2.routes)
  worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
  worldV2.b3Streaming = {
    legacyRequired: true,
    requiredLayers: ['collision'],
    note: 'B3 additive route.streaming fields; legacy requiredLayers=[collision] is an explicit transition value, not the final gate triad.',
    generatedBy: 'scripts/build-world.mjs',
  }
  // B3 M4: the bake evidence must carry the FINAL world contentHash (after the additive
  // route.streaming fields), otherwise B2 Q-10's bakeHashMatch compares a pre-B3 hash.
  if (b2Summary) {
    b2Summary.worldContentHash = worldV2.contentHash
    b2Summary.worldContentHashBeforeB3 = sha(JSON.stringify(worldV2.routes.map((r) => ({ ...r, streaming: { lookaheadM: r.streaming.lookaheadM, unloadBehindM: r.streaming.unloadBehindM, groundOverlapM: r.streaming.groundOverlapM } }))))
    await mkdir(join(root, 'evidence'), { recursive: true })
    await writeJson(join(root, 'evidence', 'b2-adoption-build.json'), b2Summary)
  }
}

// ---------------------------------------------------------------------------
// 10. B4 navigation layer (nav-graph-v1 -> layers.navigation for route full, 66 cells).
//     Opt-in: B4_NAV=1 attaches the navigation layer to the in-memory world;
//     B4_NAV_STAGE=1 writes public/data/world.v2.b4.json ONLY (canonical untouched).
//     Default off: the frozen canonical snapshot + B1 evidence chain stay as-is
//     until the B4 cutover/re-freeze is decided. B4_NAV_REQUIRED=0 keeps full's
//     requiredLayers at ['collision'] (attach layer without gating on it).
// ---------------------------------------------------------------------------
const b4NavStage = process.env.B4_NAV_STAGE === '1'
const b4NavEnabled = b4NavStage || process.env.B4_NAV === '1'
let b4NavSummary = null
if (b4NavEnabled) {
  // B4 cutover (S11): nav-source projection hashes the full pre-nav world text, which
  // includes the top-level b3Streaming provenance block. Preserve canonical's block so a
  // B4_NAV rebuild reproduces the staged/canonical navigation manifest byte-for-byte
  // (build-world's own b3Streaming block is shorter and gives a different projection sha).
  try {
    const canonPrev = previousCanonicalBuf ? JSON.parse(previousCanonicalBuf.toString('utf8')) : null
    if (canonPrev && canonPrev.b3Streaming && !b4NavStage) worldV2.b3Streaming = canonPrev.b3Streaming
  } catch { /* canonical not parseable: keep build-world's block */ }
  const { attachNavigationToWorld } = await import('./b4-nav-layer.mjs')
  b4NavSummary = await attachNavigationToWorld(worldV2, {
    dataDir: data,
    navOutDir: join(data, 'generated', 'nav'),
    profilePath: join(generated, 'full-profile.json'),
    worldPath: canonicalWorldPath,
    requireNavigation: process.env.B4_NAV_REQUIRED !== '0',
  })
  worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
  console.log('B4 navigation layer attached:', JSON.stringify({ cells: b4NavSummary.cells, nodes: b4NavSummary.nodes, edges: b4NavSummary.edges, portals: b4NavSummary.portals, portalEdges: b4NavSummary.portalEdges, navBytes: b4NavSummary.navBytes, requiredLayers: b4NavSummary.requiredLayers, contentHash: worldV2.contentHash }))
  // B4 cutover (S11): the B2 bake evidence must carry the FINAL post-B4 contentHash too
  // (b2 Q-10 bakeHashMatch / determinism evidence compare against the canonical hash).
  if (b2Summary) {
    b2Summary.worldContentHashBeforeB4 = b2Summary.worldContentHash
    b2Summary.worldContentHash = worldV2.contentHash
    await writeJson(join(root, 'evidence', 'b2-adoption-build.json'), b2Summary)
  }
}

// ---------------------------------------------------------------------------
// 11. Panorama P0 world.v3 stage (additive). WORLD_V3_STAGE=1 attaches
//     world-src/panorama/attractions.json and writes public/data/world.v3.json ONLY
//     (canonical world.v2.json untouched). The normal staging path is
//     scripts/stage-world-v3.mjs, which needs no full rebuild: world.v3 is
//     world.v2 + attractions[]/attractionsHash/panorama, contentHash unchanged.
//     WORLD_V3_STAGE=1 cannot be combined with the B2/B4 stage flags.
// ---------------------------------------------------------------------------
const worldV3Stage = process.env.WORLD_V3_STAGE === '1'
if (worldV3Stage && (b2Stage || b4NavStage)) throw new Error('WORLD_V3_STAGE=1 cannot be combined with B2_COLLISION_STAGE=1 / B4_NAV_STAGE=1')
if (worldV3Stage) {
  const { attachAttractionsV3 } = await import('./world-v3-attach.mjs')
  const attached = await attachAttractionsV3(worldV2, { root, stagedBy: 'scripts/build-world.mjs (WORLD_V3_STAGE=1)' })
  console.log('world.v3 attractions attached:', JSON.stringify(attached))
  if (worldV2.contentHash !== sha(JSON.stringify(worldV2.routes))) throw new Error('world.v3 contentHash changed while attaching attractions')
}
const worldOutPath = worldV3Stage ? join(data, 'world.v3.json') : b4NavStage ? join(data, 'world.v2.b4.json') : b2Stage ? join(data, 'world.v2.b2.json') : canonicalWorldPath
await writeJson(worldOutPath, worldV2)
console.log('wrote ' + (worldV3Stage ? 'world.v3.json' : b4NavStage ? 'world.v2.b4.json' : b2Stage ? 'world.v2.b2.json' : 'world.v2.json') + ' contentHash', worldV2.contentHash, 'routes', v2Routes.length, 'cells', v2Routes.reduce((a, r) => a + r.cells.length, 0), 'v4', JSON.stringify(v4Summary) + (worldV3Stage ? ' attractions ' + worldV2.attractions.length : ''))
console.log('full visual source:', visualSourceSummary.schemaVersion, JSON.stringify(visualSourceSummary.counts), 'manifest', visualSourceSummary.manifest.sha256.slice(0, 16))
if (b2Summary) console.log('B2 collision adoption:', JSON.stringify({ stage: b2Stage, routes: b2Summary.routes, bytes: b2Summary.routeSummaries.map((r) => r.id + ':' + r.collisionBytes), contentHash: worldV2.contentHash }))
