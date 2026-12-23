#!/usr/bin/env node
/**
 * PANORAMA P1 batch2 — ESTIMATED structure obstacle collision for the 4 new attractions
 * (daizongfang / guandimiao / yitianmen / hongmengong).
 *
 * Why obstacle-only: these 4 sites sit on sloped / terraced ground (route y range over the
 * site is several metres), so the daimiao-style flat courtyard ground slab does not fit;
 * an invented slab would conflict with the route ramp or float above the model. This
 * generator therefore emits only structure obstacle boxes (2 m raster, greedy merged),
 * carved 3 m around the full-route centreline so the existing full-route ramp collision
 * keeps working. Off-route falling behaviour is unchanged (no ground slab is invented).
 *
 * Output: public/data/landmarks/<id>/collision.json (collider-proxy-v1) + patches the
 * manifest collision slot / budget. Re-run merge-landmark-manifest.mjs + stage-world-v3.mjs
 * afterwards.
 *
 * Usage: node scripts/landmark-collision-batch2.mjs [--write] [--report path]
 */
import { NodeIO } from '@gltf-transform/core'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const argReport = (() => { const i = process.argv.indexOf('--report'); return i >= 0 ? process.argv[i + 1] : null })()
const REPORT = resolve(ROOT, argReport ?? 'evidence/panorama-p1-batch2/collision-report.json')
const STATIONS = ['wanxianlou','doumugong','jingshiyu','hutian','huimaling','zhongtianmen','kuaihuosanli','yunbuqiao','wudafusong','wangrensong','chaoyangdong','duisongshan','shibapan','shengxianfang','nantianmen','tianjie','bixiaci','tangmoya','wuyueduzun','yuhuangding','riguanfeng']
const CELL = 2
const CARVE_RADIUS = 3.0
const RANGE = 35
const BLOCK_ABOVE_OFFSET = 0.8
const PAD = 3

const io = new NodeIO()
try { io.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* older api */ }
const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

function inTri(px, pz, a, b, c) {
  const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (pz - b[1])
  const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (pz - c[1])
  const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (pz - a[1])
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
  return !(neg && pos)
}
function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}
function distPointTriXZ(px, pz, a, b, c) {
  if (inTri(px, pz, a, b, c)) return 0
  return Math.min(distSeg(px, pz, a[0], a[1], b[0], b[1]), distSeg(px, pz, b[0], b[1], c[0], c[1]), distSeg(px, pz, c[0], c[1], a[0], a[1]))
}
function distPointRect(px, pz, x0, x1, z0, z1) {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0
  const dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0
  return Math.hypot(dx, dz)
}

