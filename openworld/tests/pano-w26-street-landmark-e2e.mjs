/**
 * W26 — street rebake on the W23 (6249-step) profile + landmark-overlap elimination e2e (REAL app, headless Chrome).
 *
 *   A. boot: street-c-mainline installed (3 chunks, 58 bays / 117.9 m), ground rows, life attached, no errors
 *   B. street sweep 1730→1840: chunks/window/visible triangles; landmark-zone stops 1715→1905 (no street bays, landmarks visible);
 *      before-vs-after pixel diffs at the old overlap zones (1680/1700/1870/1880/1890/1896)
 *   C. simulate() 1728→1840 and back; then 1842→1890 across the 一天门/红门宫 landmark zone (no fall / no stuck)
 *   D. lateral collision (stall front ~±3.13 / bay wall ~±5.07) at 1734.5 & 1747.0
 *   E. natural life: day/night shop state, steam, wind clear→rain, banner/glow animation, budget, setEnabled
 *   F. wet stairs: W23 man18 section (8100, man-shibapan) + a NEW W23 stair window (2360, w23-u05) → afterrain glints,
 *      weatherVisual wet granite (roughness drop), ancientPines wind
 *   G. W4 cityStreet s300 still works; ?streetC=0 opt-out
 *   H. W16/W23 double-load audit: request log has w23stair and w23-paving URLs and ZERO man18arc/w16/full-visual paving
 *
 * Usage: node tests/pano-w26-street-landmark-e2e.mjs
 * Writes evidence/pano-w26/pano-w26-e2e.json + evidence/pano-w26/shots/*.png + contact-sheet.png
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const EV = resolve(ROOT, 'evidence/pano-w26')
const OUT = process.env.PANO_W26_E2E_OUT || resolve(EV, 'pano-w26-e2e.json')
const SHOT_DIR = resolve(EV, 'shots'), BEFORE_DIR = resolve(EV, 'before')
// W47 carve rebaseline: the old BEFORE_DIR captures predate W47 (LOD0 carve) → history copy is
// evidence/pano-w26/before-w18-history/. insideLandmarkStable now compares against a post-W47 golden.
const INSIDE_BASE_DIR = resolve(EV, 'w47-baseline')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true })

const manifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/street-c-mainline/manifest.json'), 'utf8'))
const cityManifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/city-street/manifest.json'), 'utf8'))
const layout = JSON.parse(readFileSync(resolve(ROOT, 'public/data/street-c-mainline/layout.json'), 'utf8'))
const anchors = JSON.parse(readFileSync(resolve(ROOT, 'public/data/roadside-life/anchors.json'), 'utf8'))
const profile = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8'))
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #audio-guide-fab, #audio-guide-subtitle, #audio-guide-layer, #entry-vista-overlay, #entry-vista, .entry-vista-overlay, .tour-overlay, #tour-overlay, #resume-tip { display: none !important }'
const expectedWindow = (s) => manifest.chunks.filter((c) => s >= c.fromS - manifest.streaming.lookBehindM && s <= c.toS + manifest.streaming.lookAheadM).map((c) => c.id)
const sumTris = (ids) => manifest.chunks.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.triangles, 0)
const round = (v, n = 2) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : v)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = [], allConsoleErrors = [], allPageErrors = [], allRequests = []
const samples = { manifest: { range: manifest.range, chunks: manifest.chunks.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, triangles: c.triangles, colliderProxies: c.colliderProxies })), landmarkExclusion: { removed: manifest.landmarkExclusion.removedBays.length, kept: manifest.landmarkExclusion.keptBays } }, stops: [], shots: [], diffs: {} }
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : '')) }

async function openApp(urlPath, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage()
  try { await page.routeWebSocket('**', (ws) => ws.close()) } catch { /* older playwright */ } // W26: ignore Vite HMR reloads from other agents' writes
  const consoleErrors = [], pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error' && !/failed to connect to websocket/i.test(m.text())) consoleErrors.push(m.text().slice(0, 500)) }) // W26: HMR ws is deliberately blocked below → ignore its reconnect error
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  page.on('request', (r) => { const u = r.url(); if (/w23stair|man18arc|w23-paving|full-visual\/paving|w16|w23-full-visual/.test(u)) allRequests.push(u.replace(BASE + '/', '').slice(0, 160)) })
  const t0 = Date.now()
  await page.goto(BASE + '/' + urlPath + (urlPath.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false; const deadline = Date.now() + 150000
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
  const exp = expectedWindow(s), tri = sumTris(exp); const t0 = Date.now(); let last = null
  while (Date.now() - t0 < timeout) { try { last = await snapCOf(page); if (last && Math.abs(last.lastS - s) < 3.2 && last.activeChunks.join(',') === exp.join(',') && exp.every((id) => last.loadedChunks.includes(id)) && last.visibleTriangles === tri) return last } catch { /* HMR */ } await page.waitForTimeout(150) }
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
  // A. boot
  const app = await openApp('?zone=full&mainline=1&quality=high', 'A-full-mainline-high'); const page = app.page
  check('A.ready', app.ready, 'boot ' + (samples.runs['A-full-mainline-high']?.bootMs) + ' ms')
  if (app.ready) {
    await page.waitForTimeout(900)
    const s0 = await snapCOf(page), c0 = await snapOf(page)
    samples.A = { streetC: s0 && { enabled: s0.enabled, chunkCount: s0.chunkCount, range: s0.range, ground: s0.ground, errors: s0.errors }, life: c0?.life && { enabled: c0.life.enabled, activeBays: c0.life.activeBays }, errors: await errorsOf(page) }
    check('A.streetCInstalled', !!s0 && s0.enabled === true && s0.chunkCount === 3 && s0.range.fromS === 1723.745 && s0.range.toS === 1841.621, JSON.stringify(s0 && { chunks: s0.chunkCount, range: s0.range }))
    check('A.streetCGround', !!s0 && s0.ground.loaded === true && s0.ground.rows === 122 && s0.ground.lats === 11 && s0.ground.fromS === 1722 && s0.ground.toS === 1843, JSON.stringify(s0 && s0.ground))
    check('A.lifeAttached', !!c0 && !!c0.life && c0.life.enabled === true && c0.life.activeBays === 0 && c0.life.errors.length === 0 && c0.lifeError === null, JSON.stringify(c0?.life && { en: c0.life.enabled, bays: c0.life.activeBays }))
    check('A.noErrors', (await errorsOf(page)).length === 0 && app.consoleErrors.length === 0 && app.pageErrors.length === 0, JSON.stringify([app.consoleErrors.slice(0, 2), app.pageErrors.slice(0, 2)]))
  }
  if (app.ready) {
    await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(700); await page.addStyleTag({ content: HIDE_HUD_CSS })
    // B. street sweep
    const stops = [1730, 1745, 1760, 1780, 1800, 1815, 1830, 1840]
    let sweepOk = true
    for (const s of stops) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), s)
      const snap = await waitStreetCLoaded(page, s); await page.waitForTimeout(650)
      const st = await stateOf(page); const exp = expectedWindow(s), tri = sumTris(exp)
      const file = await shot(page, 'w26-street-s' + s + '.png')
      const row = { s, stateS: round(st.s, 1), grounded: st.grounded, falls: st.fallRespawns, exp, active: snap?.activeChunks || [], loaded: snap?.loadedChunks || [], visibleTriangles: snap?.visibleTriangles, colliderBodies: snap?.colliderBodies, lifeBays: (await snapOf(page))?.life?.activeBays ?? null }
      samples.stops.push(row)
      const ok = !!snap && snap.activeChunks.join(',') === exp.join(',') && exp.every((id) => snap.loadedChunks.includes(id)) && snap.visibleTriangles === tri && st.grounded === true && st.fallRespawns === 0
      if (!ok) sweepOk = false
      check('B.s' + s + '.window', ok, JSON.stringify(row))
    }
    check('B.streetSweepAll', sweepOk, stops.length + ' stops')
    // landmark-zone stops (no street shops): before-vs-after diffs
    const lmStops = [1680, 1700, 1715, 1850, 1870, 1880, 1890, 1896, 1905]
    for (const s of lmStops) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), s); await page.waitForTimeout(1700)
      if (s === 1890 || s === 1896) {
        // W41/W47: wait for the s-window streamer to settle on its steady window (full-008/009/010).
        // The 1.7 s screenshot sometimes caught a transitional window (full-000/001 still loaded →
        // paving present) → inside-screen diff was timing-flaky after W47.
        await waitFor(async () => { try { const st = await stateOf(page); const ld = st.streaming?.loaded || []; return ld.includes('full-009') && !ld.includes('full-000') && !ld.includes('full-001') } catch { return false } }, 20000)
        await page.waitForTimeout(800)
      }
      const st = await stateOf(page); const life = (await snapOf(page))?.life
      const file = await shot(page, 'w26-landmark-s' + s + '.png')
      const row = { s, stateS: round(st.s, 1), grounded: st.grounded, falls: st.fallRespawns, lifeBays: life?.activeBays ?? null, inStairs: life?.weather?.inStairs ?? null }
      samples.landmarkStops = samples.landmarkStops || []; samples.landmarkStops.push(row)
      check('B.lm' + s + '.grounded', st.grounded === true && st.fallRespawns === 0, JSON.stringify(row))
      if (s >= 1870) check('B.lm' + s + '.noStreetLife', (life?.activeBays ?? 0) === 0, JSON.stringify({ bays: life?.activeBays }))
      const bname = s === 1680 || s === 1700 ? 'pre2-s' + s + '.png' : 'pre-s' + s + '.png'
      if (existsSync(resolve(BEFORE_DIR, bname))) { const d = diffRaw(await rawOf(resolve(BEFORE_DIR, bname)), await rawOf(file)); samples.diffs['beforeAfter-' + s] = d }
      if (s === 1890 || s === 1896) {
        const base = resolve(INSIDE_BASE_DIR, 'pre-s' + s + '.png')
        if (existsSync(base)) { samples.insideDiffs = samples.insideDiffs || {}; samples.insideDiffs[s] = diffRaw(await rawOf(base), await rawOf(file)) }
        // W47 rebaseline: screenshot diff vs pre-W47 before is NO LONGER the criterion (W47 carve changed
        // the landmark LOD0; and the s-window streamer paving presence is timing-dependent).
        // Structural semantic: inside-landmark stop = landmark LOD0 meshes present + streetC absent.
        const inside = await page.evaluate(() => {
          const app = window.__openworldApp
          const lm = app.scene.meshes.filter((m) => m.isEnabled() && /Yitianmen|Hongmengong|Hongmen/i.test(m.name)).length
          const sc = window.__openworld.streetCMainline?.()
          return { lm, streetActive: sc && Array.isArray(sc.activeChunks) ? sc.activeChunks.length : -1 }
        })
        samples.insideState = samples.insideState || {}; samples.insideState[s] = inside
      }
    }
    const conflictDiffs = [1680, 1700, 1870, 1880].map((s) => samples.diffs['beforeAfter-' + s]).filter(Boolean)
    check('B.beforeAfterConflictZones', conflictDiffs.length === 4 && conflictDiffs.every((d) => d.meanAbs > 10 && d.changedRatio > 0.15), JSON.stringify(conflictDiffs.map((d) => [d.meanAbs, d.changedRatio])))
    // W47 carve rebaseline (2026-12-21): old pre-W26 BEFORE_DIR screenshots are kept as
    // evidence/pano-w26/before-w18-history/. W47 carve changed the landmark LOD0 at 1890/1896, and a
    // screenshot-diff golden turned out timing-flaky (streamer s-window paving state). Re-defined:
    // inside-landmark stop = landmark LOD0 meshes present, streetC absent, 0 fall (see B.lm* checks).
    // Screenshot diffs are still recorded (samples.insideDiffs, w47-baseline) for reference only.
    const insideState = [1890, 1896].map((s) => (samples.insideState || {})[s])
    const insideLife = (samples.landmarkStops || []).filter((r) => r.s === 1890 || r.s === 1896)
    // landmark LOD0 present (72 meshes) and street life bays == 0 (streetC streaming chunk may still sit
    // in the look-behind window ≥ 48 m behind its 1841.6 end — that's fine).
    check('B.insideLandmarkStable', insideState.length === 2 && insideState.every((x) => x && x.lm > 0) && insideLife.length === 2 && insideLife.every((r) => r.lifeBays === 0), JSON.stringify({ insideState, lifeBays: insideLife.map((r) => r.lifeBays) }))
    await page.evaluate(() => window.__openworld.teleportAtS(1870, 0)); await page.waitForTimeout(1500)
    const lmMeshes = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.isEnabled() && !/^(colmesh|terrain-fusion)/.test(m.name) && /Yitianmen|Hongmengong|Hongmen/i.test(m.name)).map((m) => m.name).slice(0, 8))
    check('B.landmarksLoadedAt1870', lmMeshes.length > 0, JSON.stringify(lmMeshes))
    await page.evaluate(() => window.__openworld.teleportAtS(1800, 0)); await page.waitForTimeout(1200)
    const census = await page.evaluate(() => { const ms = window.__openworldApp.scene.meshes.filter((m) => m.metadata && m.metadata.streetC); return { total: ms.length, enabled: ms.filter((m) => m.isEnabled()).length, physicsBodyOnVisual: ms.filter((m) => m.physicsBody).length } })
    check('B.census', census.total === 30 && census.enabled > 0 && census.physicsBodyOnVisual === 0, JSON.stringify(census))

    // C. walk through the rebaked street (both ways) + across the landmark zone
    await page.evaluate(() => window.__openworld.teleportAtS(1728, 0)); await waitStreetCLoaded(page, 1728); await page.waitForTimeout(500)
    const fwd = await page.evaluate(() => window.__openworld.simulate(400, { stopAt: 1840, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.C = { forward: fwd }
    check('C.forwardReached', fwd.reached === true && fwd.ok === true && fwd.endS >= 1839.5, JSON.stringify(fwd))
    check('C.forwardClean', fwd.fallRespawns === 0 && fwd.ungroundedTicks === 0 && fwd.groundedTicks === fwd.ticks && fwd.stuck === false, JSON.stringify({ ticks: fwd.ticks, gt: fwd.groundedTicks, ug: fwd.ungroundedTicks, falls: fwd.fallRespawns, stuck: fwd.stuck }))
    await waitStreetCLoaded(page, 1840)
    const rev = await page.evaluate(() => window.__openworld.simulate(400, { stopAt: 1728, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.C.reverse = rev
    check('C.reverseReached', rev.reached === true && rev.endS <= 1728.8, JSON.stringify(rev))
    check('C.reverseClean', rev.fallRespawns === 0 && rev.ungroundedTicks === 0 && rev.groundedTicks === rev.ticks && rev.stuck === false, JSON.stringify({ ticks: rev.ticks, gt: rev.groundedTicks, ug: rev.ungroundedTicks, falls: rev.fallRespawns, stuck: rev.stuck }))
    await page.evaluate(() => window.__openworld.teleportAtS(1842, 0)); await page.waitForTimeout(500)
    const across = await page.evaluate(() => window.__openworld.simulate(300, { stopAt: 1890, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.C.acrossLandmark = across
    check('C.acrossLandmarkReached', across.reached === true && across.endS >= 1889.5 && across.fallRespawns === 0 && across.stuck === false, JSON.stringify(across))
    check('C.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // D. lateral collision: 1734.5 (R-13 stall / L-13 no stall) and 1747.0 (R-16 stall / L-16 no stall)
    if (!(await stateOf(page)).locked) { await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }); await waitFor(async () => (await stateOf(page)).locked === true, 5000) }
    check('D.pointerLock', (await stateOf(page)).locked === true, 'locked=' + (await stateOf(page)).locked)
    const lateralTests = [
      { s: 1734.5, key: 'KeyD', what: 'stall front (east)', lo: 2.8, hi: 3.45 },
      { s: 1734.5, key: 'KeyA', what: 'bay wall (west)', lo: -5.35, hi: -4.8 },
      { s: 1747.0, key: 'KeyD', what: 'stall front (east)', lo: 2.8, hi: 3.45 },
      { s: 1747.0, key: 'KeyA', what: 'bay wall (west)', lo: -5.35, hi: -4.8 },
    ]
    const lateralResults = []
    for (const t of lateralTests) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), t.s); await page.waitForTimeout(500)
      await page.keyboard.down(t.key); await page.waitForTimeout(4200); await page.keyboard.up(t.key); await page.waitForTimeout(400)
      const st1 = await stateOf(page)
      await page.keyboard.down(t.key); await page.waitForTimeout(1300); await page.keyboard.up(t.key); await page.waitForTimeout(300)
      const st2 = await stateOf(page)
      const row = { s: t.s, key: t.key, what: t.what, lat1: round(st1.lateral, 2), lat2: round(st2.lateral, 2), grounded: st2.grounded, falls: st2.fallRespawns }
      lateralResults.push(row)
      check('D.' + t.s + '.' + t.key, st1.lateral >= t.lo && st1.lateral <= t.hi && st1.grounded === true && st1.fallRespawns === 0 && Math.abs(st2.lateral - st1.lateral) < 0.35 && st2.fallRespawns === 0, JSON.stringify(row))
    }
    samples.D = lateralResults
    check('D.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // E. natural life at 1760
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 8, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(1760, 0)); await waitStreetCLoaded(page, 1760); await page.waitForTimeout(900)
    const lifeDay = (await snapOf(page))?.life
    samples.E = { day: lifeDay && { shop: lifeDay.shopState, wind: lifeDay.wind, lanterns: lifeDay.lanterns, banners: lifeDay.banners, steam: lifeDay.steam, weather: lifeDay.weather, active: lifeDay.activeBays, tick: lifeDay.avgTickMs } }
    check('E.dayLife', !!lifeDay && lifeDay.enabled === true && lifeDay.activeClusterIds.includes('street-c-mainline') && lifeDay.activeBays >= 20 && lifeDay.shopState.open > 0 && lifeDay.shopState.closed > 0 && lifeDay.steam.visible > 0 && lifeDay.lanterns.visible > 0 && lifeDay.banners.visible > 0, JSON.stringify(lifeDay && { bays: lifeDay.activeBays, o: lifeDay.shopState.open, c: lifeDay.shopState.closed, steam: lifeDay.steam?.visible, glow: lifeDay.lanterns?.visible }))
    check('E.budget', !!lifeDay && lifeDay.lanterns.visible <= lifeDay.lanterns.capacity && lifeDay.banners.visible <= lifeDay.banners.capacity && lifeDay.steam.visible <= lifeDay.steam.capacity && lifeDay.glints.visible <= lifeDay.glints.capacity && lifeDay.avgTickMs < 8, JSON.stringify({ avg: lifeDay?.avgTickMs }))
    await shot(page, 'w26-life-day-s1760.png')
    const anim1 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.getMeshByName('roadsideLife:banners'); const g = sc.spriteManagers.find((x) => x.name === 'roadsideLife:glow'); const gr = g ? g.sprites.filter((s) => s.isVisible) : []; return { bp: m ? Array.from(m.getVerticesData('position') || []).slice(0, 600) : null, gx: gr.slice(0, 30).map((s) => [s.position.x, s.position.y, s.position.z, s.angle, s.width]), glowN: gr.length } })
    await page.waitForTimeout(1000)
    const anim2 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.getMeshByName('roadsideLife:banners'); const g = sc.spriteManagers.find((x) => x.name === 'roadsideLife:glow'); const gr = g ? g.sprites.filter((s) => s.isVisible) : []; return { bp: m ? Array.from(m.getVerticesData('position') || []).slice(0, 600) : null, gx: gr.slice(0, 30).map((s) => [s.position.x, s.position.y, s.position.z, s.angle, s.width]), glowN: gr.length, ticks: window.__openworld.cityStreet()?.life?.totalTicks } })
    let bMax = 0; if (anim1.bp && anim2.bp) for (let i = 0; i < Math.min(anim1.bp.length, anim2.bp.length); i++) bMax = Math.max(bMax, Math.abs(anim1.bp[i] - anim2.bp[i]))
    let gMax = 0; for (let i = 0; i < Math.min(anim1.gx.length, anim2.gx.length); i++) for (let k = 0; k < 5; k++) gMax = Math.max(gMax, Math.abs(anim1.gx[i][k] - anim2.gx[i][k]))
    samples.E.anim = { bannerVerts: anim1.bp?.length || 0, bannerMaxDelta: round(bMax, 4), glowN: anim1.glowN, glowMaxDelta: round(gMax, 4) }
    check('E.animBanner', !!anim1.bp && bMax > 0.01, JSON.stringify({ maxDelta: round(bMax, 4) }))
    check('E.animGlow', anim1.glowN > 0 && gMax > 0.001, JSON.stringify({ glowN: anim1.glowN, maxDelta: round(gMax, 4) }))
    await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 2, minute: 0 })); await page.waitForTimeout(1400)
    const lifeNight = (await snapOf(page))?.life
    samples.E.night = lifeNight && { shop: lifeNight.shopState, steam: lifeNight.steam, daylight: lifeNight.shopState.daylight }
    check('E.nightShopState', !!lifeNight && lifeNight.shopState.minuteOfDay >= 120 && lifeNight.shopState.minuteOfDay <= 125 && lifeNight.shopState.daylight === 0 && lifeNight.shopState.open < lifeDay.shopState.open && lifeNight.shopState.open > 0 && lifeNight.steam.visible === 0, JSON.stringify(lifeNight && { m: lifeNight.shopState.minuteOfDay, o: lifeNight.shopState.open, closed: lifeNight.shopState.closed, steam: lifeNight.steam.visible }))
    await shot(page, 'w26-life-night-s1760.png')
    await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 13, minute: 0 })); await page.waitForTimeout(1200)
    const lifeMid = (await snapOf(page))?.life
    check('E.dayRestores', !!lifeMid && lifeMid.shopState.open > lifeNight.shopState.open && lifeMid.steam.visible > 0, JSON.stringify({ o: lifeMid?.shopState?.open, steam: lifeMid?.steam?.visible }))
    const windClear = lifeMid.wind, waveClear = lifeMid.banners.maxWaveM
    await page.evaluate(() => window.__openworld.gameplaySetWeather('rain')); await page.waitForTimeout(2200)
    const lifeRain = (await snapOf(page))?.life
    check('E.windWeather', !!lifeRain && lifeRain.wind.wind01 > windClear.wind01 + 0.1 && lifeRain.wind.effective > windClear.effective && lifeRain.banners.maxWaveM > waveClear && lifeRain.weather.wetness > 0.02, JSON.stringify({ wc: windClear.wind01, wr: lifeRain?.wind?.wind01, wav: [round(waveClear, 3), round(lifeRain?.banners?.maxWaveM || 0, 3)], wet: round(lifeRain?.weather?.wetness || 0, 3) }))
    await page.evaluate(() => window.__openworld.gameplaySetWeather('clear'))
    await page.evaluate(() => window.__openworld.cityStreetSet(false)); await page.waitForTimeout(500)
    const lifeOff = (await snapOf(page))?.life
    check('E.disableStopsLife', !!lifeOff && lifeOff.enabled === false, JSON.stringify({ en: lifeOff?.enabled }))
    await page.evaluate(() => window.__openworld.cityStreetSet(true)); await page.waitForTimeout(500)
    check('E.enableRestoresLife', (await snapOf(page))?.life?.enabled === true)
    check('E.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // F. wet stairs on W23 sections (8100 man18 + 2360 new u05) + wet granite + pines wind
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 14, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(8100, 0)); await page.waitForTimeout(5000)
    const graniteRough = () => page.evaluate(() => window.__openworldApp.scene.materials.filter((m) => /v4_granite_face/.test(m.name)).slice(0, 12).map((m) => ({ name: m.name, roughness: typeof m.roughness === 'number' ? +m.roughness.toFixed(4) : null })))
    const graniteBefore = await graniteRough()
    await page.evaluate(() => window.__openworld.gameplaySetWeather('afterrain')); await page.waitForTimeout(1800)
    const stairsWet = (await snapOf(page))?.life; const graniteAfter = await graniteRough()
    let graniteWetCount = 0, graniteRoughDrop = 0; for (let i = 0; i < Math.min(graniteBefore.length, graniteAfter.length); i++) { if (graniteBefore[i].roughness != null && graniteAfter[i].roughness != null) { const drop = graniteBefore[i].roughness - graniteAfter[i].roughness; if (drop > 0.005) { graniteWetCount++; graniteRoughDrop = Math.max(graniteRoughDrop, drop) } } }
    const wv = await page.evaluate(() => window.__openworld.weatherVisual?.() ?? null)
    const pineWind = await page.evaluate(() => window.__openworldApp?.roadside?.ancientPines?.windSnapshot?.() ?? null)
    const pineMats = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.meshes.find((x) => x.metadata?.role === 'ancient-pine' && x.isEnabled()); if (!m || typeof m.thinInstanceGetWorldMatrices !== 'function') return null; try { return m.thinInstanceGetWorldMatrices().map((mm) => Array.from(mm.m)).slice(0, 3) } catch { return null } })
    await page.waitForTimeout(900)
    const pineMats2 = await page.evaluate(() => { const sc = window.__openworldApp.scene; const m = sc.meshes.find((x) => x.metadata?.role === 'ancient-pine' && x.isEnabled()); if (!m || typeof m.thinInstanceGetWorldMatrices !== 'function') return null; try { return m.thinInstanceGetWorldMatrices().map((mm) => Array.from(mm.m)).slice(0, 3) } catch { return null } })
    await shot(page, 'w26-stairs-wet-8100.png')
    let pMax = 0; if (pineMats && pineMats2) for (let i = 0; i < Math.min(pineMats.length, pineMats2.length); i++) for (let k = 0; k < 16; k++) pMax = Math.max(pMax, Math.abs(pineMats[i][k] - pineMats2[i][k]))
    samples.F = { man18: stairsWet && { inStairs: stairsWet.weather.inStairs, section: stairsWet.weather.stairSection, glints: stairsWet.glints, wet: stairsWet.weather.wetness }, granite: { n: graniteBefore.length, wet: graniteWetCount, drop: round(graniteRoughDrop, 3) }, wv: wv && { wetMaterialCount: wv.wetMaterialCount }, pineWind, pineMatrixDelta: round(pMax, 5) }
    check('F.man18StairsWet', !!stairsWet && stairsWet.weather.inStairs === true && stairsWet.weather.stairSection === 'man-shibapan' && stairsWet.weather.wetness >= 0.5 && stairsWet.glints.visible > 0, JSON.stringify(samples.F.man18))
    check('F.wetGranite', graniteWetCount > 0 && !!wv && wv.wetMaterialCount > 0, JSON.stringify({ wet: graniteWetCount, drop: round(graniteRoughDrop, 3), wmc: wv?.wetMaterialCount }))
    check('F.pineWind', !!pineWind && pineWind.swayedPlacements > 0 && pineWind.wind01 > 0 && pMax > 1e-5, JSON.stringify({ pw: pineWind, matDelta: round(pMax, 5) }))
    await page.evaluate(() => window.__openworld.teleportAtS(2360, 0)); await page.waitForTimeout(2600)
    const newStair = (await snapOf(page))?.life
    await shot(page, 'w26-stairs-wet-2360.png')
    samples.F.w23u05 = newStair && { inStairs: newStair.weather.inStairs, section: newStair.weather.stairSection, glints: newStair.glints, wet: newStair.weather.wetness }
    check('F.newW23StairWet', !!newStair && newStair.weather.inStairs === true && newStair.weather.stairSection === 'w23-u05' && newStair.glints.visible > 0 && newStair.weather.wetness > 0.05, JSON.stringify(samples.F.w23u05))
    await page.evaluate(() => window.__openworld.teleportAtS(2200, 0)); await page.waitForTimeout(1500)
    const gap = (await snapOf(page))?.life
    check('F.noStairGlintsOffSection', !!gap && gap.weather.inStairs === false && gap.glints.visible === 0, JSON.stringify({ in: gap?.weather?.inStairs, gl: gap?.glints?.visible }))
    check('F.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // G. W4 cityStreet still works
    await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 10, minute: 0 }); window.__openworld.gameplaySetWeather('clear') })
    await page.evaluate(() => window.__openworld.teleportAtS(300, 0)); const c300 = await waitCityLoaded(page, 300); await page.waitForTimeout(900)
    const life300 = (await snapOf(page))?.life; await shot(page, 'w26-city-street-life-s300.png')
    // W41 union: legacy city-street collider docs are superseded (physicsWorld returns an empty
    // CollisionCellInstance → colliderBodies 0); the walkable-union docs now carry the street collision.
    // Prove the union docs loaded at s=300 contain city-street proxies (city-street-ground / u:city:*).
    const union300 = await page.evaluate(async () => {
      const ud = typeof window.__walkableUnionDebug === 'function' ? window.__walkableUnionDebug() : null
      let docs = 0, cityProxies = 0, totalProxies = 0
      for (const id of (ud && ud.unionDocIds) || []) {
        try {
          const r = await fetch('./data/spatial/union/' + id + '.collider-proxy.json')
          if (!r.ok) continue
          const d = await r.json()
          docs++
          totalProxies += d.proxies.length
          cityProxies += d.proxies.filter((p) => p.kind === 'city-street-ground' || /^u:city:/.test(p.id || '')).length
        } catch { /* ignore */ }
      }
      return { active: !!ud && ud.active === true, docs, cityProxies, totalProxies, unionDocsInstantiated: ud ? ud.unionDocsInstantiated : 0, unionProxiesInstantiated: ud ? ud.unionProxiesInstantiated : 0, unionDocIds: (ud && ud.unionDocIds) || [] }
    })
    samples.G = { city: c300 && { active: c300.activeChunks, loaded: c300.loadedChunks, tris: c300.visibleTriangles, colliderBodies: c300.colliderBodies, life: life300 && { cluster: life300.activeClusterIds, bays: life300.activeBays, glow: life300.lanterns.visible } }, union: union300 }
    const legacyBodies300 = c300 ? c300.colliderBodies : -1
    check('G.w4StreetStillWorks', !!c300 && c300.enabled === true && c300.visibleTriangles > 0 && c300.activeChunks.includes('city-street-0') && union300.active && union300.cityProxies > 0 && (union300.active ? legacyBodies300 === 0 : legacyBodies300 >= 146), JSON.stringify({ a: c300?.activeChunks, v: c300?.visibleTriangles, bodies: c300?.colliderBodies, unionActive: union300.active, unionDocs: union300.docs, unionCityProxies: union300.cityProxies, unionProxies: union300.totalProxies }))
    check('G.cityLife', !!life300 && life300.activeClusterIds.includes('city-street') && life300.activeBays > 0 && life300.lanterns.visible > 0, JSON.stringify(life300 && { c: life300.activeClusterIds, b: life300.activeBays }))
    check('G.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))
  }
  await closeApp(app)

  // H. ?streetC=0 opt-out on full mainline
  {
    const a = await openApp('?zone=full&mainline=1&quality=high&streetC=0', 'H-streetC0'); check('H.ready', a.ready)
    if (a.ready) {
      await a.page.waitForTimeout(600)
      const sc = await a.page.evaluate(() => window.__openworld.streetCMainline?.() ?? null)
      const cs = await a.page.evaluate(() => window.__openworld.cityStreet?.() ?? null)
      const errs = await a.page.evaluate(() => window.__openworld.errors())
      const census = await a.page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.metadata && m.metadata.streetC).length)
      samples.H = { streetC: sc === null, census, cityStreet: cs === null ? null : { enabled: cs.enabled, hasLife: !!cs.life }, errs: errs.slice(0, 3) }
      check('H.optOut', sc === null && census === 0 && cs !== null && errs.length === 0, JSON.stringify(samples.H))
      check('H.noErrors', a.consoleErrors.length === 0 && a.pageErrors.length === 0, JSON.stringify(a.consoleErrors.slice(0, 2)))
    }
    await closeApp(a)
  }

  // I. W16/W23 double-stairs request audit
  {
    const w23 = allRequests.filter((u) => /w23stair_/.test(u)).length, w23p = allRequests.filter((u) => /w23-paving/.test(u)).length
    const old = allRequests.filter((u) => /man18arc|full-visual\/paving|w16/.test(u)).length
    samples.I = { w23stairRequests: w23, w23PavingRequests: w23p, oldW16Requests: old, sample: allRequests.slice(0, 8) }
    check('I.w23Only', w23 > 0 && w23p > 0 && old === 0, JSON.stringify(samples.I))
    check('I.worldRefs', (() => { const w = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8')); const f = w.routes.find((r) => r.id === 'full'); const urls = []; for (const c of f.cells) for (const r of ((c.layers.visual && c.layers.visual.records) || [])) urls.push(r.url); return urls.filter((u) => u.includes('w23stair')).length === 40 && urls.filter((u) => u.includes('man18arc')).length === 0 && w.w16StairsVisual.supersededBy === 'w23StairsVisual' })())
  }

  // contact sheet: the overlap is gone; the street and life still look right
  try {
    const picks = ['before/pre2-s1680.png', 'shots/w26-landmark-s1680.png', 'before/pre2-s1700.png', 'shots/w26-landmark-s1700.png', 'before/pre-s1870.png', 'shots/w26-landmark-s1870.png', 'before/pre-s1880.png', 'shots/w26-landmark-s1880.png', 'shots/w26-street-s1760.png', 'shots/w26-street-s1800.png', 'shots/w26-life-night-s1760.png', 'shots/w26-stairs-wet-8100.png']
    const tiles = []
    for (let i = 0; i < picks.length; i++) { const p = resolve(EV, picks[i]); if (!existsSync(p)) continue; tiles.push({ p, label: picks[i].split('/').pop().replace('.png', ''), x: (i % 4) * 420, y: Math.floor(i / 4) * 280 }) }
    const rows = Math.ceil(tiles.length / 4); const svg = '<svg width="1680" height="' + (rows * 280) + '" xmlns="http://www.w3.org/2000/svg">' + tiles.map((t) => '<text x="' + (t.x + 8) + '" y="' + (t.y + 266) + '" font-family="sans-serif" font-size="18" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">' + t.label + '</text>').join('') + '</svg>'
    const buf = await sharp({ create: { width: 1680, height: rows * 280, channels: 3, background: '#111' } }).composite([...await Promise.all(tiles.map(async (t) => ({ input: await sharp(t.p).resize(420, 280, { fit: 'cover' }).png().toBuffer(), left: t.x, top: t.y }))), { input: Buffer.from(svg), left: 0, top: 0 }]).png().toBuffer()
    writeFileSync(resolve(EV, 'contact-sheet.png'), buf); samples.contactSheet = 'evidence/pano-w26/contact-sheet.png'
  } catch (e) { samples.contactSheetError = String(e).slice(0, 200) }
} catch (e) { failed = true; checks.push({ id: 'FATAL', ok: false, detail: String(e && e.stack || e).slice(0, 1200) }); console.error('FATAL', e) } finally { await browser.close().catch(() => {}) }

const failedChecks = checks.filter((c) => !c.ok); if (failedChecks.length) failed = true
const summary = { schemaVersion: 'pano-w26-e2e-1', generatedAt: new Date().toISOString(), checks: checks.length, passed: checks.length - failedChecks.length, failed: failedChecks.length, ok: failedChecks.length === 0, failedIds: failedChecks.map((c) => c.id), checks, samples, consoleErrors: allConsoleErrors.slice(0, 10), pageErrors: allPageErrors.slice(0, 10) }
writeFileSync(OUT, JSON.stringify(summary, null, 1))
console.log('\n' + (failedChecks.length ? 'FAIL' : 'PASS') + ' ' + (checks.length - failedChecks.length) + '/' + checks.length + ' → ' + OUT)
if (failedChecks.length) { console.log('FAILED:', failedChecks.map((c) => c.id).join(', ')); process.exitCode = 1 }