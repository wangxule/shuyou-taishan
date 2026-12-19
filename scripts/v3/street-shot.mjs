/**
 * M11-C1 street screenshot capture (dev-time helper, Playwright + local Chromium).
 * Requires the Vite dev server serving public/ on 127.0.0.1:4174 (as used by other M11 shots).
 *   node scripts/v3/street-shot.mjs [baseUrl]
 * Writes docs/v2/screenshots/m11-street-1440*.png at 1440x900.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'docs', 'v2', 'screenshots')
const BASE = process.argv[2] || 'http://127.0.0.1:4174'
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Users/xulew/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe'

const SHOTS = [
  { view: 'street', file: 'm11-street-1440.png', debug: false, wait: 1400 },
  { view: 'aerial', file: 'm11-street-1440-aerial.png', debug: false, wait: 1400 },
  { view: 'shop', file: 'm11-street-1440-shop.png', debug: false, wait: 1400 },
  { view: 'portal-yitianmen', file: 'm11-street-1440-portal.png', debug: false, wait: 1400 },
  { view: 'street', file: 'm11-street-1440-colliders.png', debug: true, wait: 1400 },
]

const { chromium } = await import(PW)
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.type(), t.slice(0, 300)) })
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 500)))
await page.goto(BASE + '/v3/street/index.html?view=street', { waitUntil: 'domcontentloaded' })
let ready = false
for (let i = 0; i < 120; i++) { ready = await page.evaluate(() => !!window.__streetReady); if (ready) break; await page.waitForTimeout(500) }
if (!ready) { console.log('NOT READY', await page.evaluate(() => window.__streetError || 'no error')); await page.screenshot({ path: join(OUT, 'm11-street-failed.png') }); await browser.close(); process.exit(1) }
console.log('viewer ready:', await page.evaluate(() => ({ view: window.__streetView, tris: window.__streetManifest.files.fullGlb.tris, trisGap: window.__streetManifest.files.gapGlb.tris })))

for (const sh of SHOTS) {
  await page.evaluate((a) => { window.__streetSetView(a.v); window.__streetSetDebug(a.d) }, { v: sh.view, d: sh.debug })
  await page.waitForTimeout(sh.wait)
  await page.screenshot({ path: join(OUT, sh.file), timeout: 180000 })
  console.log('shot', sh.file)
}
await browser.close()
console.log('done')