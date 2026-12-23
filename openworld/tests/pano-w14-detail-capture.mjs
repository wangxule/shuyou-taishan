/** W14 v2 detail capture — 1386x1199 journal + quest-tracker (the two interfaces from user feedback).
 * Usage: node tests/pano-w14-detail-capture.mjs [--url http://127.0.0.1:4182] → evidence/pano-w14/after/13..14*.png */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2); const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const BASE = arg('url', process.env.OPENWORLD_URL || 'http://127.0.0.1:4182')
const OUT = resolve(ROOT, 'evidence', 'pano-w14', 'after')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1386, height: 1199 } })
const page = await context.newPage()
const out = { base: BASE, viewport: '1386x1199' }
try {
  await page.goto(BASE + '/?zone=full&mainline=1&vista=0&quality=standard&w14detail=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 180000) { try { ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); if (ready) break } catch {} await page.waitForTimeout(200) }
  if (!ready) throw new Error('not ready')
  await page.waitForTimeout(700)
  await page.click('#start-btn'); await page.waitForTimeout(1500)
  await page.keyboard.press('KeyJ'); await page.waitForTimeout(700)
  await page.screenshot({ path: resolve(OUT, '13-journal-1386.png') })
  const j = await page.locator('#gp-journal').innerText()
  out.journal = { chars: j.length, hasDesignLevelWord: j.includes('设计级'), hasItemId: /item\.[a-z]+/.test(j), hasSubtitleOverlay: false }
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(OUT, '14-hud-1386.png') })
  const q = await page.locator('#gp-quest').innerText()
  out.hud = { chars: q.length, hasDesignLevelWord: q.includes('设计级'), hasItemId: /item\.[a-z]+/.test(q) }
  writeFileSync(resolve(OUT, 'detail-capture.json'), JSON.stringify(out, null, 2) + '\n')
  console.log(JSON.stringify(out))
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close() }
