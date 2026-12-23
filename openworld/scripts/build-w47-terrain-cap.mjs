#!/usr/bin/env node
// W47 terrain cap: lower terrain-high grid vertices near the route corridor at the jingshiyu approach
// (s 3600..3760) so the coarse terrain surface no longer forms an overhead slab above the path at s3656.7.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const A = readJson(path.join(DATA, 'generated/full-profile.json')).arrays
const axis = new ProfileIndex(A)
const L = readJson(path.join(DATA, 'landscape/landscape.json'))
const corners = L.terrain.cornersXZ
const p = path.join(DATA, 'landscape/terrain-high.json')
const t = readJson(p)
const BK = path.join(ROOT, '.tmp/pano-w47/backup-terrain-high.json'); if (!fs.existsSync(BK)) fs.copyFileSync(p, BK)
const S0 = 3600, S1 = 3760, R = 45, DROP = 1.15
function cornerXZ(u, v) { const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v; return [corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11, corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11] }
const report = { schemaVersion: 'pano-w47-terrain-cap-1', write: WRITE, sRange: [S0, S1], radiusM: R, dropM: DROP, main: { changed: 0, maxDrop: 0 }, zones: {} }
for (let j = 0; j < t.rows; j++) for (let i = 0; i < t.cols; i++) { const k = j * t.cols + i; const [x, z] = cornerXZ(t.us[i], t.vs[j]); const nn = axis.nearest(x, z); if (nn.s < S0 || nn.s > S1 || nn.d > R) continue; const lim = A.y[nn.i] - DROP; if (t.heights[k] > lim) { report.main.maxDrop = Math.max(report.main.maxDrop, t.heights[k] - lim); t.heights[k] = +lim.toFixed(3); report.main.changed++ } }
for (const zn of t.zones || []) { const r = { changed: 0, maxDrop: 0 }; for (let j = 0; j < zn.rows; j++) for (let i = 0; i < zn.cols; i++) { const k = j * zn.cols + i; const x = zn.x0 + i * zn.stepM, z = zn.z0 + j * zn.stepM; const nn = axis.nearest(x, z); if (nn.s < S0 || nn.s > S1 || nn.d > R) continue; const lim = A.y[nn.i] - DROP; if (zn.heights[k] > lim) { r.maxDrop = Math.max(r.maxDrop, zn.heights[k] - lim); zn.heights[k] = +lim.toFixed(3); r.changed++ } } report.zones[zn.id] = r }
if (WRITE) fs.writeFileSync(p, JSON.stringify(t))
fs.writeFileSync(path.join(ROOT, 'evidence/pano-w47/terrain-cap.json'), JSON.stringify(report, null, 2) + '\n')
console.log('[w47-terrain-cap]', JSON.stringify(report))

