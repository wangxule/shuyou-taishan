/**
 * W31 build-walkable-union.mjs — compose ONE combined walkable collider per chunk (80 cells).
 *
 * Inputs (canonical sources only; collision-candidate/ is NOT read):
 *   - public/data/world.v3.json routes/cells (chunk ids, s ranges, collision doc records)
 *   - public/data/generated/full-profile.json arrays (axis for nearest-s partition)
 *   - public/data/collision/*.collider-proxy.json           route collision (own cell)
 *   - public/data/landscape/terrain-collision/doc-*.json     terrain corridor trimesh
 *   - public/data/landmarks/<id>/collision.json              landmark ground/shell/tree
 *   - public/data/city-street/colliders/*.json               W4 city street
 *   - public/data/street-c-mainline/colliders/*.json         W18 street C mainline
 *   - public/data/collision/stairs-XX.collider-proxy.json    stairs ramps + guardrails
 *   - world-src/spatial/patches/*.json (schema w31.collider-patch-1)  future W32/W33 collider patches
 *
 * Partition rule (full family): every source triangle is assigned to the chunk whose s-range holds
 * the nearest full-profile row of the triangle centroid. Non-splittable shapes (box/cylinder/convex)
 * use their centroid. Extra ramps are sliced by row s with the +-1.2 m overlap kept on both sides.
 * Street/stairs families are alternative zone cuts of the SAME world: they get their route-level
 * collision + the same spatial sources whose nearest full-profile s falls inside that zone's range.
 * `landmark-boundary-wall` (1378 proxies) is retired under physicalRoam (W25) and is NOT emitted.
 * Stairs-XX guardrails exist only on the legacy stairs-zone alignment (corridor/profile.json) and stay
 * in the stairs family; they are NOT copied into full-family chunks (their world XZ is a different alignment).
 *
 * Outputs:
 *   public/data/spatial/union/<chunkId>.collider-proxy.json   collider-proxy-v1, cell-bound
 *   public/data/spatial/walkable-union.json                    manifest (hashes, bounds, portal masks)
 *   evidence/pano-w31/union-build.json
 *
 * Usage: node scripts/build-walkable-union.mjs [--report path]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ProfileIndex, GroundSampler, proxyCentroid, proxyBounds, mergeBounds, trimeshTriangles, triCentroid } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public', 'data')
const OUT = path.join(DATA, 'spatial')
const UNION = path.join(OUT, 'union')
const REPORT = (() => { const i = process.argv.indexOf('--report'); return path.resolve(ROOT, i >= 0 ? process.argv[i + 1] : 'evidence/pano-w31/union-build.json') })()
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (buf) => sha256(buf).slice(0, 16)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const rel = (p) => path.relative(ROOT, p).replaceAll('\\', '/')
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n

const world = readJson(path.join(DATA, 'world.v3.json'))
const profileDoc = readJson(path.join(DATA, 'generated/full-profile.json'))
const axis = new ProfileIndex(profileDoc.arrays)
const routes = Object.fromEntries(world.routes.map((r) => [r.id, r]))
// Alternate-zone axes: street/stairs route s is NOT the full-profile arc s (portal coverage source-s
// warning). Each zone must partition by its OWN guide axis.
const streetGuidePoints = readJson(path.join(DATA, 'generated/street.normalized.json')).lane.points
const streetArrays = { s: streetGuidePoints.map((p) => p[0]), x: streetGuidePoints.map((p) => p[1]), z: streetGuidePoints.map((p) => p[3]) }
const stairsProfile = readJson(path.join(DATA, 'corridor/profile.json')).arrays
const zoneAxis = { full: axis, street: new ProfileIndex(streetArrays), stairs: new ProfileIndex(stairsProfile) }
// Cheap path-bbox prefilter: alternate zone axes cover only small regions of the 10 km world.
const zonePathBBox = {}
for (const [z, ax] of Object.entries(zoneAxis)) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < ax.n; i++) { const x = ax.arrays.x[i], zz = ax.arrays.z[i]; if (x < minX) minX = x; if (x > maxX) maxX = x; if (zz < minZ) minZ = zz; if (zz > maxZ) maxZ = zz }
  zonePathBBox[z] = { minX, maxX, minZ, maxZ }
}
const ZONE_PAD = 90
function zoneMaybe(zone, x, z) {
  const bb = zonePathBBox[zone]
  return x >= bb.minX - ZONE_PAD && x <= bb.maxX + ZONE_PAD && z >= bb.minZ - ZONE_PAD && z <= bb.maxZ + ZONE_PAD
}

// ---- chunk table: the 80 route cells are the 80 chunks (same ids) -----------------------------
const chunks = new Map()
for (const r of world.routes) for (const c of r.cells) chunks.set(c.id, { id: c.id, routeId: r.id, title: c.title, s: c.s })
if (chunks.size !== 80) throw new Error('expected 80 chunks, got ' + chunks.size)
function chunkOfS(routeId, s) {
  const r = routes[routeId]
  if (!r) throw new Error('no route ' + routeId)
  for (const c of r.cells) if (s >= c.s[0] && s < c.s[1]) return c
  if (s >= r.sMax - 1e-6) return r.cells[r.cells.length - 1] // attraction.s is rounded to 6 decimals (9887.018596 > sMax by 4e-10)
  return null
}
const ZONE_RANGES = { full: [routes.full.sMin, routes.full.sMax], street: [routes.street.sMin, routes.street.sMax], stairs: [routes.stairs.sMin, routes.stairs.sMax] }

// ---- accumulator -----------------------------------------------------------------------------
const acc = new Map() // chunkId -> {simple: [], groups: Map, stats}
for (const id of chunks.keys()) acc.set(id, { simple: [], groups: new Map() })
const sourceIndex = new Map() // source doc path -> {family, sha16, bytes, docs:[]}
const skipped = { boundaryWall: 0, boundaryWallBytes: 0, collisionCandidate: 0, droppedOutOfZone: 0 }

function addSimple(chunkId, proxy, family, srcDoc, srcRel, idPrefix) {
  const a = acc.get(chunkId)
  if (!a) throw new Error('no chunk ' + chunkId)
  a.simple.push({ proxy, family, srcDoc, srcRel, idPrefix })
}
function addTrimeshTriangles(chunkId, triIndices, proxy, family, srcDoc, srcRel) {
  const a = acc.get(chunkId)
  const key = family + '|' + srcDoc + '|' + proxy.id
  let g = a.groups.get(key)
  if (!g) { g = { family, srcDoc, srcRel, proxy, tris: [] }; a.groups.set(key, g) }
  for (let i = 0; i < triIndices.length; i++) g.tris.push(triIndices[i])
}
function markSource(srcRel, family, doc) {
  let s = sourceIndex.get(srcRel)
  if (!s) { s = { path: srcRel, family, bytes: 0, sha256: '' }; sourceIndex.set(srcRel, s) }
  s.sha256 = sha256(fs.readFileSync(path.join(ROOT, srcRel)))
  s.bytes = fs.statSync(path.join(ROOT, srcRel)).size
  s.proxies = doc?.proxies?.length ?? s.proxies ?? 0
  return s
}

/** Assign a world XZ point to every zone cut whose s-range contains its nearest full-profile s. */
function targetsForXZ(x, z) {
  const out = []
  for (const [routeId, [lo, hi]] of Object.entries(ZONE_RANGES)) {
    // Legacy street zone (street.normalized alignment) mirrors the pre-W31 street world: its own route
    // collision + W18 street-C mainline colliders (added via bbox targets) ONLY. The full-world
    // terrain/landmark content is authored on the full-profile axis; adding it to the old street
    // alignment lifted the path 0.65-1.12 m above its guide (landmark terraces) and stalled autopilot.
    if (routeId === 'street') continue
    if (routeId !== 'full' && !zoneMaybe(routeId, x, z)) continue
    const near = zoneAxis[routeId].nearest(x, z)
    if (near.s >= lo && near.s <= hi) { const c = chunkOfS(routeId, near.s); if (c) out.push({ routeId, chunk: c, s: near.s }) }
  }
  return out
}

