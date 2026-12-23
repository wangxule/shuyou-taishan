import fs from 'node:fs';
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { chromium } = await import(PW);
const BASE = 'http://127.0.0.1:4198';
const SITES = (process.argv[2] || '0,600,1000,1850,3000,5000,7000,8500,9500,9880').split(',').map(Number);
const OUT = process.argv[3] || '.tmp/pano-w45/probe-sites-baseline-settled.json';
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errs=[]; page.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,200)); }); page.on('pageerror', e => errs.push(String(e).slice(0,200)));
const t0=Date.now();
await page.goto(BASE + '/?quality=standard&w45sites=' + Date.now(), { waitUntil: 'domcontentloaded' });
let ready=false; while(Date.now()-t0<180000){ try { ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); } catch {} if(ready) break; await page.waitForTimeout(400); }
console.log('ready', ready, 'ms', Date.now()-t0);
await page.evaluate(() => window.__openworld.startForTest());
await page.waitForTimeout(1000);
const results=[];
for (const s of SITES) {
  const t1=Date.now();
  const r = await page.evaluate(async (s) => {
    const app=window.__openworldApp; const ow=window.__openworld;
    ow.teleportAtS(s);
    try { await app.zone.ensureCoverage(s); } catch(e) {}
    // wait for streaming + site window settle
    const deadline=Date.now()+45000;
    while (Date.now()<deadline) {
      const st=ow.state(); const ss=ow.siteStream();
      const loaded=st.streaming?.loaded||[]; const pend=st.streaming?.pending||[];
      const cur=st.streaming?.current; const busy=(ss?.loading?.length||0)>0;
      if (!pend.length && !busy && loaded.length>=2) break;
      await new Promise(r=>setTimeout(r,150));
    }
    // teleportHoldMs=5000 + evictGraceMs=2000: wait for the teleport hold to expire so evicted cells actually unload
    await new Promise(r=>setTimeout(r,8500));
    const _st=ow.state(); const _ld=_st.streaming?.loaded||[]; const _pend=_st.streaming?.pending||[];
    const sc=app.scene; let tot=0, vis=0, en=0, enTri=0, meshes=0;
    const byCat={}; const names=[];
    for (const m of sc.meshes) { const tri=Math.round(m.getTotalIndices()/3); tot+=tri; meshes++;
      if (m.isEnabled() && m.isVisible) { vis+=tri; en++; }
      let cat='other'; const md=m.metadata||{}; const nm=m.name||'';
      if (md.landscape) cat=md.role||'landscape';
      else if (md.collisionTempMesh) cat='collisionTempMesh';
      else if (m.name?.startsWith('colmesh:')) cat='collisionTempMesh';
      else if (/^(colmesh|collisionTemp)/i.test(nm)) cat='collisionTempMesh';
      else if (/landmark|LOD|daimiao|lod0|lod1/i.test(nm)) cat='landmark?';
      else cat='other';
      byCat[cat]=byCat[cat]||{n:0,tri:0,enTri:0}; byCat[cat].n++; byCat[cat].tri+=tri; if (m.isEnabled()&&m.isVisible) byCat[cat].enTri+=tri;
    }
    const enTriReal=Object.values(byCat).reduce((a,b)=>a+(b.enTri||0),0);
    const st=ow.state();
    return { s, actualS: st.s, loaded: st.streaming?.loaded||[], loadedBytes: st.streaming?.loadedBytes||0, pending: st.streaming?.pending||[], siteStream: {resident: ow.siteStream()?.resident||[], loadedVisual: ow.siteStream()?.loadedVisual||[]}, meshCount: meshes, totalTri: tot, enabledVisibleTri: enTriReal, byCat, perf: ow.perf(), memory: performance.memory? {used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize}:null, landscape: (()=>{const l=ow.landscape(); return l? {tier:l.tier, terrain:l.terrain? {triangles:l.terrain.triangleCount, meshCount:l.terrain.meshCount, benchTriangles:l.terrain.benchTriangleCount, zoneCount: l.terrain.zoneMeshCount}:null, veg: l.vegetation? {visibleTriangles:l.vegetation.visibleTriangles, instanceCount:l.vegetation.instanceCount}:null}:null})(), city: ow.cityStreet()? {chunks: ow.cityStreet().chunks?.map(c=>({id:c.id,state:c.state,tri:c.triangles,meshes:c.meshes}))}:null, streetC: ow.streetCMainline()? {chunks: ow.streetCMainline().chunks?.map(c=>({id:c.id,state:c.state,tri:c.triangles,meshes:c.meshes}))}:null };
  }, s);
  r.wallMs=Date.now()-t1; results.push(r);
  console.log('SITE', s, JSON.stringify({loaded:r.loaded, loadedBytes:r.loadedBytes, tri:r.totalTri, enTri:r.enabledVisibleTri, meshCount:r.meshCount, site:r.siteStream, perf:{avgFps:r.perf?.avgFps,p50:r.perf?.p50FrameMs,p95:r.perf?.p95FrameMs}, mem:r.memory?Math.round(r.memory.used/1048576):null, wallMs:r.wallMs}));
  await page.screenshot({ path: '.tmp/pano-w45/baseline-settled-s' + s + '.png' });
}
fs.writeFileSync(OUT, JSON.stringify({sites:results, errs}, null, 1));
console.log('errors', errs.length, errs.slice(0,10));
await browser.close();