/** W14 (task-123) UI before/after capture — real app, 1280x800, evidence/pano-w14/<phase>/*.png.
 * Usage: node tests/pano-w14-ui-capture.mjs --phase before|after [--url http://127.0.0.1:4180]
 * No assertions here: this is the visual evidence companion to the copy audit/patch. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const arg = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : dflt }
const PHASE = arg('phase', 'before')
const BASE = arg('url', process.env.OPENWORLD_URL || 'http://127.0.0.1:4180')
const OUT = resolve(ROOT, 'evidence', 'pano-w14', PHASE)
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(OUT, { recursive: true })

const log = []
const errors = []
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })

const waitFor = async (page, pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }
const shot = async (page, name) => { const p = resolve(OUT, name); await page.screenshot({ path: p }); log.push(name); console.log('SHOT ' + name) }
const state = (page) => page.evaluate(() => window.__openworld.state())
const visible = async (page, sel) => (await page.locator(sel).count()) > 0 && await page.locator(sel).isVisible()

async function openPage(url) {
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)) })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(page, () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  if (!ready) throw new Error('not ready: ' + url)
  await page.waitForTimeout(800)
  return page
}

try {
  // ---------- A. default route: title, establishing, HUD, map, settings, pause, tour, photo, journal ----------
  const page = await openPage(BASE + '/?quality=standard&w14=' + Date.now())
  await waitFor(page, () => page.evaluate(() => document.getElementById('start-layer') && !document.getElementById('start-layer').classList.contains('is-hidden')), 30000)
  await page.waitForTimeout(400)
  await shot(page, '01-title.png')

  await page.click('#start-btn')
  // W15: the loading prologue gates on the 岱庙 landmark; establishing can take a while on a cold boot.
  const est = await waitFor(page, () => page.evaluate(() => window.__openworld.entryVista().phase === 'establishing'), 180000)
  console.log('establishing reached=' + est)
  await page.waitForTimeout(7000)
  await shot(page, '02-establishing.png')
  await page.click('#entry-vista-start')
  await waitFor(page, () => page.evaluate(() => window.__openworld.entryVista().phase === 'off'), 5000)
  await page.waitForTimeout(1200)
  await shot(page, '03-hud.png')

  // NOTE: after the handoff the pointer is locked — mouse clicks move the camera. Use the same
  // keyboard shortcuts a player would (M / Esc / O / J / P) and only click while a modal owns input.
  // map (M)
  await page.keyboard.press('KeyM').catch(() => {})
  await waitFor(page, () => visible(page, '#map-layer'), 4000)
  await page.waitForTimeout(500)
  await shot(page, '04-map.png')
  await page.keyboard.press('Escape')
  await waitFor(page, async () => !(await visible(page, '#map-layer')), 3000)
  await page.waitForTimeout(400)

  // pause (Esc) -> settings (settings button) -> close -> back to pause -> Esc resumes
  await page.keyboard.press('Escape').catch(() => {})
  await waitFor(page, () => visible(page, '#pause-layer'), 3000)
  await page.waitForTimeout(500)
  await shot(page, '06-pause.png')
  await page.click('#pause-settings-btn').catch(() => {})
  await waitFor(page, () => visible(page, '#settings-layer'), 4000)
  await page.waitForTimeout(500)
  await shot(page, '05-settings.png')
  await page.screenshot({ path: resolve(OUT, '05b-settings-tail.png') }).catch(() => {})
  await page.click('#settings-close').catch(() => {})
  await waitFor(page, () => visible(page, '#pause-layer'), 3000)
  await page.waitForTimeout(200)
  await page.keyboard.press('Escape')
  await waitFor(page, async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 3000)
  await page.waitForTimeout(700)

  // tour overview (O) — 岱宗胜景
  if (await page.evaluate(() => !!document.getElementById('tour-open-btn'))) {
    await page.keyboard.press('KeyO')
    await waitFor(page, () => visible(page, '#tour-overview'), 4000)
    if (await visible(page, '#tour-overview')) {
      await page.waitForTimeout(500)
      await shot(page, '09-tour-overview.png')
      await page.click('#tour-overview-close').catch(() => {})
      await waitFor(page, async () => !(await visible(page, '#tour-overview')), 3000)
      await page.waitForTimeout(500)
    }
  }

  // journal (J) — mainline quest log
  await page.keyboard.press('KeyJ').catch(() => {})
  let journalShown = await waitFor(page, () => visible(page, '#gp-journal'), 2500)
  if (!journalShown) { await page.click('#gp-journal-btn').catch(() => {}); journalShown = await waitFor(page, () => visible(page, '#gp-journal'), 2500) }
  await page.waitForTimeout(400)
  if (journalShown) await shot(page, '10-journal.png')
  await page.keyboard.press('Escape').catch(() => {})
  await waitFor(page, async () => !(await visible(page, '#gp-journal')), 2000)
  await page.waitForTimeout(400)

  // photo mode (P)
  await page.keyboard.press('KeyP').catch(() => {})
  let photoShown = await waitFor(page, () => visible(page, '#photo-layer'), 3000)
  if (!photoShown) { await page.evaluate(() => window.__openworld.photoEnter()).catch(() => {}); photoShown = await waitFor(page, () => visible(page, '#photo-layer'), 3000) }
  await page.waitForTimeout(500)
  if (photoShown) await shot(page, '11-photo.png')
  await page.evaluate(() => window.__openworld.photoExit()).catch(() => {})
  await page.waitForTimeout(300)
  await page.close()

  // ---------- B. walking HUD with the 听山 subtitle (vista=0 to land on foot at once) ----------
  const p2 = await openPage(BASE + '/?zone=full&mainline=1&vista=0&quality=standard&w14b=' + Date.now())
  await p2.click('#start-btn').catch(() => {})
  await p2.waitForTimeout(1200)
  await p2.evaluate(() => window.__openworld.teleportAtS(81)).catch(() => {})
  const subShown = await waitFor(p2, async () => { const cls = (await p2.locator('#audio-guide-subtitle').getAttribute('class').catch(() => '')) || ''; return !cls.includes('is-hidden') }, 12000)
  await p2.waitForTimeout(900)
  await shot(p2, '07-subtitle.png')
  const subText = await p2.locator('#audio-guide-subtitle').innerText().catch(() => '')
  const subBox = await p2.locator('#audio-guide-subtitle').boundingBox().catch(() => null)
  const readoutBox = await p2.locator('.hud-readout').boundingBox().catch(() => null)
  console.log(JSON.stringify({ subShown, subText, subBox, readoutBox }))
  // audio guide panel
  await p2.keyboard.press('KeyU')
  await waitFor(p2, () => visible(p2, '#audio-guide-layer'), 3000)
  await p2.waitForTimeout(600)
  await shot(p2, '08-audio-guide.png')
  await p2.keyboard.press('Escape')
  await p2.waitForTimeout(300)
  // compact HUD without subtitle to compare the instrument row
  await p2.evaluate(() => window.__openworld.settingsUpdate({ guideSubtitles: false })).catch(() => {})
  await p2.waitForTimeout(400)
  await shot(p2, '12-hud-walk.png')
  await p2.close()

  writeFileSync(resolve(OUT, 'capture.json'), JSON.stringify({ phase: PHASE, base: BASE, at: new Date().toISOString(), shots: log, errors }, null, 2) + '\n')
  console.log('DONE ' + log.length + ' shots -> ' + OUT + ' errors=' + errors.length)
} catch (error) {
  console.error('CAPTURE ERROR:', error && error.stack ? error.stack : error)
  try { writeFileSync(resolve(OUT, 'capture.json'), JSON.stringify({ phase: PHASE, base: BASE, at: new Date().toISOString(), shots: log, errors, failure: String(error) }, null, 2) + '\n') } catch {}
  process.exitCode = 1
} finally {
  await browser.close()
}
