const fs=require('fs');let bad=0;for(const id of ['shengxianfang','nantianmen','duisongshan']){
const l=JSON.parse(fs.readFileSync('public/v2/layout/'+id+'.json','utf8'));
const glb='public/v2/models/landmarks/'+id+'.glb';
const b=fs.readFileSync(glb);
const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',id,m)}};
ok(fs.existsSync(glb),'glb exists'); ok(l.glb==='v2/models/landmarks/'+id+'.glb','glb path');
ok(l.units==='m','units'); ok(l.cameras.length>=2&&l.cameras.length<=5,'cams '+l.cameras.length);
ok(l.cameras.every(c=>c.position[1]>=c.target[1]),'camera above target');
ok(l.cameras.every(c=>c.fov>=25&&c.fov<=75),'fov');
ok(l.defaultCamera==='hero','default'); ok(l.cameras.some(c=>c.id==='hero'),'hero exists');
ok(l.orbit&&l.orbit.minDistance>=1.5&&l.orbit.minDistance<=5,'orbit min');
ok(l.references.every(r=>fs.existsSync(r.file)),'refs exist');
ok(l.stats.bytes===b.length,'bytes match '+l.stats.bytes+' vs '+b.length);
ok(l.dimensionsM.x===+(l.bbox.max[0]-l.bbox.min[0]).toFixed(2),'dims x');
ok(!/M1|样板/i.test(l.name),'name clean');
ok(!/\bv2\b/i.test(l.name),'name no v2');
console.log(id,'cams',l.cameras.map(c=>c.id).join(','),'minDist',l.orbit.minDistance,'bytes',l.stats.bytes,'tris',l.stats.triangles);
}
console.log('bad',bad);