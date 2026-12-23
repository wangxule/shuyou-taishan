// W49 per-vertex local-lat shift: each vertex moved along the local route normal at its own nearest s.
// (A global translation only works on straight stretches; hairpins/bends need per-vertex (s,lat) offset.)
// Reads pre-W47 backups, applies lat += deltaLat per vertex, writes public/data/landmarks/<id>/{lod0,lod1,hlod}.glb
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const A=JSON.parse(fs.readFileSync('public/data/generated/full-profile.json','utf8')).arrays; const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const CUR=process.argv.includes('--current'); const delta=Object.fromEntries(process.argv.slice(2).filter(s=>s.includes('=')).map(s=>{const [k,v]=s.split('=');return [k,+v]}))
for(const [id,dl] of Object.entries(delta)){ for(const tier of ['lod0','lod1','hlod']){
  const bk = tier==='lod0' ? '.tmp/pano-w47/backup-lod0/'+id+'.glb' : '.tmp/pano-w47/backup-lod1-hlod/'+id+'.'+tier+'.glb'
  const src=(!CUR&&fs.existsSync(bk))?bk:'public/data/landmarks/'+id+'/'+tier+'.glb'; const doc=await IO.read(src)
  for(const node of doc.getRoot().listNodes()){ const mesh=node.getMesh(); if(!mesh) continue; for(const prim of mesh.listPrimitives()){ const pos=prim.getAttribute('POSITION'); if(!pos) continue; const arr=Float32Array.from(pos.getArray()); for(let k=0;k<arr.length;k+=3){ const x=arr[k], z=arr[k+2]; const nn=axis.nearest(x,z); const nx=-A.tz[nn.i], nz=A.tx[nn.i]; arr[k]=x+dl*nx; arr[k+2]=z+dl*nz } prim.setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(arr).setBuffer(pos.getBuffer())) } }
  const out='public/data/landmarks/'+id+'/'+tier+'.glb'; const tmp=out+'.ltmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(out,fs.readFileSync(tmp)); fs.unlinkSync(tmp)
  console.log('[w49-latshift]',id,tier,'lat+=',dl,createHash('sha256').update(fs.readFileSync(out)).digest('hex').slice(0,16)) } }