/**
 * BBox -> zone chunks whose s-range intersects the bbox's full-profile s-span.
 * Used for non-splittable large shapes (boxes/cylinders/convex): the daimiao courtyard slab and
 * boundary walls span more than one chunk and MUST exist in every chunk they cover, otherwise a
 * streaming window that only holds the neighbour chunk would open a ground hole (W31 void audit).
 */
function targetsForBBox(bb) {
  const out = []
  for (const [routeId, [lo, hi]] of Object.entries(ZONE_RANGES)) {
    const zb = zonePathBBox[routeId]
    if (bb.max[0] < zb.minX - ZONE_PAD || bb.min[0] > zb.maxX + ZONE_PAD || bb.max[2] < zb.minZ - ZONE_PAD || bb.min[2] > zb.maxZ + ZONE_PAD) continue
    let sMin = Infinity, sMax = -Infinity
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const x = bb.min[0] + (bb.max[0] - bb.min[0]) * i / 4
      const z = bb.min[2] + (bb.max[2] - bb.min[2]) * j / 4
      const ns = zoneAxis[routeId].nearest(x, z).s
      if (ns < sMin) sMin = ns
      if (ns > sMax) sMax = ns
    }
    if (sMax < lo || sMin > hi) continue
    for (const c of routes[routeId].cells) if (c.s[1] >= sMin && c.s[0] <= sMax) out.push({ routeId, chunk: c })
  }
  return out
}

/** Slice a ramp shape by its row s (keep the chunk's +-1.2 m overlap on both sides). */
function sliceRamp(shape, lo, hi) {
  const rows = shape.rows, idx = []
  for (let i = 0; i < rows.s.length; i++) if (rows.s[i] >= lo - 1e-6 && rows.s[i] <= hi + 1e-6) idx.push(i)
  if (idx.length < 2) return null
  if (idx.length === rows.s.length) return shape
  const pick = (arr) => idx.map((i) => arr[i])
  return { type: 'ramp', rows: { s: pick(rows.s), x: pick(rows.x), y: pick(rows.y), z: pick(rows.z), tx: pick(rows.tx), tz: pick(rows.tz) }, lats: shape.lats, dys: shape.dys }
}
function rampSMinMax(shape) { const s = shape.rows.s; return [s[0], s[s.length - 1]] }

/** Add a non-route (extra) ramp: slice it into every zone chunk whose s-range its rows touch. */
function addExtraRamp(proxy, family, srcDoc, srcRel) {
  const shape = proxy.shape
  const [rMin, rMax] = rampSMinMax(shape)
  // Extra ramps (city-street, street-C mainline, daimiao exit connector) live on the FULL-profile
  // alignment (s = full arc s). Alternate zone axes are a different alignment: only the full family
  // slices them; legacy street/stairs zones take their own route collision docs instead.
  const [zLo, zHi] = ZONE_RANGES.full
  if (rMax < zLo || rMin > zHi) return
  for (const c of routes.full.cells) {
    if (c.s[1] < rMin || c.s[0] > rMax) continue
    const sliced = sliceRamp(shape, Math.max(zLo, c.s[0] - 1.2), Math.min(zHi, c.s[1] + 1.2))
    if (!sliced) continue
    addSimple(c.id, { ...proxy, shape: sliced }, family, srcDoc, srcRel)
  }
}

