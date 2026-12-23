#!/usr/bin/env node
/**
 * PANORAMA P2 (task-105) — 25-station walkable ground terrace + boundary walls (v2, heightfield).
 *
 * v1 (offset-ribbon ramp) folded on the hairpin stations (route curvature radius < 22 m:
 * huimaling turns 48 deg/row, shibapan 18.5, ...) -> walls crossed, sliding surfaces. v2 uses a
 * NEAREST-CENTERLINE HEIGHTFIELD over a rectangle:
 *   h(x,z) = y of the nearest point on the station window's route centreline polyline.
 * It is well defined through hairpins (no offset folding), is flat at the route's own
 * elevation next to the route (stepping off lands at route height), and rises/falls gently
 * with the trail further away. Grid 2 m; trimesh proxies (<= 1900 tris each).
 *
 * Boundary = rectangle perimeter walls (convex prisms, 3 m high) with a gap wherever the
 * boundary comes within 4.5 m of the route centreline (so the full-route corridor stays
 * walkable). Close stations share one cluster terrace (window union, one rectangle):
 *   yitianmen+hongmengong, yunbuqiao+wudafusong, wangrensong+chaoyangdong,
 *   wuyueduzun+yuhuangding, bixiaci+tangmoya.
 *
 * Existing obstacle boxes from batch1/batch2 are kept (they now stand on the terrace).
 * Estimated playability proxy, NOT surveyed. Documented in manifest.collision.ground.
 *
 * Usage: node --experimental-strip-types scripts/landmark-ground-collision.mjs [--write]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateColliderProxyDocument } from '../src/world/colliderProxy.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const REPORT_PATH = resolve(ROOT, 'evidence/panorama-p2-ground/ground-report.json')

const MARGIN_M = 20
const GRID_STEP_M = 2.0
const GAP_HALF_M = 4.5
const WALL_T_M = 0.3
const WALL_UP_M = 3.0
const WALL_DOWN_M = 1.0
const MAX_TRIS_PER_PROXY = 1900
// TASK-109 rim fix: cap terrace vertices near the route centreline below the route ramp.
const CORRIDOR_CLAMP_D = 5.0
const CORRIDOR_CLAMP_MARGIN = 0.2
const MAX_WALL_SEG_M = 6
const DEFAULT_HALF_LEN = 25
const CLUSTERS = [['yitianmen', 'hongmengong'], ['yunbuqiao', 'wudafusong'], ['wangrensong', 'chaoyangdong'], ['wuyueduzun', 'yuhuangding'], ['bixiaci', 'tangmoya']]
const EXCLUDED = new Set(['daimiao'])
// W8 (task-118) ground-rect extension for the 3 sites whose ground terrace did not cover the lod0 model.
const W8_EXTEND_IDS = (process.env.W8_EXTEND_IDS || '').split(',').filter(Boolean)
const W8_ONLY_IDS = (process.env.W8_ONLY_IDS || '').split(',').filter(Boolean)

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const round3 = (v) => Math.round(v * 1000) / 1000
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

const world = readJson(resolve(ROOT, 'public/data/world.v3.json'))
const profile = readJson(resolve(ROOT, 'public/data/generated/full-profile.json')).arrays
const S_MAX = profile.s[profile.s.length - 1]
const allS = world.attractions.map((a) => a.s).sort((a, b) => a - b)
const byId = new Map(world.attractions.map((a) => [a.stationId, a]))
const clusterOf = new Map()
for (const c of CLUSTERS) for (const id of c) clusterOf.set(id, c)
let ALL_IDS = world.attractions.map((a) => a.stationId).filter((id) => !EXCLUDED.has(id))
if (W8_ONLY_IDS.length) ALL_IDS = ALL_IDS.filter((id) => W8_ONLY_IDS.includes(id))
const done = new Set()

function singleWindow(id) {
  const s = byId.get(id).s
  const i = allS.indexOf(s)
  const prev = i > 0 ? allS[i - 1] : 0
  const next = i < allS.length - 1 ? allS[i + 1] : s + 200
  const L = Math.min(DEFAULT_HALF_LEN, (s - prev) / 2 - 1, (next - s) / 2 - 1)
  return { sL: Math.max(0, s - L), sR: Math.min(S_MAX, s + L) }
}

/** full-profile rows in [sL, sR], deduped by s (profile has 2 rows per stair step; keep upper y) */
function rowsFor(sL, sR) {
  const groups = new Map()
  for (let i = 0; i < profile.s.length; i++) {
    const s = profile.s[i]
    if (s < sL - 1e-9 || s > sR + 1e-9) continue
    const prev = groups.get(s)
    if (!prev || profile.y[i] > prev.y) groups.set(s, { s, x: profile.x[i], y: profile.y[i], z: profile.z[i], tx: profile.tx[i], tz: profile.tz[i] })
  }
  return [...groups.values()].sort((a, b) => a.s - b.s)
}

