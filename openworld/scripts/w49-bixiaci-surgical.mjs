import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ProfileIndex } from './lib/spatial-geom.mjs'
const A=JSON.parse(fs.readFileSync('public/data/generated/full-profile.json','utf8')).arrays
const axis=new ProfileIndex(A)
const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const VEG=/(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)/i
const WALKISH=/(stair|step|paving|ground|floor|terrace|platform|landing|balustrade|handrail|fence|railing)/i
for (const tier of ['lod0','lod1','hlod']) {
  const p='public/data/landmarks/bixiaci/'+tier+'.glb'
  const doc=await IO.read(p)
  let moved=0
  for (const node of doc.getRoot().listNodes()) {
    const m=node.getMesh(); if(!m) continue
    const nm=node.getName()||''; if(VEG.test(nm)||WALKISH.test(nm)) continue
    for (const pr of m.listPrimitives()) {
      const pos=pr.getAttribute('POSITION'), idx=pr.getIndices(); if(!pos||!idx) continue
      const ar=pos.getArray(), ia=idx.getArray(); let changed=false
      const seen=new Set()
      for (let t=0;t<ia.length;t+=3) {
        let cx=0,cy=0,cz=0
        for (let k=0;k<3;k++) { const i=ia[t+k]; cx+=ar[i*3]; cy+=ar[i*3+1]; cz+=ar[i*3+2] }
        cx/=3; cy/=3; cz/=3
        const nn=axis.nearest(cx,cz)
        const lat=(cx-A.x[nn.i])*(-A.tz[nn.i])+(cz-A.z[nn.i])*A.tx[nn.i]
        if (Math.abs(lat)>2.4 || cy-A.y[nn.i]<-0.05 || cy-A.y[nn.i]>2.2) continue; const tgt=lat>=0?4.5:-4.5
        for (let k=0;k<3;k++) {
          const vi=ia[t+k]; if(seen.has(vi)) continue; seen.add(vi)
          const vx=ar[vi*3], vz=ar[vi*3+2]
          const nv=axis.nearest(vx,vz)
          const vlat=(vx-A.x[nv.i])*(-A.tz[nv.i])+(vz-A.z[nv.i])*A.tx[nv.i]
          void 0
          ar[vi*3]=A.x[nv.i]+tgt*(-A.tz[nv.i])
          ar[vi*3+2]=A.z[nv.i]+tgt*A.tx[nv.i]
          moved++; changed=true
        }
      }
      if (changed) { const arr=Float32Array.from(ar); pr.setAttribute('POSITION',doc.createAccessor().setType('VEC3').setArray(arr).setBuffer(pos.getBuffer())) }
    }
  }
  const tmp=p+'.stmp.glb'; await IO.write(tmp,doc); fs.writeFileSync(p,fs.readFileSync(tmp)); fs.unlinkSync(tmp)
  console.log('[surgical]',tier,'movedVerts',moved)
}
