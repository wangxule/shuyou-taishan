/** w46-merged-apply.mjs — apply merged visual layers (from merged-records.json) to a world manifest, recompute hashes.
 * Usage: node w46-merged-apply.mjs --world public/data/world.v4.json --records <merged-records.json> --cells all|full-009,full-015,full-018,full-061 [--out <path>]
 * No public writes unless --out given (world writer runs it). Recomputes cell.contentHash + world.contentHash.
 */
import fs from 'node:fs'; import crypto from 'node:crypto';
const sha16=(s)=>crypto.createHash('sha256').update(typeof s==='string'?s:Buffer.from(s)).digest('hex').slice(0,16);
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,arr)=>{ if(v.startsWith('--')) a.push([v.slice(2), arr[i+1] && !arr[i+1].startsWith('--') ? arr[i+1] : true]); return a; }, []));
const world=JSON.parse(fs.readFileSync(args.world,'utf8')); const rec=JSON.parse(fs.readFileSync(args.records,'utf8'));
const cellsArg=args.cells||'all'; const want=cellsArg==='all'?null:new Set(cellsArg.split(','));
const byId=new Map(rec.cells.map(c=>[c.cellId,c])); let n=0;
for(const r of world.routes) for(const c of r.cells){ if(want && !want.has(c.id)) continue; const m=byId.get(c.id); if(!m){ console.log('skip (no merged record):',c.id); continue; } c.layers.visual=m.mergedLayer; c.stats.visualBytes=m.statsPatch.visualBytes; c.stats.triangles=m.statsPatch.triangles; c.contentHash=sha16(JSON.stringify(c.layers)); n++; }
const newHash=sha16(JSON.stringify(world.routes)); world.contentHash=newHash;
if(args.out){ fs.writeFileSync(args.out, JSON.stringify(world)); console.log('wrote',args.out,'cells',n,'contentHash',newHash); } else { console.log(JSON.stringify({applied:n,newContentHash:newHash,old:rec.sourceWorld})); }