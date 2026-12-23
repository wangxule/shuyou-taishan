import { mkdir } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'test-results')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const QUALITY = process.argv[2] || 'standard'
const { chromium } = await import(PW)

const args = [
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  '--enable-webgl',
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--use-angle=d3d11',
]
console.log('launching headless Chrome', QUALITY)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.type(), m.text().slice(0, 500))
})
page.on('pageerror', (e) => { errors.push(String(e)); console.log('pageerror', String(e).slice(0, 1000)) })

await page.goto(`${BASE}/?zone=street&quality=${QUALITY}&t=${Date.now()}`, { waitUntil: 'domcontentloaded' })
const t0 = Date.now()
let data
while (Date.now() - t0 < 120000) {
  data = await page.evaluate(() => (window.__openworld ? window.__openworld.state() : null) || null).catch(() => null)
  if (data?.ready) break
  await page.waitForTimeout(500)
}
console.log('waited', Date.now() - t0, 'ms')
console.log('state', JSON.stringify(data, null, 2))
if (!data?.ready) {
  console.log('body', (await page.locator('body').innerText()).slice(0, 1200))
  await page.screenshot({ path: join(OUT, `debug-${QUALITY}-failed.png`) })
  console.log('page errors', errors)
  await browser.close()
  process.exit(1)
}
await page.waitForTimeout(1200)
console.log('perf', await page.evaluate(() => window.__openworld.perf()))
console.log('api errors', await page.evaluate(() => window.__openworld.errors()))
await page.screenshot({ path: join(OUT, `debug-${QUALITY}-start.png`) })
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(200)
await page.keyboard.press('KeyF')
await page.waitForTimeout(200)
await page.screenshot({ path: join(OUT, `debug-${QUALITY}-after-start.png`) })
console.log('state after start', JSON.stringify(await page.evaluate(() => window.__openworld.state()), null, 2))
await browser.close()
console.log('done')