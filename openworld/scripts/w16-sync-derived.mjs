/**
 * w16-sync-derived.mjs — after W16 changed world.v2/v3 contentHash (0fec749e…), re-bind derived nav manifests.
 *
 * The B4 nav manifests hash the nav-source projection (world with route.navigation removed and
 * cell.layers.navigation null). W16 changed 17 full-cell visuals -> their cell.contentHash changed ->
 * the projection changed -> nav manifest sources.world (sha256/bytes/contentHash) must be refreshed.
 * Also updates route.navigation.manifest.sha256/bytes and world contentHash (v2 + v3 mirror).
 * Does NOT change nav nodes/edges/portals or collision.
 * Usage: node scripts/w16-sync-derived.mjs [--check]   (without --check writes; default write)
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { navSourceProjection } from './build-nav-graph.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const CHECK = process.argv.includes('--check')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const worldPath = join(DATA, 'world.v2.json'), worldV3Path = join(DATA, 'world.v3.json')
const w = JSON.parse(readFileSync(worldPath, 'utf8')); const w3 = JSON.parse(readFileSync(worldV3Path, 'utf8'))
const proj = navSourceProjection(w)
let changed = 0, total = 0
for (const route of w.routes) {
  if (!route.navigation?.manifest?.url) continue
  total++
  const mp = join(DATA, route.navigation.manifest.url)
  const buf = readFileSync(mp); const m = JSON.parse(buf.toString('utf8'))
  const sw = m.sources?.world || {}
  const ok = sw.sha256 === proj.sha256 && sw.bytes === proj.bytes && sw.contentHash === proj.contentHash
  if (CHECK) { console.log(route.id, 'manifest sources.world', ok ? 'OK' : 'STALE', '-> projection', proj.contentHash); continue }
  if (!ok) {
    m.sources.world = { ...sw, path: sw.path || 'public/data/world.v2.json', sha256: proj.sha256, bytes: proj.bytes, contentHash: proj.contentHash, sourceProjection: 'nav-source-v1' }
    const next = JSON.stringify(m, null, 2) + '\n'
    writeFileSync(mp, next)
    route.navigation.manifest = { ...route.navigation.manifest, bytes: Buffer.byteLength(next), sha256: sha16(Buffer.from(next)) }
    changed++; console.log(route.id, 'nav manifest re-bound:', next.length, 'B', sha16(Buffer.from(next)))
  }
}
if (CHECK) { if (changed) process.exit(1); process.exit(0) }
w.contentHash = sha16(Buffer.from(JSON.stringify(w.routes)))
w3.routes = w.routes; w3.contentHash = w.contentHash
writeFileSync(worldPath, JSON.stringify(w, null, 2) + '\n')
writeFileSync(worldV3Path, JSON.stringify(w3, null, 2) + '\n')
console.log('w16-sync-derived: nav manifests changed', changed + '/' + total, '; world contentHash', w.contentHash)
