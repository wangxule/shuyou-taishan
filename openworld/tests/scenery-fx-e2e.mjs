/**
 * Panorama P2 dynamic scenery FX e2e (task-104) — the REAL app in headless Chrome.
 *
 * Proves, against the shared Vite dev server (default http://127.0.0.1:4180):
 *   A. standard tier default  -> FX OFF (config snapshot disabled, zero scenery-fx meshes);
 *   B. high tier default      -> FX ON (91-mesh high pool), driven by the live timeWeather
 *      tick (applyCount/clock advance), probes animate, config toggles + density rebuild;
 *   C. ?fx=1 on standard      -> forced ON with the 45-mesh standard budget;
 *      ?fx=0 on high          -> forced OFF;
 *      ?zone=stairs&quality=high -> no timeWeather -> sceneryFx() is null (no FX);
 *   D. full mainline + high   -> altitude gate: 0 cloud sea at daimiao (154 m) → afterrain
 *      at shibapan (1228 m) turns on the 2 cloud-deck discs + 14 billows; weather/time
 *      drivers: dawn light shafts + sun glow, noon shafts 0, fog → mist/birds 0, snow →
 *      flurries, night → sun off, autumn wind → faster leaf swirl; on-vs-off screenshot
 *      pixel diff proves the FX are actually rendered; teleport back low hides clouds;
 *   E. zero console/page/API errors; per-tick FX cost in the snapshot is bounded.
 *
 * Usage: node tests/scenery-fx-e2e.mjs
 * Writes evidence/pano-scenery-fx/scenery-fx-e2e.json + shots/*.png (+ contact-sheet.png).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.SCENERY_FX_E2E_OUT || resolve(ROOT, 'evidence', 'pano-scenery-fx', 'scenery-fx-e2e.json')
const SHOT_DIR = process.env.SCENERY_FX_E2E_SHOTS || resolve(ROOT, 'evidence', 'pano-scenery-fx', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const STATIONS = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8')).stations
const SHIBAPAN = STATIONS.find((s) => s.id === 'shibapan')
const HIGH_S = 8103 // 十八盘 shibapan — 1228 m, above the 1080 m cloud-sea gate
const HIGH_ALT_EXPECT = 1228
const SHOTS = []
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue { display: none !important }'

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })

const checks = []
const samples = { stations: { shibapan: { s: SHIBAPAN?.s ?? null, altitudeM: SHIBAPAN?.altitudeM ?? null } }, runs: {}, shots: SHOTS }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : ''))
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const round = (v, n = 3) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : v)

/** Open a fresh isolated context (no localStorage bleed between scenarios). */
async function openApp(urlPath, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  const t0 = Date.now()
  await page.goto(BASE + '/' + urlPath + (urlPath.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  const deadline = Date.now() + 120000
  while (Date.now() < deadline) {
    try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { ready = true; break } } catch { /* navigating */ }
    await page.waitForTimeout(100)
  }
  samples.runs[label] = { url: urlPath, ready, bootMs: Date.now() - t0 }
  return { ctx, page, consoleErrors, pageErrors, ready }
}

async function closeApp(app, label) {
  samples.runs[label] = { ...samples.runs[label], consoleErrors: app.consoleErrors.slice(0, 5), pageErrors: app.pageErrors.slice(0, 5) }
  await app.ctx.close().catch(() => {})
}

const fxOf = (page) => page.evaluate(() => window.__openworld.sceneryFx())
const stateOf = (page) => page.evaluate(() => window.__openworld.state())
const errorsOf = (page) => page.evaluate(() => window.__openworld.errors())
const sceneFxMeshCount = (page) => page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('scenery-fx:')).length)
const gameErrors = (page) => page.evaluate(() => window.__openworld.errors())

async function shot(page, name) {
  const file = resolve(SHOT_DIR, name)
  const buf = await page.screenshot({ path: file })
  SHOTS.push(relative(ROOT, file).replaceAll('\\', '/'))
  return buf
}

const toRaw = async (buf) => {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}
function diffRaw(a, b) {
  let sum = 0
  let changed = 0
  const n = Math.min(a.data.length, b.data.length)
  for (let i = 0; i < n; i += a.channels) {
    const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3
    sum += d
    if (d > 8) changed++
  }
  const px = Math.floor(n / a.channels)
  return { meanAbs: +(sum / px).toFixed(3), changedRatio: +(changed / px).toFixed(4), pixels: px }
}

