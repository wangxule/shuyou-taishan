/** apply-w33-slope-data.mjs — W33 window step a: write the W33 y patch into full-profile (single-writer window only). */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const P = join(ROOT, 'public/data/generated/full-profile.json')
const patch = JSON.parse(readFileSync(join(ROOT, 'world-src/spatial/patches/w33-slope.json'), 'utf8'))
const before = readFileSync(P); const shaBefore = sha(before); const prof = JSON.parse(before.toString('utf8'))
if (shaBefore !== patch.profileShaInFull) throw new Error('profile sha != w33 patch profileShaInFull (' + shaBefore.slice(0, 16) + ')')
for (const r of patch.rows) { if (Math.abs(prof.arrays.s[r.i] - r.s) > 1e-12) throw new Error('row s mismatch ' + r.i); prof.arrays.y[r.i] = r.yTo }
const out = JSON.stringify(prof, null, 2) + '\n'; writeFileSync(P, out)
const after = readFileSync(P); const shaAfter = sha(after)
const ev = { schemaVersion: 'w33-slope-apply-1', task: 'task-150', appliedAt: new Date().toISOString(), beforeSha256: shaBefore, beforeSha16: shaBefore.slice(0, 16), afterSha256: shaAfter, afterSha16: shaAfter.slice(0, 16), beforeBytes: before.length, afterBytes: after.length, rowsApplied: patch.rows.length, rangeS: patch.rangeS, note: 'W33 window step a: arrays.y[i]=yTo for i=667..1653 (incl 2 guard rows); all other arrays untouched.' }
writeFileSync(join(ROOT, 'evidence/pano-w33/w33-slope-apply.json'), JSON.stringify(ev, null, 2) + '\n')
console.log(JSON.stringify(ev))
