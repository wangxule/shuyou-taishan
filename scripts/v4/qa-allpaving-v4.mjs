import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor/allpaving')
const man = JSON.parse(readFileSync(join(OUT, 'allpaving-manifest.json'), 'utf8'))
const v3 = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/manifest.json'), 'utf8'))
let ok = true, uvs = { minU: 1e9, maxU: -1e9, minV: 1e9, maxV: -1e9 }
let sumV = 0, sumT = 0
for (const c of man.chunks) {
  const b = readFileSync(join(ROOT, 'public', c.file)); const jl = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + jl))
  const p = j.meshes[0].primitives[0]; const uvA = j.accessors[p.attributes.TEXCOORD_0]
  const buf = b.subarray(20 + jl + 8); const bv = j.bufferViews[uvA.bufferView]
  const f = new Float32Array(buf.buffer, buf.byteOffset + bv.byteOffset, uvA.count * 2)
  for (let i = 0; i < f.length; i += 2) { uvs.minU = Math.min(uvs.minU, f[i]); uvs.maxU = Math.max(uvs.maxU, f[i]); uvs.minV = Math.min(uvs.minV, f[i + 1]); uvs.maxV = Math.max(uvs.maxV, f[i + 1]) }
  if (j.materials[0].name !== 'v4_paving_slab_all' || !j.materials[0].pbrMetallicRoughness.metallicRoughnessTexture) ok = false
  if (j.images.length !== 3) ok = false
  for (const im of j.images) if (!existsSync(join(OUT, im.uri))) ok = false
  sumV += uvA.count; sumT += j.accessors[p.indices].count / 3
  const v3c = v3.chunks[c.index]; if (v3c.fromM !== c.fromM || v3c.verts !== c.verts || v3c.tris !== c.tris) ok = false
}
const checks = [
  ['66 chunks, 10.4 km (10412.2 m)', man.chunks.length === 66 && man.chunks[65].toM === 10412.2],
  ['verts/tris == v3 (170391/312984)', sumV === 170391 && sumT === 312984],
  ['all chunk materials = v4_paving_slab_all + ORM', ok],
  ['UV u range within expected [-1.625,1.625] (u*3.25-1.625)', uvs.minU >= -1.6251 && uvs.maxU <= 1.6251],
  ['UV v range within [0, 2603.1] (unchanged global s/4)', uvs.minV >= 0 && uvs.maxV <= 2603.1],
  ['v3 chunks untouched (counts match)', man.chunks.every(c => { const x = v3.chunks[c.index]; return x.verts === c.verts && x.tris === c.tris })],
]
const q = { schemaVersion: 'm12-corridor-v4-allpaving-qa-1', generatedAt: new Date().toISOString(), allPass: checks.every(x => x[1]), checks: checks.map(([n, o]) => ({ check: n, ok: o })), uvs, totals: man.totals }
writeFileSync(join(OUT, 'allpaving-qa.json'), JSON.stringify(q, null, 1))
console.log(checks.map(x => (x[1] ? 'PASS ' : 'FAIL ') + x[0]).join('\n')); console.log('allPass', q.allPass, JSON.stringify(uvs))