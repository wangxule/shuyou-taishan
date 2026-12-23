/**
 * Night moonlight + time/weather settings e2e (user feedback 2026-12-20).
 *
 * Real app + real DOM + real WebGL canvas:
 *   defaults → settings toggles present → noon baseline → moonlit night is readable
 *   (moon directional light + hemi floor + readable sky, still darker than noon) →
 *   夜间月光 off via the real checkbox restores the old dark night and back →
 *   天气变化 off pins clear (and forces clear from rain), re-enable releases →
 *   昼夜流转 off pins 10:00 daylight and stops the clock, re-enable resumes →
 *   all three persist across reload → 恢复默认 restores defaults + ticking.
 *
 * Usage: node tests/night-moon-settings-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/night-moon-settings-e2e.json + evidence/night-moon-settings/*.png
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.NIGHT_MOON_E2E_OUT || resolve(ROOT, 'evidence', 'night-moon-settings-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence', 'night-moon-settings')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const checks = []
const samples = { shots: [] }
const consoleErrors = []
const pageErrors = []
let failed = false
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const navEvents = []
page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navEvents.push(Date.now()) })
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const waitFor = async (pred, timeout = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }
const waitReady = (timeout = 120000) => waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), timeout)
const settings = () => page.evaluate(() => window.__openworld.settings())
const wv = () => page.evaluate(() => window.__openworld.weatherVisual())
const twView = () => page.evaluate(() => window.__openworld.gameplay()?.view.timeWeather ?? null)
const screenNow = () => page.evaluate(() => window.__openworld.state().screen)
const setCheck = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })) }, value)

async function shot(name) {
  const file = resolve(SHOT_DIR, name)
  await page.screenshot({ path: file })
  samples.shots.push('evidence/night-moon-settings/' + name)
  return file
}

async function canvasStats() {
  return page.evaluate(async () => {
    const canvas = document.getElementById('view')
    const url = canvas.toDataURL('image/png')
    const im = new Image(); im.src = url; await im.decode()
    const c = document.createElement('canvas'); c.width = 160; c.height = 100
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, 160, 100)
    const d = g.getImageData(0, 0, 160, 100).data
    let sum = 0, sum2 = 0, n = 0, rs = 0, gs = 0, bs = 0
    for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2]; const v = (r + gg + b) / 3; sum += v; sum2 += v * v; rs += r; gs += gg; bs += b; n++ }
    const mean = sum / n
    return { mean: +mean.toFixed(2), std: +Math.sqrt(sum2 / n - mean * mean).toFixed(2), r: +(rs / n).toFixed(1), g: +(gs / n).toFixed(1), b: +(bs / n).toFixed(1), bytes: url.length }
  })
}

async function openSettingsFromPlaying() {
  await page.evaluate(() => document.getElementById('settings-open-btn').click())
  return waitFor(async () => (await settings()).panelOpen && (await page.locator('#settings-layer').isVisible()), 4000)
}
async function closeSettingsAndResume() {
  await page.click('#settings-close')
  await waitFor(async () => !(await settings()).panelOpen, 3000)
  await page.waitForTimeout(150)
  await page.click('#pause-resume-btn')
  const resumed = await waitFor(async () => (await screenNow()) === 'playing', 4000)
  if (!resumed || (await page.evaluate(() => !window.__openworld))) throw new Error('resume lost the page context (HMR reload? nav=' + navEvents.length + ')')
  await page.waitForTimeout(250)
}
async function setWeatherAndTime(weather, hour, minute = 0) {
  await page.evaluate((w) => window.__openworld.gameplaySetWeather(w), weather)
  await page.evaluate((t) => window.__openworld.gameplaySetTime(t), { hour, minute })
  await page.waitForTimeout(450)
}

try {
  // Concurrent agents save source files while this e2e runs; Vite HMR would full-reload the page mid-flow.
  // Mock the HMR websocket so the dev server cannot trigger a reload during measurements (no app traffic uses WS).
  try { await page.routeWebSocket('**', () => {}) } catch (wsError) { console.log('routeWebSocket unavailable: ' + String(wsError).slice(0, 200)) }
  await page.goto(BASE + '/?zone=street&quality=standard&nightmoon=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(450)

  // ---- 1. defaults + real settings toggles in the existing 山行画境 section ----
  let s = await settings()
  samples.boot = { settings: s.settings, effective: s.effective }
  check('boot.toggleDefaults', s.settings.timeCycleEnabled === true && s.settings.weatherEnabled === true && s.settings.moonlightEnabled === true && s.effective.timeCycleEnabled === true && s.effective.weatherEnabled === true && s.effective.moonlightEnabled === true && s.effective.timeCyclePinned === false && s.effective.weatherSettingForcedClear === false, JSON.stringify({ tc: s.settings.timeCycleEnabled, w: s.settings.weatherEnabled, m: s.settings.moonlightEnabled }))

  await page.click('#settings-title-btn')
  const opened = await waitFor(async () => (await settings()).panelOpen && (await page.locator('#settings-layer').isVisible()), 4000)
  const dom = await page.evaluate(() => {
    const ids = ['settings-time-cycle', 'settings-weather-enabled', 'settings-moonlight', 'settings-twhud']
    return {
      opened: !!document.getElementById('settings-layer') && !document.getElementById('settings-layer').classList.contains('is-hidden'),
      ids: ids.map((id) => !!document.getElementById(id)),
      checked: ids.map((id) => document.getElementById(id)?.checked === true),
      visible: ids.every((id) => { const el = document.getElementById(id); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }),
      labels: ids.map((id) => document.getElementById(id)?.closest('label')?.textContent?.replace(/\s+/g, ' ').trim() || ''),
      live: document.getElementById('settings-pano-live')?.textContent || '',
      attrs: { time: document.getElementById('settings-layer')?.getAttribute('data-time-cycle'), weather: document.getElementById('settings-layer')?.getAttribute('data-weather-enabled'), moon: document.getElementById('settings-layer')?.getAttribute('data-moonlight') },
      jumps: document.querySelectorAll('[data-settings-jump]').length,
    }
  })
  samples.toggleDom = dom
  check('settings.togglesPresentAndChecked', opened && dom.ids.every(Boolean) && dom.checked.every(Boolean) && dom.visible && dom.jumps === 7, JSON.stringify({ ids: dom.ids, checked: dom.checked, visible: dom.visible, jumps: dom.jumps }))
  check('settings.toggleLabelsAndLiveLine', dom.labels[0].includes('昼夜流转') && dom.labels[1].includes('天气变化') && dom.labels[2].includes('夜间月光') && dom.labels[3].includes('节气') && dom.live.includes('昼夜 流转') && dom.live.includes('天气 流转') && dom.live.includes('月光 开'), JSON.stringify({ labels: dom.labels, live: dom.live }))
  check('settings.toggleDataAttrs', dom.attrs.time === 'true' && dom.attrs.weather === 'true' && dom.attrs.moon === 'true', JSON.stringify(dom.attrs))
  await shot('01-settings-toggles-default.png')
  await page.click('#settings-close')
  await waitFor(async () => !(await settings()).panelOpen, 3000)
  await page.waitForTimeout(200)

  // ---- 2. start the game and measure noon vs moonlit night ----
  await page.click('#start-btn')
  const playing = await waitFor(async () => (await screenNow()) === 'playing', 5000)
  check('start.playing', playing)
  await page.waitForTimeout(700)
  await setWeatherAndTime('clear', 12, 0)
  const noon = await canvasStats()
  const wvNoon = await wv()
  samples.noon = { pixel: noon, wv: { sunIntensity: wvNoon.sunIntensity, hemiIntensity: wvNoon.hemiIntensity, lightSource: wvNoon.lightSource, solarIntensity: wvNoon.solarIntensity, moonAmount: wvNoon.moonAmount, clearColor: wvNoon.clearColor } }
  check('noon.baselineUnchanged', wvNoon.lightSource === 'sun' && Math.abs(wvNoon.sunIntensity - 2.6) < 0.05 && Math.abs(wvNoon.hemiIntensity - 0.85) < 0.05 && wvNoon.moonAmount === 0 && noon.mean > 110, JSON.stringify(samples.noon))
  await shot('02-clear-noon.png')

  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 23, minute: 0 }))
  await page.waitForTimeout(500)
  const night = await canvasStats()
  const wvNight = await wv()
  samples.nightOn = { pixel: night, wv: { sunIntensity: wvNight.sunIntensity, solarIntensity: wvNight.solarIntensity, moonIntensity: wvNight.moonIntensity, moonAmount: wvNight.moonAmount, lightSource: wvNight.lightSource, moonElevationDeg: wvNight.moonElevationDeg, moonAzimuthDeg: wvNight.moonAzimuthDeg, hemiIntensity: wvNight.hemiIntensity, clearColor: wvNight.clearColor, ambient: wvNight.sceneAmbientColor, daylight: wvNight.daylight, moonlightEnabled: wvNight.moonlightEnabled } }
  check('night.moonParams', wvNight.lightSource === 'moon' && wvNight.solarIntensity === 0 && wvNight.sunIntensity > 1 && wvNight.moonAmount === 1 && wvNight.moonIntensity > 1 && wvNight.moonElevationDeg > 20 && wvNight.hemiIntensity > 0.35 && wvNight.hemiIntensity < wvNoon.hemiIntensity && wvNight.clearColor[2] > 0.2 && wvNight.daylight === 0 && wvNight.moonlightEnabled === true, JSON.stringify(samples.nightOn.wv))
  check('night.pixelsReadable', night.mean > 55 && night.mean < noon.mean * 0.7 && night.std > 20 && night.b > night.r, noon.mean + ' -> ' + night.mean + ' std ' + night.std + ' rgb ' + night.r + '/' + night.g + '/' + night.b)
  await shot('03-night-moon-on.png')

  // ---- 3. 夜间月光 off via the real checkbox -> old dark night; on -> bright again ----
  await openSettingsFromPlaying()
  await setCheck('settings-moonlight', false)
  await page.waitForTimeout(200)
  const sMoonOff = await settings()
  const wvMoonOff = await wv()
  samples.moonOff = { settings: { moonlightEnabled: sMoonOff.settings.moonlightEnabled }, wv: { moonlightEnabled: wvMoonOff.moonlightEnabled, lightSource: wvMoonOff.lightSource, sunIntensity: wvMoonOff.sunIntensity, moonAmount: wvMoonOff.moonAmount, hemiIntensity: wvMoonOff.hemiIntensity, clearColor: wvMoonOff.clearColor } }
  check('moonOff.immediateState', sMoonOff.settings.moonlightEnabled === false && wvMoonOff.moonlightEnabled === false && wvMoonOff.lightSource === 'none' && wvMoonOff.sunIntensity === 0 && wvMoonOff.moonAmount === 0 && wvMoonOff.hemiIntensity < 0.25 && wvMoonOff.clearColor[0] < 0.05, JSON.stringify(samples.moonOff.wv))
  await shot('04-settings-moonlight-off.png')
  await closeSettingsAndResume()
  await page.waitForTimeout(450)
  const dark = await canvasStats()
  samples.moonOff.pixel = dark
  check('moonOff.pixelDarkAgain', dark.mean < night.mean * 0.55 && dark.mean < 45, night.mean + ' -> ' + dark.mean)
  await shot('05-night-moon-off.png')

  await openSettingsFromPlaying()
  await setCheck('settings-moonlight', true)
  await page.waitForTimeout(200)
  await shot('06-settings-moonlight-on-again.png')
  await closeSettingsAndResume()
  await page.waitForTimeout(450)
  const nightAgain = await canvasStats()
  const wvNightAgain = await wv()
  samples.nightOnAgain = { pixel: nightAgain, lightSource: wvNightAgain.lightSource, moonAmount: wvNightAgain.moonAmount, sunIntensity: wvNightAgain.sunIntensity }
  check('moonOn.restored', wvNightAgain.lightSource === 'moon' && wvNightAgain.moonAmount === 1 && nightAgain.mean > 55 && Math.abs(nightAgain.mean - night.mean) < 12, JSON.stringify(samples.nightOnAgain))

  // ---- 4. 天气变化 off: rain -> forced clear; clock keeps ticking; re-enable releases ----
  await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
  await page.waitForTimeout(300)
  const rainWv = await wv()
  check('weatherOn.rainWorks', rainWv.weather === 'rain' && rainWv.lightSource === 'moon' && rainWv.moonAmount < 0.6 && rainWv.sunIntensity > 0.3, JSON.stringify({ weather: rainWv.weather, moonAmount: rainWv.moonAmount }))
  await openSettingsFromPlaying()
  await setCheck('settings-weather-enabled', false)
  await page.waitForTimeout(250)
  const sWeatherOff = await settings()
  const wvWeatherOff = await wv()
  const twWeatherOff = await twView()
  samples.weatherOff = { settings: { weatherEnabled: sWeatherOff.settings.weatherEnabled }, effective: { weatherSettingForcedClear: sWeatherOff.effective.weatherSettingForcedClear }, tw: { weather: twWeatherOff.weather, forced: twWeatherOff.forced }, wv: { weather: wvWeatherOff.weather, moonAmount: wvWeatherOff.moonAmount } }
  check('weatherOff.forcesClear', sWeatherOff.settings.weatherEnabled === false && sWeatherOff.effective.weatherSettingForcedClear === true && twWeatherOff.weather === 'clear' && twWeatherOff.forced === true && wvWeatherOff.weather === 'clear' && wvWeatherOff.moonAmount === 1, JSON.stringify(samples.weatherOff))
  await shot('07-settings-weather-off.png')
  await closeSettingsAndResume()
  const clockBefore = (await twView()).timeContext.minuteOfDay
  await page.waitForTimeout(1500)
  const twAfterWait = await twView()
  samples.weatherOff.afterWait = { clockBefore, clockAfter: twAfterWait.timeContext.minuteOfDay, weather: twAfterWait.weather, forced: twAfterWait.forced }
  check('weatherOff.staysClearWhileClockTicks', twAfterWait.weather === 'clear' && twAfterWait.forced === true && twAfterWait.timeContext.minuteOfDay !== clockBefore, JSON.stringify(samples.weatherOff.afterWait))
  await openSettingsFromPlaying()
  await setCheck('settings-weather-enabled', true)
  await page.waitForTimeout(250)
  const sWeatherOn = await settings()
  const twWeatherOn = await twView()
  samples.weatherOnAgain = { weatherEnabled: sWeatherOn.settings.weatherEnabled, flag: sWeatherOn.effective.weatherSettingForcedClear, weather: twWeatherOn.weather, forced: twWeatherOn.forced }
  check('weatherOn.releases', sWeatherOn.settings.weatherEnabled === true && sWeatherOn.effective.weatherSettingForcedClear === false && twWeatherOn.forced === false, JSON.stringify(samples.weatherOnAgain))
  await closeSettingsAndResume()

  // ---- 5. 昼夜流转 off: pins 10:00 daylight, tick stops; re-enable resumes ----
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 23, minute: 0 }))
  await page.waitForTimeout(400)
  await openSettingsFromPlaying()
  await setCheck('settings-time-cycle', false)
  await page.waitForTimeout(250)
  const sTimeOff = await settings()
  const twTimeOff = await twView()
  const wvTimeOff = await wv()
  samples.timeOff = { settings: { timeCycleEnabled: sTimeOff.settings.timeCycleEnabled }, effective: { timeCyclePinned: sTimeOff.effective.timeCyclePinned }, tw: { clockText: twTimeOff.clockText, minuteOfDay: twTimeOff.timeContext.minuteOfDay, day: twTimeOff.day }, wv: { clockText: wvTimeOff.clockText, lightSource: wvTimeOff.lightSource, sunIntensity: wvTimeOff.sunIntensity, hemiIntensity: wvTimeOff.hemiIntensity } }
  check('timeOff.pinsTenOClock', sTimeOff.settings.timeCycleEnabled === false && sTimeOff.effective.timeCyclePinned === true && twTimeOff.clockText === '10:00' && twTimeOff.timeContext.minuteOfDay === 600 && wvTimeOff.lightSource === 'sun' && wvTimeOff.sunIntensity > 2.5 && wvTimeOff.hemiIntensity > 0.8, JSON.stringify(samples.timeOff))
  await shot('08-settings-time-cycle-off.png')
  await closeSettingsAndResume()
  await page.waitForTimeout(450)
  const dayPixels = await canvasStats()
  await page.waitForTimeout(1200)
  const twFrozen = await twView()
  samples.timeOff.afterWait = { minuteOfDay: twFrozen.timeContext.minuteOfDay, clockText: twFrozen.clockText, pixel: dayPixels }
  check('timeOff.clockStaysPinned', twFrozen.timeContext.minuteOfDay === 600 && twFrozen.clockText === '10:00' && dayPixels.mean > 95, JSON.stringify(samples.timeOff.afterWait))
  await shot('09-time-cycle-off-daylight.png')

  await openSettingsFromPlaying()
  await setCheck('settings-time-cycle', true)
  await page.waitForTimeout(200)
  await closeSettingsAndResume()
  await page.waitForTimeout(1400)
  const twResumed = await twView()
  const sResumed = await settings()
  samples.timeOnAgain = { minuteOfDay: twResumed.timeContext.minuteOfDay, clockText: twResumed.clockText, pinned: sResumed.effective.timeCyclePinned, timeCycleEnabled: sResumed.settings.timeCycleEnabled }
  check('timeOn.resumesTicking', sResumed.settings.timeCycleEnabled === true && sResumed.effective.timeCyclePinned === false && twResumed.timeContext.minuteOfDay > 600, JSON.stringify(samples.timeOnAgain))

  // ---- 6. persistence across reload: all three off + 恢复默认 ----
  await page.evaluate(() => window.__openworld.settingsUpdate({ timeCycleEnabled: false, weatherEnabled: false, moonlightEnabled: false }))
  await page.waitForTimeout(300)
  const beforeReload = await settings()
  const twBeforeReload = await twView()
  samples.beforeReload = { tc: beforeReload.settings.timeCycleEnabled, w: beforeReload.settings.weatherEnabled, m: beforeReload.settings.moonlightEnabled, clock: twBeforeReload.clockText, weather: twBeforeReload.weather }
  check('persist.beforeReload', beforeReload.settings.timeCycleEnabled === false && beforeReload.settings.weatherEnabled === false && beforeReload.settings.moonlightEnabled === false && twBeforeReload.clockText === '10:00' && twBeforeReload.weather === 'clear', JSON.stringify(samples.beforeReload))
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady()
  await page.waitForTimeout(500)
  const sReload = await settings()
  const twReload = await twView()
  const wvReload = await wv()
  samples.reload = { settings: { tc: sReload.settings.timeCycleEnabled, w: sReload.settings.weatherEnabled, m: sReload.settings.moonlightEnabled }, effective: { pinned: sReload.effective.timeCyclePinned, flag: sReload.effective.weatherSettingForcedClear }, clockText: twReload?.clockText, weather: twReload?.weather, forced: twReload?.forced, wvClock: wvReload?.clockText, wvMoonEnabled: wvReload?.moonlightEnabled, wvLight: wvReload?.lightSource, wvMoonAmount: wvReload?.moonAmount }
  check('persist.reloadRestoresToggles', ready2 && sReload.settings.timeCycleEnabled === false && sReload.settings.weatherEnabled === false && sReload.settings.moonlightEnabled === false, JSON.stringify(samples.reload.settings))
  check('persist.reloadAppliesTimeWeather', twReload?.clockText === '10:00' && twReload?.weather === 'clear' && twReload?.forced === true && sReload.effective.timeCyclePinned === true && sReload.effective.weatherSettingForcedClear === true && wvReload?.moonlightEnabled === false && wvReload?.lightSource === 'sun', JSON.stringify(samples.reload))
  await page.click('#start-btn')
  const playing2 = await waitFor(async () => (await screenNow()) === 'playing', 5000)
  await page.waitForTimeout(1200)
  const twReloadPlaying = await twView()
  samples.reloadPlaying = { playing: playing2, clockText: twReloadPlaying.clockText, minuteOfDay: twReloadPlaying.timeContext.minuteOfDay, weather: twReloadPlaying.weather }
  check('persist.reloadPinnedClockStillFrozen', playing2 && twReloadPlaying.timeContext.minuteOfDay === 600 && twReloadPlaying.weather === 'clear', JSON.stringify(samples.reloadPlaying))

  await page.evaluate(() => window.__openworld.settingsReset())
  await page.waitForTimeout(1300)
  const sReset = await settings()
  const twReset = await twView()
  const wvReset = await wv()
  samples.reset = { tc: sReset.settings.timeCycleEnabled, w: sReset.settings.weatherEnabled, m: sReset.settings.moonlightEnabled, pinned: sReset.effective.timeCyclePinned, flag: sReset.effective.weatherSettingForcedClear, minuteOfDay: twReset?.timeContext.minuteOfDay, clockText: twReset?.clockText, wvMoonEnabled: wvReset?.moonlightEnabled, forced: twReset?.forced }
  check('reset.restoresDefaultsAndTicking', sReset.settings.timeCycleEnabled === true && sReset.settings.weatherEnabled === true && sReset.settings.moonlightEnabled === true && sReset.effective.timeCyclePinned === false && sReset.effective.weatherSettingForcedClear === false && twReset.timeContext.minuteOfDay > 600 && wvReset.moonlightEnabled === true, JSON.stringify(samples.reset))
  await shot('10-after-reset.png')

  checks.push({ id: 'errors.console', ok: consoleErrors.length === 0, detail: JSON.stringify(consoleErrors.slice(0, 4)) })
  checks.push({ id: 'errors.page', ok: pageErrors.length === 0, detail: JSON.stringify(pageErrors.slice(0, 4)) })
  console.log((consoleErrors.length === 0 ? 'PASS' : 'FAIL') + ' errors.console — ' + JSON.stringify(consoleErrors.slice(0, 2)))
  console.log((pageErrors.length === 0 ? 'PASS' : 'FAIL') + ' errors.page — ' + JSON.stringify(pageErrors.slice(0, 2)))
  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('NIGHT-MOON-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
} finally {
  try { await browser.close() } catch {}
}

const pass = checks.filter((c) => c.ok).length
const total = checks.length
const report = { ok: !failed, generatedAt: new Date().toISOString(), base: BASE, summary: { total, pass, fail: total - pass }, checks, samples: { ...samples, navEvents }, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('')
console.log('NIGHT-MOON-SETTINGS-E2E: ' + (failed ? 'FAIL' : 'PASS') + ' — ' + pass + '/' + total + ' checks -> ' + OUT)
process.exit(failed ? 1 : 0)