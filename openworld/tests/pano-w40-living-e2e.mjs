/**
 * W40 (task-157) pano-w40-living-e2e — real-browser dynamic audit + six hero scene screenshots.
 *
 * Boots the default full mainline at quality=high, then:
 *   A. living layer boot: anchors (6 incense sites / 6 hero shots), HUD, FX pool, pure 山事 view;
 *   B. event choreography: 晨钟 → 日出 → 开市 → 暮鼓 → 收市 — transitions, near-gated toast + audio
 *      cues (templeBell / sunriseChime / marketOpen / eveningDrum / marketClose);
 *   C. weather linkage: rain/fog/afterrain vs clear (crowd, voice, incense, lanterns, cloud sea,
 *      soundscape). Cloud sea A/B at 十八盘 altitude 1228m;
 *   D. NPC density: full-route 红门街市 roster visible/active, hourly 09:00–17:00 min ≥ 12,
 *      night rest, culled outside the street window;
 *   E. six hero scenes (anchors.heroShots) staged: 山麓晨钟 / 红门街市 / 松石溪桥 / 云梯天险 /
 *      天门天街 / 岱顶日出 → evidence/pano-w40/shots/<id>.png + per-scene snapshot;
 *   F. incense FX: visible puff/ember counts + A/B toggle pixel diff; FPS on/off + living tick cost;
 *   G. zero console/page/API errors; frozen world contentHash 4b4daf39ae2ba9f6.
 *
 * Usage:
 *   $env:OPENWORLD_URL='http://127.0.0.1:4230'; node tests/pano-w40-living-e2e.mjs
 * (use an independent `vite build --mode e2e` + preview so concurrent dev HMR cannot reload the page)
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w40/pano-w40-living-e2e.json')
const SHOTS = resolve(ROOT, 'evidence/pano-w40/shots')
mkdirSync(SHOTS, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const anchors = JSON.parse(readFileSync(resolve(ROOT, 'public/data/living/living-taishan.anchors.json'), 'utf8'))
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))
const EXPECTED_WORLD = '4997064cd74b8e0d'

const checks = []
const consoleErrors = []
const pageErrors = []
const screenshots = []
function check(id, ok, detail, extra) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700), ...(extra ? { extra } : {}) })
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}
const round = (v, n = 3) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** n) / 10 ** n : v)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const HIDE_CSS = [
  '#hud-root, .hud-top, .hud-bottom, #hud-hint, #crosshair, #resume-tip, #gp-quest, #gp-prompt,',
  '#gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #gp-living, #tour-bar,',
  '#tour-overview, #audio-guide-fab, #audio-guide-panel, #audio-guide-subtitle, #avatar-worship-prompt,',
  '#entry-vista-overlay, #overview-cine-overlay, #overview-cine-fab, #station-arrival-overlay, .perf-panel,',
  '#hud-top, #hud-actions, #hud-brand, #hud-buttons, #start-layer { display: none !important; }',
].join(' ')

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))

async function waitReady(timeout = 180000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state && window.__openworld.state().ready))) return true } catch { /* booting */ }
    await page.waitForTimeout(200)
  }
  return false
}
const getLiving = () => page.evaluate(() => window.__openworld.livingWorld())
const getState = () => page.evaluate(() => window.__openworld.state())
const setClock = (hour, minute) => page.evaluate(([h, m]) => window.__openworld.gameplaySetTime({ hour: h, minute: m }), [hour, minute])
const setWeather = (w) => page.evaluate((x) => window.__openworld.gameplaySetWeather(x), w)
// Rebind (W43/W44): the d381 world loads more visual records per cell, so the first frame after a
// teleport can be late. Wait for the living view to actually reflect the staged clock / weather.
async function setClockWait(hour, minute) {
  await setClock(hour, minute)
  const want = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
  await page.waitForFunction((w) => window.__openworld.livingWorld()?.view?.clockText === w, want, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(150)
}
async function setWeatherWait(w) {
  await setWeather(w)
  await page.waitForFunction((x) => window.__openworld.livingWorld()?.view?.weatherLink?.weather === x, w, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(150)
}
const teleport = (s) => page.evaluate((x) => window.__openworld.teleportAtS(x), s)
const setHide = (on) => page.evaluate((v) => { const el = document.getElementById('w40-hide'); if (el) el.disabled = !v }, on)
async function shot(name) {
  await setHide(true)
  await page.waitForTimeout(120)
  const hdbg = await page.evaluate(() => ({ el: !!document.getElementById('w40-hide'), dis: document.getElementById('w40-hide')?.disabled, q: getComputedStyle(document.getElementById('gp-quest')).display }))
  if (hdbg.q !== 'none') console.log('HIDE-STATE', name, JSON.stringify(hdbg))
  const file = resolve(SHOTS, name)
  await page.screenshot({ path: file })
  const rel = relative(ROOT, file).replaceAll('\\', '/')
  await setHide(false)
  return rel
}
function slimLiving(lv) {
  if (!lv) return null
  const v = lv.view || {}
  return {
    enabled: lv.enabled, anchors: lv.anchors, errors: lv.errors,
    clockText: v.clockText, dayPhase: v.dayPhase, activeEvents: v.activeEvents, activeEvent: v.activeEvent ? { id: v.activeEvent.id, title: v.activeEvent.title, place: v.activeEvent.place, near: v.activeEvent.near, startClock: v.activeEvent.startClock, endClock: v.activeEvent.endClock } : null,
    nextEvent: v.nextEvent, market: v.market, crowd: v.crowd, voice: v.voice, incense: v.incense, lantern: v.lantern, steam: v.steam, sun: v.sun, weatherLink: v.weatherLink ? { weather: v.weatherLink.weather, rain: v.weatherLink.rain, snow: v.weatherLink.snow, foggy: v.weatherLink.foggy, afterrain: v.weatherLink.afterrain, notes: v.weatherLink.notes } : null,
    fx: lv.fx ? { enabled: lv.fx.enabled, siteCount: lv.fx.siteCount, activeSites: lv.fx.activeSites, visiblePuffs: lv.fx.visiblePuffs, visibleEmbers: lv.fx.visibleEmbers, meshCount: lv.fx.meshCount, avgTickMs: lv.fx.avgTickMs, maxTickMs: lv.fx.maxTickMs, lastIntensity: lv.fx.lastIntensity, sites: lv.fx.sites.map((s) => ({ id: s.id, distanceM: s.distanceM, active: s.active, puffsVisible: s.puffsVisible })) } : null,
    hud: lv.hud, lastEvent: lv.lastEvent, eventCounts: lv.eventCounts, audioCueCounts: lv.audioCueCounts,
    tickCount: lv.tickCount, avgTickMs: lv.avgTickMs, maxTickMs: lv.maxTickMs, transitions: lv.transitions.slice(-12),
  }
}

const report = { schemaVersion: 'pano-w40-living-e2e-1', task: 'task-157', generatedAt: new Date().toISOString(), url: BASE, worldContentHash: world.contentHash, checks, screenshots, events: {}, weather: {}, npc: {}, heroShots: [], fps: {}, fog: [] }

try {
  await page.goto(BASE + '/?quality=high&w40e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready, 'full mainline ready within 180s')
  if (ready) {
    const boot = await page.evaluate(() => {
      const s = window.__openworld.state()
      const w = window.__openworld.livingWorld()
      return { screen: s.screen, zone: s.zone, worldHash: window.__openworldApp?.worldDb?.manifest?.contentHash ?? null, living: w, api: Object.keys(window.__openworld).filter((k) => /living/i.test(k)) }
    })
    check('boot.worldFrozen', boot.worldHash === EXPECTED_WORLD, 'app world contentHash ' + boot.worldHash)
    check('boot.zoneFull', boot.zone === 'full', boot.zone)
    check('boot.livingApi', boot.api.includes('livingWorld') && boot.api.includes('livingWorldSetEnabled'), boot.api.join(','))
    check('boot.anchors', !!boot.living && boot.living.anchors.loaded && boot.living.anchors.siteCount === anchors.incenseSites.length && boot.living.anchors.heroShotCount === 6 && boot.living.anchors.worldContentHash === EXPECTED_WORLD, JSON.stringify(boot.living && boot.living.anchors))
    check('boot.fxPool', !!boot.living?.fx && boot.living.fx.siteCount === anchors.incenseSites.length && boot.living.fx.meshCount === anchors.incenseSites.reduce((n, s) => n + Math.max(2, Math.min(6, s.puffs ?? 5)) + 1, 0), JSON.stringify(boot.living?.fx && { siteCount: boot.living.fx.siteCount, meshCount: boot.living.fx.meshCount, visiblePuffs: boot.living.fx.visiblePuffs }))
    check('boot.hudHiddenAtTitle', !!boot.living?.hud && boot.living.hud.mounted === true && boot.living.hud.visible === false, JSON.stringify(boot.living?.hud))
    check('boot.noLivingErrors', boot.living?.errors.length === 0 && boot.living?.view != null, JSON.stringify(boot.living?.errors))

    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForFunction(() => { const l = window.__openworld.livingWorld(); return !!l && !!l.hud && l.hud.visible === true }, null, { timeout: 12000 }).catch(() => {})
    await page.waitForTimeout(350)
    await page.evaluate((css) => { const st = document.createElement('style'); st.id = 'w40-hide'; st.textContent = css; st.disabled = true; document.head.appendChild(st) }, HIDE_CSS)
    const afterStart = await getLiving()
    check('boot.hudVisiblePlaying', afterStart.hud.mounted && afterStart.hud.visible && afterStart.hud.text.includes('山事'), JSON.stringify(afterStart.hud))
    check('boot.tickAdvances', afterStart.tickCount > 0, 'living ticks ' + afterStart.tickCount)

    // ------------------------------------------------------------------ B. event choreography
    const steps = []
    const snapStep = async (label) => {
      const lv = await getLiving()
      const s = await getState()
      const toast = await page.evaluate(() => document.getElementById('toast')?.textContent || '')
      const out = { label, clock: lv.view.clockText, s: round(s.s, 1), active: lv.view.activeEvents, near: lv.view.activeEvents.map((id) => lv.view.events.find((e) => e.id === id)?.near ?? false), market: lv.view.market.phase, eventCounts: lv.eventCounts, cues: lv.audioCueCounts, toast, fx: lv.fx ? { activeSites: lv.fx.activeSites, visiblePuffs: lv.fx.visiblePuffs, visibleEmbers: lv.fx.visibleEmbers } : null }
      steps.push(out)
      return out
    }
    await teleport(40); await setClock(4, 0); await setWeather('clear'); await page.waitForTimeout(500)
    let st = await snapStep('E0 04:00 @s40')
    check('event.E0.quiet', st.active.length === 0 && st.market === 'closed', JSON.stringify({ active: st.active, market: st.market }))

    await setClock(5, 55); await page.waitForTimeout(450)
    st = await snapStep('E1 05:55 @s40 — 晨钟')
    check('event.dawnBell.begins', st.active.includes('dawnBell') && st.eventCounts.dawnBell === 1, JSON.stringify({ active: st.active, counts: st.eventCounts }))
    check('event.dawnBell.nearCueToast', (st.cues.templeBell ?? 0) >= 1 && st.toast.includes('晨钟'), JSON.stringify({ cue: st.cues.templeBell, toast: st.toast }))
    check('event.dawnBell.incenseFx', st.fx.visiblePuffs > 0 && st.fx.visibleEmbers > 0 && st.fx.activeSites.includes('incense-daimiao'), JSON.stringify(st.fx))
    await page.waitForTimeout(250)
    await shot('event-dawn-bell-hud.png'); screenshots.push('evidence/pano-w40/shots/event-dawn-bell-hud.png')

    await setClock(6, 35); await page.waitForTimeout(450)
    st = await snapStep('E2 06:35 @s40 — 日出 begins (far)')
    check('event.sunrise.beginsFar', st.active.includes('sunrise') && !st.near.includes(true), JSON.stringify({ active: st.active, near: st.near }))
    await teleport(9840); await setClock(6, 20); await page.waitForTimeout(450)
    st = await snapStep('E3 06:20 @s9840 — pre-sunrise (dawnBell far)')
    check('event.preSunrise', st.active.includes('dawnBell'), JSON.stringify(st.active))
    await setClock(6, 35); await page.waitForTimeout(450)
    st = await snapStep('E4 06:35 @s9840 — 日出 near')
    check('event.sunrise.nearCue', st.active.includes('sunrise') && (st.cues.sunriseChime ?? 0) >= 1, JSON.stringify({ cue: st.cues.sunriseChime, active: st.active }))
    await shot('event-sunrise-riguanfeng-hud.png'); screenshots.push('evidence/pano-w40/shots/event-sunrise-riguanfeng-hud.png')

    await teleport(1780); await setClock(7, 30); await page.waitForTimeout(450)
    st = await snapStep('E5 07:30 @s1780 — 开市')
    check('event.marketOpen.begins', st.active.includes('marketOpen') && (st.cues.marketOpen ?? 0) >= 1 && st.toast.includes('开市'), JSON.stringify({ active: st.active, cue: st.cues.marketOpen, toast: st.toast }))
    await setClock(10, 0); await page.waitForTimeout(500)
    st = await snapStep('E6 10:00 @s1780 — 满市')
    check('event.marketOpen.ends', st.active.length === 0 && st.market === 'open', JSON.stringify({ active: st.active, market: st.market }))

    await teleport(1677); await setClock(17, 10); await page.waitForTimeout(450)
    st = await snapStep('E7 17:10 @s1677 — 暮鼓')
    check('event.eveningDrum.begins', st.active.includes('eveningDrum') && (st.cues.eveningDrum ?? 0) >= 1 && st.toast.includes('暮鼓'), JSON.stringify({ active: st.active, cue: st.cues.eveningDrum, toast: st.toast }))
    await setClock(17, 40); await page.waitForTimeout(450)
    st = await snapStep('E8 17:40 @s1677 — 收市')
    check('event.marketClose.begins', st.active.includes('marketClose') && (st.cues.marketClose ?? 0) >= 1, JSON.stringify({ active: st.active, cue: st.cues.marketClose }))
    await setClock(20, 30); await page.waitForTimeout(450)
    st = await snapStep('E9 20:30 — quiet')
    check('event.allQuiet', st.active.length === 0, JSON.stringify(st.active))
    const lvAfterEvents = await getLiving()
    const cueCounts = lvAfterEvents.audioCueCounts || {}
    check('event.allFiveCues', ['templeBell', 'sunriseChime', 'marketOpen', 'eveningDrum', 'marketClose'].every((k) => (cueCounts[k] ?? 0) >= 1), JSON.stringify(cueCounts))
    check('event.transitionLog', lvAfterEvents.transitions.some((t) => t.kind === 'begin' && t.id === 'dawnBell') && lvAfterEvents.transitions.some((t) => t.kind === 'end' && t.id === 'dawnBell'), JSON.stringify(lvAfterEvents.transitions.slice(-8)))
    report.events = { steps, cueCounts, eventCounts: lvAfterEvents.eventCounts, transitions: lvAfterEvents.transitions }

    // ------------------------------------------------------------------ C. weather linkage
    await teleport(1780); await setClockWait(10, 0); await setWeatherWait('clear'); await page.waitForTimeout(300)
    const wClear = await getLiving(); const clearV = wClear.view
    check('weather.clearAtNoon', clearV.clockText === '10:00' && clearV.market.phase === 'open', JSON.stringify({ clock: clearV.clockText, market: clearV.market.phase }))
    await setWeatherWait('rain'); await page.waitForTimeout(200)
    const wRain = await getLiving(); const rainV = wRain.view
    const rainAudio = await page.evaluate(() => window.__openworld.audioExperience()?.soundscape || null)
    const wvRain = await page.evaluate(() => window.__openworld.weatherVisual())
    await setWeatherWait('fog'); await page.waitForTimeout(200)
    const wFog = await getLiving(); const fogV = wFog.view
    await setWeatherWait('afterrain'); await page.waitForTimeout(200)
    const wAfter = await getLiving(); const afterV = wAfter.view
    check('weather.crowdDamped', rainV.crowd.intensity < clearV.crowd.intensity * 0.5 && afterV.crowd.intensity > 0.9, JSON.stringify({ clear: clearV.crowd.intensity, rain: rainV.crowd.intensity, fog: fogV.crowd.intensity, afterrain: afterV.crowd.intensity }))
    check('weather.incenseDamped', rainV.incense.intensity < clearV.incense.intensity && afterV.incense.intensity > rainV.incense.intensity, JSON.stringify({ clear: clearV.incense.intensity, rain: rainV.incense.intensity, afterrain: afterV.incense.intensity }))
    check('weather.lanternsFogRain', rainV.lantern.intensity > clearV.lantern.intensity && fogV.lantern.intensity > clearV.lantern.intensity, JSON.stringify({ clear: clearV.lantern.intensity, rain: rainV.lantern.intensity, fog: fogV.lantern.intensity }))
    check('weather.soundRainLayer', !!rainAudio && rainAudio.rain > 0.4, JSON.stringify(rainAudio))
    check('weather.weatherVisualFollows', wvRain && wvRain.weather === 'rain', JSON.stringify(wvRain && { weather: wvRain.weather, fogDensity: wvRain.fogDensity }))
    report.weather = { clear: { crowd: clearV.crowd.intensity, voice: clearV.voice.intensity, incense: clearV.incense.intensity, lantern: clearV.lantern.intensity, market: clearV.market.intensity }, rain: { crowd: rainV.crowd.intensity, voice: rainV.voice.intensity, incense: rainV.incense.intensity, lantern: rainV.lantern.intensity, market: rainV.market.intensity }, fog: { crowd: fogV.crowd.intensity, voice: fogV.voice.intensity, incense: fogV.incense.intensity, lantern: fogV.lantern.intensity }, afterrain: { crowd: afterV.crowd.intensity, incense: afterV.incense.intensity }, rainSoundscape: rainAudio }

    // cloud sea A/B at 十八盘 (1228 m): clear vs afterrain
    await teleport(8090); await setClock(9, 0); await setWeather('clear'); await page.waitForTimeout(900)
    const csClear = await page.evaluate(() => { const f = window.__openworld.sceneryFx(); return f ? { cloudSea: f.target?.cloudSea ?? null, alt: f.target?.altitudeM ?? null, groups: Object.fromEntries(Object.entries(f.groups).map(([k, g]) => [k, g.visible])) } : null })
    await setWeather('afterrain'); await page.waitForTimeout(900)
    const csAfter = await page.evaluate(() => { const f = window.__openworld.sceneryFx(); return f ? { cloudSea: f.target?.cloudSea ?? null, alt: f.target?.altitudeM ?? null, groups: Object.fromEntries(Object.entries(f.groups).map(([k, g]) => [k, g.visible])) } : null })
    check('weather.cloudSeaAfterrain', !!csClear && !!csAfter && csAfter.cloudSea >= 0.7 && csAfter.cloudSea > csClear.cloudSea + 0.1, JSON.stringify({ clear: csClear, afterrain: csAfter }))
    check('weather.cloudSeaAtAltitude', !!csAfter && csAfter.alt > 1200, JSON.stringify(csAfter && { alt: csAfter.alt }))
    report.weather.cloudSea = { clear: csClear, afterrain: csAfter }

    // ------------------------------------------------------------------ D. NPC density / schedule on full route
    await teleport(1780); await setWeather('clear'); await setClock(10, 0); await page.waitForTimeout(500)
    const npc10 = await page.evaluate(() => window.__openworld.npcPopulation())
    check('npc.fullRoutePopulation', !!npc10, npc10 ? 'visible ' + npc10.visible + ' active ' + npc10.active : 'null')
    if (npc10) {
      check('npc.visible10', npc10.visible >= 12 && npc10.active >= 20, JSON.stringify({ visible: npc10.visible, active: npc10.active, byActivity: npc10.byActivity, counts: npc10.counts }))
      check('npc.byActivityStall', (npc10.byActivity?.stall ?? 0) >= 12, JSON.stringify(npc10.byActivity))
    }
    const hourly = []
    for (const h of [9, 10, 11, 12, 13, 14, 15, 16, 17]) {
      await setClock(h, 0); await page.waitForTimeout(260)
      const n = await page.evaluate(() => window.__openworld.npcPopulation())
      hourly.push({ hour: h, visible: n?.visible ?? null, active: n?.active ?? null, byActivity: n?.byActivity ?? null })
    }
    const minVisible = Math.min(...hourly.map((x) => x.visible ?? 0))
    check('npc.hourlyMin12', minVisible >= 12, 'min visible 09-17: ' + minVisible + ' — ' + JSON.stringify(hourly.map((x) => x.visible)))
    await setClock(3, 30); await page.waitForTimeout(350)
    const npcNight = await page.evaluate(() => window.__openworld.npcPopulation())
    check('npc.nightRest', !npcNight || npcNight.byActivity?.rest > 0 || npcNight.active < 8, JSON.stringify(npcNight && { visible: npcNight.visible, active: npcNight.active, byActivity: npcNight.byActivity }))
    await teleport(40); await page.waitForTimeout(500)
    const npcFar = await page.evaluate(() => window.__openworld.npcPopulation())
    check('npc.culledOutsideStreet', !npcFar || npcFar.visible === 0, JSON.stringify(npcFar && { visible: npcFar.visible, active: npcFar.active }))
    report.npc = { at1000: npc10 ? { visible: npc10.visible, active: npc10.active, byActivity: npc10.byActivity, counts: npc10.counts, byTier: npc10.byTier, meetsStreetMinimum: npc10.meetsStreetMinimum } : null, hourly, minVisible, night: npcNight ? { visible: npcNight.visible, active: npcNight.active, byActivity: npcNight.byActivity } : null, culledFar: npcFar ? { visible: npcFar.visible, active: npcFar.active } : null }

    // ------------------------------------------------------------------ E. six hero scenes
    for (const h of anchors.heroShots) {
      const t0 = Date.now()
      await page.evaluate(() => { try { window.__openworld.tourExit() } catch { /* not in tour */ } })
      let viewResult = null
      if (h.mode === 'tour') {
        await page.evaluate(async (sid) => { await window.__openworld.enterStation(sid) }, h.stationId)
        viewResult = await page.evaluate((vid) => { const r = window.__openworld.tourSetView(vid); return r ? { viewId: r.viewId ?? vid } : null }, h.viewId)
      } else {
        await teleport(h.s)
        await page.waitForTimeout(2500)
        await page.evaluate((pitch) => { const app = window.__openworldApp; const st = window.__openworld.state(); const g = app.zone.guide.atS(st.s); window.__openworld.setView(Math.atan2(g.tx, g.tz), pitch) }, h.pitch ?? -0.02)
        await page.waitForTimeout(600)
      }
      await page.waitForTimeout(1800)
      await setClock(h.time.hour, h.time.minute)
      await setWeather(h.weather)
      await page.waitForTimeout(800)
      const rel = await shot(h.id + '.png')
      screenshots.push(rel)
      const snap = await page.evaluate(() => {
        const lv = window.__openworld.livingWorld()
        const st = window.__openworld.state()
        const fx = window.__openworld.sceneryFx()
        const wv = window.__openworld.weatherVisual()
        const ae = window.__openworld.audioExperience()
        const np = window.__openworld.npcPopulation()
        const cs = window.__openworld.cityStreet()
        const cam = window.__openworldApp.camera
        return {
          state: { s: +st.s.toFixed(1), y: +st.y.toFixed(1), x: +st.x.toFixed(1), z: +st.z.toFixed(1), screen: st.screen },
          living: { clockText: lv.view.clockText, activeEvents: lv.view.activeEvents, activeNear: lv.view.activeEvent ? lv.view.activeEvent.near : null, market: lv.view.market, crowd: lv.view.crowd, voice: lv.view.voice, incense: lv.view.incense, lantern: lv.view.lantern, steam: lv.view.steam, sun: lv.view.sun, nextEvent: lv.view.nextEvent, weather: lv.view.weatherLink.weather, weatherNote: lv.view.weatherLink.notes },
          fx: lv.fx ? { activeSites: lv.fx.activeSites, visiblePuffs: lv.fx.visiblePuffs, visibleEmbers: lv.fx.visibleEmbers, lastIntensity: lv.fx.lastIntensity, sites: lv.fx.sites.map((s) => ({ id: s.id, distanceM: s.distanceM, active: s.active, puffsVisible: s.puffsVisible })) } : null,
          scenery: fx ? { enabled: fx.enabled, active: fx.active, target: fx.target ? { weather: fx.target.weather, clockText: fx.target.clockText, altitudeM: fx.target.altitudeM, cloudSea: fx.target.cloudSea, mist: fx.target.mist, sunGlow: fx.target.sunGlow, lightShafts: fx.target.lightShafts, birds: fx.target.birds, leaves: fx.target.leaves, snow: fx.target.snow } : null, groups: Object.fromEntries(Object.entries(fx.groups).map(([k, g]) => [k, g.visible])) } : null,
          weatherVisual: wv ? { weather: wv.weather, sunIntensity: wv.sunIntensity, fogDensity: wv.fogDensity, skyColor: wv.skyColor, wetness: wv.wetness } : null,
          soundscape: ae ? ae.soundscape : null, soundscapeSummary: ae ? ae.ambienceSummary : null,
          npc: np ? { visible: np.visible, active: np.active, byActivity: np.byActivity, meetsStreetMinimum: np.meetsStreetMinimum } : null,
          cityStreetLife: cs && cs.life ? { shopState: cs.life.shopState, lanterns: cs.life.lanterns, banners: cs.life.banners, steam: cs.life.steam, activeBays: cs.life.activeBays, weather: cs.life.weather } : null,
          camera: cam ? { x: +cam.position.x.toFixed(1), y: +cam.position.y.toFixed(1), z: +cam.position.z.toFixed(1), fov: +cam.fov.toFixed(1) } : null,
          hud: lv.hud ? { text: lv.hud.text, activeEvent: lv.hud.activeEvent, marketPhase: lv.hud.marketPhase } : null,
        }
      })
      report.heroShots.push({ id: h.id, order: h.order, title: h.title, chapter: h.chapter, mode: h.mode, stationId: h.stationId ?? null, viewId: h.viewId ?? null, stagedTime: h.time, stagedWeather: h.weather, screenshot: rel, elapsedMs: Date.now() - t0, snapshot: snap })
      check('hero.' + h.id + '.shot', existsSync(resolve(ROOT, rel)) && statSync(resolve(ROOT, rel)).size > 60000, rel + ' ' + (existsSync(resolve(ROOT, rel)) ? statSync(resolve(ROOT, rel)).size : 0) + 'B')
      if (h.expectLiving) check('hero.' + h.id + '.event', snap.living.activeEvents.includes(h.expectLiving), JSON.stringify({ active: snap.living.activeEvents, clock: snap.living.clockText }))
      console.log('HERO', h.id, snap.living.clockText, JSON.stringify(snap.living.activeEvents), 'fx', JSON.stringify(snap.fx && { puffs: snap.fx.visiblePuffs, embers: snap.fx.visibleEmbers, sites: snap.fx.activeSites }), 'npc', snap.npc ? snap.npc.visible : null, 'cloudSea', snap.scenery?.target?.cloudSea)
    }
    for (const x of anchors.heroExtras || []) {
      await page.evaluate(() => { try { window.__openworld.tourExit() } catch { /* */ } })
      if (x.mode === 'tour') {
        await page.evaluate(async (sid) => { await window.__openworld.enterStation(sid) }, x.stationId)
        await page.evaluate((vid) => { try { window.__openworld.tourSetView(vid) } catch { /* */ } }, x.viewId)
      } else {
        await teleport(x.s); await page.waitForTimeout(2200)
        await page.evaluate(([off, pit]) => { const app = window.__openworldApp; const st = window.__openworld.state(); const g = app.zone.guide.atS(st.s); window.__openworld.setView(Math.atan2(g.tx, g.tz) + off, pit) }, [x.yawOffset ?? 0, x.pitch ?? -0.02])
        await page.waitForTimeout(500)
      }
      await page.waitForTimeout(1500)
      await setClock(x.time.hour, x.time.minute); await setWeather(x.weather); await page.waitForTimeout(800)
      const r2 = await shot(x.id + '.png'); screenshots.push(r2)
      const sx = await page.evaluate(() => { const lv = window.__openworld.livingWorld(); const f = window.__openworld.sceneryFx(); return { clock: lv.view.clockText, active: lv.view.activeEvents, cloudSea: f?.target?.cloudSea ?? null, puffs: lv.fx?.visiblePuffs ?? 0, activeSites: lv.fx?.activeSites ?? [] } })
      report.heroExtras = report.heroExtras || []; report.heroExtras.push({ id: x.id, title: x.title, screenshot: r2, ...sx })
      check('extra.' + x.id + '.shot', existsSync(resolve(ROOT, r2)) && statSync(resolve(ROOT, r2)).size > 60000, r2 + ' ' + JSON.stringify(sx))
    }
    const h1 = report.heroShots.find((x) => x.id === 'hero1-dawn-bell')
    const h2 = report.heroShots.find((x) => x.id === 'hero2-hongmen-market')
    const h3 = report.heroShots.find((x) => x.id === 'hero3-stream-bridge')
    const h4 = report.heroShots.find((x) => x.id === 'hero4-cloud-ladder')
    const h5 = report.heroShots.find((x) => x.id === 'hero5-heaven-street')
    const h6 = report.heroShots.find((x) => x.id === 'hero6-summit-sunrise')
    check('hero1.dawnBellState', h1 && h1.snapshot.living.activeEvents.includes('dawnBell') && h1.snapshot.living.incense.intensity >= 0.55 && (h1.snapshot.soundscape?.temple ?? 0) >= 0.5, JSON.stringify(h1 && { active: h1.snapshot.living.activeEvents, incense: h1.snapshot.living.incense.intensity, temple: h1.snapshot.soundscape?.temple }))
    check('hero2.marketNpc', h2 && h2.snapshot.living.market.phase === 'open' && (h2.snapshot.npc?.visible ?? 0) >= 12 && (h2.snapshot.soundscape?.market ?? 0) >= 0.9, JSON.stringify(h2 && { market: h2.snapshot.living.market.phase, npc: h2.snapshot.npc?.visible, marketSound: h2.snapshot.soundscape?.market }))
    check('hero2.streetLife', h2 && h2.snapshot.cityStreetLife && h2.snapshot.cityStreetLife.lanterns.visible > 0 && h2.snapshot.cityStreetLife.banners.visible > 0, JSON.stringify(h2 && h2.snapshot.cityStreetLife && { lanterns: h2.snapshot.cityStreetLife.lanterns.visible, banners: h2.snapshot.cityStreetLife.banners.visible, steam: h2.snapshot.cityStreetLife.steam.visible, activeBays: h2.snapshot.cityStreetLife.activeBays }))
    check('hero3.waterfallMist', h3 && h3.snapshot.living.weather === 'afterrain' && (h3.snapshot.soundscape?.waterfall ?? 0) >= 0.9 && (h3.snapshot.soundscape?.stream ?? 0) >= 0.9 && (h3.snapshot.scenery?.target?.mist ?? 0) > 0, JSON.stringify(h3 && { weather: h3.snapshot.living.weather, waterfall: h3.snapshot.soundscape?.waterfall, stream: h3.snapshot.soundscape?.stream, mist: h3.snapshot.scenery?.target?.mist }))
    check('hero4.cloudSea', h4 && (h4.snapshot.scenery?.target?.cloudSea ?? 0) >= 0.7 && (h4.snapshot.scenery?.target?.altitudeM ?? 0) > 1200, JSON.stringify(h4 && h4.snapshot.scenery?.target && { cloudSea: h4.snapshot.scenery.target.cloudSea, alt: h4.snapshot.scenery.target.altitudeM }))
    check('hero5.tianjie', h5 && (h5.snapshot.scenery?.target?.cloudSea ?? 0) > 0.5 && (h5.snapshot.living.voice?.intensity ?? 0) > 0.3, JSON.stringify(h5 && { cloudSea: h5.snapshot.scenery?.target?.cloudSea, voice: h5.snapshot.living.voice?.intensity, lantern: h5.snapshot.living.lantern?.intensity }))
    check('hero6.sunrise', h6 && h6.snapshot.living.activeEvents.includes('sunrise') && (h6.snapshot.scenery?.target?.cloudSea ?? 0) >= 0.5 && (h6.snapshot.living.sun?.goldenHour ?? 0) >= 0.5, JSON.stringify(h6 && { active: h6.snapshot.living.activeEvents, cloudSea: h6.snapshot.scenery?.target?.cloudSea, golden: h6.snapshot.living.sun?.goldenHour }))

    // ------------------------------------------------------------------ F. incense close-up + A/B + FPS
    await page.evaluate(() => { try { window.__openworld.tourExit() } catch { /* */ } })
    await teleport(40); await setClock(6, 20); await setWeather('clear'); await page.waitForTimeout(900)
    await page.evaluate(() => { const app = window.__openworldApp; const st = window.__openworld.state(); const g = app.zone.guide.atS(st.s); window.__openworld.setView(Math.atan2(g.tx, g.tz), -0.02) })
    await page.waitForTimeout(900)
    const fxNear = await getLiving()
    report.incenseCloseup = { fx: fxNear.fx, living: { clock: fxNear.view.clockText, activeEvents: fxNear.view.activeEvents, incense: fxNear.view.incense } }
    check('incense.closeupVisible', fxNear.fx.visiblePuffs >= 3 && fxNear.fx.visibleEmbers >= 1 && fxNear.fx.activeSites.includes('incense-daimiao'), JSON.stringify({ puffs: fxNear.fx.visiblePuffs, embers: fxNear.fx.visibleEmbers, sites: fxNear.fx.activeSites }))
    await shot('incense-daimiao-closeup.png'); screenshots.push('evidence/pano-w40/shots/incense-daimiao-closeup.png')
    const onShot = await page.screenshot({ path: resolve(SHOTS, 'ab-incense-on.png') }); screenshots.push('evidence/pano-w40/shots/ab-incense-on.png')
    await page.evaluate(() => window.__openworld.livingWorldSetEnabled(false)); await page.waitForTimeout(500)
    const fxOff = await getLiving()
    const offShot = await page.screenshot({ path: resolve(SHOTS, 'ab-incense-off.png') }); screenshots.push('evidence/pano-w40/shots/ab-incense-off.png')
    check('ab.disabledHidesFx', fxOff.enabled === false && fxOff.fx.visiblePuffs === 0 && fxOff.fx.visibleEmbers === 0 && fxOff.hud.visible === false, JSON.stringify({ enabled: fxOff.enabled, puffs: fxOff.fx.visiblePuffs, hud: fxOff.hud.visible }))
    const toRaw = async (buf) => { const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, info } }
    const a = await toRaw(onShot), b = await toRaw(offShot)
    let sum = 0, changed = 0
    for (let i = 0; i < a.data.length; i += a.info.channels) { const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3; sum += d; if (d > 8) changed++ }
    const pixels = Math.floor(a.data.length / a.info.channels)
    const diff = { meanAbs: round(sum / pixels, 3), changedRatio: round(changed / pixels, 4), pixels }
    check('ab.pixelDiff', diff.changedRatio > 0.0005 && diff.meanAbs > 0.05, JSON.stringify(diff))
    report.ab = { diff, onFx: fxNear.fx ? { visiblePuffs: fxNear.fx.visiblePuffs, visibleEmbers: fxNear.fx.visibleEmbers } : null, offFx: { visiblePuffs: fxOff.fx.visiblePuffs, visibleEmbers: fxOff.fx.visibleEmbers } }
    await page.evaluate(() => window.__openworld.livingWorldSetEnabled(true)); await page.waitForTimeout(500)
    const fxBack = await getLiving()
    check('ab.reenable', fxBack.enabled === true && fxBack.fx.visiblePuffs >= 3, JSON.stringify({ puffs: fxBack.fx.visiblePuffs }))

    // FPS: busy street (hero2) — living layer ON vs OFF over 2.5 s windows
    await teleport(1780); await setClock(10, 0); await setWeather('clear'); await page.waitForTimeout(2200)
    const measure = async () => {
      const p0 = await page.evaluate(() => window.__openworld.perf())
      await page.waitForTimeout(2500)
      const p1 = await page.evaluate(() => window.__openworld.perf())
      const dt = p1.elapsedSec - p0.elapsedSec
      const ft = await page.evaluate(() => window.__openworldApp.frameTimes.slice(-300).map((x) => Math.round(x * 100) / 100))
      const sorted = ft.slice().sort((x, y) => x - y)
      const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? null
      return { frames: p1.renderFrames - p0.renderFrames, sec: round(dt, 2), fps: round((p1.renderFrames - p0.renderFrames) / Math.max(0.001, dt), 2), p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) }
    }
    await measure() // warm the street cell / JIT first; discarded
    const livingOn = await getLiving()
    const onRuns = [], offRuns = []
    for (let i = 0; i < 2; i++) {
      onRuns.push(await measure())
      await page.evaluate(() => window.__openworld.livingWorldSetEnabled(false)); await page.waitForTimeout(400)
      offRuns.push(await measure())
      await page.evaluate(() => window.__openworld.livingWorldSetEnabled(true)); await page.waitForTimeout(400)
    }
    const avg = (arr, k) => round(arr.reduce((n, x) => n + (x[k] ?? 0), 0) / arr.length, 2)
    const fpsOn = { fps: avg(onRuns, 'fps'), p50: avg(onRuns, 'p50'), p95: avg(onRuns, 'p95'), runs: onRuns }
    const fpsOff = { fps: avg(offRuns, 'fps'), p50: avg(offRuns, 'p50'), p95: avg(offRuns, 'p95'), runs: offRuns }
    const fpsRatio = fpsOff.fps > 0 ? round(fpsOn.fps / fpsOff.fps, 3) : null
    const cost = { avgTickMs: livingOn.avgTickMs, maxTickMs: livingOn.maxTickMs, tickCount: livingOn.tickCount }
    report.fps = { fpsOn, fpsOff, ratio: fpsRatio, livingTickCost: cost }
    check('fps.livingTickCheap', cost.avgTickMs < 1.5 && cost.maxTickMs < 40, JSON.stringify(cost))
    report.fps.note = 'headless 共享机器帧率噪声大；判据用 living 单帧成本 (avgTickMs) 与 mesh 预算，帧率只作观测记录'
    report.fps.p50Ratio = round(Math.max(fpsOn.p50, fpsOff.p50) / Math.max(0.01, Math.min(fpsOn.p50, fpsOff.p50)), 3)
    check('fps.sampled', fpsOn.fps > 0 && fpsOff.fps > 0, JSON.stringify({ fpsOn: fpsOn.fps, fpsOff: fpsOff.fps, ratio: fpsRatio, p50Ratio: report.fps.p50Ratio }))

    // ------------------------------------------------------------------ G. errors
    const apiErrors = await page.evaluate(() => window.__openworld.errors())
    check('errors.api0', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 4)))
    check('errors.console0', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
    check('errors.page0', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
    check('world.hashStillFrozen', world.contentHash === EXPECTED_WORLD, world.contentHash)
  }
} catch (error) {
  check('e2e.exception', false, String(error && error.stack || error).slice(0, 900))
  report.exception = String(error && error.stack || error).slice(0, 2000)
} finally {
  try { await browser.close() } catch { /* */ }
}

report.pass = checks.length > 0 && checks.every((c) => c.ok)
report.checksPassed = checks.filter((c) => c.ok).length
report.checksTotal = checks.length
report.consoleErrors = consoleErrors.slice(0, 20)
report.pageErrors = pageErrors.slice(0, 20)
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('[w40-e2e]', report.pass ? 'PASS' : 'FAIL', report.checksPassed + '/' + report.checksTotal, '→', OUT)
if (!report.pass) process.exitCode = 1
