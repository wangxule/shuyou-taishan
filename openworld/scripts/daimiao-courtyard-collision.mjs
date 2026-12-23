#!/usr/bin/env node
/**
 * 岱庙场院 collision proxy generator (task-94 follow-up).
 *
 * Derives a standalone collider-proxy-v1 document for the daimiao courtyard from the
 * world-baked landmark lod0.glb (ground + structures) and the full-route centreline:
 *
 *   - GROUND: a bounded floor slab at the 岱庙 ground level (top y = 153.97) so leaving
 *     the main route is walkable instead of falling to the off-route death floor.
 *   - PERIMETER: 4 solid wall bands at the CityWall extents, with a gap where the
 *     full-route corridor exits the north wall (so the mainline walk evidence still works).
 *   - OBSTACLES: 2 m raster of the structure geometry (highest vertex in each cell above
 *     154.6 m). Greedy rectangle merge -> solid boxes. Cells within 3.0 m of the
 *     full-route centreline are carved out (the existing route corridor keeps its own
 *     ramp collision; the landmark mesh must not block the walking route).
 *
 * This is an ESTIMATED P1 playability proxy (not a surveyed building collision model).
 * Output: public/data/landmarks/daimiao/collision.json (collider-proxy-v1).
 *
 * Usage: node scripts/daimiao-courtyard-collision.mjs [--write] [--report path]
 */
import { NodeIO } from '@gltf-transform/core'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const argReport = (() => { const i = process.argv.indexOf('--report'); return i >= 0 ? process.argv[i + 1] : null })()
const OUT = resolve(ROOT, 'public/data/landmarks/daimiao/collision.json')
const REPORT = argReport ? resolve(ROOT, argReport) : resolve(ROOT, 'evidence/p1-panorama-runtime/daimiao-courtyard-collision.json')

const CELL = 2
const X0 = -150, X1 = 165, Z0 = -225, Z1 = 100
const nx = Math.ceil((X1 - X0) / CELL), nz = Math.ceil((Z1 - Z0) / CELL)
const GROUND_TOP = 153.97
const BLOCK_ABOVE = 154.6
const CARVE_RADIUS = 3.0
const WALL_TOP = 165

const profile = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
// P2 (task-98): the Daimiao section is now the 环廊绕后 detour; its arc s runs ~0..294
// (old route was 0..262). Use 300 so the carve covers the whole detour and stops at the
// north-gate exit; a hard-coded 262 would carve only part of the new path.
const DAIMIAO_ROUTE_MAX_S = Number(process.env.DAIMIAO_ROUTE_MAX_S || 300)
const route = []
for (let i = 0; i < profile.s.length; i++) {
  if (profile.s[i] > DAIMIAO_ROUTE_MAX_S) break
  route.push([profile.s[i], profile.x[i], profile.z[i]])
}

const doc = await new NodeIO().read(resolve(ROOT, 'public/data/landmarks/daimiao/lod0.glb'))
const topY = new Float32Array(nx * nz).fill(-1e9)
const sourceNode = new Int16Array(nx * nz).fill(-1)
const nodeNames = []

function mark(ix, iz, y, ni) {
  if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return
  const k = iz * nx + ix
  if (y > topY[k]) { topY[k] = y; sourceNode[k] = ni }
}
function pointInTri(px, pz, ax, az, bx, bz, cx, cz) {
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz)
  const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz)
  const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az)
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
  return !(neg && pos)
}

let ni = -1
let triCount = 0
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue
  ni++
  const name = node.getName() || ''
  nodeNames.push(name)
  if (/Vegetation|Ground|Props/.test(name)) continue
  const m = node.getWorldMatrix()
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices()
    if (!pos || !idx) continue
    const arr = pos.getArray(); const ia = idx.getArray()
    for (let t = 0; t < ia.length; t += 3) {
      triCount++
      const p = [ia[t], ia[t + 1], ia[t + 2]].map((i) => [
        m[0] * arr[i * 3] + m[4] * arr[i * 3 + 1] + m[8] * arr[i * 3 + 2] + m[12],
        m[1] * arr[i * 3] + m[5] * arr[i * 3 + 1] + m[9] * arr[i * 3 + 2] + m[13],
        m[2] * arr[i * 3] + m[6] * arr[i * 3 + 1] + m[10] * arr[i * 3 + 2] + m[14],
      ])
      const ymax = Math.max(p[0][1], p[1][1], p[2][1])
      if (ymax < 154.4) continue
      const bx0 = Math.min(p[0][0], p[1][0], p[2][0]), bx1 = Math.max(p[0][0], p[1][0], p[2][0])
      const bz0 = Math.min(p[0][2], p[1][2], p[2][2]), bz1 = Math.max(p[0][2], p[1][2], p[2][2])
      const i0 = Math.max(0, Math.floor((bx0 - X0) / CELL)), i1 = Math.min(nx - 1, Math.floor((bx1 - X0) / CELL))
      const j0 = Math.max(0, Math.floor((bz0 - Z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((bz1 - Z0) / CELL))
      if ((i1 - i0 + 1) * (j1 - j0 + 1) <= 16) {
        for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) {
          const cx = X0 + (ix + 0.5) * CELL, cz = Z0 + (iz + 0.5) * CELL
          if (pointInTri(cx, cz, p[0][0], p[0][2], p[1][0], p[1][2], p[2][0], p[2][2])) mark(ix, iz, ymax, ni)
        }
        for (const q of p) mark(Math.floor((q[0] - X0) / CELL), Math.floor((q[2] - Z0) / CELL), ymax, ni)
      } else {
        for (let zz = bz0; zz <= bz1; zz += 1) for (let xx = bx0; xx <= bx1; xx += 1) {
          if (pointInTri(xx, zz, p[0][0], p[0][2], p[1][0], p[1][2], p[2][0], p[2][2])) mark(Math.floor((xx - X0) / CELL), Math.floor((zz - Z0) / CELL), ymax, ni)
        }
      }
    }
  }
}

