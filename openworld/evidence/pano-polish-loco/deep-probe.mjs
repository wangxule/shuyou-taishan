// deep probe: per-tick support/manifold details around grounding dropouts (real app, Playwright).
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
const FROM = Number(arg('from', '8251')); const TO = Number(arg('to', '8340')); const TIER = arg('tier', 'run')
const OUT = arg('out', resolve(ROOT, 'evidence', 'pano-polish-loco', 'deep.json'))
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage()
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 500)))
const waitReady = async (n = 600) => { for (let i = 0; i < n; i++) { try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await page.waitForTimeout(250) } return false }
try {
  await page.goto(BASE + '/?zone=full&vista=0&camera=third&quality=standard&tier=' + encodeURIComponent(TIER) + '&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  if (!await waitReady()) throw new Error('not ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const app = window.__openworldApp, ctrl = app.player.controller, av = app.avatarVisual
    const d = { rows: [], anim: [], cur: null, tick: 0 }
    window.__deep = d
    const sm = (v) => ({ x: +v.x.toFixed(4), y: +v.y.toFixed(4), z: +v.z.toFixed(4) })
    const oc = ctrl.checkSupport.bind(ctrl)
    ctrl.checkSupport = function (dt, dir) {
      const r = oc(dt, dir)
      const c = d.cur; if (c) {
        c.support = r.supportedState; c.normalY = r.averageSurfaceNormal ? +r.averageSurfaceNormal.y.toFixed(4) : null
        c.manifold = ctrl._manifold.map((m) => ({ d: +m.distance.toFixed(4), ny: +m.normal.y.toFixed(3), x: +m.position.x.toFixed(3), y: +m.position.y.toFixed(3), z: +m.position.z.toFixed(3) }))
        c.pos0 = sm(ctrl._position); c.vel0 = sm(ctrl._velocity)
      }
      return r
    }
    const oi = ctrl.integrate.bind(ctrl)
    ctrl.integrate = function (dt, si, grav) {
      oi(dt, si, grav)
      const c = d.cur; if (c) { c.pos1 = sm(ctrl._position); c.vel1 = sm(ctrl._velocity); c.manifoldAfter = ctrl._manifold.length; c.manifoldAfterD = ctrl._manifold.map((m) => +m.distance.toFixed(4)) }
    }
    const os = app.player.step.bind(app.player)
    app.player.step = function (input) {
      const c = { tick: app.simTicks + 1, input: input && input.forward !== undefined ? { f: input.forward, yaw: input.yaw } : null }
      d.cur = c
      const out = os(input)
      c.snap = { grounded: out.grounded, vy: +out.vy.toFixed(4), y: +out.y.toFixed(4), landed: out.landed, landingSpeed: out.landingSpeed, airTime: out.airTime, speed: +out.speed.toFixed(3) }
      c.playerVy = +app.player.vy.toFixed(4); c.playerGrounded = app.player.grounded
      d.rows.push(c); d.cur = null
      return out
    }
    const ou = av.updateFromPlayer.bind(av)
    av.updateFromPlayer = function (sample, dt) { const s0 = av.currentState; const snap = ou(sample, dt); if (dt > 0) d.anim.push({ tick: app.simTicks, s: +app.lastS.toFixed(2), state: snap.state, prev: s0, clip: snap.clip }); return snap }
  })
  await page.evaluate((s) => window.__openworld.teleportAtS(s, 0), FROM)
  await page.waitForTimeout(200)
  await page.evaluate(() => { window.__deep.rows.length = 0; window.__deep.anim.length = 0 })
  const r = await page.evaluate(({ to, tier }) => window.__openworld.simulate(90, { speedTier: tier, stopAt: to, traceEvery: 600 }).then((x) => ({ ok: x.ok, endS: x.endS, ticks: x.simulatedTicks })), { to: TO, tier: TIER })
  const deep = await page.evaluate(() => ({ rows: window.__deep.rows, anim: window.__deep.anim }))
  mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify(deep))
  const badTicks = deep.rows.filter((r) => r.snap && r.snap.grounded === false && r.tick > 40).map((r) => r.tick)
  console.log('sim', JSON.stringify(r), 'rows', deep.rows.length, 'badTicks', JSON.stringify(badTicks))
  for (const bt of badTicks.slice(0, 4)) {
    console.log('=== around tick ' + bt + ' ===')
    for (const row of deep.rows.filter((x) => x.tick >= bt - 3 && x.tick <= bt + 4)) {
      const a = deep.anim.find((x) => x.tick === row.tick)
      console.log(JSON.stringify({ tick: row.tick, s: a?.s, st: a?.state, sup: row.support, snap: row.snap, p0: row.pos0, p1: row.pos1, v0: row.vel0, v1: row.vel1, m: row.manifold, ma: row.manifoldAfterD, py: row.playerVy }))
    }
  }
  console.log('errs', errs.length)
} finally { await browser.close() }