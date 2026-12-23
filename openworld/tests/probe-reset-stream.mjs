import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const STREAMER_QS = process.env.STREAMER === 'v2' ? '&streamer=v2' : ''
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
await page.goto(`${BASE}/?zone=street&quality=standard${STREAMER_QS}`, { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 200; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)) break; await page.waitForTimeout(200) }
await page.evaluate(() => window.__openworld.startForTest())
const walk = await page.evaluate(() => window.__openworld.simulate(140, { stopAt: window.__openworld.state().routeMaxS - 1 }))
const afterWalk = await page.evaluate(() => window.__openworld.state())
await page.evaluate(() => window.__openworld.reset())
await page.waitForTimeout(1200)
const afterReset = await page.evaluate(() => ({ state: window.__openworld.state(), errors: window.__openworld.errors() }))
console.log(JSON.stringify({ walkOk: walk.ok, afterWalk: { s: afterWalk.s, cells: afterWalk.streaming?.loaded }, afterReset: { s: afterReset.state.s, grounded: afterReset.state.grounded, y: afterReset.state.y, fallRespawns: afterReset.state.fallRespawns, cells: afterReset.state.streaming?.loaded, events: afterReset.state.streaming?.events?.slice(-6), errors: afterReset.errors } }, null, 2))
await browser.close()
