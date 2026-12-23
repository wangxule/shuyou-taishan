/**
 * W18 / task-127 — 关帝庙→红门 原街景回主线 + 自然动态 roadside life e2e (REAL app, headless Chrome).
 *
 * Sections:
 *   A. full mainline high boot: street-c-mainline installed (3 chunks + wide ground), life layer attached, no errors
 *   B. teleport sweep 1685→1920: window/visible tris/load state; before-vs-after pixel diffs (evidence/pano-w18/before)
 *   C. simulate() walks 1680→1890 and back: reached, 0 falls, 0 ungrounded, not stuck
 *   D. lateral collision at bay wall / stall: blocked ~±5.07 / ±3.13, grounded, no slipping through
 *   E. dynamic life: 08:00 open/closed + steam, 02:00 night (open count drops, steam 0), 13:00 restore;
 *      banner vertices move, lantern sprite sways, clear→rain wind 0.2→0.45 & wetness; setEnabled(false/true)
 *   F. man18 stairs: afterrain wetness → glints visible, weatherVisual wet granite materials, ancientPines wind snapshots
 *   G. W4 cityStreet still works (life active on city-street), ?streetC=0 opt-out
 *
 * Usage: node tests/pano-w18-roadside-e2e.mjs
 * Writes evidence/pano-w18/pano-w18-e2e.json + evidence/pano-w18/shots/*.png + contact-sheet.png
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const EV = resolve(ROOT, 'evidence/pano-w18')
const OUT = process.env.PANO_W18_E2E_OUT || resolve(EV, 'pano-w18-e2e.json')
const SHOT_DIR = process.env.PANO_W18_E2E_SHOTS || resolve(EV, 'shots')
const BEFORE_DIR = resolve(EV, 'before')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const manifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/street-c-mainline/manifest.json'), 'utf8'))
const cityManifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/city-street/manifest.json'), 'utf8'))
const anchors = JSON.parse(readFileSync(resolve(ROOT, 'public/data/roadside-life/anchors.json'), 'utf8'))
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #audio-guide-fab, #audio-guide-subtitle, #audio-guide-layer, #entry-vista-overlay, #entry-vista, .entry-vista-overlay, .tour-overlay, #tour-overlay, #resume-tip { display: none !important }'
const expectedWindow = (s) => manifest.chunks.filter((c) => s >= c.fromS - manifest.streaming.lookBehindM && s <= c.toS + manifest.streaming.lookAheadM).map((c) => c.id)
const sumTris = (ids) => manifest.chunks.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.triangles, 0)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const round = (v, n = 2) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : v)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = []
const samples = { manifest: { range: manifest.range, streetRange: manifest.streetRange, counts: manifest.counts, chunks: manifest.chunks.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, triangles: c.triangles, colliderProxies: c.colliderProxies })) }, stops: [], shots: [], diffs: {} }
const allConsoleErrors = [], allPageErrors = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : '')) }

async function openApp(urlPath, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const consoleErrors = [], pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  const t0 = Date.now()
  await page.goto(BASE + '/' + urlPath + (urlPath.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) { try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { ready = true; break } } catch { /* navigating */ } await page.waitForTimeout(150) }
  samples.runs = samples.runs || {}; samples.runs[label] = { url: urlPath, ready, bootMs: Date.now() - t0 }
  allConsoleErrors.push(...consoleErrors.map((e) => label + ': ' + e)); allPageErrors.push(...pageErrors.map((e) => label + ': ' + e))
  if (ready) { try { await page.waitForFunction(() => typeof window.__openworld?.streetCMainline === 'function', null, { timeout: 15000 }) } catch { /* ignore */ } await page.addStyleTag({ content: HIDE_HUD_CSS }) }
  return { ctx, page, consoleErrors, pageErrors, ready, label }
}
async function closeApp(app) { samples.runs[app.label] = { ...samples.runs[app.label], consoleErrors: app.consoleErrors.slice(0, 5), pageErrors: app.pageErrors.slice(0, 5) }; await app.ctx.close().catch(() => {}) }
const stateOf = (page) => page.evaluate(() => window.__openworld.state())
const snapOf = (page) => page.evaluate(() => window.__openworld.cityStreet())
const snapCOf = (page) => page.evaluate(() => window.__openworld.streetCMainline())
const errorsOf = (page) => page.evaluate(() => window.__openworld.errors())
async function shot(page, name) { const file = resolve(SHOT_DIR, name); await page.screenshot({ path: file }); samples.shots.push(relative(ROOT, file).replaceAll('\\', '/')); return file }
async function waitFor(fn, timeout = 20000, step = 120) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await fn()) return true } catch { /* retry */ } await sleep(step) } return false }