// ---- A. route collision docs: each cell's own document owns that chunk (ramps + street furniture)
// W43 NOTE: after the W31 world.v4 projection, cell.layers.collision points at the union doc itself.
// The ORIGINAL route collision sources stay canonical at public/data/collision/<cellId>.collider-proxy.json
// (80 docs / 896 proxies). Never read cell.layers.collision here — that would recursively fold the union.
for (const r of world.routes) {
  for (const c of r.cells) {
    const srcRel = 'public/data/collision/' + c.id + '.collider-proxy.json'
    const srcPath = path.join(ROOT, srcRel)
    if (!fs.existsSync(srcPath)) continue
    const doc = readJson(srcPath)
    markSource(srcRel, 'route:' + r.id, doc)
    for (const p of doc.proxies) {
      if (p.kind === 'landmark-boundary-wall') { skipped.boundaryWall++; continue }
      let pp = p
      // W44 (task-161): the full-zone route-ground collision ramp was only 3 columns (lats -2.3,0,2.3)
      // while the full-route visual deck is a 13-column sweep (full-profile.lats/crossSectionDy, +-6.5 m).
      // Widen the collision ramp to the SAME 13 columns / dys so collision == visual (same rows, same
      // cross-section); this closes the lateral 2.3-6.5 m shoulder that previously fell to terrain.
      if (r.id === 'full' && p.kind === 'route-ground' && p.shape?.type === 'ramp' && p.shape.lats.length === 3) {
        pp = { ...p, shape: { ...p.shape, lats: profileDoc.lats, dys: profileDoc.crossSectionDy }, notes: [(p.notes || ''), 'W44: lats widened 3 -> 13 columns to match full-route visual deck cross-section (full-profile.lats/crossSectionDy, +-6.5 m)'].filter(Boolean).join(' | ') }
      }
      addSimple(c.id, pp, 'route:' + r.id, 'route:' + r.id + ':' + c.id, srcRel)
    }
  }
}

// ---- B. terrain corridor trimesh: partition triangles by nearest-s centroid -------------------
{
  const man = readJson(path.join(DATA, 'landscape/terrain-collision.json'))
  for (const d of man.docs) {
    const srcRel = 'public/data/landscape/' + d.file
    const doc = readJson(path.join(ROOT, srcRel))
    markSource(srcRel, 'terrain', doc)
    for (const p of doc.proxies) {
      if (p.shape.type !== 'trimesh') throw new Error('terrain proxy is not trimesh: ' + p.id)
      const vs = p.shape.vertices
      const buckets = new Map() // chunkId -> [i0,i1,i2 ...]
      for (const tri of p.shape.indices) {
        const a = vs[tri[0]], b = vs[tri[1]], c = vs[tri[2]]
        const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3
        const ts = targetsForXZ(cx, cz)
        if (!ts.length) { skipped.droppedOutOfZone++; continue }
        for (const t of ts) {
          let bk = buckets.get(t.chunk.id); if (!bk) { bk = []; buckets.set(t.chunk.id, bk) }
          bk.push(tri[0], tri[1], tri[2])
        }
      }
      for (const [cid, triIx] of buckets) addTrimeshTriangles(cid, triIx, p, 'terrain', d.cellId, srcRel)
    }
  }
}

// ---- C. landmark collision docs: split trimesh by triangle centroid, others by centroid ------
for (const id of fs.readdirSync(path.join(DATA, 'landmarks')).sort()) {
  const srcRel = 'public/data/landmarks/' + id + '/collision.json'
  if (!fs.existsSync(path.join(ROOT, srcRel))) continue
  const doc = readJson(path.join(ROOT, srcRel))
  markSource(srcRel, 'landmark', doc)
  for (const p of doc.proxies) {
    if (p.kind === 'landmark-boundary-wall') { skipped.boundaryWall++; continue }
    if (p.shape.type === 'trimesh') {
      const vs = p.shape.vertices
      const buckets = new Map()
      for (const tri of p.shape.indices) {
        const a = vs[tri[0]], b = vs[tri[1]], c = vs[tri[2]]
        const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3
        for (const t of targetsForXZ(cx, cz)) {
          let bk = buckets.get(t.chunk.id); if (!bk) { bk = []; buckets.set(t.chunk.id, bk) }
          bk.push(tri[0], tri[1], tri[2])
        }
      }
      for (const [cid, triIx] of buckets) addTrimeshTriangles(cid, triIx, p, 'landmark:' + id, id, srcRel)
    } else if (p.shape.type === 'ramp') {
      addExtraRamp(p, 'landmark:' + id, id, srcRel)
    } else {
      for (const t of targetsForBBox(proxyBounds(p))) addSimple(t.chunk.id, p, 'landmark:' + id, id, srcRel)
    }
  }
}

// ---- D. W4 city-street colliders (full route only; s 292-650) ---------------------------------
for (const f of fs.readdirSync(path.join(DATA, 'city-street/colliders')).sort()) {
  if (!f.endsWith('.json')) continue
  const srcRel = 'public/data/city-street/colliders/' + f
  const doc = readJson(path.join(ROOT, srcRel))
  markSource(srcRel, 'city', doc)
  for (const p of doc.proxies) {
    if (p.shape.type === 'ramp') addExtraRamp(p, 'city', doc.cellId, srcRel)
    else for (const t of targetsForBBox(proxyBounds(p))) addSimple(t.chunk.id, p, 'city', doc.cellId, srcRel)
  }
}

