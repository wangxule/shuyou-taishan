/**
 * W34 (task-151) — 泰山全景飞览 e2e: REAL app, real DOM / keyboard, default mainline full route.
 *
 * Proves:
 *   gate       — auto-play never starts before `ready` + scene-ready + 26-station HLOD assets;
 *                gate timestamps are ordered (appReady ≤ sceneReady ≤ assetsReady ≤ autoStarted).
 *   auto       — a fresh session auto-plays once on the 首页 (title screen stays interactive;
 *                the top film bar does not cover 启程); sessionStorage marks the session.
 *   pause      — Space pauses (clock frozen), Space resumes; paused badge + button label flip.
 *   skip       — Enter ends the flyover as skipped; overlay hidden; title/camera restored.
 *   once       — reload in the same session: NO auto-play (session-seen).
 *   button     — permanent #overview-cine-fab (outside #hud-root) + title link open immersive;
 *                immersive hides title/HUD, shows the 26-dot rail + big station caption.
 *   stations   — dot click / seek: all 26 beats are reachable; focus lookAt = hero target;
 *                screenshots for 岱庙 / 中天门 / 南天门 / 玉皇顶 / 日观峰.
 *   coverage   — 6× rate run: visited = [0..25] (26/26) in order; completes at totalMs;
 *                player position unchanged; camera restored; endReason completed.
 *   input      — after exit the keyboard works again (M map / Esc close, Esc pause, Esc resume) and
 *                the fixed-tick simulation moves the capsule; pointer lock is not held.
 *   reduced    — prefers-reduced-motion: no auto-play, but the button still works.
 *   optout     — ?overview=0 disables auto-play; manual flyover still works.
 *
 * Usage: node tests/pano-overview-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-w34/overview-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.OVERVIEW_E2E_OUT || resolve(ROOT, 'evidence', 'pano-w34', 'overview-e2e.json')
const SHOT_DIR = process.env.OVERVIEW_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-w34', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
// optional extra query for seam testing, e.g. OVERVIEW_EXTRA_QS='&union=1' (W31 world.v4 union)
const EXTRA_QS = process.env.OVERVIEW_EXTRA_QS || ''
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const checks = []
const samples = { shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 800) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const near = (a, b, tol) => Math.abs(a - b) <= tol

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })

async function newPage(context, url) {
  const page = await context.newPage()
  const errors = []
  // Chrome in this shared CI box intermittently logs cache/network noise (`net::ERR_CACHE_WRITE_FAILURE`,
  // `Failed to load resource`) — recorded separately so a real app/page error is never hidden.
  const resourceErrors = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const txt = m.text().slice(0, 300)
    if (/Failed to load resource|net::ERR_/.test(txt)) resourceErrors.push(txt)
    else errors.push('console: ' + txt)
  })
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 400)))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  return { page, errors, resourceErrors }
}
const waitFor = async (page, pred, timeout = 8000, step = 50) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(pred)) return true } catch { /* navigation */ }
    await page.waitForTimeout(step)
  }
  return false
}
const oc = (page) => page.evaluate(() => window.__openworld.overviewCine())
const st = (page) => page.evaluate(() => window.__openworld.state())

