// pano-loco-smooth W5 repro/regression probe: drives the real app's fixed 60 Hz simulation
// via Playwright, wrapping avatar.updateFromPlayer + player.step in-page (no app.ts change) to
// capture per-tick animation states, landing/jump transitions and grounding dropouts.
// Usage: node evidence/pano-polish-loco/probe-loco.mjs --from 8251 --to 8890 --tier run
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const argv = process.argv.slice(2)
const arg = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : dflt }
const FROM = Number(arg('from', '0'))
const TO = Number(arg('to', '400'))
const TIER = arg('tier', 'run')
const DIR = Number(arg('dir', '1'))
const LOOKAHEAD = Number(arg('lookAhead', '4'))
const OUT = arg('out', resolve(ROOT, 'evidence', 'pano-polish-loco', `trace-${Math.round(FROM)}-${Math.round(TO)}-${TIER}.json`))
const MAX_SECONDS = Number(arg('seconds', '240'))
const traceEvery = Number(arg('traceEvery', '60'))

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1100, height: 700 } })
const page = await context.newPage()
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
const waitReady = async (n = 600) => { for (let i = 0; i < n; i++) { try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await page.waitForTimeout(250) } return false }

try {
  await page.goto(BASE + '/?zone=full&vista=0&camera=third&quality=standard&tier=' + encodeURIComponent(TIER) + '&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  console.log('ready=' + ready)
  if (!ready) throw new Error('app not ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(400)
  // install in-page per-tick probe (wraps the app's own avatar + player step; restores on demand)
  await page.evaluate(() => {
    const app = window.__openworldApp
    if (!app) throw new Error('no __openworldApp')
    const av = app.avatarVisual
    if (!av) throw new Error('no avatarVisual')
    const probe = { totalTicks: 0, stateTicks: {}, transitions: [], ungroundedRuns: [], ungroundedTicks: 0, jumpEvents: [], landingEvents: [], maxAbsDy: 0, dySamples: [], run: null }
    window.__probe = probe
    probe.reset = () => { probe.totalTicks = 0; probe.stateTicks = {}; probe.transitions = []; probe.ungroundedTicks = 0; probe.ungroundedRuns = []; probe.jumpEvents = []; probe.landingEvents = []; probe.maxAbsDy = 0; probe.dySamples = []; delete probe.openRun; delete probe.lastY }
    probe.summary = () => {
      const runs = probe.ungroundedRuns.map((r) => ({ fromTick: r.fromTick, toTick: r.toTick, ticks: r.ticks, fromS: r.fromS, toS: r.s1 }))
      return { totalTicks: probe.totalTicks, stateTicks: probe.stateTicks, transitionCount: probe.transitions.length,
        transitions: probe.transitions, ungroundedTicks: probe.ungroundedTicks, ungroundedRuns: runs,
        jumpEvents: probe.jumpEvents, landingEvents: probe.landingEvents, maxAbsDy: probe.maxAbsDy, dySamples: probe.dySamples.slice(0, 100), lastTransition: probe.transitions.slice(-30) }
    }
    const origUpdate = av.updateFromPlayer.bind(av)
    av.updateFromPlayer = function (sample, dt) {
      const prev = av.currentState
      const snap = origUpdate(sample, dt)
      if (dt > 0) {
        probe.totalTicks += 1
        probe.stateTicks[snap.state] = (probe.stateTicks[snap.state] || 0) + 1
        if (prev !== snap.state) {
          probe.transitions.push({ tick: app.simTicks, s: Number(app.lastS.toFixed(2)), from: prev, to: snap.state, clip: snap.clip,
            grounded: sample.grounded !== false, vy: sample.vy, y: Number(sample.y?.toFixed(3)), airTime: sample.airTime, landed: sample.landed === true,
            landingSpeed: sample.landingSpeed, stateTime: snap.stateTime })
        }
        if (sample.grounded === false) {
          probe.ungroundedTicks += 1
          if (!probe.openRun) probe.openRun = { fromTick: app.simTicks, fromS: Number(app.lastS.toFixed(2)) }
          probe.openRun.toTick = app.simTicks; probe.openRun.s1 = Number(app.lastS.toFixed(2)); probe.openRun.ticks = probe.openRun.toTick - probe.openRun.fromTick + 1
        } else if (probe.openRun) { probe.ungroundedRuns.push({ ...probe.openRun }); probe.openRun = null }
        const y = sample.y
        if (probe.lastY !== undefined && Number.isFinite(y)) { const dy = Math.abs(y - probe.lastY); if (dy > probe.maxAbsDy) probe.maxAbsDy = dy; if (dy > 0.05) probe.dySamples.push({ tick: app.simTicks, s: Number(app.lastS.toFixed(2)), dy: +(y - probe.lastY).toFixed(4) }) }
        if (Number.isFinite(y)) probe.lastY = y
      }
      return snap
    }
    const origStep = app.player.step.bind(app.player)
    app.player.step = function (input) {
      const out = origStep(input)
      if (out.landed && input && (input.forward !== 0 || input.strafe !== 0)) {
        probe.landingEvents.push({ tick: out.tick, s: Number(app.lastS.toFixed(2)), landingSpeed: out.landingSpeed, airTime: out.airTime, y: Number(out.y.toFixed(3)) })
      }
      return out
    }
  })
  // teleport to FROM and let the capsule settle
  await page.evaluate((s) => window.__openworld.teleportAtS(s, 0), FROM)
  await page.waitForTimeout(200)
  await page.evaluate(() => window.__probe.reset())
  // walk in chunks until TO
  let state = await page.evaluate(() => window.__openworld.state())
  console.log('start s=' + state.s.toFixed(1) + ' y=' + state.y.toFixed(2) + ' tier=' + state.speedTier)
  let remaining = MAX_SECONDS
  let lastS = state.s
  while (remaining > 0.01 && (DIR > 0 ? lastS < TO - 0.5 : lastS > TO + 0.5)) {
    const chunk = Math.min(20, remaining)
    const r = await page.evaluate(({ chunk, to, tier, traceEvery, dir, la }) => window.__openworld.simulate(chunk, Object.assign({ stopAt: to, traceEvery, direction: dir, lookAhead: la }, tier === 'legacy' ? {} : { speedTier: tier })).then((res) => ({ ok: res.ok, endS: res.endS, ticks: res.simulatedTicks, ungroundedTicks: res.ungroundedTicks, groundedTicks: res.groundedTicks, stuck: res.stuck, stuckAtS: res.stuckAtS, fallRespawns: res.fallRespawns })), { chunk, to: TO, tier: TIER, traceEvery, dir: DIR, la: LOOKAHEAD })
    remaining -= chunk
    lastS = r.endS
    if (r.stuck || r.fallRespawns > 0) { console.log('chunk stopped: ' + JSON.stringify(r)); break }
  }
  const summary = await page.evaluate(() => window.__probe.summary())
  const finalState = await page.evaluate(() => window.__openworld.state())
  const avatar = await page.evaluate(() => { const a = window.__openworld.avatar(); return a ? { state: a.state, clip: a.clip, airborne: a.airborne, transitions: a.transitions } : null })
  const result = { from: FROM, to: TO, tier: TIER, dir: DIR, generatedAt: new Date().toISOString(), base: BASE, finalS: finalState.s, finalState: { jumpCount: finalState.jumpCount, landingCount: finalState.landingCount, grounded: finalState.grounded }, avatar, summary, consoleErrors, pageErrors }
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(result, null, 1))
  const st = summary.stateTicks
  console.log(JSON.stringify({ totalTicks: summary.totalTicks, stateTicks: st, transitionCount: summary.transitionCount, ungroundedTicks: summary.ungroundedTicks, ungroundedRuns: summary.ungroundedRuns.length, landingEvents: summary.landingEvents.length, maxAbsDy: summary.maxAbsDy, jumpCount: finalState.jumpCount, landingCount: finalState.landingCount, file: OUT }, null, 1))
  console.log('transitions sample:', JSON.stringify(summary.transitions.slice(0, 30)))
  console.log('transitions non-loco:', JSON.stringify(summary.transitions.filter((t) => ['jump', 'fall', 'land'].includes(t.to) || ['jump', 'fall', 'land'].includes(t.from)).slice(0, 40)))
  console.log('consoleErrors=' + consoleErrors.length + ' pageErrors=' + pageErrors.length)
} finally {
  await browser.close()
}