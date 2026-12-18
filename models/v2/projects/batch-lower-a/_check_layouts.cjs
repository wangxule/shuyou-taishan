const fs=require('fs');
for (const id of ['daizongfang','guandimiao','yitianmen','wanxianlou']) {
  const l=JSON.parse(fs.readFileSync('public/v2/layout/'+id+'.json','utf8'));
  const bad=[]; for(const c of l.cameras) if(c.position[1]<c.target[1]) bad.push(c.id);
  console.log(id, 'cams', l.cameras.length, 'belowTarget', bad.join(',')||'none', 'default', l.defaultCamera, 'dims', JSON.stringify(l.dimensionsM), 'refs', l.references.length, 'tris', l.stats.triangles, 'bytes', l.stats.bytes);
}