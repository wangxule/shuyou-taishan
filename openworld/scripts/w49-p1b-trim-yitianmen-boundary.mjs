// W49 P1b — trim yitianmen/hongmengong boundary walls that overlap W26 street-c bays (s 1808.65..1841.621).
// The W49 P1 W8-extended ground terrace (cluster yitianmen+hongmengong) added boundary walls 34..41
// whose projected full-profile s-range reaches into the street-c bay range -> W26 audit conflict.
// Fix: drop those 8 `landmark-boundary-wall` proxies from both cluster collision docs (80 -> 72 walls);
// keep ground terrace, structure shell, tree trunks. Update collision sha/bytes + manifest counts.
// Usage: node scripts/w49-p1b-trim-yitianmen-boundary.mjs [--write]
import fs from 'node:fs'; import { createHash } from 'node:crypto'
const WRITE=process.argv.includes('--write')
const readJson=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const A=readJson('public/data/generated/full-profile.json').arrays; const N=A.s.length
const LAY=readJson('public/data/street-c-mainline/layout.json')
const CELL=30; const grid=new Map()
for(let i=0;i<N;i++){const k=Math.floor(A.x[i]/CELL)+','+Math.floor(A.z[i]/CELL); let a=grid.get(k); if(!a){a=[];grid.set(k,a)} a.push(i)}
function nearestIdx(x,z){const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL); let bi=0,bd=Infinity; for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){const a=grid.get((cx+dx)+','+(cz+dz)); if(!a)continue; for(const i of a){const d=(A.x[i]-x)**2+(A.z[i]-z)**2; if(d<bd){bd=d;bi=i}}} if(!Number.isFinite(bd)){for(let i=0;i<N;i+=5){const d=(A.x[i]-x)**2+(A.z[i]-z)**2;if(d<bd){bd=d;bi=i}}} return bi}
function project(x,z){const i=nearestIdx(x,z); const lat=(x-A.x[i])*(-A.tz[i])+(z-A.z[i])*A.tx[i]; return {s:A.s[i],lat}}
function wallRange(p){ const sh=p.shape; let pts=[]; if(sh.type==='trimesh') for(let i=0;i<sh.vertices.length;i+=3) pts.push([sh.vertices[i],sh.vertices[i+1],sh.vertices[i+2]]); else if(sh.type==='convex'&&sh.points) pts.push(...sh.points); else if(sh.type==='cylinder'&&sh.center) pts.push(sh.center); let s0=Infinity,s1=-Infinity,minAbs=Infinity; for(const q of pts){const pr=project(q[0],q[2]); s0=Math.min(s0,pr.s); s1=Math.max(s1,pr.s); minAbs=Math.min(minAbs,Math.abs(pr.lat))} return {s0,s1,minAbs} }
const report={schemaVersion:'w49-p1b-boundary-trim-1',generatedAt:new Date().toISOString(),write:WRITE,streetBays:{count:LAY.bays.length,range:LAY.range},stations:{}}
const TOUCH=['yitianmen','hongmengong']
for(const id of TOUCH){
  const cp='public/data/landmarks/'+id+'/collision.json'; const doc=readJson(cp)
  const before=doc.proxies.length; const beforeWalls=doc.proxies.filter(p=>p.kind==='landmark-boundary-wall').length
  const conflict=[]; for(const p of doc.proxies){ if(p.kind!=='landmark-boundary-wall') continue; const w=wallRange(p); if(w.minAbs>15) continue; /* same visibility filter as audit-w26-street-landmark.mjs (minAbs<=15, s in 1650..1935) */ if(w.s1<1650||w.s0>1935) continue; const hits=LAY.bays.filter(b=>w.s1>=b.s0-1&&w.s0<=b.s1+1).map(b=>b.id); if(hits.length) conflict.push({id:p.id,s0:+w.s0.toFixed(2),s1:+w.s1.toFixed(2),minAbsLat:+w.minAbs.toFixed(2),bays:hits.length}) }
  const conflictIds=new Set(conflict.map(c=>c.id));
  report.stations[id]={proxiesBefore:before,wallsBefore:beforeWalls,conflictWalls:conflict.map(c=>c.id),conflictCovers:+Math.max(0,...conflict.map(c=>c.s1)).toFixed(2),removed:conflict.length}
  if(!WRITE||!conflict.length) continue
  doc.proxies=doc.proxies.filter(p=>!conflictIds.has(p.id))
  doc.notes=[...(doc.notes||[]), 'W49 P1b: removed '+conflict.length+' boundary walls ('+conflict.map(c=>c.id).join(', ')+') that overlapped W26 street-c bays (s 1808.65..1841.621) after the W49 P1 W8-extended cluster terrace; ground terrace/shell/tree kept.']
  const buf=Buffer.from(JSON.stringify(doc,null,2)+'\n'); fs.writeFileSync(cp,buf); const h=sha(buf)
  const mp='world-src/landmarks/'+id+'/manifest.json'; const m=readJson(mp)
  m.collision={...m.collision, bytes:buf.length, sha256:h.slice(0,16), sha256Full:h}
  if(m.collision.ground) m.collision.ground={...m.collision.ground, boundaryWalls:doc.proxies.filter(p=>p.kind==='landmark-boundary-wall').length}
  if(m.budget?.actual) m.budget.actual={...m.budget.actual, boundaryWalls:doc.proxies.filter(p=>p.kind==='landmark-boundary-wall').length, collisionBytes:buf.length}
  m.notes=[...(m.notes||[]), 'W49 P1b: boundary walls trimmed '+conflict.length+' (yitianmen:boundary:wall:34..41) -> no overlap with W26 street-c bays; ground/shell/tree unchanged.']
  fs.writeFileSync(mp, JSON.stringify(m,null,2)+'\n')
  report.stations[id].proxiesAfter=doc.proxies.length; report.stations[id].wallsAfter=doc.proxies.filter(p=>p.kind==='landmark-boundary-wall').length; report.stations[id].bytes=buf.length; report.stations[id].sha16=h.slice(0,16)
  console.log(id,'removed',conflict.length,'walls:',conflict.map(c=>c.id).join(','),'->',doc.proxies.length,'proxies',h.slice(0,16))
}
if(WRITE) fs.writeFileSync('evidence/pano-w49/w49-p1b-boundary-trim.json', JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report.stations,null,1).slice(0,1000))