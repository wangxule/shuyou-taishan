/** M13 v4 verification: in-engine screenshots + texture/network/state evidence. */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, process.env.V4_EVIDENCE || 'evidence/m13-v4')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4181'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'] })
const report = { base: BASE, shots: [], v4Responses: [], errors: [] }
async function runZone(zone, shots) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const consoleErrors = [], pageErrors = [], v4 = new Map(), failed = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 600)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 1000)))
  page.on('requestfailed', (r) => { if (r.url().includes('/data/')) failed.push(r.url()) })
  page.on('response', (res) => {
    const u = res.url()
    if (u.includes('/data/v4/') && /\.(png|glb|json)(\?|$)/.test(u)) v4.set(u.split('/data/')[1], { status: res.status(), ct: res.headers()['content-type'] || '' })
  })
  await page.goto(`${BASE}/?zone=${zone}&quality=standard&run=${Date.now()}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 120000 })
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(1200)
  const initial = await page.evaluate(() => { const w = window.__openworld.state(); return { zone: w.zone, s: w.s, routeMaxS: w.routeMaxS, stats: w.stats, streaming: w.streaming, quality: w.quality?.backend + '/' + w.quality?.tier, errors: window.__openworld.errors() } })
  for (const sh of shots) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s), sh.s)
    try {
      await page.waitForFunction((want) => { const st = window.__openworld.state().streaming; return !!(st && st.current === want && st.loaded.includes(want)) }, sh.cell, { timeout: 60000 })
    } catch { /* recorded below via state */ }
    await page.waitForTimeout(sh.wait ?? 2600)
    const state = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, x: w.x, y: w.y, z: w.z, streaming: w.streaming && { current: w.streaming.current, loaded: w.streaming.loaded, pending: w.streaming.pending, cells: w.streaming.cells, loadedBytes: w.streaming.loadedBytes } } })
    await page.screenshot({ path: resolve(OUT, sh.file) })
    const sceneInfo = await page.evaluate(() => { const app = window.__openworldApp; if (!app) return null; const sc = app.scene; return { meshes: sc.meshes.length, materials: [...new Set(sc.materials.map((m) => m.name))], textures: sc.textures.length, textureNames: [...new Set(sc.textures.map((t) => t.name))].slice(0, 24) } })
    report.shots.push({ zone, ...sh, state, sceneInfo })
    console.log('shot', sh.file, 's', state.s.toFixed(1), 'current', state.streaming?.current, 'loaded', state.streaming?.loaded?.join(','))
  }
  report.errors.push({ zone, consoleErrors, pageErrors, failed })
  report.v4Responses.push(...[...v4.entries()].map(([url, meta]) => ({ zone, url, ...meta })))
  report[zone] = { initial, consoleErrors, pageErrors, failed }
  await context.close()
}
await runZone('stairs', [
  { s: 8254, cell: 'stairs-00', file: 'v4-stairs-8254-man18-000.png' },
  { s: 8355, cell: 'stairs-01', file: 'v4-stairs-8355-man18-001.png' },
  { s: 8520, cell: 'stairs-04', file: 'v4-stairs-8520-man18-004.png' },
  { s: 8700, cell: 'stairs-07', file: 'v4-stairs-8700-man18-007.png' },
  { s: 8876, cell: 'stairs-10', file: 'v4-stairs-8876-man18-010.png' },
])
await runZone('full', [
  { s: 5660, cell: 'full-028', file: 'v4-full-5660-paving-028.png' },
  { s: 9000, cell: 'full-058', file: 'v4-full-9000-paving-058.png' },
])
await writeFile(resolve(OUT, 'v4-verify-report.json'), JSON.stringify(report, null, 2) + '\n')
const v4Responses = report.v4Responses
const bad = v4Responses.filter((r) => r.status !== 200)
console.log('v4 response URLs:', v4Responses.length, 'bad:', bad.length, 'distinct:', [...new Set(v4Responses.map((r) => r.url))].length)
console.log('consoleErrors:', JSON.stringify(report.errors.map((e) => ({ zone: e.zone, ce: e.consoleErrors.length, pe: e.pageErrors.length, failed: e.failed.length }))))
console.log('v4 status samples:', JSON.stringify([...new Set(v4Responses.map((r) => r.status))]))
await browser.close()