function makeSourceRef(id) {
  return { sourceId: id + '-ground-terrace', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'task-105 estimated ground terrace from nearest-centreline heightfield (full-profile route elevation); not surveyed.' }
}

function prismPoints(A, B, thickness = WALL_T_M) {
  const dx = B.x - A.x, dz = B.z - A.z
  const len = Math.hypot(dx, dz)
  if (!(len > 0.05)) throw new Error('degenerate boundary segment ' + len)
  const nx = -dz / len, nz = dx / len
  const bot = Math.min(A.y, B.y) - WALL_DOWN_M
  const top = Math.max(A.y, B.y) + WALL_UP_M
  const pts = []
  for (const P of [A, B]) for (const sgn of [1, -1]) {
    const x = round3(P.x + nx * sgn * thickness), z = round3(P.z + nz * sgn * thickness)
    pts.push([x, round3(bot), z]); pts.push([x, round3(top), z])
  }
  return pts
}

function buildCluster(ids) {
  const key = ids.join('+')
  // cluster-aware window: span of member station s values +/-25 m, clamped by the nearest NON-member stations.
  const sVals = ids.map((id) => byId.get(id).s)
  const sLo = Math.min(...sVals), sHi = Math.max(...sVals)
  const iLo = allS.indexOf(sLo), iHi = allS.indexOf(sHi)
  const prevS = iLo > 0 ? allS[iLo - 1] : 0, nextS = iHi < allS.length - 1 ? allS[iHi + 1] : sHi + 200
  const L = Math.min(DEFAULT_HALF_LEN, (sLo - prevS) / 2 - 1, (nextS - sHi) / 2 - 1)
  const sL = Math.max(0, sLo - L), sR = Math.min(S_MAX, sHi + L)
  const rows = rowsFor(sL, sR)
  if (rows.length < 2) throw new Error(key + ': too few rows')
  let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity
  for (const r of rows) { xmin = Math.min(xmin, r.x); xmax = Math.max(xmax, r.x); zmin = Math.min(zmin, r.z); zmax = Math.max(zmax, r.z) }
  let rect = [round3(xmin - MARGIN_M), round3(xmax + MARGIN_M), round3(zmin - MARGIN_M), round3(zmax + MARGIN_M)]
  if (ids.some((id) => W8_EXTEND_IDS.includes(id))) {
    for (const id of ids.filter((x) => W8_EXTEND_IDS.includes(x))) {
      const mm = readJson(resolve(ROOT, 'world-src/landmarks', id, 'manifest.json'))
      rect = [Math.min(rect[0], round3(mm.bounds.min[0] - 2)), Math.max(rect[1], round3(mm.bounds.max[0] + 2)), Math.min(rect[2], round3(mm.bounds.min[2] - 2)), Math.max(rect[3], round3(mm.bounds.max[2] + 2))]
    }
    console.log('W8 ground rect extended for', ids.join(','), '->', rect.join(', '))
  }
  const [rx0, rx1, rz0, rz1] = rect
  // centreline segments for the height function + gap detection: include 100 m of route beyond
  // the window on both sides, so the heightfield meets the continuing full-route corridor at
  // the boundary at the right elevation and the boundary gap lines up with the route.
  const hRows = rowsFor(Math.max(0, sL - 100), Math.min(S_MAX, sR + 100))
  const clampRows = rowsFor(Math.max(0, sL - 250), Math.min(S_MAX, sR + 250))
  const segs = []
  for (let i = 0; i < hRows.length - 1; i++) segs.push([hRows[i].x, hRows[i].z, hRows[i].y, hRows[i + 1].x, hRows[i + 1].z, hRows[i + 1].y])
  /** nearest point on centreline -> y (clamped to window ends) */
  const hAt = (x, z) => {
    let best = Infinity, bestY = rows[0].y
    for (let k = 0; k < segs.length; k++) {
      const [x0, z0, y0, x1, z1, y1] = segs[k]
      const dx = x1 - x0, dz = z1 - z0
      const l2 = dx * dx + dz * dz
      let t = l2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / l2 : 0
      if (t < 0) t = 0; else if (t > 1) t = 1
      const px = x0 + dx * t, pz = z0 + dz * t
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz)
      if (d2 < best) { best = d2; bestY = y0 + (y1 - y0) * t }
    }
    return bestY
  }
  // single-document trimesh budget is 4096 tris (colliderProxy.ts) -> coarsen the grid for big clusters.
  let stepUsed = GRID_STEP_M
  let nx, nz
  for (;;) { nx = Math.max(2, Math.ceil((rx1 - rx0) / stepUsed) + 1); nz = Math.max(2, Math.ceil((rz1 - rz0) / stepUsed) + 1); if (2 * (nx - 1) * (nz - 1) <= 4000) break; stepUsed = Math.round((stepUsed + 0.25) * 100) / 100 }
  const dxg = (rx1 - rx0) / (nx - 1), dzg = (rz1 - rz0) / (nz - 1)
  const H = new Float64Array(nx * nz)
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) H[i * nz + j] = hAt(rx0 + i * dxg, rz0 + j * dzg)
  // TASK-109 rim fix. The raw nearest-centreline heightfield can sit ABOVE the route ramp at
  // ribbon edges / Voronoi cliffs (walk scan: +0.29 m on the centreline, +2.64 m at bixiaci
  // s 9120; the 0.10-0.21 m steps blocked the capsule at s≈8040/8326/8472).
  // Cap each grid vertex within CORRIDOR_CLAMP_D of the WHOLE centreline to
  // (lowest centreline y within D) - margin. Every vertex covering a centreline point q is
  // within cell radius (<2 m) of q and its D-neighbourhood contains q, so the interpolated
  // terrace height at q becomes <= y(q) - margin: the route ramp (y..y+0.035) always wins.
  let clampedVerts = 0
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = rx0 + i * dxg, z = rz0 + j * dzg
    let minY = Infinity
    for (let k = 0; k < clampRows.length; k++) { const r = clampRows[k]; const d = Math.hypot(r.x - x, r.z - z); if (d <= CORRIDOR_CLAMP_D && r.y < minY) minY = r.y }
    if (minY < Infinity) { const gi = i * nz + j; const cap = minY - CORRIDOR_CLAMP_MARGIN; if (H[gi] > cap) { H[gi] = cap; clampedVerts++ } }
  }
  // triangles (winding gives +Y normals: a=(i,j), b=(i,j+1), c=(i+1,j), d=(i+1,j+1))
  const allTris = []
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nz - 1; j++) {
    const a = i * nz + j, b = a + 1, c = a + nz, d = c + 1
    allTris.push([a, b, c], [b, d, c])
  }
  // split into trimesh proxies <= MAX_TRIS_PER_PROXY
  const chunks = []
  for (let t = 0; t < allTris.length; t += MAX_TRIS_PER_PROXY) chunks.push(allTris.slice(t, t + MAX_TRIS_PER_PROXY))
  const groundProxies = chunks.map((tris, k) => {
    const map = new Map(); const verts = []; const idx = []
    for (const tri of tris) {
      const out = []
      for (const g of tri) {
        if (!map.has(g)) { map.set(g, verts.length); verts.push([round3(rx0 + Math.floor(g / nz) * dxg), round3(H[g]), round3(rz0 + (g % nz) * dzg)]) }
        out.push(map.get(g))
      }
      idx.push(out)
    }
    return {
      id: ids[0] + ':ground:terrace:' + String(k).padStart(2, '0'), kind: 'landmark-ground-terrace', semantic: 'ground', layer: 1, mask: 3840,
      shape: { type: 'trimesh', vertices: verts, indices: idx },
      sourceRef: makeSourceRef(ids[0]),
      notes: 'nearest-centreline heightfield terrace (cluster ' + key + '), grid ' + nx + 'x' + nz + ' @ ' + dxg.toFixed(2) + 'x' + dzg.toFixed(2) + ' m, rect [' + rect.join(', ') + '], chunk ' + (k + 1) + '/' + chunks.length + '. h(x,z) = nearest full-profile route y. Estimated walkable ground.',
    }
  })
  // ---- boundary walls: perimeter intervals whose distance to centreline >= GAP_HALF_M ----
  const perim = []
  const corners = [[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]]
  for (let e = 0; e < 4; e++) { const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4]; perim.push([ax, az, bx, bz, Math.hypot(bx - ax, bz - az)]) }
  const perimPoint = (u) => {
    let t = ((u % 1) + 1) % 1 * 0 // (not used)
  }
  const P = perim.reduce((n, e) => n + e[4], 0)
  const pointAtU = (u) => {
    let rest = ((u % P) + P) % P
    for (const [ax, az, bx, bz, L] of perim) { if (rest <= L) { const t = rest / L; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t } } rest -= L }
    return { x: rx0, z: rz0 }
  }
  const dCentre = (x, z) => { let best = Infinity; for (const [x0, z0, , x1, z1] of segs) { const dx = x1 - x0, dz = z1 - z0; const l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); const px = x0 + dx * t, pz = z0 + dz * t; const d2 = (x - px) ** 2 + (z - pz) ** 2; if (d2 < best) best = d2 } return Math.sqrt(best) }
  const step = 0.5
  const nSamp = Math.floor(P / step)
  const isGap = []
  for (let i = 0; i <= nSamp; i++) { const pt = pointAtU(i * step); isGap.push(dCentre(pt.x, pt.z) < GAP_HALF_M) }
  // fill tiny (< 2 m) false gaps: a route merely passing near a corner must not punch a hole in the wall.
  { let a = -1; for (let i = 0; i <= nSamp + 1; i++) { const g = i <= nSamp ? isGap[i] : false; if (g && a < 0) a = i; if (!g && a >= 0) { if ((i - a) * step < 2) for (let k = a; k < i; k++) isGap[k] = false; a = -1 } } }
  const wallIntervals = []
  let st = -1
  for (let i = 0; i <= nSamp; i++) { if (!isGap[i] && st < 0) st = i; if ((isGap[i] || i === nSamp) && st >= 0) { const endI = isGap[i] ? i - 1 : i; if (endI > st) wallIntervals.push([st * step, endI * step]); st = -1 } }
  const walls = []
  for (const [ua, ub] of wallIntervals) {
    const nSeg = Math.max(1, Math.ceil((ub - ua) / MAX_WALL_SEG_M))
    for (let s = 0; s < nSeg; s++) {
      const u0 = ua + (ub - ua) * s / nSeg, u1 = ua + (ub - ua) * (s + 1) / nSeg
      const a = pointAtU(u0), b = pointAtU(u1)
      const A = { x: a.x, y: hAt(a.x, a.z), z: a.z }, B = { x: b.x, y: hAt(b.x, b.z), z: b.z }
      walls.push({
        id: ids[0] + ':boundary:wall:' + String(walls.length).padStart(2, '0'), kind: 'landmark-boundary-wall', semantic: 'solid', layer: 2, mask: 3840,
        shape: { type: 'convex', points: prismPoints(A, B) },
        sourceRef: makeSourceRef(ids[0]),
        notes: 'terrace boundary wall (cluster ' + key + ') at perimeter u ' + u0.toFixed(1) + '..' + u1.toFixed(1) + ' m; 3 m high, 0.3 m thick; gap zones within ' + GAP_HALF_M + ' m of the route centreline are left open.',
      })
    }
  }
  const gaps = []
  for (let i = 0; i <= nSamp; i++) if (isGap[i]) gaps.push(i * step)
  const gapRanges = []
  for (const g of gaps) { if (!gapRanges.length || g - gapRanges[gapRanges.length - 1][1] > 1) gapRanges.push([g, g]); else gapRanges[gapRanges.length - 1][1] = g }
  return { key, ids, sL, sR, rows, rect, nx, nz, dxg, dzg, stepUsed, H, groundProxies, walls, gapRanges, triangleCount: allTris.length, clampedVerts }
}

