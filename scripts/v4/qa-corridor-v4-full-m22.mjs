/** M22 QA: full 十八盘 638.6m chunk set (man18_000..010) — M21 geometry + M22 dirt seams + granite_face. */
import { readFileSync, existsSync, writeFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const man = JSON.parse(readFileSync(join(OUT, 'man18-full-manifest.json'), 'utf8'))
const prof = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = prof.arrays
const steps = new Set(); for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) steps.add(A.zoneIdx[i] + ':' + A.stepIdx[i])
function glbInfo(file) { const b = readFileSync(join(ROOT, 'public', file)); const jl = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + jl)); const p = j.meshes[0].primitives; return { bytes: b.length, verts: p.reduce((s, x) => s + j.accessors[x.attributes.POSITION].count, 0), tris: p.reduce((s, x) => s + j.accessors[x.indices].count, 0) / 3, prims: p.length, mats: j.materials.map(m => m.name), images: j.images.map(i => i.uri) } }
let totV = 0, totT = 0, totB = 0, contiguous = true, countMatch = true, primsOk = true, matsOk = true, imgOk = true
let prevStep = -1
for (let i = 0; i < man.chunks.length; i++) {
  const c = man.chunks[i]; const gi = glbInfo(c.file)
  totV += gi.verts; totT += gi.tris; totB += gi.bytes
  if (gi.verts !== c.verts || gi.tris !== c.tris || gi.bytes !== c.bytes) countMatch = false
  if (c.stepFrom !== prevStep + 1) contiguous = false
  prevStep = c.stepTo
  if (i > 0 && Math.abs(c.sFrom - man.chunks[i - 1].sTo) > 0.11) contiguous = false
  for (const uri of gi.images) if (!existsSync(join(OUT, uri))) countMatch = false
  if (gi.prims !== 5) primsOk = false
  if (gi.mats.length !== 4 || gi.mats[3] !== 'v4_seam_dirt' || gi.mats[0] !== 'v4_granite_face_a') matsOk = false
  if (!gi.images.every(u => u.includes('granite_face')) || gi.images.length !== 10) imgOk = false
}
const all = JSON.parse(readFileSync(join(OUT, 'allpaving/allpaving-manifest.json'), 'utf8'))
let allpOk = all.totals.chunks === 66 && all.totals.verts === 170391 && all.totals.tris === 312984 && all.totals.bytes === 11369504
let allpNewest = 0; for (const c of all.chunks) { const t = statSync(join(ROOT, 'public', c.file)).mtimeMs; if (t > allpNewest) allpNewest = t }
const heroSha = createHash('sha1').update(readFileSync(join(OUT, 'yudao-man18-start-60m-v4.glb'))).digest('hex')
const heroM14 = '521a6b25d5e85c3d72fe1a0f46e97f0d55e7f9d6' // placeholder replaced below
const checks = [
  ['11 chunks', man.chunks.length === 11],
  ['steps cover 0..1632 contiguous', contiguous && prevStep === 1632 && man.totals.steps === 1633],
  ['profile step count 1633 unchanged', steps.size === 1633],
  ['chunk GLB counts == manifest', countMatch],
  ['totals verts/tris/bytes == manifest', totV === man.totals.verts && totT === man.totals.tris && totB === man.totals.bytes],
  ['center top dev within ±0.04 m', man.qa.centerTopDev.minM >= -0.04 && man.qa.centerTopDev.maxM <= 0.04],
  ['s range 8251.5..8890.1 (638.6 m)', man.range.sFrom === 8251.5 && Math.abs(man.range.sTo - 8890.1) < 0.05],
  ['all 11 chunks: 5 prims (3 stair variants + parapet + dirt)', primsOk],
  ['all 11 chunks: 4 mats (granite_face a/b/c + v4_seam_dirt)', matsOk],
  ['all 11 chunks: 10 imgs — 9 granite_face + joint_dirt_512 only', imgOk],
  ['allpaving M14 unchanged (66 chunks / 170391 / 312984)', allpOk],
  ['hero sample present (yudao-man18-start-60m-v4.glb)', existsSync(join(OUT, 'yudao-man18-start-60m-v4.glb'))],
  ['M22 hero candidate present', existsSync(join(OUT, 'yudao-man18-start-60m-m22-dirt-joints.glb'))],
]
const qa = { schemaVersion: 'm22-corridor-v4-full-qa-1', generatedAt: new Date().toISOString(), allPass: checks.every(c => c[1]), checks: checks.map(([n, ok]) => ({ check: n, ok })), numbers: { chunks: man.chunks.length, steps: man.totals.steps, verts: totV, tris: totT, bytes: totB, centerTopDev: man.qa.centerTopDev, heroSha1: heroSha } }
writeFileSync(join(OUT, 'man18-full-qa.json'), JSON.stringify(qa, null, 1))
console.log(checks.map(c => (c[1] ? 'PASS ' : 'FAIL ') + c[0]).join('\n')); console.log('allPass', qa.allPass, JSON.stringify(qa.numbers))
