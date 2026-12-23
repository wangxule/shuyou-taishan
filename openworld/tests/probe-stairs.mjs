import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
await page.goto('http://127.0.0.1:4180/?quality=standard&zone=stairs', { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 200; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)) break; await page.waitForTimeout(200) }
console.log('ready', JSON.stringify(await page.evaluate(() => { const s = window.__openworld.state(); return { s: s.s, y: s.y, grounded: s.grounded, stats: s.stats } })))
for (const step of [0.15, 0.2, 0.26, 0.3, 0.4, 0.6, 1.0]) {
  await page.evaluate((step) => {
    const app = window.__openworldApp
    app.teleportAtS(8252.2)
    app.player.controller.maxStepHeight = step
  }, step)
  const r = await page.evaluate(() => window.__openworld.simulate(20, { stopAt: 8340 }))
  console.log('step', step, '=>', JSON.stringify({ start: r.startS, end: r.endS, reach: r.reachedStopAt, g: r.groundedTicks, air: r.ungroundedTicks, last: r.trace.slice(-1)[0] }))
}
await browser.close()