async function waitStreetCLoaded(page, s, timeout = 40000) {
  const exp = expectedWindow(s), tri = sumTris(exp)
  const t0 = Date.now(); let last = null
  while (Date.now() - t0 < timeout) {
    try { last = await snapCOf(page); if (last && Math.abs(last.lastS - s) < 3.2 && last.activeChunks.join(',') === exp.join(',') && exp.every((id) => last.loadedChunks.includes(id)) && last.visibleTriangles === tri) return last } catch { /* HMR navigation */ }
    await page.waitForTimeout(150)
  }
  return last
}
async function waitCityLoaded(page, s, timeout = 30000) {
  const exp = cityManifest.chunks.filter((c) => s >= c.fromS - cityManifest.streaming.lookBehindM && s <= c.toS + cityManifest.streaming.lookAheadM).map((c) => c.id)
  const t0 = Date.now(); let last = null
  while (Date.now() - t0 < timeout) { try { last = await snapOf(page); if (last && Math.abs(last.lastS - s) < 3.2 && exp.every((id) => last.loadedChunks.includes(id)) && last.activeChunks.join(',') === exp.join(',')) return last } catch { /* retry */ } await page.waitForTimeout(150) }
  return last
}
async function rawOf(file) { const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height, channels: info.channels } }
function diffRaw(a, b) { let sum = 0, changed = 0; const n = Math.min(a.data.length, b.data.length); for (let i = 0; i < n; i += a.channels) { const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3; sum += d; if (d > 8) changed++ } const px = Math.floor(n / a.channels); return { meanAbs: +(sum / px).toFixed(3), changedRatio: +(changed / px).toFixed(4), pixels: px } }

