/**
 * B3 WorldStreamer v2 e2e probe (dev server or preview).
 * M4: the WorldStreamer route runtime is the default path for all zones; ?streamer=v2 is accepted
 * but no longer required. Reads the canonical world.v2.json (which now carries route.streaming).
 *
 * Covers: street + stairs parity walks, gate-first event order, reset eviction,
 * injected 500 -> 3 attempts -> freeze -> retryStreaming -> resume, and a
 * real-frame (rAF + keyboard) boundary crossing measuring prefetch lead.
 *
 * Usage: node tests/probe-streamer-v2.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes test-results/b3-streamer-v2-e2e.json and evidence/b3-streamer-v2-e2e.json.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'test-results')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const { chromium } = await import(PW)
const world = JSON.parse(await readFile(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const streetRoute = world.routes.find((r) => r.id === 'street')
const stairsRoute = world.routes.find((r) => r.id === 'stairs')
const streetC = streetRoute.cells.find((c) => c.id === 'street-c')
const checks = []
const check = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  executablePath: EXE, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'],
})
const report = { generatedAt: new Date().toISOString(), base: BASE, worldContentHash: world.contentHash, checks, street: {}, stairs: {}, failure: {}, realtime: {} }

async function newPage(zone) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = { console: [], page: [] }
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(m.text().slice(0, 400)) })
  page.on('pageerror', (e) => errors.page.push(String(e).slice(0, 800)))
  await page.goto(`${BASE}/?zone=${zone}&quality=standard&streamer=v2&run=${Date.now()}`, { waitUntil: 'domcontentloaded' })
  let ready = false
  const t0 = Date.now()
  while (Date.now() - t0 < 60000) { ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false); if (ready) break; await page.waitForTimeout(150) }
  return { ctx, page, errors, ready, wallReadyMs: Date.now() - t0 }
}

// ---------------------------------------------------------------------------
// A. street v2: parity walk, gate-first event order, max concurrency, reset eviction
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready, wallReadyMs } = await newPage('street')
  check('street/boot ready', ready, { wallReadyMs })
  let maxActive = 0
  if (ready) {
    for (let i = 0; i < 25; i++) {
      const a = await page.evaluate(() => window.__openworld.streamer()?.active ?? 0)
      maxActive = Math.max(maxActive, a)
      await page.waitForTimeout(120)
    }
    await page.waitForTimeout(1200)
    const before = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { state: s, snap: { loaded: sn.loaded, visualLoaded: sn.visualLoaded, desired: sn.desired, counters: sn.counters, events: sn.events.map((e) => ({ type: e.type, cellId: e.cellId, layer: e.layer, band: e.band, at: e.at })) } } })
    check('street/v2 mode + no errors at boot', before.state.streaming?.mode === 'v2' && before.state.streaming?.loaded.includes('street-a') && before.state.streaming?.visualLoaded.includes('street-a'), { loaded: before.state.streaming?.loaded, visual: before.state.streaming?.visualLoaded })
    check('street/maxConcurrent <= 2 observed', maxActive <= 2, { maxActive })
    const ev = before.snap.events
    const loadedIdx = new Map(ev.map((e, i) => e.type === 'cell.loaded' ? [e.cellId, i] : null).filter(Boolean))
    const visualStarts = ev.filter((e) => e.type === 'layer.start' && e.layer === 'visual')
    const gateBeforeVisual = visualStarts.length > 0 && visualStarts.every((e) => {
      const li = loadedIdx.get(e.cellId)
      const vi = ev.findIndex((x) => x.type === 'layer.start' && x.layer === 'visual' && x.cellId === e.cellId)
      return li !== undefined && li < vi
    })
    check('street/gate-first event order (cell.loaded before first visual start)', gateBeforeVisual, { loadedIdx: [...loadedIdx.entries()], visualCells: ev.filter((e) => e.type === 'layer.start' && e.layer === 'visual').map((e) => e.cellId) })
    await page.evaluate(() => window.__openworld.startForTest())
    const shortR = await page.evaluate(() => window.__openworld.simulate(3))
    check('street/simulate(3) ok', shortR.ok && shortR.fallRespawns === 0, { endS: shortR.endS, ticks: shortR.simulatedTicks })
    const walk = await page.evaluate(() => window.__openworld.simulate(140, { stopAt: window.__openworld.state().routeMaxS - 1 }))
    check('street/walk to end ok (0 falls)', walk.ok && walk.reachedStopAt && walk.fallRespawns === 0, { startS: walk.startS, endS: walk.endS, ticks: walk.simulatedTicks })
    const afterWalk = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { loaded: s.streaming.loaded, visual: s.streaming.visualLoaded, pending: s.streaming.pending, loadedBytes: s.streaming.loadedBytes, counters: sn.counters, failed: sn.failed, evicted: sn.events.filter((e) => e.type === 'cell.evicted').map((e) => e.cellId + ':' + e.reason) } })
    check('street/after walk: street-c gate loaded, no failures, 0 retries', afterWalk.loaded.includes('street-c') && afterWalk.failed.length === 0 && afterWalk.counters.retries === 0, afterWalk)
    report.street = { wallReadyMs, maxActive, short: { ok: shortR.ok, endS: shortR.endS, ticks: shortR.simulatedTicks }, walk: { ok: walk.ok, startS: walk.startS, endS: walk.endS, ticks: walk.simulatedTicks, fallRespawns: walk.fallRespawns }, afterWalk }
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__openworld.reset())
    let evictedC = false; let resetSnap = null
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(300)
      resetSnap = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { s: s.s, loaded: s.streaming.loaded, visual: s.streaming.visualLoaded, loadedBytes: s.streaming.loadedBytes, evicted: sn.events.filter((e) => e.type === 'cell.evicted').map((e) => e.cellId + ':' + e.reason) } })
      if (resetSnap.evicted.some((x) => x.startsWith('street-c'))) { evictedC = true; break }
    }
    check('street/reset eventually evicts old street-c (teleport hold + grace)', evictedC && resetSnap.loaded.length <= 2 && !resetSnap.loaded.includes('street-c'), resetSnap)
    const walk2 = await page.evaluate(() => window.__openworld.simulate(140, { stopAt: window.__openworld.state().routeMaxS - 1 }))
    check('street/walk after reset ok', walk2.ok && walk2.fallRespawns === 0, { ticks: walk2.simulatedTicks, endS: walk2.endS })
    report.street.reset = { evictedC, snap: resetSnap, walk2: { ok: walk2.ok, ticks: walk2.simulatedTicks, endS: walk2.endS } }
    check('street/0 console+page errors (normal path)', errors.console.length === 0 && errors.page.length === 0, errors)
  }
  report.street.errors = errors
  await ctx.close()
}

// ---------------------------------------------------------------------------
// B. stairs v2 parity
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready, wallReadyMs } = await newPage('stairs')
  check('stairs/boot ready', ready, { wallReadyMs })
  if (ready) {
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__openworld.startForTest())
    const shortR = await page.evaluate(() => window.__openworld.simulate(3))
    const walk = await page.evaluate(() => window.__openworld.simulate(65, { stopAt: 8340 }))
    check('stairs/simulate(3) + walk 8340 ok (0 falls)', shortR.ok && walk.ok && walk.reachedStopAt && walk.fallRespawns === 0, { ticks: walk.simulatedTicks, endS: walk.endS })
    const st = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { loaded: s.streaming.loaded, visual: s.streaming.visualLoaded, pending: s.streaming.pending, loadedBytes: s.streaming.loadedBytes, counters: sn.counters, failed: sn.failed } })
    check('stairs/v2 state sane after walk', st.failed.length === 0 && st.loaded.includes('stairs-01') && st.counters.retries === 0, st)
    check('stairs/0 console+page errors (normal path)', errors.console.length === 0 && errors.page.length === 0, errors)
    report.stairs = { wallReadyMs, short: { ok: shortR.ok, endS: shortR.endS }, walk: { ok: walk.ok, startS: walk.startS, endS: walk.endS, ticks: walk.simulatedTicks, fallRespawns: walk.fallRespawns }, afterWalk: st }
  }
  report.stairs.errors = errors
  await ctx.close()
}

// ---------------------------------------------------------------------------
// C. injected 500: 3 attempts -> cell.failed -> simulate freeze -> retryStreaming -> resume
// ---------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 800)))
  let blocked = 0
  await page.route('**/street-b.collider-proxy.json', (route) => { blocked++; return route.fulfill({ status: 500, contentType: 'text/plain', body: 'injected 500' }) })
  await page.goto(`${BASE}/?zone=street&quality=standard&streamer=v2&run=${Date.now()}`, { waitUntil: 'domcontentloaded' })
  let ready = false
  for (let i = 0; i < 400; i++) { ready = await page.evaluate(() => !!window.__openworld?.state().ready).catch(() => false); if (ready) break; await page.waitForTimeout(150) }
  check('failure/boot ready despite street-b collision 500', ready, { blocked })
  let failedSnap = null
  for (let i = 0; i < 60; i++) {
    failedSnap = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { failed: s.streaming.failed, counters: sn.counters, events: sn.events.filter((e) => e.type === 'layer.failed' || e.type === 'cell.failed').map((e) => ({ type: e.type, cellId: e.cellId, layer: e.layer, attempt: e.attempt, attempts: e.attempts, code: e.code, terminal: e.terminal })) } })
    if (failedSnap.failed.length) break
    await page.waitForTimeout(250)
  }
  const hit = failedSnap.failed.find((f) => f.cellId === 'street-b' && f.layer === 'collision')
  check('failure/street-b collision failed after exactly 3 attempts (no 60Hz retry storm)', !!hit && hit.attempts === 3 && blocked === 3, { hit, blocked, counters: failedSnap.counters })
  check('failure/terminal cell.failed emitted + retry backoff observed', failedSnap.events.some((e) => e.type === 'cell.failed' && e.cellId === 'street-b') && failedSnap.counters.retries === 2, failedSnap.events)
  await page.evaluate(() => window.__openworld.startForTest())
  const frozen = await page.evaluate(async () => { try { const r = await window.__openworld.simulate(60); return { threw: false, endS: r.endS } } catch (e) { return { threw: true, message: String(e && e.message || e), name: e && e.name } } })
  const frozenState = await page.evaluate(() => { const s = window.__openworld.state(); return { s: s.s, fallRespawns: s.fallRespawns, loaded: s.streaming.loaded, failed: s.streaming.failed } })
  check('failure/simulate rejects at the gate and freezes without fallRespawn', frozen.threw && frozenState.s >= 1733 && frozenState.s < 1740 && frozenState.fallRespawns === 0, { frozen, state: frozenState })
  await page.unroute('**/street-b.collider-proxy.json')
  const retried = await page.evaluate(() => window.__openworld.retryStreaming('street-b'))
  let recoveredSnap = null
  for (let i = 0; i < 40; i++) { await page.waitForTimeout(200); recoveredSnap = await page.evaluate(() => { const s = window.__openworld.state(); return { loaded: s.streaming.loaded, failed: s.streaming.failed, visualLoaded: s.streaming.visualLoaded } }); if (recoveredSnap.failed.length === 0 && recoveredSnap.loaded.includes('street-b')) break }
  check('failure/retryStreaming clears failure and loads street-b', retried === true && recoveredSnap.failed.length === 0 && recoveredSnap.loaded.includes('street-b'), recoveredSnap)
  const resumed = await page.evaluate(async () => { try { const r = await window.__openworld.simulate(140, { stopAt: window.__openworld.state().routeMaxS - 1 }); return { ok: r.ok, reached: r.reachedStopAt, endS: r.endS, ticks: r.simulatedTicks, fall: r.fallRespawns } } catch (e) { return { ok: false, message: String(e && e.message || e) } } })
  check('failure/simulate resumes after retry and reaches the end', resumed.ok && resumed.reached === true && resumed.endS >= 1896 && resumed.fall === 0, resumed)
  check('failure/0 page errors', pageErrors.length === 0, pageErrors)
  report.failure = { blocked, hit, frozen, frozenState, retried, recoveredSnap, resumed, pageErrors }
  await ctx.close()
}

