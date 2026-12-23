/**
 * pano-terrain-fusion-shots.mjs — capture station arrival screenshots for before/after evidence.
 *   PANO_W9_SHOTS=evidence/pano-w9/shots/before OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-terrain-fusion-shots.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const SHOT_DIR = resolve(ROOT, process.env.PANO_W9_SHOTS || 'evidence/pano-w9/shots/after')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const ids = world.attractions.filter((a) => a.stationId !== 'daimiao').map((a) => a.stationId)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await page.goto(BASE + '/?panorama=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
let ok = false; for (let i = 0; i < 900; i++) { try { if (await page.evaluate(() => window.__openworld?.state?.().ready)) { ok = true; break } } catch {} await page.waitForTimeout(100) }
console.log('ready', ok); if (!ok) process.exit(1)
await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(500)
let n = 0
for (const id of ids) {
  try {
    await page.evaluate(async (sid) => { await window.__openworld.enterStation(sid) }, id)
    for (let i = 0; i < 600; i++) { try { const s = await page.evaluate(() => window.__openworld.tour.snapshot()); if (s && s.mode === 'guided' && s.stationId === id && s.viewId === 'arrival' && s.transition && s.transition.active === false) break } catch {} await page.waitForTimeout(100) }
    await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(SHOT_DIR, id + '-arrival.png') })
    n++
  } catch (e) { console.log('ERR', id, String(e).slice(0, 200)) }
}
console.log('shots', n, '→', SHOT_DIR, 'errors', errs.slice(0, 3))
await browser.close()