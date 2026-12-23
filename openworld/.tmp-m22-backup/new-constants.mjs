import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { navSourceProjection } from '../scripts/build-nav-graph.mjs'
const buf = readFileSync('public/data/world.v2.json')
const w = JSON.parse(buf.toString('utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const proj = navSourceProjection(w)
console.log(JSON.stringify({ contentHash: w.contentHash, sha256: sha256(buf), bytes: buf.length, projContentHash: proj.contentHash, projSha256: proj.sha256, projBytes: proj.bytes }, null, 1))
for (const id of ['full','street','stairs']) {
  const r = w.routes.find(x => x.id === id)
  const mb = readFileSync('public/data/' + r.navigation.manifest.url)
  const m = JSON.parse(mb.toString('utf8'))
  const blocks = r.cells.map(c => readFileSync('public/data/' + c.layers.navigation.records[0].url))
  console.log(id, 'manifestBytes', mb.length, 'manifestSha16', sha256(mb).slice(0,16), 'blocksBytes', blocks.reduce((a,b)=>a+b.length,0), 'blocksSha16', sha256(Buffer.concat(blocks)).slice(0,16))
}