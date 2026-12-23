import fs from 'node:fs';
const PW='file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11']});
async function probe(q){ const ctx=await browser.newContext({viewport:{width:1280,height:800}}); const page=await ctx.newPage(); const errs=[]; page.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200)); }); page.on('pageerror',e=>errs.push('PE:'+String(e).slice(0,200)));
  await page.goto('http://127.0.0.1:4180/?quality=standard&'+q+'&w48chk='+Date.now(), {waitUntil:'domcontentloaded', timeout:120000});
  let ready=false; for(let i=0;i<900;i++){ try{ ready=await page.evaluate(()=>!!(window.__openworld&&window.__openworld.state().ready)); if(ready) break; }catch{} await page.waitForTimeout(200); }
  let info={q, ready}; if(ready){ await page.waitForTimeout(500); info=await page.evaluate(()=>{ const app=window.__openworldApp, ow=window.__openworld; const ss=ow.siteStream(); return { q:location.search, title:document.title, worldHash:app.worldDb.manifest.contentHash, mergedWorldRequested: !!app.mergedWorldRequested, mergedStations:ss?ss.mergedStations.length:-1, errors:ow.errors().slice(0,3), loaded:ow.state().streaming?.loaded, visualLoaded:ow.state().streaming?.visualLoaded }; }); info.q=q; info.ready=ready; info.errs=errs.slice(0,3); }
  await ctx.close(); return info; }
const def=await probe('w48default=1'); console.log('DEFAULT', JSON.stringify(def));
const mer=await probe('merged=1'); console.log('MERGED ', JSON.stringify(mer));
fs.writeFileSync('.tmp/pano-w48/probe-w48-default-vs-merged.json', JSON.stringify({default:def, merged:mer},null,1)); await browser.close();