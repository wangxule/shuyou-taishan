/**
 * CUI-01..08 regression e2e (task-139) — real dev/e2e app + real keyboard + real DOM.
 *
 *   A. 听山 text field: Space / u / arrows stay native; U inside the field no longer closes the
 *      panel; Esc-from-field closes + releases focus; settings checkbox Space, range Arrow, Tab
 *      focus move, button Space all work (CUI-01, CUI-02).
 *   B. localStorage getter throws SecurityError: app still reaches ready; no stuck loading, no fatal.
 *      (CUI-03)
 *   C. playtimeSec is cumulative across reload (4200 -> >=4200, then grows); mismatched
 *      worldVersion does NOT restore s but keeps flags/stamps; matching worldVersion restores s.
 *      (CUI-04, CUI-06)
 *   D. save write failure (QuotaExceeded) -> pause note says 保存失败 (never 已保存), storage untouched;
 *      after restoring writes the note flips back to 已保存. (CUI-05)
 *   E1. photo mode hides the ♪ 听山 fab and audioGuideToggle(true) is vetoed; photoExit restores it.
 *      (CUI-08)
 *   E2. on the default mainline, P during the station-arrival reveal is ignored; after the arrival
 *      completes P enters photo again. (CUI-07)
 *
 * Usage: node tests/core-ui-fixes-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/core-ui-fixes-e2e.json
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.CORE_UI_FIXES_E2E_OUT || resolve(ROOT, 'evidence', 'core-ui-fixes-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const WORLD_VERSION = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8')).contentHash

const checks = []
const samples = {}
let failed = false
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}

const waitFor = async (pred, timeout = 6000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await pred()) return true } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 70))
  }
  return false
}

async function openPage(context) {
  const page = await context.newPage()
  const errors = { console: [], page: [] }
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => errors.page.push(String(e).slice(0, 700)))
  return { page, errors }
}

async function openStreet(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const { page, errors } = await openPage(context)
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
  return { context, page, errors, ready }
}

// ---------------------------------------------------------------- A: keyboard (CUI-01, CUI-02)
async function scenarioA(browser) {
  const { context, page, errors, ready } = await openStreet(browser)
  try {
    check('A.bootReady', ready)
    if (!ready) throw new Error('street not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)

    // --- CUI-01/02: typing in the 听山 question field ---
    await page.keyboard.press('KeyU')
    const opened = await waitFor(() => page.evaluate(() => window.__openworld.audioGuide()?.open === true), 3000)
    check('A.audioGuideOpensWithU', opened)
    await page.focus('#ag-ai-input')
    await page.keyboard.type('hello world')
    check('A.audioGuideSpaceTyped', (await page.inputValue('#ag-ai-input')) === 'hello world', await page.inputValue('#ag-ai-input'))
    await page.keyboard.type('u')
    await page.waitForTimeout(120)
    const afterU = await page.evaluate(() => ({ open: window.__openworld.audioGuide()?.open, val: document.getElementById('ag-ai-input').value }))
    check('A.audioGuideStaysOpenOnU', afterU.open === true && afterU.val === 'hello worldu', JSON.stringify(afterU))
    await page.keyboard.press('ArrowLeft')
    const caret = await page.evaluate(() => document.getElementById('ag-ai-input').selectionStart)
    check('A.audioGuideArrowMovesCaret', caret === 'hello worldu'.length - 1, String(caret))
    await page.keyboard.press('Escape')
    check('A.escFromFieldClosesPanel', await waitFor(() => page.evaluate(() => window.__openworld.audioGuide()?.open === false), 2000))
    check('A.screenStillPlayingAfterClose', (await page.evaluate(() => window.__openworld.state().screen)) === 'playing')
    await page.keyboard.press('Escape')
    check('A.secondEscPausesAfterFieldClose', await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'paused'), 2000))
    check('A.pauseMenuVisible', await page.evaluate(() => window.__openworld.settings().pauseOpen === true))

    // --- CUI-01: settings dialog native keyboard: checkbox Space, range Arrow, Tab, button Space ---
    await page.click('#pause-settings-btn')
    check('A.settingsOpensFromPause', await waitFor(() => page.evaluate(() => window.__openworld.settings().panelOpen === true), 3000))
    const s0 = (await page.evaluate(() => window.__openworld.settings())).settings
    await page.focus('#settings-highcontrast')
    await page.keyboard.press('Space')
    await page.waitForTimeout(200)
    const s1 = (await page.evaluate(() => window.__openworld.settings())).settings
    check('A.spaceTogglesCheckbox', s1.highContrast === !s0.highContrast && (await page.isChecked('#settings-highcontrast')) === s1.highContrast, JSON.stringify({ before: s0.highContrast, after: s1.highContrast }))
    await page.focus('#settings-fov')
    const fovBefore = await page.inputValue('#settings-fov')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(250)
    const fovAfter = await page.inputValue('#settings-fov')
    const fovSetting = (await page.evaluate(() => window.__openworld.settings())).settings.fov
    check('A.arrowAdjustsRange', Number(fovAfter) > Number(fovBefore) && Math.abs(Number(fovAfter) - fovSetting) < 1e-6, JSON.stringify({ fovBefore, fovAfter, fovSetting }))
    await page.focus('#settings-close')
    await page.keyboard.press('Tab')
    await page.waitForTimeout(120)
    const tabInfo = await page.evaluate(() => ({ id: document.activeElement?.id || '', inside: !!document.getElementById('settings-layer')?.contains(document.activeElement), isBody: document.activeElement === document.body }))
    check('A.tabMovesFocusInsideDialog', tabInfo.id !== 'settings-close' && tabInfo.inside && !tabInfo.isBody, JSON.stringify(tabInfo))
    await page.focus('#settings-close')
    await page.keyboard.press('Space')
    await page.waitForTimeout(250)
    const afterSpace = await page.evaluate(() => ({ panelOpen: window.__openworld.settings().panelOpen, screen: window.__openworld.state().screen, pauseOpen: window.__openworld.settings().pauseOpen }))
    check('A.spaceActivatesButton', afterSpace.panelOpen === false && afterSpace.screen === 'paused' && afterSpace.pauseOpen === true, JSON.stringify(afterSpace))
    await page.keyboard.press('Escape')
    check('A.escResumesFromPause', await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'playing'), 2500))
    check('A.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('A.noConsoleErrors', errors.console.length === 0, errors.console.join(' | ').slice(0, 400))
  } catch (error) {
    check('A.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

// ---------------------------------------------------------------- B: blocked localStorage (CUI-03)
async function scenarioB(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Access denied by privacy settings', 'SecurityError') },
    })
  })
  const { page, errors } = await openPage(context)
  try {
    await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
    const info = await page.evaluate(() => ({
      hasApi: !!window.__openworld,
      phase: document.getElementById('load-phase')?.textContent || '',
      loadHidden: document.getElementById('load-layer')?.classList.contains('is-hidden') === true,
      fatalHidden: document.getElementById('fatal-layer')?.classList.contains('is-hidden') === true,
      errors: window.__openworld ? window.__openworld.errors() : null,
      fov: window.__openworld ? window.__openworld.settings().settings.fov : null,
      screen: window.__openworld ? window.__openworld.state().screen : null,
    }))
    samples.blockedStorage = info
    check('B.storageGetterThrows_bootReady', ready === true && info.hasApi === true, JSON.stringify(info).slice(0, 400))
    check('B.noStuckLoadingOrFatal', info.loadHidden === true && info.fatalHidden === true, JSON.stringify({ loadHidden: info.loadHidden, fatalHidden: info.fatalHidden, phase: info.phase }))
    check('B.defaultsApplied', info.fov === 1.18 && info.screen === 'title', JSON.stringify({ fov: info.fov, screen: info.screen }))
    check('B.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('B.noAppErrors', Array.isArray(info.errors) && info.errors.length === 0, JSON.stringify(info.errors))
    // The app still plays with in-memory storage; a save attempt reports failure instead of crashing.
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    await page.keyboard.press('Escape')
    const paused = await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'paused'), 2000)
    const note = (await page.locator('#pause-save-note').textContent()) || ''
    check('B.playableWithBlockedStorage', paused && note.includes('保存失败') && !note.includes('已保存'), note.slice(0, 200))
  } catch (error) {
    check('B.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

// ---------------------------------------------------------------- C: playtime + worldVersion (CUI-04, CUI-06)
async function mutateSave(page, fn) {
  return page.evaluate(async (mutateSrc) => {
    const sm = await import('/src/core/saveMigration.ts')
    const raw = JSON.parse(localStorage.getItem('shuyou-ts.save.v1'))
    // eslint-disable-next-line no-new-func
    new Function('state', mutateSrc)(raw.state)
    raw.checksum = sm.saveStateChecksum(raw.state)
    localStorage.setItem('shuyou-ts.save.v1', JSON.stringify(raw))
    // Keep the pagehide autosave from overwriting the seeded envelope during the reload.
    window.__openworldApp.suppressPagehideSave = true
    return raw.state
  }, fn)
}

async function scenarioC(browser) {
  const { context, page, errors, ready } = await openStreet(browser)
  try {
    check('C.bootReady', ready)
    if (!ready) throw new Error('street not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    const spawnS = (await page.evaluate(() => window.__openworld.state())).s
    samples.streetSpawnS = spawnS
    const seedOk = await page.evaluate(() => window.__openworld.gameplaySave('cui04-seed'))
    const seedEnv = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.playtimeSec)
    check('C.playtimeSeed', seedOk === true && typeof seedEnv === 'number' && seedEnv < 120, JSON.stringify({ seedOk, seedEnv }))
    await mutateSave(page, 'state.playtimeSec = 4200')
    await page.reload({ waitUntil: 'domcontentloaded' })
    const ready2 = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
    check('C.reload.ready', ready2)
    if (!ready2) throw new Error('reload not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    await page.evaluate(() => window.__openworld.gameplaySave('cui04-after'))
    const pt1 = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.playtimeSec)
    check('C.playtimeCumulativeAfterReload', pt1 >= 4200, JSON.stringify({ seedEnv, loadedBase: 4200, after: pt1 }))
    await page.waitForTimeout(1200)
    await page.evaluate(() => window.__openworld.gameplaySave('cui04-after2'))
    const pt2 = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.playtimeSec)
    check('C.playtimeGrowsWithinSession', pt2 >= pt1 + 1, JSON.stringify({ pt1, pt2 }))

    // CUI-06: (a) mismatched worldVersion => s not restored, flags/stamps kept
    await mutateSave(page, "state.s = 1667; state.flags['cui06.keep'] = true; state.stamps = ['stamp.cslice.guanmiao']; if (state.gameplay) { state.gameplay.flags['cui06.keep'] = true; state.gameplay.stamps = ['stamp.cslice.guanmiao'] } state.worldVersion = 'OLD-WORLD-HASH-000'")
    await page.reload({ waitUntil: 'domcontentloaded' })
    const ready3 = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
    check('C.mismatch.reloadReady', ready3)
    if (!ready3) throw new Error('mismatch reload not ready')
    await page.waitForTimeout(250)
    const mis = await page.evaluate(() => ({
      s: window.__openworld.state().s,
      note: document.getElementById('start-load-note')?.textContent || '',
      flag: window.__openworld.gameplay()?.state.flags['cui06.keep'] ?? null,
      stampCount: window.__openworld.gameplay()?.view.journal.stampCount ?? -1,
      worldVersionInStorage: JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.worldVersion,
    }))
    samples.worldVersionMismatch = mis
    check('C.mismatch.sNotRestored', Math.abs(mis.s - 1667) > 5 && Math.abs(mis.s - spawnS) < 3, JSON.stringify({ s: mis.s, spawnS, seeded: 1667 }))
    check('C.mismatch.progressKept', mis.flag === true && mis.stampCount >= 1, JSON.stringify({ flag: mis.flag, stampCount: mis.stampCount }))
    check('C.mismatch.noticeShown', mis.note.includes('旧版本存档'), mis.note)
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    await page.evaluate(() => window.__openworld.gameplaySave('cui06-after-mismatch'))
    const wvAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.worldVersion)
    check('C.mismatch.nextSaveUsesCurrentWorld', wvAfter === WORLD_VERSION, String(wvAfter))

    // CUI-06: (b) matching worldVersion => s restored (positive control)
    await mutateSave(page, 'state.s = 1667; state.worldVersion = ' + JSON.stringify(WORLD_VERSION))
    await page.reload({ waitUntil: 'domcontentloaded' })
    const ready4 = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
    check('C.match.reloadReady', ready4)
    if (!ready4) throw new Error('match reload not ready')
    await page.waitForTimeout(250)
    const matched = await page.evaluate(() => ({ s: window.__openworld.state().s, note: document.getElementById('start-load-note')?.textContent || '' }))
    samples.worldVersionMatch = matched
    check('C.match.sRestored', Math.abs(matched.s - 1667) < 5, 's=' + matched.s)
    check('C.match.noMismatchNotice', !matched.note.includes('旧版本存档'), matched.note)
    check('C.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('C.noConsoleErrors', errors.console.length === 0, errors.console.join(' | ').slice(0, 400))
  } catch (error) {
    check('C.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

// ---------------------------------------------------------------- D: save failure feedback (CUI-05)
async function scenarioD(browser) {
  const { context, page, errors, ready } = await openStreet(browser)
  try {
    check('D.bootReady', ready)
    if (!ready) throw new Error('street not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    await page.keyboard.press('Escape')
    check('D.paused', await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'paused'), 2000))
    const before = await page.evaluate(() => localStorage.getItem('shuyou-ts.save.v1'))
    await page.evaluate(() => {
      window.__cui05OrigSetItem = Storage.prototype.setItem
      Storage.prototype.setItem = function () { throw new DOMException('quota exceeded', 'QuotaExceededError') }
    })
    await page.click('#pause-save-btn')
    await page.waitForTimeout(300)
    const failState = await page.evaluate(() => ({
      note: document.getElementById('pause-save-note')?.textContent || '',
      toast: document.getElementById('toast')?.textContent || '',
      raw: localStorage.getItem('shuyou-ts.save.v1'),
      lastError: window.__openworldApp.saveService.lastError || null,
    }))
    check('D.failureNoteSaysFailed', failState.note.includes('保存失败') && !failState.note.includes('已保存'), failState.note)
    check('D.failureToastShown', failState.toast.includes('保存失败'), failState.toast)
    check('D.failureLeavesStorageUntouched', failState.raw === before && before != null)
    check('D.failureRecordedLastError', typeof failState.lastError === 'string' && failState.lastError.length > 0, String(failState.lastError))
    await page.evaluate(() => { Storage.prototype.setItem = window.__cui05OrigSetItem; delete window.__cui05OrigSetItem })
    await page.click('#pause-save-btn')
    await page.waitForTimeout(350)
    const okState = await page.evaluate(() => ({
      note: document.getElementById('pause-save-note')?.textContent || '',
      raw: localStorage.getItem('shuyou-ts.save.v1'),
      revision: JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.revision,
    }))
    check('D.successNoteAfterRecovery', okState.note.includes('已保存') && !okState.note.includes('保存失败'), okState.note)
    check('D.successWritesAfterRecovery', okState.raw !== before && okState.revision >= 2, JSON.stringify({ revision: okState.revision }))
    check('D.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('D.noConsoleErrors', errors.console.length === 0, errors.console.join(' | ').slice(0, 400))
  } catch (error) {
    check('D.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

// ---------------------------------------------------------------- E1: photo hides 听山 (CUI-08)
async function scenarioE1(browser) {
  const { context, page, errors, ready } = await openStreet(browser)
  try {
    check('E1.bootReady', ready)
    if (!ready) throw new Error('street not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(250)
    const entered = await page.evaluate(() => window.__openworld.photoEnter())
    check('E1.photoEntered', entered === true && (await page.evaluate(() => window.__openworld.state().screen)) === 'photo')
    const fab = await page.evaluate(() => {
      const el = document.getElementById('audio-guide-fab')
      if (!el) return { exists: false }
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { exists: true, display: cs.display, visibility: cs.visibility, w: r.width, h: r.height }
    })
    samples.photoFab = fab
    check('E1.photoFabHidden', fab.exists === true && fab.display === 'none' && fab.w === 0, JSON.stringify(fab))
    const toggled = await page.evaluate(() => window.__openworld.audioGuideToggle(true))
    check('E1.audioGuideToggleVetoedInPhoto', toggled === false && (await page.evaluate(() => window.__openworld.audioGuide()?.open === false)), String(toggled))
    await page.evaluate(() => document.getElementById('audio-guide-fab')?.click())
    await page.waitForTimeout(120)
    check('E1.fabClickVetoedInPhoto', (await page.evaluate(() => window.__openworld.audioGuide()?.open === false)))
    await page.evaluate(() => window.__openworld.photoExit())
    await page.waitForTimeout(150)
    const fabAfter = await page.evaluate(() => getComputedStyle(document.getElementById('audio-guide-fab')).display)
    check('E1.fabVisibleAfterPhotoExit', fabAfter !== 'none', fabAfter)
    const reopened = await page.evaluate(() => window.__openworld.audioGuideToggle(true))
    check('E1.audioGuideWorksAgainAfterPhoto', reopened === true && (await page.evaluate(() => window.__openworld.audioGuide()?.open === true)), String(reopened))
    await page.evaluate(() => window.__openworld.audioGuideToggle(false))
    check('E1.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('E1.noConsoleErrors', errors.console.length === 0, errors.console.join(' | ').slice(0, 400))
  } catch (error) {
    check('E1.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

// ---------------------------------------------------------------- E2: arrival key lock (CUI-07)
async function scenarioE2(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const { page, errors } = await openPage(context)
  try {
    await page.goto(BASE + '/?quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 180000)
    check('E2.mainlineReady', ready)
    if (!ready) throw new Error('mainline not ready')
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(300)
    await page.evaluate(() => { window.__cui07Travel = window.__openworld.enterStationCine('doumugong'); return true })
    const reveal = await waitFor(() => page.evaluate(() => window.__openworld.stationArrival().phase === 'reveal'), 40000)
    check('E2.revealReached', reveal)
    if (!reveal) throw new Error('arrival reveal not reached')
    const during = await page.evaluate(() => ({ phase: window.__openworld.stationArrival().phase, flight: window.__openworld.stationArrival().flightActive, screen: window.__openworld.state().screen }))
    await page.keyboard.press('p')
    await page.waitForTimeout(200)
    const afterP = await page.evaluate(() => ({ phase: window.__openworld.stationArrival().phase, screen: window.__openworld.state().screen, photoActive: window.__openworld.photo().active === true, flightActive: window.__openworld.stationArrival().flightActive }))
    samples.arrivalPressP = { during, afterP }
    check('E2.pDuringRevealIgnored', afterP.screen === 'playing' && afterP.photoActive === false, JSON.stringify(afterP))
    await page.keyboard.press('u')
    await page.waitForTimeout(120)
    check('E2.uDuringRevealIgnored', (await page.evaluate(() => window.__openworld.audioGuide()?.open === false)))
    const finished = await waitFor(() => page.evaluate(() => { const a = window.__openworld.stationArrival(); return a.active === false && a.phase === 'idle' }), 30000)
    check('E2.arrivalFinished', finished)
    const afterArrival = await page.evaluate(() => ({ screen: window.__openworld.state().screen, photoActive: window.__openworld.photo().active === true }))
    check('E2.stillPlayingAfterArrival', afterArrival.screen === 'playing' && afterArrival.photoActive === false, JSON.stringify(afterArrival))
    const travel = await page.evaluate(() => window.__cui07Travel.then((r) => r))
    check('E2.arrivalSucceeded', travel?.ok === true, JSON.stringify(travel).slice(0, 300))
    await page.waitForTimeout(200)
    await page.keyboard.press('p')
    const photoNow = await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'photo'), 2500)
    check('E2.pEntersPhotoAfterArrival', photoNow && (await page.evaluate(() => window.__openworld.photo().active === true)))
    await page.keyboard.press('Escape')
    check('E2.escLeavesPhoto', await waitFor(() => page.evaluate(() => window.__openworld.state().screen === 'playing'), 2000))
    check('E2.noPageErrors', errors.page.length === 0, errors.page.join(' | ').slice(0, 400))
    check('E2.noConsoleErrors', errors.console.length === 0, errors.console.join(' | ').slice(0, 400))
  } catch (error) {
    check('E2.exception', false, String(error && error.stack || error).slice(0, 600))
    failed = true
  } finally { await context.close().catch(() => {}) }
}

let browser = null
try {
  browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
  await scenarioA(browser)
  await scenarioB(browser)
  await scenarioC(browser)
  await scenarioD(browser)
  await scenarioE1(browser)
  await scenarioE2(browser)
} catch (error) {
  failed = true
  console.error('CORE-UI-FIXES-E2E exception:', error && error.stack ? error.stack : error)
} finally {
  try { if (browser) await browser.close() } catch { /* ignore */ }
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, worldVersion: WORLD_VERSION, summary, checks, samples }
try {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(report, null, 2))
} catch (error) { console.error('could not write report:', error) }
console.log('CORE-UI-FIXES-E2E: ' + (summary.fail === 0 && !failed ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
process.exit(summary.fail === 0 && !failed ? 0 : 1)
