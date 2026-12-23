import fs from 'node:fs';
import path from 'node:path';
import { validateColliderProxyDocument, validateColliderProxyQa } from '../../src/world/colliderProxy.ts';
const U = path.join(process.cwd(), 'public/data/spatial/union');
const O = path.join(process.cwd(), '.tmp/pano-w45/proto/wide-ramp');
const man = JSON.parse(fs.readFileSync(path.join(O, 'wide-ramp-manifest.json'), 'utf8'));
let base = {}; let cand = {}; let bN=0,cN=0; let example=[];
for (const c of man.chunks) {
  const db = JSON.parse(fs.readFileSync(path.join(U, c.id + '.collider-proxy.json'), 'utf8')); const da = JSON.parse(fs.readFileSync(path.join(O, c.id + '.collider-proxy.json'), 'utf8'));
  for (const [tag, doc, box] of [['b', db, base], ['c', da, cand]]) { const r = validateColliderProxyDocument(doc); for (const e of r.errors) { const code = e.code || String(e).slice(0,60); box[code] = (box[code]||0)+1; if(tag==='b') bN++; else cN++; } }
  // diff: compare error codes per doc
  const eb = validateColliderProxyDocument(db).errors.map(e=>e.code+'|'+(e.path||'')); const ec = validateColliderProxyDocument(da).errors.map(e=>e.code+'|'+(e.path||'')); 
  // normalize path removing notes
  if (JSON.stringify(EBfix(eb)) !== JSON.stringify(EBfix(ec))) example.push({id:c.id, eb: eb.length, ec: ec.length, neweb: ec.filter(x=>!eb.includes(x)).slice(0,5)});
}
function EBfix(a){ return a.filter(x=>!x.includes('notes')); }
console.log('baseline errors', bN, base); console.log('candidate errors', cN, cand);
console.log('changed', example.length, JSON.stringify(example.slice(0,5)));
// check the route-ground proxy specific errors
const d0=JSON.parse(fs.readFileSync(path.join(O,'full-001.collider-proxy.json'),'utf8')); const rg=d0.proxies.find(p=>p.kind==='route-ground'); console.log('rg keys', Object.keys(rg), JSON.stringify(rg.notes));
const d1=JSON.parse(fs.readFileSync(path.join(U,'full-001.collider-proxy.json'),'utf8')); const rg1=d1.proxies.find(p=>p.kind==='route-ground'); console.log('base rg keys', Object.keys(rg1), JSON.stringify(rg1.notes));