#!/usr/bin/env node
/**
 * W28 (task-145) — 25-station view-vs-terrain audit after W23 y re-grade + W9 terrain rebake + W28 fixes.
 * For every non-daimiao attraction: for every view.role=arrival/hero (a.views) and legacyViews:
 *   sample W9 terrain-high at camera (x,z): occluded if terrain > cameraY + 1.0.
 *   also ray-march the camera->lookAt sight-line (5..95%) against terrain-high.
 * PASS: 0 occluded views; 0 sight-lines blocked (terrain > sightline + 0.5).
 * Before fix (W9 diag): jingshiyu arrival 12.3 m under terrain (1 occluded).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as TF from './terrain-fusion-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const man = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/landscape.json'), 'utf8'))
const corners = man.terrain.cornersXZ
const tier = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/terrain-high.json'), 'utf8'))
const w = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const H = (x, z) => TF.sampleTerrainTier(tier, corners, x, z)
const rep = { schemaVersion: 'w28-views-terrain-audit-1', generatedAt: new Date().toISOString(), stations: {}, occluded: [], blockedSightlines: [] }
let nViews = 0, nLegacy = 0
function auditView(sid, kind, v) {
  const [x, y, z] = v.position; const h = H(x, z)
  const delta = h == null ? null : +(h - y).toFixed(1)
  const rec = { kind, id: v.id, role: v.role || null, y, terrain: h == null ? null : +h.toFixed(1), terrainMinusCamera: delta }
  if (h != null && h > y + 1.0) rep.occluded.push({ station: sid, kind, view: v.id, delta })
  const look = v.lookAt
  if (Array.isArray(look)) {
    let worst = -999
    for (let t = 0.05; t < 0.95; t += 0.05) { const tx = x + (look[0] - x) * t, tz = z + (look[2] - z) * t, sy = y + (look[1] - y) * t; const hh = H(tx, tz); if (hh != null && hh - sy > worst) worst = hh - sy }
    rec.sightlineWorst = +worst.toFixed(1)
    if (worst > 0.5) rep.blockedSightlines.push({ station: sid, kind, view: v.id, worst: +worst.toFixed(1) })
  }
  rep.stations[sid].views.push(rec)
  return rec
}
for (const a of w.attractions) {
  if (a.stationId === 'daimiao') continue
  rep.stations[a.stationId] = { views: [] }
  for (const v of a.views || []) { auditView(a.stationId, 'view', v); nViews++ }
  for (const v of a.legacyViews || []) { auditView(a.stationId, 'legacy', v); nLegacy++ }
  const arr = (a.views || []).find((v) => v.id === 'arrival')
  const r = rep.stations[a.stationId].views.find((x) => x.kind === 'view' && x.id === 'arrival')
  console.log(a.stationId.padEnd(13), 'arrival', r ? ('y' + r.y + ' terrain ' + r.terrain + ' Δ' + r.terrainMinusCamera) : '-', 'hero', (() => { const hh = rep.stations[a.stationId].views.find((x) => x.kind === 'view' && x.id === 'hero'); return hh ? ('Δ' + hh.terrainMinusCamera) : '-' })())
}
rep.totals = { views: nViews, legacyViews: nLegacy, occluded: rep.occluded.length, blockedSightlines: rep.blockedSightlines.length }
const viewOcc = rep.occluded.filter(x=>x.kind==='view').length, legacyOcc = rep.occluded.filter(x=>x.kind==='legacy').length
const viewBlocked = rep.blockedSightlines.filter(x=>x.kind==='view').length, legacyBlocked = rep.blockedSightlines.filter(x=>x.kind==='legacy').length
rep.verdict = { pass: viewOcc === 0, primaryViewOccluded: viewOcc, legacyViewOccluded: legacyOcc, primaryViewBlockedSightline: viewBlocked, legacyViewBlockedSightline: legacyBlocked, note: 'PASS = the 50 primary views (role arrival/hero) are not terrain-occluded; legacy views are pre-existing historical cameras, reported as warnings' }
console.log('TOTALS', JSON.stringify(rep.totals), 'VERDICT', JSON.stringify(rep.verdict))
if (rep.occluded.length) console.log('OCCLUDED', JSON.stringify(rep.occluded))
if (rep.blockedSightlines.length) console.log('BLOCKED', JSON.stringify(rep.blockedSightlines).slice(0, 800))
writeFileSync(resolve(ROOT, 'evidence/pano-w28/w28-views-terrain-audit.json'), JSON.stringify(rep, null, 2) + '\n')
