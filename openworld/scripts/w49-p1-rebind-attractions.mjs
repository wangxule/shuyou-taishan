// W49 P1: rebind attraction/manifest LOD+collision sha/bytes/triangles from disk; sync world.v3/v4 attractions; attractionsHash.
// Usage: node scripts/w49-p1-rebind-attractions.mjs [--write]
import fs from 'node:fs'; import { createHash } from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { attractionsHash } from './attraction-contract.mjs'
const WRITE=process.argv.includes('--write'); const IO=new NodeIO(); try{IO.setLogger({warn(){},info(){},debug(){},error(){}})}catch{}
const sha=b=>createHash('sha256').update(b).digest('hex')
const attPath='world-src/panorama/attractions.json'; const ad=JSON.parse(fs.readFileSync(attPath,'utf8'))
const report={schemaVersion:'w49-p1-rebind-attractions-1',generatedAt:new Date().toISOString(),write:WRITE,changed:[],stations:{}}
for(const a of ad.attractions){ const id=a.stationId; const mp='world-src/landmarks/'+id+'/manifest.json'; const m=JSON.parse(fs.readFileSync(mp,'utf8')); let dirty=false; const ch={}
  for(const t of ['lod0','lod1','hlod']){ const rec=a.lods?.[t]; if(!rec?.url) continue; const p='public/data/'+rec.url; if(!fs.existsSync(p)) continue; const buf=fs.readFileSync(p); const h=sha(buf); const doc=await IO.read(p); let tris=0; for(const me of doc.getRoot().listMeshes()) for(const pr of me.listPrimitives()){ const idx=pr.getIndices(); if(idx) tris+=idx.getCount()/3 }
    for(const r of [rec, m.lods?.[t]]){ if(!r) continue; if(r.bytes!==buf.length||r.sha256!==h.slice(0,16)||r.sha256Full!==h||r.triangles!==tris){ r.bytes=buf.length; r.sha256=h.slice(0,16); r.sha256Full=h; r.triangles=tris; dirty=true; ch[t]=true } } }
  const cp='public/data/'+a.collision.url; const cb=fs.readFileSync(cp); const chh=sha(cb); const cdoc=JSON.parse(cb.toString());
  { const shp=(cdoc.proxies||[]).filter(p=>p.kind==='landmark-structure-trimesh'); const sht=shp.reduce((s,p)=>s+(p.shape?.indices?.length||0),0); if(m.collision?.shell && (m.collision.shell.triangles!==sht || m.collision.shell.proxies!==shp.length)){ m.collision.shell={...m.collision.shell, triangles:sht, proxies:shp.length}; dirty=true; ch.collision=true } if(m.collisionSummary?.w8Shell && m.collisionSummary.w8Shell.triangles!==sht){ m.collisionSummary={...m.collisionSummary, w8Shell:{...m.collisionSummary.w8Shell, triangles:sht, proxies:shp.length}}; dirty=true } if(m.budget?.actual && m.budget.actual.structureShellTriangles != null && m.budget.actual.structureShellTriangles!==sht){ m.budget.actual={...m.budget.actual, structureShellTriangles:sht, structureShellProxies:shp.length}; dirty=true } }
  const m_coll={...m.collision, bytes:cb.length, sha256:chh.slice(0,16), sha256Full:chh};
  if(JSON.stringify(a.collision)!==JSON.stringify(m_coll)){ a.collision=m_coll; dirty=true; ch.collision=true }
  if(JSON.stringify(m.collision)!==JSON.stringify(m_coll)){ m.collision=m_coll; dirty=true; ch.collision=true }
  if(dirty){ report.changed.push(id); report.stations[id]=ch; if(WRITE) fs.writeFileSync(mp, JSON.stringify(m,null,2)+'\n') }
}
const h=attractionsHash(ad.attractions); if(ad.attractionsHash!==h) { ad.attractionsHash=h; report.attractionsHashChanged=true } report.attractionsHash=h
if(WRITE){ fs.writeFileSync(attPath, JSON.stringify(ad,null,2)+'\n'); for(const f of ['world.v3.json','world.v4.json']){ const wp='public/data/'+f; const w=JSON.parse(fs.readFileSync(wp,'utf8')); w.attractions=JSON.parse(JSON.stringify(ad.attractions)); w.attractionsHash=h; fs.writeFileSync(wp, JSON.stringify(w,null,1)+'\n') } }
report.attractionsSha16=sha(fs.readFileSync(attPath)).slice(0,16)
fs.writeFileSync('evidence/pano-w49/w49-p1-rebind-attractions.json', JSON.stringify(report,null,2)+'\n')
console.log('[w49-rebind-attractions] changed',report.changed.length,report.changed.join(','),'attrHash',h,'attrSha16',report.attractionsSha16)