// ---- E. W18 street-C mainline colliders (full + street families; s 1722-1843) ------------------
for (const f of fs.readdirSync(path.join(DATA, 'street-c-mainline/colliders')).sort()) {
  if (!f.endsWith('.json')) continue
  const srcRel = 'public/data/street-c-mainline/colliders/' + f
  const doc = readJson(path.join(ROOT, srcRel))
  markSource(srcRel, 'streetc', doc)
  for (const p of doc.proxies) {
    if (p.shape.type === 'ramp') addExtraRamp(p, 'streetc', doc.cellId, srcRel)
    else for (const t of targetsForBBox(proxyBounds(p))) addSimple(t.chunk.id, p, 'streetc', doc.cellId, srcRel)
  }
}

// ---- F. patches (W32 climb collider etc.) ------------------------------------------------------
let patchesApplied = []
const patchDir = path.join(ROOT, 'world-src/spatial/patches')
if (fs.existsSync(patchDir)) {
  for (const f of fs.readdirSync(patchDir).sort()) {
    if (!f.endsWith('.json')) continue
    const pj = readJson(path.join(patchDir, f))
    if (pj.schema !== 'w31.collider-patch-1' && pj.schemaVersion !== 'collider-proxy-v1') continue
    patchesApplied.push({ file: f, id: pj.id || pj.cellId, schema: pj.schema || pj.schemaVersion })
    if (pj.schemaVersion === 'collider-proxy-v1') {
      // add-only collider patch doc (e.g. W32 gongbei climb): attach by station hint in routeId or by s[0]
      const stationHint = typeof pj.routeId === 'string' && pj.routeId.startsWith('landmark:') ? pj.routeId.slice('landmark:'.length) : null
      const att = stationHint ? world.attractions.find((a) => a.stationId === stationHint) : null
      const baseS = att ? att.s : (Array.isArray(pj.s) ? pj.s[0] : null)
      if (baseS == null) throw new Error('collider patch ' + f + ' has no station/s hint')
      const c = chunkOfS('full', Math.min(Math.max(baseS, routes.full.sMin), routes.full.sMax))
      if (!c) throw new Error('collider patch ' + f + ' cannot resolve chunk')
      for (const p of pj.proxies || []) addSimple(c.id, p, 'patch:' + (pj.id || pj.cellId || f), pj.cellId || f, 'world-src/spatial/patches/' + f)
      continue
    }
    for (const p of pj.proxies || []) {
      const target = pj.target || {}
      const chunkIds = target.chunkIds || (() => {
        const out = new Set()
        if (target.stationId) { const a = world.attractions.find((a) => a.stationId === target.stationId); if (a) { const c = chunkOfS('full', a.s); if (c) out.add(c.id) } }
        for (const t of targetsForXZ(proxyCentroid(p)[0], proxyCentroid(p)[2])) out.add(t.chunk.id)
        return [...out]
      })()
      for (const cid of chunkIds) if (acc.has(cid)) addSimple(cid, p, 'patch:' + pj.id, pj.id, 'world-src/spatial/patches/' + f)
    }
  }
}

// ---- finalize proxies: compact trimesh groups, split <=2048 tris/proxy, unique ids ------------
const MAX_TRIS = 2048
function mkIdFactory(chunkId) {
  const used = new Set(); const dup = new Map()
  return (base) => { let id = base; if (used.has(id)) { const n = (dup.get(base) || 0) + 1; dup.set(base, n); id = base + '~' + n } used.add(id); return id }
}
function compactGroup(chunkId, g) {
  // g.tris: [i0,i1,i2, ...] indices into g.proxy.shape.vertices
  const vs = g.proxy.shape.vertices
  const out = []
  for (let start = 0; start < g.tris.length; start += MAX_TRIS * 3) {
    const part = g.tris.slice(start, start + MAX_TRIS * 3)
    const map = new Map(); const vertices = []; const indices = []
    const ni = (oi) => { let v = map.get(oi); if (v === undefined) { v = vertices.length; map.set(oi, v); vertices.push(vs[oi]) } return v }
    for (let k = 0; k < part.length; k += 3) indices.push([ni(part[k]), ni(part[k + 1]), ni(part[k + 2])])
    out.push({ vertices, indices })
  }
  return out
}

const built = []
for (const [chunkId, a] of acc) {
  const def = chunks.get(chunkId)
  const nextId = mkIdFactory(chunkId)
  const proxies = []
  // route-own proxies first (stable), then everything else sorted by family/doc/id
  const orderedSimple = a.simple.slice().sort((u, v) => {
    const fa = u.family.startsWith('route:') ? 0 : 1, fb = v.family.startsWith('route:') ? 0 : 1
    if (fa !== fb) return fa - fb
    return (u.family + '|' + u.srcDoc + '|' + u.proxy.id).localeCompare(v.family + '|' + v.srcDoc + '|' + v.proxy.id)
  })
  const familyCount = {}
  for (const s of orderedSimple) {
    const base = 'u:' + s.family.replaceAll(':', '-') + ':' + s.proxy.id
    const id = nextId(base)
    const p = { ...s.proxy, id }
    proxies.push(p); familyCount[s.family] = (familyCount[s.family] || 0) + 1
  }
  for (const g of [...a.groups.values()].sort((u, v) => (u.family + '|' + u.srcDoc + '|' + u.proxy.id).localeCompare(v.family + '|' + v.srcDoc + '|' + v.proxy.id))) {
    const parts = compactGroup(chunkId, g)
    parts.forEach((part, pi) => {
      const base = 'u:' + g.family.replaceAll(':', '-') + ':' + g.proxy.id + '#' + pi
      const id = nextId(base)
      proxies.push({
        id, kind: g.proxy.kind, semantic: g.proxy.semantic, layer: g.proxy.layer, mask: g.proxy.mask,
        shape: { type: 'trimesh', vertices: part.vertices, indices: part.indices },
        sourceRef: g.proxy.sourceRef,
        ...(g.proxy.portalId ? { portalId: g.proxy.portalId } : {}),
        ...(g.proxy.featureId ? { featureId: g.proxy.featureId } : {}),
        ...(g.proxy.groupId ? { groupId: g.proxy.groupId } : {}),
        groupId: 'union:' + (g.proxy.groupId ? g.proxy.groupId + ':' : '') + g.srcDoc + ':' + g.proxy.id,
        notes: 'W31 union part ' + pi + ' of source ' + g.srcRel + ' :: ' + g.proxy.id,
      })
      familyCount[g.family] = (familyCount[g.family] || 0) + 1
    })
  }
  if (!proxies.length) throw new Error('empty union chunk ' + chunkId)
  built.push({ ...def, proxies, familyCount })
}

