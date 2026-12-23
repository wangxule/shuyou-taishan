/** apply-w33-slope-visual.mjs — apply staged W33 slope visuals to the live world (W31 window only).
 *  Preconditions: w33-slope.json has been applied to full-profile (y==yTo) AND build-w33-slope-visual.mjs rerun with new profile sha.
 *  --apply : copy GLBs+manifest to public/data/generated/full-visual-w33/, replace layers.visual for full-003..008, update cell/world hashes & sources.
 *  default : dry-run prints diff summary without writing.
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const APPLY = process.argv.includes('--apply')
const rd = (x) => JSON.parse(readFileSync(join(ROOT, x), 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const STAGE = join(ROOT, 'world-src/spatial/patches/w33-slope-visual')
const profBuf = readFileSync(join(ROOT, 'public/data/generated/full-profile.json')); const profSha = sha256(profBuf); const prof = JSON.parse(profBuf.toString('utf8')); const A = prof.arrays
const patch = rd('world-src/spatial/patches/w33-slope.json')
const vman = JSON.parse(readFileSync(join(STAGE, 'w33-slope-visual-manifest.json'), 'utf8'))
const vp = JSON.parse(readFileSync(join(STAGE, 'w33-slope-visual-patch.json'), 'utf8'))
for (const r of patch.rows) if (Math.abs(A.y[r.i] - r.yTo) > 1e-9) throw new Error('w33-slope data patch not applied to full-profile yet (row ' + r.i + ') — apply in W31 window first')
if (vman.sourceProfile.sha256 !== profSha) throw new Error('w33 slope visual manifest is stale for current profile sha ' + profSha.slice(0, 16) + ' — rerun scripts/build-w33-slope-visual.mjs after W31 applies the data patch')
const w2 = rd('public/data/world.v2.json'); const w3 = rd('public/data/world.v3.json'); const full = w2.routes.find((r) => r.id === 'full')
const before = { worldV2Sha16: sha16(readFileSync(join(ROOT, 'public/data/world.v2.json'))), contentHash: w2.contentHash, w3Sha16: sha16(readFileSync(join(ROOT, 'public/data/world.v3.json'))) }
const manifestBytes = readFileSync(join(STAGE, 'w33-slope-visual-manifest.json')); const visManifestUrl = 'generated/full-visual-w33/w33-slope-visual-manifest.json'
const outCells = []
for (let i = 0; i < vp.cells.length; i++) { const c = vp.cells[i]; const cell = full.cells.find((x) => x.id === c.id); if (!cell) throw new Error('cell missing ' + c.id); const rec = { ...c.record }; rec.sFrom = A.s[c.rowFrom]; rec.sTo = A.s[c.rowTo]; rec.url = 'generated/full-visual-w33/' + c.id.replace('full-', 'full-') + '.glb'; rec.url = c.record.url; const layer = { format: 'glb', bytes: rec.bytes, records: [rec], triangles: rec.triangles, artSet: rec.artSet, materials: rec.materials, steps: 0, provenance: { schemaVersion: 'w33-slope-visual-1', generator: 'scripts/build-w33-slope-visual.mjs', mode: 'w33-slope-daizong-guandi: banded deck + 4.2m 拦水条石 + kerb + 16m 望柱 + low rail (no stair)', source: 'generated/full-profile.json', sourceSha256: profSha, cellId: c.id } }; cell.layers.visual = layer; cell.stats = cell.stats || {}; cell.stats.visualBytes = rec.bytes; cell.stats.triangles = rec.triangles; cell.stats.w23Steps = 0; cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers))); outCells.push({ id: c.id, bytes: rec.bytes, triangles: rec.triangles, url: rec.url, sha256: rec.sha256 }) }
full.artSet = vp.fullArtSet
w2.w33SlopeVisual = { schemaVersion: 'w33-slope-visual-1', task: 'task-150', generatedAt: new Date().toISOString(), generator: 'scripts/build-w33-slope-visual.mjs', rangeS: vp.rangeS, artSet: vp.artSet, manifest: { url: visManifestUrl, sha256: sha16(manifestBytes), bytes: manifestBytes.length }, counts: { cells: vp.cells.length, triangles: vp.cells.reduce((a, c) => a + c.record.triangles, 0), bytes: vp.cells.reduce((a, c) => a + c.record.bytes, 0) }, design: { cleatStepM: 4.2, cleatRaisedM: 0.045, kerbRaiseM: 0.13, postStepM: 16, railTopM: 0.7, noStair: true } }
const srcId = 'w33-slope-visual-manifest'; w2.sources = (w2.sources || []).filter((s) => s.id !== srcId); w2.sources.push({ id: srcId, path: 'public/data/generated/full-visual-w33/w33-slope-visual-manifest.json', role: 'w33-slope-daizong-guandi visual manifest', license: 'MIT-project-original', confidence: 'designed', bytes: manifestBytes.length, sha256: sha16(manifestBytes) }); if (!full.sourceIds.includes(srcId)) full.sourceIds.push(srcId)
w2.contentHash = sha16(Buffer.from(JSON.stringify(w2.routes)))
// mirror w2 top-level into w3 (keep v3-only keys)
for (const k of Object.keys(w2)) { if (k === 'schemaVersion') continue; w3[k] = w2[k] } w3.schemaVersion = 'world.v3'
const after = { contentHash: w2.contentHash, worldV2Sha16: sha16(Buffer.from(JSON.stringify(w2, null, 2) + '\n')), worldV3Sha16: sha16(Buffer.from(JSON.stringify(w3, null, 2) + '\n')) }
if (!APPLY) { console.log('DRY-RUN W33 visual apply'); console.log(JSON.stringify({ before, after, cells: outCells, fullArtSet: full.artSet }, null, 1).slice(0, 2000)); process.exit(0) }
const dst = join(ROOT, 'public/data/generated/full-visual-w33'); mkdirSync(dst, { recursive: true }); for (const c of vp.cells) { copyFileSync(join(STAGE, c.record.url.split('/').pop()), join(dst, c.record.url.split('/').pop())) } copyFileSync(join(STAGE, 'w33-slope-visual-manifest.json'), join(dst, 'w33-slope-visual-manifest.json')); copyFileSync(join(STAGE, 'w33-slope-visual-patch.json'), join(dst, 'w33-slope-visual-patch.json'))
writeFileSync(join(ROOT, 'public/data/world.v2.json'), JSON.stringify(w2, null, 2) + '\n'); writeFileSync(join(ROOT, 'public/data/world.v3.json'), JSON.stringify(w3, null, 2) + '\n')
writeFileSync(join(ROOT, 'evidence/pano-w33/w33-visual-apply.json'), JSON.stringify({ schemaVersion: 'w33-visual-apply-1', generatedAt: new Date().toISOString(), apply: true, before, after, fullArtSet: full.artSet, cells: outCells, profileSha256: profSha, note: 'W33 visual applied after W31 data patch + full-chain rebake; w33-slope data patch rows=' + patch.rows.length }, null, 2) + '\n')
console.log('W33 visual APPLIED', JSON.stringify({ before, after, cells: outCells }))
