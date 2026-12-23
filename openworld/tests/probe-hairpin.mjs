import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
await page.goto('http://127.0.0.1:4180/?zone=street&quality=standard', { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 200; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)) break; await page.waitForTimeout(200) }
for (const s of [1860, 1868, 1872, 1874.6, 1877, 1880]) {
  for (const lookAhead of [1, 2, 3, 4, 6, 10]) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s), s)
    const r = await page.evaluate((a) => window.__openworld.simulate(10, { stopAt: 1896, lookAhead: a }), lookAhead)
    console.log(JSON.stringify({ s, lookAhead, start: r.startS, end: r.endS, ground: r.groundTicks, air: r.ungroundedTicks, falls: r.fallRespawns, last: r.trace.slice(-1)[0] }))
  }
}
await browser.close()