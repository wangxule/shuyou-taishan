import fs from 'node:fs'
const p='public/data/landmarks/riguanfeng/collision.json'; const c=JSON.parse(fs.readFileSync(p,'utf8'));
const box=[-1698.3,-1694.7,1536.4,1538.5,-6832.6,-6828.4]; let removed=0, kept=0;
for(const pr of c.proxies){ if(pr.kind!=='landmark-structure-trimesh') continue; const vs=pr.shape.vertices, ix=pr.shape.indices; const keep=[]; for(const t of ix){ const tr=t.map(k=>vs[k]); const mn=[Math.min(tr[0][0],tr[1][0],tr[2][0]),Math.min(tr[0][1],tr[1][1],tr[2][1]),Math.min(tr[0][2],tr[1][2],tr[2][2])]; const mx=[Math.max(tr[0][0],tr[1][0],tr[2][0]),Math.max(tr[0][1],tr[1][1],tr[2][1]),Math.max(tr[0][2],tr[1][2],tr[2][2])]; const hit = mx[0]>=box[0]&&mn[0]<=box[1]&&mx[1]>=box[2]&&mn[1]<=box[3]&&mx[2]>=box[4]&&mn[2]<=box[5]; if(hit) removed++; else keep.push(t) } pr.shape.indices=keep; kept+=keep.length }
console.log('removed',removed,'kept',kept); fs.writeFileSync(p, JSON.stringify(c));
