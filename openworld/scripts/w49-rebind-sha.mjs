import fs from 'node:fs'; import { createHash } from 'node:crypto'
import { attractionsHash } from './attraction-contract.mjs'
const stats=p=>{ const b=fs.readFileSync(p); return {bytes:b.length, sha256:createHash('sha256').update(b).digest('hex')} }
let tris=(p)=>{ return null }
const ad=JSON.parse(fs.readFileSync('world-src/panorama/attractions.json','utf8'))
const ids=['doumugong','bixiaci','tianjie','yuhuangding','tangmoya','wuyueduzun']
for(const id of ids){ const a=ad.attractions.find(x=>x.stationId===id); const mp='world-src/landmarks/'+id+'/manifest.json'; const m=JSON.parse(fs.readFileSync(mp,'utf8'));
  for(const t of ['lod0','lod1','hlod']){ const f='public/data/landmarks/'+id+'/'+t+'.glb'; if(!fs.existsSync(f)) continue; const st=stats(f); let tri=0; for(const l of [a.lods[t], m.lods[t]]){ if(!l) continue; if(l.bytes!==st.bytes||l.sha256Full!==st.sha256){ l.bytes=st.bytes; l.sha256=st.sha256.slice(0,16); l.sha256Full=st.sha256 } } }
  const cf='public/data/landmarks/'+id+'/collision.json'; const cs=stats(cf)
  for(const c of [a.collision, m.collision]){ if(c){ c.bytes=cs.bytes; c.sha256=cs.sha256.slice(0,16); c.sha256Full=cs.sha256 } }
  fs.writeFileSync(mp, JSON.stringify(m,null,2)+'\n')
}
const h=attractionsHash(ad.attractions); ad.attractionsHash=h; fs.writeFileSync('world-src/panorama/attractions.json', JSON.stringify(ad,null,2)+'\n')
for(const f of ['world.v3.json','world.v4.json']){ const p='public/data/'+f; const w=JSON.parse(fs.readFileSync(p,'utf8')); w.attractions=ad.attractions; w.attractionsHash=h; fs.writeFileSync(p, JSON.stringify(w,null,1)+'\n') }
console.log('attractionsHash',h)