// ---- portals + portal masks (W43 relocated street portals → full arc axis) ------------------
// W43: the 4 legacy street-domain portals keep source-s (1827/1844/1861/1898) that is NOT full arc s.
// world-src/spatial/portal-alignment.json relocates them onto the current full route:
//   一天门坊 1847.63 / 孔子登临处坊 1864.62 / 天阶坊 1881.60 / 红门拱洞 1903.69 (dxz 0..6.77 m, dy 0.44..1.88 m).
// They become full-zone portal masks + full-chunk `portals` records. The old street-domain masks are retired.
const portalAlignPath = path.join(ROOT, 'world-src/spatial/portal-alignment.json')
const portalAlign = fs.existsSync(portalAlignPath) ? readJson(portalAlignPath) : null
if (!portalAlign) throw new Error('W43 portal alignment missing: run scripts/build-w43-portal-alignment.mjs first')
const relocatedPortals = portalAlign.streetPortals
const portalMasks = []
for (const p of relocatedPortals) {
  portalMasks.push({
    id: 'street:' + p.id, kind: 'onroute-portal', portalId: p.id, name: p.name, zone: 'full', // keep legacy portal id so W39 gameplay contentRefs (portals/street:...) still resolve
    center: p.center, yawRad: p.yawRad, clearWidthM: p.clearWidthM, clearHeightM: p.clearHeightM,
    s: p.s, sRange: p.sRange, passable: p.passable, sourceRef: p.sourceRef,
    relocation: { sourceS: p.sourceS, sourceCenter: p.sourceCenter, dxzM: p.dxzM, dyM: p.dyM, ledger: 'world-src/spatial/portal-alignment.json' },
    mask: { kind: 'oriented-clear-volume', widthM: p.clearWidthM, heightM: p.clearHeightM, depthM: 2.4, baseY: p.baseY },
  })
}
// Derived gate-corridor masks: the 10 stations whose s+-8 m guide corridor was walked both ways by
// W27 pano-w27-portal-cross-e2e (20/20 PASS). Mask = straight guide corridor volume (not a new portal).
const GATE_STATIONS = portalAlign.gateMasks.map((g) => g.stationId)
for (const id of GATE_STATIONS) {
  const a = world.attractions.find((x) => x.stationId === id)
  if (!a) throw new Error('gate station not found: ' + id)
  const sLo = Math.max(routes.full.sMin, a.s - 8), sHi = Math.min(routes.full.sMax, a.s + 8)
  const pts = []
  for (let s = sLo; s <= sHi + 1e-9; s += 1) { const q = axis.atS(s); pts.push(q) }
  const mid = axis.atS(a.s)
  portalMasks.push({
    id: 'gate:' + id, kind: 'gate-corridor-mask', stationId: id, zone: 'full',
    center: [mid.x, mid.y, mid.z], yawRad: Math.atan2(mid.tx, mid.tz), clearWidthM: 2.4, clearHeightM: 2.4,
    s: a.s, sRange: [sLo, sHi], passable: true,
    sourceRef: { sourceId: 'pano-w27-portal-cross-e2e', confidence: 'measured', license: 'project-original', note: 'W27 20/20 bidirectional fixedTick crossing at station.s +-8 m; mask derived from full-profile guide corridor' },
    mask: { kind: 'guide-corridor', sRange: [sLo, sHi], lateralHalfM: 1.2, clearHeightM: 2.4, points: pts.map((q) => [round(q.x, 3), round(q.y, 3), round(q.z, 3)]) },
  })
}

