
import { readFileSync, existsSync, statSync } from 'node:fs';
const W='D:/project/opensource/shuyou-taishan';
let fail=0;
for (const id of ['huimaling','zhongtianmen','kuaihuosanli']) {
  const l = JSON.parse(readFileSync(W+'/public/v2/layout/'+id+'.json','utf8'));
  const g = W+'/public/'+l.glb;
  const ok = (c,m)=>{ if(!c){fail++;console.log('FAIL',id,m)} };
  ok(existsSync(g),'glb exists');
  ok(l.units==='m','units');
  ok(l.name && !/M1|v2|样板/.test(l.name),'name clean');
  ok(Array.isArray(l.cameras)&&l.cameras.length>=2&&l.cameras.length<=5,'cam count '+l.cameras.length);
  ok(l.cameras.some(c=>c.id===l.defaultCamera),'defaultCamera exists');
  for(const c of l.cameras){
    ok(c.position.length===3&&c.target.length===3,'camera vectors');
    ok(c.position[1]>=c.target[1], 'camera '+c.id+' not below target '+c.position[1]+' vs '+c.target[1]);
  }
  for(const r of (l.references||[])) ok(existsSync(W+'/public/'+r.file)||existsSync(W+'/'+r.file),'ref exists '+r.file);
  ok(l.stats.triangles>25000,'tris');
  ok(l.stats.bytes===statSync(g).size,'bytes match');
  console.log(id, 'cameras', l.cameras.length, 'tris', l.stats.triangles, 'bytes', l.stats.bytes, 'refs', l.references.length, 'ok');
  // cam distance sanity
  for(const c of l.cameras){ const d=Math.hypot(c.position[0]-c.target[0],c.position[1]-c.target[1],c.position[2]-c.target[2]); console.log('  ',c.id,'dist',d.toFixed(1),'fov',c.fov); }
}
console.log('failures', fail);
