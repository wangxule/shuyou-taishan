/**
 * P0 gate matrix: street/stairs × WebGPU-high/WebGL2-standard, on the real
 * Chrome GPU path (headless new). It records load, input, through-walk and
 * steady-state frame metrics. Run with the dev server at :4180.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'test-results')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const THROTTLE = process.env.THROTTLE === '1'
const LABEL = process.env.RESULT_LABEL || (THROTTLE ? 'throttled' : 'dev')
// B3 M4: the WorldStreamer v2 route runtime is the DEFAULT path for every zone; the old
// legacy streetWorld/stairsWorld path is retired, so the matrix always runs on v2.
const STREAMER = 'v2'
const STREAMER_QS = ''
const { chromium } = await import(PW)

const CASES = [
  { zone: 'street', quality: 'standard' },
  { zone: 'street', quality: 'high' },
  { zone: 'stairs', quality: 'standard' },
  { zone: 'stairs', quality: 'high' },
]

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'],
})

const results = []
for (const c of CASES) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 600)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 1000)))
  if (THROTTLE) {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 30, downloadThroughput: 50 * 1024 * 1024 / 8, uploadThroughput: 20 * 1024 * 1024 / 8,
    })
  }
  const url = `${BASE}/?zone=${c.zone}&quality=${c.quality}&run=${Date.now()}${STREAMER_QS}`
  const tGoto = Date.now()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  let ready = false
  while (Date.now() - tGoto < 60000) {
    ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)
    if (ready) break
    await page.waitForTimeout(100)
  }
  const wallReadyMs = Date.now() - tGoto
  if (!ready) {
    results.push({ ...c, ok: false, stage: 'boot', wallReadyMs, consoleErrors, pageErrors })
    await page.screenshot({ path: resolve(OUT, `p0-${c.zone}-${c.quality}-failed.png`) }).catch(() => {})
    await context.close()
    continue
  }
  const loaded = await page.evaluate(() => ({ state: window.__openworld.state(), errors: window.__openworld.errors() }))
  await page.waitForTimeout(1200)
  await page.screenshot({ path: resolve(OUT, `p0-${c.zone}-${c.quality}-start.png`) })

  // Real user path: click start -> pointer lock -> keyboard walk for 1.2 s.
  await page.click('#start-btn')
  await page.waitForTimeout(400)
  const locked = await page.evaluate(() => document.pointerLockElement?.id === 'view')
  const sBeforeKey = await page.evaluate(() => window.__openworld.state().s)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1200)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(250)
  const afterKey = await page.evaluate(() => window.__openworld.state())
  await page.screenshot({ path: resolve(OUT, `p0-${c.zone}-${c.quality}-hud.png`) })

  // Steady-state frame sampling (no JS simulation blocking in this window).
  await page.waitForTimeout(6000)
  const perf = await page.evaluate(() => window.__openworld.perf())

  // Deterministic fixed-tick validation (same PlayerController + colliders).
  await page.evaluate(() => window.__openworld.reset())
  await page.evaluate(() => window.__openworld.startForTest())
  const short = await page.evaluate(() => window.__openworld.simulate(3))
  const target = c.zone === 'stairs' ? 8340 : (loaded.state.routeMaxS - 1)
  const seconds = c.zone === 'stairs' ? 65 : 140
  const walk = await page.evaluate(({ seconds, target }) => window.__openworld.simulate(seconds, { stopAt: target }), { seconds, target })
  const endState = await page.evaluate(() => window.__openworld.state())
  const streamAfter = endState.streaming
  const streamerSnap = await page.evaluate(() => window.__openworld.streamer?.() ?? null).catch(() => null)
  await page.screenshot({ path: resolve(OUT, `p0-${c.zone}-${c.quality}-end.png`) })
  const apiErrors = await page.evaluate(() => window.__openworld.errors())

  const summary = {
    ...c,
    ok: walk.ok && locked && short.ok && walk.fallRespawns === 0 && pageErrors.length === 0 && consoleErrors.length === 0 && apiErrors.length === 0,
    wallReadyMs,
    appReadyMs: loaded.state.timeToReadyMs,
    locked,
    backend: loaded.state.quality.backend,
    tier: loaded.state.quality.tier,
    gpuAdapter: loaded.state.quality.gpuAdapter ?? null,
    fallbackReason: loaded.state.quality.reason ?? null,
    stats: loaded.state.stats,
    keyboard: { sBefore: +sBeforeKey.toFixed(2), sAfter: +afterKey.s.toFixed(2), movedM: +(afterKey.s - sBeforeKey).toFixed(2), locked, yaw: afterKey.yaw },
    perf,
    sim: {
      short: { ok: short.ok, startS: short.startS, endS: short.endS, simulatedTicks: short.simulatedTicks, groundedTicks: short.groundedTicks, ungroundedTicks: short.ungroundedTicks },
      walk: { ok: walk.ok, reachedStopAt: walk.reachedStopAt, startS: walk.startS, endS: walk.endS, requestedSeconds: walk.requestedSeconds, simulatedTicks: walk.simulatedTicks, minY: walk.minY, maxY: walk.maxY, groundedTicks: walk.groundedTicks, ungroundedTicks: walk.ungroundedTicks, fallRespawns: walk.fallRespawns, tail: walk.trace.slice(-4) },
    },
    streamingAfterWalk: streamAfter ? { current: streamAfter.current, loaded: streamAfter.loaded, pending: streamAfter.pending, loadedBytes: streamAfter.loadedBytes, events: streamAfter.events?.slice(-24) ?? null } : null,
    streamer: STREAMER,
    streamerSnapshotAfterWalk: streamerSnap ? { loaded: streamerSnap.loaded, visualLoaded: streamerSnap.visualLoaded, desired: streamerSnap.desired, active: streamerSnap.active, peakBytes: streamerSnap.peakBytes, counters: streamerSnap.counters, failed: streamerSnap.failed } : null,
    consoleErrors, pageErrors, apiErrors,
  }
  results.push(summary)
  console.log(JSON.stringify({ case: `${c.zone}/${c.quality}`, ok: summary.ok, backend: summary.backend, wallReadyMs, appReadyMs: summary.appReadyMs, keyboardMovedM: summary.keyboard.movedM, perf, walk: summary.sim.walk, errors: summary.consoleErrors.length + summary.pageErrors.length + summary.apiErrors.length }))
  await context.close()
}

await writeFile(resolve(OUT, `p0-matrix-${LABEL}.json`), JSON.stringify({ generatedAt: new Date().toISOString(), streamer: STREAMER, throttle: THROTTLE ? '50 Mbps down / 20 Mbps up / 30 ms latency' : null, base: BASE, results }, null, 2) + '\n')
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} cases passed; failed=${failed.length}`)
if (failed.length) process.exitCode = 1
