#!/usr/bin/env node
/**
 * W28 (task-145) follow-up — move the two "suspended" landmarks (wangrensong, wuyueduzun) up to the
 * W23 stationAnchor.y: translate their world-baked LOD0/LOD1/HLOD vertices + anchor/bounds/views by
 * delta = stationAnchor.y - anchor.y, update inventory anchors; then shell is re-cut on the shifted lod0.
 *
 * Before: stationAnchor.y lies OUTSIDE the model bounds (wangrensong gap 28.9 m, wuyueduzun 13.7 m)
 * -> ground terrace / route at new y, model left at old y (W23 y re-grade).
 * After:  anchor.y == stationAnchor.y, anchor-relative bounds/views unchanged (pure Y translation).
 * No x/z/yaw/s change. world.v2 untouched (contentHash unchanged). attractionsHash changes.
 *
 * Usage: node scripts/w28-shift-model-y.mjs [--write] [--id wangrensong] ...
 */
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { attractionsHash } from './attraction-contract.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const argv = process.argv.slice(2)
const idArgs = argv.filter((a, i) => i > 0 && argv[i - 1] === '--id')
const IO = new NodeIO()
try { IO.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* ignore */ }

const aPath = resolve(ROOT, 'world-src/panorama/attractions.json')
const aDoc = JSON.parse(readFileSync(aPath, 'utf8'))
const w3Path = resolve(ROOT, 'public/data/world.v3.json')
const w3 = JSON.parse(readFileSync(w3Path, 'utf8'))
const invPath = resolve(ROOT, 'world-src/panorama/landmark-inventory.json')
const inv = JSON.parse(readFileSync(invPath, 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')

let ids = idArgs.length ? idArgs : aDoc.attractions.filter((a) => a.stationId !== 'daimiao' && (a.stationAnchor.y < a.bounds.min[1] || a.stationAnchor.y > a.bounds.max[1])).map((a) => a.stationId)
console.log('shift targets:', ids.join(','))
if (!ids.length) process.exit(0)

const report = { schemaVersion: 'w28-model-y-shift-1', generatedAt: new Date().toISOString(), note: 'W23 stationAnchor.y re-grade: shift suspended landmark models (anchor/bounds/lod/views) up by delta', shifts: {} }

function shiftViews(views, delta) {
  for (const v of views ?? []) {
    if (Array.isArray(v.position)) v.position[1] = +(v.position[1] + delta).toFixed(4)
    if (Array.isArray(v.lookAt)) v.lookAt[1] = +(v.lookAt[1] + delta).toFixed(4)
    const sd = v.derivation?.stationDerivedEye
    if (sd) { if (typeof sd.y === 'number') sd.y = +(sd.y + delta).toFixed(4); if (Array.isArray(sd.lookAt)) sd.lookAt[1] = +(sd.lookAt[1] + delta).toFixed(4) }
  }
}
function shiftAnchorCopies(rec, delta) {
  if (rec.anchor) { rec.anchor.y = +(rec.anchor.y + delta).toFixed(4); if (typeof rec.anchor.elevationM === 'number') rec.anchor.elevationM = +(rec.anchor.elevationM + delta).toFixed(4) }
  if (rec.anchorDecision) {
    if (rec.anchorDecision.anchor) { rec.anchorDecision.anchor.y = +(rec.anchorDecision.anchor.y + delta).toFixed(4); if (typeof rec.anchorDecision.anchor.elevationM === 'number') rec.anchorDecision.anchor.elevationM = +(rec.anchorDecision.anchor.elevationM + delta).toFixed(4) }
    if (rec.anchorDecision.placementAnchor) rec.anchorDecision.placementAnchor.baseElevationM = +(rec.anchorDecision.placementAnchor.baseElevationM + delta).toFixed(4)
  }
  if (rec.anchorProvenance?.placementAnchor) rec.anchorProvenance.placementAnchor.baseElevationM = +(rec.anchorProvenance.placementAnchor.baseElevationM + delta).toFixed(4)
  if (rec.bounds) {
    rec.bounds.min[1] = +(rec.bounds.min[1] + delta).toFixed(4)
    rec.bounds.max[1] = +(rec.bounds.max[1] + delta).toFixed(4)
    rec.bounds.center[1] = +(rec.bounds.center[1] + delta).toFixed(4)
  }
  shiftViews(rec.views, delta); shiftViews(rec.legacyViews, delta)
}

for (const id of ids) {
  const mPath = resolve(ROOT, 'world-src/landmarks', id, 'manifest.json')
  const m = JSON.parse(readFileSync(mPath, 'utf8'))
  const a = aDoc.attractions.find((x) => x.stationId === id)
  const delta = +(a.stationAnchor.y - a.anchor.y).toFixed(5)
  if (!(Math.abs(delta) > 0.01)) { console.log(id, 'delta ~0, skip'); continue }
  const bdir = resolve(ROOT, '.tmp/pano-w28/backup-glb', id)
  mkdirSync(bdir, { recursive: true })
  const lodInfo = {}
  for (const k of ['lod0', 'lod1', 'hlod']) {
    const url = a.lods[k]?.url; if (!url) continue
    const p = resolve(ROOT, 'public/data', url)
    if (!existsSync(p)) { console.log('missing', p); continue }
    if (!existsSync(resolve(bdir, k + '.glb'))) copyFileSync(p, resolve(bdir, k + '.glb'))
    const doc = await IO.read(p)
    let nprim = 0
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); if (!pos) continue
      const arr = pos.getArray(); const out = new Float32Array(arr)
      for (let i = 1; i < out.length; i += 3) out[i] += delta
      pos.setArray(out); nprim++
    }
    // write via temp then replace (keep a copy of pre-shift already in backup)
    const tmp = p + '.w28tmp.glb'
    await IO.write(tmp, doc)
    const buf = readFileSync(tmp)
    if (WRITE) {
      // replace
      writeFileSync(p, buf)
      try { (await import('node:fs')).unlinkSync(tmp) } catch {}
    }
    lodInfo[k] = { bytes: buf.length, sha256: sha256(buf).slice(0, 16), sha256Full: sha256(buf), prims: nprim }
    for (const rec of [m, a]) if (rec.lods?.[k]) { rec.lods[k].bytes = buf.length; rec.lods[k].sha256 = lodInfo[k].sha256; rec.lods[k].sha256Full = lodInfo[k].sha256Full; rec.lods[k].source = String(rec.lods[k].source || '') + ' | W28 y+ ' + delta + ' (W23 stationAnchor re-grade)' }
    if (a.budget?.actual) { if (k === 'lod0') a.budget.actual.lod0Bytes = buf.length; if (k === 'lod1') a.budget.actual.lod1Bytes = buf.length; if (k === 'hlod') a.budget.actual.hlodBytes = buf.length }
  }
  for (const rec of [m, a]) shiftAnchorCopies(rec, delta)
  writeFileSync(mPath, JSON.stringify(m, null, 2) + '\n')
  const invL = (inv.landmarks ?? []).find((x) => x.stationId === id)
  if (invL) {
    if (invL.anchor) invL.anchor.baseElevationM = +(invL.anchor.baseElevationM + delta).toFixed(4)
    if (invL.placementAnchor) invL.placementAnchor.baseElevationM = +(invL.placementAnchor.baseElevationM + delta).toFixed(4)
    if (invL.lods?.lod0?.bboxWorld) {
      for (const k of ['min', 'max']) if (Array.isArray(invL.lods.lod0.bboxWorld[k])) invL.lods.lod0.bboxWorld[k][1] = +(invL.lods.lod0.bboxWorld[k][1] + delta).toFixed(4)
    }
    invL.w28ModelShift = { deltaY: delta, note: 'W23 stationAnchor.y re-grade: model anchor/bounds/lods shifted by W28' }
  }
  report.shifts[id] = { delta, oldAnchorY: a.stationAnchor.y - delta, newAnchorY: a.stationAnchor.y, newBoundsY: a.bounds.min[1] + '..' + a.bounds.max[1], lods: lodInfo }
  console.log(id.padEnd(12), 'delta', delta, 'anchor', (a.stationAnchor.y - delta).toFixed(2), '→', a.stationAnchor.y.toFixed(2), 'bounds', a.bounds.min[1].toFixed(1) + '..' + a.bounds.max[1].toFixed(1), JSON.stringify(lodInfo))
}

if (WRITE) {
  aDoc.attractionsHash = attractionsHash(aDoc.attractions)
  writeFileSync(aPath, JSON.stringify(aDoc, null, 2) + '\n')
  // world.v3: merge attractions + update panorama bindings to new attractions/inventory sha
  w3.attractions = aDoc.attractions; w3.attractionsHash = aDoc.attractionsHash
  const invBuf = Buffer.from(JSON.stringify(inv, null, 2) + '\n')
  writeFileSync(invPath, invBuf)
  if (w3.panorama) {
    w3.panorama.sourceSha256 = sha256(readFileSync(aPath)); w3.panorama.sourceBytes = readFileSync(aPath).length
    w3.panorama.inventorySha256 = sha256(invBuf)
  }
  writeFileSync(w3Path, JSON.stringify(w3, null, 2) + '\n')
  writeFileSync(resolve(ROOT, 'evidence/pano-w28/w28-model-y-shift.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('WROTE; attractionsHash', aDoc.attractionsHash, 'world.v3 sha', sha256(readFileSync(w3Path)).slice(0, 16), 'contentHash', w3.contentHash)
} else {
  console.log('DRY RUN (no --write)')
}
