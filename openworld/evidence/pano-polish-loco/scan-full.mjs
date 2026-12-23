// pano-loco-smooth W5: full-route running glitch scanner (real app, Playwright).
// teleports across the route, runs the auto-pilot at the given speed tier and records every
// animation-state transition into jump/fall/land + the s where grounding dropped.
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
const TIER = arg('tier', 'run'); const START = Number(arg('from', '330')); const END = Number(arg('to', '9887'))
const STEP = Number(arg('step', '500')); const OUT = arg('out', resolve(ROOT, 'evidence', 'pano-polish-loco', `scan-full-${TIER}.json`))
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await (await browser.newContext({ viewport: { width: 900, height: 560 } })).newPage()
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
const waitReady = async (n = 600) => { for (let i = 0; i < n; i++) { try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await page.waitForTimeout(250) } return false }
try {
  await page.goto(BASE + '/?zone=full&vista=0&camera=third&quality=standard&tier=' + encodeURIComponent(TIER) + '&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  if (!await waitReady()) throw new Error('app not ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const app = window.__openworldApp, av = app.avatarVisual
    const p = { on: false, stateTicks: {}, trans: [], ungroundedTicks: 0, runs: [], landings: 0, lastY: undefined, maxDy: 0, curRun: null }
    window.__scan = p
    p.reset = () => { p.stateTicks = {}; p.trans = []; p.ungroundedTicks = 0; p.runs = []; p.landings = 0; p.lastY = undefined; p.maxDy = 0; p.curRun = null }
    const ou = av.updateFromPlayer.bind(av)
    av.updateFromPlayer = function (sample, dt) {
      const prev = av.currentState; const snap = ou(sample, dt)
      if (dt > 0) {
        p.stateTicks[snap.state] = (p.stateTicks[snap.state] || 0) + 1
        if (prev !== snap.state) p.trans.push({ tick: app.simTicks, s: +app.lastS.toFixed(2), from: prev, to: snap.state, g: sample.grounded !== false, vy: sample.vy, land: sample.landingSpeed })
        if (sample.grounded === false) {
          p.ungroundedTicks++
          if (!p.curRun) p.curRun = { fromTick: app.simTicks, fromS: +app.lastS.toFixed(2), n: 0 }
          p.curRun.n++; p.curRun.toS = +app.lastS.toFixed(2)
        } else if (p.curRun) { p.runs.push({ ...p.curRun }); p.curRun = null }
        const y = sample.y; if (p.lastY !== undefined) p.maxDy = Math.max(p.maxDy, Math.abs(y - p.lastY)); p.lastY = y
      }
      return snap
    }
    const ost = app.player.step.bind(app.player)
    app.player.step = function (input) { const out = ost(input); if (out.landed) p.landings++; return out }
  })
  const ranges = []
  const t0 = Date.now()
  for (let s = START; s < END; s += STEP) {
    const to = Math.min(END, s + STEP)
    await page.evaluate((x) => window.__openworld.teleportAtS(x, 0), s)
    await page.waitForTimeout(120)
    await page.evaluate(() => window.__scan.reset())
    let cur = s; let guard = 0; let fell = false
    while (cur < to - 1 && guard < 20) {
      guard++
      const r = await page.evaluate(({ to, tier }) => window.__openworld.simulate(20, { speedTier: tier, stopAt: to, traceEvery: 600 }).then((x) => ({ ok: x.ok, endS: x.endS, ticks: x.simulatedTicks, stuck: x.stuck, fallRespawns: x.fallRespawns, ung: x.ungroundedTicks })), { to, tier: TIER })
      cur = r.endS
      if (r.fallRespawns > 0 || r.stuck) { fell = true; break }
      if (r.ticks === 0) break
    }
    const sum = await page.evaluate(() => ({ stateTicks: window.__scan.stateTicks, trans: window.__scan.trans.filter((t) => ['jump','fall','land'].includes(t.to)), ungroundedTicks: window.__scan.ungroundedTicks, runs: window.__scan.runs, landings: window.__scan.landings, maxDy: window.__scan.maxDy }))
    const rec = { from: s, to, reached: cur, fell, ...sum }
    ranges.push(rec)
    console.log(s + '→' + to + ' reached=' + cur.toFixed(1) + ' ung=' + sum.ungroundedTicks + ' runs=' + sum.runs.length + ' landings=' + sum.landings + ' trans=' + sum.trans.length + ' maxDy=' + sum.maxDy.toFixed(3) + (fell ? ' FELL' : ''))
    if (errs.length) break
  }
  const out = { tier: TIER, generatedAt: new Date().toISOString(), base: BASE, ranges, ms: Date.now() - t0, errs }
  mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify(out, null, 1))
  console.log('DONE ' + OUT + ' in ' + Math.round((Date.now() - t0) / 1000) + 's')
} finally { await browser.close() }