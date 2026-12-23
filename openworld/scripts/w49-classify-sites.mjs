import fs from 'node:fs'
const scan=JSON.parse(fs.readFileSync('evidence/pano-w49/site-conflict-scan.json','utf8')).rows
const CH=new Set(['daizongfang','yitianmen','wanxianlou','hutian','zhongtianmen','shengxianfang','nantianmen','huimaling'])
const CY=new Set(['daimiao','hongmengong','doumugong','tianjie','bixiaci','yuhuangding','guandimiao'])
const out=scan.map(r=>{ const cat=CH.has(r.stationId)?'channel':CY.has(r.stationId)?'courtyard':'pathside'; const b=r.blockingCur||0; const pri=b>=300?'P0':b>=20?'P1':'P2'; return {...r, category:cat, priority:pri} })
const byCat={}; for(const r of out){ (byCat[r.category] ||= []).push(r.stationId) }
const summary={schemaVersion:'w49-site-classification-1',generatedAt:new Date().toISOString(),total:out.length,categories:{channel:byCat.channel,courtyard:byCat.courtyard,pathside:byCat.pathside},priority:{P0:out.filter(x=>x.priority==='P0').map(x=>x.stationId),P1:out.filter(x=>x.priority==='P1').map(x=>x.stationId),P2:out.filter(x=>x.priority==='P2').map(x=>x.stationId)},rows:out}
fs.writeFileSync('evidence/pano-w49/site-classification.json', JSON.stringify(summary,null,2)+'\n')
console.log(JSON.stringify({channel:byCat.channel,courtyard:byCat.courtyard,pathside:byCat.pathside},null,1)); console.log('P0',summary.priority.P0.join(',')); console.log('P1',summary.priority.P1.join(',')); console.log('P2',summary.priority.P2.join(','));
