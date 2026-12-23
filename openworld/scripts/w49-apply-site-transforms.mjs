#!/usr/bin/env node
// W49 site-first: rigidly shift whole station compounds in (lat) so no structure intrudes the corridor.
// Input: pre-W47 originals (.tmp/pano-w47/backup-lod0, backup-lod1-hlod) → output public/data/landmarks/<id>/{lod0,lod1,hlod}.glb
// Usage: node scripts/w49-apply-site-transforms.mjs --ids doumugong,bixiaci --write
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const ROOT=process.cwd(), D='public/data'
const A=JSON.parse(fs.readFileSync(path.join(D,'generated/full-profile.json'),'utf8')).arrays; const axis=new ProfileIndex(A)
const att=JSON.parse(fs.readFileSync('world-src/panorama/attractions.json','utf8')).attractions
const plan=JSON.parse(fs.readFileSync('evidence/pano-w49/site-transform-plan.json','utf8'))
const arg=(k)=>{ const i=process.argv.indexOf(k); return i>=0?process.argv[i+1]:null }
const ids=(arg('--ids')||Object.keys(plan.stations).join(',')).split(',')
const WRITE=process.argv.includes('--write')
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const sha=(b)=>createHash('sha256').update(b).digest('hex')
const report={schemaVersion:'w49-site-transform-apply-1',applied:[]}
for(const id of ids){ const st=plan.stations[id]; if(!st){ console.log('no plan for',id); continue } const i=st.profileIndex; const nx=-A.tz[i], nz=A.tx[i]; const d=st.deltaLat; const dx=d*nx, dz=d*nz
  for(const tier of ['lod0','lod1','hlod']){
    const bk = tier==='lod0' ? path.join('.tmp/pano-w47/backup-lod0',id+'.glb') : path.join('.tmp/pano-w47/backup-lod1-hlod',id+'.'+tier+'.glb')
    const src = fs.existsSync(bk) ? bk : path.join(D,'landmarks',id,tier+'.glb'); if(!fs.existsSync(src)) continue
    const doc=await IO.read(src); let moved=0
    for(const node of doc.getRoot().listNodes()){ const mesh=node.getMesh(); if(!mesh) continue; for(const prim of mesh.listPrimitives()){ const pos=prim.getAttribute('POSITION'); if(!pos) continue; const arr=Float32Array.from(pos.getArray()); for(let k=0;k<arr.length;k+=3){ arr[k]+=dx; arr[k+2]+=dz } prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(arr).setBuffer(pos.getBuffer())); moved++ } }
    const out=path.join(D,'landmarks',id,tier+'.glb')
    if(WRITE){ const tmp=out+'.w49tmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(out, fs.readFileSync(tmp)); fs.unlinkSync(tmp) }
    const buf=fs.readFileSync(out); report.applied.push({id,tier,deltaLat:d,src:path.basename(src),bytes:buf.length,sha256:sha(buf).slice(0,16),movedPrims:moved})
    console.log('[w49-apply]',id,tier,'dLat',d,'->',buf.length,'B',sha(buf).slice(0,16))
  }
}
fs.writeFileSync('evidence/pano-w49/site-transform-apply.json', JSON.stringify(report,null,2)+'\n')
