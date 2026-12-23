import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
await page.goto('http://127.0.0.1:4180/?quality=standard&zone=stairs', { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 200; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false)) break; await page.waitForTimeout(200) }
const out = await page.evaluate(() => {
  const app = window.__openworldApp
  const g = app.zone.guide
  const rows = []
  let last = g.nearest(app.player.feet.x, app.player.feet.z).s
  rows.push({ stage: 'start', feet: app.player.feet.toString(), s: last, stats: app.zone.stats })
  for (let i = 0; i < 240; i++) {
    const f = app.player.feet
    const near = g.nearest(f.x, f.z, last)
    last = near.s
    const ahead = g.atS(Math.min(g.sMax, near.s + 4))
    const ty = Math.atan2(ahead.x - f.x, ahead.z - f.z) + Math.max(-.32, Math.min(.32, near.lateral * .24))
    const snap = app.player.step({ forward: 1, strafe: 0, run: false, jump: false, yaw: ty })
    if (i % 15 === 14) {
      const nn = g.nearest(snap.x, snap.z, last)
      rows.push({ i, s: +nn.s.toFixed(3), x: +snap.x.toFixed(3), y: +snap.y.toFixed(3), z: +snap.z.toFixed(3), lat: +nn.lateral.toFixed(3), speed: +snap.speed.toFixed(3), g: snap.grounded, vy: +snap.vy.toFixed(2) })
    }
  }
  let guardInfo = null
  try {
    const gs = app.scene.transformNodes.filter((n) => n.name.startsWith('stairs-guard-'))
    guardInfo = { n: gs.length, sample: gs[0] ? { pos: gs[0].position.toString(), quat: gs[0].rotationQuaternion?.toString() } : null }
  } catch (e) { guardInfo = String(e) }
  return { rows, guardInfo }
})
for (const r of out.rows) console.log(JSON.stringify(r))
console.log('guards', JSON.stringify(out.guardInfo))
const im=await page.screenshot({path:joinPath(ROOT,'test-results','debug-stairs.png')}); inspect(im)
await browser.close()

function joinPath(...parts) { return parts.join('/').replace(/\\/g, '/') }
