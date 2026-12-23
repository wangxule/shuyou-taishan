import fs from 'node:fs'; import { NodeIO } from '@gltf-transform/core'; import { ProfileIndex } from './lib/spatial-geom.mjs'
const A=JSON.parse(fs.readFileSync('public/data/generated/full-profile.json','utf8')).arrays; const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const GATE=/Gate_|couplet|Plaque|Sanqing_plaque/i
for(const tier of ['lod0','lod1','hlod']){ const p='public/data/landmarks/hutian/'+tier+'.glb'; const doc=await IO.read(p); let moved=0, raised=0
 for(const node of doc.getRoot().listNodes()){ const m=node.getMesh(); if(!m) continue; const nm=node.getName()||''; const isGate=GATE.test(nm); const isRock=/Site_Rocks/i.test(nm); if(!isGate&&!isRock) continue
   for(const pr of m.listPrimitives()){ const pos=pr.getAttribute('POSITION'); if(!pos) continue; const ar=Float32Array.from(pos.getArray()); let changed=false
     for(let k=0;k<ar.length;k+=3){ const x=ar[k], z=ar[k+2]; const nn=axis.nearest(x,z); const nx=-A.tz[nn.i], nz=A.tx[nn.i]; const lat=(x-A.x[nn.i])*nx+(z-A.z[nn.i])*nz; const lim=isGate?2.6:2.7; if(Math.abs(lat)<lim){ const sgn=lat>=0?1:-1; const tgt=sgn*lim; ar[k]=A.x[nn.i]+tgt*nx; ar[k+2]=A.z[nn.i]+tgt*nz; moved++; changed=true } if(isGate && ar[k+1] >= A.y[nn.i]-0.05 && ar[k+1] <= A.y[nn.i]+2.2){ ar[k+1]=ar[k+1]+0.4; raised++; changed=true } }
     if(changed) pr.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(ar).setBuffer(pos.getBuffer())) } }
 const tmp=p+'.htmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(p,fs.readFileSync(tmp)); fs.unlinkSync(tmp); console.log('[hutian-widen]',tier,'moved',moved,'raised',raised) }