let failed = false
try {
  // ============================================================================================
  // A. boot
  // ============================================================================================
  const app = await openApp('?zone=full&mainline=1&quality=high', 'A-full-mainline-high')
  const page = app.page
  check('A.ready', app.ready, 'boot ' + (samples.runs['A-full-mainline-high']?.bootMs) + ' ms')
  if (app.ready) {
    await page.waitForTimeout(900)
    const s0 = await snapCOf(page); const c0 = await snapOf(page)
    const e0 = await page.evaluate(() => window.__openworld.streetCMainlineError?.() ?? null)
    samples.A = { streetC: s0 && { enabled: s0.enabled, chunkCount: s0.chunkCount, range: s0.range, lastS: s0.lastS, activeChunks: s0.activeChunks, loadedChunks: s0.loadedChunks, ground: s0.ground, errors: s0.errors }, cityLife: c0?.life && { enabled: c0.life.enabled, activeBays: c0.life.activeBays, errors: c0.life.errors }, streetCError: e0, cityLifeError: c0?.lifeError, errors: await errorsOf(page) }
    check('A.streetCInstalled', !!s0 && s0.enabled === true && s0.chunkCount === 3 && s0.range.fromS === 1677.705 && s0.range.toS === 1891.607, JSON.stringify(s0 && { enabled: s0.enabled, chunks: s0.chunkCount, range: s0.range }))
    check('A.streetCGround', !!s0 && s0.ground.loaded === true && s0.ground.rows === 224 && s0.ground.lats === 11 && s0.ground.fromS === 1673 && s0.ground.toS === 1896, JSON.stringify(s0 && s0.ground))
    check('A.streetCIdleAtSpawn', !!s0 && s0.activeChunks.length === 0 && s0.loadedChunks.length === 0 && s0.visibleTriangles === 0, JSON.stringify(s0 && { a: s0.activeChunks, l: s0.loadedChunks }))
    check('A.lifeAttached', !!c0 && !!c0.life && c0.life.enabled === true && c0.life.schemaVersion === 'roadside-life-runtime-1' && c0.life.activeBays === 0 && c0.life.errors.length === 0 && c0.lifeError === null, JSON.stringify(c0?.life && { en: c0.life.enabled, bays: c0.life.activeBays, err: c0.life.errors }))
    check('A.noErrors', e0 === null && (await errorsOf(page)).length === 0 && app.consoleErrors.length === 0 && app.pageErrors.length === 0, JSON.stringify([e0, (await errorsOf(page)).slice(0, 2), app.consoleErrors.slice(0, 2), app.pageErrors.slice(0, 2)]))
  }

  if (app.ready) {
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(700)
    await page.addStyleTag({ content: HIDE_HUD_CSS })
    // ============================================================================================
    // B. teleport sweep — presence, streaming, before/after pixel evidence
    // ============================================================================================
    const stops = [1685, 1690, 1715, 1740, 1750, 1800, 1830, 1860, 1865, 1880, 1885, 1895, 1905, 1920]
    let sweepOk = true
    for (const s of stops) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), s)
      const snap = await waitStreetCLoaded(page, s)
      await page.waitForTimeout(650)
      const st = await stateOf(page)
      const exp = expectedWindow(s), tri = sumTris(exp)
      const file = await shot(page, 'after-s' + s + '.png')
      const row = { s, stateS: round(st.s, 1), grounded: st.grounded, falls: st.fallRespawns, exp, active: snap?.activeChunks || [], loaded: snap?.loadedChunks || [], visibleTriangles: snap?.visibleTriangles, triangleCount: snap?.triangleCount, visibleMeshCount: snap?.visibleMeshCount, colliderBodies: snap?.colliderBodies, lifeBays: snap?.life?.activeBays ?? null }
      samples.stops.push(row)
      const ok = !!snap && snap.activeChunks.join(',') === exp.join(',') && exp.every((id) => snap.loadedChunks.includes(id)) && snap.visibleTriangles === tri && st.grounded === true && st.fallRespawns === 0
      if (!ok) sweepOk = false
      check('B.s' + s + '.window', ok, JSON.stringify(row))
      if (existsSync(resolve(BEFORE_DIR, 'before-s' + s + '.png'))) {
        const d = diffRaw(await rawOf(resolve(BEFORE_DIR, 'before-s' + s + '.png')), await rawOf(file))
        samples.diffs[s] = d
      }
    }
    check('B.sweepAll', sweepOk, stops.length + ' stops')
    const streetDiffs = [1690, 1740, 1800, 1860, 1880].map((s) => samples.diffs[s]).filter(Boolean)
    check('B.beforeAfterShops', streetDiffs.length === 5 && streetDiffs.every((d) => d.meanAbs > 8 && d.changedRatio > 0.2), JSON.stringify(streetDiffs.map((d) => [d.meanAbs, d.changedRatio])))
    const tailDiffs = [1905, 1920].map((s) => samples.diffs[s]).filter(Boolean)
    check('B.tailUnchanged', tailDiffs.length === 2 && tailDiffs.every((d) => d.meanAbs < 6), JSON.stringify(tailDiffs.map((d) => [d.meanAbs, d.changedRatio])))
    // scene census: streetC meshes present, no physicsBody on visuals
    const census = await page.evaluate(() => { const ms = window.__openworldApp.scene.meshes.filter((m) => m.metadata && m.metadata.streetC); return { total: ms.length, enabled: ms.filter((m) => m.isEnabled()).length, physicsBodyOnVisual: ms.filter((m) => m.physicsBody).length, prefix: ms.slice(0, 2).map((m) => m.name) } })
    samples.B = { census }
    check('B.census', census.total > 0 && census.enabled > 0 && census.physicsBodyOnVisual === 0 && census.prefix.every((n) => String(n).startsWith('streetC:')), JSON.stringify(census))

    // ============================================================================================
    // C. walk both directions through the rebuilt street
    // ============================================================================================
    await page.evaluate(() => window.__openworld.teleportAtS(1680, 0))
    await waitStreetCLoaded(page, 1680); await page.waitForTimeout(500)
    const fwd = await page.evaluate(() => window.__openworld.simulate(600, { stopAt: 1890, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.C = { forward: fwd }
    check('C.forwardReached', fwd.reached === true && fwd.ok === true && fwd.endS >= 1889.5 && fwd.startS <= 1680.8, JSON.stringify(fwd))
    check('C.forwardClean', fwd.fallRespawns === 0 && fwd.ungroundedTicks === 0 && fwd.groundedTicks === fwd.ticks && fwd.stuck === false, JSON.stringify({ ticks: fwd.ticks, gt: fwd.groundedTicks, ug: fwd.ungroundedTicks, falls: fwd.fallRespawns, stuck: fwd.stuck }))
    const afterFwd = await waitStreetCLoaded(page, 1890)
    check('C.afterForward', !!afterFwd && afterFwd.activeChunks.includes('street-c-2') && afterFwd.visibleTriangles === sumTris(afterFwd.activeChunks), JSON.stringify(afterFwd && { a: afterFwd.activeChunks, v: afterFwd.visibleTriangles }))
    const rev = await page.evaluate(() => window.__openworld.simulate(600, { stopAt: 1680, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.C.reverse = rev
    check('C.reverseReached', rev.reached === true && rev.endS <= 1680.8 && rev.startS >= 1889.5, JSON.stringify(rev))
    check('C.reverseClean', rev.fallRespawns === 0 && rev.ungroundedTicks === 0 && rev.groundedTicks === rev.ticks && rev.stuck === false, JSON.stringify({ ticks: rev.ticks, gt: rev.groundedTicks, ug: rev.ungroundedTicks, falls: rev.fallRespawns, stuck: rev.stuck }))
    check('C.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // ============================================================================================
    // D. lateral collision: bay wall ~±5.07, stall front ~±3.13; cannot pass through, no falls
    // ============================================================================================
    if (!(await stateOf(page)).locked) { await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }); await waitFor(async () => (await stateOf(page)).locked === true, 5000) }
    check('D.pointerLock', (await stateOf(page)).locked === true, 'locked=' + (await stateOf(page)).locked)
    const lateralTests = [
      { s: 1717, key: 'KeyD', what: 'stall front (east)', lo: 4.8, hi: 5.35 },
      { s: 1717, key: 'KeyA', what: 'stall front (west)', lo: -3.45, hi: -2.8 },
      { s: 1725, key: 'KeyD', what: 'bay wall (east)', lo: 2.8, hi: 3.45 },
      { s: 1725, key: 'KeyA', what: 'bay wall (west)', lo: -5.35, hi: -4.8 },
    ]
    const lateralResults = []
    for (const t of lateralTests) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), t.s); await page.waitForTimeout(500)
      await page.keyboard.down(t.key); await page.waitForTimeout(4200); await page.keyboard.up(t.key); await page.waitForTimeout(400)
      const st1 = await stateOf(page)
      await page.keyboard.down(t.key); await page.waitForTimeout(1400); await page.keyboard.up(t.key); await page.waitForTimeout(300)
      const st2 = await stateOf(page)
      const row = { s: t.s, key: t.key, what: t.what, lat1: round(st1.lateral, 2), lat2: round(st2.lateral, 2), grounded: st2.grounded, falls: st2.fallRespawns, y: round(st2.y, 2) }
      lateralResults.push(row)
      check('D.' + t.s + '.' + t.key, st1.lateral >= t.lo && st1.lateral <= t.hi && st1.grounded === true && st1.fallRespawns === 0 && Math.abs(st2.lateral - st1.lateral) < 0.35 && st2.fallRespawns === 0, JSON.stringify(row))
    }
    samples.D = lateralResults
    check('D.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // ============================================================================================
    // E. dynamic life at 08:00 / 02:00 / 13:00, wind, animation, enable toggle
    // ============================================================================================
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 8, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(1700, 0))
    await waitStreetCLoaded(page, 1700); await page.waitForTimeout(900)
    const lifeDay = (await snapOf(page))?.life
    samples.E = { day: lifeDay && { shop: lifeDay.shopState, wind: lifeDay.wind, lanterns: lifeDay.lanterns, banners: lifeDay.banners, steam: lifeDay.steam, weather: lifeDay.weather, active: lifeDay.activeBays, tick: lifeDay.avgTickMs } }
    check('E.dayLife', !!lifeDay && lifeDay.enabled === true && lifeDay.activeClusterIds.includes('street-c-mainline') && lifeDay.activeBays >= 20 && lifeDay.shopState.open > 0 && lifeDay.shopState.closed > 0 && lifeDay.steam.visible > 0 && lifeDay.lanterns.visible > 0 && lifeDay.banners.visible > 0, JSON.stringify(lifeDay && { bays: lifeDay.activeBays, shop: lifeDay.shopState && { o: lifeDay.shopState.open, c: lifeDay.shopState.closed }, steam: lifeDay.steam?.visible, glow: lifeDay.lanterns?.visible }))
    check('E.budget', !!lifeDay && lifeDay.lanterns.visible <= lifeDay.lanterns.capacity && lifeDay.banners.visible <= lifeDay.banners.capacity && lifeDay.steam.visible <= lifeDay.steam.capacity && lifeDay.glints.visible <= lifeDay.glints.capacity && lifeDay.avgTickMs < 8, JSON.stringify(lifeDay && { g: lifeDay.lanterns, b: lifeDay.banners, s: lifeDay.steam, avg: lifeDay.avgTickMs }))
    await shot(page, 'life-day-s1700.png')
    // animation: banner vertices + lantern sprite positions change over time
    const anim1 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.getMeshByName('roadsideLife:banners'); const g = sc.spriteManagers.find((x) => x.name === 'roadsideLife:glow'); const gr = g ? g.sprites.filter((s) => s.isVisible) : []; return { bp: m ? Array.from(m.getVerticesData('position') || []).slice(0, 600) : null, gx: gr.slice(0, 30).map((s) => [s.position.x, s.position.y, s.position.z, s.angle, s.width]), glowN: gr.length } })
    await page.waitForTimeout(1000)
    const anim2 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.getMeshByName('roadsideLife:banners'); const g = sc.spriteManagers.find((x) => x.name === 'roadsideLife:glow'); const gr = g ? g.sprites.filter((s) => s.isVisible) : []; return { bp: m ? Array.from(m.getVerticesData('position') || []).slice(0, 600) : null, gx: gr.slice(0, 30).map((s) => [s.position.x, s.position.y, s.position.z, s.angle, s.width]), glowN: gr.length, ticks: window.__openworld.cityStreet()?.life?.totalTicks } })
    let bMax = 0; if (anim1.bp && anim2.bp) for (let i = 0; i < Math.min(anim1.bp.length, anim2.bp.length); i++) bMax = Math.max(bMax, Math.abs(anim1.bp[i] - anim2.bp[i]))
    let gMax = 0; for (let i = 0; i < Math.min(anim1.gx.length, anim2.gx.length); i++) for (let k = 0; k < 5; k++) gMax = Math.max(gMax, Math.abs(anim1.gx[i][k] - anim2.gx[i][k]))
    samples.E.anim = { bannerVerts: anim1.bp?.length || 0, bannerMaxDelta: round(bMax, 4), glowSprites: anim1.glowN, glowMaxDelta: round(gMax, 4), ticksAfter: anim2.ticks }
    check('E.animBanner', !!anim1.bp && bMax > 0.01, JSON.stringify({ maxDelta: round(bMax, 4), n: anim1.bp?.length }))
    check('E.animGlow', anim1.glowN > 0 && gMax > 0.001, JSON.stringify({ glowN: anim1.glowN, maxDelta: round(gMax, 4) }))
    // 02:00 night: open shops collapse to 24h inns only, steam stops, lanterns still glow
    await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 2, minute: 0 })); await page.waitForTimeout(1400)
    const lifeNight = (await snapOf(page))?.life
    samples.E.night = lifeNight && { shop: lifeNight.shopState, lanterns: lifeNight.lanterns, steam: lifeNight.steam, daylight: lifeNight.shopState.daylight, weather: lifeNight.weather }
    check('E.nightShopState', !!lifeNight && lifeNight.shopState.minuteOfDay >= 120 && lifeNight.shopState.minuteOfDay <= 125 && lifeNight.shopState.daylight === 0 && lifeNight.shopState.open < lifeDay.shopState.open && lifeNight.shopState.open > 0 && lifeNight.steam.visible === 0, JSON.stringify(lifeNight && { m: lifeNight.shopState.minuteOfDay, d: lifeNight.shopState.daylight, o: lifeNight.shopState.open, closed: lifeNight.shopState.closed, steam: lifeNight.steam.visible }))
    check('E.nightGlow', !!lifeNight && lifeNight.lanterns.visible > 0, JSON.stringify({ glow: lifeNight?.lanterns?.visible }))
    await shot(page, 'life-night-s1700.png')
    await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 13, minute: 0 })); await page.waitForTimeout(1200)
    const lifeMid = (await snapOf(page))?.life
    check('E.dayRestores', !!lifeMid && lifeMid.shopState.open > lifeNight.shopState.open && lifeMid.steam.visible > 0, JSON.stringify({ o: lifeMid?.shopState?.open, steam: lifeMid?.steam?.visible }))
    // wind & weather: clear (ambient wind 0.2) -> rain (0.45), wetness rises, banner wave grows
    const windClear = lifeMid.wind; const waveClear = lifeMid.banners.maxWaveM
    await page.evaluate(() => window.__openworld.gameplaySetWeather('rain')); await page.waitForTimeout(2200)
    const lifeRain = (await snapOf(page))?.life
    samples.E.rain = lifeRain && { wind: lifeRain.wind, weather: lifeRain.weather, banners: lifeRain.banners }
    check('E.windWeather', !!lifeRain && lifeRain.wind.wind01 > windClear.wind01 + 0.1 && lifeRain.wind.effective > windClear.effective && lifeRain.banners.maxWaveM > waveClear && lifeRain.weather.wetness > 0.02, JSON.stringify({ wc: windClear.wind01, wr: lifeRain?.wind?.wind01, wav: [round(waveClear, 3), round(lifeRain?.banners?.maxWaveM || 0, 3)], wet: round(lifeRain?.weather?.wetness || 0, 3) }))
    await page.evaluate(() => window.__openworld.gameplaySetWeather('clear'))
    // enable toggle: cityStreetSet(false) also stops the life layer
    await page.evaluate(() => window.__openworld.cityStreetSet(false)); await page.waitForTimeout(500)
    const lifeOff = (await snapOf(page))?.life
    check('E.disableStopsLife', !!lifeOff && lifeOff.enabled === false, JSON.stringify({ en: lifeOff?.enabled }))
    await page.evaluate(() => window.__openworld.cityStreetSet(true)); await page.waitForTimeout(500)
    const lifeOn = (await snapOf(page))?.life
    check('E.enableRestoresLife', !!lifeOn && lifeOn.enabled === true, JSON.stringify({ en: lifeOn?.enabled }))
    check('E.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // ============================================================================================
    // F. man18 stairs wet glints + weatherVisual wet granite + ancientPines wind
    // ============================================================================================
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 14, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(8100, 0))
    await page.waitForTimeout(5000)
    const graniteRough = () => page.evaluate(() => window.__openworldApp.scene.materials.filter((m) => /v4_granite_face/.test(m.name)).slice(0, 12).map((m) => ({ name: m.name, roughness: typeof m.roughness === 'number' ? +m.roughness.toFixed(4) : null, albedo: m.albedoColor ? Array.from(m.albedoColor).slice(0, 3).map((v) => +v.toFixed(4)) : null })))
    const graniteBefore = await graniteRough()
    await shot(page, 'stairs-before-afterrain.png')
    await page.evaluate(() => window.__openworld.gameplaySetWeather('afterrain')); await page.waitForTimeout(1800)
    const stairsWet = (await snapOf(page))?.life
    const graniteAfter = await graniteRough()
    let graniteWetCount = 0, graniteRoughDrop = 0
    for (let i = 0; i < Math.min(graniteBefore.length, graniteAfter.length); i++) { if (graniteBefore[i].roughness != null && graniteAfter[i].roughness != null) { const drop = graniteBefore[i].roughness - graniteAfter[i].roughness; if (drop > 0.005) { graniteWetCount++; graniteRoughDrop = Math.max(graniteRoughDrop, drop) } } }
    const wv = await page.evaluate(() => window.__openworld.weatherVisual?.() ?? null)
    const pineWind = await page.evaluate(() => window.__openworldApp?.roadside?.ancientPines?.windSnapshot?.() ?? null)
    const pineMats = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.meshes.find((x) => x.metadata?.role === 'ancient-pine' && x.isEnabled()); if (!m || typeof m.thinInstanceGetWorldMatrices !== 'function') return null; try { return m.thinInstanceGetWorldMatrices().map((mm) => Array.from(mm.m)).slice(0, 3) } catch { return null } })
    await page.waitForTimeout(900)
    const pineMats2 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.meshes.find((x) => x.metadata?.role === 'ancient-pine' && x.isEnabled()); if (!m || typeof m.thinInstanceGetWorldMatrices !== 'function') return null; try { return m.thinInstanceGetWorldMatrices().map((mm) => Array.from(mm.m)).slice(0, 3) } catch { return null } })
    await shot(page, 'stairs-wet.png')
    let pMax = 0; if (pineMats && pineMats2) for (let i = 0; i < Math.min(pineMats.length, pineMats2.length); i++) for (let k = 0; k < 16; k++) pMax = Math.max(pMax, Math.abs(pineMats[i][k] - pineMats2[i][k]))
    const wetNames = Array.isArray(wv?.wetMaterials) ? wv.wetMaterials.map((m) => m.name).filter((n) => /granite|seam|man18|v4_/i.test(n)) : []
    samples.F = { stairsWet: stairsWet && { inStairs: stairsWet.weather.inStairs, glints: stairsWet.glints, wet: stairsWet.weather.wetness, weather: stairsWet.weather.weather }, wv: wv && { wetness: wv.wetnessStrength ?? wv.wetness ?? null, wetMaterialCount: wv.wetMaterialCount, materialCount: wv.materialCount }, granite: { n: graniteBefore.length, before: graniteBefore.slice(0, 2), after: graniteAfter.slice(0, 2), wet: graniteWetCount, drop: round(graniteRoughDrop, 3) }, pineWind, pineMatrixDelta: round(pMax, 5) }
    check('F.stairsInRange', !!stairsWet && stairsWet.weather.inStairs === true, JSON.stringify({ in: stairsWet?.weather?.inStairs }))
    check('F.wetGlints', !!stairsWet && stairsWet.weather.wetness >= 0.5 && stairsWet.glints.visible > 0 && stairsWet.weather.inStairs === true, JSON.stringify({ wet: round(stairsWet?.weather?.wetness || 0, 2), gl: stairsWet?.glints?.visible }))
    check('F.wetGranite', graniteWetCount > 0 && !!wv && wv.wetMaterialCount > 0, JSON.stringify({ wmc: wv?.wetMaterialCount, graniteWet: graniteWetCount, drop: round(graniteRoughDrop, 3), before: graniteBefore[0], after: graniteAfter[0] }))
    check('F.pineWind', !!pineWind && pineWind.swayedPlacements > 0 && pineWind.wind01 > 0 && pMax > 1e-5, JSON.stringify({ pw: pineWind, matDelta: round(pMax, 5) }))
    check('F.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // ============================================================================================
    // G. W4 cityStreet still works and shares the life layer; ?streetC=0 opt-out
    // ============================================================================================
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 10, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(300, 0))
    const c300 = await waitCityLoaded(page, 300); await page.waitForTimeout(900)
    const life300 = (await snapOf(page))?.life
    await shot(page, 'city-street-life-s300.png')
    samples.G = { city: c300 && { active: c300.activeChunks, loaded: c300.loadedChunks, tris: c300.visibleTriangles, life: life300 && { cluster: life300.activeClusterIds, bays: life300.activeBays, glow: life300.lanterns.visible, steam: life300.steam.visible } } }
    check('G.w4StreetStillWorks', !!c300 && c300.enabled === true && c300.visibleTriangles > 0 && c300.activeChunks.includes('city-street-0'), JSON.stringify({ a: c300?.activeChunks, v: c300?.visibleTriangles }))
    check('G.cityLife', !!life300 && life300.activeClusterIds.includes('city-street') && life300.activeBays > 0 && life300.lanterns.visible > 0, JSON.stringify(life300 && { c: life300.activeClusterIds, b: life300.activeBays, g: life300.lanterns.visible }))
    check('G.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))
  }
  await closeApp(app)

  // ============================================================================================
  // H. ?streetC=0 opt-out on full mainline
  // ============================================================================================
  {
    const a = await openApp('?zone=full&mainline=1&quality=high&streetC=0', 'H-streetC0')
    check('H.ready', a.ready)
    if (a.ready) {
      await a.page.waitForTimeout(600)
      const sc = await a.page.evaluate(() => window.__openworld.streetCMainline?.() ?? null)
      const cs = await a.page.evaluate(() => window.__openworld.cityStreet?.() ?? null)
      const errs = await a.page.evaluate(() => window.__openworld.errors())
      const census = await a.page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.metadata && m.metadata.streetC).length)
      samples.H = { streetC: sc === null, census, cityStreet: cs === null ? null : { enabled: cs.enabled, hasLife: !!cs.life } , errs: errs.slice(0, 3) }
      check('H.optOut', sc === null && census === 0 && cs !== null && errs.length === 0, JSON.stringify(samples.H))
      check('H.noErrors', a.consoleErrors.length === 0 && a.pageErrors.length === 0, JSON.stringify(a.consoleErrors.slice(0, 2)))
    }
    await closeApp(a)
  }

  // ============================================================================================
  // I. clean fresh-page dry→wet stairs evidence (wetness 0 at boot → afterrain floor 0.6)
  // ============================================================================================
  {
    const a = await openApp('?zone=full&mainline=1&quality=high', 'I-stairs-dry-wet')
    check('I.ready', a.ready)
    if (a.ready) {
      await a.page.evaluate(() => window.__openworld.startForTest()); await a.page.waitForTimeout(500)
      await a.page.addStyleTag({ content: HIDE_HUD_CSS })
      await a.page.evaluate(() => window.__openworld.teleportAtS(8100, 0))
      await a.page.waitForTimeout(5000)
      const dry = (await snapOf(a.page))?.life
      await shot(a.page, 'stairs-dry.png')
      const dryWet = dry?.weather?.wetness ?? -1
      check('I.dryBaseline', !!dry && dry.weather.inStairs === true && dryWet < 0.05 && dry.glints.visible === 0, JSON.stringify({ wet: dryWet, gl: dry?.glints?.visible, in: dry?.weather?.inStairs }))
      await a.page.evaluate(() => window.__openworld.gameplaySetWeather('afterrain')); await a.page.waitForTimeout(1800)
      const wet = (await snapOf(a.page))?.life
      await shot(a.page, 'stairs-wet.png')
      check('I.dryToWet', !!wet && wet.weather.wetness >= 0.5 && wet.glints.visible > 0, JSON.stringify({ wet: wet?.weather?.wetness, gl: wet?.glints?.visible }))
      samples.I = { dry: { wet: dryWet, gl: dry?.glints?.visible }, wet: { wet: wet?.weather?.wetness, gl: wet?.glints?.visible } }
      check('I.noErrors', a.consoleErrors.length === 0 && a.pageErrors.length === 0 && (await errorsOf(a.page)).length === 0, JSON.stringify([a.consoleErrors[0], a.pageErrors[0]]))
    }
    await closeApp(a)
  }
  // ============================================================================================
  // contact sheet
  // ============================================================================================
  try {
    const picks = ['before/before-s1690.png', 'shots/after-s1690.png', 'shots/after-s1740.png', 'shots/after-s1800.png', 'shots/after-s1860.png', 'shots/after-s1880.png', 'shots/life-day-s1700.png', 'shots/life-night-s1700.png', 'shots/stairs-wet.png']
    const tiles = []
    for (let i = 0; i < picks.length; i++) { const p = resolve(EV, picks[i]); if (!existsSync(p)) continue; const label = picks[i].split('/').pop().replace('.png', ''); tiles.push({ p, label, x: (i % 3) * 420, y: Math.floor(i / 3) * 280 }) }
    const svg = '<svg width="1260" height="' + (Math.ceil(tiles.length / 3) * 280) + '" xmlns="http://www.w3.org/2000/svg">' + tiles.map((t) => '<text x="' + (t.x + 8) + '" y="' + (t.y + 266) + '" font-family="sans-serif" font-size="18" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">' + t.label + '</text>').join('') + '</svg>'
    const composite = []
    const buf = await sharp({ create: { width: 1260, height: Math.ceil(tiles.length / 3) * 280, channels: 3, background: '#111' } }).composite([...await Promise.all(tiles.map(async (t) => ({ input: await sharp(t.p).resize(420, 280, { fit: 'cover' }).png().toBuffer(), left: t.x, top: t.y }))), { input: Buffer.from(svg), left: 0, top: 0 }]).png().toBuffer()
    writeFileSync(resolve(EV, 'contact-sheet.png'), buf)
    samples.contactSheet = 'evidence/pano-w18/contact-sheet.png'
  } catch (e) { samples.contactSheetError = String(e).slice(0, 200) }
} catch (e) {
  failed = true
  checks.push({ id: 'FATAL', ok: false, detail: String(e && e.stack || e).slice(0, 1200) })
  console.error('FATAL', e)
} finally { await browser.close().catch(() => {}) }

const failedChecks = checks.filter((c) => !c.ok)
if (failedChecks.length) failed = true
const summary = { schemaVersion: 'pano-w18-e2e-1', generatedAt: new Date().toISOString(), checks: checks.length, passed: checks.length - failedChecks.length, failed: failedChecks.length, ok: failedChecks.length === 0, failedIds: failedChecks.map((c) => c.id), checks, samples, consoleErrors: allConsoleErrors.slice(0, 10), pageErrors: allPageErrors.slice(0, 10) }
writeFileSync(OUT, JSON.stringify(summary, null, 1))
console.log('\n' + (failedChecks.length ? 'FAIL' : 'PASS') + ' ' + (checks.length - failedChecks.length) + '/' + checks.length + ' → ' + OUT)
if (failedChecks.length) { console.log('FAILED:', failedChecks.map((c) => c.id).join(', ')); process.exitCode = 1 }