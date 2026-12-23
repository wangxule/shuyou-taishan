import fs from 'node:fs';
const PW = 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const cases = JSON.parse(process.argv[2]);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11'] });
const out=[];
for(const c of cases){
 const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
 const errs=[]; page.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,300)); }); page.on('pageerror', e=>errs.push(String(e).slice(0,300)));
 await page.goto('http://127.0.0.1:4180/.tmp/pano-w46/viewer.html?'+new URLSearchParams(c).toString(), {waitUntil:'domcontentloaded', timeout:120000});
 try { await page.waitForFunction(()=>window.__w46ready===true, {timeout:180000}); } catch(e){ console.log('TIMEOUT', c.name, errs.slice(0,3)); }
 await page.waitForTimeout(1200);
 const st = await page.evaluate(()=>window.__w46stats?window.__w46stats():null);
 if(c.shot) await page.screenshot({path:c.shot});
 out.push({name:c.name, st, errs}); console.log('CASE', c.name, JSON.stringify(st), 'errs', errs.length, errs.slice(0,2));
 await page.close();
}
fs.writeFileSync('.tmp/pano-w46/probe-merged-results.json', JSON.stringify(out,null,1));
await browser.close();