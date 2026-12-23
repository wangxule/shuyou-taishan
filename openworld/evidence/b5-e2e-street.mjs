import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const zone = process.argv[2] || 'street'
const seconds = Number(process.argv[3] || 140)
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
const consoleErrors = []; page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) }); page.on('pageerror', (e) => consoleErrors.push(String(e).slice(0, 300)))
const t0 = Date.now()
try {
  await page.goto(BASE + '/?zone=' + zone + '&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  for (let i = 0; i < 240; i++) { try { ready = await page.evaluate(() => !!window.__openworld?.state().ready); if (ready) break } catch {} await page.waitForTimeout(250) }
  console.log('ready', ready, 'in', Date.now() - t0, 'ms')
  if (!ready) throw new Error('not ready')
  const state0 = await page.evaluate(() => window.__openworld.state())
  console.log('state0', JSON.stringify({ s: state0.s, routeMaxS: state0.routeMaxS, tick: state0.tick, kind: state0.zone }))
  const short = await page.evaluate(() => window.__openworld.simulate(3))
  console.log('short', JSON.stringify({ ok: short.ok, endS: short.endS, ticks: short.simulatedTicks, fall: short.fallRespawns }))
  const tw = Date.now()
  const walk = await page.evaluate(({ seconds, stopAt }) => window.__openworld.simulate(seconds, { stopAt, lookAhead: 1.5 }), { seconds, stopAt: state0.routeMaxS - 1 })
  const slim = { ok: walk.ok, reachedStopAt: walk.reachedStopAt, startS: walk.startS, endS: walk.endS, simulatedTicks: walk.simulatedTicks, fallRespawns: walk.fallRespawns, stuck: walk.stuck, groundedTicks: walk.groundedTicks, ungroundedTicks: walk.ungroundedTicks }
  console.log('walk', JSON.stringify(slim), 'ms', Date.now() - tw)
  if (zone === 'full' && walk.reachedStopAt) {
    await page.evaluate((at) => window.__openworld.teleportAtS(at), state0.routeMaxS - 0.7)
    const tw2 = Date.now()
    const rev = await page.evaluate(() => window.__openworld.simulate(6000, { stopAt: 1.0, lookAhead: 1.5, direction: -1 }))
    console.log('reverse', JSON.stringify({ ok: rev.ok, reachedStopAt: rev.reachedStopAt, startS: rev.startS, endS: rev.endS, simulatedTicks: rev.simulatedTicks, fallRespawns: rev.fallRespawns, stuck: rev.stuck, groundedTicks: rev.groundedTicks, ungroundedTicks: rev.ungroundedTicks }), 'ms', Date.now() - tw2)
  }
  console.log('consoleErrors', consoleErrors.length, consoleErrors.slice(0, 3).join(' | ').slice(0, 500))
} catch (e) { console.log('ERR', String(e).slice(0, 500)); console.log('consoleErrors', consoleErrors.slice(0, 5).join(' | ').slice(0, 1000)) }
finally { await browser.close() }