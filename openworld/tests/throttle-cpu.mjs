import { writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const out = []
for (const rate of [1, 4, 8]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  const t0 = Date.now()
  await page.goto(`${BASE}/?zone=street&quality=standard&cpu=${rate}`, { waitUntil: 'domcontentloaded' })
  let st = null
  while (Date.now() - t0 < 60000) { st = await page.evaluate(() => window.__openworld?.state() ?? null).catch(() => null); if (st?.ready) break; await page.waitForTimeout(150) }
  const readyAt = Date.now()
  if (!st?.ready) { out.push({ rate, ready: false, errors }); await context.close(); continue }
  await page.click('#start-btn')
  await page.waitForTimeout(500)
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW')
  await page.waitForTimeout(4500)
  const perf = await page.evaluate(() => window.__openworld.perf())
  const state = await page.evaluate(() => window.__openworld.state())
  out.push({ rate, ready: true, wallReadyMs: readyAt - t0, totalRunMs: Date.now() - t0, backend: state.quality.backend, perf, movedS: state.s, errors })
  console.log(JSON.stringify(out[out.length - 1]).slice(0, 1500))
  await context.close()
}
await writeFile(resolve(ROOT, 'test-results', 'p1-cpu-throttle.json'), JSON.stringify({ generatedAt: new Date().toISOString(), note: 'Chromium CDP CPU throttling, same Intel Arc GPU, 1280x720, WebGL2 standard', out }, null, 2) + '\n')
await browser.close()
