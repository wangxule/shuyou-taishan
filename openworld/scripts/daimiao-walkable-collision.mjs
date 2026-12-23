#!/usr/bin/env node
/**
 * PANORAMA P2 follow-up (task-98 B) — 岱庙去主路化: walkable floor+wall collision v2.
 *
 * Replaces the old P1/P2 courtyard model (ground slab + 2m any-top raster obstacle boxes +
 * 5 axis-aligned perimeter walls + 3m route-corridor carve) with:
 *   - the ground slab (floor at 153.97) kept as fallback base,
 *   - a STRUCTURE SHELL TRIMESH sampled from world-baked daimiao/lod0.glb: walls, columns,
 *     floors, stairs, platforms, door jambs all collide from the real geometry (tri area >= 0.02 m2,
 *     Vegetation excluded). No route corridor carve, no any-top raster: free-roam inside is
 *     limited only by real geometry (walls block, gates open, stairs climbable).
 *   - 5 outer boundary walls at the slab edge (north wall leaves the 登山主路 exit gap).
 *
 * Gates: 正阳门 (south) and 厚载门 (north) are real geometry openings — NO carve is applied
 * (2026-12-20): the raw arch is walkable along its centre line and its jambs are solid.
 * Tree trunks: 2026-12-20 cylinder colliders from Vegetation_古柏古槐 clusters; plus an exit
 * connector ramp s 278.64..284.0 joining the courtyard to full-001's route ramp.
 *
 * ESTIMATED playability proxy only: not surveyed.
 * Usage: node scripts/daimiao-walkable-collision.mjs [--write]
 */
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const COLL = resolve(ROOT, 'public/data/landmarks/daimiao/collision.json')
const REPORT = resolve(ROOT, 'evidence/p2-daimiao-route/daimiao-walkable-collision.json')
const MAX_TRIS_PER_PROXY = 2048
const MIN_TRI_AREA = 0.02
const WALL_UP = 6, WALL_DOWN = 6 // old walls: center y 159, half 6 => [153,165]
const ROAD_GAP_X = [20, 38] // north boundary gap where the full route ramp leaves the courtyard (s>=284)
// Gate openings (local x,z of the Daimiao model; world = rotated by 7.2 deg). The photogrammetry
// model has closed door/wall geometry inside both gate passages; we carve a 2.4 m-tall tunnel
// through the low geometry only (roofs/upper storey above stay solid) so the gates are walkable.
// 2026-12-20 fix: the previous carve box was MUCH wider than the visible arch (20 m / 32 m), so
// players could strafe sideways into solid masonry ("穿模 in the gate cave"). Re-testing the RAW
// geometry showed the documented arches (正阳门中券门 净宽 4.03 m, 厚载门券门 净宽 4.6 m) are already
// walkable from true geometry: walking the centre line passes, and the jambs block a sidebar strafe
// at local |x| ~1.9 m. So the correct fix is NO carve at all: collision == the visible arch.
const GATE_CARVES = [] // (kept for the report hook) no gate carve: real arch geometry is the collider // TEST: no carve — rely on real arch geometry

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const round2 = (v) => Math.round(v * 100) / 100

function extractTris(doc) {
  const tris = []
  let dropped = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const name = node.getName() || ''
    if (/Vegetation/.test(name)) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices()
      if (!pos || !idx) continue
      const a = pos.getArray(); const ia = idx.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        const p = [ia[t], ia[t + 1], ia[t + 2]].map((k) => {
          const X = m[0] * a[k * 3] + m[4] * a[k * 3 + 1] + m[8] * a[k * 3 + 2] + m[12]
          const Y = m[1] * a[k * 3] + m[5] * a[k * 3 + 1] + m[9] * a[k * 3 + 2] + m[13]
          const Z = m[2] * a[k * 3] + m[6] * a[k * 3 + 1] + m[10] * a[k * 3 + 2] + m[14]
          return [round2(X), round2(Y), round2(Z)]
        })
        const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2]
        const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2]
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
        if (area < MIN_TRI_AREA) { dropped++; continue }
        tris.push(p)
      }
    }
  }
  return { tris, dropped }
}