async function buildStation(stationId) {
  const manifestPath = resolve(ROOT, 'world-src/landmarks', stationId, 'manifest.json')
  const m = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const lodRel = m.lods.lod0.url
  const doc = await io.read(resolve(ROOT, 'public/data', lodRel))
  const anchor = m.anchor
  const s0 = m.s
  const blockAbove = anchor.elevationM + BLOCK_ABOVE_OFFSET
  // geometry bbox of non-vegetation nodes (for grid bounds)
  let gmn = [Infinity, Infinity, Infinity], gmx = [-Infinity, -Infinity, -Infinity]
  const nodes = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const name = node.getName() || ''
    if (/Vegetation/i.test(name)) continue
    const mtx = node.getWorldMatrix()
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'); const idx = p.getIndices(); if (!pos || !idx) continue
      const arr = pos.getArray(); const ia = idx.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        const pp = []
        let ymax = -Infinity
        for (let k = 0; k < 3; k++) {
          const i = ia[t + k]
          const x = mtx[0] * arr[i * 3] + mtx[4] * arr[i * 3 + 1] + mtx[8] * arr[i * 3 + 2] + mtx[12]
          const y = mtx[1] * arr[i * 3] + mtx[5] * arr[i * 3 + 1] + mtx[9] * arr[i * 3 + 2] + mtx[13]
          const z = mtx[2] * arr[i * 3] + mtx[6] * arr[i * 3 + 1] + mtx[10] * arr[i * 3 + 2] + mtx[14]
          pp.push([x, y, z]); if (y > ymax) ymax = y
        }
        nodes.push({ name, pp, ymax })
        for (const q of pp) { for (let k = 0; k < 3; k++) { if (q[k] < gmn[k]) gmn[k] = q[k]; if (q[k] > gmx[k]) gmx[k] = q[k] } }
      }
    }
  }
  const X0 = Math.floor((gmn[0] - PAD) / CELL) * CELL, Z0 = Math.floor((gmn[2] - PAD) / CELL) * CELL
  const X1 = Math.ceil((gmx[0] + PAD) / CELL) * CELL, Z1 = Math.ceil((gmx[2] + PAD) / CELL) * CELL
  const nx = Math.round((X1 - X0) / CELL), nz = Math.round((Z1 - Z0) / CELL)
  const topY = new Float32Array(nx * nz).fill(-1e9)
  const topNode = new Int16Array(nx * nz).fill(-1)
  let scanned = 0
  for (const t of nodes) {
    if (t.ymax <= blockAbove) continue
    scanned++
    const a = [t.pp[0][0], t.pp[0][2]], b = [t.pp[1][0], t.pp[1][2]], c = [t.pp[2][0], t.pp[2][2]]
    const bx0 = Math.min(a[0], b[0], c[0]) - 0.6, bx1 = Math.max(a[0], b[0], c[0]) + 0.6
    const bz0 = Math.min(a[1], b[1], c[1]) - 0.6, bz1 = Math.max(a[1], b[1], c[1]) + 0.6
    const i0 = Math.max(0, Math.floor((bx0 - X0) / CELL)), i1 = Math.min(nx - 1, Math.floor((bx1 - X0) / CELL))
    const j0 = Math.max(0, Math.floor((bz0 - Z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((bz1 - Z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = X0 + (i + 0.5) * CELL, cz = Z0 + (j + 0.5) * CELL
      if (distPointTriXZ(cx, cz, a, b, c) <= 0.5) { const k = j * nx + i; if (t.ymax > topY[k]) topY[k] = t.ymax }
    }
  }
  // route samples in the station window
  // Batch2: carve against EVERY route sample that falls inside the grid bbox (+/-2 m), not just a fixed
  // station +/- RANGE window — some sites (bixiaci, kuaihuosanli, ...) span far more than 70 m along the route.
  const route = []
  for (let i = 0; i < prof.s.length; i++) if (prof.x[i] >= X0 - 5 && prof.x[i] <= X1 + 5 && prof.z[i] >= Z0 - 5 && prof.z[i] <= Z1 + 5) route.push([prof.s[i], prof.x[i], prof.z[i]])
  // some sites sit well off the route (e.g. kuaihuosanli, anchor 56 m from the station point): no route samples in the grid -> no carve, obstacles cannot block the route.
  const blocked = new Uint8Array(nx * nz)
  let blockedRaw = 0
  for (let k = 0; k < topY.length; k++) if (topY[k] > blockAbove) { blocked[k] = 1; blockedRaw++ }
  const carved = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!blocked[k]) continue
    const x0 = X0 + i * CELL, x1 = x0 + CELL, z0 = Z0 + j * CELL, z1 = z0 + CELL
    for (const [, rx, rz] of route) if (distPointRect(rx, rz, x0, x1, z0, z1) <= CARVE_RADIUS) { blocked[k] = 0; carved[k] = 1; break }
  }
  // greedy rectangle merge
  const used = new Uint8Array(nx * nz)
  const rects = []
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!blocked[k] || used[k]) continue
    let w = 1; while (i + w < nx && blocked[j * nx + i + w] && !used[j * nx + i + w]) w++
    let h = 1
    for (; j + h < nz; h++) { let ok = true; for (let q = 0; q < w; q++) if (!blocked[(j + h) * nx + i + q] || used[(j + h) * nx + i + q]) { ok = false; break } if (!ok) break }
    let top = -1e9; for (let dz = 0; dz < h; dz++) for (let dx = 0; dx < w; dx++) { used[(j + dz) * nx + i + dx] = 1; top = Math.max(top, topY[(j + dz) * nx + i + dx]) }
    rects.push({ i, j, w, h, top })
  }
  const minRouteY = route.length ? Math.min(...route.map((r) => prof.y[prof.s.indexOf(r[0])])) : anchor.elevationM
  const bottom = Math.min(anchor.elevationM, minRouteY) - 2.0
  const sourceRef = { sourceId: stationId + '-landmark-obstacle-collision', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'P1 batch2 estimated playability proxy derived from world-baked lod0 structure geometry (2m raster) + full-profile route corridor carve; not a surveyed collision model.' }
  const proxies = []
  for (let r = 0; r < rects.length; r++) {
    const q = rects[r]
    const cx = X0 + (q.i + q.w / 2) * CELL, cz = Z0 + (q.j + q.h / 2) * CELL
    const top = Math.max(anchor.elevationM + 0.5, q.top)
    proxies.push({
      id: stationId + ':obstacle:' + String(r).padStart(4, '0'), kind: 'landmark-obstacle', semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'box', center: [+cx.toFixed(3), +((top + bottom) / 2).toFixed(3), +cz.toFixed(3)], halfExtents: [+(q.w * CELL / 2).toFixed(3), +((top - bottom) / 2).toFixed(3), +(q.h * CELL / 2).toFixed(3)], yawRad: 0 },
      sourceRef, notes: 'raster obstacle: ' + q.w + 'x' + q.h + ' cells; top ' + top.toFixed(1),
    })
  }
  const out = {
    schemaVersion: 'collider-proxy-v1', cellId: 'landmark:' + stationId, routeId: 'landmark:' + stationId, s: [0, 1], units: 'm', overlapM: 0,
    generator: 'scripts/landmark-collision-batch2.mjs',
    notes: [
      'Standalone landmark obstacle collision for ' + stationId + ' P1 batch2 (not a world.v2 cell).',
      'ESTIMATED: 2m raster of world-baked lod0 structure geometry above anchor.elevationM+' + BLOCK_ABOVE_OFFSET + ' m; greedy merged solid boxes.',
      'Full-route corridor carved (<= ' + CARVE_RADIUS + ' m) so the existing full-route ramp collision stays walkable.',
      'NO ground slab / perimeter: these sites sit on sloped terraced terrain; off-route falling behaviour is unchanged (no invented floor).',
      'Not a surveyed collision model.',
    ],
    portals: [],
    proxies,
  }
  return { stationId, out, stats: { X0, Z0, X1, Z1, nx, nz, blockAbove, blockAboveOffset: BLOCK_ABOVE_OFFSET, trianglesTotal: nodes.length, trianglesAboveThreshold: scanned, blockedRaw, carved: carved.reduce((a, b) => a + b, 0), blockedAfter: blocked.reduce((a, b) => a + b, 0), obstacles: rects.length, proxies: proxies.length, minRouteY, bottom, sRange: route.length ? [route[0][0], route[route.length - 1][0]] : [s0 - RANGE, s0 + RANGE] } }
}

