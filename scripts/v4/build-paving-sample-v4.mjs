/** M12-B v4 all-length paving sample: 12 m flat section s 5660→5672, using paving PBR atlas (2 m repeat). */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const prof = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = prof.arrays
const S0 = 5660, S1 = 5672
const LATS = [-6.5, -5.5, -4.5, -3.2, -2.62, -2.45, -2.3, -1.75, -1.2, -0.6, 0, 0.6, 1.2, 1.75, 2.3, 2.45, 2.62, 3.2, 4.5, 5.5, 6.5]
const CC = LATS.length
const hash = (a, b = 0) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
const dyV3 = (lat) => { const a = Math.abs(lat); if (a <= 2.3) return 0.035 * (1 - (a / 2.3) ** 2); if (a <= 3.2) return -0.015; return -0.015 - (a - 3.2) * 0.24 }
function posAt(s) { let lo = 0, hi = A.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m } const t = (s - A.s[lo]) / (A.s[hi] - A.s[lo] || 1); return { x: A.x[lo] + (A.x[hi] - A.x[lo]) * t, z: A.z[lo] + (A.z[hi] - A.z[lo]) * t, y: A.y[lo] + (A.y[hi] - A.y[lo]) * t, tx: A.tx[lo], tz: A.tz[lo] } }
const rows = Math.round((S1 - S0) / 0.5) + 1
const P = [], N = [], U = [], Cc = [], I = []
for (let r = 0; r < rows; r++) {
  const s = S0 + r * 0.5; const p = posAt(s); const nx = -p.tz, nz = p.tx
  for (let ci = 0; ci < CC; ci++) {
    const lat = LATS[ci], a = Math.abs(lat)
    const y = p.y + dyV3(lat)
    P.push(p.x + nx * lat, y, p.z + nz * lat)
    U.push(lat / 4.0, s / 4.0) // V2TEX 4m granite_paving
    let c
    if (a <= 2.3) { const sl = Math.floor((lat + 2.3) / 1.0) + Math.floor(s / 0.5) * 3; const t = 0.88 + 0.2 * hash(sl, 3); c = [t, t * 0.98, t * 0.94] }
    else c = [0.62, 0.6, 0.48]
    Cc.push(c[0], c[1], c[2])
  }
  for (let ci = 0; ci < CC - 1; ci++) {
    if (r === 0) continue
    const a = (r - 1) * CC + ci, b = a + 1, c = a + CC, d = c + 1
    I.push(a, c, b, b, c, d)
  }
}
const pos = new Float32Array(P), uv = new Float32Array(U), col = new Float32Array(Cc), idx = new Uint32Array(I)
const nrm = new Float32Array(pos.length)
for (let k = 0; k < idx.length; k += 3) { const ia = idx[k] * 3, ib = idx[k + 1] * 3, ic = idx[k + 2] * 3; const e1 = [pos[ib] - pos[ia], pos[ib + 1] - pos[ia + 1], pos[ib + 2] - pos[ia + 2]], e2 = [pos[ic] - pos[ia], pos[ic + 1] - pos[ia + 1], pos[ic + 2] - pos[ia + 2]]; const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; for (const q of [ia, ib, ic]) { nrm[q] += nx; nrm[q + 1] += ny; nrm[q + 2] += nz } }
for (let k = 0; k < nrm.length; k += 3) { const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1; nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l }
const add = (arr) => Buffer.from(arr.buffer)
const parts = [add(pos), add(nrm), add(uv), add(col), add(idx)]
let off = 0; const bvs = parts.map((b, i) => { const v = { buffer: 0, byteOffset: off, byteLength: b.length, target: i === 4 ? 34963 : 34962 }; off += b.length; return v })
const bin = Buffer.concat(parts)
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], pos[i + d]); mx[d] = Math.max(mx[d], pos[i + d]) }
const gltf = { asset: { version: '2.0', generator: 'shuyou-taishan M12-B v4 paving sample' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Yudao_Paving_12m_v4', mesh: 0 }], meshes: [{ name: 'yudao_paving_12m', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0 }] }], materials: [{ name: 'v4_paving_slab', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 1, roughnessFactor: 1.0 }, normalTexture: { index: 1, scale: 1.0 }, doubleSided: true }], textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }, { source: 2, sampler: 0 }], images: [{ uri: '../textures/granite_paving/granite_paving_albedo.png' }, { uri: '../textures/granite_paving/granite_paving_normal.png' }, { uri: '../textures/granite_paving/granite_paving_orm.png' }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn.map(v => +v.toFixed(2)), max: mx.map(v => +v.toFixed(2)) }, { bufferView: 1, componentType: 5126, count: nrm.length / 3, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: uv.length / 2, type: 'VEC2' }, { bufferView: 3, componentType: 5126, count: col.length / 3, type: 'VEC3' }, { bufferView: 4, componentType: 5125, count: idx.length, type: 'SCALAR' }], bufferViews: bvs, buffers: [{ byteLength: bin.length }] }
const bytes = writeGlb(join(OUT, 'yudao-paving-12m-v4.glb'), gltf, bin)
console.log('paving sample', pos.length / 3, 'verts', idx.length / 3, 'tris', bytes, 'bytes')