import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { attractionsHash } from './attraction-contract.mjs';
const id='shengxianfang'; const buf=fs.readFileSync('public/data/landmarks/'+id+'/collision.json'); const h=createHash('sha256').update(buf).digest('hex');
const ad=JSON.parse(fs.readFileSync('world-src/panorama/attractions.json','utf8')); const a=ad.attractions.find(x=>x.stationId===id); a.collision.bytes=buf.length; a.collision.sha256=h.slice(0,16); a.collision.sha256Full=h;
const mp='world-src/landmarks/'+id+'/manifest.json'; const m=JSON.parse(fs.readFileSync(mp,'utf8')); m.collision.bytes=buf.length; m.collision.sha256=h.slice(0,16); m.collision.sha256Full=h; fs.writeFileSync(mp, JSON.stringify(m,null,2)+'\n');
ad.attractionsHash=attractionsHash(ad.attractions); fs.writeFileSync('world-src/panorama/attractions.json', JSON.stringify(ad,null,2)+'\n');
for(const f of ['world.v3.json','world.v4.json']){ const p='public/data/'+f; const w=JSON.parse(fs.readFileSync(p,'utf8')); w.attractions=ad.attractions; w.attractionsHash=ad.attractionsHash; fs.writeFileSync(p, JSON.stringify(w,null,1)+'\n') }
console.log('collision sha', h.slice(0,16), 'attrHash', ad.attractionsHash);
