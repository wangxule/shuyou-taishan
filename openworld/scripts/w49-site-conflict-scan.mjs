import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), D=path.join(ROOT,'public/data')
const att=JSON.parse(fs.readFileSync(path.join(ROOT,'world-src/panorama/attractions.json'),'utf8')).attractions
const A=JSON.parse(fs.readFileSync(path.join(D,'generated/full-profile.json'),'utf8')).arrays
const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const VEG=/(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)/i
const GROUNDISH=/(paving|ground|floor|steps|stairs|terrace|platform|landing|wall)/i
const WALKISH=/(stair|step|paving|ground|floor|terrace|platform|landing|balustrade|handrail|fence|railing)/i
const TYPE={ '坊门':'channel', '关隘':'channel', '楼阁':'channel', '宫观':'courtyard', '博物馆':'courtyard', '山巅':'courtyard', '街市':'courtyard' }
function stats(doc){ const out={tris:0,corridor:0,blocking:0,atStation:0,lateral:[0,0,0,0],nodes:{}}; for(const node of doc.getRoot().listNodes()){ const mesh=node.getMesh(); if(!mesh) continue; const nm=node.getName()||''; const veg=VEG.test(nm); const wm=node.getWorldMatrix(); for(const prim of mesh.listPrimitives()){ const pos=prim.getAttribute('POSITION'), idx=prim.getIndices(); if(!pos||!idx) continue; const arr=pos.getArray(), ia=idx.getArray(); for(let t=0;t<ia.length;t+=3){ out.tris++; let cx=0,cy=0,cz=0; for(let k=0;k<3;k++){ const i=ia[t+k]; cx+=wm[0]*arr[i*3]+wm[4]*arr[i*3+1]+wm[8]*arr[i*3+2]+wm[12]; cy+=wm[1]*arr[i*3]+wm[5]*arr[i*3+1]+wm[9]*arr[i*3+2]+wm[13]; cz+=wm[2]*arr[i*3]+wm[6]*arr[i*3+1]+wm[10]*arr[i*3+2]+wm[14] } cx/=3; cy/=3; cz/=3; const nn=axis.nearest(cx,cz); const lat=Math.abs((cx-A.x[nn.i])*(-A.tz[nn.i])+(cz-A.z[nn.i])*A.tx[nn.i]); const dy=cy-A.y[nn.i]; if(Math.abs(nn.s-aS)<0||true){} if(lat<=9.6 && dy>=-1 && dy<=6){ const b=lat<=1.2?0:lat<=2.4?1:lat<=4.8?2:3; out.lateral[b]++ } if(lat<=2.4 && dy>=-0.05 && dy<=2.2 && Math.abs(nn.s-aS)<=110){ out.corridor++; if(!veg&&!WALKISH.test(nm)) out.blocking++; if(!veg&&!GROUNDISH.test(nm)) out.nodes[nm]=(out.nodes[nm]||0)+1 } if(lat<=2.4 && dy>=-0.05 && dy<=2.2 && Math.abs(nn.s-aS)<=4) out.atStation++ } } } return out }
let aS=0
const rows=[]
for(const a of att){ aS=a.s; const curP=path.join(D,'landmarks',a.stationId,'lod0.glb'); const bkP=path.join(ROOT,'.tmp/pano-w47/backup-lod0',a.stationId+'.glb'); const cur=await IO.read(curP); const s1=stats(cur); let s0=s1; if(fs.existsSync(bkP)){ const b=await IO.read(bkP); s0=stats(b) }
  const chan = TYPE[a.type]||'pathside'
  const top=Object.entries(s0.nodes).sort((x,y)=>y[1]-x[1]).slice(0,4).map(([k,v])=>k+':'+v).join(', ')
  rows.push({stationId:a.stationId,name:a.name,type:a.type,strategy:chan,s:a.s,corridorOrig:s0.corridor,corridorCur:s1.corridor,blockingOrig:s0.blocking,blockingCur:s1.blocking,atStationOrig:s0.atStation,atStationCur:s1.atStation,lateralOrd:s0.lateral,lateralCur:s1.lateral,tris:s1.tris,topNodes:top})
}
rows.sort((a,b)=>b.corridorCur-a.corridorCur||b.corridorOrig-a.corridorOrig)
fs.mkdirSync(path.join(ROOT,'evidence/pano-w49'),{recursive:true})
fs.writeFileSync(path.join(ROOT,'evidence/pano-w49/site-conflict-scan.json'), JSON.stringify({schemaVersion:'w49-site-conflict-scan-1',generatedAt:new Date().toISOString(),note:'corridor = |lat|<=2.4 & dy in [-0.05,2.2] & |ds|<=110 (W8 predicate); orig = pre-W47-LOD0-carve backup; cur = W47-carved lod0',rows},null,2)+'\n')
console.log('| station | type | s | strategy | corridor orig→cur | atStation orig→cur | lateral orig [≤1.2,≤2.4,≤4.8,≤9.6] | top nodes (orig) |')
console.log('|---|---|---|---|---|---|---|---|')
for(const r of rows) console.log('| '+[r.stationId,r.type,r.strategy,r.corridorCur,r.blockingCur,r.atStationCur,r.topNodes].join(' | ')+' |')