function chunkProxies(tris) {
  const proxies = []
  for (let c = 0; c < tris.length; c += MAX_TRIS_PER_PROXY) {
    const ch = tris.slice(c, c + MAX_TRIS_PER_PROXY)
    const map = new Map(); const vs = []; const ind = []
    for (const tr of ch) {
      const o = []
      for (const v of tr) { const k = v[0] + ',' + v[1] + ',' + v[2]; let j = map.get(k); if (j === undefined) { j = vs.length; map.set(k, j); vs.push(v) } o.push(j) }
      ind.push(o)
    }
    proxies.push({
      id: 'daimiao:shell:trimesh:' + String(c / MAX_TRIS_PER_PROXY).padStart(2, '0'),
      kind: 'daimiao-structure-trimesh', semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'trimesh', vertices: vs, indices: ind },
      sourceRef: { sourceId: 'daimiao-walkable-collision-v2', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'P2 de-mainroad: structure shell collision sampled from world-baked daimiao lod0 (tri area >= 0.02 m2; vegetation excluded). Not surveyed.' },
      notes: 'Daimiao floor+wall shell trimesh chunk ' + String(c / MAX_TRIS_PER_PROXY).padStart(2, '0') + ': ' + ch.length + ' tris from daimiao/lod0.glb; walls, columns, floors, stairs, platforms all collide from geometry.',
    })
  }
  return proxies
}

/** 2026-12-20: tree trunk colliders from Vegetation_古柏古槐 (the structure shell excludes vegetation,
 *  so trees had no collision and players could walk through them). Cluster the vegetation geometry by
 *  welded vertices -> one cluster per tree (tall, narrow) -> a cylinder around the lower trunk. */
function treeColliders(doc) {
  const vTris = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    if (!/Vegetation/.test(node.getName() || '')) continue
    const m = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices()
      if (!pos || !idx) continue
      const a = pos.getArray(); const ia = idx.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        const tri = []
        for (let k = 0; k < 3; k++) {
          const i = ia[t + k]
          tri.push([
            round2(m[0] * a[i * 3] + m[4] * a[i * 3 + 1] + m[8] * a[i * 3 + 2] + m[12]),
            round2(m[1] * a[i * 3] + m[5] * a[i * 3 + 1] + m[9] * a[i * 3 + 2] + m[13]),
            round2(m[2] * a[i * 3] + m[6] * a[i * 3 + 1] + m[10] * a[i * 3 + 2] + m[14]),
          ])
        }
        vTris.push(tri)
      }
    }
  }
  const par = new Int32Array(vTris.length); for (let i = 0; i < par.length; i++) par[i] = i
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x] } return x }
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b }
  const vmap = new Map()
  for (let t = 0; t < vTris.length; t++) for (const v of vTris[t]) {
    const k = Math.round(v[0] * 100) + ',' + Math.round(v[1] * 100) + ',' + Math.round(v[2] * 100)
    const prev = vmap.get(k); if (prev === undefined) vmap.set(k, t); else uni(prev, t)
  }
  const groups = new Map()
  for (let t = 0; t < vTris.length; t++) { const r = find(t); let g = groups.get(r); if (!g) { g = []; groups.set(r, g) } g.push(t) }
  const trees = []
  for (const g of groups.values()) {
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9, mny = 1e9, mxy = -1e9
    for (const t of g) for (const v of vTris[t]) {
      if (v[0] < mnx) mnx = v[0]; if (v[0] > mxx) mxx = v[0]
      if (v[2] < mnz) mnz = v[2]; if (v[2] > mxz) mxz = v[2]
      if (v[1] < mny) mny = v[1]; if (v[1] > mxy) mxy = v[1]
    }
    if (mxy - mny < 3) continue // low shrubs / ground foliage: not a tree
    const w = mxx - mnx, d = mxz - mnz
    const radius = round2(Math.max(0.3, Math.min(0.95, Math.min(w, d) / 2 + 0.15)))
    const cx = round2((mnx + mxx) / 2), cz = round2((mnz + mxz) / 2)
    const top = Math.min(mxy, mny + 2.6)
    trees.push({ cx, cz, base: round2(mny), top: round2(top), radius, w: round2(w), d: round2(d), tris: g.length })
  }
  trees.sort((a, b) => a.cx - b.cx || a.cz - b.cz)
  return {
    count: trees.length,
    proxies: trees.map((t, i) => ({
      id: 'daimiao:tree:trunk:' + String(i).padStart(3, '0'),
      kind: 'daimiao-tree-trunk', semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'cylinder', center: [t.cx, round2((t.base + t.top) / 2), t.cz], radius: t.radius, height: round2(t.top - t.base) },
      sourceRef: { sourceId: 'daimiao-walkable-collision-v2', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'tree trunk cylinder from Vegetation_古柏古槐 cluster (vertex-welded connected component, height >= 3 m). Not surveyed.' },
      notes: 'Daimiao tree trunk collider ' + i + ': cluster ' + t.tris + ' tris, bbox ' + t.w + 'x' + t.d + ' m, radius ' + t.radius + ' m, height 2.6 m from ground ' + t.base + '. Stops walking through the tree.',
    })),
  }
}

