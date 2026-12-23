import fs from 'node:fs';
const p='.tmp/pano-w45/proto/wide-ramp/wide-ramp-manifest.json';
const m=JSON.parse(fs.readFileSync(p,'utf8'));
let o=0,n=0; for(const c of m.chunks){ c.rampTrisOld=(c.rampRows-1)*4; c.rampTrisNew=(c.rampRows-1)*24; o+=c.rampTrisOld; n+=c.rampTrisNew; }
m.totals.rampTrisOld=o; m.totals.rampTrisNew=n; m.totals.rampTriDelta=n-o;
m.notes='rampTrisOld/New use (rows-1) quads per ramp: 2 tris/lat-strip => (rows-1)*2*(lats-1). Rows unchanged from W31 union. Candidate equals the W44 wide-ramp change later integrated (union 503,725 -> 780,605 full; W44 reports 503,722 -> 780,602).';
fs.writeFileSync(p, JSON.stringify(m,null,1)); console.log(JSON.stringify(m.totals));