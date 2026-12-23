/** W28: after 25-site ground/shell rebake -> copy collision/collisionSummary/budget from manifests into attractions (preserve W23 anchors/nav), update attractionsHash + world.v3 + panorama binding. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attractionsHash, validateAttractions } from './attraction-contract.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const w3 = JSON.parse(readFileSync(join(DATA, 'world.v3.json'), 'utf8'))
const ap = join(ROOT, 'world-src', 'panorama', 'attractions.json')
const a = JSON.parse(readFileSync(ap, 'utf8'))
const ids = a.attractions.map((x) => x.stationId).filter((x) => x !== 'daimiao')
for (const id of ids) {
  const m = JSON.parse(readFileSync(join(ROOT, 'world-src', 'landmarks', id, 'manifest.json'), 'utf8'))
  const at = a.attractions.find((x) => x.stationId === id)
  at.collision = m.collision
  at.collisionSummary = m.collisionSummary
  at.budget = m.budget
}
a.attractionsHash = attractionsHash(a.attractions)
const w3n = { ...w3, attractions: a.attractions, attractionsHash: a.attractionsHash }
// in-memory validation of the merged attraction table
const stationsDoc = JSON.parse(readFileSync(join(ROOT, 'world-src', 'route-stations.json'), 'utf8'))
const gameplay = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'd-mainline.content.json'), 'utf8'))
const v = await validateAttractions(structuredClone(w3n), stationsDoc, { dataDir: DATA, gameplay, checkAssetFiles: true })
console.log('validateAttractions errors', v.errors.length, v.errors.slice(0, 5))
if (v.errors.length) process.exit(1)

writeFileSync(ap, JSON.stringify(a, null, 2) + '\n')
const aBuf = readFileSync(ap)
const p = w3n.panorama
p.sourceSha256 = sha(aBuf); p.sourceBytes = aBuf.length
writeFileSync(join(DATA, 'world.v3.json'), JSON.stringify(w3n, null, 2) + '\n')
console.log('W28 sync: collisions updated', ids.length, '| attractionsHash', a.attractionsHash, '| attractions sha16', sha(aBuf).slice(0, 16), '| world.v3 sha16', sha(readFileSync(join(DATA, 'world.v3.json'))).slice(0, 16), '| contentHash', w3n.contentHash)
