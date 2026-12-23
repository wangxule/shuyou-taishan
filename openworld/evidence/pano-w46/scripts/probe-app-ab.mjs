import fs from 'node:fs'; import crypto from 'node:crypto';
const sha16 = (str) => crypto.createHash('sha256').update(str).digest('hex').slice(0,16);
const PW='file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE='http://127.0.0.1:4180';
const recBytes=fs.statSync('.tmp/pano-w46/proto-pilot/full-009.merged.glb').size;
const GJ=JSON.parse(fs.readFileSync('.tmp/pano-w46/proto-pilot/full-009.merged.gltf','utf8')); let TRI=0; for(const mm of GJ.meshes||[]) for(const pp of mm.primitives||[]) if(pp.indices!=null) TRI+=Math.round(GJ.accessors[pp.indices].count/3); console.log('merged TRI=', TRI);
const browser=await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11'] });
async function run(mode){
 const ctx=await browser.newContext({viewport:{width:1280,height:800}}); const page=await ctx.newPage();
 const errs=[]; page.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,240)); }); page.on('pageerror',e=>errs.push(String(e).slice(0,240)));
 if(mode==='merged'){
   await page.route('**/data/world.v2.json*', async route=>{
     const resp=await route.fetch(); const j=await resp.json();
     const cell=j.routes.find(r=>r.id==='full').cells.find(c=>c.id==='full-009');
     cell.layers.visual.records=[{schemaVersion:'gltf2',triangles:TRI,url:'../.tmp/pano-w46/proto-pilot/full-009.merged.glb',bytes:recBytes}];
     cell.layers.visual.triangles=TRI; cell.layers.visual.bytes=recBytes;
     if(cell.stats){ cell.stats.visualBytes=recBytes; cell.stats.triangles=TRI; }
     j.contentHash = sha16(JSON.stringify(j.routes));
     console.log('  patched contentHash ->', j.contentHash);
     await route.fulfill({status:200, contentType:'application/json', body:JSON.stringify(j)});
   });
 }
 await page.goto(BASE+'/?quality=standard&w46ab='+mode+'-'+Date.now(), {waitUntil:'domcontentloaded', timeout:120000});
 let ready=false; for(let i=0;i<900;i++){ try{ ready=await page.evaluate(()=>!!(window.__openworld&&window.__openworld.state().ready)); if(ready) break; }catch{} await page.waitForTimeout(200); }
 console.log('  after wait ready=', ready, 'errs', JSON.stringify(errs.slice(0,8)));
 if(!ready){ console.log('  page state', await page.evaluate(()=>JSON.stringify({hasOw: !!window.__openworld, hasApp: !!window.__openworldApp, text: document.body.innerText.slice(0,300)}))); await ctx.close(); return {mode, ready:false, errs}; }
 await page.evaluate(()=>window.__openworld.startForTest()); await page.waitForTimeout(700);
 if(mode==='merged'){
   const d=await page.evaluate(()=>{ const app=window.__openworldApp; const res=window.__openworld.siteStream(); app.siteRuntimeRequested=false; let n=0; for(const id of [...(app.siteStreamResident||[])]){ try{ app.unloadSiteRuntime(id); n++; }catch(e){} } if(app.siteStreamResident) app.siteStreamResident.clear(); if(app.siteStreamPins) app.siteStreamPins.clear(); return {unloaded:n, resident:res?.resident||[], loadedVisual:res?.loadedVisual||[]}; });
   console.log('  merged: disabled siteStream', JSON.stringify(d));
   await page.waitForTimeout(300);
 }
 const info=await page.evaluate(async(s)=>{ const app=window.__openworldApp; const tA=performance.now(); const heap0=performance.memory?performance.memory.usedJSHeapSize:null; window.__openworld.teleportAtS(s); await app.zone.ensureCoverage(s); await new Promise(r=>setTimeout(r,600)); const g=app.zone.guide; const q=g.atS(s); window.__openworld.setView(Math.atan2(q.tx,q.tz),-0.03); await new Promise(r=>setTimeout(r,900));
    // wait for visual to settle (up to 30s): loaded includes full-009 & pending empty
    const t0=Date.now(); while(Date.now()-t0<30000){ const st=window.__openworld.state(); const pend=st.streaming?.pending||[]; const loaded=st.streaming?.loaded||[]; if(loaded.includes('full-009') && !pend.length) break; await new Promise(r=>setTimeout(r,200)); } const tB=performance.now();
     await new Promise(r=>setTimeout(r,600)); const st=window.__openworld.state(); const ss=window.__openworld.siteStream(); return {s:st.s, x:+st.x.toFixed(1), y:+st.y.toFixed(1), z:+st.z.toFixed(1), loaded:st.streaming?.loaded||[], visualLoaded:st.streaming?.visualLoaded||[], siteResident:ss?.resident||[], siteLoadedVisual:ss?.loadedVisual||[], timeTeleportToVisualMs: Math.round(tB-tA), heapBeforeMB: heap0?Math.round(heap0/1048576):null, heapAfterMB: performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null, perf: window.__openworld.perf()}; }, 1892.6);
 await page.waitForTimeout(700);
 console.log('  waiting done, loaded', JSON.stringify(info.loaded), 'visualLoaded', JSON.stringify(info.visualLoaded));
 const sc=await page.evaluate(()=>{ const sc=window.__openworldApp.scene; let en=0, vis=0, n=0; for(const m of sc.meshes){ const t=Math.round((m.getTotalIndices?m.getTotalIndices():0)/3); if(m.isEnabled()&&m.isVisible){ en+=t; vis++; } n++; } return {sceneMeshes:sc.meshes.length, enabledVisibleTri:en, enabledVisibleMeshes:vis, materials:sc.materials.length, textures:sc.textures.length, errors:window.__openworld.errors().slice(0,5)}; });
 const perfA=await page.evaluate(()=>window.__openworld.perf()); await page.waitForTimeout(2600); const perfB=await page.evaluate(()=>window.__openworld.perf()); const steadyFps=+(((perfB.renderFrames-perfA.renderFrames)/Math.max(0.001,(perfB.elapsedSec-perfA.elapsedSec))).toFixed(1));
 const shot='.tmp/pano-w46/shots/ab-'+mode+'-1892.6.png'; await page.screenshot({path:shot});
 const st=await page.evaluate(()=>window.__openworld.state());
 console.log('RUN',mode, JSON.stringify({...info, steadyFps, ...sc, shot, errs:errs.slice(0,5)}));
 await ctx.close(); return {mode, info, steadyFps, sc, errs};
}
const modes = process.argv[2] ? process.argv[2].split(',') : ['baseline','merged']; const results=[]; for (const m of modes) results.push(await run(m));
fs.writeFileSync(process.argv[3] || '.tmp/pano-w46/probe-app-ab-results.json', JSON.stringify(results,null,1));
await browser.close();