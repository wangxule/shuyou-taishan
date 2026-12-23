import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const BASE = 'http://127.0.0.1:4180'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) }); page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
try {
  await page.goto(BASE + '/?zone=full&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 240; i++) { if (await page.evaluate(() => !!window.__openworld?.state().ready).catch(() => false)) break; await page.waitForTimeout(250) }
  const s0 = await page.evaluate(() => window.__openworld.state())
  const stopS = s0.routeMaxS - 0.7
  const fwd = await page.evaluate((stopAt) => window.__openworld.simulate(6000, { stopAt, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reachedStopAt: r.reachedStopAt, startS: r.startS, endS: r.endS, simulatedTicks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck })), stopS)
  console.log('forward', JSON.stringify(fwd))
  await page.evaluate((s) => window.__openworld.teleportAtS(s), stopS)
  await page.waitForTimeout(400)
  const rev = await page.evaluate(() => window.__openworld.simulate(6000, { stopAt: 1.0, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reachedStopAt: r.reachedStopAt, startS: r.startS, endS: r.endS, simulatedTicks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck })))
  console.log('reverse', JSON.stringify(rev))
  console.log('errors', errors.length)
} catch (e) { console.log('ERR', String(e).slice(0, 500)) }
finally { await browser.close() }
