#!/usr/bin/env node
/** One-command revert to the frozen 25-hint fitted state (shibapan 1249/r120; nantianmen r67; no chain; shengxianfang excluded).
 *  Copies the snapshot in ./state-25hint/ back to scripts/v2/build-world-assets.mjs and public/v2/world/*.
 *  Usage: node scripts/v2/world-assets/restore-25hint.mjs   (then reload the page; no rebuild needed) */
import { copyFileSync, readFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..', '..')
const snap = join(here, 'state-25hint')
const pairs = [
  ['build-world-assets.mjs', 'scripts/v2/build-world-assets.mjs'],
  ['terrain-anchors.json', 'public/v2/world/terrain-anchors.json'],
  ['manifest.json', 'public/v2/world/manifest.json'],
  ['trail.json', 'public/v2/world/trail.json'],
  ['trail.glb', 'public/v2/world/trail.glb'],
  ['qa-report.json', 'public/v2/world/qa-report.json'],
  ['manifest.pilot.json', 'public/v2/world/manifest.pilot.json'],
]
for (const [src, dst] of pairs) copyFileSync(join(snap, src), join(root, dst))
const ta = JSON.parse(readFileSync(join(root, 'public/v2/world/terrain-anchors.json'), 'utf8'))
console.log('restored 25-hint fitted state: anchors=' + ta.anchors.length + ', excluded=' + JSON.stringify(ta.excluded) + ', shibapan=' + JSON.stringify(ta.anchors.find((a) => a.id === 'shibapan')))