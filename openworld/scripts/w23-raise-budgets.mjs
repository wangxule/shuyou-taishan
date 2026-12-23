import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const ROOT='D:/project/opensource/shuyou-taishan/openworld'; const D=ROOT+'/public/data'
const sha=b=>createHash('sha256').update(b).digest('hex'); const sh16=b=>sha(b).slice(0,16)
const w2=JSON.parse(readFileSync(D+'/world.v2.json','utf8')); const w3=JSON.parse(readFileSync(D+'/world.v3.json','utf8'))
const f=w2.routes.find(r=>r.id==='full'); const before={...f.streaming.budgets}
f.streaming.budgets={maxVisualBytes:134217728,maxTotalBytes:201326592}
w2.contentHash=sh16(Buffer.from(JSON.stringify(w2.routes))); w3.routes=w2.routes; w3.contentHash=w2.contentHash
writeFileSync(D+'/world.v2.json', JSON.stringify(w2,null,2)+'\n'); writeFileSync(D+'/world.v3.json', JSON.stringify(w3,null,2)+'\n')
const newSha=sha(readFileSync(D+'/world.v2.json'))
const rsp=ROOT+'/world-src/route-stations.json'; const rs=JSON.parse(readFileSync(rsp,'utf8')); rs.snapshot.worldV2.sha256=newSha; rs.snapshot.worldV2.contentHash=w2.contentHash; rs.generatedAt=new Date().toISOString(); rs.w23.budgetRaise={before,after:f.streaming.budgets,note:'W23: full visual 64→128 MiB / total 96→192 MiB (W23 40-chunk man18 arc + trims = 208 MB total; near-十八盘 lookahead exceeded 64 MiB visual budget — e2e saw budgetSkips 7).'}; writeFileSync(rsp, JSON.stringify(rs,null,2)+'\n')
const ip=ROOT+'/world-src/panorama/landmark-inventory.json'; const inv=JSON.parse(readFileSync(ip,'utf8')); inv.canonical.stationSourceSha256=sha(readFileSync(rsp)); writeFileSync(ip, JSON.stringify(inv,null,2)+'\n')
console.log('budgets', JSON.stringify(before),'->',JSON.stringify(f.streaming.budgets),'contentHash',w2.contentHash,'v2sha',newSha.slice(0,16))
