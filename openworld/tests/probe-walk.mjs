import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const quality = process.argv[2] || 'standard'
const zone = process.argv[3] || 'street'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') { consoleErrors.push(m.text()); console.log('CONSOLE ERROR', m.text().slice(0, 300)) } })
page.on('pageerror', (e) => { consoleErrors.push(String(e)); console.log('PAGE ERROR', String(e).slice(0, 500)) })
await page.goto(`${BASE}/?quality=${quality}&zone=${zone}`, { waitUntil: 'domcontentloaded' })
const t0 = Date.now()
while (Date.now() - t0 < 60000) {
  const ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)
  if (ready) break
  await page.waitForTimeout(200)
}
const before = await page.evaluate(() => window.__openworld.state())
console.log('READY', JSON.stringify({ backend: before.quality.backend, tier: before.quality.tier, stats: before.stats, s: before.s, grounded: before.grounded, qualityReason: before.quality.reason }))
const short = await page.evaluate(() => window.__openworld.simulate(3))
console.log('SHORT', JSON.stringify({ ...short, trace: short.trace.slice(0, 3) }))
const full = await page.evaluate((z) => window.__openworld.simulate(z === 'stairs' ? 65 : 160, { stopAt: z === 'stairs' ? 8340 : window.__openworld.state().routeMaxS - 1 }), zone)
console.log('FULL', JSON.stringify({ ...full, trace: full.trace.slice(0, 2).concat(full.trace.slice(-5)) }))
console.log('AFTER', JSON.stringify(await page.evaluate(() => ({ s: window.__openworld.state(), perf: window.__openworld.perf(), errors: window.__openworld.errors() }))))
console.log('consoleErrors', consoleErrors.length)
await browser.close()
