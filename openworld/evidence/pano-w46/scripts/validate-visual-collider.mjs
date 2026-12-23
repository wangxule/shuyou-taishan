import fs from 'node:fs'; import path from 'node:path';
import { GroundSampler, SolidSampler } from '../../scripts/lib/spatial-geom.mjs';
const D=path.join(process.cwd(),'public/data');
const before=JSON.parse(fs.readFileSync(path.join(D,'spatial/union/full-009.collider-proxy.json'),'utf8'));
const cand=JSON.parse(fs.readFileSync('.tmp/pano-w46/proto-pilot/collision/full-009.merged.collider-proxy.json','utf8'));
const gB=new GroundSampler(before.proxies), gC=new GroundSampler(cand.proxies);
const sB=new SolidSampler(before.proxies), sC=new SolidSampler(cand.proxies);
const ramp=before.proxies.find(p=>p.kind==='route-ground'); const rows=ramp.shape.rows;
const LATS=[0,1.6,2.3,2.5,3.2,4.5,5.5,6.5];
const agg={}; for(const l of LATS) agg[l]={n:0, voidB:0, voidC:0, sumB:0, sumC:0, drop1B:0, drop1C:0};
let blockedCenterB=0, blockedCenterC=0, blockedSideB=0, blockedSideC=0, nRows=0; let worstB=null, worstC=null;
const step=Math.max(1,Math.floor(rows.s.length/80));
for(let i=0;i<rows.s.length;i+=step){ nRows++; const hh=Math.hypot(rows.tx[i],rows.tz[i])||1; const nx=-rows.tz[i]/hh, nz=rows.tx[i]/hh; const yR=rows.y[i];
  // centerline solid tests
  for(const dy of [0.9,1.5]) { const bx=rows.x[i], bz=rows.z[i]; if(sB.blocked(bx,yR+dy,bz)) blockedCenterB++; if(sC.blocked(bx,yR+dy,bz)) blockedCenterC++; }
  for(const l of [-1.6,1.6]) { const x=rows.x[i]+nx*l, z=rows.z[i]+nz*l; if(sB.blocked(x,yR+0.9,z)) blockedSideB++; if(sC.blocked(x,yR+0.9,z)) blockedSideC++; }
  for(const l of LATS){ for(const sg of (l===0?[1]:[1,-1])){ const lat=l*sg; const x=rows.x[i]+nx*lat, z=rows.z[i]+nz*lat; const b=gB.ray(x,z,yR+10,yR-30), c=gC.ray(x,z,yR+10,yR-30); const a=agg[l]; a.n++; if(!b) a.voidB++; else { a.sumB+=(b.y-yR); if(b.y-yR<-1) a.drop1B++; } if(!c) a.voidC++; else { a.sumC+=(c.y-yR); if(c.y-yR<-1) a.drop1C++; }
    if(l>=2.5 && c && c.y-yR < (l===6.5?-0.81:-0.02)-0.25) { if(!worstC||c.y-yR<worstC.dy) worstC={s:+rows.s[i].toFixed(1),lat,dy:+(c.y-yR).toFixed(2)}; }
  } }
}
const summary={}; for(const l of LATS){ const a=agg[l]; summary[l]={n:a.n, voidB:a.voidB, voidC:a.voidC, meanB:+(a.sumB/Math.max(1,a.n-a.voidB)).toFixed(3), meanC:+(a.sumC/Math.max(1,a.n-a.voidC)).toFixed(3), drop1B:a.drop1B, drop1C:a.drop1C}; }
const out={ schemaVersion:'w46-visual-collider-validation-1', rowsSampled:nRows, solidBlocked:{ centerBefore:blockedCenterB, centerAfter:blockedCenterC, sideBefore:blockedSideB, sideAfter:blockedSideC }, lateral:summary, worstC, candidate:{ proxies:cand.proxies.length, bytes:fs.statSync('.tmp/pano-w46/proto-pilot/collision/full-009.merged.collider-proxy.json').size } };
fs.writeFileSync('.tmp/pano-w46/validate-visual-collider.json', JSON.stringify(out,null,1));
console.log(JSON.stringify(out,null,1).slice(0,6000));