let failed = false
try {
  // =================================================================== A. fresh session: auto-play
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, errors, resourceErrors } = await newPage(context, BASE + '/?quality=standard' + EXTRA_QS + '&run=' + Date.now())
  const shot = async (name) => {
    const p = resolve(SHOT_DIR, name)
    await page.screenshot({ path: p })
    samples.shots.push('evidence/pano-w34/shots/' + name)
    return p
  }
  const ready = await waitFor(page, () => !!(window.__openworld && window.__openworld.state().ready), 120000, 100)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  const atReady = await page.evaluate(() => ({
    ready: window.__openworld.state().ready,
    screen: window.__openworld.state().screen,
    active: window.__openworld.overviewCine().active,
    autoStartedAt: window.__openworld.overviewCine().gate.autoStartedAt,
    reason: window.__openworld.overviewCine().autoGate.reason,
    loadHidden: document.getElementById('load-layer').classList.contains('is-hidden'),
    loadLayerVisible: !document.getElementById('load-layer').classList.contains('is-hidden'),
  }))
  samples.atReady = atReady
  check('gate.notBeforeReady', atReady.ready === true && atReady.active === false && atReady.autoStartedAt == null, JSON.stringify(atReady))
  check('gate.titleShownFirst', atReady.screen === 'title', atReady.screen)

  const autoActive = await waitFor(page, () => window.__openworld.overviewCine().active === true, 20000, 60)
  check('auto.startsAfterReady', autoActive)
  const a0 = await oc(page)
  samples.autoSnapshot = {
    tMs: a0.tMs, totalMs: a0.totalMs, phase: a0.phase, stationIndex: a0.stationIndex, stationId: a0.stationId,
    overlayMode: a0.overlayMode, overlayVisible: a0.overlayVisible, auto: a0.auto, source: a0.source,
    gate: a0.gate, autoGate: a0.autoGate, visited: a0.visited, camera: a0.camera,
  }
  const g = a0.gate
  check('gate.autoStartsAfterAssets',
    a0.active === true && g.autoStartedAt != null && g.appReadyAt != null && g.sceneReadyAt != null && g.assetsReadyAt != null &&
    g.appReadyAt <= g.sceneReadyAt && g.sceneReadyAt <= g.assetsReadyAt && g.assetsReadyAt <= g.autoStartedAt,
    JSON.stringify({ appReadyAt: Math.round(g.appReadyAt), sceneReadyAt: Math.round(g.sceneReadyAt), assetsReadyAt: Math.round(g.assetsReadyAt), autoStartedAt: Math.round(g.autoStartedAt), waited: g.autoWaitedMs }))
  check('gate.hlods26Ready', g.hlod.total === 26 && g.hlod.readyCount === 26 && g.hlod.errorCount === 0 && g.hlod.missingCount === 0 && g.hlod.triangles > 30000 && g.hlod.bytes > 5000000,
    JSON.stringify(g.hlod))
  check('auto.titleMode', a0.overlayMode === 'title' && a0.overlayVisible === true && a0.auto === true && a0.source === 'auto' && a0.autoGate.reason === 'started', JSON.stringify({ mode: a0.overlayMode, auto: a0.auto, source: a0.source, reason: a0.autoGate.reason }))
  check('auto.startsAtDaimiao', a0.stationIndex === 0 && a0.stationId === 'daimiao' && a0.phase === 'intro' && a0.tMs < 4000, JSON.stringify({ station: a0.stationId, phase: a0.phase, tMs: a0.tMs }))
  check('auto.sessionMarked', a0.autoGate.played === true && (await page.evaluate(() => { try { return sessionStorage.getItem('shuyou-ts.overview-cine.auto.v1') } catch { return null } })) === '1', 'sessionStorage shuyou-ts.overview-cine.auto.v1=1')
  const plan = a0.plan
  check('plan.26beats', plan.stationCount === 26 && plan.coverageCount === 26 && plan.beats.length === 26 && plan.stationIds.length === 26 && new Set(plan.stationIds).size === 26,
    JSON.stringify({ count: plan.stationCount, coverage: plan.coverageCount, totalMs: plan.totalMs, first: plan.stationIds[0], last: plan.stationIds[25] }))
  check('plan.order', plan.stationIds[0] === 'daimiao' && plan.stationIds[25] === 'riguanfeng' && plan.beats.every((b, i) => b.order === i + 1 && b.windowEndMs > b.windowStartMs && b.focusEndMs > b.focusStartMs && b.name.length > 0),
    '26 ordered beats, non-empty focus + current-station windows')
  check('plan.southToNorthLowToHigh', plan.beats[0].z > plan.beats[25].z + 6000 && plan.beats[25].z < -6000 && plan.beats[25].altitudeM > plan.beats[0].altitudeM + 1200 && a0.camera.position[2] > 300 && a0.camera.position[1] < 200, JSON.stringify({ z0: plan.beats[0].z, z25: plan.beats[25].z, alt0: plan.beats[0].altitudeM, alt25: plan.beats[25].altitudeM, cam0: a0.camera.position.map(Math.round) }))
  // ---- W34b user feedback: keep close-up hero focus views, travel between them as straight chords (no route turns) ----
  const transit = plan.transit || {}
  const chordCutOk = transit.mode === 'straight-chord' && transit.chordTotalM > 7000 && transit.chordTotalM < transit.routeTotalM && transit.cutM > 1000 && transit.liftApplied >= 1
  const beatsSok = plan.beats.every((b, i) => b.focusEndS > b.focusStartS && b.sLook >= 0 && b.sLook <= plan.routeSMax + 1 && (i === 0 || b.focusStartS >= plan.beats[i - 1].focusEndS - 1e-6) && (i === 0 || b.sLook >= plan.beats[i - 1].sLook - 1) && (i === 25 ? b.travelLiftM === 0 : b.travelLiftM >= 0))
  samples.transit = { transit, totalMs: plan.totalMs, sLook0: plan.beats[0].sLook, sLook25: plan.beats[25].sLook }
  check('plan.chordTransit', chordCutOk && beatsSok && plan.totalMs > 70000 && plan.totalMs < 90000, JSON.stringify(transit))
  const dom = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const rect = (s) => { const el = q(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } }
    const layer = q('#overview-cine-layer')
    return {
      layerVisible: !!layer && !layer.classList.contains('is-hidden'),
      layerMode: layer?.dataset.mode, layerPhase: layer?.dataset.phase,
      topbar: rect('#overview-cine-layer .oc-topbar'), startBtn: rect('#start-btn'),
      topName: q('#overview-cine-top-name')?.textContent, topOrder: q('#overview-cine-top-order')?.textContent,
      dots: document.querySelectorAll('#overview-cine-layer .oc-dot').length,
      dotCurrent: q('#overview-cine-layer .oc-dot[data-state="current"]')?.getAttribute('data-station-index'),
      pause: !!q('#overview-cine-pause'), skip: !!q('#overview-cine-skip'), exit: !!q('#overview-cine-exit'),
      titleLink: !!q('#overview-cine-title-link'),
      bodyClass: document.body.className,
      startLayerDisplay: getComputedStyle(q('#start-layer')).display,
    }
  })
  samples.domAtAuto = dom
  check('auto.overlayDom', dom.layerVisible && dom.layerMode === 'title' && dom.dots === 26 && dom.topName === '岱庙' && dom.dotCurrent === '0' && dom.pause && dom.skip && dom.exit, JSON.stringify({ mode: dom.layerMode, dots: dom.dots, top: dom.topName, cur: dom.dotCurrent }))
  check('auto.titleStillInteractive', dom.startBtn && dom.topbar && dom.topbar.bottom <= dom.startBtn.y && dom.startLayerDisplay !== 'none' && /overview-cine-title/.test(dom.bodyClass), JSON.stringify({ topbar: dom.topbar, startBtn: dom.startBtn }))
  await page.waitForTimeout(500)
  await shot('01-title-auto.png')

  // ------------------------------------------------------------- pause (Space) / resume
  const tBeforePause = (await oc(page)).tMs
  await page.keyboard.press('Space')
  await page.waitForTimeout(120)
  const p1 = await oc(page)
  await page.waitForTimeout(600)
  const p2 = await oc(page)
  const pausedDom = await page.evaluate(() => ({ paused: document.querySelector('#overview-cine-layer')?.classList.contains('is-paused'), label: document.querySelector('#overview-cine-pause .oc-btn-label')?.textContent, badge: getComputedStyle(document.getElementById('overview-cine-paused')).display }))
  check('pause.spaceFreezesClock', p1.paused === true && p2.paused === true && p2.tMs === p1.tMs && p1.tMs >= tBeforePause, JSON.stringify({ tBeforePause, p1: p1.tMs, p2: p2.tMs }))
  check('pause.uiReflects', pausedDom.paused === true && pausedDom.label === '继续' && pausedDom.badge !== 'none', JSON.stringify(pausedDom))
  await shot('02-title-paused.png')
  await page.keyboard.press('Space')
  await page.waitForTimeout(450)
  const p3 = await oc(page)
  check('pause.spaceResumes', p3.paused === false && p3.active === true && p3.tMs > p2.tMs, JSON.stringify({ t: p3.tMs, paused: p3.paused }))

  // ------------------------------------------------------------- skip (Enter)
  const posBeforeSkip = await st(page)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  const sk = await oc(page)
  const skState = await st(page)
  const skDom = await page.evaluate(() => ({ layerHidden: document.getElementById('overview-cine-layer').classList.contains('is-hidden'), fab: (() => { const el = document.getElementById('overview-cine-fab'); if (!el) return null; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { display: cs.display, w: Math.round(r.width), h: Math.round(r.height) } })(), bodyClass: document.body.className }))
  check('skip.enterEndsCine', sk.active === false && sk.endReason === 'skipped' && sk.skipped === true && sk.overlayVisible === false, JSON.stringify({ active: sk.active, endReason: sk.endReason, skipped: sk.skipped }))
  check('skip.restoresTitle', skState.screen === 'title' && skState.s === 0 && near(skState.x, posBeforeSkip.x, 0.01) && near(skState.z, posBeforeSkip.z, 0.01) && skDom.layerHidden === true && skDom.bodyClass.indexOf('overview-cine') < 0, JSON.stringify({ screen: skState.screen, s: skState.s, body: skDom.bodyClass }))
  check('skip.fabVisibleAgain', !!skDom.fab && skDom.fab.display !== 'none' && skDom.fab.w > 40, JSON.stringify(skDom.fab))
  await shot('03-title-after-skip.png')

  // ------------------------------------------------------------- once per session (reload)
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready2 = await waitFor(page, () => !!(window.__openworld && window.__openworld.state().ready), 120000, 100)
  await page.waitForTimeout(2600) // long enough that a fresh auto-play would have started
  const afterReload = await oc(page)
  samples.afterReload = { active: afterReload.active, auto: afterReload.autoGate, tMs: afterReload.tMs, screen: afterReload.screen }
  check('once.reloadNoAutoplay', ready2 && afterReload.active === false && afterReload.overlayVisible === false && afterReload.autoGate.played === true && afterReload.autoGate.reason === 'session-seen', JSON.stringify(afterReload.autoGate))
  const afterReloadState = await st(page)
  check('once.titleCleanAfterReload', afterReloadState.screen === 'title' && afterReloadState.s === 0, afterReloadState.screen)

  // ------------------------------------------------------------- permanent button → immersive
  const btnBefore = await page.evaluate(() => { const el = document.getElementById('overview-cine-fab'); const r = el?.getBoundingClientRect(); return { text: el?.textContent, w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0), x: Math.round(r?.x ?? 0), y: Math.round(r?.y ?? 0), inHud: !!el?.closest('#hud-root'), titleLink: document.getElementById('overview-cine-title-link')?.textContent ?? null } })
  samples.fab = btnBefore
  check('button.permanentVisible', btnBefore.text === '泰山全景飞览' && btnBefore.w > 40 && btnBefore.h > 20 && btnBefore.inHud === false && btnBefore.titleLink === '泰山全景飞览', JSON.stringify(btnBefore))
  await page.click('#overview-cine-fab')
  const imm = await waitFor(page, () => window.__openworld.overviewCine().active === true, 30000)
  const im0 = await oc(page)
  const imDom = await page.evaluate(() => ({ mode: document.getElementById('overview-cine-layer')?.dataset.mode, body: document.body.className, startDisplay: getComputedStyle(document.getElementById('start-layer')).display, hudDisplay: getComputedStyle(document.getElementById('hud-root')).display, heroName: document.getElementById('overview-cine-station-name')?.textContent, dots: document.querySelectorAll('#overview-cine-layer .oc-dot').length }))
  check('button.opensImmersive', imm && im0.active === true && im0.overlayMode === 'immersive' && im0.source === 'button' && imDom.mode === 'immersive' && /overview-cine-immersive/.test(imDom.body), JSON.stringify({ mode: im0.overlayMode, source: im0.source, body: imDom.body }))
  check('immersive.hidesTitleHud', imDom.startDisplay === 'none' && imDom.hudDisplay === 'none' && imDom.heroName === '岱庙' && imDom.dots === 26, JSON.stringify({ startDisplay: imDom.startDisplay, hudDisplay: imDom.hudDisplay, heroName: imDom.heroName }))
  await page.waitForTimeout(700)
  await shot('04-immersive-intro.png')

  // ------------------------------------------------------------- station beats: seek + lookAt + screenshots
  await page.keyboard.press('Space') // pause while inspecting frames
  await page.waitForTimeout(150)
  const seekIds = [24, 0, 10, 19, 25]
  const seekShots = { 24: '05-station-25-yuhuangding.png', 0: '06-station-01-daimiao.png', 10: '07-station-11-zhongtianmen.png', 19: '08-station-20-nantianmen.png', 25: '09-station-26-riguanfeng.png' }
  for (const idx of seekIds) {
    await page.evaluate((i) => window.__openworld.overviewCineSeekStation(i), idx)
    await page.waitForTimeout(950)
    const s = await oc(page)
    const beat = s.plan.beats[idx]
    const domNow = await page.evaluate(() => ({ name: document.getElementById('overview-cine-station-name')?.textContent, order: document.getElementById('overview-cine-station-order')?.textContent, alt: document.getElementById('overview-cine-altitude')?.textContent, cur: document.querySelector('#overview-cine-layer .oc-dot[data-state="current"]')?.getAttribute('data-station-index'), top: document.getElementById('overview-cine-top-name')?.textContent }))
    const lookOk = s.pose && Math.hypot(s.pose.lookAt[0] - beat.lookAt[0], s.pose.lookAt[2] - beat.lookAt[2]) < 0.01 && Math.abs(s.pose.lookAt[1] - beat.lookAt[1]) < 0.01
    const camOk = s.camera && Math.hypot(s.camera.position[0] - s.pose.position[0], s.camera.position[2] - s.pose.position[2]) < 1.5
    check('station.' + beat.id, s.active === true && s.paused === true && s.stationIndex === idx && s.stationId === beat.id && s.phase === 'focus' && lookOk && s.pose.stationDistanceM > 20 && s.pose.stationDistanceM < 95 && camOk && domNow.name === beat.name && domNow.cur === String(idx) && domNow.top === beat.name,
      JSON.stringify({ idx, id: s.stationId, name: domNow.name, order: domNow.order, alt: domNow.alt, dist: +s.pose.stationDistanceM.toFixed(1), lookOk, camOk, phase: s.phase }))
    if (seekShots[idx]) await shot(seekShots[idx])
  }
  const seenAfterSeek = (await oc(page)).visited
  check('station.seekVisited', [0, 10, 19, 24, 25].every((i) => seenAfterSeek.indexOf(i) >= 0), JSON.stringify(seenAfterSeek))

  // ------------------------------------------------------------- exit (Esc) → title intact
  await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
  const ex = await oc(page)
  const exState = await st(page)
  const exDom = await page.evaluate(() => ({ startDisplay: getComputedStyle(document.getElementById('start-layer')).display, body: document.body.className, overlayHidden: document.getElementById('overview-cine-layer').classList.contains('is-hidden'), fabDisplay: getComputedStyle(document.getElementById('overview-cine-fab')).display }))
  check('exit.escapeRestoresTitle', ex.active === false && ex.endReason === 'exited' && exState.screen === 'title' && exDom.startDisplay !== 'none' && exDom.overlayHidden === true && /overview-cine/.test(exDom.body) === false && exDom.fabDisplay !== 'none', JSON.stringify({ endReason: ex.endReason, screen: exState.screen, body: exDom.body, fab: exDom.fabDisplay }))
  await shot('10-title-after-exit.png')

  // ------------------------------------------------------------- 26/26 coverage: 6× rate full run
  await page.evaluate(() => {
    window.__ovSeen = []
    window.__ovS = []
    window.__ovTimer = setInterval(() => {
      const o = window.__openworld.overviewCine()
      if (!o.active || !o.pose) return
      if (window.__ovSeen[window.__ovSeen.length - 1] !== o.stationIndex) window.__ovSeen.push(o.stationIndex)
      window.__ovS.push(o.pose.s)
    }, 25)
  })
  const preRun = await st(page)
  const started = await page.evaluate(async () => await window.__openworld.overviewCineStart({ rate: 6 }))
  check('coverage.startRate6', started === true)
  const done = await waitFor(page, () => { const o = window.__openworld.overviewCine(); return o.active === false && o.endReason === 'completed' }, 40000, 100)
  check('coverage.completedAt6x', done)
  const cov = await page.evaluate(() => { clearInterval(window.__ovTimer); const o = window.__openworld.overviewCine(); const s = window.__openworld.state(); return { seen: window.__ovSeen.slice(), visited: o.visited.slice(), sSamples: window.__ovS.slice(), endReason: o.endReason, endMs: o.endedAt, totalMs: o.totalMs, screen: s.screen, s: s.s, x: s.x, z: s.z, overlayVisible: o.overlayVisible, body: document.body.className, fab: getComputedStyle(document.getElementById('overview-cine-fab')).display, camera: o.camera, fov: o.camera?.fovDeg } })
  samples.coverage = cov
  // visited = app-side per-frame set (authoritative). seen = 25 ms setInterval sampler — under load it may skip a short
  // beat (hike-merge saw first-run 50/51: seen missing 13,18 while visited had all 26) → only require it to be ordered.
  const seenOrdered = cov.seen.every((v, i) => i === 0 || v > cov.seen[i - 1])
  check('coverage.26of26', cov.visited.length === 26 && cov.visited.every((v, i) => v === i) && seenOrdered && cov.seen.length >= 20, JSON.stringify({ visited: cov.visited, seen: cov.seen }))
  check('coverage.completedRestores', cov.endReason === 'completed' && cov.screen === 'title' && cov.s === preRun.s && near(cov.x, preRun.x, 0.01) && near(cov.z, preRun.z, 0.01) && cov.overlayVisible === false && cov.body.indexOf('overview-cine') < 0 && cov.fab !== 'none', JSON.stringify({ endReason: cov.endReason, screen: cov.screen, s: cov.s, fab: cov.fab }))
  const chordRun = (() => {
    const ss = cov.sSamples
    let sMono = true
    for (let i = 1; i < ss.length; i++) if (ss[i] < ss[i - 1] - 1e-6) sMono = false
    return { n: ss.length, sMono, sStart: Math.round(ss[0]), sEnd: Math.round(ss[ss.length - 1]), sMax: Math.round(plan.routeSMax) }
  })()
  samples.chordRun = chordRun
  check('coverage.sPathInOrder', chordRun.n > 100 && chordRun.sMono === true && chordRun.sStart < -100 && chordRun.sEnd > 9700, JSON.stringify(chordRun))
  await shot('11-title-after-completion.png')

  // ------------------------------------------------------------- input is not locked after exit
  const lockInfo = await page.evaluate(() => ({ pointerLock: document.pointerLockElement !== null, locked: window.__openworld.state().locked }))
  check('input.pointerNotLocked', lockInfo.pointerLock === false && lockInfo.locked === false, JSON.stringify(lockInfo))
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(250)
  const mapOpen = await page.evaluate(() => window.__openworld.map().open)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const mapClosed = await page.evaluate(() => window.__openworld.map().open)
  check('input.keyboardWorksAfterExit', mapOpen === true && mapClosed === false, JSON.stringify({ mapOpen, mapClosed }))
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(200)
  await page.click('#overview-cine-fab')
  const fromPlay = await waitFor(page, () => window.__openworld.overviewCine().active === true, 30000)
  const fp0 = await oc(page)
  check('input.manualFromPlaying', fromPlay && fp0.overlayMode === 'immersive' && (await st(page)).screen === 'playing', JSON.stringify({ mode: fp0.overlayMode }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  const afterPlayExit = await page.evaluate(() => { const s = window.__openworld.state(); const o = window.__openworld.overviewCine(); return { screen: s.screen, active: o.active, endReason: o.endReason, pointerLock: document.pointerLockElement !== null, x: s.x, z: s.z, s: s.s } })
  check('input.exitBackToPlaying', afterPlayExit.screen === 'playing' && afterPlayExit.active === false && afterPlayExit.endReason === 'exited' && afterPlayExit.pointerLock === false, JSON.stringify(afterPlayExit))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const pausedState = await page.evaluate(() => window.__openworld.state().screen)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const resumedState = await page.evaluate(() => window.__openworld.state().screen)
  check('input.keyboardRestoredAfterPlayingExit', pausedState === 'paused' && resumedState === 'playing', JSON.stringify({ pausedState, resumedState }))
  // the gate spawn is 244 m off the guide (s stays 0): teleport onto the route anchor so s is measurable
  await page.evaluate(() => window.__openworld.teleportAtS(0))
  const walk = await page.evaluate(async () => { const before = window.__openworld.state(); const r = await window.__openworld.simulate(2.0, { stopAt: 3 }); const after = window.__openworld.state(); return { beforeS: before.s, afterS: after.s, dx: +(after.x - before.x).toFixed(2), dz: +(after.z - before.z).toFixed(2), ok: r.ok, groundedTicks: r.groundedTicks, movedM: +(Math.abs(after.x - before.x) + Math.abs(after.z - before.z)).toFixed(2) } })
  check('input.simulationMovesAfterExit', walk.afterS > walk.beforeS + 1 && walk.ok === true && walk.movedM > 1, JSON.stringify(walk))
  check('no.pageErrors', errors.length === 0, errors.slice(0, 3).join(' | '))
  samples.resourceErrors = resourceErrors.slice(0, 10)
  await context.close()

  // =================================================================== B. prefers-reduced-motion: no auto
  const reducedCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const rp = await newPage(reducedCtx, BASE + '/?quality=standard' + EXTRA_QS + '&run=' + Date.now())
  const rReady = await waitFor(rp.page, () => !!(window.__openworld && window.__openworld.state().ready), 120000, 100)
  await rp.page.waitForTimeout(2600)
  const r0 = await oc(rp.page)
  samples.reducedMotion = { ready: rReady, active: r0.active, autoGate: r0.autoGate }
  check('reduced.noAutoPlay', rReady && r0.active === false && r0.autoGate.reducedMotion === true && r0.autoGate.reason === 'reduced-motion' && r0.autoGate.played === false, JSON.stringify(r0.autoGate))
  await rp.page.click('#overview-cine-fab')
  const rActive = await waitFor(rp.page, () => window.__openworld.overviewCine().active === true, 30000)
  check('reduced.buttonStillWorks', rActive === true, 'manual immersive start under reduced motion')
  await rp.page.evaluate(() => window.__openworld.overviewCineExit())
  check('reduced.noPageErrors', rp.errors.length === 0, rp.errors.slice(0, 2).join(' | '))
  await reducedCtx.close()

  // =================================================================== C. ?overview=0 disables auto
  const optCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const op = await newPage(optCtx, BASE + '/?quality=standard&overview=0' + EXTRA_QS + '&run=' + Date.now())
  const oReady = await waitFor(op.page, () => !!(window.__openworld && window.__openworld.state().ready), 120000, 100)
  await op.page.waitForTimeout(2200)
  const o0 = await oc(op.page)
  samples.queryOptOut = { ready: oReady, active: o0.active, autoGate: o0.autoGate }
  check('optout.noAutoPlay', oReady && o0.active === false && o0.autoGate.queryDisabled === true && o0.autoGate.reason === 'query-off' && o0.autoGate.played === false, JSON.stringify(o0.autoGate))
  const oBtn = await op.page.evaluate(() => { const el = document.getElementById('overview-cine-fab'); return !!el && getComputedStyle(el).display !== 'none' })
  check('optout.fabStillVisible', oBtn === true)
  await op.page.evaluate(async () => await window.__openworld.overviewCineStart())
  const oActive = await waitFor(op.page, () => window.__openworld.overviewCine().active === true, 30000)
  check('optout.manualStillWorks', oActive === true)
  await op.page.evaluate(() => window.__openworld.overviewCineExit())
  await optCtx.close()
} catch (error) {
  failed = true
  check('e2e.uncaught', false, error instanceof Error ? (error.stack || error.message) : String(error))
  console.error(error)
}

const passed = checks.filter((c) => c.ok).length
const summary = {
  spec: 'pano-overview-e2e',
  task: 'W34 task-151 泰山全景飞览',
  generatedAt: new Date().toISOString(),
  url: BASE,
  extraQuery: EXTRA_QS,
  viewport: '1440x900 (A) / 1280x800 (B,C)',
  total: checks.length,
  passed,
  failed: checks.length - passed,
  ok: checks.length > 0 && checks.every((c) => c.ok),
  checks,
  samples,
}
writeFileSync(OUT, JSON.stringify(summary, null, 2))
console.log('\n' + passed + '/' + checks.length + ' checks passed — ' + OUT)
await browser.close()
if (passed !== checks.length || failed) process.exit(1)