// W49: update attraction/manifest world bounds from current (final) LOD0 vertex bbox.
// Usage: node scripts/w49-update-bounds.mjs --write [--ids a,b,c]
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const WRITE=process.argv.includes('--write')
const idArg=(()=>{const i=process.argv.indexOf('--ids'); return i>=0?process.argv[i+1].split(','):null})()
const attPath='world-src/panorama/attractions.json'; const ad=JSON.parse(fs.readFileSync(attPath,'utf8'))
const r1=v=>Math.round(v*10)/10, r2=v=>Math.round(v*100)/100
function bboxOf(doc){ let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9]; for(const node of doc.getRoot().listNodes()){ const m=node.getMesh(); if(!m) continue; const wm=node.getWorldMatrix(); for(const pr of m.listPrimitives()){ const pos=pr.getAttribute('POSITION'); if(!pos) continue; const ar=pos.getArray(); for(let k=0;k<ar.length;k+=3){ const x=wm[0]*ar[k]+wm[4]*ar[k+1]+wm[8]*ar[k+2]+wm[12], y=wm[1]*ar[k]+wm[5]*ar[k+1]+wm[9]*ar[k+2]+wm[13], z=wm[2]*ar[k]+wm[6]*ar[k+1]+wm[10]*ar[k+2]+wm[14]; if(x<mn[0])mn[0]=x; if(y<mn[1])mn[1]=y; if(z<mn[2])mn[2]=z; if(x>mx[0])mx[0]=x; if(y>mx[1])mx[1]=y; if(z>mx[2])mx[2]=z } } } return {mn,mx} }
const report={schemaVersion:'w49-bounds-update-1',generatedAt:new Date().toISOString(),write:WRITE,stations:{}}
for(const a of ad.attractions){ if(a.stationId==='daimiao') continue; if(idArg&&!idArg.includes(a.stationId)) continue; const doc=await IO.read('public/data/landmarks/'+a.stationId+'/lod0.glb'); const b=bboxOf(doc)
  const mn=b.mn.map(r2), mx=b.mx.map(r2); const dev=Math.max(...[0,1,2].map(i=>Math.max(Math.abs(b.mn[i]-a.bounds.min[i]),Math.abs(b.mx[i]-a.bounds.max[i])))); const changed = dev>0.01
  const center=[r2((mn[0]+mx[0])/2),r2((mn[1]+mx[1])/2),r2((mn[2]+mx[2])/2)]; const radiusM=r2(0.5*Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]))
  report.stations[a.stationId]={changed,dev:+dev.toFixed(3),old:{min:a.bounds.min,max:a.bounds.max},new:{min:mn,max:mx,center,radiusM}}
  if(!changed) continue
  const nb={min:mn,max:mx,center,radiusM,basis:'W49 site-first shifted LOD0 bbox (world coords)'}
  a.bounds=nb
  const mp='world-src/landmarks/'+a.stationId+'/manifest.json'; const m=JSON.parse(fs.readFileSync(mp,'utf8')); m.bounds={...nb}; if(WRITE) fs.writeFileSync(mp,JSON.stringify(m,null,2)+'\n')
  console.log('[bounds]',a.stationId,'->',JSON.stringify(nb))
}
if(WRITE) fs.writeFileSync(attPath, JSON.stringify(ad,null,2)+'\n')
fs.writeFileSync('evidence/pano-w49/w49-p1-bounds-update.json', JSON.stringify(report,null,2)+'\n')
console.log('changed stations:', Object.entries(report.stations).filter(([,v])=>v.changed).map(([k])=>k).join(','))