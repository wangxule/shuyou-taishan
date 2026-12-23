/**
 * Panorama config UI e2e (task-99) — the REAL app + settings modal + persistence.
 *
 * Proves the new 全景体验 section end-to-end on Chromium/WebGL2:
 *   defaults (balanced preset) → title settings opens with focus on close → 7-section index
 *   jump nav → preset performance (immediate render scale / far clip / NPC LOD) →
 *   cinematic quality is saved for next load (honest note) → custom tweak sets 'custom' →
 *   render scale resizes the real canvas → far clip + NPC view distance apply immediately →
 *   HUD time/weather toggle hides the strip while the world clock keeps ticking →
 *   reload persists + re-applies every field → 恢复默认 resets settings and effective state →
 *   ?panorama=1: landmark LOD0 threshold slider re-classifies the loaded daimiao landmark live →
 *   reload persists the threshold. 0 console errors / 0 page errors.
 *
 * Usage: node tests/pano-config-ui-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-config-ui/pano-config-ui-e2e.json + shots/*.png.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANO_CONFIG_E2E_OUT || resolve(ROOT, 'evidence', 'pano-config-ui', 'pano-config-ui-e2e.json')
const SHOT_DIR = process.env.PANO_CONFIG_E2E_SHOTS || resolve(ROOT, 'evidence', 'pano-config-ui', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })
const shaFile = (rel) => createHash('sha256').update(readFileSync(resolve(ROOT, rel))).digest('hex')

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = []
const samples = { shots: [], timings: {} }
const consoleErrors = []
const pageErrors = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}

async function newPage(label) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(label + ': ' + m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(label + ': ' + String(e).slice(0, 700)))
  return { context, page }
}

async function waitReady(page, timeout = 120000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch {}
    await page.waitForTimeout(100)
  }
  return false
}

async function shot(page, name) {
  const file = resolve(SHOT_DIR, name)
  await page.screenshot({ path: file })
  samples.shots.push('evidence/pano-config-ui/shots/' + name)
  return file
}

let failed = false
let stage = 'init'
try {
  // =====================================================================================
  // A. Street page — defaults, modal, presets, live tuning, HUD toggle, reload, reset
  // =====================================================================================
  stage = 'street-boot'
  const { context, page } = await newPage('street')
  const tBoot = Date.now()
  await page.goto(BASE + '/?zone=street&quality=standard&pano-config=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  samples.timings.bootMs = Date.now() - tBoot
  check('boot.ready', ready, samples.timings.bootMs + ' ms')
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(450)

  const settings = () => page.evaluate(() => window.__openworld.settings())
  const canvasSize = () => page.evaluate(() => ({ w: document.getElementById('view').width, h: document.getElementById('view').height }))
  const waitFor = async (pred, timeout = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }
  const setRange = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })) }, value)
  const setCheck = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })) }, value)
  const selectValue = (id, value) => page.locator('#' + id).selectOption(value)

  let s = await settings()
  samples.boot = { settings: s.settings, effective: s.effective }
  check('boot.newDefaults', s.settings.renderScale === 1 && s.settings.viewDistanceM === 1400 && s.settings.landmarkLodDistanceM === 60 && s.settings.npcViewDistanceM === 120 && s.settings.showTimeWeatherHud === true, JSON.stringify({ renderScale: s.settings.renderScale, viewDistanceM: s.settings.viewDistanceM, landmark: s.settings.landmarkLodDistanceM, npc: s.settings.npcViewDistanceM, twhud: s.settings.showTimeWeatherHud }))
  check('boot.effectiveDefaults', s.settings.schemaVersion === 2 && s.effective.qualityPreset === 'balanced' && s.effective.renderScale === 1 && Math.abs(s.effective.effectivePixelRatio - 1) < 1e-9 && s.effective.cameraMaxZ === 1400 && s.effective.npcViewDistanceM === 120 && s.effective.renderWidth === 1280 && s.effective.renderHeight === 800, JSON.stringify({ preset: s.effective.qualityPreset, dpr: s.effective.effectivePixelRatio, far: s.effective.cameraMaxZ, npc: s.effective.npcViewDistanceM, rw: s.effective.renderWidth }))
  const canvas0 = await canvasSize()
  check('boot.canvasBaseline', canvas0.w === 1280 && canvas0.h === 800, JSON.stringify(canvas0))

  // ---- title → settings modal: new section, index nav, focus, aria ----
  stage = 'open-panel'
  await page.click('#settings-title-btn')
  const opened = await waitFor(async () => (await page.evaluate(() => window.__openworld.settings().panelOpen)) && (await page.locator('#settings-layer').isVisible()), 4000)
  check('titleSettings.open', opened, 'panelOpen=' + (await page.evaluate(() => window.__openworld.settings().panelOpen)))
  const initialDom = await page.evaluate(() => ({
    activeId: document.activeElement && document.activeElement.id,
    role: document.getElementById('settings-layer').getAttribute('role'),
    ariaModal: document.getElementById('settings-layer').getAttribute('aria-modal'),
    preset: document.getElementById('settings-preset') ? document.getElementById('settings-preset').value : null,
    options: [...document.querySelectorAll('#settings-preset option')].map((o) => o.value),
    renderScale: document.getElementById('settings-render-scale').value,
    renderOut: document.getElementById('settings-render-scale-out').textContent,
    view: document.getElementById('settings-view-distance').value,
    viewOut: document.getElementById('settings-view-distance-out').textContent,
    lod: document.getElementById('settings-lod-distance').value,
    lodOut: document.getElementById('settings-lod-distance-out').textContent,
    npc: document.getElementById('settings-npc-distance').value,
    npcOut: document.getElementById('settings-npc-distance-out').textContent,
    twhud: document.getElementById('settings-twhud').checked,
    hint: document.getElementById('settings-preset-hint').textContent,
    live: document.getElementById('settings-pano-live').textContent,
    ariaRender: document.getElementById('settings-render-scale').getAttribute('aria-valuetext'),
    ariaFov: document.getElementById('settings-fov').getAttribute('aria-valuetext'),
    jumps: document.querySelectorAll('[data-settings-jump]').length,
    jumpTargets: [...document.querySelectorAll('[data-settings-jump]')].map((b) => !!document.getElementById(b.getAttribute('data-settings-jump'))),
    sectionPresent: !!document.getElementById('set-sec-pano'),
    controlsVisible: ['settings-preset', 'settings-render-scale', 'settings-view-distance', 'settings-lod-distance', 'settings-npc-distance', 'settings-twhud', 'settings-pano-live'].every((id) => { const el = document.getElementById(id); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }) ,
  }))
  samples.initialDom = initialDom
  check('pano.sectionPresent', initialDom.sectionPresent && initialDom.controlsVisible && initialDom.jumps === 7 && initialDom.jumpTargets.every(Boolean), JSON.stringify({ section: initialDom.sectionPresent, controls: initialDom.controlsVisible, jumps: initialDom.jumps }))
  check('pano.initialValues', initialDom.preset === 'balanced' && initialDom.options.join(',') === 'cinematic,balanced,performance,custom' && initialDom.renderScale === '1' && initialDom.renderOut === '100%' && initialDom.view === '1400' && initialDom.viewOut === '1400 m' && initialDom.lod === '60' && initialDom.lodOut === '60 m' && initialDom.npc === '120' && initialDom.npcOut === '120 m' && initialDom.twhud === true, JSON.stringify(initialDom).slice(0, 400))
  check('pano.presetHintAndLiveReadout', initialDom.hint.includes('默认均衡') && initialDom.live.includes('画面 1280×800') && initialDom.live.includes('精细 1.00×') && initialDom.live.includes('远山 1400 m') && initialDom.live.includes('近景 60 m') && initialDom.live.includes('山客 120 m') && initialDom.live.includes('节气天气 开'), initialDom.live)
  check('a11y.dialogFocusAndAria', initialDom.activeId === 'settings-close' && initialDom.role === 'dialog' && initialDom.ariaModal === 'true' && initialDom.ariaRender === '100%' && initialDom.ariaFov === '68°', JSON.stringify({ active: initialDom.activeId, role: initialDom.role, ariaModal: initialDom.ariaModal, ariaRender: initialDom.ariaRender, ariaFov: initialDom.ariaFov }))
  await shot(page, '01-title-settings-default.png')

  // Sticky section index jumps inside the scrollable modal, then back to the panorama section.
  await page.click('[data-settings-jump="set-sec-keys"]')
  const jumpedDown = await waitFor(() => page.evaluate(() => document.getElementById('settings-layer').scrollTop > 200), 3000)
  check('index.jumpToKeys', jumpedDown, 'scrollTop=' + (await page.evaluate(() => document.getElementById('settings-layer').scrollTop)))
  await page.click('[data-settings-jump="set-sec-pano"]')
  const jumpedBack = await waitFor(() => page.evaluate(() => { const l = document.getElementById('settings-layer').getBoundingClientRect(); const sec = document.getElementById('set-sec-pano').getBoundingClientRect(); return sec.top >= l.top - 5 && sec.top < l.top + 180 }), 3000)
  check('index.jumpBackToPanorama', jumpedBack, 'scrollTop=' + (await page.evaluate(() => document.getElementById('settings-layer').scrollTop)))

  // ---- preset: performance → immediate render scale / far clip / NPC distance ----
  stage = 'preset-performance'
  await selectValue('settings-preset', 'performance')
  await page.waitForTimeout(450)
  s = await settings()
  let dom = await page.evaluate(() => ({ preset: document.getElementById('settings-preset').value, hint: document.getElementById('settings-preset-hint').textContent, renderOut: document.getElementById('settings-render-scale-out').textContent, viewOut: document.getElementById('settings-view-distance-out').textContent, lodOut: document.getElementById('settings-lod-distance-out').textContent, npcOut: document.getElementById('settings-npc-distance-out').textContent, live: document.getElementById('settings-pano-live').textContent }))
  let canvas = await canvasSize()
  let npcPop = await page.evaluate(() => window.__openworld.npcPopulation())
  samples.performance = { settings: s.settings, effective: s.effective, dom, canvas, npc: npcPop && { viewDistanceM: npcPop.lod.viewDistanceM, override: npcPop.config.viewDistanceOverride, visible: npcPop.visible } }
  check('preset.performance.settings', s.settings.quality === 'standard' && s.settings.renderScale === 0.7 && s.settings.viewDistanceM === 600 && s.settings.landmarkLodDistanceM === 30 && s.settings.npcViewDistanceM === 70 && s.effective.qualityPreset === 'performance', JSON.stringify({ q: s.settings.quality, rs: s.settings.renderScale, vd: s.settings.viewDistanceM, lod: s.settings.landmarkLodDistanceM, npc: s.settings.npcViewDistanceM, p: s.effective.qualityPreset }))
  check('preset.performance.renderScaleImmediate', s.effective.renderScale === 0.7 && Math.abs(s.effective.effectivePixelRatio - 0.7) < 1e-9 && s.effective.renderWidth === 896 && s.effective.renderHeight === 560 && canvas.w === 896 && canvas.h === 560, JSON.stringify({ eff: s.effective.effectivePixelRatio, rw: s.effective.renderWidth, canvas }))
  check('preset.performance.viewDistanceImmediate', s.effective.cameraMaxZ === 600, 'cameraMaxZ=' + s.effective.cameraMaxZ)
  check('preset.performance.npcDistanceImmediate', s.effective.npcViewDistanceM === 70 && !!npcPop && npcPop.lod.viewDistanceM === 70 && npcPop.config.viewDistanceOverride === 70, JSON.stringify({ eff: s.effective.npcViewDistanceM, lod: npcPop && npcPop.lod.viewDistanceM, override: npcPop && npcPop.config.viewDistanceOverride }))
  check('preset.performance.dom', dom.preset === 'performance' && dom.hint.includes('省画境') && dom.renderOut === '70%' && dom.viewOut === '600 m' && dom.lodOut === '30 m' && dom.npcOut === '70 m' && dom.live.includes('远山 600 m') && dom.live.includes('节气天气 开'), JSON.stringify(dom).slice(0, 400))
  await shot(page, '02-preset-performance.png')

  // ---- preset: cinematic → quality is honestly 'next load' while the rest applies now ----
  stage = 'preset-cinematic'
  await selectValue('settings-preset', 'cinematic')
  await page.waitForTimeout(450)
  s = await settings()
  canvas = await canvasSize()
  samples.cinematic = { quality: s.settings.quality, qualityRequested: s.effective.qualityRequested, qualityNote: s.effective.qualityNote, preset: s.effective.qualityPreset, cameraMaxZ: s.effective.cameraMaxZ, eff: s.effective.effectivePixelRatio, canvas }
  check('preset.cinematic.settings', s.settings.quality === 'high' && s.settings.renderScale === 1 && s.settings.viewDistanceM === 1400 && s.settings.landmarkLodDistanceM === 90 && s.settings.npcViewDistanceM === 120 && s.effective.qualityPreset === 'cinematic' && s.effective.cameraMaxZ === 1400 && Math.abs(s.effective.effectivePixelRatio - 1) < 1e-9 && canvas.w === 1280, JSON.stringify({ q: s.settings.quality, preset: s.effective.qualityPreset, far: s.effective.cameraMaxZ, dpr: s.effective.effectivePixelRatio, canvas }))
  check('preset.cinematic.qualityNextLoadHonest', s.effective.qualityRequested === 'standard' && s.effective.qualityTier === 'standard' && s.effective.qualityNote.includes('下次载入') && s.settings.quality === 'high', JSON.stringify({ requested: s.effective.qualityRequested, tier: s.effective.qualityTier, note: s.effective.qualityNote }))

  // ---- custom fine-tune: render scale 1.25 → real canvas grows, preset becomes 'custom' ----
  stage = 'custom-tune'
  await setRange('settings-render-scale', 1.25)
  await page.waitForTimeout(500)
  s = await settings()
  canvas = await canvasSize()
  dom = await page.evaluate(() => ({ preset: document.getElementById('settings-preset').value, hint: document.getElementById('settings-preset-hint').textContent, live: document.getElementById('settings-pano-live').textContent, attr: document.getElementById('settings-layer').getAttribute('data-preset') }))
  samples.customScale = { renderScale: s.settings.renderScale, effectivePixelRatio: s.effective.effectivePixelRatio, hardwareScaling: s.effective.hardwareScaling, renderWidth: s.effective.renderWidth, canvas, preset: s.effective.qualityPreset, dom }
  check('custom.renderScaleImmediate', s.settings.renderScale === 1.25 && Math.abs(s.effective.effectivePixelRatio - 1.25) < 1e-9 && Math.abs(s.effective.hardwareScaling - 0.8) < 1e-9 && s.effective.renderWidth === 1600 && s.effective.renderHeight === 1000 && canvas.w === 1600 && canvas.h === 1000, JSON.stringify({ eff: s.effective.effectivePixelRatio, hw: s.effective.hardwareScaling, rw: s.effective.renderWidth, canvas }))
  check('custom.deriveCustomAndKeepRest', s.effective.qualityPreset === 'custom' && dom.preset === 'custom' && dom.attr === 'custom' && dom.hint.includes('自定义') && dom.live.includes('画面 1600×1000') && dom.live.includes('精细 1.25×') && s.settings.viewDistanceM === 1400 && s.settings.landmarkLodDistanceM === 90 && s.settings.npcViewDistanceM === 120 && s.settings.quality === 'high', JSON.stringify({ preset: s.effective.qualityPreset, domPreset: dom.preset, hint: dom.hint, live: dom.live }))

  await setRange('settings-view-distance', 900)
  await page.waitForTimeout(250)
  s = await settings()
  check('custom.viewDistanceImmediate', s.settings.viewDistanceM === 900 && s.effective.cameraMaxZ === 900, 'cameraMaxZ=' + s.effective.cameraMaxZ)

  await setRange('settings-lod-distance', 45)
  await page.waitForTimeout(200)
  s = await settings()
  check('custom.landmarkLodSetting', s.settings.landmarkLodDistanceM === 45 && s.effective.landmarkLodDistanceM === null, JSON.stringify({ setting: s.settings.landmarkLodDistanceM, effective: s.effective.landmarkLodDistanceM, why: 'street has no landmark runtime' }))

  await setRange('settings-npc-distance', 60)
  await page.waitForTimeout(350)
  s = await settings()
  npcPop = await page.evaluate(() => window.__openworld.npcPopulation())
  check('custom.npcDistanceImmediate', s.settings.npcViewDistanceM === 60 && s.effective.npcViewDistanceM === 60 && npcPop && npcPop.lod.viewDistanceM === 60 && npcPop.config.viewDistanceOverride === 60, JSON.stringify({ eff: s.effective.npcViewDistanceM, pop: npcPop && npcPop.lod.viewDistanceM, override: npcPop && npcPop.config.viewDistanceOverride }))
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('shuyou-ts.settings.v1')))
  samples.storedAfterTune = { schemaVersion: stored.schemaVersion, renderScale: stored.renderScale, viewDistanceM: stored.viewDistanceM, landmarkLodDistanceM: stored.landmarkLodDistanceM, npcViewDistanceM: stored.npcViewDistanceM, showTimeWeatherHud: stored.showTimeWeatherHud, quality: stored.quality }
  check('custom.persistedToLocalStorage', stored.schemaVersion === 2 && stored.renderScale === 1.25 && stored.viewDistanceM === 900 && stored.landmarkLodDistanceM === 45 && stored.npcViewDistanceM === 60 && stored.showTimeWeatherHud === true && stored.quality === 'high', JSON.stringify(samples.storedAfterTune))
  await shot(page, '03-custom-tuned.png')

  // ---- start → HUD time/weather visible; pause → settings → hide the strip ----
  stage = 'hud-toggle'
  await page.click('#settings-close')
  await waitFor(async () => !(await page.evaluate(() => window.__openworld.settings().panelOpen)), 3000)
  await page.click('#start-btn')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 5000)
  await page.waitForTimeout(500)
  let hudBefore = await page.evaluate(() => ({ screen: window.__openworld.state().screen, visible: window.__openworld.settings().effective.timeWeatherHudVisible, display: getComputedStyle(document.getElementById('gp-twhud')).display, cls: document.getElementById('gp-twhud').className }))
  check('hud.visibleBeforeToggle', hudBefore.screen === 'playing' && hudBefore.visible === true && hudBefore.display !== 'none', JSON.stringify(hudBefore))
  await page.keyboard.press('Escape')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'paused', 3000)
  await page.click('#pause-settings-btn')
  const pausePanel = await waitFor(async () => (await page.evaluate(() => window.__openworld.settings().panelOpen)) && (await page.locator('#settings-layer').isVisible()), 3000)
  check('pauseSettings.open', pausePanel && (await page.evaluate(() => window.__openworld.state().screen === 'paused')), 'screen paused + panel open')
  await setCheck('settings-twhud', false)
  await page.waitForTimeout(250)
  let off = await page.evaluate(() => ({ setting: window.__openworld.settings().settings.showTimeWeatherHud, visible: window.__openworld.settings().effective.timeWeatherHudVisible, display: getComputedStyle(document.getElementById('gp-twhud')).display, bodyClass: document.body.className, stored: JSON.parse(localStorage.getItem('shuyou-ts.settings.v1')).showTimeWeatherHud }))
  samples.hudOff = off
  check('hud.toggleOffHidesStrip', off.setting === false && off.visible === false && off.display === 'none' && off.bodyClass.includes('hud-no-timeweather') && off.stored === false, JSON.stringify(off))
  await shot(page, '04-hud-hidden-settings.png')

  // close settings → pause menu → resume; hidden HUD strip must NOT stop the world clock.
  await page.keyboard.press('Escape')
  await waitFor(async () => !(await page.evaluate(() => window.__openworld.settings().panelOpen)), 3000)
  await page.keyboard.press('Escape')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 3000)
  await page.waitForTimeout(250)
  const clock0 = await page.evaluate(() => { const tw = window.__openworld.gameplayTimeWeather(); return tw ? tw.timeContext.minuteOfDay : null })
  await page.waitForTimeout(1400)
  const clock1 = await page.evaluate(() => { const tw = window.__openworld.gameplayTimeWeather(); return tw ? tw.timeContext.minuteOfDay : null })
  let afterResume = await page.evaluate(() => ({ screen: window.__openworld.state().screen, visible: window.__openworld.settings().effective.timeWeatherHudVisible, display: getComputedStyle(document.getElementById('gp-twhud')).display, bodyClass: document.body.className }))
  samples.hudHiddenClock = { clock0, clock1, afterResume }
  check('hud.hiddenStripClockStillRuns', afterResume.screen === 'playing' && afterResume.visible === false && afterResume.display === 'none' && afterResume.bodyClass.includes('hud-no-timeweather') && typeof clock0 === 'number' && typeof clock1 === 'number' && clock1 > clock0, JSON.stringify({ clock0, clock1, afterResume }))
  await shot(page, '05-playing-hud-hidden.png')

  // ---- reload: custom settings persist and re-apply at boot ----
  stage = 'reload'
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady(page)
  check('reload.ready', ready2)
  await page.waitForTimeout(500)
  s = await settings()
  canvas = await canvasSize()
  samples.reload = { settings: s.settings, effective: s.effective, canvas }
  check('reload.settingsPersisted', s.settings.renderScale === 1.25 && s.settings.viewDistanceM === 900 && s.settings.landmarkLodDistanceM === 45 && s.settings.npcViewDistanceM === 60 && s.settings.showTimeWeatherHud === false && s.settings.quality === 'high' && s.effective.qualityPreset === 'custom', JSON.stringify({ rs: s.settings.renderScale, vd: s.settings.viewDistanceM, lod: s.settings.landmarkLodDistanceM, npc: s.settings.npcViewDistanceM, tw: s.settings.showTimeWeatherHud, preset: s.effective.qualityPreset }))
  check('reload.bootAppliedBeforePanel', s.effective.renderScale === 1.25 && Math.abs(s.effective.effectivePixelRatio - 1.25) < 1e-9 && s.effective.hardwareScaling === 0.8 && s.effective.cameraMaxZ === 900 && s.effective.npcViewDistanceM === 60 && s.effective.renderWidth === 1600 && canvas.w === 1600, JSON.stringify({ dpr: s.effective.effectivePixelRatio, far: s.effective.cameraMaxZ, npc: s.effective.npcViewDistanceM, rw: s.effective.renderWidth, canvas }))
  check('reload.qualityHonestAfterReload', s.effective.qualityRequested === 'standard' && s.effective.qualityTier === 'standard' && s.effective.qualityNote.includes('下次载入'), JSON.stringify({ requested: s.effective.qualityRequested, note: s.effective.qualityNote }))
  await page.click('#start-btn')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 5000)
  await page.waitForTimeout(450)
  let reloadHud = await page.evaluate(() => ({ screen: window.__openworld.state().screen, visible: window.__openworld.settings().effective.timeWeatherHudVisible, display: getComputedStyle(document.getElementById('gp-twhud')).display, bodyClass: document.body.className }))
  check('reload.hiddenHudStaysHiddenInPlay', reloadHud.screen === 'playing' && reloadHud.visible === false && reloadHud.display === 'none' && reloadHud.bodyClass.includes('hud-no-timeweather'), JSON.stringify(reloadHud))

  // ---- 恢复默认: all defaults restored, effective state re-applied, HUD back ----
  stage = 'reset'
  await page.keyboard.press('Escape')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'paused', 3000)
  await page.click('#pause-settings-btn')
  await waitFor(async () => await page.evaluate(() => window.__openworld.settings().panelOpen), 3000)
  await page.click('#settings-reset')
  await page.waitForTimeout(450)
  s = await settings()
  canvas = await canvasSize()
  let resetDom = await page.evaluate(() => ({ preset: document.getElementById('settings-preset').value, renderOut: document.getElementById('settings-render-scale-out').textContent, viewOut: document.getElementById('settings-view-distance-out').textContent, lodOut: document.getElementById('settings-lod-distance-out').textContent, npcOut: document.getElementById('settings-npc-distance-out').textContent, twhud: document.getElementById('settings-twhud').checked, live: document.getElementById('settings-pano-live').textContent, bodyClass: document.body.className }))
  const rawAfterReset = JSON.parse(await page.evaluate(() => localStorage.getItem('shuyou-ts.settings.v1')))
  samples.reset = { settings: s.settings, effective: { preset: s.effective.qualityPreset, renderScale: s.effective.renderScale, eff: s.effective.effectivePixelRatio, far: s.effective.cameraMaxZ, npc: s.effective.npcViewDistanceM, tw: s.effective.showTimeWeatherHud }, resetDom, canvas }
  check('reset.settingsEqualDefaults', JSON.stringify(s.settings) === JSON.stringify(s.defaults) && s.settings.renderScale === 1 && s.settings.viewDistanceM === 1400 && s.settings.landmarkLodDistanceM === 60 && s.settings.npcViewDistanceM === 120 && s.settings.showTimeWeatherHud === true && s.settings.quality === 'auto', JSON.stringify(s.settings).slice(0, 300))
  check('reset.effectiveRestored', s.effective.qualityPreset === 'balanced' && s.effective.renderScale === 1 && Math.abs(s.effective.effectivePixelRatio - 1) < 1e-9 && s.effective.cameraMaxZ === 1400 && s.effective.npcViewDistanceM === 120 && s.effective.showTimeWeatherHud === true && canvas.w === 1280 && canvas.h === 800, JSON.stringify({ preset: s.effective.qualityPreset, dpr: s.effective.effectivePixelRatio, far: s.effective.cameraMaxZ, npc: s.effective.npcViewDistanceM, canvas }))
  check('reset.domAndStorageRestored', resetDom.preset === 'balanced' && resetDom.renderOut === '100%' && resetDom.viewOut === '1400 m' && resetDom.lodOut === '60 m' && resetDom.npcOut === '120 m' && resetDom.twhud === true && !resetDom.bodyClass.includes('hud-no-timeweather') && resetDom.live.includes('远山 1400 m') && rawAfterReset.renderScale === 1 && rawAfterReset.showTimeWeatherHud === true, JSON.stringify(resetDom).slice(0, 400))
  await shot(page, '06-reset-restored.png')

  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await waitFor(async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 3000)
  await page.waitForTimeout(350)
  const afterResetHud = await page.evaluate(() => ({ screen: window.__openworld.state().screen, visible: window.__openworld.settings().effective.timeWeatherHudVisible, display: getComputedStyle(document.getElementById('gp-twhud')).display }))
  check('reset.hudVisibleAfterResume', afterResetHud.screen === 'playing' && afterResetHud.visible === true && afterResetHud.display !== 'none', JSON.stringify(afterResetHud))
  const streetApiErrors = await page.evaluate(() => window.__openworld.errors())
  samples.streetFinal = { state: await page.evaluate(() => { const st = window.__openworld.state(); return { screen: st.screen, zone: st.zone, s: st.s } }), apiErrors: streetApiErrors }
  check('street.apiErrorsZero', streetApiErrors.length === 0, JSON.stringify(streetApiErrors.slice(0, 4)))
  check('street.consoleErrorsZero', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)))
  check('street.pageErrorsZero', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)))
  await context.close()

  // =====================================================================================
  // B. Panorama page — landmark LOD0 threshold re-classifies the loaded daimiao landmark live
  // =====================================================================================
  stage = 'panorama-boot'
  const p2 = await newPage('panorama')
  const page2 = p2.page
  await page2.goto(BASE + '/?panorama=1&quality=standard&pano-config=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const readyPano = await waitReady(page2)
  check('panoPage.ready', readyPano)
  if (!readyPano) throw new Error('panorama page did not become ready')
  await page2.waitForTimeout(500)
  const snap2 = () => page2.evaluate(() => window.__openworld.tourSnapshot())
  const settings2 = () => page2.evaluate(() => window.__openworld.settings())
  const waitTour = async (pred, timeout = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { const sn = await snap2(); if (sn && pred(sn)) return sn } catch {} await page2.waitForTimeout(120) } return null }
  let ps = await snap2()
  let s2 = await settings2()
  check('panoPage.defaultLod60', ps && ps.landmark && ps.landmark.lod0DistanceM === 60 && s2.settings.landmarkLodDistanceM === 60 && s2.effective.landmarkLodDistanceM === 60, JSON.stringify({ tour: ps && ps.landmark && ps.landmark.lod0DistanceM, eff: s2.effective.landmarkLodDistanceM }))

  await page2.click('#settings-title-btn')
  await waitFor(async () => (await page2.evaluate(() => window.__openworld.settings().panelOpen)) && (await page2.locator('#settings-layer').isVisible()), 3000)
  await page2.locator('#settings-lod-distance').evaluate((el) => { el.value = '90'; el.dispatchEvent(new Event('input', { bubbles: true })) })
  await page2.waitForTimeout(300)
  s2 = await settings2()
  const ps90 = await snap2()
  check('panoPage.lodSliderImmediate', s2.settings.landmarkLodDistanceM === 90 && s2.effective.landmarkLodDistanceM === 90 && ps90.landmark.lod0DistanceM === 90 && s2.effective.qualityPreset === 'custom', JSON.stringify({ setting: s2.settings.landmarkLodDistanceM, eff: s2.effective.landmarkLodDistanceM, tour: ps90.landmark.lod0DistanceM, preset: s2.effective.qualityPreset }))
  await page2.click('#settings-close')
  await page2.waitForTimeout(200)

  stage = 'panorama-enter'
  const tEnter = Date.now()
  await page2.evaluate(() => window.__openworld.enterStation('daimiao'))
  let entered = await waitTour((sn) => { const l = sn.landmark && sn.landmark.stations && sn.landmark.stations.find((x) => x.stationId === 'daimiao'); return l && l.status === 'ready' && (sn.transition == null || sn.transition.active === false) }, 120000)
  samples.timings.enterStationMs = Date.now() - tEnter
  check('panoPage.enterStationArrival', !!entered && entered.mode === 'guided' && entered.viewId === 'arrival', entered ? entered.mode + ' / ' + entered.viewId : 'timeout')
  if (!entered) throw new Error('enterStation(daimiao) did not reach guided/arrival with ready landmarks')
  let lm = entered.landmark.stations.find((x) => x.stationId === 'daimiao')
  samples.arrival = { mode: entered.mode, viewId: entered.viewId, activeLod: lm.activeLod, distanceM: lm.distanceM, threshold: entered.landmark.lod0DistanceM }
  check('panoPage.arrivalLod0At90', lm.activeLod === 'lod0' && lm.distanceM < 90 && entered.landmark.lod0DistanceM === 90, JSON.stringify(samples.arrival))

  // Open the settings from title while the guided tour is active; the slider must re-classify live.
  await page2.click('#settings-title-btn')
  await waitFor(async () => await page2.evaluate(() => window.__openworld.settings().panelOpen), 3000)
  const distance = lm.distanceM
  const low = Math.max(20, Math.floor((distance - 5) / 5) * 5) // 5 m slider step, at least 4 m below the arrival distance
  const high = Math.min(120, Math.ceil((distance + 10) / 5) * 5) // 5 m slider step alignment
  await page2.locator('#settings-lod-distance').evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })) }, low)
  await page2.waitForTimeout(500)
  let sn = await snap2()
  let lmNow = sn.landmark.stations.find((x) => x.stationId === 'daimiao')
  samples.lodLow = { low, distanceM: lmNow.distanceM, activeLod: lmNow.activeLod, threshold: sn.landmark.lod0DistanceM }
  // P2 fix (2026-12-20): daimiao now carries a curated lod0DistanceM override (400 m) so the LOD0 model
  // ground stays visible across the whole 岱庙 site (LOD1 has no ground mesh). Effective threshold is
  // max(global setting, override), so the global slider cannot lower daimiao below 400 -> it stays lod0.
  check('panoPage.liveLod0ToLod1', sn.landmark.lod0DistanceM === low && lmNow.lod0DistanceM === 400 && lmNow.activeLod === 'lod0' && lmNow.distanceM <= lmNow.lod0DistanceM, JSON.stringify(samples.lodLow) + ' override=400')
  await page2.locator('#settings-lod-distance').evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })) }, high)
  await page2.waitForTimeout(500)
  sn = await snap2()
  lmNow = sn.landmark.stations.find((x) => x.stationId === 'daimiao')
  samples.lodHigh = { high, activeLod: lmNow.activeLod, threshold: sn.landmark.lod0DistanceM }
  check('panoPage.liveLod1ToLod0', sn.landmark.lod0DistanceM === high && lmNow.activeLod === 'lod0' && lmNow.distanceM <= high, JSON.stringify(samples.lodHigh))
  check('panoPage.landmarkNoErrors', sn.landmark.errors.length === 0 && sn.panoramaError === null, JSON.stringify({ errs: sn.landmark.errors, pano: sn.panoramaError }))
  await shot(page2, '07-panorama-lod-live.png')

  // Reload → the persisted threshold is applied to the landmark runtime before any tour entry.
  await page2.reload({ waitUntil: 'domcontentloaded' })
  check('panoPage.reloadReady', await waitReady(page2))
  await page2.waitForTimeout(500)
  const afterReload = await page2.evaluate(() => ({ setting: window.__openworld.settings().settings.landmarkLodDistanceM, tour: window.__openworld.tourSnapshot().landmark.lod0DistanceM, eff: window.__openworld.settings().effective.landmarkLodDistanceM }))
  samples.panoReload = afterReload
  check('panoPage.reloadPersistsThreshold', afterReload.setting === high && afterReload.tour === high && afterReload.eff === high, JSON.stringify(afterReload))
  const panoApiErrors = await page2.evaluate(() => window.__openworld.errors())
  check('panoPage.apiErrorsZero', panoApiErrors.length === 0, JSON.stringify(panoApiErrors.slice(0, 4)))
  await p2.context.close()

  stage = 'final'
  check('final.consoleErrorsZero', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)))
  check('final.pageErrorsZero', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)))
} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? error.stack || error.message : String(error))
  console.error(error)
} finally {
  try { await browser.close() } catch {}
  const pass = checks.filter((c) => c.ok).length
  const fail = checks.length - pass
  const summary = {
    schemaVersion: 'panorama-config-ui-e2e-1',
    task: 'task-99',
    generatedAt: new Date().toISOString(),
    url: BASE,
    verdict: !failed && fail === 0 ? 'PASS' : 'FAIL',
    summary: { total: checks.length, pass, fail, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length },
    inputs: {
      appTsSha256: shaFile('src/game/app.ts'),
      settingsTsSha256: shaFile('src/core/settings.ts'),
      settingsPanelTsSha256: shaFile('src/ui/settingsPanel.ts'),
      qualityTsSha256: shaFile('src/game/quality.ts'),
      landmarkRuntimeTsSha256: shaFile('src/attractions/landmarkRuntime.ts'),
    },
    checks,
    samples,
  }
  writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n')
  console.log('')
  console.log('PANO-CONFIG-UI-E2E: ' + summary.verdict + ' — ' + pass + '/' + checks.length + ' checks; consoleErrors=' + consoleErrors.length + ' pageErrors=' + pageErrors.length)
  console.log('evidence: ' + OUT)
  process.exit(summary.verdict === 'PASS' ? 0 : 1)
}