const PW = 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const { chromium } = await import(PW)
const url = process.argv[2] || 'http://127.0.0.1:4180/?zone=stairs&quality=standard'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.on('console', m => { if (m.type() !== 'log' && m.type() !== 'debug') console.log('[console]', m.type(), m.text().slice(0, 400)) })
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 600)))
page.on('requestfailed', r => console.log('[reqfail]', r.url().slice(-120), r.failure()?.errorText))
let n=0; page.on('response', r => { n++; const u=r.url(); if (u.includes('/data/')) console.log('[resp]', r.status(), u.split('/data/')[1]?.slice(0,100)) })
await page.goto(url, { waitUntil: 'domcontentloaded' })
const t0=Date.now()
for (let i=0;i<16;i++) { await page.waitForTimeout(5000); let st=null; try { st=await page.evaluate(() => ({ has: !!window.__openworld, ready: window.__openworld?.state().ready, phase: document.getElementById('load-phase')?.textContent, pct: document.getElementById('load-percent')?.textContent, fatal: !document.getElementById('fatal-layer')?.classList.contains('is-hidden'), fatalMsg: document.getElementById('fatal-message')?.textContent?.slice(0,500), detail: document.getElementById('load-detail')?.textContent })) } catch(e) { st={err:String(e).slice(0,150)} } console.log('t+' + Math.round((Date.now()-t0)/1000) + 's', JSON.stringify(st), 'resp', n); if (st.ready || st.fatal) break }
await page.screenshot({ path: 'evidence/m22-v4/debug.png' })
await browser.close()