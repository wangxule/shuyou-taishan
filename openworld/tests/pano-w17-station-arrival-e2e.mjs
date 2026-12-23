/**
 * W17 (task-126) e2e — cinematic station arrival from the map.
 *
 * Flow: title → 御道全图 → click 南天门 → ink veil (第 20 站 / 26, 南天门) → reveal
 *       (第三章 · 云梯天险, 海拔 1416 m, 御道飞览 elevation rail, camera flight) →
 *       land on the station approach in THIRD PERSON → walking handed back → W walks.
 * Then: Space-skip a second arrival (碑霞祠), click-skip a third (天街), map-click 岱庙 lands
 *       at the 正阳门外 entry-vista spawn; no falls; no console/page/API errors.
 *
 * Usage: node tests/pano-w17-station-arrival-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-w17/station-arrival-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.W17_E2E_OUT || resolve(ROOT, 'evidence', 'pano-w17', 'station-arrival-e2e.json')
const SHOT_DIR = process.env.W17_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-w17', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const W3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const ATTR = new Map(W3.attractions.map((a) => [a.stationId, a]))
// W24 (task-142): land at the outside-gate viewpoint dataset (before the station, clear + in view).
const LANDINGS = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/site-arrival-landings.json'), 'utf8')).landings
const checks = []
const samples = { shots: [], arrivals: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : ''))
}
const near = (a, b, tol) => Math.abs(a - b) <= tol

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const waitFor = async (pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(50) } return false }
const st = () => page.evaluate(() => window.__openworld.state())
const arrival = () => page.evaluate(() => window.__openworld.stationArrival())
const travel = () => page.evaluate(() => window.__openworld.mapTravel())
async function shot(name) { await page.screenshot({ path: resolve(SHOT_DIR, name) }); samples.shots.push('evidence/pano-w17/shots/' + name) }

async function openMapByKey() {
  await page.keyboard.press('KeyM')
  return waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) === true, 5000)
}

/** HUD button click path (retries once via keyboard if Playwright sees a transient detached node). */
async function openMapFromHud() {
  const vis = await page.locator('#map-open-btn').isVisible().catch(() => false)
  if (vis) {
    try { await page.click('#map-open-btn', { timeout: 5000 }); if (await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) === true, 2000)) return true } catch {}
  }
  return openMapByKey()
}

/** Poll the arrival until it finishes; records every distinct phase + flags. */
async function watchArrival(stationId, opts = {}) {
  const t0 = Date.now()
  const phases = []
  let sawFlight = false, sawVeilShot = false, sawRevealShot = false, skipPhase = null
  while (Date.now() - t0 < (opts.timeout || 60000)) {
    const q = await page.evaluate(() => {
      const a = window.__openworld.stationArrival()
      const m = window.__openworld.mapTravel()
      const s = window.__openworld.state()
      const t = window.__openworld.tour.snapshot()
      const layer = document.getElementById('station-arrival-cine')
      return {
        a, inFlight: m.inFlight, last: m.last, screen: s.screen, camMode: s.cameraMode,
        tourMode: t.mode, tourView: t.viewId, tourStation: t.stationId,
        layerClass: layer ? layer.className : null,
        name: (document.querySelector('#station-arrival-cine .sac-name')?.textContent || ''),
        railSvg: !!document.querySelector('#station-arrival-cine .sac-rail-svg svg .sac-rail-prog'),
        bodyActive: document.body.classList.contains('station-arrival-active'),
      }
    }).catch(() => null)
    if (!q) { await page.waitForTimeout(40); continue }
    if (phases[phases.length - 1] !== q.a.phase) phases.push(q.a.phase)
    if (q.a.flightActive) sawFlight = true
    if (!sawVeilShot && q.a.phase === 'veil' && q.layerClass.includes('is-veil')) { await shot('01-arrival-veil.png'); sawVeilShot = true }
    if (!sawRevealShot && q.a.phase === 'reveal') {
      await page.waitForTimeout(650)
      await shot('02-arrival-reveal.png')
      sawRevealShot = true
    }
    if (opts.skipAfterMs != null && skipPhase == null && Date.now() - t0 >= opts.skipAfterMs) {
      if (opts.skipVia === 'space') await page.keyboard.press('Space')
      else if (opts.skipVia === 'click') await page.mouse.click(640, 420)
      else if (opts.skipVia === 'api') await page.evaluate(() => window.__openworld.stationArrivalSkip())
      skipPhase = q.a.phase
    }
    const done = q.a.stationId === stationId && q.a.active === false && q.a.finishedAt != null && q.inFlight === false
    if (done && Date.now() - t0 > 400) break
    await page.waitForTimeout(70)
  }
  const wallMs = Date.now() - t0
  return { phases, sawFlight, sawVeilShot, sawRevealShot, skipPhase, wallMs }
}

