/**
 * Best-effort WebKit (Safari engine family) check on this Windows workstation.
 * It uses Playwright's bundled WebKit, not a real Mac Safari; results are
 * directional evidence only. Firefox is skipped when its browser binary is
 * not installed in this environment.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'test-results')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const { webkit } = await import(PW)
const results = []
let browser
try {
  browser = await webkit.launch({ headless: true })
  for (const zone of ['street', 'stairs']) {
    for (const quality of ['standard', 'high']) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
      const page = await context.newPage()
      const consoleErrors = []
      const pageErrors = []
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
      page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 800)))
      const t0 = Date.now()
      await page.goto(`${BASE}/?zone=${zone}&quality=${quality}&webkit=${Date.now()}`, { waitUntil: 'domcontentloaded' })
      let ready = false
      let state = null
      while (Date.now() - t0 < 90000) {
        try { state = await page.evaluate(() => window.__openworld?.state() ?? null); if (state?.ready) { ready = true; break } } catch { /* page may still be navigating */ }
        await page.waitForTimeout(150)
      }
      const wallReadyMs = Date.now() - t0
      let result = { engine: 'webkit-playwright', zone, quality, ready, wallReadyMs }
      if (ready) {
        result.backend = state.quality.backend
        result.tier = state.quality.tier
        result.fallbackReason = state.quality.reason ?? null
        result.stats = state.stats
        await page.waitForTimeout(1000)
        await page.evaluate(() => window.__openworld.startForTest())
        await page.waitForTimeout(1200)
        const perf = await page.evaluate(() => window.__openworld.perf())
        const short = await page.evaluate(() => window.__openworld.simulate(3))
        const target = zone === 'stairs' ? 8340 : state.routeMaxS - 1
        const walk = await page.evaluate(({ target }) => window.__openworld.simulate(target > 8000 ? 65 : 140, { stopAt: target }), { target })
        result = { ...result, perf, short: { ok: short.ok, endS: short.endS }, walk: { ok: walk.ok, reachedStopAt: walk.reachedStopAt, startS: walk.startS, endS: walk.endS, fallRespawns: walk.fallRespawns, groundedTicks: walk.groundedTicks, ungroundedTicks: walk.ungroundedTicks }, apiErrors: await page.evaluate(() => window.__openworld.errors()), consoleErrors, pageErrors }
      } else {
        result = { ...result, consoleErrors, pageErrors, fatal: await page.locator('#fatal-message').innerText().catch(() => '') , body: (await page.locator('body').innerText()).slice(0, 500) }
      }
      console.log(JSON.stringify(result).slice(0, 1200))
      results.push(result)
      await context.close()
    }
  }
  await writeFile(resolve(OUT, 'p1-webkit.json'), JSON.stringify({ generatedAt: new Date().toISOString(), note: 'Playwright WebKit on Windows; directional Safari-family evidence only', results }, null, 2) + '\n')
} catch (error) {
  console.log('WEBKIT HARNESS ERROR', error instanceof Error ? error.stack : String(error))
  results.push({ engine: 'webkit-playwright', harnessError: String(error) })
  await writeFile(resolve(OUT, 'p1-webkit.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2) + '\n')
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
}
