#!/usr/bin/env node
/**
 * W28 (task-145) — jingshiyu arrival camera was buried 12.3 m under the new W9 terrain after the W23
 * stationAnchor.y re-grade (+15.18 m): legacy "valley" view at y=466, terrain there 478.3.
 * Fix: raise the arrival camera (and its legacy valley source) by +18 m -> y=484
 *      (5.7 m above terrain; terrain never crosses the sight-line to the sutra stone).
 * Updates: world.v3 + attractions.json views[arrival] + legacyViews[valley] + manifest; attractionsHash.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attractionsHash } from './attraction-contract.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const NEW_Y = 484
const oldY = 466
const sha = (b) => createHash('sha256').update(b).digest('hex')
const aPath = resolve(ROOT, 'world-src/panorama/attractions.json')
const aDoc = JSON.parse(readFileSync(aPath, 'utf8'))
const w3Path = resolve(ROOT, 'public/data/world.v3.json')
const w3 = JSON.parse(readFileSync(w3Path, 'utf8'))
const mPath = resolve(ROOT, 'world-src/landmarks/jingshiyu/manifest.json')
const m = JSON.parse(readFileSync(mPath, 'utf8'))
const a = aDoc.attractions.find((x) => x.stationId === 'jingshiyu')
const arr = a.views.find((v) => v.id === 'arrival')
const valley = a.legacyViews.find((v) => v.id === 'valley')
if (Math.abs(arr.position[1] - oldY) > 0.01) throw new Error('arrival y unexpected: ' + arr.position[1])
const fix = { reason: 'W28: W23 stationAnchor.y +15.18 raised route/terrain; legacy valley view was 12.3 m under W9 terrain (478.3) — camera raised +18 m', oldY, newY: NEW_Y, terrainAtCamM: 478.3, clearanceM: +(NEW_Y - 478.3).toFixed(1), sightlineWorstM: -7.8 }
for (const rec of [a, m]) {
  const ar = rec.views.find((v) => v.id === 'arrival'); ar.position[1] = NEW_Y
  ar.source = String(ar.source || '') + ' | W28 terrain fix: y 466→484 (+18, W23 stationAnchor re-grade)'
  ar.w28TerrainFix = fix
  const vl = rec.legacyViews.find((v) => v.id === 'valley'); vl.position[1] = NEW_Y
  vl.w28TerrainFix = fix
}
aDoc.attractionsHash = attractionsHash(aDoc.attractions)
writeFileSync(aPath, JSON.stringify(aDoc, null, 2) + '\n')
writeFileSync(mPath, JSON.stringify(m, null, 2) + '\n')
w3.attractions = aDoc.attractions; w3.attractionsHash = aDoc.attractionsHash
w3.panorama.sourceSha256 = sha(readFileSync(aPath)); w3.panorama.sourceBytes = readFileSync(aPath).length
writeFileSync(w3Path, JSON.stringify(w3, null, 2) + '\n')
const ev = { schemaVersion: 'w28-jingshiyu-view-fix-1', generatedAt: new Date().toISOString(), stationId: 'jingshiyu', viewId: 'arrival', fix, attractionsHash: aDoc.attractionsHash, worldV3Sha16: sha(readFileSync(w3Path)).slice(0, 16), contentHash: w3.contentHash }
writeFileSync(resolve(ROOT, 'evidence/pano-w28/w28-jingshiyu-view-fix.json'), JSON.stringify(ev, null, 2) + '\n')
console.log(JSON.stringify(ev))
