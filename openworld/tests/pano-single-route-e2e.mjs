/**
 * W6 single-route e2e (task-112).
 * Bare URL: default = full + mainline + entry vista; no zone selector / street / stairs / QA copy;
 * only one 泰山御道 route in title, HUD and map. Internal deep links stay reachable (?zone=street,
 * ?zone=stairs, ?panorama=1) but are not linked from the user-facing UI.
 * Usage: node tests/pano-single-route-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-polish-travel/pano-single-route-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.SINGLE_ROUTE_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-travel', 'pano-single-route-e2e.json')
const SHOT_DIR = process.env.SINGLE_ROUTE_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-polish-travel', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const FORBIDDEN = ['验证区', '试玩', '独立验证场景', 'WEB-FIRST P0', 'P0 · 可走性验证', '全路线碰撞探针', 'QA 探针']
const checks = []
const samples = { shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
const waitFor = async (pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
async function shot(p, name) { await p.screenshot({ path: resolve(SHOT_DIR, name) }); samples.shots.push('evidence/pano-polish-travel/shots/' + name) }
async function waitReady(p, timeout = 180000) { return await waitFor(() => p.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), timeout) }

let failed = false
try {
  // ---- 1. default bare URL = single full/mainline route
  await page.goto(BASE + '/?single_route=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  check('default.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(600)
  const boot = await page.evaluate(() => {
    const s = window.__openworld.state()
    const ev = window.__openworld.entryVista()
    const g = window.__openworld.gameplay()
    const zs = document.querySelector('.zone-switch')
    const vis = [...document.querySelectorAll('a[href]')].filter((a) => a.getClientRects().length > 0)
    const bodyText = document.body.innerText
    return {
      zone: s.zone, screen: s.screen, s: s.s, grounded: s.grounded, routeMaxS: s.routeMaxS,
      evEnabled: ev.enabled, evPhase: ev.phase, gameplayMode: g && g.mode,
      zoneSwitchExists: !!zs, zoneSwitchHidden: zs ? zs.hasAttribute('hidden') : null, zoneSwitchDisplay: zs ? getComputedStyle(zs).display : null,
      visibleRouteLinks: vis.filter((a) => /zone=(street|stairs)/.test(a.getAttribute('href') || '')).map((a) => a.getAttribute('href')),
      visibleTitles: [...document.querySelectorAll('a[href], button')].filter((e) => e.getClientRects().length > 0).map((e) => (e.textContent || '').trim()).filter(Boolean).slice(0, 40),
      bodyText: bodyText.slice(0, 4000),
      eyebrow: document.getElementById('hud-eyebrow').textContent,
      chip: document.getElementById('start-zone-chip').textContent,
      lead: document.getElementById('start-lead').textContent,
      docTitle: document.title,
      mapTitleBtnVisible: !!document.getElementById('map-title-btn') && document.getElementById('map-title-btn').getClientRects().length > 0,
      startBtn: document.getElementById('start-btn').textContent,
      tourSnapshot: (() => { try { return window.__openworld.tour.snapshot() } catch { return null } })(),
    }
  })
  samples.boot = { zone: boot.zone, screen: boot.screen, evEnabled: boot.evEnabled, gameplayMode: boot.gameplayMode, eyebrow: boot.eyebrow, chip: boot.chip, docTitle: boot.docTitle, zoneSwitchDisplay: boot.zoneSwitchDisplay, visibleRouteLinks: boot.visibleRouteLinks, visibleTitles: boot.visibleTitles }
  check('default.zoneFull', boot.zone === 'full' && Math.abs(boot.routeMaxS - 9887.018595794769) < 0.01, boot.zone + ' sMax=' + boot.routeMaxS)
  check('default.mainlineMounted', boot.gameplayMode === 'dmain' && boot.eyebrow.includes('泰山御道') && boot.eyebrow.includes('一日登顶'), boot.gameplayMode + ' / ' + boot.eyebrow)
  check('default.entryVistaOn', boot.evEnabled === true && boot.evPhase === 'off', boot.evEnabled + ' / ' + boot.evPhase)
  check('default.zoneSwitchHidden', boot.zoneSwitchHidden === true && boot.zoneSwitchDisplay === 'none', JSON.stringify({ hidden: boot.zoneSwitchHidden, display: boot.zoneSwitchDisplay }))
  check('default.noVisibleRouteLinks', boot.visibleRouteLinks.length === 0, JSON.stringify(boot.visibleRouteLinks))
  const leakedCopy = FORBIDDEN.filter((t) => boot.bodyText.includes(t))
  check('default.noValidationCopyVisible', leakedCopy.length === 0, JSON.stringify(leakedCopy))
  check('default.singleRouteTitleCopy', boot.lead.includes('岱庙') && boot.lead.includes('日观峰') && boot.lead.includes('26 站') && boot.chip.includes('26 站') && boot.docTitle.includes('泰山御道'), JSON.stringify({ chip: boot.chip, docTitle: boot.docTitle }))
  check('default.titleMapEntry', boot.mapTitleBtnVisible === true && boot.startBtn.includes('启程') && boot.startBtn.includes('正阳门'), 'map-title-btn visible; start-btn=' + boot.startBtn.trim())
  check('default.tourWalkMode', !!boot.tourSnapshot && boot.tourSnapshot.mode === 'walk', boot.tourSnapshot && boot.tourSnapshot.mode)
  await shot(page, '01-single-route-title.png')

  // ---- 2. start -> establishing shot (entry vista is the default mainline intro) -> playing
  await page.click('#start-btn')
  const establishing = await waitFor(async () => (await page.evaluate(() => window.__openworld.entryVista().phase)) === 'establishing', 5000)
  check('start.establishingDefault', establishing, 'entryVista.phase=establishing after 启程')
  await page.waitForTimeout(900)
  await shot(page, '02-single-route-establishing.png')
  await page.evaluate(() => window.__openworld.entryVistaClose())
  await page.waitForTimeout(300)
  const play = await page.evaluate(() => ({ st: window.__openworld.state(), hudZone: document.getElementById('hud-zone').textContent, hudEyebrow: document.getElementById('hud-eyebrow').textContent, hint: document.getElementById('hud-hint').textContent, text: document.body.innerText }))
  check('start.playingAfterVistaClose', play.st.screen === 'playing' && play.st.zone === 'full', play.st.screen + ' / ' + play.st.zone)
  const leakedPlay = FORBIDDEN.filter((t) => play.text.includes(t))
  check('playing.noValidationCopy', leakedPlay.length === 0 && !play.hudZone.includes('红门街'), JSON.stringify(leakedPlay) + ' hudZone=' + play.hudZone)
  check('playing.hudSingleRoute', play.hudZone.includes('岱庙') && play.hudEyebrow.includes('泰山御道'), play.hudZone + ' / ' + play.hudEyebrow)
  await shot(page, '03-single-route-playing.png')

  // ---- 3. map still the same single full route; map click stays full; no route selectors in the map
  await page.click('#map-open-btn')
  const mapOpen = await waitFor(() => page.evaluate(() => window.__openworld.map().open === true), 4000)
  await page.waitForTimeout(250)
  const mapInfo = await page.evaluate(() => {
    const m = window.__openworld.map()
    const layer = document.getElementById('map-layer')
    return { open: m.open, routeId: m.routeId, stationCount: m.stationCount, sMax: m.sMax, zoneSelectorsInMap: layer.querySelectorAll('select, a[href*="zone="], [data-route-switch]').length, text: layer.innerText }
  })
  check('map.singleFullRoute', mapOpen && mapInfo.routeId === 'full' && mapInfo.stationCount === 26 && Math.abs(mapInfo.sMax - 9887.018595794769) < 0.01, JSON.stringify({ routeId: mapInfo.routeId, stationCount: mapInfo.stationCount }))
  check('map.noRouteSelectorsInside', mapInfo.zoneSelectorsInMap === 0 && !mapInfo.text.includes('验证区'), 'selectors=' + mapInfo.zoneSelectorsInMap)
  await shot(page, '04-single-route-map.png')
  await page.click('#map-stations [data-station-id="daizongfang"]')
  // W17 (task-126): map click → cinematic arrival → third-person walk at the approach (booking stays on the single full route).
  const arrived = await waitFor(async () => { const q = await page.evaluate(() => { const a = window.__openworld.stationArrival(); const m = window.__openworld.map(); const s = window.__openworld.state(); const t = window.__openworld.tour.snapshot(); const mt = window.__openworld.mapTravel(); return { aActive: a.active, aSid: a.stationId, aFinished: a.finishedAt, open: m.open, cam: s.cameraMode, screen: s.screen, tMode: t.mode, inflight: mt.inFlight, lastSid: mt.last && mt.last.stationId, lastOk: mt.last && mt.last.ok } }); return q.aSid === 'daizongfang' && q.aActive === false && q.aFinished != null && q.open === false && q.cam === 'third' && q.screen === 'playing' && q.tMode === 'walk' && !q.inflight && q.lastSid === 'daizongfang' && q.lastOk === true }, 60000)
  const afterMap = await page.evaluate(() => { const s = window.__openworld.state(); const m = window.__openworld.map(); const a = window.__openworld.stationArrival(); return { zone: s.zone, screen: s.screen, s: s.s, mapOpen: m.open, routeId: m.routeId, arrival: a.stationId, cam: s.cameraMode } })
  check('map.clickStaysOnSingleRoute', arrived && afterMap.zone === 'full' && afterMap.routeId === 'full' && afterMap.arrival === 'daizongfang' && afterMap.mapOpen === false && afterMap.screen === 'playing' && afterMap.cam === 'third', JSON.stringify(afterMap))
  await page.waitForTimeout(250)

  // ---- 4. internal deep links still work (not linked, but reachable for regression/tests)
  for (const [label, url, wantZone, extra] of [
    ['street', '/?zone=street&quality=standard&deep=' + Date.now(), 'street', ''],
    ['stairs', '/?zone=stairs&quality=standard&deep=' + Date.now(), 'stairs', ''],
    ['panorama', '/?panorama=1&quality=standard&deep=' + Date.now(), 'full', 'panorama'],
  ]) {
    const p = await context.newPage()
    const pe = []
    p.on('pageerror', (e) => pe.push(String(e).slice(0, 300)))
    await p.goto(BASE + url, { waitUntil: 'domcontentloaded' })
    const okReady = await waitReady(p, 120000)
    await p.waitForTimeout(300)
    const info = await p.evaluate((isPano) => { const s = window.__openworld.state(); const g = window.__openworld.gameplay(); const z = document.querySelector('.zone-switch'); return { zone: s.zone, screen: s.screen, gameplayMode: g && g.mode, zoneSwitchHidden: z ? z.hasAttribute('hidden') : null, evEnabled: window.__openworld.entryVista().enabled, eyebrow: document.getElementById('hud-eyebrow').textContent } }, extra === 'panorama')
    const ok = okReady && info.zone === wantZone && (extra !== 'panorama' || (info.gameplayMode === null && info.eyebrow.includes('岱庙全景')))
    check('deeplink.' + label + '.boots', ok && pe.length === 0, JSON.stringify(info))
    check('deeplink.' + label + '.zoneSwitchStillHidden', info.zoneSwitchHidden === true, String(info.zoneSwitchHidden))
    await p.close()
  }

  // ---- 5. error budget
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('singleRoute.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('singleRoute.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 2), page: pageErrors.slice(0, 2) }))
  samples.final = { zone: afterMap.zone, routeId: afterMap.routeId, mapOpen: afterMap.mapOpen }
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 400) : String(error))
}
const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'pano-single-route-e2e-1', generatedAt: new Date().toISOString(), base: BASE, checks, passed, failed: checks.length - passed, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('SINGLE-ROUTE-E2E: ' + (failed || passed !== checks.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed || passed !== checks.length ? 1 : 0)