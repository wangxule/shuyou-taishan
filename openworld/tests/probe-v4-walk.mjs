/** M13 v4 walk probe: smoke range (8252→8340) + extended v4 stairs range. */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, process.env.V4_EVIDENCE || 'evidence/m13-v4')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = [], pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
await page.goto(`${BASE}/?zone=stairs&quality=standard&run=${Date.now()}`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 120000 })
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(300)
const init = await page.evaluate(() => window.__openworld.state())
const smoke = await page.evaluate(() => window.__openworld.simulate(65, { stopAt: 8340 }))
const mid = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, y: w.y, streaming: { current: w.streaming.current, loaded: w.streaming.loaded, cells: w.streaming.cells } } })
await page.screenshot({ path: resolve(OUT, 'v4-stairs-8340-after-smoke-walk.png') })
const extended = await page.evaluate(() => window.__openworld.simulate(240, { stopAt: 8889.5 }))
const end = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, y: w.y, fallRespawns: w.fallRespawns, streaming: { current: w.streaming.current, loaded: w.streaming.loaded, cells: w.streaming.cells } } })
await page.screenshot({ path: resolve(OUT, 'v4-stairs-extended-walk-end.png') })
const out = { init: { zone: init.zone, s: init.s, routeMaxS: init.routeMaxS, stats: init.stats }, smoke: { ok: smoke.ok, startS: smoke.startS, endS: smoke.endS, fallRespawns: smoke.fallRespawns, stuck: smoke.stuck, simulatedTicks: smoke.simulatedTicks }, mid, extended: { ok: extended.ok, startS: extended.startS, endS: extended.endS, fallRespawns: extended.fallRespawns, stuck: extended.stuck, stuckAtS: extended.stuckAtS, simulatedTicks: extended.simulatedTicks }, end, consoleErrors, pageErrors }
await writeFile(resolve(OUT, 'v4-walk-report.json'), JSON.stringify(out, null, 2) + '\n')
console.log(JSON.stringify(out, null, 2))
await browser.close()