const waitFx = async (page, pred, timeout = 5000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { const s = await fxOf(page); if (s && pred(s)) return s } catch { /* retry */ }
    await page.waitForTimeout(80)
  }
  return null
}
const gameS = (page) => page.evaluate(() => window.__openworld.gameplay().view.timeWeather)

let failed = false
try {
  // =====================================================================================
  // A. Standard tier default = FX OFF (opt-out: existing standard pixel stats untouched)
  // =====================================================================================
  {
    const app = await openApp('?zone=street&quality=standard', 'A-standard-default')
    check('A.ready', app.ready, 'standard street boot')
    if (app.ready) {
      await app.page.waitForTimeout(400)
      const s = await fxOf(app.page)
      const meshes = await sceneFxMeshCount(app.page)
      const wv = await app.page.evaluate(() => window.__openworld.weatherVisual())
      samples.A = { fx: s && { enabled: s.enabled, active: s.active, quality: s.quality, tier: s.tier, source: s.source, meshCount: s.meshCount, density: s.density }, meshes, weatherVisual: wv && wv.weather }
      check('A.defaultOffSnapshot', !!s && s.enabled === false && s.active === false && s.meshCount === 0 && s.visibleMeshCount === 0 && s.target === null, JSON.stringify(s && { enabled: s.enabled, active: s.active, meshCount: s.meshCount, target: s.target }))
      check('A.defaultOffConfig', s && s.quality === 'standard' && s.tier === 'standard' && s.source === 'default' && s.density === 1, JSON.stringify(s && { quality: s.quality, tier: s.tier, source: s.source }))
      check('A.noFxMeshesInScene', meshes === 0, 'scenery-fx meshes=' + meshes)
      check('A.weatherVisualStillWired', !!wv && wv.weather === 'clear', wv && wv.weather)
      check('A.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...(await gameErrors(app.page)).slice(0, 2)]))
    }
    await closeApp(app, 'A-standard-default')
  }

  // =====================================================================================
  // B. High tier default = FX ON; live timeWeather tick drives it; config toggles work
  // =====================================================================================
  {
    const app = await openApp('?zone=street&quality=high', 'B-high-street')
    const page = app.page
    check('B.ready', app.ready, 'high street boot')
    if (app.ready) {
      await page.waitForTimeout(500)
      const q = await page.evaluate(() => window.__openworld.quality())
      const st0 = await stateOf(page)
      const s0 = await fxOf(page)
      samples.B = {
        quality: { tier: q.tier, backend: q.backend },
        initial: s0 && { enabled: s0.enabled, active: s0.active, quality: s0.quality, tier: s0.tier, density: s0.density, source: s0.source, meshCount: s0.meshCount, vertexCount: s0.vertexCount, visibleMeshCount: s0.visibleMeshCount, materialCount: s0.materialCount, textureCount: s0.textureCount, altitudeM: s0.altitudeM, target: s0.target && { weather: s0.target.weather, clockText: s0.target.clockText, altitudeBand: s0.target.altitudeBand, cloudSea: s0.target.cloudSea, mist: s0.target.mist, sunGlow: s0.target.sunGlow, lightShafts: s0.target.lightShafts, birds: s0.target.birds, leaves: s0.target.leaves, snow: s0.target.snow, wind: s0.target.wind }, groups: Object.fromEntries(Object.entries(s0.groups).map(([k, g]) => [k, { visible: g.visible, meshes: g.meshes, budget: g.budget }])) },
      }
      check('B.highDefaultOn', !!s0 && s0.enabled === true && s0.active === true && s0.quality === 'high' && s0.tier === q.tier && s0.source === 'default' && s0.density === 1, JSON.stringify(s0 && { enabled: s0.enabled, active: s0.active, quality: s0.quality, tier: s0.tier, source: s0.source }))
      check('B.highBudget91', s0 && s0.meshCount === 91 && s0.vertexCount === 808 && s0.materialCount === 9 && s0.textureCount === 9, JSON.stringify(s0 && { meshCount: s0.meshCount, vertexCount: s0.vertexCount, materialCount: s0.materialCount, textureCount: s0.textureCount }))
      check('B.budgetGroups', s0 && s0.groups.cloudDeck.budget === 2 && s0.groups.cloudPuffs.budget === 14 && s0.groups.mist.budget === 10 && s0.groups.sunGlow.budget === 1 && s0.groups.lightShafts.budget === 8 && s0.groups.birds.budget === 12 && s0.groups.leaves.budget === 20 && s0.groups.snowflakes.budget === 24, JSON.stringify(s0 && Object.fromEntries(Object.entries(s0.groups).map(([k, g]) => [k, g.budget]))))
      check('B.lowAltitudeNoCloudSea', s0 && Math.abs(s0.altitudeM - st0.y) < 1.5 && s0.target.altitudeBand === 0 && s0.target.cloudSea === 0 && s0.groups.cloudDeck.visible === 0 && s0.groups.cloudPuffs.visible === 0, JSON.stringify(s0 && { altitudeM: s0.altitudeM, stateY: round(st0.y, 2), band: s0.target.altitudeBand, cloudSea: s0.target.cloudSea }))
      check('B.lowAltAmbientVisible', s0 && s0.groups.sunGlow.visible === 1 && s0.groups.lightShafts.visible === 8 && s0.groups.birds.visible === 12 && s0.groups.leaves.visible === 20 && s0.groups.snowflakes.visible === 0, JSON.stringify(s0 && Object.fromEntries(Object.entries(s0.groups).map(([k, g]) => [k, g.visible]))))
      check('B.targetDrivenByTimeWeather', s0 && s0.target.weather === 'clear' && s0.target.sunGlow > 0.9 && s0.target.lightShafts > 0.3 && s0.target.birds > 0.5 && s0.target.leaves > 0.2 && s0.target.snow === 0, JSON.stringify(s0 && { glow: s0.target.sunGlow, shafts: s0.target.lightShafts, birds: s0.target.birds, leaves: s0.target.leaves }))
      // The FX tick runs every rendered frame: tickCount/timeSec grow and probes move.
      const t0 = await fxOf(page)
      await page.waitForTimeout(500)
      const t1 = await fxOf(page)
      const birdMoved = t0.probes.birds && t1.probes.birds ? Math.hypot(t1.probes.birds[0] - t0.probes.birds[0], t1.probes.birds[1] - t0.probes.birds[1], t1.probes.birds[2] - t0.probes.birds[2]) : 0
      const leafMoved = t0.probes.leaves && t1.probes.leaves ? Math.hypot(t1.probes.leaves[0] - t0.probes.leaves[0], t1.probes.leaves[2] - t0.probes.leaves[2]) : 0
      check('B.tickAnimated', t1.tickCount > t0.tickCount && t1.timeSec > t0.timeSec && birdMoved > 0.001 && leafMoved > 0.001, JSON.stringify({ tick0: t0.tickCount, tick1: t1.tickCount, time0: t0.timeSec, time1: t1.timeSec, birdMoved: round(birdMoved, 3), leafMoved: round(leafMoved, 3) }))
      check('B.tickCostBounded', t1.avgTickMs >= 0 && t1.avgTickMs < 2 && t1.maxTickMs < 50, JSON.stringify({ avg: t1.avgTickMs, max: t1.maxTickMs }))

      // timeWeather only advances while playing: start the app, then watch applyCount/clock move.
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(250)
      const c0 = await fxOf(page)
      const tw0 = await gameS(page)
      await page.waitForTimeout(1300)
      const c1 = await fxOf(page)
      const tw1 = await gameS(page)
      check('B.timeWeatherTickDrivesFx', c1.applyCount > c0.applyCount && (c1.target.clockText !== c0.target.clockText || c1.target.sunAzimuthDeg !== c0.target.sunAzimuthDeg) && tw1.clockText !== tw0.clockText, JSON.stringify({ apply0: c0.applyCount, apply1: c1.applyCount, clock0: c0.target.clockText, clock1: c1.target.clockText, sunAz0: c0.target.sunAzimuthDeg, sunAz1: c1.target.sunAzimuthDeg }))
      check('B.fxSnapshotMatchesTimeWeather', c1.target.weather === tw1.weather && c1.target.clockText === tw1.clockText, c1.target.weather + ' @ ' + c1.target.clockText + ' vs hud ' + tw1.weather + ' @ ' + tw1.clockText)

      // --- config: disable → pool disposed, weather visual alive; enable → rebuilt; density rebuilds
      const off = await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(400)
      const offMeshes = await sceneFxMeshCount(page)
      const wvBefore = await page.evaluate(() => window.__openworld.weatherVisual()?.applyCount ?? 0)
      await page.waitForTimeout(500)
      const wvAfter = await page.evaluate(() => window.__openworld.weatherVisual()?.applyCount ?? 0)
      check('B.disableDisposesPool', !!off && off.enabled === false && off.active === false && off.meshCount === 0 && off.target === null && offMeshes === 0, JSON.stringify(off && { enabled: off.enabled, active: off.active, meshCount: off.meshCount }))
      check('B.weatherVisualUnaffectedByDisable', wvAfter > wvBefore, wvBefore + ' -> ' + wvAfter)

      const on = await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: true }))
      await page.waitForTimeout(400)
      check('B.reenableRebuilds', !!on && on.enabled === true && on.active === true && on.meshCount === 91 && on.target && (await sceneFxMeshCount(page)) === 91, JSON.stringify(on && { enabled: on.enabled, active: on.active, meshCount: on.meshCount }))

      const half = await page.evaluate(() => window.__openworld.sceneryFxSet({ density: 0.5 }))
      check('B.densityRebuild', !!half && half.enabled === true && half.density === 0.5 && half.meshCount === 46 && half.meshCount < 91 && half.groups.cloudPuffs.meshes === 7 && half.source === 'api', JSON.stringify(half && { density: half.density, meshCount: half.meshCount, cloudPuffs: half.groups.cloudPuffs.meshes, source: half.source }))
      const full = await page.evaluate(() => window.__openworld.sceneryFxSet({ density: 1 }))
      check('B.densityRestore', !!full && full.meshCount === 91 && full.density === 1 && full.groups.cloudPuffs.meshes === 14, JSON.stringify(full && { meshCount: full.meshCount, density: full.density }))

      await page.evaluate(() => window.__openworld.startForTest())
      await page.evaluate(() => window.__openworld.setView(Math.PI, 0))
      await page.addStyleTag({ content: HIDE_HUD_CSS })
      await page.waitForTimeout(400)
      await shot(page, '01-street-high-0800.png')
      check('B.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...(await gameErrors(page)).slice(0, 2)]))
    }
    await closeApp(app, 'B-high-street')
  }

  // =====================================================================================
  // C. Query overrides: ?fx=1 on standard (45 budget), ?fx=0 on high (off), stairs high → null
  // =====================================================================================
  {
    const app = await openApp('?zone=street&quality=standard&fx=1', 'C-standard-fx1')
    check('C.fx1Ready', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(400)
      const s = await fxOf(app.page)
      const q = await app.page.evaluate(() => window.__openworld.quality())
      samples.C = s && { enabled: s.enabled, active: s.active, quality: s.quality, tier: s.tier, density: s.density, source: s.source, meshCount: s.meshCount, vertexCount: s.vertexCount }
      check('C.standardForcedOn', !!s && s.enabled === true && s.active === true && s.quality === 'standard' && s.tier === 'standard' && s.source === 'query', JSON.stringify(s && { enabled: s.enabled, active: s.active, quality: s.quality, tier: s.tier, source: s.source }))
      check('C.standardBudget45', s && s.meshCount === 45 && s.groups.cloudPuffs.meshes === 6 && s.groups.birds.meshes === 6 && s.groups.leaves.meshes === 10 && s.groups.snowflakes.meshes === 12, JSON.stringify(s && { meshCount: s.meshCount, cloudPuffs: s.groups.cloudPuffs.meshes, birds: s.groups.birds.meshes, leaves: s.groups.leaves.meshes, snow: s.groups.snowflakes.meshes }))
      check('C.standardTierReported', q.tier === 'standard', q.tier + '/' + q.backend)
      check('C.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2)]))
    }
    await closeApp(app, 'C-standard-fx1')
  }
  {
    const app = await openApp('?zone=street&quality=high&fx=0', 'C-high-fx0')
    check('C.fx0Ready', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(300)
      const s = await fxOf(app.page)
      const meshes = await sceneFxMeshCount(app.page)
      check('C.highForcedOff', !!s && s.enabled === false && s.active === false && s.source === 'query' && s.meshCount === 0 && meshes === 0, JSON.stringify(s && { enabled: s.enabled, active: s.active, source: s.source, meshCount: s.meshCount }))
    }
    await closeApp(app, 'C-high-fx0')
  }
  {
    const app = await openApp('?zone=stairs&quality=high', 'C-stairs-nul')
    check('C.stairsReady', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(300)
      const out = await app.page.evaluate(() => ({ fx: window.__openworld.sceneryFx(), meshes: window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('scenery-fx:')).length, gameplay: !!window.__openworld.gameplay() }))
      check('C.noTimeWeatherNoFx', out.fx === null && out.meshes === 0 && out.gameplay === false, JSON.stringify(out))
    }
    await closeApp(app, 'C-stairs-nul')
  }

  // =====================================================================================
  // D. Full mainline + high: altitude / weather / time / wind drivers + rendered pixel proof
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=high', 'D-mainline-high')
    const page = app.page
    check('D.ready', app.ready, 'full mainline high boot')
    if (app.ready) {
      await page.evaluate(() => window.__openworld.startForTest())
      await page.addStyleTag({ content: HIDE_HUD_CSS })
      await page.waitForTimeout(400)

      const init = await fxOf(page)
      check('D.mainlineFxAOn', !!init && init.enabled === true && init.active === true && init.meshCount === 91, JSON.stringify(init && { enabled: init.enabled, active: init.active, meshCount: init.meshCount }))
      check('D.mainlineStartsLow', init && init.altitudeM < 200 && init.target.altitudeBand === 0 && init.target.cloudSea === 0, init && JSON.stringify({ alt: init.altitudeM, band: init.target.altitudeBand, cloudSea: init.target.cloudSea }))

      // afterrain at noon: low altitude still has no cloud sea
      await page.evaluate(() => { window.__openworld.gameplaySetWeather('afterrain'); window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }) })
      await page.waitForTimeout(400)
      const lowAfterrain = await fxOf(page)
      check('D.afterrainLowStillNoCloud', lowAfterrain && lowAfterrain.target.weather === 'afterrain' && lowAfterrain.target.cloudSea === 0 && lowAfterrain.groups.cloudDeck.visible === 0, JSON.stringify({ weather: lowAfterrain.target.weather, cloudSea: lowAfterrain.target.cloudSea }))

      // climb to shibapan (s=8103, ~1228 m) — the altitude gate opens the cloud sea.
      const stBefore = await stateOf(page)
      const yawUpslope = stBefore.yaw
      await page.evaluate((s) => window.__openworld.teleportAtS(s), HIGH_S)
      const climbed = await waitFx(page, (s) => s.altitudeM > 1150 && s.target.cloudSea > 0.4, 8000)
      await page.waitForTimeout(900)
      const high = await fxOf(page)
      const stHigh = await stateOf(page)
      samples.D_high = high && { altitudeM: high.altitudeM, stateY: round(stHigh.y, 2), s: round(stHigh.s, 1), target: high.target && { weather: high.target.weather, clockText: high.target.clockText, altitudeBand: high.target.altitudeBand, cloudSea: high.target.cloudSea, mist: high.target.mist, sunGlow: high.target.sunGlow, lightShafts: high.target.lightShafts, birds: high.target.birds, leaves: high.target.leaves, snow: high.target.snow }, groups: Object.fromEntries(Object.entries(high.groups).map(([k, g]) => [k, g.visible])), probes: high.probes }
      check('D.altitudeOpensCloudSea', !!climbed && !!high && Math.abs(high.altitudeM - stHigh.y) < 2 && high.target.altitudeBand > 0.6 && high.target.cloudSea > 0.4, JSON.stringify(high && { alt: high.altitudeM, stateY: round(stHigh.y, 2), band: high.target.altitudeBand, cloudSea: high.target.cloudSea }))
      check('D.cloudSeaMeshesOn', high && high.groups.cloudDeck.visible === 2 && high.groups.cloudPuffs.visible === 14, JSON.stringify(high && { deck: high.groups.cloudDeck.visible, puffs: high.groups.cloudPuffs.visible }))
      check('D.cloudDeckAtAltitude', high && high.probes.cloudDeck && Math.abs(high.probes.cloudDeck[1] - 1130) < 0.01 && high.probes.cloudPuffs && high.probes.cloudPuffs[1] > 1130 && high.probes.cloudPuffs[1] < 1230, JSON.stringify(high && { deckProbe: high.probes.cloudDeck, puffProbe: high.probes.cloudPuffs }))
      check('D.altitudeMAtomic', Math.abs((high.altitudeM) - (SHIBAPAN?.altitudeM ?? HIGH_ALT_EXPECT)) < 30, 'altitude ' + Math.round(high.altitudeM) + ' vs station ' + SHIBAPAN?.altitudeM)

      // --- downslope shot: FX ON vs FX OFF pixel proof --------------------------------
      await page.evaluate((y) => window.__openworld.setView(y, -0.12), yawUpslope + Math.PI)
      await page.waitForTimeout(700)
      const onBuf = await shot(page, '02-cloudsea-afterrain-noon-on.png')
      const onRaw = await toRaw(onBuf)
      const beforeDisable = await fxOf(page)
      const disabledSnap = await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(600)
      const offBuf = await shot(page, '02-cloudsea-afterrain-noon-fxoff.png')
      const offRaw = await toRaw(offBuf)
      const diff = diffRaw(onRaw, offRaw)
      const meshCountOff = await sceneFxMeshCount(page)
      samples.D_pixelProof = { view: { yaw: round(yawUpslope + Math.PI, 3), pitch: -0.12 }, diff, meshCountOff, disabled: disabledSnap && { enabled: disabledSnap.enabled, active: disabledSnap.active, meshCount: disabledSnap.meshCount } }
      check('D.fxOffDisposesAndHides', disabledSnap && disabledSnap.enabled === false && disabledSnap.active === false && disabledSnap.meshCount === 0 && meshCountOff === 0, JSON.stringify(disabledSnap && { enabled: disabledSnap.enabled, active: disabledSnap.active, meshCount: disabledSnap.meshCount }))
      check('D.renderedFxPixelDiff', diff.meanAbs > 1.5 && diff.changedRatio > 0.02, JSON.stringify(diff))

      // restore: same timeWeather view is re-applied on re-enable, cloud sea returns
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: true }))
      await page.waitForTimeout(600)
      const restored = await fxOf(page)
      check('D.reenableRestoresCloudSeaAtAltitude', !!restored && restored.active === true && restored.altitudeM > 1150 && restored.target.cloudSea > 0.4 && restored.groups.cloudDeck.visible === 2 && restored.groups.cloudPuffs.visible === 14, JSON.stringify(restored && { alt: restored.altitudeM, cloudSea: restored.target.cloudSea, deck: restored.groups.cloudDeck.visible }))
      check('D.reenableMatchesBefore', restored && beforeDisable && restored.target.weather === beforeDisable.target.weather, JSON.stringify({ before: beforeDisable && beforeDisable.target.weather, after: restored && restored.target.weather }))

      // --- dawn light shafts + sun glow (clear, 07:00) --------------------------------
      await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ hour: 7, minute: 0 }) })
      await page.waitForTimeout(500)
      const dawn = await fxOf(page)
      const az = dawn.target.sunAzimuthDeg
      await page.evaluate((a) => window.__openworld.setView(a * Math.PI / 180, 0.02), az)
      await page.waitForTimeout(650)
      await shot(page, '03-dawn-light-shafts.png')
      const dawn2 = await fxOf(page)
      const cam = await stateOf(page)
      const sunDirX = Math.sin(az * Math.PI / 180)
      const sunDirZ = Math.cos(az * Math.PI / 180)
      const sg = dawn2.probes.sunGlow
      const sunDot = sg ? ((sg[0] - cam.x) * sunDirX + (sg[2] - cam.z) * sunDirZ) / Math.hypot(sg[0] - cam.x, sg[2] - cam.z) : 0
      samples.D_dawn = { target: { sunEl: dawn2.target.sunElevationDeg, sunAz: az, lightShafts: dawn2.target.lightShafts, sunGlow: dawn2.target.sunGlow, birds: dawn2.target.birds }, groups: Object.fromEntries(Object.entries(dawn2.groups).map(([k, g]) => [k, g.visible])), sunDot: round(sunDot, 4), sunGlowProbe: sg }
      check('D.dawnLowSunShafts', dawn2.target.lightShafts > 0.4 && dawn2.target.sunGlow > 0.4 && dawn2.target.sunElevationDeg > -2 && dawn2.target.sunElevationDeg < 8, JSON.stringify({ el: dawn2.target.sunElevationDeg, shafts: dawn2.target.lightShafts, glow: dawn2.target.sunGlow }))
      check('D.dawnShaftsVisible', dawn2.groups.lightShafts.visible === 8 && dawn2.groups.sunGlow.visible === 1 && dawn2.target.birds > 0.5, JSON.stringify({ shafts: dawn2.groups.lightShafts.visible, glow: dawn2.groups.sunGlow.visible, birds: dawn2.target.birds }))
      check('D.sunGlowAtSunAzimuth', sunDot > 0.95 && sg[1] > cam.y, 'dot=' + round(sunDot, 4) + ' probeY=' + round(sg[1], 1) + ' camY=' + round(cam.y, 1))

      // --- noon: shafts are zero (sun high) and glow stays ----------------------------
      await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }))
      await page.waitForTimeout(400)
      const noon = await fxOf(page)
      samples.D_noon = noon && { sunEl: noon.target.sunElevationDeg, lightShafts: noon.target.lightShafts, sunGlow: noon.target.sunGlow, groups: Object.fromEntries(Object.entries(noon.groups).map(([k, g]) => [k, g.visible])) }
      check('D.noonShaftsOffGlowOn', noon.target.lightShafts === 0 && noon.groups.lightShafts.visible === 0 && noon.target.sunGlow > 0.9 && noon.groups.sunGlow.visible === 1, JSON.stringify({ shafts: noon.target.lightShafts, glow: noon.target.sunGlow }))

      // --- fog: mist up, birds 0, cloud sea diminished ---------------------------------
      await page.evaluate(() => window.__openworld.gameplaySetWeather('fog'))
      await page.waitForTimeout(500)
      const fog = await fxOf(page)
      await page.evaluate((y) => window.__openworld.setView(y, -0.12), yawUpslope + Math.PI)
      await page.waitForTimeout(500)
      await shot(page, '04-fog-mist.png')
      samples.D_fog = fog && { mist: fog.target.mist, cloudSea: fog.target.cloudSea, birds: fog.target.birds, sunGlow: fog.target.sunGlow, groups: Object.fromEntries(Object.entries(fog.groups).map(([k, g]) => [k, g.visible])) }
      check('D.fogRaisesMistKillsBirds', fog.target.mist > 0.45 && fog.groups.mist.visible === 10 && fog.target.birds === 0 && fog.groups.birds.visible === 0, JSON.stringify({ mist: fog.target.mist, mistVisible: fog.groups.mist.visible, birds: fog.target.birds }))
      check('D.fogDimsCloudSeaSun', fog.target.cloudSea < 0.5 && fog.target.sunGlow < 0.3 && fog.groups.cloudDeck.visible === 2, JSON.stringify({ cloudSea: fog.target.cloudSea, glow: fog.target.sunGlow }))

      // --- snow: flurries on, birds off ------------------------------------------------
      await page.evaluate(() => window.__openworld.gameplaySetWeather('snow'))
      await page.waitForTimeout(500)
      const snow = await fxOf(page)
      await shot(page, '05-snow-flurries.png')
      samples.D_snow = snow && { snow: snow.target.snow, birds: snow.target.birds, groups: Object.fromEntries(Object.entries(snow.groups).map(([k, g]) => [k, g.visible])) }
      check('D.snowFlurriesOn', snow.target.snow > 0.5 && snow.groups.snowflakes.visible === 24 && snow.groups.birds.visible === 0 && snow.groups.snowflakes.visible === snow.groups.snowflakes.meshes, JSON.stringify({ snow: snow.target.snow, visible: snow.groups.snowflakes.visible }))

      // --- night: sun-dependent groups off ---------------------------------------------
      await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ hour: 23, minute: 0 }) })
      await page.waitForTimeout(500)
      const night = await fxOf(page)
      await shot(page, '06-clear-night.png')
      samples.D_night = night && { daylight: night.target.daylight, sunGlow: night.target.sunGlow, lightShafts: night.target.lightShafts, birds: night.target.birds, snow: night.target.snow, cloudSea: night.target.cloudSea, groups: Object.fromEntries(Object.entries(night.groups).map(([k, g]) => [k, g.visible])) }
      check('D.nightSunAndBirdsOff', night.target.daylight < 0.01 && night.target.sunGlow === 0 && night.target.lightShafts === 0 && night.groups.sunGlow.visible === 0 && night.groups.lightShafts.visible === 0 && night.target.birds === 0 && night.target.snow === 0, JSON.stringify({ daylight: night.target.daylight, glow: night.target.sunGlow, birds: night.target.birds, shafts: night.target.lightShafts }))
      check('D.nightCloudSeaFaint', night.target.cloudSea > 0 && night.target.cloudSea < 0.12, 'cloudSea=' + night.target.cloudSea)

      // --- wind: autumn clear vs rain leaf swirl rate (motion.leafSwirl per second) -----
      await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ day: 60, hour: 12, minute: 0 }) })
      await page.waitForTimeout(500)
      const swirlOf = (page) => page.evaluate(() => {
        const s = window.__openworld.sceneryFx()
        if (s && s.motion && typeof s.motion.leafSwirl === 'number') return s.motion.leafSwirl
        const fx = window.__openworldApp && window.__openworldApp.sceneryFx
        return fx && typeof fx.leafSwirl === 'number' ? fx.leafSwirl : null
      })
      const w0 = await fxOf(page)
      const sw0 = await swirlOf(page)
      await page.waitForTimeout(650)
      const w1 = await fxOf(page)
      const sw1 = await swirlOf(page)
      const clearRate = (sw1 - sw0) / Math.max(1e-6, w1.timeSec - w0.timeSec)
      await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
      await page.waitForTimeout(500)
      const r0 = await fxOf(page)
      const sr0 = await swirlOf(page)
      await page.waitForTimeout(650)
      const r1 = await fxOf(page)
      const sr1 = await swirlOf(page)
      const rainRate = (sr1 - sr0) / Math.max(1e-6, r1.timeSec - r0.timeSec)
      samples.D_wind = { season: w1.target.season, clearWind: w1.target.wind, clearWindSpeed: w1.target.windSpeedMps, rainWind: r1.target.wind, rainWindSpeed: r1.target.windSpeedMps, clearRate: round(clearRate, 4), rainRate: round(rainRate, 4), clearLeaves: w1.target.leaves, rainLeaves: r1.target.leaves }
      check('D.autumnLeavesActive', w1.target.season === 'autumn' && w1.target.leaves > 0.4 && w1.groups.leaves.visible === 20, JSON.stringify({ season: w1.target.season, leaves: w1.target.leaves }))
      check('D.windDrivesLeafSwirl', rainRate > clearRate * 1.3 && r1.target.windSpeedMps > w1.target.windSpeedMps, JSON.stringify(samples.D_wind))
      check('D.rainWindVisibleLeaves', r1.groups.leaves.visible === 20 && r1.target.leaves > 0.4, JSON.stringify({ leaves: r1.target.leaves }))

      // --- back down to daimiao: cloud sea closes again --------------------------------
      await page.evaluate(() => { window.__openworld.gameplaySetWeather('afterrain'); window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }) })
      await page.evaluate(() => window.__openworld.teleportAtS(0))
      const backLow = await waitFx(page, (s) => s.altitudeM < 200 && s.target.altitudeBand === 0, 8000)
      await page.waitForTimeout(400)
      const low2 = await fxOf(page)
      samples.D_backLow = low2 && { altitudeM: low2.altitudeM, cloudSea: low2.target.cloudSea, deck: low2.groups.cloudDeck.visible, puffs: low2.groups.cloudPuffs.visible }
      check('D.descendClosesCloudSea', !!backLow && low2.target.cloudSea === 0 && low2.groups.cloudDeck.visible === 0 && low2.groups.cloudPuffs.visible === 0, JSON.stringify(samples.D_backLow))

      // --- errors budget ---------------------------------------------------------------
      const apiErrors = await errorsOf(page)
      check('D.errorsConsole', app.consoleErrors.length === 0, JSON.stringify(app.consoleErrors.slice(0, 4)))
      check('D.errorsPage', app.pageErrors.length === 0, JSON.stringify(app.pageErrors.slice(0, 4)))
      check('D.errorsApi', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 4)))
    }
    await closeApp(app, 'D-mainline-high')
  }

  // =====================================================================================
  // E. Contact sheet for human review (sharp)
  // =====================================================================================
  try {
    const names = ['02-cloudsea-afterrain-noon-on.png', '02-cloudsea-afterrain-noon-fxoff.png', '03-dawn-light-shafts.png', '04-fog-mist.png', '05-snow-flurries.png', '06-clear-night.png']
    const W = 640
    const H = 400
    const cells = []
    for (let i = 0; i < names.length; i++) {
      const buf = await sharp(resolve(SHOT_DIR, names[i])).resize(W, H).png().toBuffer()
      cells.push({ input: buf, left: (i % 2) * W, top: Math.floor(i / 2) * H })
    }
    const sheet = resolve(SHOT_DIR, '..', 'contact-sheet.png')
    await sharp({ create: { width: 2 * W, height: 3 * H, channels: 3, background: '#101418' } }).composite(cells).png().toFile(sheet)
    SHOTS.push(relative(ROOT, sheet).replaceAll('\\', '/'))
    samples.contactSheet = relative(ROOT, sheet).replaceAll('\\', '/')
  } catch (error) {
    console.log('contact sheet skipped:', String(error).slice(0, 200))
  }

  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('SCENERY-FX-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nSCENERY-FX-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks → ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