/** 2026-12-20: exit connector ramp. After the arc-length re-smoothing (turn smoothing, s reindexed),
 *  the full-001 route ramp starts at s=284 with y=155.32 while the courtyard floor is ~154.0 -> a
 *  ~1.3 m step gap right after the 厚载门 north exit (the old cut 284 no longer matched the ramp
 *  start at 279.76). This ramp follows the full-profile rows 278.64..284.0 so the courtyard joins
 *  the mountain route ramp continuously. */
function exitConnectorRamp() {
  const fp = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
  const s0 = 278.5, s1 = 284.0
  const idx = []
  for (let i = 0; i < fp.s.length; i++) if (fp.s[i] >= s0 && fp.s[i] < s1) idx.push(i)
  const rows = { s: [], x: [], y: [], z: [], tx: [], tz: [] }
  for (const i of idx) for (const k of ['s', 'x', 'y', 'z', 'tx', 'tz']) rows[k].push(fp[k][i])
  // boundary station exactly matching full-001's ramp first row (s=284)
  const f1 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/collision/full-001.collider-proxy.json'), 'utf8')).proxies.find((p) => p.shape.type === 'ramp')
  for (const k of ['s', 'x', 'y', 'z', 'tx', 'tz']) rows[k].push(f1.shape.rows[k][0])
  return {
    id: 'daimiao:ramp:exit-connector', kind: 'exit-connector-ramp', semantic: 'ground', layer: 1, mask: 3840,
    shape: { type: 'ramp', rows, lats: [-2.3, 0, 2.3], dys: [0, 0.035, 0] },
    sourceRef: { sourceId: 'corridor-profile', confidence: 'designed', license: 'MIT-project-original', pointer: '/arrays' },
    notes: 'Exit connector ramp (2026-12-20): full-profile rows s ' + rows.s[0].toFixed(2) + '..' + rows.s[rows.s.length - 1].toFixed(2) + ' so the Daimiao courtyard floor joins the full-001 route ramp after the turn-smoothing s reindex. lats [-2.3,0,2.3], dys [0,0.035,0].',
    rowCount: rows.s.length,
  }
}

function boundaryWalls() {
  // slab: center (7.55, 59.8), half (150.4, 275.9) => x [-142.85,157.95], z [-216.1, 335.7]
  const CX = 7.55, CZ = 59.8, HX = 150.4, HZ = 275.9
  const x0 = CX - HX, x1 = CX + HX, z0 = CZ - HZ, z1 = CZ + HZ
  const wall = (id, cx, cz, hx, hz) => ({ id: 'daimiao:boundary:' + id, kind: 'courtyard-boundary-wall', semantic: 'solid', layer: 2, mask: 3840,
    shape: { type: 'box', center: [cx, 159, cz], halfExtents: [hx, WALL_UP, hz], yawRad: 0 },
    sourceRef: { sourceId: 'daimiao-walkable-collision-v2', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'outer slab boundary wall; stops walking off the ground slab edge; not surveyed.' },
    notes: 'Daimiao outer boundary wall at slab edge (no gate here)' })
  const out = []
  out.push(wall('south', CX, z1, HX, 0.5))
  out.push(wall('west', x0, CZ, 0.5, HZ))
  out.push(wall('east', x1, CZ, 0.5, HZ))
  // north: leave ROAD_GAP_X open for the full route ramp (s >= 284)
  out.push(wall('north-west', (x0 + ROAD_GAP_X[0]) / 2, z0, (ROAD_GAP_X[0] - x0) / 2, 0.5))
  out.push(wall('north-east', (ROAD_GAP_X[1] + x1) / 2, z0, (x1 - ROAD_GAP_X[1]) / 2, 0.5))
  return out
}