async function verifyLanding(stationId, label) {
  const a = ATTR.get(stationId)
  const s = await st()
  const t = await page.evaluate(() => window.__openworld.tour.snapshot())
  const ar = await arrival()
  const mt = await travel()
  const landing = stationId === 'daimiao' ? null : LANDINGS[stationId]
  let expected
  if (landing) expected = { targetS: landing.s, x: landing.x, z: landing.z, yaw: landing.yawRad, kind: landing.approachKind }
  else expected = await page.evaluate(() => { const sp = window.__openworld.entryVista().spawn; return { targetS: 0, x: sp.x, z: sp.z, yaw: sp.yawRad, kind: 'entry-vista-spawn' } })
  const dx = s.x - expected.x
  const dz = s.z - expected.z
  const facingErr = Math.abs(Math.atan2(Math.sin(s.yaw - expected.yaw), Math.cos(s.yaw - expected.yaw)))
  const landedFront = stationId === 'daimiao'
    ? Math.abs(dx) < 0.8 && Math.abs(dz) < 0.8 && Math.abs(s.s) <= 1
    : Math.abs(s.s - expected.targetS) <= 1.5 && Math.abs(dx) < 0.7 && Math.abs(dz) < 0.7
  const rec = { label, stationId, s: +s.s.toFixed(2), wantS: +a.s.toFixed(2), targetS: +expected.targetS.toFixed(2), kind: expected.kind, dx: +dx.toFixed(2), dz: +dz.toFixed(2), facingErr: +facingErr.toFixed(3), grounded: s.grounded, fallRespawns: s.fallRespawns, cameraMode: s.cameraMode, tourMode: t.mode, viewId: t.viewId, tourStation: t.stationId, screen: s.screen, elapsedMs: ar.elapsedMs, skipped: ar.skipped, lastOk: !!(mt.last && mt.last.ok) }
  samples.arrivals.push(rec)
  check(label + '.landedInFrontOfStation', landedFront && s.grounded === true && s.fallRespawns === 0, JSON.stringify(rec).slice(0, 400))
  check(label + '.facingAttraction', facingErr <= 0.12, 'err=' + facingErr.toFixed(3) + ' rad; yaw=' + s.yaw.toFixed(3))
  check(label + '.walkModeThirdPerson', s.screen === 'playing' && s.cameraMode === 'third' && t.mode === 'walk' && t.stationId === null, JSON.stringify({ screen: s.screen, cam: s.cameraMode, tour: t.mode, tourStation: t.stationId }))
  check(label + '.cinematicFinished', ar.active === false && ar.phase === 'idle' && ar.stationId === stationId && ar.finishedAt != null && ar.flightActive === false, JSON.stringify({ active: ar.active, phase: ar.phase, sid: ar.stationId }))
  return rec
}