// ---- classify + carve the full-route corridor ------------------------------------------
const blockedRaw = new Uint8Array(nx * nz)
for (let k = 0; k < blockedRaw.length; k++) blockedRaw[k] = topY[k] > BLOCK_ABOVE ? 1 : 0
function distPointToCell(px, pz, ix, iz) {
  const x0 = X0 + ix * CELL, x1 = x0 + CELL, z0 = Z0 + iz * CELL, z1 = z0 + CELL
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0
  const dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0
  return Math.hypot(dx, dz)
}
const carved = new Uint8Array(nx * nz)
const blocked = blockedRaw.slice()
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const k = iz * nx + ix
  if (!blockedRaw[k]) continue
  for (const [, rx, rz] of route) {
    if (distPointToCell(rx, rz, ix, iz) <= CARVE_RADIUS) { blocked[k] = 0; carved[k] = 1; break }
  }
}

// ---- greedy rectangle merge of blocked cells ------------------------------------------
const used = new Uint8Array(nx * nz)
const rects = []
for (let iz = 0; iz < nz; iz++) {
  for (let ix = 0; ix < nx; ix++) {
    const k = iz * nx + ix
    if (!blocked[k] || used[k]) continue
    let w = 1
    while (ix + w < nx && blocked[iz * nx + ix + w] && !used[iz * nx + ix + w]) w++
    let h = 1
    for (; iz + h < nz; h++) {
      let ok = true
      for (let j = 0; j < w; j++) if (!blocked[(iz + h) * nx + ix + j] || used[(iz + h) * nx + ix + j]) { ok = false; break }
      if (!ok) break
    }
    let top = -1e9
    for (let dz = 0; dz < h; dz++) for (let dx = 0; dx < w; dx++) {
      used[(iz + dz) * nx + ix + dx] = 1
      top = Math.max(top, topY[(iz + dz) * nx + ix + dx])
    }
    rects.push({ ix, iz, w, h, top })
  }
}

const sourceRef = { sourceId: 'daimiao-courtyard-collision', confidence: 'estimated', license: 'MIT (project original; estimated collision proxy)', note: 'P1 estimated playability proxy derived from world-baked lod0 structure geometry + full-profile route corridor carve; not a surveyed collision model.' }
const proxies = []
let pid = 0
// ground slab
proxies.push({
  id: 'daimiao:ground:courtyard', kind: 'courtyard-ground', semantic: 'ground', layer: 1, mask: 3840,
  shape: { type: 'box', center: [7.55, (GROUND_TOP + 150) / 2, 59.8], halfExtents: [150.4, Math.max(0.01, (GROUND_TOP - 150) / 2), 275.9], yawRad: 0 },
  sourceRef, notes: 'walkable 岱庙 courtyard floor slab, top y=153.97 (below the route ramp at s=0 so the route keeps its own ground)',
})
// perimeter walls with north gap for the main route
const gapX0 = 22, gapX1 = 44
const wallZ = 215, wallX = 141.7
const walls = [
  { id: 'daimiao:wall:south', center: [0, (WALL_TOP + 153) / 2, wallZ], half: [wallX + 2, (WALL_TOP - 153) / 2, 1.5] },
  { id: 'daimiao:wall:east', center: [wallX, (WALL_TOP + 153) / 2, 0], half: [1.5, (WALL_TOP - 153) / 2, wallZ + 2] },
  { id: 'daimiao:wall:west', center: [-wallX, (WALL_TOP + 153) / 2, 0], half: [1.5, (WALL_TOP - 153) / 2, wallZ + 2] },
  { id: 'daimiao:wall:north-west', center: [(-wallX + gapX0) / 2, (WALL_TOP + 153) / 2, -wallZ], half: [(gapX0 + wallX) / 2, (WALL_TOP - 153) / 2, 1.5] },
  { id: 'daimiao:wall:north-east', center: [(gapX1 + wallX) / 2, (WALL_TOP + 153) / 2, -wallZ], half: [(wallX - gapX1) / 2, (WALL_TOP - 153) / 2, 1.5] },
]
for (const w of walls) proxies.push({ id: w.id, kind: 'courtyard-boundary-wall', semantic: 'solid', layer: 2, mask: 3840, shape: { type: 'box', center: w.center, halfExtents: w.half, yawRad: 0 }, sourceRef, notes: '岱庙城垣边界 solid band; north side leaves the full-route exit gap' })

