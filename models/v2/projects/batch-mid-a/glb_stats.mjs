import { readFileSync } from 'node:fs';
const f = process.argv[2];
const b = readFileSync(f);
const jl = b.readUInt32LE(12);
const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
let tris=0, verts=0, prims=0;
for (const m of j.meshes||[]) for (const p of m.primitives||[]) {
  if ((p.mode ?? 4) !== 4) continue;
  prims++;
  tris += Math.floor((p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count) / 3);
  verts += j.accessors[p.attributes.POSITION].count;
}
const ms=j.materials||[];
console.log(JSON.stringify({bytes:b.length, tris, verts, prims, meshes:(j.meshes||[]).length, nodes:(j.nodes||[]).length, materials:ms.length,
  baseColorTex: ms.filter(m=>m.pbrMetallicRoughness?.baseColorTexture).length,
  normalTex: ms.filter(m=>m.normalTexture).length,
  alphaMASK: ms.filter(m=>m.alphaMode==='MASK').length,
  images:(j.images||[]).length, textures:(j.textures||[]).length,
  externalImages:(j.images||[]).filter(im=>im.uri).length,
  extUsed: j.extensionsUsed ?? [],
  bbox: (()=>{ let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(const m of j.meshes||[]) for(const p of m.primitives||[]){ const a=j.accessors[p.attributes.POSITION]; if(!a?.min) continue; for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],a.min[i]);mx[i]=Math.max(mx[i],a.max[i]);} } return {min:mn.map(v=>+v.toFixed(2)),max:mx.map(v=>+v.toFixed(2))}; })()
}));