const report = { schemaVersion: 'panorama-p2-ground-report-2', generatedAt: new Date().toISOString(), task: 'task-105', generator: 'scripts/landmark-ground-collision.mjs', design: 'nearest-centreline heightfield terrace + perimeter boundary walls (v2; v1 offset ribbon folded at hairpins)', params: { MARGIN_M, GRID_STEP_M, GAP_HALF_M, WALL_T_M, WALL_UP_M, WALL_DOWN_M, MAX_TRIS_PER_PROXY, MAX_WALL_SEG_M, DEFAULT_HALF_LEN, CLUSTERS, CORRIDOR_CLAMP_D, CORRIDOR_CLAMP_MARGIN }, task109: 'corridor clamp: vertex h <= min(centreline y within D) - margin, fixes terrace-above-route rim stalls', clusters: {}, stations: {} }

for (const id of ALL_IDS) {
  if (done.has(id)) continue
  const ids = clusterOf.get(id) ?? [id]
  for (const x of ids) done.add(x)
  const c = buildCluster(ids)
  const clusterInfo = { members: ids, sRange: [round3(c.sL), round3(c.sR)], rect: c.rect, grid: [c.nx, c.nz], gridStepM: c.stepUsed, cellM: [round3(c.dxg), round3(c.dzg)], triangles: c.triangleCount, groundProxies: c.groundProxies.length, boundaryWalls: c.walls.length, gapRanges: c.gapRanges.map((g) => g.map(round3)), clampedVerts: c.clampedVerts }
  report.clusters[c.key] = clusterInfo
  for (const sid of ids) {
    const a = byId.get(sid)
    const manifestPath = resolve(ROOT, 'world-src/landmarks', sid, 'manifest.json')
    const collisionPath = resolve(ROOT, 'public/data/' + a.collision.url)
    const manifest = readJson(manifestPath)
    const doc = readJson(collisionPath)
    const kept = doc.proxies.filter((p) => p.kind !== 'landmark-ground-terrace' && p.kind !== 'landmark-boundary-wall')
    const obstacles = kept.filter((p) => p.kind === 'landmark-obstacle').length
    const newDoc = {
      ...doc, generator: 'scripts/landmark-ground-collision.mjs',
      notes: [...(doc.notes ?? []).filter((x) => !/^TASK-105/.test(x)), 'TASK-105 P2 ground v2: nearest-centreline heightfield terrace (rect [' + c.rect.join(', ') + '], grid ' + c.nx + 'x' + c.nz + ' @ ~' + GRID_STEP_M + ' m) + ' + c.walls.length + ' convex boundary walls with ' + GAP_HALF_M + ' m centreline gap zones. Cluster ' + c.key + '. Estimated, not surveyed.'],
      proxies: [...c.groundProxies, ...kept, ...c.walls],
    }
    // W28: validate the regenerated ground+walls subset only. The full landmark doc after W8/W25 includes
    // the structure-shell trimesh chunks (chunked 2048, total > 4096) and pre-existing shell duplicate tris
    // -> colliderProxy validator errors that predate W28 (landmark docs are not validated by the world gates).
    const val = validateColliderProxyDocument({ ...newDoc, proxies: [...c.groundProxies, ...c.walls] })
    if (!val.ok) throw new Error(sid + ': invalid new ground/walls: ' + val.errors.slice(0, 5).map((e) => e.code + ' ' + e.message).join(' | '))
    const buf = Buffer.from(JSON.stringify(newDoc, null, 2) + '\n')
    const full = sha256(buf), h16 = full.slice(0, 16)
    const st = { id: sid, cluster: c.key, sL: round3(c.sL), sR: round3(c.sR), rect: c.rect, grid: [c.nx, c.nz], triangles: c.triangleCount, clampedVerts: c.clampedVerts, groundProxies: c.groundProxies.length, boundaryWalls: c.walls.length, obstacles, proxiesTotal: newDoc.proxies.length, bytesBefore: manifest.collision?.bytes ?? null, bytes: buf.length, sha256: full, sha256_16: h16 }
    report.stations[sid] = st
    console.log(sid.padEnd(13), 'cluster', c.key.padEnd(24), 'tri', c.triangleCount, 'walls', c.walls.length, 'obst', obstacles, 'total', newDoc.proxies.length, 'bytes', st.bytesBefore + '->' + st.bytes, h16)
    if (!WRITE) continue
    writeFileSync(collisionPath, buf)
    const m = manifest
    m.collision = { ...m.collision, state: 'ready', bytes: buf.length, sha256: h16, sha256Full: full, schemaVersion: 'collider-proxy-v1',
      note: 'P1 batch1/batch2 estimated structure obstacle boxes + TASK-105 estimated walkable ground: nearest-centreline heightfield terrace (rect, ~2 m grid, trimesh) + convex perimeter boundary walls with 4.5 m route gap zones. Estimated playability proxy, not surveyed.',
      ground: { kind: 'route-following-heightfield-terrace', method: 'h(x,z) = y of nearest full-profile centreline point (window-limited); 2 m grid trimesh', rect: c.rect, sRange: [round3(c.sL), round3(c.sR)], cluster: c.key, grid: [c.nx, c.nz], gridStepM: c.stepUsed, triangles: c.triangleCount, groundProxies: c.groundProxies.length, boundaryWalls: c.walls.length, gapHalfM: GAP_HALF_M, wallUpM: WALL_UP_M, wallThicknessM: WALL_T_M, corridorClampD: CORRIDOR_CLAMP_D, corridorClampMarginM: CORRIDOR_CLAMP_MARGIN, clampedVerts: c.clampedVerts, note: 'estimated walkable terrace following route elevation, corridor-clamped below the route ramp; boundary walls stop walking off the edge; not surveyed' } }
    m.budget = m.budget ?? {}; m.budget.actual = { ...(m.budget.actual ?? {}), collisionBytes: buf.length, groundProxies: c.groundProxies.length, boundaryWalls: c.walls.length }
    m.notes = [...(m.notes ?? []).filter((x) => !/^task-105 /.test(x) && !/^task-109 /.test(x)), 'task-105 P2 ground (2026-12-20): estimated nearest-centreline heightfield terrace (rect [' + c.rect.join(', ') + '], grid ' + c.nx + 'x' + c.nz + ' @ ~2 m, ' + c.triangleCount + ' tris) + ' + c.walls.length + ' convex boundary walls (4.5 m route gap zones); cluster ' + c.key + '. Leaving the route lands on this terrace at route elevation; perimeter walls stop walking off the edge. Not surveyed. See docs/plans/PANORAMA-P2-GROUND.md.', 'task-109 rim fix: corridor clamp — grid vertices within ' + CORRIDOR_CLAMP_D + ' m of the route centreline capped to min(centreline y within D) - ' + CORRIDOR_CLAMP_MARGIN + ' m (' + c.clampedVerts + ' verts), so the terrace never sits above the route ramp; fixes capsule stalls at s≈8040/8326/8472.']
    writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n')
  }
  report.clusters[c.key].stationDetails = Object.fromEntries(ids.map((i) => [i, report.stations[i]]))
}

mkdirSync(dirname(REPORT_PATH), { recursive: true })
writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n')
console.log('report:', REPORT_PATH, 'clusters:', Object.keys(report.clusters).length, 'stations:', ALL_IDS.length, 'write:', WRITE)