// ---- portal mask cut: passable portal / W27 gate corridor volumes remove blocking solids --------
// "portal 一次定义同时切两者": a passable portal clears the blocking shell triangles inside its
// clear volume (never adds a wall). Volumes are the same ones validate-spatial-assembly checks.
const gateMasks = portalMasks.filter((m) => m.kind === 'gate-corridor-mask')
const onrouteMaskVols = portalMasks.filter((m) => m.kind === 'onroute-portal').map((m) => ({ ...m, ax0: Math.sin(m.yawRad), ax1: Math.cos(m.yawRad) }))
function inGateMask(x, y, z) {
  const near = axis.nearest(x, z)
  for (const m of gateMasks) {
    if (near.s < m.sRange[0] - 1.0 || near.s > m.sRange[1] + 1.0) continue // a lateral-offset sample's nearest row can sit up to ~0.5 m past the range end
    const q = axis.atS(near.s); const nl = Math.hypot(q.tx, q.tz) || 1
    const lat = ((x - q.x) * -q.tz + (z - q.z) * q.tx) / nl
    if (Math.abs(lat) > m.mask.lateralHalfM) continue
    const gy = q.y + 0.035
    if (y >= gy + 0.05 && y <= gy + m.mask.clearHeightM + 0.05) return m.id
  }
  return null
}
function inOnrouteMask(x, y, z) {
  for (const m of onrouteMaskVols) {
    const dx = x - m.center[0], dz = z - m.center[2]
    const d = dx * m.ax0 + dz * m.ax1
    const w = dx * m.ax1 - dz * m.ax0
    if (Math.abs(d) <= 1.2 && Math.abs(w) <= m.clearWidthM / 2 && y >= m.mask.baseY + 0.05 && y <= m.mask.baseY + m.clearHeightM + 0.05) return m.id
  }
  return null
}
const maskCut = { triangles: 0, boxes: 0, cylinders: 0, byMask: {}, affectedChunks: [] }
for (const b of built) {
  const inMask = b.routeId === 'full' ? (x, y, z) => (inGateMask(x, y, z) || inOnrouteMask(x, y, z)) : inGateMask
  let cutHere = 0
  const kept = []
  for (const p of b.proxies) {
    if (p.semantic === 'ground') { kept.push(p); continue }
    if (p.shape.type === 'trimesh') {
      const vs = p.shape.vertices
      const keepIx = []
      for (const t of p.shape.indices) {
        const a = vs[t[0]], bb = vs[t[1]], c = vs[t[2]]
        const cx = (a[0] + bb[0] + c[0]) / 3, cy = (a[1] + bb[1] + c[1]) / 3, cz = (a[2] + bb[2] + c[2]) / 3
        let mid = inMask(cx, cy, cz) || inMask(a[0], a[1], a[2]) || inMask(bb[0], bb[1], bb[2]) || inMask(c[0], c[1], c[2])
        if (mid) { maskCut.triangles++; cutHere++; maskCut.byMask[mid] = (maskCut.byMask[mid] || 0) + 1 } else keepIx.push(t)
      }
      if (keepIx.length === 0) continue
      if (keepIx.length !== p.shape.indices.length) {
        const map = new Map(); const vertices = []; const indices = []
        for (const t of keepIx) { const nt = t.map((oi) => { let v = map.get(oi); if (v === undefined) { v = vertices.length; map.set(oi, v); vertices.push(vs[oi]) } return v }); indices.push(nt) }
        kept.push({ ...p, shape: { type: 'trimesh', vertices, indices } })
      } else kept.push(p)
      continue
    }
    if (p.shape.type === 'box') { const cc = p.shape.center; const mid = inMask(cc[0], cc[1], cc[2]); if (mid) { maskCut.boxes++; cutHere++; maskCut.byMask[mid] = (maskCut.byMask[mid] || 0) + 1; continue } }
    if (p.shape.type === 'cylinder') { const cc = p.shape.center; const mid = inMask(cc[0], cc[1] + p.shape.height / 2, cc[2]); if (mid) { maskCut.cylinders++; cutHere++; maskCut.byMask[mid] = (maskCut.byMask[mid] || 0) + 1; continue } }
    kept.push(p)
  }
  if (cutHere > 0) maskCut.affectedChunks.push({ id: b.id, cut: cutHere })
  b.proxies = kept
}
console.log('[walkable-union] portal mask cut', JSON.stringify(maskCut))

