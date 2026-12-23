#!/usr/bin/env node
/**
 * W31 spatialAssembly validator (static, engine-free).
 *
 * Verifies the world v4 spatial root + 80 combined walkable union colliders:
 *   structure  : 80 chunks bound to 80 cells, hashes/bytes, one union doc per cell, source partition
 *   anchors    : 26 station anchors in chunk bounds, grounded within 0.35 m, capsule clear
 *   ground     : full-profile centreline + lateral 0..2 m band has 0 void, no abrupt step
 *   terrain    : terrain corridor never pokes above the route surface (<= route.y + 0.05)
 *   seam       : every full-chunk boundary is continuous (same ground from both sides)
 *   portals    : 4 street portal clear volumes + 10 W27 gate-corridor masks are passable both ways
 *   overlap    : no duplicate proxy ids, no solid blocker inside the walk band at capsule height
 *
 * Usage: node scripts/validate-spatial-assembly.mjs [--report evidence/pano-w31/spatial-assembly.json] [--allow-fail]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ProfileIndex, GroundSampler, SolidSampler } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public', 'data')
const REPORT = (() => { const i = process.argv.indexOf('--report'); return path.resolve(ROOT, i >= 0 ? process.argv[i + 1] : 'evidence/pano-w31/spatial-assembly.json') })()
const ALLOW_FAIL = process.argv.includes('--allow-fail')
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const r3 = (v) => Math.round(v * 1000) / 1000
const checks = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }

const union = readJson(path.join(DATA, 'spatial/walkable-union.json'))
const graph = readJson(path.join(ROOT, 'world-src/spatial/spatial-graph.json'))
const world = readJson(path.join(DATA, 'world.v3.json'))
const profile = readJson(path.join(DATA, 'generated/full-profile.json'))
const A = profile.arrays
const axis = new ProfileIndex(A)
const sPts = readJson(path.join(DATA, 'generated/street.normalized.json')).lane.points
const streetAxis = new ProfileIndex({ s: sPts.map((p) => p[0]), x: sPts.map((p) => p[1]), y: sPts.map((p) => p[2]), z: sPts.map((p) => p[3]), tx: sPts.map((p) => p[4]), tz: sPts.map((p) => p[5]) })
const lats = profile.lats, dys = profile.crossSectionDy
const routes = Object.fromEntries(world.routes.map((r) => [r.id, r]))
const fullCells = routes.full.cells
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const streetChunks = union.chunks.filter((c) => c.zone === 'street').sort((a, b) => a.s[0] - b.s[0])
const stairChunks = union.chunks.filter((c) => c.zone === 'stairs').sort((a, b) => a.s[0] - b.s[0])

function dY(lat) {
  if (lat <= lats[0]) return dys[0]
  if (lat >= lats[lats.length - 1]) return dys[dys.length - 1]
  for (let i = 0; i < lats.length - 1; i++) if (lat >= lats[i] && lat <= lats[i + 1]) { const t = (lat - lats[i]) / (lats[i + 1] - lats[i]); return dys[i] + (dys[i + 1] - dys[i]) * t }
  return 0
}
function fullChunkOfS(s) { for (const c of fullChunks) if (s >= c.s[0] && s < c.s[1]) return c; if (s >= routes.full.sMax - 1e-6) return fullChunks[fullChunks.length - 1]; return null }

// ---- chunk docs + samplers (lazy) -------------------------------------------------------------
const docs = new Map(), ground = new Map(), solid = new Map()
function loadDoc(id) { if (!docs.has(id)) docs.set(id, readJson(path.join(DATA, union.chunks.find((c) => c.id === id).doc.url))); return docs.get(id) }
function gs(id) { if (!ground.has(id)) ground.set(id, new GroundSampler(loadDoc(id).proxies)); return ground.get(id) }
function ss(id) { if (!solid.has(id)) solid.set(id, new SolidSampler(loadDoc(id).proxies)); return solid.get(id) }

// ================================================================================================
// A. structure: 80 chunks, 80 bound union docs, exact source partition
// ================================================================================================
{
  const ids = union.chunks.map((c) => c.id).sort()
  const cellIds = world.routes.flatMap((r) => r.cells.map((c) => c.id)).sort()
  const gids = graph.chunks.map((c) => c.id).sort()
  check('structure.chunks80', ids.length === 80 && JSON.stringify(ids) === JSON.stringify(cellIds) && JSON.stringify(ids) === JSON.stringify(gids), 'union=' + ids.length + ' cells=' + cellIds.length + ' graph=' + gids.length)
  const zc = { full: fullChunks.length, street: streetChunks.length, stairs: stairChunks.length }
  check('structure.zones', zc.full === 66 && zc.street === 3 && zc.stairs === 11, JSON.stringify(zc))
  let bad = [], n = 0, proxySum = 0, triSum = 0, bytesSum = 0
  for (const c of union.chunks) {
    n++
    const p = path.join(DATA, c.doc.url)
    if (!fs.existsSync(p)) { bad.push(c.id + ': missing'); continue }
    const buf = fs.readFileSync(p)
    if (buf.length !== c.doc.bytes) bad.push(c.id + ': bytes ' + buf.length + '!=' + c.doc.bytes)
    if (sha16(buf) !== c.doc.sha256) bad.push(c.id + ': sha16 mismatch')
    const d = JSON.parse(buf.toString('utf8'))
    const cell = world.routes.find((r) => r.id === c.zone).cells.find((x) => x.id === c.id)
    if (!cell) bad.push(c.id + ': no cell')
    if (d.schemaVersion !== 'collider-proxy-v1') bad.push(c.id + ': schema')
    if (d.cellId !== c.id) bad.push(c.id + ': cellId ' + d.cellId)
    if (d.routeId !== c.zone) bad.push(c.id + ': routeId ' + d.routeId)
    if (!Array.isArray(d.s) || Math.abs(d.s[0] - cell.s[0]) > 1e-9 || Math.abs(d.s[1] - cell.s[1]) > 1e-9) bad.push(c.id + ': s binding')
    if (d.units !== 'm') bad.push(c.id + ': units')
    if (d.overlapM !== routes[c.zone].streaming.groundOverlapM) bad.push(c.id + ': overlapM ' + d.overlapM)
    if (!Array.isArray(d.proxies) || d.proxies.length < 1) bad.push(c.id + ': empty proxies')
    else if (d.proxies.length !== c.proxies) bad.push(c.id + ': proxy count manifest ' + c.proxies + ' doc ' + d.proxies.length)
    if (!d.proxies.some((q) => q.semantic === 'ground')) bad.push(c.id + ': no ground proxy')
    if (!Array.isArray(d.portals)) bad.push(c.id + ': portals not array')
    const seen = new Set(); const dup = d.proxies.filter((q) => { if (seen.has(q.id)) return true; seen.add(q.id); return false })
    if (dup.length) bad.push(c.id + ': dup proxy id ' + dup[0].id)
    if (d.proxies.some((q) => q.kind === 'landmark-boundary-wall')) bad.push(c.id + ': retired boundary wall present')
    proxySum += d.proxies.length; triSum += c.triangles; bytesSum += buf.length
  }
  check('structure.docsBound', bad.length === 0, bad.length ? bad.slice(0, 6).join('; ') + (bad.length > 6 ? ' +' + (bad.length - 6) : '') : `${n}/80 docs sha+bytes+cellId+routeId+s+overlapM+proxies OK`)
  check('structure.unionTotals', proxySum === union.totals.proxies && triSum === union.totals.triangles && bytesSum === union.totals.bytes, JSON.stringify({ proxySum, triSum, bytesSum, man: union.totals }))
  // source partition: full-family terrain/landmark triangle counts equal the source documents exactly
  let srcTerrain = 0, srcLandmarkTrimesh = 0
  const tman = readJson(path.join(DATA, 'landscape/terrain-collision.json'))
  for (const d of tman.docs) for (const p of readJson(path.join(DATA, 'landscape', d.file)).proxies) srcTerrain += p.shape.indices.length
  for (const id of fs.readdirSync(path.join(DATA, 'landmarks'))) { const f = path.join(DATA, 'landmarks', id, 'collision.json'); if (!fs.existsSync(f)) continue; for (const p of readJson(f).proxies) if (p.shape.type === 'trimesh' && p.kind !== 'landmark-boundary-wall') srcLandmarkTrimesh += p.shape.indices.length }
  let uTerrain = 0, uLandmark = 0
  for (const c of fullChunks) for (const p of loadDoc(c.id).proxies) { if (p.shape.type !== 'trimesh') continue; if (p.kind === 'landscape-terrain-corridor') uTerrain += p.shape.indices.length; else if (p.kind === 'landmark-structure-trimesh' || p.kind === 'landmark-ground-terrace' || p.kind === 'daimiao-structure-trimesh') uLandmark += p.shape.indices.length }
  check('structure.partitionTerrain', uTerrain === srcTerrain, 'union full terrain trimesh ' + uTerrain + ' vs source ' + srcTerrain)
  const maskCutTris = union.portalMaskCuts?.triangles || 0 // W43: passable portal mask cut removes blocking shell triangles inside the clear volume
  check('structure.partitionLandmark', uLandmark + maskCutTris === srcLandmarkTrimesh, 'union full landmark trimesh ' + uLandmark + ' + portalMaskCut ' + maskCutTris + ' vs source ' + srcLandmarkTrimesh)
  check('structure.terrainEveryChunk', fullChunks.every((c) => (c.familyCounts.terrain || 0) > 0), 'full chunks with terrain: ' + fullChunks.filter((c) => (c.familyCounts.terrain || 0) > 0).length + '/66')
  check('structure.landmarks26', world.attractions.every((a) => fullChunks.some((c) => c.stationIds.includes(a.stationId))), 'stations present in union stationIds: ' + world.attractions.filter((a) => fullChunks.some((c) => c.stationIds.includes(a.stationId))).length + '/26')
}

// ================================================================================================
// B. anchors: 26 station anchors in bounds, grounded, capsule clear
// ================================================================================================
{
  const badBounds = [], badGround = [], badClear = []
  let maxAnchorD = 0
  for (const a of world.attractions) {
    const c = fullChunkOfS(a.s)
    const sa = a.stationAnchor
    const b = c.bounds
    const inB = sa.x >= b.min[0] - 0.01 && sa.x <= b.max[0] + 0.01 && sa.y >= b.min[1] - 0.01 && sa.y <= b.max[1] + 0.01 && sa.z >= b.min[2] - 0.01 && sa.z <= b.max[2] + 0.01 && a.s >= c.s[0] - 1e-6 && a.s <= c.s[1] + 1e-6 && c.stationIds.includes(a.stationId)
    if (!inB) badBounds.push(a.stationId + '@' + c.id)
    const h = gs(c.id).ray(sa.x, sa.z, sa.y + 1.2, sa.y - 2.0)
    const d = h ? h.y - sa.y : null
    if (h) maxAnchorD = Math.max(maxAnchorD, Math.abs(d))
    if (!h || Math.abs(d) > 0.35) badGround.push(a.stationId + ':' + (h ? r3(d) : 'VOID'))
    let blocked = null
    for (const lat of [-0.6, -0.3, 0, 0.3, 0.6]) for (const hh of [0.3, 0.8, 1.3, 1.8]) {
      const i = axis.nearest(sa.x, sa.z).i; const nx = -A.tz[i], nz = A.tx[i]
      if (ss(c.id).blocked(sa.x + nx * lat, sa.y + hh, sa.z + nz * lat)) { blocked = lat + '@' + hh; break }
    }
    if (blocked) badClear.push(a.stationId + ':' + blocked)
  }
  check('anchor.inBounds', badBounds.length === 0, badBounds.length ? badBounds.join(',') : '26/26 stationAnchor inside its full chunk bounds + s-range + stationIds')
  check('anchor.grounded', badGround.length === 0, badGround.length ? badGround.join(',') : '26/26 |ground-stationAnchor| <= 0.35 m, max ' + r3(maxAnchorD))
  check('anchor.capsuleClear', badClear.length === 0, badClear.length ? badClear.slice(0, 8).join(',') : '26/26 anchors clear (lateral +-0.6 m x heights 0.3-1.8 m)')
}

// ================================================================================================
// C. ground: centreline + lateral 0..2 m band (full route, s>=284 after daimiao courtyard cut)
// ================================================================================================
const CUT_S = 284 // courtyardSMax: s < 284 is the Daimiao courtyard (landmark slab floor, not route ramp)
let daimiaoSlabTop = null
{ const h0 = gs('full-000').ray(A.x[0], A.z[0], A.y[0] + 1.2, A.y[0] - 2.0); daimiaoSlabTop = h0 ? h0.y : null }
{
  let n = 0, voidN = 0, maxD = 0, bad = [], cutVoid = 0, cutN = 0
  for (let i = 0; i < A.s.length; i++) {
    const s = A.s[i]; const c = fullChunkOfS(s)
    const h = gs(c.id).ray(A.x[i], A.z[i], A.y[i] + 1.2, A.y[i] - 2.5)
    if (s < CUT_S) { cutN++; if (!h) { cutVoid++; if (bad.length < 8) bad.push('cut-void@s' + s.toFixed(1)) } continue }
    n++
    if (!h) { voidN++; if (bad.length < 8) bad.push('VOID@s' + s.toFixed(1) + '@' + c.id); continue }
    const d = Math.abs(h.y - (A.y[i] + dY(0)))
    if (d > maxD) maxD = d
    if (d > 0.35 && bad.length < 8) bad.push('d' + r3(h.y - A.y[i]) + '@s' + s.toFixed(1))
  }
  check('ground.centerline', voidN === 0 && maxD <= 0.35, JSON.stringify({ rows: n, void: voidN, maxAbsDiff: r3(maxD), bad: bad.slice(0, 6) }))
  check('ground.courtyardCut', cutVoid === 0 && cutN > 0 && daimiaoSlabTop != null, JSON.stringify({ rows: cutN, void: cutVoid, daimiaoSlabTop: r3(daimiaoSlabTop || 0), note: 's<284 = Daimiao courtyard slab (ground-box); not route ramp' }))
}
{
  const samples = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]
  let total = 0, voidN = 0, maxD = 0, maxStep = 0, bad = []
  for (let i = 0; i < A.s.length; i++) {
    const s = A.s[i]; if (s < CUT_S) continue
    const c = fullChunkOfS(s); const g = gs(c.id); const nx = -A.tz[i], nz = A.tx[i]
    let prev = null
    for (const lat of samples) {
      total++
      const h = g.ray(A.x[i] + nx * lat, A.z[i] + nz * lat, A.y[i] + 1.2, A.y[i] - 2.0)
      if (!h) { voidN++; if (bad.length < 8) bad.push('VOID@s' + s.toFixed(1) + '@lat' + lat); prev = null; continue }
      const d = Math.abs(h.y - (A.y[i] + dY(lat)))
      if (d > maxD) maxD = d
      if (d > 0.35 && bad.length < 8) bad.push('d' + r3(h.y - A.y[i]) + '@s' + s.toFixed(1) + '@lat' + lat)
      if (prev !== null) maxStep = Math.max(maxStep, Math.abs(h.y - prev))
      prev = h.y
    }
  }
  check('ground.lateralBand', voidN === 0 && maxD <= 0.35 && maxStep <= 0.4, JSON.stringify({ samples: total, void: voidN, maxAbsDiff: r3(maxD), maxAdjacentStep: r3(maxStep), bad: bad.slice(0, 6) }))
  // courtyard cut lateral coverage (existence only; slab/terrain height differs from legacy route y)
  let cv = 0, cn = 0
  for (let i = 0; i < A.s.length; i++) { if (A.s[i] >= CUT_S) continue; const c = fullChunkOfS(A.s[i]); const nx = -A.tz[i], nz = A.tx[i]; for (const lat of samples) { cn++; if (!gs(c.id).ray(A.x[i] + nx * lat, A.z[i] + nz * lat, A.y[i] + 1.2, A.y[i] - 3.0)) cv++ } }
  check('ground.courtyardLateral', cv === 0, JSON.stringify({ samples: cn, void: cv }))
}

// ================================================================================================
// D. terrain never above the route surface (within the 2.5 m walk band)
// ================================================================================================
{
  let n = 0, over = 0, maxOver = -Infinity, worst = null
  for (const c of fullChunks) for (const p of loadDoc(c.id).proxies) {
    if (p.kind !== 'landscape-terrain-corridor' || p.shape.type !== 'trimesh') continue
    const vs = p.shape.vertices
    for (const t of p.shape.indices) {
      const gr = [vs[t[0]], vs[t[1]], vs[t[2]]]
      const cx = (gr[0][0] + gr[1][0] + gr[2][0]) / 3, cy = (gr[0][1] + gr[1][1] + gr[2][1]) / 3, cz = (gr[0][2] + gr[1][2] + gr[2][2]) / 3
      const near = axis.nearest(cx, cz)
      if (near.d > 2.5) continue
      n++
      const overY = cy - (A.y[near.i] + dY(0))
      if (overY > maxOver) { maxOver = overY; worst = { c: c.id, s: r3(near.s), over: r3(overY), d: r3(near.d) } }
      if (overY > 0.05) over++
    }
  }
  check('terrain.belowRoad', over === 0 && n > 100, JSON.stringify({ trianglesWithin2p5m: n, over: over, maxOver: r3(maxOver), worst }))
}

// ================================================================================================
// E. seams: every full chunk boundary has identical ground from both sides
// ================================================================================================
{
  let seams = 0, bad = [], maxDiff = 0, voids = 0
  for (let k = 0; k < fullChunks.length - 1; k++) {
    const a = fullChunks[k], b = fullChunks[k + 1]; const sb = a.s[1]
    const q = axis.atS(sb); const nx = -q.tz, nz = q.tx; const h = Math.hypot(nx, nz) || 1
    seams++
    for (const lat of [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) {
      const x = q.x + nx / h * lat, z = q.z + nz / h * lat
      const ha = gs(a.id).ray(x, z, q.y + 1.2, q.y - 2.5), hb = gs(b.id).ray(x, z, q.y + 1.2, q.y - 2.5)
      if (!ha || !hb) { voids++; if (bad.length < 6) bad.push(a.id + '|' + b.id + '@lat' + lat + ':void'); continue }
      const d = Math.abs(ha.y - hb.y); if (d > maxDiff) maxDiff = d
      if (d > 0.2 && bad.length < 6) bad.push(a.id + '|' + b.id + '@lat' + lat + ':' + r3(d))
    }
  }
  check('seam.continuity', voids === 0 && maxDiff <= 0.2 && seams === 65, JSON.stringify({ seams, voids, maxDiff: r3(maxDiff), bad: bad.slice(0, 5) }))
}

// ================================================================================================
// F. portals: W43 relocated on-route portals (full zone) + W27 gate corridor masks (full zone)
// ================================================================================================
{
  // F1 W43 relocated on-route portals (full zone, current full arc s):
  //   一天门坊 1847.63 / 孔子登临处坊 1864.62 / 天阶坊 1881.60 / 红门拱洞 1903.69
  const sp = union.portalMasks.filter((m) => m.kind === 'onroute-portal')
  let blocked = 0, samples = 0, groundBad = [], badIds = [], chunkHit = 0, relocationBad = []
  let maxNearest = 0
  for (const m of sp) {
    const c = fullChunkOfS(m.s)
    if (!c) { badIds.push(m.id + ':no-chunk'); continue }
    chunkHit++
    const g = gs(c.id), sol = ss(c.id)
    // center must sit on the full route centreline at route ground level; s must be the relocated full arc s
    const near = axis.nearest(m.center[0], m.center[2])
    maxNearest = Math.max(maxNearest, near.d)
    if (near.d > 0.25) relocationBad.push(m.id + ':centerOffRoute' + r3(near.d)) // nearest ROW distance; exact polyline projection is <=0.01 m (stairs rows 0.5 m apart)
    if (Math.abs(near.s - m.s) > 0.15) relocationBad.push(m.id + ':sMismatch' + r3(near.s - m.s))
    const h0 = g.ray(m.center[0], m.center[2], m.center[1] + 1.2, m.center[1] - 1.2)
    if (!h0 || Math.abs(h0.y - m.center[1]) > 0.06) relocationBad.push(m.id + ':centerY' + (h0 ? r3(h0.y - m.center[1]) : 'void'))
    if (!(m.relocation && typeof m.relocation.sourceS === 'number' && Math.abs(m.relocation.sourceS - m.s) > 1)) relocationBad.push(m.id + ':noRelocation')
    const base = h0 ? h0.y : m.center[1]
    const ax = [Math.sin(m.yawRad), Math.cos(m.yawRad)]
    for (let d = -1.2; d <= 1.2 + 1e-9; d += 0.4) for (let w = -m.clearWidthM / 2 + 0.15; w <= m.clearWidthM / 2 - 0.15 + 1e-9; w += 0.35) for (let hh = 0.15; hh <= m.clearHeightM - 0.15; hh += 0.35) {
      const x = m.center[0] + ax[0] * d + ax[1] * w, z = m.center[2] + ax[1] * d - ax[0] * w
      samples++
      if (sol.blocked(x, base + hh, z)) blocked++
    }
    // ground continuity along the portal axis (stairs allowed: adjacent step <= 0.9 m; hongmen-arch is on stairs)
    let prev = null
    for (let d = -1.2; d <= 1.2 + 1e-9; d += 0.4) {
      const x = m.center[0] + ax[0] * d, z = m.center[2] + ax[1] * d
      const hh = g.ray(x, z, base + 1.2, base - 1.2)
      if (!hh) { groundBad.push(m.id + '@d' + r3(d) + ':void'); prev = null; continue }
      if (prev !== null && Math.abs(hh.y - prev) > 0.9) groundBad.push(m.id + '@d' + r3(d) + ':step' + r3(hh.y - prev))
      prev = hh.y
    }
  }
  check('portal.onrouteRelocated', sp.length === 4 && chunkHit === 4 && blocked === 0 && groundBad.length === 0 && relocationBad.length === 0, JSON.stringify({ portals: sp.length, chunkHit, samples, blocked, groundBad: groundBad.slice(0, 6), relocationBad: relocationBad.slice(0, 6), maxCenterOffRouteM: r3(maxNearest), badIds }))
  // Also verify no legacy source-s portal mask survived in the union manifest.
  check('portal.noLegacyStreetS', !union.portalMasks.some((m) => m.kind === 'street-portal'), 'legacy street-domain portal masks retired: ' + union.portalMasks.filter((m) => m.kind === 'street-portal').length)
  // F2 W27 gate corridor masks (10 stations, full zone)
  const gm = union.portalMasks.filter((m) => m.kind === 'gate-corridor-mask')
  let gBlocked = 0, gSamples = 0, gGround = [], gBad = []
  for (const m of gm) {
    let lastC = null
    for (let s = m.sRange[0]; s <= m.sRange[1] + 1e-9; s += 1) {
      const q = axis.atS(s); const c = fullChunkOfS(s); lastC = c
      const h = Math.hypot(q.tx, q.tz) || 1; const nx = -q.tz / h, nz = q.tx / h
      const hg = gs(c.id).ray(q.x, q.z, q.y + 1.2, q.y - 2.0)
      if (!hg || Math.abs(hg.y - (q.y + dY(0))) > 0.35) { gGround.push(m.stationId + '@s' + r3(s) + (hg ? ':' + r3(hg.y - q.y) : ':void')); continue }
      const base = hg.y
      for (const lat of [-1.0, -0.5, 0, 0.5, 1.0]) for (const hh of [0.35, 0.8, 1.2, 1.7, 2.1]) {
        gSamples++;
        if (ss(c.id).blocked(q.x + nx * lat, base + hh, q.z + nz * lat)) { gBlocked++; if (gBad.length < 8) gBad.push(m.stationId + '@s' + r3(s) + '@lat' + lat + '@h' + hh) }
      }
    }
    if (!lastC) gGround.push(m.stationId + ':no-chunk')
  }
  check('portal.gateMasks', gm.length === 10 && gBlocked === 0 && gGround.length === 0, JSON.stringify({ gates: gm.length, samples: gSamples, blocked: gBlocked, groundBad: gGround.slice(0, 6), blockedSample: gBad.slice(0, 6) }))
}

// ================================================================================================
// G. overlap / stuck: centreline clear + contiguous clear corridor width around the centreline
// ================================================================================================
{
  // scan lateral -2..2 m (0.25 m step) at capsule heights; a route row is walkable when the clear
  // span containing lat 0 is >= 0.9 m wide (capsule diameter 0.64 m + margin). Tree trunks at the
  // outer edge (lat -2) and the W32 rock shoulder at s 9884.9-9887 narrow the band but never block it.
  const latS = []
  for (let lat = -2; lat <= 2 + 1e-9; lat += 0.25) latS.push(+lat.toFixed(2))
  const zeroIdx = latS.indexOf(0)
  let rows = 0, centerBlocked = 0, minSpan = Infinity, minSpanAt = null, obstacleSamples = 0, obstacleRows = 0, bad = []
  for (let i = 0; i < A.s.length; i++) {
    const s = A.s[i]; if (s < CUT_S) continue
    const c = fullChunkOfS(s); const sol = ss(c.id); const nx = -A.tz[i], nz = A.tx[i]
    rows++
    const blockedArr = latS.map((lat) => { for (const hh of [0.55, 1.1, 1.7]) if (sol.blocked(A.x[i] + nx * lat, A.y[i] + hh, A.z[i] + nz * lat)) return true; return false })
    if (blockedArr[zeroIdx]) centerBlocked++
    let l = zeroIdx; while (l > 0 && !blockedArr[l - 1]) l--
    let r = zeroIdx; while (r < latS.length - 1 && !blockedArr[r + 1]) r++
    const span = latS[r] - latS[l]
    if (span < minSpan) { minSpan = span; minSpanAt = s }
    const ob = blockedArr.filter(Boolean).length
    if (ob) { obstacleSamples += ob; obstacleRows++; if (bad.length < 8) bad.push('s' + r3(s) + ':ob' + ob + ':span' + r3(span)) }
  }
  check('overlap.walkBandClear', centerBlocked === 0 && minSpan >= 0.9, JSON.stringify({ rows, centerBlocked, minClearSpanM: r3(minSpan), minSpanAtS: r3(minSpanAt || 0), obstacleSamples, obstacleRows, blockedSamples: bad.slice(0, 6) }))
}

// ================================================================================================
// H. placement overlap disclosure (bounds overlap pairs; informational unless anchor collision)
// ================================================================================================
{
  const atts = world.attractions
  let pairs = []
  for (let i = 0; i < atts.length; i++) for (let j = i + 1; j < atts.length; j++) {
    const a = atts[i].bounds, b = atts[j].bounds
    if (a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[2] < b.max[2] && a.max[2] > b.min[2]) pairs.push(atts[i].stationId + '+' + atts[j].stationId)
  }
  check('overlap.placementBoundsDisclosure', true, 'bounds-overlap pairs: ' + pairs.length + ' (adjacent station bounds; disclosure only) ' + pairs.slice(0, 8).join(','))
}

// ================================================================================================
// summary
// ================================================================================================
const passed = checks.filter((c) => c.ok).length
const failed = checks.length - passed
const report = {
  schemaVersion: 'pano-w31-spatial-assembly-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/validate-spatial-assembly.mjs (W31 task-148)',
  inputs: {
    unionContentHash: union.contentHash,
    unionManifestSha16: sha16(fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'))),
    spatialGraphSha16: sha16(fs.readFileSync(path.join(ROOT, 'world-src/spatial/spatial-graph.json'))),
    fullProfileSha16: sha16(fs.readFileSync(path.join(DATA, 'generated/full-profile.json'))),
    worldV3Sha16: sha16(fs.readFileSync(path.join(DATA, 'world.v3.json'))),
  },
  verdict: failed === 0 ? 'PASS' : 'FAIL',
  summary: { checks: checks.length, passed, failed },
  checks,
}
fs.mkdirSync(path.dirname(REPORT), { recursive: true })
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log('SPATIAL-ASSEMBLY: ' + report.verdict + ' ' + passed + '/' + checks.length + ' → ' + path.relative(ROOT, REPORT))
if (failed > 0) { for (const c of checks.filter((x) => !x.ok)) console.log('  FAIL ' + c.id + ' — ' + c.detail.slice(0, 400)) }
process.exit(failed === 0 || ALLOW_FAIL ? 0 : 1)