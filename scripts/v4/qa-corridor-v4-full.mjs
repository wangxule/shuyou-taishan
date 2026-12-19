/** M12 r1 QA: full 十八盘 638.6m chunk set (man18_000..010) — steps coverage, GLB counts, continuity, textures. */
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const man = JSON.parse(readFileSync(join(OUT, 'man18-full-manifest.json'), 'utf8'))
const prof = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = prof.arrays
const steps = new Set(); for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) steps.add(A.zoneIdx[i] + ':' + A.stepIdx[i])
function glbInfo(file) { const b = readFileSync(join(ROOT, 'public', file)); const jl = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + jl)); const p = j.meshes[0].primitives; return { bytes: b.length, verts: p.reduce((s, x) => s + j.accessors[x.attributes.POSITION].count, 0), tris: p.reduce((s, x) => s + j.accessors[x.indices].count, 0) / 3, prims: p.length, mats: j.materials.length, images: j.images.map(i => i.uri) } }
let totV = 0, totT = 0, totB = 0, contiguous = true, countMatch = true
let prevStep = -1
for (let i = 0; i < man.chunks.length; i++) {
  const c = man.chunks[i]; const gi = glbInfo(c.file)
  totV += gi.verts; totT += gi.tris; totB += gi.bytes
  if (gi.verts !== c.verts || gi.tris !== c.tris || gi.bytes !== c.bytes) countMatch = false
  if (c.stepFrom !== prevStep + 1) contiguous = false
  prevStep = c.stepTo
  if (i > 0 && Math.abs(c.sFrom - man.chunks[i - 1].sTo) > 0.11) contiguous = false
  for (const uri of gi.images) if (!existsSync(join(OUT, uri))) countMatch = false
}
const checks = [
  ['11 chunks', man.chunks.length === 11],
  ['steps cover 0..1632 contiguous', contiguous && prevStep === 1632 && man.totals.steps === 1633],
  ['profile step count 1633 unchanged', steps.size === 1633],
  ['chunk GLB counts == manifest', countMatch],
  ['totals verts/tris/bytes', totV === man.totals.verts && totT === man.totals.tris && totB === man.totals.bytes],
  ['center top dev within ±0.04 m', man.qa.centerTopDev.minM >= -0.04 && man.qa.centerTopDev.maxM <= 0.04],
  ['s range 8251.5..8890.1 (638.6 m)', man.range.sFrom === 8251.5 && Math.abs(man.range.sTo - 8890.1) < 0.05],
  ['all chunk GLBs have 2 prims (stairs, balustrade)', man.chunks.every(c => glbInfo(c.file).prims === 2)],
  ['hero sample still present', existsSync(join(OUT, 'yudao-man18-start-60m-v4.glb'))],
  ['paving sample still present', existsSync(join(OUT, 'yudao-paving-12m-v4.glb'))],
]
const qa = { schemaVersion: 'm12-corridor-v4-full-qa-1', generatedAt: new Date().toISOString(), allPass: checks.every(c => c[1]), checks: checks.map(([n, ok]) => ({ check: n, ok })), numbers: { chunks: man.chunks.length, steps: man.totals.steps, verts: totV, tris: totT, bytes: totB, centerTopDev: man.qa.centerTopDev } }
writeFileSync(join(OUT, 'man18-full-qa.json'), JSON.stringify(qa, null, 1))
console.log(checks.map(c => (c[1] ? 'PASS ' : 'FAIL ') + c[0]).join('\n')); console.log('allPass', qa.allPass, JSON.stringify(qa.numbers))