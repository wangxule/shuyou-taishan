import fs from 'node:fs';
const PW='file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11']});
const page=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
const errs=[]; page.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200)); }); page.on('pageerror',e=>errs.push(String(e).slice(0,200)));
const t0=Date.now(); await page.goto('http://127.0.0.1:4180/.tmp/pano-w46/viewer-all.html', {waitUntil:'domcontentloaded', timeout:120000});
try { await page.waitForFunction(()=>window.__w46allready===true, null, {timeout:300000}); } catch(e){ console.log('WAIT ERR after', Date.now()-t0, String(e).slice(0,300)); try { console.log('state now', await page.evaluate(()=>({ready: window.__w46allready, all: window.__w46all?window.__w46all():null}))); } catch(ee){ console.log('eval err', String(ee).slice(0,200)); } }
await page.waitForTimeout(1000);
const st=await page.evaluate(()=>window.__w46all?window.__w46all():null);
let steady=null;
if(st){ steady=await page.evaluate(async()=>{ const t0=performance.now(); let last=t0; const gaps=[]; await new Promise(res=>{ const tick=t=>{ gaps.push(t-last); last=t; if(t-t0<3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); }); gaps.shift(); gaps.sort((a,b)=>a-b); const sum=gaps.reduce((a,b)=>a+b,0); return {frames:gaps.length, avgMs:+(sum/gaps.length).toFixed(1), p50:+gaps[Math.floor(gaps.length*0.5)].toFixed(1), p95:+gaps[Math.floor(gaps.length*0.95)].toFixed(1), avgFps:+(1000/(sum/gaps.length)).toFixed(1)}; });
 await page.screenshot({path:'.tmp/pano-w46/shots/all66-material-aerial.png'}); }
console.log('ALL66', JSON.stringify({wallMs:Date.now()-t0, ...st, steady, errs:errs.slice(0,5)}));
fs.writeFileSync('.tmp/pano-w46/probe-all66.json', JSON.stringify({wallMs:Date.now()-t0, stats:st, steady, errs},null,1));
await browser.close();