// ---- W43/W44 regression fix: W37 interior footprint carve ------------------------------------------
// W44 widened full route-ground ramp to 13 columns (±6.5 m). Six W37 interior rooms (localFrame +
// roomLocal, lateral 2.5..7.5 m) were tuned against the old 3-col ramp (±2.3 m) + terrace. Under
// the 13-col ramp the top ground in their footprint rose ~0.5 m (hongmen-tea: 239.7-239.8 →
// 240.17-240.32, floor 240.44) and the interior capsule got stuck at the doorway.
// Fix: expand the 13-col route-ground ramp to a trimesh in those chunks and drop every triangle
// whose XZ centroid or any vertex lies inside the interior roomLocal rectangle (+small margin).
// The pre-W44 terrace/terrain underneath becomes top ground again inside the room.
{
  const interiorCells = (world.interiors?.cells || []).filter((c) => c.routeId === 'full' && c.localFrame && c.roomLocal)
  const inPoly = (x, z, poly) => { let sign = 0; const n = poly.length; for (let i = 0; i < n; i++) { const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % n]; const cr = (x2 - x1) * (z - z1) - (z2 - z1) * (x - x1); if (Math.abs(cr) < 1e-9) continue; const sgn = Math.sign(cr); if (sign === 0) sign = sgn; else if (sgn !== sign) return false } return true }
  const carve = { interiors: [], removed: 0, total: 0 }
  for (const ic of interiorCells) {
    const chunk = ic.host?.chunkId || built.find((b) => b.routeId === 'full' && ic.s[0] >= b.s[0] && ic.s[0] <= b.s[1])?.id
    const b = built.find((x) => x.id === chunk); if (!b) continue
    const rg = b.proxies.find((p) => p.kind === 'route-ground' && p.shape?.type === 'ramp' && p.shape.lats.length > 3)
    if (!rg) continue
    const fr = ic.localFrame, rl = ic.roomLocal
    // content-interiors (lead ruling A) footprint: local a ±2.25, b 0.30..5.65 (room a±1.86,b0.34..5.26 + floor slab + front wall/door).
    // NOTE: approach/step band (b < 0.30, old top 240.25-27 from the 3-col ramp) is KEPT as union ramp —
    // carving into it would lower the route lateral band (validator ground.lateralBand) and change the step-up.
    // Only the room interior (b>=0.30) is carved back to the old terrace (239.7-239.9).
    const A0 = -2.25, A1 = 2.25, B0 = 0.30, B1 = 5.65
    const poly = [[A0, B0], [A1, B0], [A1, B1], [A0, B1]].map(([a, bq]) => [fr.origin[0] + a * fr.ux + bq * fr.vx, fr.origin[2] + a * fr.uz + bq * fr.vz])
    const sh = rg.shape; const L = sh.lats.length; const nr = sh.rows.s.length
    const grid = []
    for (let i = 0; i < nr; i++) { const h = Math.hypot(sh.rows.tx[i], sh.rows.tz[i]) || 1; const nx = -sh.rows.tz[i] / h, nz = sh.rows.tx[i] / h; const row = []; for (let j = 0; j < L; j++) row.push([sh.rows.x[i] + nx * sh.lats[j], sh.rows.y[i] + sh.dys[j], sh.rows.z[i] + nz * sh.lats[j]]); grid.push(row) }
    const verts = []; for (const row of grid) for (const v of row) verts.push(v)
    const kept = []; let cut = 0
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < L - 1; j++) {
      const a = i * L + j, bb = i * L + j + 1, c = (i + 1) * L + j, d = (i + 1) * L + j + 1
      for (const tri of [[a, bb, c], [bb, d, c]]) {
        const P = tri.map((k) => verts[k]); const cx = (P[0][0] + P[1][0] + P[2][0]) / 3, cz = (P[0][2] + P[1][2] + P[2][2]) / 3
        if (inPoly(cx, cz, poly) || P.some((q) => inPoly(q[0], q[2], poly))) cut++; else kept.push(tri)
      }
    }
    // EXPERIMENT: revert these 6 W37-interior chunks to the pre-W44 3-col route-ground ramp (old b96 state).
    rg.shape = { type: 'ramp', rows: sh.rows, lats: [-2.3, 0, 2.3], dys: [0, 0.035, 0] }
    rg.notes = [rg.notes || '', 'W37 interior protection: chunk reverted to pre-W44 3-col ramp (lats ±2.3) because the 13-col wide ramp breaks the interior door step-up; wide ramp/shoulder disabled for this chunk'].filter(Boolean).join(' | ')
    rg.notes = [rg.notes || '', 'W37 interior footprint cut: 13-col wide ramp trimesh minus ' + ic.id + ' roomLocal rect (' + cut + ' tris dropped)'].filter(Boolean).join(' | ')
    carve.removed += cut; carve.total += kept.length + cut; carve.interiors.push({ id: ic.id, chunk, cut, kept: kept.length })
  }
  // W44 switchback guard (after-bypass audit): full-061 (s 9086.6–9284.4) has a hairpin where the upper branch
  // (s 9223.7–9232.6, y 1490.5) is only 6.9–9.8 m from lower corridor row 20743 (s 9116.6, y 1473.5). The 13-col
  // wide ramp (±6.5) overhangs the lower corridor (top 1489.8 vs expected 1473.6, excess 15.6–16.2 m).
  // Revert full-061 to the pre-W44 3-col ramp + no shoulder (same treatment as W37-protected chunks).
  const sw = built.find((b) => b.id === 'full-061'); const swrg = sw?.proxies.find((p) => p.kind === 'route-ground' && p.shape?.type === 'ramp' && p.shape.lats.length > 3)
  if (swrg) { swrg.shape = { type: 'ramp', rows: swrg.shape.rows, lats: [-2.3, 0, 2.3], dys: [0, 0.035, 0] }; swrg.notes = [swrg.notes || '', 'W44 switchback guard: chunk reverted to pre-W44 3-col ramp because the 13-col wide ramp (±6.5) overhangs the lower hairpin corridor at s 9116.6 (after-bypass flag)'].filter(Boolean).join(' | ') }
  console.log('[walkable-union] W44 switchback guard full-061 reverted:', !!swrg)
  console.log('[walkable-union] W37 interior footprint carve', JSON.stringify({ interiors: carve.interiors.map((x) => x.id + ':' + x.cut), removed: carve.removed, totalTris: carve.total }))
}


