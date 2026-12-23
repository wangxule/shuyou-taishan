import fs from 'node:fs'; import crypto from 'node:crypto';
const sha16=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0,16);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const w4=read('public/data/world.v4.json');
const v2v=read('test-results/world-v2-validation.json'), v3v=read('evidence/pano-w37/world-v3-validation.json'), v4v=read('evidence/pano-w37/world-v4-validation.json');
const sa=read('evidence/pano-w31/spatial-assembly.json'), sh=read('evidence/pano-w44/shoulder-validation.json');
const pv=read('evidence/pano-w48/preview-validation.json'), me=read('evidence/pano-w48/merged-preview-e2e.json');
const w37=read('evidence/pano-w37/pano-w37-interiors-e2e.json'), w31=read('evidence/pano-w31/pano-w31-spatial-assembly-e2e.json');
const st=read('evidence/pano-w37/static-audit.json'), w26=read('evidence/pano-w26/w26-audit.json'), w32=read('evidence/pano-w32/gongbei-climb-e2e.json');
const meta=read('public/data/world.v2.merged.meta.json');
const out={schemaVersion:'w49-p1b-final-1',generatedAt:new Date().toISOString(),contentHash:w4.contentHash,
  v2:sha16('public/data/world.v2.json'), v3:sha16('public/data/world.v3.json'), v4:sha16('public/data/world.v4.json'),
  attractions:sha16('world-src/panorama/attractions.json'), attrHash:w4.attractionsHash, interiors:w4.interiors.contentHash,
  union:w4.walkableUnion.contentHash, unionManifest:w4.walkableUnion.manifestSha16, unionManifestFile:sha16('public/data/spatial/walkable-union.json'),
  shoulder:sha16('public/data/spatial/shoulder/w44-shoulder-manifest.json'), routeStations:sha16('world-src/route-stations.json'),
  spatialGraph:sha16('world-src/spatial/spatial-graph.json'), pwaChapters:sha16('public/pwa-chapters.json'),
  mergedPreview:meta.mergedContentHash, merged:{contentHash:meta.mergedContentHash, tris:4327281, assets:meta.actualAssetBytes},
  validators:{worldV2:v2v.errors.length===0?'PASS':'FAIL',worldV3:v3v.errors.length===0?'PASS':'FAIL',worldV4:v4v.errors.length===0?'PASS':'FAIL',spatialAssembly:sa.verdict+' '+sa.summary.passed+'/'+sa.summary.checks,w44:sh.verdict+' '+sh.summary.passed+'/'+sh.summary.checks,w48Preview:pv.pass?'PASS':'FAIL',w48MergedE2E:me.passed+'/'+me.total,w37InteriorsE2E:w37.passed+'/'+(w37.passed+w37.failed),w37StaticAudit:st.passed+'/'+(st.passed+st.failed),w31SpatialE2E:w31.verdict+' '+w31.summary.passed+'/'+w31.summary.checks,w32GongbeiE2E:w32.passed+'/'+(w32.passed+w32.failed),w26StreetAuditConflicts:w26.after.conflictCount},
  w49P1bChanges:[
    'W26: trimmed yitianmen:boundary:wall:34..41 (8 walls) from BOTH yitianmen + hongmengong collision.json (80->72 boundary walls; proxy 89->81, 109->101); ground/shell/tree unchanged; collision sha yitianmen 957ef025a52bf25f / hongmengong 6e710d8e35d9d992; w26-audit conflicts 18->0 (bays L/R-31..39 s1808.65..1841.621)',
    'W37: interiors rebuilt by content-interiors -> interiorsContentHash 2d00039554336e45 (hutian-tea relocated side -1 at same s 5457.4 => roomBodyFreeOfUnionSolids 0/6720; hongmen-tea flush-step ramp fix walkIn restored); static audit 182/182; W37 e2e 180/180',
    'W32: world-unify carved riguanfeng shell 328 tris in box x[-1698.3,-1694.7] y[1536.4,1538.5] z[-6832.6,-6828.4] (scripts/w49-riguanfeng-shell-carve.mjs); shell count synced in manifest (8753->8425); W32 gongbei climb e2e 9/9',
    'full chain re-run: union b4935389 -> shoulder 03163734 -> world-v4 -> rebind-w43-w44 -> attractions rebind (attrHash fce248130a950738) -> hlod sync -> nav rebuild+loop -> contentHash 2933e1e9751910ba -> route-stations -> pwa-chapters -> merged all-66 c6a6aaf899af0ae1',
    'merged all-66 rebuilt: 4,327,281 tris; assets gltf 1,827,148 + bin 367,929,952 + textures 153,391,861 (430) + manifest 21,719 = 523,170,680 B',
    'also fixed: w49-p1-rebind-attractions shell-count sync (no accidental daimiao budget change: reverted)'
  ],
  notes:['daimiao unchanged special; W47 terrain cap/W44 shoulder retained', 'tier blocking after P1 (lod0/lod1/hlod=0 for 25 non-daimiao) unchanged in P1b (no LOD geometry change)', 'previous P1a FINAL d4d2645805275576 archived as w49-p1a-final-d4d2.json (superseded)']
};
fs.writeFileSync('evidence/pano-w49/w49-p1b-final.json', JSON.stringify(out,null,2)+'\n');
if(fs.existsSync('evidence/pano-w49/w49-p1-final.json') && !fs.existsSync('evidence/pano-w49/w49-p1a-final-d4d2.json')) fs.copyFileSync('evidence/pano-w49/w49-p1-final.json','evidence/pano-w49/w49-p1a-final-d4d2.json');
fs.writeFileSync('evidence/pano-w49/w49-p1-final.json', JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out.validators)); console.log(out.contentHash, out.v2, out.v3, out.v4, out.attractions, out.attrHash, out.union, out.unionManifest, out.shoulder, out.routeStations, out.mergedPreview, out.interiors);
