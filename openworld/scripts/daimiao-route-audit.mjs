#!/usr/bin/env node
// PANORAMA P2 · Daimiao route-vs-geometry audit (task-97). Read-only.
// Usage: node scripts/daimiao-route-audit.mjs [--out evidence/p2-daimiao-route/daimiao-route-audit.json]
import { NodeIO } from '@gltf-transform/core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outArgIdx = process.argv.indexOf('--out')
const OUT = resolve(ROOT, outArgIdx >= 0 ? process.argv[outArgIdx + 1] : 'evidence/p2-daimiao-route/daimiao-route-audit.json')
const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8'))
const A = prof.arrays
const collision = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landmarks/daimiao/collision.json'), 'utf8'))
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'world-src/landmarks/daimiao/manifest.json'), 'utf8'))
const doc = await new NodeIO().read(resolve(ROOT, 'public/data/landmarks/daimiao/lod0.glb'))
const nodeBoxes = []
const tris = []
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue
  const name = node.getName() || ''; const m = node.getWorldMatrix()
  let min = [1e9,1e9,1e9], max=[-1e9,-1e9,-1e9], n=0
  for (const prim of mesh.listPrimitives()) { const pos=prim.getAttribute('POSITION'); const idx=prim.getIndices(); if(!pos||!idx) continue; const a=pos.getArray(); const ia=idx.getArray()
    for (let i=0;i<a.length;i+=3) { const x=m[0]*a[i]+m[4]*a[i+1]+m[8]*a[i+2]+m[12], y=m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2]+m[13], z=m[2]*a[i]+m[6]*a[i+1]+m[10]*a[i+2]+m[14]; min[0]=Math.min(min[0],x);min[1]=Math.min(min[1],y);min[2]=Math.min(min[2],z); max[0]=Math.max(max[0],x);max[1]=Math.max(max[1],y);max[2]=Math.max(max[2],z) }
    for (let t=0;t<ia.length;t+=3) { tris.push({name, p:[0,1,2].map(k=>{ const i=ia[t+k]; return [m[0]*a[i*3]+m[4]*a[i*3+1]+m[8]*a[i*3+2]+m[12], m[1]*a[i*3]+m[5]*a[i*3+1]+m[9]*a[i*3+2]+m[13], m[2]*a[i*3]+m[6]*a[i*3+1]+m[10]*a[i*3+2]+m[14]] })}) }
    n += ia.length/3
  }
  nodeBoxes.push({name, tris:Math.round(n), min:min.map(v=>+v.toFixed(2)), max:max.map(v=>+v.toFixed(2))})
}
function ranges(rows) { const out=[]; let st=null, pv=null; for (const r of rows) { if (st===null) { st=r; pv=r; continue } if (r<=pv+1.25) { pv=r } else { out.push([+st.toFixed(1), +pv.toFixed(1)]); st=r; pv=r } } if(st!==null) out.push([+st.toFixed(1), +pv.toFixed(1)]); return out }
const SMAX = 300
const inside = {}
for (const b of nodeBoxes) { if (/Vegetation|Ground|Props/.test(b.name)) continue; const rows=[]; for (let i=0;i<A.s.length;i++){ if (A.s[i]>SMAX) break; const x=A.x[i], y=A.y[i], z=A.z[i]; if (x>=b.min[0]&&x<=b.max[0]&&z>=b.min[2]&&z<=b.max[2]&&y>=b.min[1]&&y<=b.max[1]) rows.push(A.s[i]) } if(rows.length) inside[b.name]={rows:rows.length, sRanges:ranges(rows)} }
// 2 m 'any geometry above 154.6' occupancy (the daimiao-courtyard-collision obstacle raster)
const CELL=2, X0=-150, Z0=-225, nx=Math.ceil((165-X0)/CELL), nz=Math.ceil((100-Z0)/CELL)
const topY=new Float32Array(nx*nz).fill(-1e9)
function mark(ix,iz,y){ if(ix<0||iz<0||ix>=nx||iz>=nz) return; const k=iz*nx+ix; if(y>topY[k]) topY[k]=y }
function pt(px,pz,p){ const d1=(px-p[1][0])*(p[0][2]-p[1][2])-(p[0][0]-p[1][0])*(pz-p[1][2]); const d2=(px-p[2][0])*(p[1][2]-p[2][2])-(p[1][0]-p[2][0])*(pz-p[2][2]); const d3=(px-p[0][0])*(p[2][2]-p[0][2])-(p[2][0]-p[0][0])*(pz-p[0][2]); const neg=d1<0||d2<0||d3<0,pos=d1>0||d2>0||d3>0; return !(neg&&pos) }
const STRUCT = /^Structure_|^Interior_|^Corridors_/
for (const t of tris) { if(!STRUCT.test(t.name)) continue; const p=t.p; const ymax=Math.max(p[0][1],p[1][1],p[2][1]); if(ymax<154.4) continue; const bx0=Math.min(p[0][0],p[1][0],p[2][0]), bx1=Math.max(p[0][0],p[1][0],p[2][0]), bz0=Math.min(p[0][2],p[1][2],p[2][2]), bz1=Math.max(p[0][2],p[1][2],p[2][2]); const i0=Math.max(0,Math.floor((bx0-X0)/CELL)), i1=Math.min(nx-1,Math.floor((bx1-X0)/CELL)), j0=Math.max(0,Math.floor((bz0-Z0)/CELL)), j1=Math.min(nz-1,Math.floor((bz1-Z0)/CELL)); if((i1-i0+1)*(j1-j0+1)<=16){ for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++){ if(pt(X0+(i+0.5)*CELL, Z0+(j+0.5)*CELL,p)) mark(i,j,ymax) } for(const q of p) mark(Math.floor((q[0]-X0)/CELL), Math.floor((q[2]-Z0)/CELL), ymax) } else { for(let z=bz0; z<=bz1; z+=1) for(let x=bx0;x<=bx1;x+=1) if(pt(x,z,p)) mark(Math.floor((x-X0)/CELL), Math.floor((z-Z0)/CELL), ymax) } }
const blockedRaw=new Uint8Array(nx*nz); for(let k=0;k<blockedRaw.length;k++) blockedRaw[k]=topY[k]>154.6?1:0
const blockedRows=[], carvedByRoute=[]; const CUT=3.0
for (let i=0;i<A.s.length;i++){ if (A.s[i]>SMAX) break; const ix=Math.floor((A.x[i]-X0)/CELL), iz=Math.floor((A.z[i]-Z0)/CELL); const k=iz*nx+ix; if(k>=0&&k<nx*nz&&blockedRaw[k]) blockedRows.push(A.s[i]) }
// route-carve count (cells within 3m of route that are blockedRaw)
function distCell(px,pz,ix,iz){ const x0=X0+ix*CELL,x1=x0+CELL,z0=Z0+iz*CELL,z1=z0+CELL; const dx=px<x0?x0-px:px>x1?px-x1:0; const dz=pz<z0?z0-pz:pz>z1?pz-z1:0; return Math.hypot(dx,dz) }
let carved=0; for(let iz=0;iz<nz;iz++) for(let ix=0;ix<nx;ix++){ const k=iz*nx+ix; if(!blockedRaw[k]) continue; for(let i=0;i<A.s.length && A.s[i]<=SMAX;i++){ if(distCell(A.x[i],A.z[i],ix,iz)<=CUT){ carved++; break } } }
const obs = collision.proxies.filter(p=>p.kind==='courtyard-obstacle'); const ground = collision.proxies.find(p=>p.semantic==='ground'); const walls = collision.proxies.filter(p=>p.kind==='courtyard-boundary-wall')
const report = { schemaVersion:'p2-daimiao-route-audit-1', generatedAt:new Date().toISOString(), sources:{ profileSha256_16: manifest.lods.lod0.sha256, profile:'public/data/generated/full-profile.json', lod0:'public/data/landmarks/daimiao/lod0.glb', collision:'public/data/landmarks/daimiao/collision.json' },
  route:{ sMax:prof.lengthM, auditedSM:300, rows: A.s.filter(s=>s<=300).length },
  structureOverlap:{ definition:'route centreline point (x,y,z) inside structure node world AABB (y includes 154..178 range)', nodes: inside },
  obstacleRaster:{ cellM:CELL, blockedRawCells:blockedRaw.reduce((a,b)=>a+b,0), blockedRowsRows:blockedRows.length, blockedRowsRanges:ranges(blockedRows), routeCarveRadiusM:CUT, carveCells:carved },
  collisionDoc:{ proxies:collision.proxies.length, obstacleBoxes:obs.length, walls:walls.length, groundTop: ground ? +(ground.shape.center[1] + ground.shape.halfExtents[1]).toFixed(2) : null, note: collision.notes },
  nodeBoxes,
}
// top structures by overlap
report.summary = { structuresWithOverlap: Object.keys(inside).length, topByRows: Object.entries(inside).map(([k,v])=>[k,v.rows]).sort((a,b)=>b[1]-a[1]).slice(0,10) }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('wrote', OUT, 'blockedRows', blockedRows.length, 'carveCells', carved)
console.log(JSON.stringify(report.summary))
console.log(JSON.stringify(inside, null, 1).slice(0,2000))