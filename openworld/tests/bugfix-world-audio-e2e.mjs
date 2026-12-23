/**
 * bugfix-world-audio e2e regression (task-140) — REVIEW-WORLD W-01/W-02/W-03 + REVIEW-GAMEPLAY-AUDIO GA-03/04/05/08.
 *
 * Real app + real Chromium against the dev server (default http://127.0.0.1:4180):
 *   W-02  bare ?zone=full and ?zone=full&vista=0 now load the 岱庙 landmark collision → grounded spawn, 0 falls
 *   W-01  daimiao collision 404 → NOT ready, fatal layer visible, clear error (no fail-open spawn)
 *   W-03  5 s slow full-025 collision no longer times out (wall-clock awaitTicket) → simulate still runs
 *   GA-04 timeCycleEnabled=false pins the clock through simulate()
 *   GA-03 Esc pause freezes s/x/z, simTicks, avatar state machine (walker/avatar no longer advance)
 *   GA-05 footsteps share the AudioBus context: pause suspends it, resume restores it
 *   W-06/GA-08 dispose() releases zone (mesh count drops), weather visual, gameplay DOM, audio bus; idempotent
 *   W-06  landmark LRU: touring 4 stations keeps ≤3 resident; re-entering an evicted station reloads it
 *
 * Usage: node tests/bugfix-world-audio-e2e.mjs
 * Writes: test-results/bugfix-world-audio-e2e.json
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.BUGFIX_WORLD_AUDIO_E2E_OUT || resolve(ROOT, 'test-results', 'bugfix-world-audio-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const waitFor = async (fn, timeout = 120000, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await fn()) return true } catch {} await new Promise((r) => setTimeout(r, step)) } return false }

async function withPage(url, fn, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 400)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 400)) })
  if (opts.setup) await opts.setup(page)
  try { await fn(page, errors) } finally { await context.close() }
}

async function bootMainline(page) {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  return waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 180000)
}

// ===========================================================================
// W-02: bare ?zone=full / ?zone=full&vista=0 must spawn on real ground
// ===========================================================================
for (const [name, url] of [['bareFull', '/?zone=full&quality=standard'], ['vista0', '/?zone=full&vista=0&quality=standard']]) {
  await withPage(url, async (page, errors) => {
    const t0 = Date.now()
    await page.goto(BASE + url + '&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 180000)
    check('w02.' + name + '.ready', ready, 'ms=' + (Date.now() - t0))
    if (!ready) return
    const boot = await page.evaluate(() => {
      const o = window.__openworld; const t = o.tourSnapshot(); const s = o.state()
      const dm = t && t.collision && t.collision.stations.find((x) => x.stationId === 'daimiao')
      return { zone: s.zone, collisionLoaded: !!(t && t.collision && t.collision.loaded), loadedStations: t && t.collision ? t.collision.loadedStations : null, daimiaoCollision: !!(dm && dm.loaded), errors: o.errors().length }
    })
    samples['w02.' + name + '.boot'] = boot
    // W24 (task-142) made landmark collisions s-streamed: at boot the start window only holds 岱庙
    // (loadedStations 1, no longer 26). The W-02 invariant is the daimiao courtyard ground being loaded.
    check('w02.' + name + '.daimiaoCollisionLoaded', boot.zone === 'full' && boot.collisionLoaded && boot.daimiaoCollision === true && boot.loadedStations >= 1, JSON.stringify(boot))
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(1500)
    const s = await page.evaluate(() => { const o = window.__openworld; const st = o.state(); return { screen: st.screen, grounded: st.grounded, fallRespawns: st.fallRespawns, y: +st.y.toFixed(3), s: +st.s.toFixed(2), errors: o.errors().slice(0, 5) } })
    samples['w02.' + name + '.afterSpawn'] = s
    check('w02.' + name + '.groundedAfterSpawn', s.screen === 'playing' && s.grounded === true, JSON.stringify(s))
    check('w02.' + name + '.noFallRespawn', s.fallRespawns === 0, 'fallRespawns=' + s.fallRespawns)
    check('w02.' + name + '.noErrors', s.errors.length === 0 && errors.length === 0, JSON.stringify({ api: s.errors, page: errors.slice(0, 3) }))
  })
}

// ===========================================================================
// W-01: daimiao collision 404 = fatal boot error (fail closed, not fail-open)
// ===========================================================================
await withPage('', async (page, errors) => {
  await page.route('**/landmarks/daimiao/collision.json', (r) => r.fulfill({ status: 404, body: 'nope' }))
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let outcome = null
  for (let i = 0; i < 900; i++) {
    const st = await page.evaluate(() => ({
      ready: !!(window.__openworld && window.__openworld.state && window.__openworld.state().ready),
      fatalVisible: !!document.getElementById('fatal-layer') && !document.getElementById('fatal-layer').classList.contains('is-hidden'),
      fatalText: document.getElementById('fatal-message')?.textContent || '',
      appErrors: (window.__openworldApp && window.__openworldApp.errors) ? window.__openworldApp.errors.slice(0, 8) : [],
    }))
    if (st.fatalVisible || st.ready) { outcome = st; break }
    await page.waitForTimeout(200)
  }
  samples.w01 = outcome
  check('w01.fatalNotReady', !!outcome && outcome.ready === false && outcome.fatalVisible === true, JSON.stringify(outcome && { ready: outcome.ready, fatalVisible: outcome.fatalVisible }))
  check('w01.fatalMessageNamesCause', !!outcome && /岱庙地坪碰撞未加载/.test(outcome.fatalText) && /404/.test(outcome.fatalText), outcome && outcome.fatalText)
  check('w01.errorListHasLandmarkCollision', !!outcome && outcome.appErrors.some((e) => e.includes('landmark-collision:daimiao') && e.includes('404')), JSON.stringify(outcome && outcome.appErrors))
  check('w01.noReadyAfterFatal', !(outcome && outcome.ready), 'ready=' + (outcome && outcome.ready))
})

