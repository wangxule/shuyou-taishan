// W49 bixiaci: banded lat shift (s9100-9200 full, smooth ramp outside), from pre-W47 backups.
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const A=JSON.parse(fs.readFileSync('public/data/generated/full-profile.json','utf8')).arrays; const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const D=Number(process.argv[2]??-10.5)
function w(s){ if(s<=9060) return 0; if(s<9100) return (s-9060)/40; if(s<=9200) return 1; if(s<9240) return (9240-s)/40; return 0 }
for(const tier of ['lod0','lod1','hlod']){
  const bk = tier==='lod0' ? '.tmp/pano-w47/backup-lod0/bixiaci.glb' : '.tmp/pano-w47/backup-lod1-hlod/bixiaci.'+tier+'.glb'
  const src=fs.existsSync(bk)?bk:'public/data/landmarks/bixiaci/'+tier+'.glb'; const doc=await IO.read(src); let moved=0, movedVerts=0
  for(const node of doc.getRoot().listNodes()){ const mesh=node.getMesh(); if(!mesh) continue; for(const prim of mesh.listPrimitives()){ const pos=prim.getAttribute('POSITION'); if(!pos) continue; const arr=Float32Array.from(pos.getArray()); for(let k=0;k<arr.length;k+=3){ const x=arr[k], z=arr[k+2]; const nn=axis.nearest(x,z); const ww=w(nn.s); if(ww>0){ const nx=-A.tz[nn.i], nz=A.tx[nn.i]; arr[k]=x+D*ww*nx; arr[k+2]=z+D*ww*nz; movedVerts++ } } prim.setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(arr).setBuffer(pos.getBuffer())); moved++ } }
  const out='public/data/landmarks/bixiaci/'+tier+'.glb'; const tmp=out+'.btmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(out,fs.readFileSync(tmp)); fs.unlinkSync(tmp)
  console.log('[w49-bixiaci-band]',tier,'movedVerts',movedVerts,'sha',createHash('sha256').update(fs.readFileSync(out)).digest('hex').slice(0,16))
}


