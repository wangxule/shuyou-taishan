#!/usr/bin/env node
/**
 * W8 (task-118) — 25-site walkable structure shell collision, Daimiao-style.
 *
 * Replaces the old P1 2 m "any-top" obstacle-box raster (which carved a 3 m route corridor and
 * blocked real door openings) with a real-geometry STRUCTURE SHELL trimesh sampled from the
 * world-baked lod0 GLB:
 *   - non-vegetation nodes only (vegetation node names are NOT always 'Vegetation_*';
 *     pine/needle/shrub/trunk/leafcard/foliage/cypress/tree/... names are excluded too),
 *   - triangle area >= 0.02 m2, centroid inside the landmark ground rect,
 *   - centroid inside the vertical band [ground(x,z) - 1.0, ground(x,z) + 4.5] so we keep
 *     walls, columns, floors, stairs, platforms and gate jambs, and drop high roofs / far rocks.
 *   - chunks <= 2048 tris/proxy (daimiao shell uses the same chunking).
 * Tree trunks: vegetation clusters (welded-vertex connected components, height >= 3 m) get one
 * cylinder each (same method as scripts/daimiao-walkable-collision.mjs).
 * Ground terrace trimesh + boundary walls from the TASK-105/109 ground pass are kept as-is.
 * Obstacle boxes are dropped.
 *
 * Usage:
 *   node scripts/landmark-shell-collision.mjs [--write] [--id daizongfang] [--report path]
 * Reads:  world-src/landmarks/<id>/manifest.json, public/data/landmarks/<id>/collision.json, lod0.glb
 * Writes: public/data/landmarks/<id>/collision.json + manifest.collision (+ summary/budget)
 *         evidence/pano-w8/shell-report.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const idArg = (() => { const i = process.argv.indexOf('--id'); return i >= 0 ? process.argv[i + 1] : null })()
const reportArg = (() => { const i = process.argv.indexOf('--report'); return i >= 0 ? process.argv[i + 1] : null })()
const REPORT = resolve(ROOT, reportArg ?? 'evidence/pano-w8/shell-report.json')
const MAX_TRIS_PER_PROXY = 2048
const MIN_TRI_AREA = 0.02
const BAND_DOWN = 1.0
const BAND_UP = 4.5
const VEG_RE = /(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)/i

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const r2 = (v) => Math.round(v * 100) / 100

const io = new NodeIO()
try { io.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* ignore */ }

const att = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/attractions.json'), 'utf8')).attractions
const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const allIds = att.map((a) => a.stationId).filter((x) => x !== 'daimiao')
const ids = idArg ? [idArg] : allIds

/** Ground trimesh surface height at (x,z) — from the TASK-105/109 heightfield terrace proxies. */
function buildGroundSampler(collision) {
  const tris = []
  for (const p of collision.proxies ?? []) {
    if (p.semantic !== 'ground' || p.shape?.type !== 'trimesh') continue
    const vs = p.shape.vertices, ix = p.shape.indices
    for (let i = 0; i < ix.length; i++) {
      const t = ix[i].map((k) => vs[k])
      tris.push(t)
    }
  }
  const cell = 4
  const grid = new Map()
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i]
    const x0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell), x1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell)
    const z0 = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / cell), z1 = Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / cell)
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) {
      const k = a + ',' + b
      let l = grid.get(k); if (!l) { l = []; grid.set(k, l) }
      l.push(i)
    }
  }
  const inTri = (t, x, z) => {
    const [a, b, c] = t
    const d1 = (x - b[0]) * (a[2] - b[2]) - (a[0] - b[0]) * (z - b[2])
    const d2 = (x - c[0]) * (b[2] - c[2]) - (b[0] - c[0]) * (z - c[2])
    const d3 = (x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
    return !(neg && pos)
  }
  return (x, z) => {
    const l = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell))
    if (!l) return null
    let best = -1e9
    for (const i of l) {
      const t = tris[i]
      if (!inTri(t, x, z)) continue
      const y = (t[0][1] + t[1][1] + t[2][1]) / 3
      if (y > best) best = y
    }
    return best > -1e8 ? best : null
  }
}