// ===========================================================================
// W-03: a 5 s slow collision must complete (no 15000 ms logical timeout at ~3.7 s wall)
// ===========================================================================
await withPage('', async (page) => {
  let delayed = 0
  await page.route('**/collision/full-025.collider-proxy.json', async (r) => { delayed++; await new Promise((res) => setTimeout(res, 5000)); await r.continue() })
  const ready = await bootMainline(page)
  check('w03.ready', ready)
  if (!ready) return
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(300)
  await page.evaluate(() => window.__openworld.teleportAtS(5000))
  const t0 = Date.now()
  let res = null; let err = null
  try { res = await page.evaluate(() => window.__openworld.simulate(1.0, { stopAt: 5005, traceEvery: 30 })) } catch (e) { err = String(e).slice(0, 500) }
  const wall = Date.now() - t0
  const after = await page.evaluate(() => { const s = window.__openworld.state(); return { failed: s.streaming && s.streaming.failed, counters: s.streaming && s.streaming.counters, errors: window.__openworld.errors().slice(0, 5) } })
  samples.w03 = { delayed, wall, err, sim: res && { ok: res.ok, startS: res.startS, endS: res.endS, simulatedTicks: res.simulatedTicks, groundedTicks: res.groundedTicks, fallRespawns: res.fallRespawns, stuck: res.stuck }, after }
  check('w03.delayedResponseUsed', delayed >= 1, 'delayed=' + delayed)
  check('w03.noTimeoutError', err === null, err)
  check('w03.simulateCompletedWithoutTimeout', !!res && !res.fallRespawns && res.stuck === false && res.simulatedTicks === 60 && res.endS > res.startS + 0.5, JSON.stringify(res && { startS: res.startS, endS: res.endS, simulatedTicks: res.simulatedTicks }))
  check('w03.wallTimeRespected', wall >= 4500, 'wall=' + wall + 'ms')
  check('w03.noStreamFailuresLeft', after.failed.length === 0 && after.counters.timeouts === 0 && after.counters.retries === 0 && after.errors.length === 0, JSON.stringify(after))
})

// ===========================================================================
// GA-04: timeCycleEnabled=false pins the world clock through simulate()
// ===========================================================================
await withPage('', async (page) => {
  const ready = await bootMainline(page)
  check('ga04.ready', ready)
  if (!ready) return
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(500)
  await page.evaluate(() => window.__openworld.teleportAtS(300))
  await page.waitForTimeout(300)
  const minuteOf = () => page.evaluate(() => { const t = window.__openworld.gameplayTimeWeather(); return t ? t.timeContext.minuteOfDay : null })
  await page.evaluate(() => window.__openworld.settingsUpdate({ timeCycleEnabled: false }))
  const pinned0 = await minuteOf()
  const pinState = await page.evaluate(() => { const e = window.__openworld.settings().effective; return { pinned: e.timeCyclePinned, enabled: e.timeCycleEnabled } })
  const simPinned = await page.evaluate(() => window.__openworld.simulate(2.5, { stopAt: 900, traceEvery: 60 }))
  const pinned1 = await minuteOf()
  await page.evaluate(() => window.__openworld.settingsUpdate({ timeCycleEnabled: true }))
  const unpinned0 = await minuteOf()
  const simUnpinned = await page.evaluate(() => window.__openworld.simulate(2.5, { stopAt: 950, traceEvery: 60 }))
  const unpinned1 = await minuteOf()
  samples.ga04 = { pinned0, pinned1, pinState, unpinned0, unpinned1, simPinned: { simulatedTicks: simPinned.simulatedTicks, startS: simPinned.startS, endS: simPinned.endS }, simUnpinned: { simulatedTicks: simUnpinned.simulatedTicks, startS: simUnpinned.startS, endS: simUnpinned.endS } }
  check('ga04.timeCyclePinActive', pinState.pinned === true && pinState.enabled === false && pinned0 === 600, JSON.stringify({ pinState, pinned0 }))
  check('ga04.simulateRespectsTimeCyclePin', pinned1 === pinned0, 'minute ' + pinned0 + ' -> ' + pinned1)
  check('ga04.simulateStillRanWhilePinned', simPinned.simulatedTicks === 150 && simPinned.endS > simPinned.startS + 0.5, JSON.stringify({ ticks: simPinned.simulatedTicks, startS: simPinned.startS, endS: simPinned.endS }))
  check('ga04.unpinnedSimulateAdvancesClock', unpinned1 > unpinned0, 'minute ' + unpinned0 + ' -> ' + unpinned1)
})

