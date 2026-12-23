import fs from 'node:fs'; import { createHash } from 'node:crypto'
const sha16=s=>createHash('sha256').update(s).digest('hex').slice(0,16)
const ad=JSON.parse(fs.readFileSync('world-src/panorama/attractions.json','utf8')); const map=new Map(); for(const a of ad.attractions) if(a.lods?.hlod?.url) map.set(a.lods.hlod.url,a.lods.hlod)
const w3=JSON.parse(fs.readFileSync('public/data/world.v3.json','utf8')); let changed=0
for(const r of w3.routes) for(const c of r.cells){ const hl=c.layers?.hlod; if(!hl?.records) continue; let dirty=false; for(const rec of hl.records){ if(!rec.url) continue; const l=map.get(rec.url); if(!l) continue; if(rec.sha256Full!==l.sha256Full||rec.triangles!==l.triangles||rec.bytes!==l.bytes){ rec.triangles=l.triangles; rec.bytes=l.bytes; rec.sha256=l.sha256; rec.sha256Full=l.sha256Full; dirty=true } } if(dirty){ hl.bytes=hl.records.reduce((s,x)=>s+(x.bytes||0),0); hl.triangles=hl.records.reduce((s,x)=>s+(x.triangles||0),0); c.stats={...(c.stats||{}), hlodBytes:hl.bytes, hlodTriangles:hl.triangles}; c.contentHash=sha16(JSON.stringify(c.layers)); changed++ } }
const ch=sha16(JSON.stringify(w3.routes)); w3.contentHash=ch; fs.writeFileSync('public/data/world.v3.json', JSON.stringify(w3,null,1)+'\n')
for(const f of ['world.v4.json','world.v2.json']){ const w=JSON.parse(fs.readFileSync('public/data/'+f,'utf8')); w.routes=JSON.parse(JSON.stringify(w3.routes)); w.contentHash=ch; if(f==='world.v4.json'||f==='world.v3.json'){} fs.writeFileSync('public/data/'+f, JSON.stringify(w,null,1)+'\n') }
console.log('hlod cells changed',changed,'new contentHash',ch)