async function main() {
  const report = { schemaVersion: 'panorama-p1-batch2-collision-report-1', generatedAt: new Date().toISOString(), generator: 'scripts/landmark-collision-batch2.mjs', write: WRITE, stations: {} }
  for (const stationId of STATIONS) {
    const built = await buildStation(stationId)
    const buf = Buffer.from(JSON.stringify(built.out, null, 2) + '\n')
    const sha = sha256(buf)
    report.stations[stationId] = { bytes: buf.length, sha256: sha, sha256_16: sha.slice(0, 16), ...built.stats }
    console.log(stationId, 'proxies', built.stats.proxies, 'blockedRaw', built.stats.blockedRaw, 'carved', built.stats.carved, 'after', built.stats.blockedAfter, 'bytes', buf.length, 'sha', sha.slice(0, 16))
    if (!WRITE) continue
    const outPath = resolve(ROOT, 'public/data/landmarks', stationId, 'collision.json')
    writeFileSync(outPath, buf)
    const mp = resolve(ROOT, 'world-src/landmarks', stationId, 'manifest.json')
    const m = JSON.parse(readFileSync(mp, 'utf8'))
    m.collision = { state: 'ready', url: 'landmarks/' + stationId + '/collision.json', bytes: buf.length, sha256: sha.slice(0, 16), sha256Full: sha, schemaVersion: 'collider-proxy-v1', note: 'P1 batch2 estimated structure obstacle collision: 2m raster boxes above anchor.elevationM+' + BLOCK_ABOVE_OFFSET + ' m, 3m route corridor carved; NO ground slab (sloped terraced terrain).' }
    m.budget = m.budget ?? {}
    m.budget.actual = { ...(m.budget.actual ?? {}), collisionBytes: buf.length, obstacleBoxes: built.stats.obstacles }
    m.budget.violations = (m.budget.violations ?? []).filter((v) => v !== 'collision missing')
    m.collisionSummary = { ...built.stats }
    m.notes = (m.notes ?? []).map((n) => n.includes('collision missing') ? 'status=partial: lod0/lod1 ready; hlod missing; collision = estimated structure obstacle boxes (no ground slab).' : n)
    writeFileSync(mp, JSON.stringify(m, null, 2) + '\n')
  }
  mkdirSync(dirname(REPORT), { recursive: true })
  writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
  console.log('report:', REPORT)
}
main().catch((e) => { console.error(e); process.exit(1) })