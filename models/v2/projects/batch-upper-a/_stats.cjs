const fs=require('fs');
for (const id of ['shengxianfang','nantianmen','duisongshan']) {
  const f = 'D:/project/opensource/shuyou-taishan/public/v2/models/landmarks/' + id + '.glb';
  const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20,20+jl).toString('utf8'));
  let tris=0, verts=0; let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
  for (const m of j.meshes) for (const p of m.primitives) {
    const pa=j.accessors[p.attributes.POSITION], ia=j.accessors[p.indices];
    tris += ia ? ia.count/3 : pa.count/3; verts += pa.count;
    if (pa.min) for (let k=0;k<3;k++){ mn[k]=Math.min(mn[k], pa.min[k]); mx[k]=Math.max(mx[k], pa.max[k]); }
  }
  const ms=j.materials||[];
  const stat={id,bytes:b.length,triangles:Math.round(tris),vertices:verts,materials:ms.length,images:(j.images||[]).length,textures:(j.textures||[]).length,
    baseColorTex:ms.filter(m=>m.pbrMetallicRoughness?.baseColorTexture).length,normalTex:ms.filter(m=>m.normalTexture).length,
    alphaMASK:ms.filter(m=>m.alphaMode==='MASK').length,alphaBLEND:ms.filter(m=>m.alphaMode==='BLEND').length,externalImages:(j.images||[]).filter(i=>i.uri).length,
    nodes:(j.nodes||[]).length, primitives:j.meshes.reduce((a,m)=>a+m.primitives.length,0),
    bboxMin:mn.map(x=>+x.toFixed(2)), bboxMax:mx.map(x=>+x.toFixed(2))};
  console.log(JSON.stringify(stat));
  fs.writeFileSync('D:/project/opensource/shuyou-taishan/models/v2/projects/batch-upper-a/stats_' + id + '.json', JSON.stringify(stat,null,1));
}