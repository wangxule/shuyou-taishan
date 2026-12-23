/** W14 copy audit — collect every user-facing screen's innerText and scan for engineer/design jargon.
 * Also measures the 听山 single-line subtitle geometry against the bottom-right instrument.
 * Usage: node tests/pano-w14-copy-audit.mjs   → evidence/pano-w14/copy-audit.json */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence', 'pano-w14', 'copy-audit.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(dirname(OUT), { recursive: true })

/** W14 禁止词：设计 / 开发内部用语（用户截图反馈）。 */
const BANNED = ['设计级', 'P1 运行时', '全景 P1', 'P1 ·', 'D MAINLINE', 'FULL ROUTE', 'HOTSPOT', 'LOD0', 'LOD1', 'DPR', 'WGS84', 'arc s', '碰撞体', '三角面', '场景已就绪', 'QA 探针', 'PAUSED', 'SETTINGS', 'PHOTO MODE', 'SAVE ARCHIVE', 'BOOT ERROR', '流式 cell', '固定 tick', 'B5 ', 'legacy', 'WebGPU', 'WebGL2', 'localStorage', 'TTS', 'cell ']

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const waitFor = async (page, pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }
const visible = async (page, sel) => (await page.locator(sel).count()) > 0 && await page.locator(sel).isVisible()
const errors = []
const screens = {}
const scan = (text) => { const hits = BANNED.filter((t) => text.includes(t)); return { chars: text.length, hits, ok: hits.length === 0 } }
const record = (name, text) => { const s = scan(text || ''); screens[name] = { ...s, sample: (text || '').slice(0, 1200) }; console.log((s.ok ? 'PASS ' : 'FAIL ') + name + ' (' + s.chars + ' chars)' + (s.hits.length ? ' HITS ' + s.hits.join(' | ') : '')) }
async function boot(url) {
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(page, () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  if (!ready) throw new Error('not ready: ' + url)
  await page.waitForTimeout(800)
  return page
}

let geometry = null
try {
  // ---- A. default mainline: title → settings → map → establishing → HUD → map/settings/pause/tour/journal/audio/photo ----
  const page = await boot(BASE + '/?quality=standard&w14audit=' + Date.now())
  await waitFor(page, () => page.evaluate(() => document.getElementById('start-layer') && !document.getElementById('start-layer').classList.contains('is-hidden')), 30000)
  record('title', await page.locator('#start-layer').innerText())
  await page.click('#settings-title-btn')
  await waitFor(page, () => visible(page, '#settings-layer'), 4000)
  await page.waitForTimeout(300)
  record('settings', await page.locator('#settings-layer').innerText())
  await page.click('#settings-close')
  await waitFor(page, async () => !(await visible(page, '#settings-layer')), 3000)
  await page.waitForTimeout(300)
  await page.click('#map-title-btn')
  await waitFor(page, () => visible(page, '#map-layer'), 4000)
  await page.waitForTimeout(300)
  record('map-title', await page.locator('#map-layer').innerText())
  await page.keyboard.press('Escape')
  await waitFor(page, async () => !(await visible(page, '#map-layer')), 3000)
  await page.waitForTimeout(500)
  await page.click('#start-btn')
  const est = await waitFor(page, () => page.evaluate(() => window.__openworld.entryVista().phase === 'establishing'), 180000)
  if (est) { await page.waitForTimeout(1200); record('establishing', await page.locator('#entry-vista-layer').innerText()); await page.click('#entry-vista-start') }
  await waitFor(page, () => page.evaluate(() => window.__openworld.entryVista().phase === 'off'), 8000)
  await page.waitForTimeout(1200)
  if ((await page.evaluate(() => window.__openworld.state().screen)) === 'title') { await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(800) }
  record('hud', await page.locator('#hud-root').innerText())
  // Pointer is locked after the handoff — use the player's keyboard shortcuts (M/Esc/O/J/U/P).
  await page.keyboard.press('KeyM'); await waitFor(page, () => visible(page, '#map-layer'), 4000); await page.waitForTimeout(400)
  record('map-playing', await page.locator('#map-layer').innerText())
  await page.keyboard.press('Escape'); await waitFor(page, async () => !(await visible(page, '#map-layer')), 3000); await page.waitForTimeout(400)
  await page.keyboard.press('Escape'); await waitFor(page, () => visible(page, '#pause-layer'), 3000); await page.waitForTimeout(400)
  record('pause', await page.locator('#pause-layer').innerText())
  await page.click('#pause-settings-btn'); await waitFor(page, () => visible(page, '#settings-layer'), 4000); await page.waitForTimeout(300)
  record('settings-playing', await page.locator('#settings-layer').innerText())
  await page.click('#settings-close'); await waitFor(page, () => visible(page, '#pause-layer'), 3000); await page.waitForTimeout(200)
  await page.keyboard.press('Escape'); await waitFor(page, async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 3000); await page.waitForTimeout(500)
  await page.keyboard.press('KeyO'); await waitFor(page, () => visible(page, '#tour-overview'), 4000); await page.waitForTimeout(300)
  if (await visible(page, '#tour-overview')) { record('tour-overview', await page.locator('#tour-overview').innerText()); await page.click('#tour-overview-close'); await waitFor(page, async () => !(await visible(page, '#tour-overview')), 3000); await page.waitForTimeout(400) }
  await page.keyboard.press('KeyJ'); await waitFor(page, () => visible(page, '#gp-journal'), 2500); await page.waitForTimeout(300)
  if (await visible(page, '#gp-journal')) { record('journal', await page.locator('#gp-journal').innerText()); await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
  await page.keyboard.press('KeyU'); await waitFor(page, () => visible(page, '#audio-guide-layer'), 3000); await page.waitForTimeout(300)
  if (await visible(page, '#audio-guide-layer')) { record('audio-guide', await page.locator('#audio-guide-layer').innerText()); await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
  await page.keyboard.press('KeyP'); await waitFor(page, () => visible(page, '#photo-layer'), 3000); await page.waitForTimeout(300)
  if (await visible(page, '#photo-layer')) { record('photo', await page.locator('#photo-layer').innerText()); await page.evaluate(() => window.__openworld.photoExit()) }
  await page.close()

  // ---- B. subtitle geometry: single line, right edge == bottom-right instrument right edge ----
  const p2 = await boot(BASE + '/?zone=full&mainline=1&vista=0&quality=standard&w14auditb=' + Date.now())
  await p2.click('#start-btn'); await p2.waitForTimeout(1000)
  await p2.evaluate(() => window.__openworld.teleportAtS(81))
  await waitFor(p2, async () => { const cls = (await p2.locator('#audio-guide-subtitle').getAttribute('class').catch(() => '')) || ''; return !cls.includes('is-hidden') }, 12000)
  await p2.waitForTimeout(900)
  geometry = await p2.evaluate(() => {
    const sub = document.getElementById('audio-guide-subtitle'); const box = sub.getBoundingClientRect(); const read = document.querySelector('.hud-readout').getBoundingClientRect()
    const cue = sub.querySelector('.ag-sub-cue'); const cueRange = document.createRange(); cueRange.selectNodeContents(cue); const rects = [...cueRange.getClientRects()].filter(r => r.width > 0)
    const cs = getComputedStyle(cue)
    return { visible: !sub.classList.contains('is-hidden'), text: sub.innerText, subBox: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }, readoutBox: { left: read.left, right: read.right, top: read.top, bottom: read.bottom, width: read.width, height: read.height }, rightEdgeDeltaPx: Math.round((box.right - read.right) * 100) / 100, gapAboveReadoutPx: Math.round((read.top - box.bottom) * 100) / 100, cueLineCount: rects.length, cueWhiteSpace: cs.whiteSpace, cueOverflow: cs.overflow, cueClipped: cue.scrollWidth > cue.clientWidth + 1 }
  })
  record('subtitle', geometry.text)
  console.log('GEOMETRY ' + JSON.stringify(geometry))
  await p2.close()
} catch (error) { errors.push('audit: ' + String(error && error.stack ? error.stack : error).slice(0, 600)); console.error(error) }

const failed = Object.entries(screens).filter(([, s]) => !s.ok).map(([k]) => k)
const report = { generatedAt: new Date().toISOString(), base: BASE, banned: BANNED, screens, geometry, errors, ok: failed.length === 0 && errors.length === 0 }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('W14 COPY AUDIT ' + (report.ok ? 'PASS' : 'FAIL') + ' screens=' + Object.keys(screens).length + ' failed=' + failed.join(',') + ' errors=' + errors.length)
await browser.close()
process.exit(report.ok ? 0 : 1)
