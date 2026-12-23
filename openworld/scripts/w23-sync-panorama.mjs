/** W23 panorama bindings: attractions.json (new anchors + inputs), landmark-inventory stationSourceSha, world.v3.panorama sha fields. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..'); const DATA=join(ROOT,'public','data')
const sha=(b)=>createHash('sha256').update(b).digest('hex')
const w3=JSON.parse(readFileSync(join(DATA,'world.v3.json'),'utf8'))
const prod=(rel)=>readFileSync(join(ROOT,rel))
const stat=(rel)=>prod(rel).length
// 1) inventory canonical stationSourceSha
const invP=join(ROOT,'world-src','panorama','landmark-inventory.json'); const inv=JSON.parse(readFileSync(invP,'utf8'))
const stBuf=prod('world-src/route-stations.json')
inv.canonical.stationSourceSha256=sha(stBuf); writeFileSync(invP, JSON.stringify(inv,null,2)+'\n')
const invBuf=readFileSync(invP)
// 2) attractions.json
const ap=join(ROOT,'world-src','panorama','attractions.json'); const a=JSON.parse(readFileSync(ap,'utf8'))
a.attractions=w3.attractions; a.attractionsHash=w3.attractionsHash
const setIn=(k,rel,extra={})=>{ const b=prod(rel); a.inputs[k]={...a.inputs[k], ...extra, sha256:sha(b), bytes:b.length} }
setIn('stationSource','world-src/route-stations.json'); setIn('fullProfile','public/data/generated/full-profile.json'); setIn('world','public/data/world.v2.json',{contentHash:JSON.parse(prod('public/data/world.v2.json')).contentHash}); setIn('navigationManifest','public/data/generated/nav/manifest.json'); setIn('inventory','world-src/panorama/landmark-inventory.json')
writeFileSync(ap, JSON.stringify(a,null,2)+'\n'); const aBuf=readFileSync(ap)
// 3) world.v3.panorama bindings
const p=w3.panorama; p.sourceSha256=sha(aBuf); p.sourceBytes=aBuf.length; p.stationSourceSha256=sha(stBuf); p.stationSourceBytes=stBuf.length; p.inventorySha256=sha(invBuf)
writeFileSync(join(DATA,'world.v3.json'), JSON.stringify(w3,null,2)+'\n')
console.log('W23 panorama sync: attractions',aBuf.length,sha(aBuf).slice(0,16),'stations',stBuf.length,sha(stBuf).slice(0,16),'inventory',invBuf.length,sha(invBuf).slice(0,16))