// ===========================================================================
// GA-03 + GA-05: Esc pause freezes fixedTick + audio context (street, real pointer lock)
// ===========================================================================
await withPage('', async (page, errors) => {
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
  check('ga03.ready', ready)
  if (!ready) return
  await page.click('#start-btn')
  const playing = await waitFor(() => page.evaluate(() => { const s = window.__openworld.state(); return s.screen === 'playing' && s.locked === true }), 8000)
  check('ga03.clickedStartPointerLock', playing)
  await page.waitForTimeout(500)
  const sample = () => page.evaluate(() => {
    const s = window.__openworld.state(); const a = window.__openworld.avatar(); const f = window.__openworld.avatarFootsteps(); const b = window.__openworld.audioExperience()?.bus
    return { screen: s.screen, locked: s.locked, s: +s.s.toFixed(3), x: +s.x.toFixed(3), z: +s.z.toFixed(3), speed: +s.speed.toFixed(2), avatar: a && a.state, simTicks: window.__openworld.perf().simTicks, foot: f && { played: f.played, audioState: f.audioState }, busState: b && b.contextState, busPaused: b && b.paused }
  })
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(900)
  const moving = await sample()
  await page.keyboard.up('KeyW')
  check('ga03.walkingBeforePause', moving.screen === 'playing' && moving.speed > 0.5 && moving.avatar === 'walk', JSON.stringify(moving))
  check('ga05.footstepsUseSharedBusWhileWalking', moving.foot.played > 0 && moving.foot.audioState === 'running' && moving.busState === 'running', JSON.stringify({ foot: moving.foot, busState: moving.busState }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const p0 = await sample()
  await page.waitForTimeout(1200)
  const p1 = await sample()
  samples.ga03 = { moving, p0, p1 }
  check('ga03.escPaused', p0.screen === 'paused' && p0.locked === false, JSON.stringify({ screen: p0.screen, locked: p0.locked }))
  check('ga03.fixedTickFrozen', p1.simTicks === p0.simTicks, 'simTicks ' + p0.simTicks + ' -> ' + p1.simTicks)
  check('ga03.playerFrozen', p1.s === p0.s && p1.x === p0.x && p1.z === p0.z && p1.avatar === p0.avatar, JSON.stringify({ p0: { s: p0.s, x: p0.x, z: p0.z, avatar: p0.avatar }, p1: { s: p1.s, x: p1.x, z: p1.z, avatar: p1.avatar } }))
  check('ga05.pauseSuspendsSharedAudioContext', p0.busState === 'suspended' && p0.busPaused === true && p0.foot.audioState === 'suspended' && p1.foot.audioState === 'suspended', JSON.stringify({ busState: p0.busState, busPaused: p0.busPaused, footAudio: p0.foot.audioState }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  const resumed = await sample()
  samples.ga03.resumed = resumed
  check('ga03.resumeRestoresPlay', resumed.screen === 'playing' && resumed.busState === 'running' && resumed.busPaused === false && resumed.foot.audioState === 'running', JSON.stringify({ screen: resumed.screen, busState: resumed.busState, locked: resumed.locked, footAudio: resumed.foot.audioState }))
  check('ga03.noErrors', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})

// ===========================================================================
// W-06 + GA-08: dispose() releases the zone/UI/audio/weather, idempotent, no errors
// ===========================================================================
await withPage('', async (page, errors) => {
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 120000)
  check('ga08.ready', ready)
  if (!ready) return
  await page.click('#start-btn')
  await page.waitForTimeout(500)
  const before = await page.evaluate(() => {
    window.__probe = { bus: window.__openworldApp.audioBus, zone: window.__openworldApp.zone }
    return { meshes: window.__openworldApp.scene.meshes.length, gameplayRoot: !!document.getElementById('gameplay-root'), weather: !!window.__openworld.weatherVisual(), npc: !!window.__openworld.npcPopulation(), audioBusClosed: window.__probe.bus.closed }
  })
  const disposed = await page.evaluate(() => {
    let err = null; let second = 'ok'
    try { window.__openworldApp.dispose() } catch (e) { err = String(e) }
    try { window.__openworldApp.dispose() } catch (e) { second = String(e) }
    return { err, second, meshes: window.__openworldApp.scene.meshes.length, gameplayRoot: !!document.getElementById('gameplay-root'), weather: window.__openworld.weatherVisual(), npc: window.__openworld.npcPopulation(), audioBusClosed: window.__probe.bus.closed, stateReady: window.__openworld.state().ready, loaded: window.__openworld.state().streaming && window.__openworld.state().streaming.loaded }
  })
  await page.waitForTimeout(400)
  const after = await page.evaluate(() => ({ errors: window.__openworld.errors().slice(0, 5), stateReady: window.__openworld.state().ready, meshes: window.__openworldApp.scene.meshes.length }))
  samples.ga08 = { before, disposed, after }
  check('ga08.disposeNoThrowAndIdempotent', disposed.err === null && disposed.second === 'ok', JSON.stringify({ err: disposed.err, second: disposed.second }))
  check('ga08.zoneDisposedMeshesFreed', disposed.meshes < before.meshes, before.meshes + ' -> ' + disposed.meshes)
  check('ga08.zoneStreamCleared', Array.isArray(disposed.loaded) && disposed.loaded.length === 0, JSON.stringify(disposed.loaded))
  check('ga08.gameplayDomRemoved', before.gameplayRoot === true && disposed.gameplayRoot === false)
  check('ga08.weatherAndNpcReleased', before.weather === true && disposed.weather === null && before.npc === true && disposed.npc === null, JSON.stringify({ beforeWeather: before.weather, disposedWeather: disposed.weather, beforeNpc: before.npc, disposedNpc: disposed.npc }))
  check('ga08.audioBusClosed', before.audioBusClosed === false && disposed.audioBusClosed === true)
  check('ga08.stateStillReadable', disposed.stateReady === true && after.stateReady === true)
  check('ga08.noErrorsAfterDispose', after.errors.length === 0 && errors.length === 0, JSON.stringify({ api: after.errors, page: errors.slice(0, 3) }))
})

// ===========================================================================
// W-06: landmark LRU — touring 4 stations keeps <= 3 resident; evicted station reloads
// ===========================================================================
await withPage('', async (page) => {
  await page.goto(BASE + '/?zone=full&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 180000)
  check('w06.ready', ready)
  if (!ready) return
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(300)
  const ids = ['daimiao', 'daizongfang', 'guandimiao', 'yitianmen']
  const counts = []
  for (const id of ids) {
    await page.evaluate(async (sid) => { await window.__openworld.enterStation(sid) }, id)
    counts.push(await page.evaluate(() => { const o = window.__openworld; const l = o.tourSnapshot().landmark; const ss = o.siteStream(); return { n: l.stations.length, ids: l.stations.map((s) => s.stationId), loaded: l.loadedStations, resident: ss ? ss.resident : null, maxResident: ss && ss.window ? ss.window.maxResident : null } }))
  }
  samples.w06 = { counts }
  // W24 (task-142): the s-window stream is the primary residency policy (maxResident 4); the
  // LandmarkRuntime LRU is only a loose safety cap (8). Residency must stay bounded (never 26).
  check('w06.siteStreamBoundsResidency', counts.every((c) => c.n <= 8 && c.n < 26) && counts.at(-1).ids.includes('yitianmen') && counts.every((c) => !c.resident || c.resident.length <= 4), JSON.stringify(counts.map((c) => ({ ids: c.ids, n: c.n, resident: c.resident }))))
  // Re-enter an evicted station: it must reload cleanly (back to ready, not a stale/detached entry).
  await page.evaluate(async () => { await window.__openworld.enterStation('daimiao') })
  const re = await page.evaluate(() => { const o = window.__openworld; const l = o.tourSnapshot().landmark; const d = l.stations.find((s) => s.stationId === 'daimiao'); const ss = o.siteStream(); return { n: l.stations.length, status: d && d.status, lod0: d && d.lods.lod0.state, lod1: d && d.lods.lod1.state, errors: l.errors.length, resident: ss ? ss.resident.length : null } })
  check('w06.evictedStationReloads', re.n <= 8 && re.n < 26 && re.status === 'ready' && re.lod0 === 'ready' && re.lod1 === 'ready' && re.errors === 0 && (re.resident == null || re.resident <= 4), JSON.stringify(re))
})

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: summary.fail === 0, summary, checks, samples }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('BUGFIX-WORLD-AUDIO-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
