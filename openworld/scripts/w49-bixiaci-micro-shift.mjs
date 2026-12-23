import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const A=JSON.parse(fs.readFileSync('public/data/generated/full-profile.json','utf8')).arrays; const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const D=Number(process.argv[2]??-3); const lo=9125, hi=9180, R=15
const w=(s)=> s<lo-R?0 : s<lo?(s-(lo-R))/R : s<=hi?1 : s<hi+R?(hi+R-s)/R : 0
for(const tier of ['lod0','lod1','hlod']){ const p='public/data/landmarks/bixiaci/'+tier+'.glb'; const doc=await IO.read(p); let mv=0; for(const node of doc.getRoot().listNodes()){ const m=node.getMesh(); if(!m) continue; for(const pr of m.listPrimitives()){ const pos=pr.getAttribute('POSITION'); if(!pos) continue; const arr=Float32Array.from(pos.getArray()); for(let k=0;k<arr.length;k+=3){ const x=arr[k],z=arr[k+2]; const nn=axis.nearest(x,z); const ww=w(nn.s); if(ww>0){ arr[k]=x+D*ww*(-A.tz[nn.i]); arr[k+2]=z+D*ww*A.tx[nn.i]; mv++ } } pr.setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(arr).setBuffer(pos.getBuffer())) } } const tmp=p+'.mtmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(p,fs.readFileSync(tmp)); fs.unlinkSync(tmp); console.log('[micro]',tier,mv) }
