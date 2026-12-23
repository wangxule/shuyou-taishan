/**
 * audio-autoguide-e2e.mjs — task-112 audio-v2 auto-guide e2e (real app + Chromium).
 *
 * Covers the user's audio-v2 asks end to end:
 *   - settings defaults (autoGuide / guideSubtitles on) + real settings-panel toggles;
 *   - walking into the 岱庙 anchor auto-plays its narration WITHOUT opening 听山;
 *   - the non-modal subtitle HUD is visible while the pointer stays locked;
 *   - walking (KeyW) works while the narration is playing, and the narration continues;
 *   - opening/closing the panel with U/Esc keeps narration playing (no stop on close);
 *   - opening the panel lists the station's POIs (天贶殿 / 汉柏院 …) and auto status;
 *   - teleporting to s=81 (near 天贶殿) auto-plays POI poi.daimiao.tiankuangdian;
 *   - settings autoGuide off stops current auto narration, blocks later triggers, and
 *     switching it back on immediately rediscovers the current zone;
 *   - guideSubtitles off hides the walking subtitle HUD, on shows it again;
 *   - at 五大夫松 the station + POI queue order is station first (queue includes the pine POI).
 *
 * Usage: node tests/audio-autoguide-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-audio/audio-autoguide-e2e.json + shots/audio-autoguide-*.png.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.AUDIO_AUTOGUIDE_E2E_OUT || resolve(ROOT, 'evidence', 'pano-audio', 'audio-autoguide-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence', 'pano-audio', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = {}
let failed = false
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
  if (!ok) failed = true
}
const waitFor = async (pred, timeout = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(70) } return false }
const ae = () => page.evaluate(() => window.__openworld.audioExperience?.() ?? null)
const guideDbg = () => page.evaluate(() => window.__openworld.audioGuide?.() ?? null)
const settings = () => page.evaluate(() => window.__openworld.settings())
const screenState = () => page.evaluate(() => window.__openworld.state())
const isShown = async (sel) => (await page.locator(sel).count()) > 0 && !((await page.locator(sel).getAttribute('class')) || '').includes('is-hidden')
const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, name) })

try {
  await page.goto(BASE + '/?zone=full&vista=0&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state?.().ready), 60000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(300)

  // ---- 1. defaults + settings controls exist -------------------------------------
  const st0 = await settings()
  samples.boot = { autoGuide: st0.settings.autoGuide, guideSubtitles: st0.settings.guideSubtitles }
  check('boot.autoGuideDefaultOn', st0.settings.autoGuide === true && st0.defaults.autoGuide === true, JSON.stringify({ v: st0.settings.autoGuide }))
  check('boot.guideSubtitlesDefaultOn', st0.settings.guideSubtitles === true && st0.defaults.guideSubtitles === true)
  const dom0 = await page.evaluate(() => {
    const a = document.getElementById('settings-autoguide'); const b = document.getElementById('settings-guidesubtitles')
    return {
      auto: !!a && a.checked === true, sub: !!b && b.checked === true,
      autoLabel: a ? (a.closest('label')?.textContent || '') : '',
      subLabel: b ? (b.closest('label')?.textContent || '') : '',
    }
  })
  check('boot.settingControlsExist', dom0.auto && dom0.sub && dom0.autoLabel.includes('到点自动解说') && dom0.subLabel.includes('自动解说字幕'), JSON.stringify(dom0))

  // ---- 2. real settings UI at title: toggle off → runtime applied; restore on ----
  await page.click('#settings-title-btn')
  const panelOpen = await waitFor(async () => (await settings()).panelOpen, 4000)
  check('settings.panelOpens', panelOpen)
  await page.locator('#settings-autoguide').uncheck()
  let st = await settings()
  let a0 = await ae()
  check('settings.uiToggleAutoGuideOff', st.settings.autoGuide === false && a0?.autoGuide?.enabled === false, JSON.stringify({ autoGuide: st.settings.autoGuide, runtime: a0?.autoGuide?.enabled }))
  await page.locator('#settings-guidesubtitles').uncheck()
  st = await settings()
  check('settings.uiToggleSubtitlesOff', st.settings.guideSubtitles === false)
  await page.locator('#settings-autoguide').check()
  await page.locator('#settings-guidesubtitles').check()
  st = await settings(); a0 = await ae()
  check('settings.uiRestoreOn', st.settings.autoGuide === true && st.settings.guideSubtitles === true && a0?.autoGuide?.enabled === true)
  await page.click('#settings-close')
  await waitFor(async () => !(await settings()).panelOpen, 3000)

  // ---- 3. start: auto narration starts by itself at the 岱庙 anchor (no U / no panel) --
  await page.click('#start-btn')
  const loaded = await waitFor(async () => { const a = await ae(); return !!a && a.started && a.guideLoaded }, 30000)
  check('start.guideLoaded', loaded)
  const autoStart = await waitFor(async () => { const a = await ae(); return a?.guide?.playing === true && a.guide.auto === true }, 12000)
  check('auto.startWithoutOpeningPanel', autoStart, JSON.stringify((await ae())?.guide))
  let a = await ae()
  samples.autoStart = { guide: a.guide, autoGuide: a.autoGuide, section: a.section, ducks: a.bus.ducks.length, effMusic: a.bus.effectiveGains.music }
  check('auto.stationEntry', a.guide.entryId === 'daimiao' && a.guide.entryKind === 'station' && a.guide.stationId === 'daimiao' && a.guide.auto === true, JSON.stringify(a.guide))
  check('auto.triggerTable', a.autoGuide.enabled === true && a.autoGuide.triggerCount === 54, JSON.stringify(a.autoGuide))
  let gd = await guideDbg()
  check('auto.panelClosedWhileNarrating', !!gd && gd.open === false && gd.playing === true && gd.auto === true, JSON.stringify(gd && { open: gd.open, playing: gd.playing, auto: gd.auto, entryId: gd.entryId }))
  const hudShown = await waitFor(() => isShown('#audio-guide-subtitle'), 2500)
  check('auto.subtitleHudVisible', hudShown)
  await page.waitForTimeout(900)
  a = await ae()
  const subText = (await page.locator('#audio-guide-subtitle').textContent()) || ''
  check('auto.subtitleTextAndCue', /自动解说/.test(subText) && /岱庙/.test(subText) && a.guide.cueIndex >= 0 && a.guide.cueText.length > 0, JSON.stringify({ sub: subText.slice(0, 120), cueIndex: a.guide.cueIndex }))
  check('auto.ducksWhileNarrating', a.bus.ducks.length === 1 && a.bus.effectiveGains.music < 0.48 * 0.6, JSON.stringify({ ducks: a.bus.ducks.length, music: a.bus.effectiveGains.music }))
  const ss1 = await screenState()
  check('auto.playingAndPointerLockKept', ss1.screen === 'playing' && ss1.locked === true, JSON.stringify({ screen: ss1.screen, locked: ss1.locked }))
  await shot('audio-autoguide-hud.png')

  // ---- 4. keep operating: walk with KeyW while narration plays -------------------
  const before = await screenState()
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(800)
  await page.keyboard.up('KeyW')
  const after = await screenState()
  const moved = Math.hypot(after.x - before.x, after.z - before.z)
  a = await ae()
  samples.walk = { moved: +moved.toFixed(2), before: { x: +before.x.toFixed(1), z: +before.z.toFixed(1) }, after: { x: +after.x.toFixed(1), z: +after.z.toFixed(1) }, guide: a.guide.entryId, playing: a.guide.playing }
  check('auto.walkWorksWhileNarrating', moved > 0.3 && after.screen === 'playing', 'moved=' + moved.toFixed(2) + 'm screen=' + after.screen)
  check('auto.narrationContinuesWhileWalking', a.guide.playing === true && a.guide.auto === true && a.guide.entryId === 'daimiao', JSON.stringify({ playing: a.guide.playing, entry: a.guide.entryId }))

  // ---- 5. U opens the panel while auto narration is playing; POI list + auto status; Esc keeps playing
  await page.keyboard.press('KeyU')
  const panelOpen2 = await waitFor(() => isShown('#audio-guide-layer'), 3000)
  check('auto.panelOpensWithU', panelOpen2)
  await page.waitForTimeout(500)
  gd = await guideDbg()
  check('auto.panelShowsAutoState', !!gd && gd.open === true && gd.auto === true && gd.entryId === 'daimiao' && gd.stationId === 'daimiao', JSON.stringify(gd && { open: gd.open, auto: gd.auto, entryId: gd.entryId, stationId: gd.stationId }))
  const poiBtns = await page.locator('#ag-pois .ag-poi-btn').count()
  const poiText = (await page.locator('#ag-pois').textContent()) || ''
  check('guide.poiListForDaimiao', poiBtns === 6 && poiText.includes('天贶殿') && poiText.includes('汉柏院'), 'buttons=' + poiBtns + ' text=' + poiText.slice(0, 100))
  const autoStatus = (await page.locator('#ag-auto-status').textContent()) || ''
  check('guide.autoStatusInPanel', autoStatus.includes('到点自动解说：开') && autoStatus.includes('54 个触发点'), autoStatus.slice(0, 120))
  // ---- 5b. audio-v4: 诗咏 cards + 帝王封禅 history list inside the panel -------------
  const poemCards = await page.locator('#ag-poems .ag-poem').count()
  const poemText = (await page.locator('#ag-poems').textContent()) || ''
  check('guide.poemCardsForDaimiao', poemCards === 2 && poemText.includes('泰山岩岩') && poemText.includes('来因瞻岱宗'), 'cards=' + poemCards + ' text=' + poemText.slice(0, 120))
  const historyBtns = await page.locator('#ag-history .ag-history-btn').count()
  const historyText = (await page.locator('#ag-history').textContent()) || ''
  check('guide.historyList', historyBtns === 7 && historyText.includes('封禅，从上古说起') && historyText.includes('宋真宗'), 'items=' + historyBtns + ' text=' + historyText.slice(0, 120))
  check('guide.poemHistoryDebug', gd.poemCount === 33 && gd.historyCount === 7 && gd.poemCards === 2 && gd.historyItems === 7, JSON.stringify({ poemCount: gd.poemCount, historyCount: gd.historyCount, poemCards: gd.poemCards, historyItems: gd.historyItems }))
  await shot('audio-autoguide-poems.png')
  check('auto.subtitleHiddenWhilePanelOpen', !(await isShown('#audio-guide-subtitle')))
  await page.click('#ag-close')
  await waitFor(async () => !(await isShown('#audio-guide-layer')), 3000)
  await page.waitForTimeout(400)
  a = await ae()
  check('auto.closePanelKeepsNarration', a.guide.playing === true && a.guide.entryId === 'daimiao' && a.guide.auto === true, JSON.stringify({ playing: a.guide.playing, entry: a.guide.entryId }))
  check('auto.subtitleReturnsAfterPanelClose', await isShown('#audio-guide-subtitle'))

  // ---- 6. stop via the panel, then POI auto-trigger at 天贶殿 (s=81) -----------------
  await page.keyboard.press('KeyU')
  await waitFor(() => isShown('#audio-guide-layer'), 3000)
  await page.click('#ag-stop')
  const stopped = await waitFor(async () => (await ae())?.guide?.playing === false, 2000)
  check('auto.stopViaPanel', stopped)
  await page.keyboard.press('Escape')
  await waitFor(async () => !(await isShown('#audio-guide-layer')), 3000)
  await page.evaluate(() => window.__openworld.teleportAtS(81))
  const poiStart = await waitFor(async () => { const x = await ae(); return x?.guide?.playing === true && x.guide.auto === true && x.guide.entryKind === 'poi' }, 8000)
  a = await ae()
  samples.poi = { guide: a.guide, autoGuide: a.autoGuide }
  check('auto.poiStartsAtStele', poiStart && a.guide.entryId === 'poi.daimiao.tiankuangdian', JSON.stringify(a.guide))
  check('auto.poiMeta', a.guide.stationId === 'daimiao' && /天贶殿/.test(a.guide.title || ''), JSON.stringify({ stationId: a.guide.stationId, title: a.guide.title }))
  await page.waitForTimeout(700)
  a = await ae()
  const poiSub = (await page.locator('#audio-guide-subtitle').textContent()) || ''
  check('auto.poiSubtitle', /天贶殿/.test(poiSub) && /自动解说/.test(poiSub) && a.guide.cueText.length > 0, JSON.stringify(poiSub.slice(0, 140)))
  await shot('audio-autoguide-poi-tiankuang.png')

  // ---- 7. runtime settings: autoGuide off stops current + blocks next; on rediscovers
  const offRes = await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: false }))
  const offStopped = await waitFor(async () => (await ae())?.guide?.playing === false, 2000)
  a = await ae()
  check('auto.settingsOffStopsCurrentAuto', offRes.autoGuide === false && offStopped && a.bus.ducks.length === 0, JSON.stringify({ autoGuide: offRes.autoGuide, playing: a.guide.playing, ducks: a.bus.ducks.length }))
  await page.evaluate(() => window.__openworld.teleportAtS(700))
  await page.waitForTimeout(1200)
  a = await ae()
  check('auto.settingsOffBlocksNextTrigger', a.guide.playing === false && a.autoGuide.enabled === false && a.autoGuide.inside.length === 0, JSON.stringify({ playing: a.guide.playing, ag: a.autoGuide }))
  await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: true }))
  const reStart = await waitFor(async () => { const x = await ae(); return x?.guide?.playing === true && x.guide.auto === true && x.guide.entryId === 'daizongfang' }, 8000)
  a = await ae()
  check('auto.settingsOnRediscover', reStart && a.guide.auto === true && a.guide.entryId === 'daizongfang', JSON.stringify({ playing: a.guide.playing, entry: a.guide.entryId }))

  // ---- 8. subtitle toggle hides/shows the walking HUD (narration still plays) --------
  await page.evaluate(() => window.__openworld.settingsUpdate({ guideSubtitles: false }))
  await page.waitForTimeout(400)
  const hiddenAfterOff = !(await isShown('#audio-guide-subtitle'))
  await page.evaluate(() => window.__openworld.settingsUpdate({ guideSubtitles: true }))
  await page.waitForTimeout(400)
  const shownAfterOn = await isShown('#audio-guide-subtitle')
  check('subtitles.toggleHidesAndShowsHud', hiddenAfterOff && shownAfterOn, JSON.stringify({ hiddenAfterOff, shownAfterOn }))

  // ---- 8.5 帝王封禅 · 听史: play a history chapter from the panel; Esc keeps it playing ---
  await page.keyboard.press('KeyU')
  await waitFor(() => isShown('#audio-guide-layer'), 3000)
  await page.waitForTimeout(400)
  const histCount = await page.locator('#ag-history .ag-history-btn').count()
  check('history.chapterCount', histCount === 7, String(histCount))
  await page.click('.ag-history-btn[data-history-id="history.fengshan.05"]')
  const histStarted = await waitFor(async () => { const x = await ae(); return x?.guide?.playing === true && x.guide.entryKind === 'history' && x.guide.entryId === 'history.fengshan.05' }, 8000)
  a = await ae()
  check('history.playsChapter', histStarted, JSON.stringify(a.guide))
  await page.waitForTimeout(900)
  a = await ae()
  check('history.cueAdvancing', a.guide.cueIndex >= 0 && a.guide.cueText.length > 0 && /唐玄宗|开元|纪泰山铭/.test(a.guide.cueText), JSON.stringify({ cueIndex: a.guide.cueIndex, cue: a.guide.cueText.slice(0, 80) }))
  const activeHist = await page.locator('#ag-history .ag-history-btn.is-active').getAttribute('data-history-id').catch(() => null)
  check('history.activeHighlight', activeHist === 'history.fengshan.05', String(activeHist))
  await page.keyboard.press('Escape')
  await waitFor(async () => !(await isShown('#audio-guide-layer')), 3000)
  await page.waitForTimeout(400)
  a = await ae()
  check('history.continuesAfterClose', a.guide.playing === true && a.guide.entryKind === 'history' && a.guide.entryId === 'history.fengshan.05' && await isShown('#audio-guide-subtitle'), JSON.stringify(a.guide))
  await page.keyboard.press('KeyU')
  await waitFor(() => isShown('#audio-guide-layer'), 3000)
  await page.click('#ag-stop')
  await waitFor(async () => (await ae())?.guide?.playing === false, 2000)
  await page.keyboard.press('Escape')
  await waitFor(async () => !(await isShown('#audio-guide-layer')), 3000)

  // ---- 9. queue order at 五大夫松: station first, its pine POI queued after ----------
  await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: false }))
  await waitFor(async () => (await ae())?.guide?.playing === false, 2000)
  await page.evaluate(() => window.__openworld.teleportAtS(7077))
  await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: true }))
  const wStart = await waitFor(async () => { const x = await ae(); return x?.guide?.playing === true && x.guide.auto === true && x.guide.entryId === 'wudafusong' }, 8000)
  a = await ae()
  check('auto.queueStationBeforePoi', wStart && a.autoGuide.queue.includes('poi.wudafusong.gusong'), JSON.stringify(a.autoGuide))
  await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: false }))
  await waitFor(async () => (await ae())?.guide?.playing === false, 2000)

  // ---- 10. final state ---------------------------------------------------------------
  const finalState = await screenState()
  a = await ae()
  check('final.screenPlaying', finalState.screen === 'playing')
  check('final.noAudioErrors', a.errors.length === 0, JSON.stringify(a.errors).slice(0, 300))
  check('final.noPageErrors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
  check('final.noConsoleErrors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300))
  samples.final = { screen: finalState.screen, locked: finalState.locked, errors: a.errors, pageErrors, consoleErrors }
} catch (error) {
  failed = true
  console.error('E2E ERROR:', error && error.stack ? error.stack : error)
  try { await page.screenshot({ path: resolve(SHOT_DIR, 'audio-autoguide-error.png') }) } catch {}
  samples.error = String(error && error.message ? error.message : error)
} finally {
  try { await browser.close() } catch {}
}

const ok = !failed && checks.length > 0 && checks.every((c) => c.ok)
try {
  writeFileSync(OUT, JSON.stringify({ ok, generatedAt: new Date().toISOString(), base: BASE, checks, samples, pageErrors, consoleErrors }, null, 2))
  console.log('\nWROTE ' + OUT)
} catch (error) {
  console.error('could not write evidence:', error)
}
console.log(ok ? 'RESULT: ' + checks.filter((c) => c.ok).length + '/' + checks.length + ' PASS' : 'RESULT: FAIL')
process.exit(ok ? 0 : 1)
