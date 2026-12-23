#!/usr/bin/env node
/**
 * W28 (task-145) — 26-station model <-> ground <-> route alignment audit (after W23 y re-grade + W28 rebake/move).
 * For every attraction: anchor.y / stationAnchor.y / bounds y / is stationAnchor inside model bounds (no suspension),
 * shell triangle count, tree count, ground proxy count.
 * PASS: 26/26 stationAnchor inside model bounds; 25/25 non-daimiao ground terraces present; all 26 have shell > 0.
 * Usage: node scripts/audit-w28-26-align.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const w3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const report = { schemaVersion: 'w28-26-align-audit-1', generatedAt: new Date().toISOString(), stations: {}, verdict: {} }
let outside = 0, noShell = 0, noGround = 0
for (const a of w3.attractions) {
  const col = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landmarks', a.stationId, 'collision.json'), 'utf8'))
  const shellTris = col.proxies.filter((p) => /structure-trimesh/.test(p.kind)).reduce((s, p) => s + p.shape.indices.length, 0)
  const trees = col.proxies.filter((p) => /tree-trunk/.test(p.kind)).length
  const groundProxy = col.proxies.filter((p) => p.semantic === 'ground').length
  const inside = a.stationAnchor.y >= a.bounds.min[1] && a.stationAnchor.y <= a.bounds.max[1]
  const anchorInside = a.anchor.y >= a.bounds.min[1] && a.anchor.y <= a.bounds.max[1]
  if (!inside) outside++
  if (!(shellTris > 0)) noShell++
  if (!(groundProxy > 0)) noGround++
  report.stations[a.stationId] = { anchorY: +a.anchor.y.toFixed(2), stationAnchorY: +a.stationAnchor.y.toFixed(2), boundsY: [+a.bounds.min[1].toFixed(2), +a.bounds.max[1].toFixed(2)], stationAnchorInsideBounds: inside, anchorInsideBounds: anchorInside, anchorToStationGapY: +(a.stationAnchor.y - a.anchor.y).toFixed(2), shellTris, trees, groundProxies: groundProxy }
  console.log(a.stationId.padEnd(13), 'anchorY', a.anchor.y.toFixed(1).padStart(7), 'saY', a.stationAnchor.y.toFixed(1).padStart(7), 'bounds', (a.bounds.min[1].toFixed(1) + '..' + a.bounds.max[1].toFixed(1)).padStart(15), 'in', String(inside).padEnd(5), 'shell', String(shellTris).padStart(6), 'trees', String(trees).padStart(3), 'ground', groundProxy)
}
report.verdict = { count: w3.attractions.length, stationAnchorOutsideBounds: outside, zeroShell: noShell, zeroGroundProxy: noGround, pass: outside === 0 && noShell === 0 && noGround === 0 }
console.log('VERDICT', JSON.stringify(report.verdict))
writeFileSync(resolve(ROOT, 'evidence/pano-w28/w28-26-align-audit.json'), JSON.stringify(report, null, 2) + '\n')
