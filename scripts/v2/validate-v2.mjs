// Lightweight M1 checks for the v2 true-scale seed, pilot layouts and geo files.
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
let failures = 0, checks = 0
const ok = (cond, msg) => { checks++; if (!cond) { failures++; console.log('FAIL ' + msg) } }
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const world = read(join(root, 'data/v2/world.json'))
ok(world.units === 'm', 'world.units is m')
ok(world.crs?.projected === 'EPSG:32650', 'world projected CRS is EPSG:32650')
ok(world.metersPerUnit === undefined || world.metersPerUnit === 1, 'world.metersPerUnit if present is 1')
const lm = read(join(root, 'data/v2/landmarks.seed.json'))
ok(Array.isArray(lm) && lm.length === 26, '26 landmark seed records')
ok(new Set(lm.map((x) => x.id)).size === 26, 'unique landmark ids')
ok(lm.every((x) => x.local && [x.local.x, x.local.y, x.local.z].every(Number.isFinite)), 'all landmarks have finite local world coords')
const dm = lm.find((x) => x.id === 'daimiao')
ok(dm && Math.abs(dm.local.x) < 1 && Math.abs(dm.local.z) < 1 && dm.local.y === 154, 'daimiao anchor = local origin at 154 m')
const peak = lm.find((x) => x.id === 'yuhuangding')
ok(peak && Math.abs(peak.local.y - 1532.7) < 0.01, 'yuhuangding y=1532.7 m')
const span = Math.max(...lm.map((x) => Math.hypot(x.local.x, x.local.z)))
ok(span > 5000, 'landmarks span >5 km in true metres (got ' + Math.round(span) + ')')
if (existsSync(join(root, 'data/v2/routes.json'))) {
  const r = read(join(root, 'data/v2/routes.json'))
  const arr = r.routes || r
  ok(Array.isArray(arr) && arr.length >= 11, 'routes.json has >=11 routes/cableways')
}
if (existsSync(join(root, 'data/v2/geo/hongmen-centerline.json'))) {
  const g = read(join(root, 'data/v2/geo/hongmen-centerline.json'))
  const pts = g.points || []
  ok(pts.length >= 20, 'centerline has >=20 points')
  ok(g.lengthM > 8000 && g.lengthM < 12000, 'centerline length 8–12 km (got ' + g.lengthM + ')')
  let maxJump = 0; for (let i=1;i<pts.length;i++) maxJump = Math.max(maxJump, Math.hypot(pts[i][0]-pts[i-1][0], pts[i][2]-pts[i-1][2]))
  ok(maxJump < 500, 'centerline largest horizontal jump <500 m (got ' + Math.round(maxJump) + ')')
}
function parseGlb(p) {
  const b = readFileSync(p); if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not GLB magic')
  const len = b.readUInt32LE(12), type = b.readUInt32LE(16)
  if (type !== 0x4e4f534a) throw new Error('first chunk is not JSON')
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'))
}
const pilotIds = ['daimiao', 'hongmengong', 'shibapan']
for (const id of pilotIds) {
  const lp = join(root, 'public/v2/layout', id + '.json')
  if (!existsSync(lp)) { console.log('pending pilot layout: ' + id); continue }
  const l = read(lp)
  ok(l.id === id, id + ': layout id matches')
  ok(l.units === 'm', id + ': units m')
  ok(l.glb === 'v2/models/pilots/' + id + '.glb', id + ': glb path')
  ok(Array.isArray(l.cameras) && l.cameras.length >= 1, id + ': has cameras')
  const gp = join(root, 'public', l.glb)
  ok(existsSync(gp), id + ': glb exists')
  if (existsSync(gp)) {
    const g = parseGlb(gp); let tris = 0
    for (const m of g.meshes || []) for (const p of m.primitives || []) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined) continue
      tris += Math.floor((p.indices !== undefined ? g.accessors[p.indices].count : g.accessors[p.attributes.POSITION].count) / 3)
    }
    ok(tris > 50000, id + ': GLB triangle count >50k (got ' + tris + ')')
    if (l.stats?.triangles) ok(Math.abs(tris - l.stats.triangles) / tris < 0.15, id + ': layout stats triangles roughly match GLB (' + l.stats.triangles + ' vs ' + tris + ')')
    console.log('pilot ' + id + ': ' + tris + ' tris, ' + statSync(gp).size + ' bytes')
  }
  for (const c of l.cameras || []) ok(Array.isArray(c.position) && c.position.length === 3 && Array.isArray(c.target) && c.target.length === 3, id + ': camera ' + c.id + ' vectors')
}
console.log('v2 checks: ' + checks + ', failures: ' + failures)
process.exit(failures ? 1 : 0)