function extractShell(doc, groundAt, rect) {
  const [rx0, rx1, rz0, rz1] = rect
  const tris = []
  let allTris = 0, vegTris = 0, small = 0, outRect = 0, outBand = 0
  const nodes = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const name = node.getName() || ''
    const isVeg = VEG_RE.test(name)
    const wm = node.getWorldMatrix()
    let nodeTris = 0
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices()
      if (!pos || !idx) continue
      const a = pos.getArray(); const ia = idx.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        allTris++
        const p = []
        for (let k = 0; k < 3; k++) {
          const i = ia[t + k]
          p.push([
            wm[0] * a[i * 3] + wm[4] * a[i * 3 + 1] + wm[8] * a[i * 3 + 2] + wm[12],
            wm[1] * a[i * 3] + wm[5] * a[i * 3 + 1] + wm[9] * a[i * 3 + 2] + wm[13],
            wm[2] * a[i * 3] + wm[6] * a[i * 3 + 1] + wm[10] * a[i * 3 + 2] + wm[14],
          ])
        }
        if (isVeg) { vegTris++; continue }
        const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2]
        const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2]
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
        if (area < MIN_TRI_AREA) { small++; continue }
        const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3, cz = (p[0][2] + p[1][2] + p[2][2]) / 3
        if (cx < rx0 || cx > rx1 || cz < rz0 || cz > rz1) { outRect++; continue }
        const h = groundAt(cx, cz)
        if (h === null || cy < h - BAND_DOWN || cy > h + BAND_UP) { outBand++; continue }
        tris.push(p.map((v) => [r2(v[0]), r2(v[1]), r2(v[2])]))
        nodeTris++
      }
    }
    if (nodeTris > 0) nodes.push([name, nodeTris])
  }
  return { tris, stats: { allTris, vegTris, small, outRect, outBand, kept: tris.length, nodes: nodes.length } }
}

function chunkProxies(id, tris, stats) {
  const proxies = []
  for (let c = 0; c < tris.length; c += MAX_TRIS_PER_PROXY) {
    const ch = tris.slice(c, c + MAX_TRIS_PER_PROXY)
    const map = new Map(); const vs = []; const ind = []
    for (const tr of ch) {
      const o = []
      for (const v of tr) {
        const k = v[0] + ',' + v[1] + ',' + v[2]
        let j = map.get(k)
        if (j === undefined) { j = vs.length; map.set(k, j); vs.push(v) }
        o.push(j)
      }
      ind.push(o)
    }
    proxies.push({
      id: id + ':shell:trimesh:' + String(c / MAX_TRIS_PER_PROXY).padStart(2, '0'),
      kind: 'landmark-structure-trimesh', semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'trimesh', vertices: vs, indices: ind },
      sourceRef: { sourceId: id + '-structure-shell-w8', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'W8 25-site structure shell from world-baked lod0 geometry (non-vegetation, tri area >= 0.02 m2, ground rect, vertical band -1.0..+4.5 m); estimated playability proxy, not surveyed.' },
      notes: id + ' structure shell trimesh chunk ' + String(c / MAX_TRIS_PER_PROXY).padStart(2, '0') + ': ' + ch.length + ' tris from ' + id + '/lod0.glb (walls, columns, floors, stairs, platforms, gate jambs); vegetation excluded; band h-1.0..h+4.5 m.',
    })
  }
  return proxies
}