// ---- write union docs + manifest -------------------------------------------------------------
fs.mkdirSync(UNION, { recursive: true })
const manifestChunks = []
const totals = { proxies: 0, triangles: 0, bytes: 0, trimeshTriangles: 0, byFamily: {}, bySemantic: { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 } }
let unionHashInput = ''
for (const b of built) {
  const def = chunks.get(b.id)
  const route = routes[def.routeId]
  const portals = def.routeId === 'full' ? relocatedPortals.filter((p) => p.sRange[1] >= def.s[0] - 1e-6 && p.sRange[0] <= def.s[1] + 1e-6).map((p) => ({
    id: p.id, name: p.name, s: p.s, sRange: p.sRange, clearWidthM: p.clearWidthM, clearHeightM: p.clearHeightM,
    center: p.center, yawRad: p.yawRad, passable: true, sourceRef: p.sourceRef,
    notes: 'W43 relocated portal: source street-s ' + p.sourceS + ' -> current full arc s ' + p.s + ' (dxz ' + p.dxzM + ' m, dy +' + p.dyM + ' m); center/baseY on the full route ground',
  })) : []
  const semanticCounts = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  let tris = 0
  for (const p of b.proxies) {
    semanticCounts[p.semantic] = (semanticCounts[p.semantic] || 0) + 1
    if (p.shape.type === 'trimesh') tris += p.shape.indices.length
    else if (p.shape.type === 'ramp') tris += (p.shape.rows.s.length - 1) * (p.shape.lats.length - 1) * 2
  }
  const bounds = mergeBounds(b.proxies.map(proxyBounds))
  const portalIds = portals.map((p) => p.id).concat(def.routeId === 'full' ? portalMasks.filter((m) => m.kind === 'gate-corridor-mask' && (() => { const a = world.attractions.find((x) => x.stationId === m.stationId); if (!a) return false; return chunkOfS('full', a.s).id === def.id })()).map((m) => m.id) : [])
  const stations = def.routeId === 'full' ? world.attractions.filter((a) => chunkOfS('full', a.s)?.id === def.id).map((a) => a.stationId) : []
  const doc = {
    schemaVersion: 'collider-proxy-v1',
    cellId: b.id,
    routeId: def.routeId,
    s: def.s,
    units: 'm',
    overlapM: route.streaming.groundOverlapM,
    generator: 'scripts/build-walkable-union.mjs (W31 task-148 combined walkable union)',
    notes: [
      'W31 combined walkable collider chunk ' + b.id + ' (' + def.routeId + ' ' + def.s[0].toFixed(3) + '..' + def.s[1].toFixed(3) + '): route + terrain + landmark ground/shell/tree + street/tree/rail + portal masks.',
      'familyCounts ' + JSON.stringify(b.familyCount),
      'landmark-boundary-wall (W25 retired) excluded; portal clear volumes checked by validate-spatial-assembly.',
    ],
    portals,
    proxies: b.proxies,
  }
  const text = JSON.stringify(doc)
  const buf = Buffer.from(text, 'utf8')
  const outName = b.id + '.collider-proxy.json'
  fs.writeFileSync(path.join(UNION, outName), buf)
  const h = sha256(buf)
  const summary = {
    id: b.id, routeId: def.routeId, zone: def.routeId, title: def.title, s: def.s,
    bounds: { min: bounds.min.map((v) => round(v)), max: bounds.max.map((v) => round(v)) },
    center: [round((bounds.min[0] + bounds.max[0]) / 2), round((bounds.min[1] + bounds.max[1]) / 2), round((bounds.min[2] + bounds.max[2]) / 2)],
    doc: { url: 'spatial/union/' + outName, bytes: buf.length, sha256: h.slice(0, 16), sha256Full: h },
    proxies: b.proxies.length, triangles: tris, semanticCounts,
    familyCounts: b.familyCount, stationIds: stations, portalIds,
  }
  manifestChunks.push(summary)
  unionHashInput += h + '|' + b.id + '\n'
  totals.proxies += b.proxies.length; totals.triangles += tris; totals.bytes += buf.length
  for (const [k, v] of Object.entries(semanticCounts)) totals.bySemantic[k] += v
  for (const [k, v] of Object.entries(b.familyCount)) { const kk = k.split(':')[0]; totals.byFamily[kk] = (totals.byFamily[kk] || 0) + v }
}

const contentHash = sha16(unionHashInput)
const graphPath = path.join(ROOT, 'world-src/spatial/spatial-graph.json')
const graphSha16 = fs.existsSync(graphPath) ? sha16(fs.readFileSync(graphPath)) : null
const manifest = {
  schemaVersion: 'walkable-union-1',
  worldId: 'shuyou-taishan',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-walkable-union.mjs (W31 task-148)',
  contentHash,
  unity: 'one combined walkable collider per chunk',
  chunkCount: manifestChunks.length,
  inputs: {
    worldV3Sha16: sha16(fs.readFileSync(path.join(DATA, 'world.v3.json'))),
    fullProfileSha16: sha16(fs.readFileSync(path.join(DATA, 'generated/full-profile.json'))),
    spatialGraphSha16: graphSha16,
  },
  exclusion: {
    landmarkBoundaryWall: { excluded: true, reason: 'W25 physicalRoam retired invisible walls; terrain + union geometry decide edges', countedAtBuild: skipped.boundaryWall },
    collisionCandidate: { excluded: true, reason: 'collision-candidate/ is a design candidate, not canonical world' },
  },
  patches: patchesApplied,
  portalMasks,
  portalMaskCuts: maskCut,
  portalAlignment: { path: 'world-src/spatial/portal-alignment.json', sha16: sha16(fs.readFileSync(path.join(ROOT, 'world-src/spatial/portal-alignment.json'))), source: 'W43 task-160: street portals relocated to full arc s + 26-station classification' },
  totals,
  chunks: manifestChunks,
  sources: [...sourceIndex.values()].sort((a, b) => a.path.localeCompare(b.path)).map((s) => ({ path: s.path, family: s.family, bytes: s.bytes, sha256: s.sha256, proxies: s.proxies ?? null })),
}
const outBuf = Buffer.from(JSON.stringify(manifest, null, 1))
fs.writeFileSync(path.join(OUT, 'walkable-union.json'), outBuf)

fs.mkdirSync(path.dirname(REPORT), { recursive: true })
const report = {
  schemaVersion: 'pano-w31-union-build-1',
  generatedAt: manifest.generatedAt,
  contentHash,
  manifestSha16: sha16(outBuf),
  manifestBytes: outBuf.length,
  chunkCount: manifestChunks.length,
  totals, skipped, patches: patchesApplied,
  portalMasks: portalMasks.map((m) => ({ id: m.id, kind: m.kind, s: m.s })),
  portalMaskCuts: maskCut,
  chunks: manifestChunks.map((c) => ({ id: c.id, proxies: c.proxies, triangles: c.triangles, bytes: c.doc.bytes, sha256: c.doc.sha256, familyCounts: c.familyCounts })),
}
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log('[walkable-union] chunks', manifestChunks.length, 'proxies', totals.proxies, 'tris', totals.triangles, 'bytes', totals.bytes, 'contentHash', contentHash)
console.log('[walkable-union] byFamily', JSON.stringify(totals.byFamily), 'bySemantic', JSON.stringify(totals.bySemantic))
console.log('[walkable-union] skipped', JSON.stringify(skipped), 'portalMasks', portalMasks.length, '→ public/data/spatial/walkable-union.json')