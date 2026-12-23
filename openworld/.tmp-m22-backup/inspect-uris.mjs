import { readFile } from 'node:fs/promises'
for (const f of ['../public/v4/corridor/man18_000.glb','../public/v4/corridor/man18_005.glb']) {
  const b=await readFile(f); const jl=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+jl).toString('utf8'));
  console.log('===',f.split('/').pop(),'imgs',(j.images||[]).length,'mats',JSON.stringify((j.materials||[]).map(m=>m.name)));
  console.log(JSON.stringify((j.images||[]).map(i=>i.uri)));
}