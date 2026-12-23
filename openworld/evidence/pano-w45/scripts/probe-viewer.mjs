import fs from 'node:fs';
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs';
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { chromium } = await import(PW);
const VIEWS = JSON.parse(process.argv[2]);
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] });
const out = [];
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.w || 1280, height: v.h || 800 } });
  const page = await ctx.newPage();
  const errs = []; page.on('console', m => { if (m.type()==='error') errs.push(m.text().slice(0,300)); }); page.on('pageerror', e => errs.push(String(e).slice(0,300)));
  const url = 'http://127.0.0.1:4198/.tmp/pano-w45/viewer.html?' + new URLSearchParams(v.query).toString();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  try { await page.waitForFunction(() => window.__w45ready === true, { timeout: 180000 }); } catch(e) { console.log('TIMEOUT', v.name, errs.slice(0,5)); }
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => window.__w45stats ? window.__w45stats() : null);
  if (v.shot) await page.screenshot({ path: v.shot });
  out.push({ name: v.name, stats: st, errs });
  console.log('VIEW', v.name, JSON.stringify(st ? {load:st.load, scene:st.scene, memMB: st.memory.after? Math.round(st.memory.after/1048576):null, fps: Math.round(st.fps)} : null), 'errs', errs.length, errs.slice(0,2));
  await ctx.close();
}
fs.writeFileSync('.tmp/pano-w45/probe-viewer-results.json', JSON.stringify(out, null, 1));
await browser.close();