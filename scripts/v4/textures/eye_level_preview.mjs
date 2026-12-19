import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const out = process.argv[2] || 'D:/project/opensource/shuyou-taishan/public/v4/textures/preview-eye-level.png'
const view = process.argv[3] || 'wide'
const b = await chromium.launch({ executablePath: 'C:/Users/xulew/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe', headless: true, args: ['--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.on('console', m => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)) })
p.on('pageerror', e => console.log('pageerror', String(e).slice(0, 500)))
await p.goto('http://127.0.0.1:4174/v4/textures/preview/eye-level.html?view=' + view, { waitUntil: 'domcontentloaded' })
let ok = false
for (let i = 0; i < 100; i++) { if (await p.evaluate(() => window.__eyeReady === true)) { ok = true; break } await p.waitForTimeout(300) }
if (!ok) console.log('WARN not ready')
await p.waitForTimeout(900)
await p.screenshot({ path: out, timeout: 180000 })
console.log('shot', out, await p.evaluate(() => window.__eyeInfo || null))
await b.close()