let failed = false
try {
  // ---------------------------------------------------------------- boot → title
  await page.goto(BASE + '/?quality=standard&w17=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(500)
  check('boot.title', (await st()).screen === 'title')
  check('boot.arrivalIdle', (await arrival()).active === false && (await arrival()).phase === 'idle')
  check('boot.arrivalLayerHidden', await page.evaluate(() => document.getElementById('station-arrival-cine') ? document.getElementById('station-arrival-cine').classList.contains('is-hidden') : true))

  // ---------------------------------------------------------------- 1) map → 南天门 (full cinematic)
  await page.click('#map-title-btn')
  check('map.opensFromTitle', await waitFor(async () => await page.evaluate(() => window.__openworld.map().open === true), 5000))
  await page.waitForTimeout(250)
  await page.click('#map-stations [data-station-id="nantianmen"]')
  const w1 = await watchArrival('nantianmen')
  samples.arrival1 = w1
  check('cine.veilSeen', w1.phases.includes('veil'))
  check('cine.revealSeen', w1.phases.includes('reveal'))
  check('cine.flightSeen', w1.sawFlight === true, 'flightActive sampled true')
  // 'out' is a short (330 ms) fade; polling may skip straight to idle — phase order must still be veil → reveal → idle.
  const pi = w1.phases.indexOf('veil')
  const ri = w1.phases.indexOf('reveal')
  check('cine.phaseOrder', pi >= 0 && ri > pi && w1.phases[w1.phases.length - 1] === 'idle' && (w1.phases.indexOf('out') === -1 || w1.phases.indexOf('out') > ri), JSON.stringify(w1.phases))
  await page.waitForTimeout(300)
  const dom1 = await page.evaluate(() => ({
    hidden: document.getElementById('station-arrival-cine').classList.contains('is-hidden'),
    bodyActive: document.body.classList.contains('station-arrival-active'),
    name: document.querySelector('#station-arrival-cine .sac-name')?.textContent || '',
    chapter: document.querySelector('#station-arrival-cine .sac-chapter')?.textContent || '',
    quote: document.querySelector('#station-arrival-cine .sac-quote')?.textContent || '',
    hudVisible: !!document.getElementById('gp-quest') && getComputedStyle(document.getElementById('gp-quest')).display !== 'none',
    tourBarHidden: !document.getElementById('tour-bar') || getComputedStyle(document.getElementById('tour-bar')).display === 'none',
  }))
  samples.domAfter = dom1
  check('cine.layerHiddenAfter', dom1.hidden === true && dom1.bodyActive === false, JSON.stringify(dom1).slice(0, 200))
  check('cine.copyIsNantianmen', dom1.name === '南天门' && dom1.chapter.includes('云梯天险') && dom1.quote.length > 3, JSON.stringify({ name: dom1.name, chapter: dom1.chapter }))
  check('cine.hudRestoredTourBarHidden', dom1.hudVisible === true && dom1.tourBarHidden === true)
  const land1 = await verifyLanding('nantianmen', 'arrive1')
  check('arrive1.cineElapsed', land1.elapsedMs > 1800 && land1.elapsedMs < 8000, String(land1.elapsedMs) + ' ms')
  check('arrive1.notSkipped', land1.skipped === false)
  await shot('03-arrived-nantianmen-third-person.png')

  // after arrival: walking really works (no tour.exit() needed)
  const beforeWalk = await st()
  const sim = await page.evaluate(() => window.__openworld.simulate(1, { lookAhead: 1.5 }))
  const afterWalk = await st()
  const moved = Math.hypot(afterWalk.x - beforeWalk.x, afterWalk.z - beforeWalk.z)
  check('walk.afterArrivalMoves', moved >= 0.5 && sim.stuck === false && afterWalk.grounded === true && afterWalk.fallRespawns === 0, JSON.stringify({ moved: +moved.toFixed(2), stuck: sim.stuck, grounded: afterWalk.grounded }))
  await shot('04-walked-after-arrival.png')

  check('hud.mapBtnVisibleAfterArrival', await page.locator('#map-open-btn').isVisible())
  // ---------------------------------------------------------------- 2) Space-skip (碑霞祠 bixiaci)
  check('skip.mapReopens', await openMapFromHud())
  await page.waitForTimeout(200)
  await page.click('#map-stations [data-station-id="bixiaci"]')
  const w2 = await watchArrival('bixiaci', { skipAfterMs: 240, skipVia: 'space' })
  samples.arrival2 = w2
  const ar2 = await arrival()
  check('skip.spaceSetSkipped', ar2.skipped === true && ar2.skipCount >= 1, JSON.stringify({ skipped: ar2.skipped, skipCount: ar2.skipCount }))
  const land2 = await verifyLanding('bixiaci', 'arrive2')
  check('skip.spaceFasterThanFull', w2.wallMs < w1.wallMs - 600, 'skip=' + w2.wallMs + 'ms vs full=' + w1.wallMs + 'ms')
  check('skip.spaceStillLanded', Math.abs(land2.s - land2.targetS) <= 1.5)

  // ---------------------------------------------------------------- 3) click-skip (天街 tianjie)
  check('skip2.mapReopens', await openMapByKey())
  await page.waitForTimeout(200)
  await page.click('#map-stations [data-station-id="tianjie"]')
  const w3 = await watchArrival('tianjie', { skipAfterMs: 420, skipVia: 'click' })
  samples.arrival3 = w3
  const ar3 = await arrival()
  check('skip.clickSetSkipped', ar3.skipped === true && ar3.skipCount >= 2, JSON.stringify({ skipped: ar3.skipped, skipCount: ar3.skipCount }))
  await verifyLanding('tianjie', 'arrive3')

  // ---------------------------------------------------------------- 4) map → 岱庙: lands at 正阳门外 entry vista spawn
  check('daimiao.mapReopens', await openMapByKey())
  await page.waitForTimeout(200)
  await page.click('#map-stations [data-station-id="daimiao"]')
  await watchArrival('daimiao')
  const land4 = await verifyLanding('daimiao', 'arrive4')
  check('arrive4.daimiao48mSpawn', Math.abs(land4.s) <= 1 && near((await st()).x, 30.32, 0.8) && near((await st()).z, 240, 0.8), JSON.stringify(land4))
  await shot('05-arrived-daimiao-gate-front.png')

  // ---------------------------------------------------------------- error budget
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('fall.totalZero', samples.arrivals.every((r) => r.fallRespawns === 0), JSON.stringify(samples.arrivals.map((r) => r.fallRespawns)))
  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('W17-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('W17-ARRIVAL-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1