const old = JSON.parse(readFileSync(COLL, 'utf8'))
const ground = old.proxies.find((p) => p.semantic === 'ground')
if (!ground) throw new Error('existing collision has no ground slab proxy to keep')
const doc = await new NodeIO().read(resolve(ROOT, 'public/data/landmarks/daimiao/lod0.glb'))
const { tris: allTris, dropped } = extractTris(doc)
const YAW = 7.2 * Math.PI / 180, YC = Math.cos(YAW), YS = Math.sin(YAW)
const toLocal = (v) => [v[0] * YC - v[2] * YS, v[1], v[0] * YS + v[2] * YC] // world -> Daimiao model local x,z (yaw 7.2 deg)
const carveStats = {}
const isWalkableFloorTri = (t) => {
  const ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1], uz = t[1][2] - t[0][2]
  const vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1], vz = t[2][2] - t[0][2]
  const ny = (uz * vx - ux * vz) / (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) || 1)
  return ny > 0.55 && Math.max(t[0][1], t[1][1], t[2][1]) < 155.6 // floor surfaces stay: carve only walls/doors/lintels
}
const tris = allTris.filter((t) => {
  if (isWalkableFloorTri(t)) return true
  const lt = t.map(toLocal)
  for (const c of GATE_CARVES) {
    const xs = lt.map((v) => v[0]), zs = lt.map((v) => v[2]), ys = lt.map((v) => v[1])
    if (Math.max(...xs) < c.x[0] || Math.min(...xs) > c.x[1]) continue
    if (Math.max(...zs) < c.z[0] || Math.min(...zs) > c.z[1]) continue
    if (Math.min(...ys) > c.yMax) continue
    carveStats[c.id] = (carveStats[c.id] || 0) + 1
    return false
  }
  return true
})
const shell = chunkProxies(tris)
const walls = boundaryWalls()
const trees = treeColliders(doc)
const connector = exitConnectorRamp()
const connectorProxy = (({ rowCount, ...rest }) => rest)(connector)
const proxies = [ground, ...shell, ...walls, ...trees.proxies, connectorProxy]
const out = {
  schemaVersion: 'collider-proxy-v1', cellId: 'landmark:daimiao', routeId: 'landmark:daimiao', s: [0, 1], units: 'm', overlapM: 0,
  generator: 'scripts/daimiao-walkable-collision.mjs',
  notes: [
    'P2 follow-up (task-98 B) 岱庙去主路化 walkable floor+wall collision v2 (not a world.v2 cell).',
    'ground slab (top 153.97) + structure shell trimesh from world-baked daimiao lod0 (walls/columns/floors/stairs/platforms; tri area >= 0.02 m2, vegetation excluded) + 5 outer slab boundary walls.',
    'NO route ramp, NO 2m any-top obstacle raster, NO route corridor carve: the courtyard is free-roam; real geometry is the only blocker.',
    '正阳门 (south) and 厚载门 (north) gate arches: narrow 2.4 m-tall carve through the doorway only (documented clear width 4.03 / 4.6 m); jamb masonry stays solid.',
    'Tree trunk cylinder colliders from Vegetation_古柏古槐 clusters (2026-12-20).',
    'Exit connector ramp s 278.64..284.0 joins the courtyard to the full-001 route ramp after the turn-smoothing s reindex (2026-12-20).',
    'ESTIMATED playability proxy only: not surveyed, not validated against every building.',
  ],
  portals: [],
  proxies,
}
const buf = Buffer.from(JSON.stringify(out))
const full = sha256(buf)
const report = {
  schemaVersion: 'daimiao-walkable-collision-v2', generatedAt: new Date().toISOString(),
  method: 'structure shell trimesh from world-baked daimiao/lod0.glb (tri area >= ' + MIN_TRI_AREA + ' m2, vegetation excluded) + ground slab + outer boundary walls',
  counts: { tris: tris.length, droppedSmallTris: dropped, carvedGateTris: allTris.length - tris.length, trimeshProxies: shell.length, boundaryWalls: walls.length, treeTrunkColliders: trees.count, connectorRampRows: connector.rowCount, totalProxies: proxies.length, bytes: buf.length, sha256: full, sha256_16: full.slice(0, 16) },
  old: { proxies: old.proxies.length, bytes: statSync(COLL).size, sha16: sha256(readFileSync(COLL)).slice(0, 16) },
  boundaryGap: { north: ROAD_GAP_X, purpose: 'full route ramp leaves courtyard at s>=284' },
  gateCarves: GATE_CARVES.map((c) => ({ ...c, carvedTris: carveStats[c.id] || 0 })),
  treeColliders: { count: trees.count, note: 'cylinder at tree cluster centre, radius from cluster bbox, top = ground + 2.6 m' },
  exitConnector: { id: connector.id, s0: connector.shape.rows.s[0], s1: connector.shape.rows.s[connector.shape.rows.s.length - 1], rows: connector.rowCount, first: { y: connector.shape.rows.y[0] }, last: { x: connector.shape.rows.x[connector.shape.rows.x.length - 1], y: connector.shape.rows.y[connector.shape.rows.y.length - 1], z: connector.shape.rows.z[connector.shape.rows.z.length - 1] } },
}
if (WRITE) {
  writeFileSync(COLL, buf)
  writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
  console.log('daimiao-walkable-collision: WRITE ok tris', tris.length, 'proxies', proxies.length, 'bytes', buf.length, 'sha16', full.slice(0, 16))
} else {
  console.log('daimiao-walkable-collision: dry run tris', tris.length, 'proxies', proxies.length, 'bytes', buf.length, 'sha16', full.slice(0, 16))
}