/** Tree trunk cylinders: welded-vertex connected clusters over all vegetation-named nodes, height >= 3 m. */
function treeColliders(id, doc, groundAt, rect, stationS) {
  const [rx0, rx1, rz0, rz1] = rect
  const vTris = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    if (!VEG_RE.test(node.getName() || '')) continue
    const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices()
      if (!pos || !idx) continue
      const a = pos.getArray(); const ia = idx.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        const tri = []
        for (let k = 0; k < 3; k++) {
          const i = ia[t + k]
          tri.push([
            r2(wm[0] * a[i * 3] + wm[4] * a[i * 3 + 1] + wm[8] * a[i * 3 + 2] + wm[12]),
            r2(wm[1] * a[i * 3] + wm[5] * a[i * 3 + 1] + wm[9] * a[i * 3 + 2] + wm[13]),
            r2(wm[2] * a[i * 3] + wm[6] * a[i * 3 + 1] + wm[10] * a[i * 3 + 2] + wm[14]),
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
    if (mxy - mny < 3) continue
    const w = mxx - mnx, d = mxz - mnz
    // W8: only trunks on the walkable ground rect, near the local terrace height, and not wide canopies
    if (Math.min(w, d) > 2.5) continue
    const ccx = (mnx + mxx) / 2, ccz = (mnz + mxz) / 2
    if (ccx < rx0 || ccx > rx1 || ccz < rz0 || ccz > rz1) continue
    // W8: a tree whose trunk cylinder would sit on the guide corridor is not a blocker (canopy overhang cluster)
    let minRoute = Infinity
    for (let q = 0; q < prof.s.length; q++) { if (prof.s[q] < stationS - 120 || prof.s[q] > stationS + 120) continue; const dd = Math.hypot(prof.x[q] - ccx, prof.z[q] - ccz); if (dd < minRoute) minRoute = dd }
    if (minRoute < 2.6) continue
    const gh = groundAt(ccx, ccz)
    if (gh === null || Math.abs(mny - gh) > 2.5) continue
    if (g < 4) continue
    const radius = r2(Math.max(0.3, Math.min(0.95, Math.min(w, d) / 2 + 0.15)))
    const cx = r2((mnx + mxx) / 2), cz = r2((mnz + mxz) / 2)
    const top = Math.min(mxy, mny + 2.6)
    trees.push({ cx, cz, base: r2(mny), top: r2(top), radius, w: r2(w), d: r2(d), tris: g.length })
  }
  trees.sort((a, b) => a.cx - b.cx || a.cz - b.cz)
  return {
    count: trees.length,
    proxies: trees.map((t, i) => ({
      id: id + ':tree:trunk:' + String(i).padStart(3, '0'),
      kind: 'landmark-tree-trunk', semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'cylinder', center: [t.cx, r2((t.base + t.top) / 2), t.cz], radius: t.radius, height: r2(t.top - t.base) },
      sourceRef: { sourceId: id + '-tree-trunk-w8', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'W8 tree trunk cylinder from vegetation clusters (welded-vertex connected component, height >= 3 m). Not surveyed.' },
      notes: id + ' tree trunk collider ' + i + ': cluster ' + t.tris + ' tris, bbox ' + t.w + 'x' + t.d + ' m, radius ' + t.radius + ' m, height 2.6 m from ground ' + t.base + '.',
    })),
    clusters: trees.length,
  }
}

const report = { schemaVersion: 'w8-landmark-shell-collision-1', generatedAt: new Date().toISOString(), generator: 'scripts/landmark-shell-collision.mjs', write: WRITE, params: { MAX_TRIS_PER_PROXY, MIN_TRI_AREA, BAND_DOWN, BAND_UP, VEG_RE: String(VEG_RE) }, stations: {} }
const summary = {}
for (const id of ids) {
  const mp = resolve(ROOT, 'world-src/landmarks', id, 'manifest.json')
  const cp = resolve(ROOT, 'public/data/landmarks', id, 'collision.json')
  const m = JSON.parse(readFileSync(mp, 'utf8'))
  const old = JSON.parse(readFileSync(cp, 'utf8'))
  const rect = m.collision?.ground?.rect
  if (!Array.isArray(rect) || rect.length !== 4) throw new Error(id + ': manifest.collision.ground.rect missing')
  const groundAt = buildGroundSampler(old)
  const doc = await io.read(resolve(ROOT, 'public/data', m.lods.lod0.url))
  const sh = extractShell(doc, groundAt, rect)
  // W8 route-corridor carve: the full guide still crosses some sites' walls/halls (guide-vs-geometry
  // conflicts after the y reprofile). Keep the pre-existing route walk intact by removing only the shell
  // triangles whose 2D footprint comes within CORRIDOR_R of the guide centreline while overlapping the
  // capsule band [y-0.05, y+2.2]. (Narrow corridor; vs. the old 3 m any-top obstacle carve that blocked
  // real gate openings.)
  // W25 (task-143): user feedback "route left/right collision too tight, corners stuck". W8 only carved
  // 1.15 m; shell triangles remained at lateral 1.15-2.3 in the walkable band (post-W23 scan: 2026
  // tris) and blocked side-hugging / corner turns. Widen to 2.4 m (full route ramp is +-2.3) and drop
  // the band bottom to y-0.05 so low kerbs/steps inside the corridor are carved too (the route ramp
  // underneath remains, so carving shell floors in the corridor is safe; proven by W19 bixiaci).
  const CORRIDOR_R = +(process.env.W8_CORRIDOR_R || 2.4)
  let carved = 0
  {
    const samples = []
    for (let q = 0; q < prof.s.length; q++) if (prof.s[q] >= m.s - 110 && prof.s[q] <= m.s + 110) samples.push([prof.x[q], prof.y[q], prof.z[q]])
    const dseg = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) }
    const dTri = (px, pz, t) => {
      const ax = t[0][0], az = t[0][2], bx = t[1][0], bz = t[1][2], cx = t[2][0], cz = t[2][2]
      const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az)
      const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
      if (!(neg && pos)) return 0
      return Math.min(dseg(px, pz, ax, az, bx, bz), dseg(px, pz, bx, bz, cx, cz), dseg(px, pz, cx, cz, ax, az))
    }
    const kept = []
    for (const tr of sh.tris) {
      const mnY = Math.min(tr[0][1], tr[1][1], tr[2][1]), mxY = Math.max(tr[0][1], tr[1][1], tr[2][1])
      const bx0 = Math.min(tr[0][0], tr[1][0], tr[2][0]) - CORRIDOR_R, bx1 = Math.max(tr[0][0], tr[1][0], tr[2][0]) + CORRIDOR_R
      const bz0 = Math.min(tr[0][2], tr[1][2], tr[2][2]) - CORRIDOR_R, bz1 = Math.max(tr[0][2], tr[1][2], tr[2][2]) + CORRIDOR_R
      let near = false
      for (const [rx, ry, rz] of samples) {
        if (rx < bx0 || rx > bx1 || rz < bz0 || rz > bz1) continue
        if (mxY < ry - 0.05 || mnY > ry + 2.2) continue
        if (dTri(rx, rz, tr) <= CORRIDOR_R) { near = true; break }
      }
      if (near) carved++; else kept.push(tr)
    }
    sh.tris = kept; sh.stats.kept = kept.length; sh.stats.corridorCarved = carved; sh.stats.corridorRadiusM = CORRIDOR_R
  }
  // W19 (task-130): bixiaci guide s≈9204–9216. W8's capsule band starts at guide y+0.25, so low
  // structure pieces whose top sits at/near guide y (risers, step/bench edges, raised floor slabs
  // +0.05..+0.24 m) survived INSIDE the 1.15 m corridor and blocked the fixed guide both ways
  // (F stuck 9206.72 / R stuck 9211.72). The route-ground ramp below this stretch is continuous
  // (ray hits verified at 9202..9216), so carve every remaining shell triangle in a 2.2 m corridor
  // whose vertical span reaches into [y−0.35, y+2.2] — floor slabs included.
  let w19Carved = 0
  if (id === 'bixiaci' && process.env.W19_BIXACI_CARVE !== '0') {
    const sLo = 9198, sHi = 9223, R = +(process.env.W19_BIXACI_CARVE_R || 2.2)
    const w19samples = []
    for (let q = 0; q < prof.s.length; q++) if (prof.s[q] >= sLo && prof.s[q] <= sHi) w19samples.push([prof.x[q], prof.y[q], prof.z[q]])
    const dseg19 = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) }
    const dTri19 = (px, pz, t) => {
      const ax = t[0][0], az = t[0][2], bx = t[1][0], bz = t[1][2], cx = t[2][0], cz = t[2][2]
      const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az)
      const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
      if (!(neg && pos)) return 0
      return Math.min(dseg19(px, pz, ax, az, bx, bz), dseg19(px, pz, bx, bz, cx, cz), dseg19(px, pz, cx, cz, ax, az))
    }
    const kept19 = []
    for (const tr of sh.tris) {
      const mnY = Math.min(tr[0][1], tr[1][1], tr[2][1]), mxY = Math.max(tr[0][1], tr[1][1], tr[2][1])
      const bx0 = Math.min(tr[0][0], tr[1][0], tr[2][0]) - R, bx1 = Math.max(tr[0][0], tr[1][0], tr[2][0]) + R
      const bz0 = Math.min(tr[0][2], tr[1][2], tr[2][2]) - R, bz1 = Math.max(tr[0][2], tr[1][2], tr[2][2]) + R
      let near = false
      for (const [rx, ry, rz] of w19samples) {
        if (rx < bx0 || rx > bx1 || rz < bz0 || rz > bz1) continue
        if (mxY < ry - 0.35 || mnY > ry + 2.2) continue
        if (dTri19(rx, rz, tr) <= R) { near = true; break }
      }
      if (near) w19Carved++; else kept19.push(tr)
    }
    sh.tris = kept19
    sh.stats.kept = kept19.length
    sh.stats.w19BixiaciCarved = w19Carved
    sh.stats.w19BixiaciRange = [sLo, sHi]
    sh.stats.w19BixiaciRadiusM = R
    console.log('W19 bixiaci carve: removed', w19Carved, 'tris inside s', sLo, '..', sHi, 'R', R, '→ kept', kept19.length)
  }
  const shellProxies = chunkProxies(id, sh.tris, sh.stats)
  const trees = treeColliders(id, doc, groundAt, rect, m.s)
  const groundProxies = (old.proxies ?? []).filter((p) => p.semantic === 'ground' || p.kind === 'landmark-ground-terrace')
  const wallProxies = (old.proxies ?? []).filter((p) => p.kind === 'landmark-boundary-wall')
  const droppedBoxes = (old.proxies ?? []).filter((p) => p.kind === 'landmark-obstacle').length
  const proxies = [...groundProxies, ...shellProxies, ...wallProxies, ...trees.proxies]
  const out = {
    schemaVersion: 'collider-proxy-v1', cellId: 'landmark:' + id, routeId: 'landmark:' + id, s: [0, 1], units: 'm', overlapM: 0,
    generator: 'scripts/landmark-shell-collision.mjs (W8 task-118)',
    notes: [
      'W8 25-site walkable collision (Daimiao-style, ' + id + '): structure shell trimesh from world-baked lod0 + ground terrace + boundary walls + tree trunk cylinders.',
      'Removed: P1 2m any-top obstacle-box raster (and its 3m route corridor carve). Shell = non-vegetation lod0 triangles, area >= 0.02 m2, centroid inside the ground rect and vertical band [ground-1.0, ground+4.5] m.',
      'Vegetation is excluded from the shell by node-name pattern (not only Vegetation_*; also pine/needle/shrub/trunk/leafcard/foliage/cypress/tree/...); tree trunks get cylinder colliders (welded-vertex clusters, height >= 3 m).',
      'Ground terrace trimesh (TASK-105/109 heightfield) + boundary walls are kept from the TASK-105/109 generation.',
      'ESTIMATED playability proxy: not surveyed, not validated against every building.',
    ],
    portals: [],
    proxies,
  }
  const buf = Buffer.from(JSON.stringify(out, null, 2) + '\n')
  const sha = sha256(buf)
  const stat = { bytes: buf.length, sha256: sha, sha256_16: sha.slice(0, 16), oldBytes: readFileSync(cp).length, oldProxies: old.proxies.length, newProxies: proxies.length, groundProxies: groundProxies.length, boundaryWalls: wallProxies.length, shellProxies: shellProxies.length, shellTris: sh.tris.length, treeTrunks: trees.count, droppedObstacleBoxes: droppedBoxes, ...sh.stats }
  report.stations[id] = stat
  summary[id] = { shellTris: sh.tris.length, shellProxies: shellProxies.length, treeTrunks: trees.count, bytes: buf.length, sha16: sha.slice(0, 16) }
  console.log(id.padEnd(13), 'shellTris', String(sh.tris.length).padStart(6), 'proxies', String(shellProxies.length).padStart(3), 'trees', String(trees.count).padStart(3), 'dropBoxes', String(droppedBoxes).padStart(3), 'bytes', String(buf.length).padStart(8), 'sha', sha.slice(0, 12))
  if (!WRITE) continue
  writeFileSync(cp, buf)
  m.collision = {
    ...(m.collision ?? {}),
    state: 'ready', url: 'landmarks/' + id + '/collision.json', bytes: buf.length, sha256: sha.slice(0, 16), sha256Full: sha, schemaVersion: 'collider-proxy-v1',
    note: 'W8 walkable collision (Daimiao-style, 2026-12-20): structure shell trimesh from world-baked lod0 (non-vegetation, area >= 0.02 m2, ground rect, vertical band -1.0..+4.5 m) + ground terrace trimesh + boundary walls + tree trunk cylinders (vegetation clusters). P1 2m any-top obstacle boxes removed. ESTIMATED, not surveyed.',
    shell: { kind: 'landmark-structure-shell-trimesh', source: 'lod0', triangles: sh.tris.length, proxies: shellProxies.length, areaMinM2: MIN_TRI_AREA, bandDownM: BAND_DOWN, bandUpM: BAND_UP, vegetationExcluded: true, treeTrunkColliders: trees.count, excludedNodesByRegex: String(VEG_RE) },
  }
  m.collisionSummary = { ...(m.collisionSummary ?? {}), w8Shell: { triangles: sh.tris.length, proxies: shellProxies.length, treeTrunks: trees.count, droppedObstacleBoxes: droppedBoxes } }
  m.budget = m.budget ?? {}
  m.budget.actual = { ...(m.budget.actual ?? {}), collisionBytes: buf.length, obstacleBoxes: 0, structureShellProxies: shellProxies.length, structureShellTriangles: sh.tris.length, treeTrunkColliders: trees.count }
  writeFileSync(mp, JSON.stringify(m, null, 2) + '\n')
}
if (WRITE) {
  mkdirSync(dirname(REPORT), { recursive: true })
  writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
  console.log('report:', REPORT)
}
const tot = Object.values(summary).reduce((a, s) => ({ tris: a.tris + s.shellTris, trees: a.trees + s.treeTrunks, bytes: a.bytes + s.bytes }), { tris: 0, trees: 0, bytes: 0 })
console.log('TOTAL', JSON.stringify(tot))
