/** M12 r1-B — all-length (10.4 km) v4 paving material overlay: reuse v3 chunk geometry, swap to granite_paving v2 4m UV/material + ORM. Additive: writes public/v4/corridor/allpaving/. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor/allpaving')
mkdirSync(OUT, { recursive: true })
const v3man = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/manifest.json'), 'utf8'))
const chunks = v3man.chunks
const results = []
for (const ch of chunks) {
  const src = join(ROOT, 'public', ch.glb)
  const b = readFileSync(src); const jl = b.readUInt32LE(12); const json = JSON.parse(b.toString('utf8', 20, 20 + jl))
  const binStart = 20 + jl + 8
  const bin = Buffer.from(b.subarray(binStart)) // copy mutable
  const prim = json.meshes[0].primitives[0]
  // transform TEXCOORD_0: u'=u*(13/4)-6.5/4 ; v'=v (v3 v=s/4 → same 4m repeat)
  const uvAcc = json.accessors[prim.attributes.TEXCOORD_0]
  const bv = json.bufferViews[uvAcc.bufferView]
  const f = new Float32Array(bin.buffer, bin.byteOffset + bv.byteOffset, uvAcc.count * 2)
  for (let i = 0; i < f.length; i += 2) { f[i] = f[i] * 3.25 - 1.625 }
  // material → v4_paving_slab (v2 granite_paving + ORM)
  json.materials = [{ name: 'v4_paving_slab_all', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1.0, baseColorFactor: [1, 1, 1, 1] }, normalTexture: { index: 1, scale: 1.0 }, doubleSided: true }]
  json.textures = [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }, { source: 2, sampler: 0 }]
  const vn = ['granite_paving', 'granite_paving_b', 'granite_paving_c'][ch.index % 3]
  json.images = [{ uri: '../../textures/granite_paving/' + vn + '_albedo.png' }, { uri: '../../textures/granite_paving/' + vn + '_normal.png' }, { uri: '../../textures/granite_paving/' + vn + '_orm.png' }]
  json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]
  // lighten vertex colours for paving (v3 colours were earth tones 0.24–0.65) → mix toward stone neutral
  const colAcc = json.accessors[prim.attributes.COLOR_0]
  if (colAcc) { const cb = json.bufferViews[colAcc.bufferView]; const cf = new Float32Array(bin.buffer, bin.byteOffset + cb.byteOffset, colAcc.count * 3); for (let i = 0; i < cf.length; i++) cf[i] = 0.82 + cf[i] * 0.2 }
  const outFile = 'paving-' + String(ch.index).padStart(3, '0') + '.glb'
  const bytes = writeGlb(join(OUT, outFile), json, bin)
  results.push({ index: ch.index, file: 'v4/corridor/allpaving/' + outFile, fromM: ch.fromM, toM: ch.toM, verts: ch.verts, tris: ch.tris, bytes, src: ch.glb, variant: vn })
  if (ch.index % 10 === 0 || ch.index === chunks.length - 1) console.log('paving', ch.index, ch.fromM, ch.toM, 'bytes', bytes)
}
const man = { schemaVersion: 'm14-corridor-v4-allpaving-1.0', generatedAt: new Date().toISOString(), title: 'M14 — 全廊道 10.4 km v4 石板铺装材质层（66 chunks，v3 几何 + M14 granite_paving 照片颗粒）', status: 'additive v4 material overlay; not wired; v3 untouched', source: 'public/v3/corridor (66 chunks, 10.4 km)', material: 'v4_paving_slab_all = granite_paving M14 4×4m photo-grain albedo/normal + ORM (metallicRoughnessTexture); variant cycling granite_paving → _b → _c by chunk index%3', uvTransform: "u' = u*3.25 - 1.625 (v3 u=(lat+6.5)/13 → lat/4); v' = v (v3 v=s/4, 4m) → 4 m granite_paving repeat", vertexColour: 'v3 COLOR_0 lifted: new = 0.82 + 0.2*c (keeps subtle variation, avoids dark earth tint)', chunks: results, totals: { chunks: results.length, verts: results.reduce((s, c) => s + c.verts, 0), tris: results.reduce((s, c) => s + c.tris, 0), bytes: results.reduce((s, c) => s + c.bytes, 0) }, notes: 'paving overlay covers the whole corridor surface incl shoulders; for 18pan (s8251.5–8890.1) the hero/ full 18pan v4 detail chunks are recommended instead. Not applied to engine.' }
writeFileSync(join(OUT, 'allpaving-manifest.json'), JSON.stringify(man, null, 1))
console.log('ALLPAVING DONE', JSON.stringify(man.totals))