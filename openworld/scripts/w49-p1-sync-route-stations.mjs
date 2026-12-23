// W49 P1: sync route-stations.snapshot.worldV2 (sha256 + contentHash) from current world.v2.json
import fs from 'node:fs'; import { createHash } from 'node:crypto'
const p='world-src/route-stations.json'; const rs=JSON.parse(fs.readFileSync(p,'utf8')); const buf=fs.readFileSync('public/data/world.v2.json'); const w=JSON.parse(buf.toString())
const h=createHash('sha256').update(buf).digest('hex')
rs.snapshot.worldV2={...rs.snapshot.worldV2, sha256:h, contentHash:w.contentHash, generatedAt:new Date().toISOString()}
fs.writeFileSync(p, JSON.stringify(rs,null,2)+'\n')
console.log('[sync route-stations]', w.contentHash, h.slice(0,16), createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0,16))