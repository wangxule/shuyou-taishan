import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
await page.goto('http://127.0.0.1:4180/?zone=street&quality=standard', { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 200; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)) break; await page.waitForTimeout(200) }

const res = await page.evaluate(() => {
  const app = window.__openworldApp
  const g = app.zone.guide
  const out = { controllerKeys: Object.keys(app.player.controller), cases: [] }
  function run(label, s0, yawFn, strafe = 0, secs = 6, jump = false) {
    app.teleportAtS(s0)
    const r = { label, s0, start: app.state().s, traces: [], supportStates: {} }
    for (let i = 0; i < secs * 60; i++) {
      const feet = app.player.feet
      const near = g.nearest(feet.x, feet.z, r.start)
      const yaw = yawFn(feet, near, i)
      const snap = app.player.step({ forward: 1, strafe, run: false, jump: jump && i === 120, yaw })
      if (i % 30 === 29) {
        const nn = g.nearest(snap.x, snap.z, near.s)
        r.traces.push({ t: (i + 1) / 60, s: +nn.s.toFixed(1), x: +snap.x.toFixed(2), y: +snap.y.toFixed(2), z: +snap.z.toFixed(2), lat: +nn.lateral.toFixed(2), g: snap.grounded, v: +snap.speed.toFixed(2) })
      }
    }
    r.end = app.state().s
    r.last = r.traces[r.traces.length - 1]
    out.cases.push(r)
  }
  const tangentYaw = (f, n) => Math.atan2(n.tx, n.tz)
  const headingToAhead = (a) => (f, n) => Math.atan2(g.atS(Math.min(g.sMax, n.s + a)).x - f.x, g.atS(Math.min(g.sMax, n.s + a)).z - f.z)
  run('tangent@1874.6', 1874.6, tangentYaw)
  run('tangent@1860', 1860, tangentYaw)
  for (const a of [1, 2, 3, 4, 5, 6, 7, 8, 10]) run('ahead@1874.6 a=' + a, 1874.6, headingToAhead(a))
  run('ahead@1860 a=4', 1860, headingToAhead(4))
  run('ahead@1860 a=8', 1860, headingToAhead(8))
  run('tangent@1874.6 strafeL', 1874.6, tangentYaw, -1)
  run('tangent@1874.6 strafeR', 1874.6, tangentYaw, 1)
  run('tangent@1874.6 jump', 1874.6, tangentYaw, 0, 8, true)
  // try direct teleport at later s
  for (const s of [1878, 1880, 1883, 1888, 1890, 1893]) run('tangent@' + s, s, tangentYaw, 0, 5)
  out.manifold = (() => { try { const m = app.player.controller._manifold; return { type: typeof m, keys: m ? Object.keys(m) : null, s: JSON.stringify(m)?.slice(0, 500) } } catch (e) { return String(e) } })()
  return out
})
console.log('controllerKeys', res.controllerKeys)
for (const c of res.cases) console.log(c.label, 'start', c.start, '->', c.end, 'last', JSON.stringify(c.last))
console.log('manifold', res.manifold)
await browser.close()