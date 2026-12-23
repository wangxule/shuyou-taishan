import fs from 'node:fs';
const PW='file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE='http://127.0.0.1:4180';
const SITES=[[1892.6,'full-009'],[3153.4,'full-015'],[3656.7,'full-018'],[9168.2,'full-061']];
const P4=fs.readFileSync('.tmp/pano-w46/pilot4/world.v2.embedded.json','utf8');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11']});
async function run(mode){
 const ctx=await browser.newContext({viewport:{width:1280,height:800}}); const page=await ctx.newPage();
 const errs=[]; page.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,240)); }); page.on('pageerror',e=>errs.push('PE:'+String(e).slice(0,240)));
 if(mode==='pilot4') await page.route('**/data/world.v2.json*', route=>route.fulfill({status:200, contentType:'application/json', body:P4}));
 await page.goto(BASE+'/?quality=standard&w46p4='+mode+'-'+Date.now(), {waitUntil:'domcontentloaded', timeout:120000});
 let ready=false; for(let i=0;i<900;i++){ try{ ready=await page.evaluate(()=>!!(window.__openworld&&window.__openworld.state().ready)); if(ready) break; }catch{} await page.waitForTimeout(200); }
 console.log(mode, 'ready', ready, 'errs', errs.slice(0,3));
 if(!ready){ await ctx.close(); return {mode, ready:false, errs}; }
 await page.evaluate(()=>window.__openworld.startForTest()); await page.waitForTimeout(800);
 const sites=[];
 for(const [s,targetCell] of SITES){
  let info;
  try { info=await page.evaluate(async({s,targetCell})=>{
    const ow=window.__openworld, app=window.__openworldApp;
    const t0=performance.now(); ow.teleportAtS(s); await app.zone.ensureCoverage(s);
    let ok=false; while(performance.now()-t0<90000){ const st=ow.state(); const vl=st.streaming?.visualLoaded||[]; const pend=st.streaming?.pending||[]; if(vl.includes(targetCell) && pend.length===0){ ok=true; break; } await new Promise(r=>setTimeout(r,200)); }
    const loadMs=Math.round(performance.now()-t0); await new Promise(r=>setTimeout(r,500));
    const g=app.zone.guide; const q=g.atS(s); ow.setView(Math.atan2(q.tx,q.tz), -0.03); try{ ow.gameplaySetTime({hour:10,minute:0}); ow.gameplaySetWeather('clear'); }catch(e){} await new Promise(r=>setTimeout(r,1100));
    const st=ow.state(); const ss=ow.siteStream(); const sc=app.scene; let en=0,n=0; for(const m of sc.meshes){ const t=Math.round((m.getTotalIndices?m.getTotalIndices():0)/3); if(m.isEnabled()&&m.isVisible){ en+=t; n++; } }
    return { ok, loadMs, s:st.s, grounded:st.grounded, loaded:st.streaming?.loaded||[], visualLoaded:st.streaming?.visualLoaded||[], mergedStations:ss?.mergedStations||[], resident:ss?.resident||[], siteLoadedVisual:ss?.loadedVisual||[], siteLoadedCollision:ss?.loadedCollision||[], failed:ss?.failed||{}, enTri:en, visibleMeshes:n, sceneMeshes:sc.meshes.length, materials:sc.materials.length, textures:sc.textures.length, errors:ow.errors().slice(0,5) };
  }, {s, targetCell}); } catch(e){ info={err:String(e).slice(0,300)}; }
  if(!info.err) await page.screenshot({path:'.tmp/pano-w46/shots/pilot4-'+mode+'-'+s+'.png'});
  let walk={err:'skipped'}; if(!info.err) walk=await page.evaluate(async(s)=>{ const ow=window.__openworld; ow.teleportAtS(Math.max(0,s-0.8)); await new Promise(r=>setTimeout(r,300)); try{ const r=await ow.simulate(0.9,{lookAhead:2}); return {startS:+r.startS.toFixed(2), endS:+r.endS.toFixed(2), groundedTicks:r.groundedTicks, ungroundedTicks:r.ungroundedTicks, fallRespawns:r.fallRespawns, stuck:r.stuck, stuckAtS:r.stuckAtS!=null?+r.stuckAtS.toFixed(1):null}; }catch(e){ return {err:String(e).slice(0,200)}; } }, s).catch(e=>({err:String(e).slice(0,200)}));
  sites.push({...info, walk});
  console.log(mode, s, JSON.stringify({ok:info.ok, loadMs:info.loadMs, enTri:info.enTri, merged:info.mergedStations, siteVL:info.siteLoadedVisual, siteVC:info.siteLoadedCollision, streamVL:info.visualLoaded, walk, err:info.err, errs:errs.slice(0,2)}));
 }
 await ctx.close(); return {mode, ready:true, sites, errs};
}
const out=[]; for(const modeName of (process.argv[2]||'baseline,pilot4').split(',')) out.push(await run(modeName));
fs.writeFileSync(process.argv[3]||'.tmp/pano-w46/probe-pilot4-results.json', JSON.stringify(out,null,1));
await browser.close();