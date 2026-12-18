import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..', '..', '..')
const ids = ['yunbuqiao','wudafusong','wangrensong','chaoyangdong']
let fails = 0, checks = 0
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL ' + m) } }
for (const id of ids) {
  const lp = join(ROOT, 'public/v2/layout', id + '.json')
  const gp = join(ROOT, 'public/v2/models/landmarks', id + '.glb')
  ok(existsSync(lp), id + ' layout'); ok(existsSync(gp), id + ' glb')
  const l = JSON.parse(readFileSync(lp, 'utf8'))
  const b = readFileSync(gp)
  const jl = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'))
  let tris = 0
  for (const m of j.meshes || []) for (const p of m.primitives || []) { if ((p.mode ?? 4) !== 4) continue; tris += Math.floor((p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count) / 3) }
  const ms = j.materials || []
  const bc = ms.filter(m => m.pbrMetallicRoughness?.baseColorTexture).length
  const nm = ms.filter(m => m.normalTexture).length
  ok(l.id === id && l.units === 'm', id + ' id/units')
  ok(l.glb === 'v2/models/landmarks/' + id + '.glb', id + ' glb path')
  ok(l.name && !/v2|M1|样板/i.test(l.name), id + ' name clean: ' + l.name)
  ok(l.cameras.length >= 2 && l.cameras.length <= 5, id + ' cams 2-5 (' + l.cameras.length + ')')
  ok(l.cameras.some(c => c.id === l.defaultCamera), id + ' defaultCamera')
  for (const c of l.cameras) ok(c.position.length === 3 && c.target.length === 3 && c.fov > 0, id + ' cam ' + c.id)
  ok(l.dimensionsM.x > 0 && l.dimensionsM.y > 0 && l.dimensionsM.z > 0, id + ' dims')
  ok(Math.abs(l.stats.triangles - tris) / tris < 0.15, id + ' tris sync ' + l.stats.triangles + ' vs ' + tris)
  ok(tris >= 25000, id + ' tris >=25k (' + tris + ')')
  ok(ms.length >= 4, id + ' mats >=4')
  ok(bc > 0 && nm > 0, id + ' base+normal textures')
  ok((j.images || []).every(im => !im.uri || im.uri.startsWith('data:')), id + ' no external URIs')
  ok(l.references.every(r => existsSync(join(ROOT, r.file))), id + ' refs exist')
  ok(l.orbit && Number.isFinite(l.orbit.minDistance) && l.orbit.minDistance >= 1.5 && l.orbit.minDistance <= 5, id + ' orbit minDistance ' + (l.orbit && l.orbit.minDistance))
  ok(l.orbit.maxDistance > l.orbit.minDistance, id + ' orbit maxDistance')
  ok(l.sourceProject === 'models/v2/projects/batch-mid-b', id + ' sourceProject')
  ok(Array.isArray(l.notes) && l.notes.length > 0, id + ' notes')
  ok(Math.abs(statSync(gp).size - l.stats.bytes) < 2048, id + ' bytes sync')
  console.log(id.padEnd(14), String(tris).padStart(7), (statSync(gp).size / 1048576).toFixed(1) + 'MB', 'mats=' + ms.length, 'bc=' + bc, 'n=' + nm, 'cams=' + l.cameras.length, 'refs=' + l.references.length)
}
console.log('mid-b checks', checks, 'fails', fails)
process.exit(fails ? 1 : 0)