// ---------------------------------------------------------------------------
// D. real-frame (rAF) keyboard boundary crossing: prefetch lead before the boundary
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready } = await newPage('street')
  check('realtime/boot ready', ready)
  if (ready) {
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__openworld.teleportAtS(1750))
    await page.waitForTimeout(800)
    await page.click('#start-btn')
    await page.waitForTimeout(500)
    const locked = await page.evaluate(() => document.pointerLockElement?.id === 'view')
    await page.keyboard.down('KeyW')
    const samples = []
    let firstC = null
    const t0 = Date.now()
    while (Date.now() - t0 < 30000) {
      const st = await page.evaluate(() => { const s = window.__openworld.state(); return { s: s.s, loaded: s.streaming.loaded, visual: s.streaming.visualLoaded, desired: s.streaming.desired, pending: s.streaming.pending, fall: s.fallRespawns } })
      samples.push({ t: Date.now() - t0, ...st })
      if (!firstC && st.loaded.includes('street-c')) firstC = { t: Date.now() - t0, s: st.s }
      if (st.s > 1790) break
      await page.waitForTimeout(100)
    }
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(800)
    const after = await page.evaluate(() => { const s = window.__openworld.state(); const sn = window.__openworld.streamer(); return { s: s.s, loaded: s.streaming.loaded, visual: s.streaming.visualLoaded, fall: s.fallRespawns, evicted: sn.events.filter((e) => e.type === 'cell.evicted').map((e) => e.cellId + ':' + e.reason), loadedEvents: sn.events.filter((e) => e.type === 'cell.loaded' || e.type === 'cell.visualReady').map((e) => e.type + ':' + e.cellId), counters: sn.counters } })
    const lead = firstC ? +(streetC.s[0] - firstC.s).toFixed(2) : null
    check('realtime/keyboard pointer lock + crossed the street-c boundary', locked && after.s > 1790, { locked, s: after.s })
    check('realtime/street-c gate loaded BEFORE its boundary (prefetch lead > 40 m)', !!firstC && lead > 40, { firstC, leadM: lead })
    check('realtime/street-c visual ready while walking, no fallRespawn, old street-a evicted', after.visual.includes('street-c') && after.fall === 0 && after.evicted.some((x) => x.startsWith('street-a')) && samples.every((x) => x.fall === 0), { after })
    check('realtime/0 console+page errors', errors.console.length === 0 && errors.page.length === 0, errors)
    report.realtime = { locked, samples: samples.length, firstC, leadM: lead, after, boundaryS: streetC.s[0] }
  }
  report.realtime.errors = errors
  await ctx.close()
}

await browser.close()
report.passed = checks.filter((c) => c.pass).length
report.failed = checks.filter((c) => !c.pass).length
report.ok = report.failed === 0
await writeFile(resolve(OUT, 'b3-streamer-v2-e2e.json'), JSON.stringify(report, null, 2) + '\n')
await writeFile(resolve(ROOT, 'evidence', 'b3-streamer-v2-e2e.json'), JSON.stringify(report, null, 2) + '\n')
console.log(`\nB3 V2 E2E: ${report.passed}/${checks.length} checks passed, failed=${report.failed}`)
process.exit(report.ok ? 0 : 1)
