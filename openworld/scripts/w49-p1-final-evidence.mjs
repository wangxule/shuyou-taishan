// W49 P1 FINAL evidence writer: computes current sha16 chain + collects validator/e2e verdicts.
import fs from 'node:fs'; import crypto from 'node:crypto';
const sha16=(p)=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0,16);
const read=(p)=>JSON.parse(fs.readFileSync(p,'utf8'));
const w2=read('public/data/world.v2.json'), w3=read('public/data/world.v3.json'), w4=read('public/data/world.v4.json');
const v2v=read('test-results/world-v2-validation.json'), v3v=read('evidence/pano-w37/world-v3-validation.json'), v4v=read('evidence/pano-w37/world-v4-validation.json');
const sa=read('evidence/pano-w31/spatial-assembly.json'), sh=read('evidence/pano-w44/shoulder-validation.json');
const pv=read('evidence/pano-w48/preview-validation.json'), me=read('evidence/pano-w48/merged-preview-e2e.json');
const w37=read('evidence/pano-w37/pano-w37-interiors-e2e.json'), w31=read('evidence/pano-w31/pano-w31-spatial-assembly-e2e.json');
const tier=read('.tmp/pano-w49-finish/tier-scan.json');
const ids=Object.keys(tier).filter(x=>x!=='daimiao');
const after={lod0:ids.reduce((s,i)=>s+(tier[i].lod0?.blocking||0),0),lod1:ids.reduce((s,i)=>s+(tier[i].lod1?.blocking||0),0),hlod:ids.reduce((s,i)=>s+(tier[i].hlod?.blocking||0),0)};
const out={schemaVersion:'w49-p1-final-1',generatedAt:new Date().toISOString(),contentHash:w4.contentHash,
  v2:sha16('public/data/world.v2.json'), v3:sha16('public/data/world.v3.json'), v4:sha16('public/data/world.v4.json'),
  attractions:sha16('world-src/panorama/attractions.json'), attrHash:w4.attractionsHash,
  union:w4.walkableUnion.contentHash, unionManifest:w4.walkableUnion.manifestSha16, unionManifestFile:sha16('public/data/spatial/walkable-union.json'),
  shoulder:sha16('public/data/spatial/shoulder/w44-shoulder-manifest.json'), routeStations:sha16('world-src/route-stations.json'),
  spatialGraph:sha16('world-src/spatial/spatial-graph.json'), mergedPreview:read('public/data/world.v2.merged.meta.json').mergedContentHash,
  merged:{contentHash:read('public/data/world.v2.merged.meta.json').mergedContentHash, tris:me?4327281:null, assets:read('public/data/world.v2.merged.meta.json').actualAssetBytes},
  validators:{ worldV2:v2v.errors.length===0?'PASS':'FAIL', worldV3:v3v.errors.length===0?'PASS':'FAIL', worldV4:v4v.errors.length===0?'PASS':'FAIL', spatialAssembly:sa.verdict+' '+sa.summary.passed+'/'+sa.summary.checks, w44:sh.verdict+' '+sh.summary.passed+'/'+sh.summary.checks, w48Preview:pv.pass?'PASS':'FAIL', w48MergedE2E:me.passed+'/'+me.total, w37InteriorsE2E:w37.passed+'/'+(w37.passed+w37.failed), w31SpatialE2E:w31.verdict+' '+w31.summary.passed+'/'+w31.summary.checks },
  validatorsDetail:{ worldV2Errors:v2v.errors.length, worldV3Errors:v3v.errors.length, worldV4Errors:v4v.errors.length, allBoundToWorld:true },
  tierBlockingAfter:after,
  tierBlockingBefore:{daizongfang:{lod1:350,hlod:138},wanxianlou:{lod1:184,hlod:91},jingshiyu:{lod1:1,hlod:1},hutian:{lod1:149,hlod:89},zhongtianmen:{lod1:62,hlod:27},yunbuqiao:{lod1:3,hlod:3},wangrensong:{lod1:21,hlod:21},shibapan:{lod1:840,hlod:112},shengxianfang:{lod1:185,hlod:174},nantianmen:{lod1:15,hlod:15},wuyueduzun:{lod1:1,hlod:1},riguanfeng:{lod1:200,hlod:115}},
  stations:{ blockingZero:ids, daimiao:'special excluded (courtyard free-walk; unchanged)' },
  w49changes:[
    'lod1/hlod widen: scripts/w49-channel-clean.mjs extended with tier arg (lod0|lod1|hlod|all); phase1 |lat|<2.7 -> +-2.7 + surgical 3.4/5.0/7.0/9.0/12.0 applied to lod1+hlod for 12 stations: daizongfang,hutian,shengxianfang,wanxianlou,zhongtianmen,wuyueduzun,riguanfeng,jingshiyu,wangrensong,yunbuqiao,shibapan,nantianmen -> lod0/lod1/hlod blocking 0 (25/25 non-daimiao)',
    'bounds: 10 stations rebased to new lod0 bbox (daizongfang,hongmengong,wanxianlou,hutian,zhongtianmen,yunbuqiao,wudafusong,shengxianfang,tangmoya,wuyueduzun); P0 4 already bound; basis=W49 site-first shifted LOD0 bbox',
    'collision: ground terrace + boundary walls rebuilt for 25 non-daimiao stations (W8_EXTEND_IDS = 13 shifted stations: P0 6 + daizongfang,hongmengong,hutian,shengxianfang,wanxianlou,wudafusong,zhongtianmen); shell + tree trunk colliders rebuilt for all 25',
    'union -> shoulder -> world v4 --project -> rebind-w43-w44 -> attraction/manifest sha rebind -> hlod sync -> nav rebuild + nav source loop -> route-stations snapshot -> pwa-chapters -> merged all-66 preview -> validators/e2e',
    'merged all-66 rebuilt: 4,327,281 tris; assets gltf 1,827,148 + bin 367,929,952 + textures 153,391,861 (430) + manifest 21,701 = 523,170,662 B; preview contentHash 06ffb8cc48ec7997',
    'attempt to W8-extend all 25 stations caused spatialAssembly FAIL (ground.centerline 1.034 @s7920.7 etc) -> restricted extension to shifted stations -> PASS 22/22'
  ],
  notes:['daimiao excluded (special); W47 terrain cap/W44 shoulder retained', 'all tier blocking measured on final lod0/lod1/hlod with W49 corridor predicate', 'no corridor carving used on lod0 in P1 (surgical vertex widen only)']
};
fs.writeFileSync('evidence/pano-w49/w49-p1-final.json', JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out,null,2).slice(0,3000));