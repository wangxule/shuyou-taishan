import fs from 'node:fs';
const PW='file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE='http://127.0.0.1:4180';
const V2=fs.readFileSync('public/data/world.v2.merged.json','utf8'); const V3=fs.readFileSync('public/data/world.v3.merged.json','utf8');
const SITES=(process.argv[2]||'1892.6,3153.4,3656.7').split(',').map(Number);
const OUT=process.argv[3]||'.tmp/pano-w48/probe-w48-preview-results.json';
fs.mkdirSync('.tmp/pano-w48/shots',{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11']});
const ctx=await browser.newContext({viewport:{width:1280,height:800}}); const page=await ctx.newPage();
const errs=[]; page.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,240)); }); page.on('pageerror',e=>errs.push('PE:'+String(e).slice(0,240)));
await page.route('**/data/world.v2.json*', r=>r.fulfill({status:200, contentType:'application/json', body:V2}));
await page.route('**/data/world.v3.json*', r=>r.fulfill({status:200, contentType:'application/json', body:V3}));
const t0=Date.now(); await page.goto(BASE+'/?quality=standard&w48prev='+Date.now(), {waitUntil:'domcontentloaded', timeout:120000});
let ready=false; for(let i=0;i<1500;i++){ try{ ready=await page.evaluate(()=>!!(window.__openworld&&window.__openworld.state().ready)); if(ready) break; }catch{} await page.waitForTimeout(200); }
console.log('ready', ready, 'after', Math.round((Date.now()-t0)/1000)+'s', errs.slice(0,3));
const out={mode:'route-intercept merged preview (all 66)', ready, bootMs:Date.now()-t0, sites:[], errs};
if(ready){ await page.evaluate(()=>window.__openworld.startForTest()); await page.waitForTimeout(800);
 const boot=await page.evaluate(()=>{ const ow=window.__openworld; const st=ow.state(); const ss=ow.siteStream(); let gate=null; try{ gate=window.__openworldApp.entryVistaSnapshot().landmarkGate; }catch(e){} return {s:st.s, loaded:st.streaming?.loaded, visualLoaded:st.streaming?.visualLoaded, pending:st.streaming?.pending, mergedStations:ss?.mergedStations?.length||0, ss: ss?{resident:ss.resident, loadedVisual:ss.loadedVisual, loadedCollision:ss.loadedCollision, failed:ss.failed}:null, errors:ow.errors().slice(0,5), gate}; });
 out.boot=boot; console.log('BOOT', JSON.stringify(boot).slice(0,800));
 for(const s of SITES){
  let info; try{ info=await page.evaluate(async(s)=>{ const ow=window.__openworld, app=window.__openworldApp; const t=performance.now(); ow.teleportAtS(s); try{ await app.zone.ensureCoverage(s); }catch(e){}
    let ok=false; while(performance.now()-t<300000){ const st=ow.state(); const vl=st.streaming?.visualLoaded||[]; const pd=st.streaming?.pending||[]; if(pd.length===0 && vl.length>0){ ok=true; break; } await new Promise(r=>setTimeout(r,500)); }
    const loadMs=Math.round(performance.now()-t); await new Promise(r=>setTimeout(r,800)); const g=app.zone.guide; const q=g.atS(s); ow.setView(Math.atan2(q.tx,q.tz), -0.03); try{ ow.gameplaySetTime({hour:10,minute:0}); ow.gameplaySetWeather('clear'); }catch(e){} await new Promise(r=>setTimeout(r,1200));
    const st=ow.state(); const ss=ow.siteStream(); const sc=app.scene; let en=0; for(const m of sc.meshes) if(m.isEnabled()&&m.isVisible) en+=Math.round((m.getTotalIndices?m.getTotalIndices():0)/3);
    return {ok, loadMs, s:+st.s.toFixed(1), loaded:st.streaming?.loaded, visualLoaded:st.streaming?.visualLoaded, pending:st.streaming?.pending, mergedStations:ss?.mergedStations?.length, loadedVisual:ss?.loadedVisual, loadedCollision:ss?.loadedCollision, failed:ss?.failed, enTri:en, sceneMeshes:sc.meshes.length, materials:sc.materials.length, textures:sc.textures.length, errors:ow.errors().slice(0,5)};
  }, s); }catch(e){ info={err:String(e).slice(0,300)}; }
  if(!info.err) await page.screenshot({path:'.tmp/pano-w48/shots/w48-'+s+'.png'});
  let walk={err:'skipped'}; if(!info.err) walk=await page.evaluate(async(s)=>{ const ow=window.__openworld; ow.teleportAtS(Math.max(0,s-0.8)); await new Promise(r=>setTimeout(r,500)); try{ const r=await ow.simulate(0.9,{lookAhead:2}); return {startS:+r.startS.toFixed(2), endS:+r.endS.toFixed(2), groundedTicks:r.groundedTicks, ungroundedTicks:r.ungroundedTicks, fallRespawns:r.fallRespawns, stuck:r.stuck, stuckAtS:r.stuckAtS!=null?+r.stuckAtS.toFixed(1):null}; }catch(e){ return {err:String(e).slice(0,200)}; } }, s).catch(e=>({err:String(e).slice(0,200)}));
  out.sites.push({...info, walk}); console.log('SITE', s, JSON.stringify({ok:info.ok, loadMs:info.loadMs, enTri:info.enTri, ms:info.mergedStations, lv:info.loadedVisual, lc:info.loadedCollision, loaded:info.loaded, walk, err:info.err, errs:errs.slice(0,2)}).slice(0,700));
 }
}
out.errs=errs.slice(0,10); fs.writeFileSync(OUT, JSON.stringify(out,null,1)); await browser.close();