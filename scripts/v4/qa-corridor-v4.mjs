/** M12-B QA: verify v4 corridor hero GLB + manifest + v3 profile invariants (read-only). */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v4/corridor')
const man = JSON.parse(readFileSync(join(OUT, 'corridor-v4-manifest.json'), 'utf8'))
const profile = JSON.parse(readFileSync(join(ROOT, 'public/v3/corridor/profile.json'), 'utf8'))
const A = profile.arrays
function readGlb(file) {
  const b = readFileSync(join(OUT, file)); const magic = b.toString('ascii', 0, 4); const ver = b.readUInt32LE(4); const len = b.readUInt32LE(8)
  const jlen = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + jlen)); return { magic, ver, len, fileBytes: b.length, j }
}
const glb = readGlb('yudao-man18-start-60m-v4.glb')
const pav = readGlb('yudao-paving-12m-v4.glb')
let stepSet = new Set(); for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) stepSet.add(A.zoneIdx[i] + ':' + A.stepIdx[i])
const sliceStep = new Set(); for (let i = 0; i < A.s.length; i++) if (A.s[i] >= man.hero.sFrom && A.s[i] <= man.hero.sTo && A.stepIdx[i] >= 0 && A.stepIdx[i] < 108) sliceStep.add(A.stepIdx[i])
const prims = glb.j.meshes[0].primitives
const acc = glb.j.accessors
const vAcc = prims.reduce((s, p) => s + acc[p.attributes.POSITION].count, 0)
const iAcc = prims.reduce((s, p) => s + acc[p.indices].count, 0)
const checks = [
  ['glb magic glTF v2', glb.magic === 'glTF' && glb.ver === 2],
  ['hero verts == manifest', vAcc === man.counts.totalVerts],
  ['hero tris == manifest', iAcc / 3 === man.counts.totalTris],
  ['hero primitives == 4 (stairs, rubble, cap, rail)', prims.length === 4],
  ['hero materials == 5 (stair, rubble, cap, paving spec, metal)', glb.j.materials.length === 5],
  ['hero has normal + albedo textures', glb.j.materials[0].normalTexture !== undefined && glb.j.materials[0].pbrMetallicRoughness.baseColorTexture !== undefined],
  ['profile step count 1633 unchanged', stepSet.size === 1633 && man.qa.profileStepsTotal === 1633],
  ['slice step count 108 (0..107)', sliceStep.size === 108 && Math.min(...sliceStep) === 0 && Math.max(...sliceStep) === 107],
  ['center top dev within ±0.04 m of v3 profile', man.qa.centerTopDev.minM >= -0.04 && man.qa.centerTopDev.maxM <= 0.04],
  ['paving sample verts 525 / tris 960', pav.j.accessors[pav.j.meshes[0].primitives[0].attributes.POSITION].count === 525 && pav.j.accessors[pav.j.meshes[0].primitives[0].indices].count / 3 === 960],
  ['paving material = v4_paving_slab', pav.j.materials[0].name === 'v4_paving_slab'],
]
const qa = { schemaVersion: 'm12-corridor-v4-qa-1', generatedAt: new Date().toISOString(), checks: checks.map(([n, ok]) => ({ check: n, ok })), allPass: checks.every(c => c[1]), numbers: { heroVerts: vAcc, heroTris: iAcc / 3, glbBytes: glb.fileBytes, heroBounds: prims.map(p => ({ min: acc[p.attributes.POSITION].min, max: acc[p.attributes.POSITION].max })), profileSteps: stepSet.size, sliceSteps: sliceStep.size } }
writeFileSync(join(OUT, 'corridor-v4-qa.json'), JSON.stringify(qa, null, 1))
console.log(JSON.stringify(qa.checks.map(c => (c.ok ? 'PASS ' : 'FAIL ') + c.check), null, 0)); console.log('allPass', qa.allPass, qa.numbers.heroVerts, qa.numbers.heroTris, qa.numbers.glbBytes)