for (const r of rects) {
  const cx = X0 + (r.ix + r.w / 2) * CELL
  const cz = Z0 + (r.iz + r.h / 2) * CELL
  const top = Math.max(GROUND_TOP + 0.4, Math.min(190, r.top))
  const bottom = 153.5
  proxies.push({
    id: 'daimiao:obstacle:' + String(pid++).padStart(4, '0'),
    kind: 'courtyard-obstacle', semantic: 'solid', layer: 2, mask: 3840,
    shape: { type: 'box', center: [cx, (top + bottom) / 2, cz], halfExtents: [r.w * CELL / 2, Math.max(0.05, (top - bottom) / 2), r.h * CELL / 2], yawRad: 0 },
    sourceRef,
    notes: 'raster obstacle: ' + r.w + 'x' + r.h + ' cells; top ' + top.toFixed(1),
  })
}

const docOut = {
  schemaVersion: 'collider-proxy-v1',
  cellId: 'landmark:daimiao',
  routeId: 'landmark:daimiao',
  s: [0, 1],
  units: 'm',
  overlapM: 0,
  generator: 'scripts/daimiao-courtyard-collision.mjs',
  notes: [
    'Standalone landmark courtyard collision for 岱庙 P1 (not a world.v2 cell).',
    'Ground slab + CityWall boundary + 2 m raster structure obstacles (greedy merged boxes).',
    'Full-route corridor carved (<= ' + CARVE_RADIUS + ' m) so the existing route ramp collision stays walkable.',
    'ESTIMATED playability proxy only: not surveyed, not validated against every building.',
  ],
  portals: [],
  proxies,
}

const buf = Buffer.from(JSON.stringify(docOut, null, 2) + '\n')
const shaFull = createHash('sha256').update(buf).digest('hex')
const report = {
  schemaVersion: 'daimiao-courtyard-collision-report-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/daimiao-courtyard-collision.mjs',
  source: 'public/data/landmarks/daimiao/lod0.glb',
  output: 'public/data/landmarks/daimiao/collision.json',
  bytes: buf.length, sha256: shaFull, sha256_16: shaFull.slice(0, 16),
  grid: { CELL, X0, Z0, nx, nz },
  thresholds: { groundTop: GROUND_TOP, blockAbove: BLOCK_ABOVE, carveRadiusM: CARVE_RADIUS },
  stats: {
    trianglesScanned: triCount,
    blockedCellsRaw: blockedRaw.reduce((a, b) => a + b, 0),
    carvedCells: carved.reduce((a, b) => a + b, 0),
    blockedCellsAfterCarve: blocked.reduce((a, b) => a + b, 0),
    obstacleBoxes: rects.length,
    proxyCount: proxies.length,
    semanticCounts: proxies.reduce((m, p) => { m[p.semantic] = (m[p.semantic] || 0) + 1; return m }, {}),
    groundTop: GROUND_TOP,
    northGapX: [gapX0, gapX1],
  },
  checks: [
    { id: 'ground.present', ok: proxies.some((p) => p.semantic === 'ground') },
    { id: 'obstacles.present', ok: rects.length > 0 },
    { id: 'perimeter.present', ok: walls.length === 5 },
    { id: 'route.carved', ok: carved.reduce((a, b) => a + b, 0) > 0 },
    { id: 'proxies.uniqueIds', ok: new Set(proxies.map((p) => p.id)).size === proxies.length },
  ],
}
if (!WRITE) {
  console.log('dry-run: would write ' + buf.length + ' B, sha ' + shaFull.slice(0, 16) + ', proxies ' + proxies.length + ', obstacle boxes ' + rects.length)
} else {
  writeFileSync(OUT, buf)
  console.log('wrote ' + OUT + ' ' + buf.length + ' B sha ' + shaFull.slice(0, 16) + ' proxies ' + proxies.length + ' obstacles ' + rects.length)
}
mkdirSync(dirname(REPORT), { recursive: true })
writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log('report: ' + REPORT)
