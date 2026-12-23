/** M22 verification: per-location fresh page -> wait for expected cell -> screenshot. */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, process.env.M22_EVIDENCE || 'evidence/m22-v4')
await mkdir(OUT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'] })
const BOUNDS = [8251.5, 8311.9, 8372.3, 8432.7, 8493, 8553.3, 8613.6, 8673.9, 8734.2, 8794.4, 8854.5, 8890.1]
const cellAt = (s) => 'stairs-' + String(Math.max(0, BOUNDS.findIndex((b, i) => i < BOUNDS.length - 1 && s >= b && s < BOUNDS[i + 1]))).padStart(2, '0')
const shots = [
  { s: 8254, file: 'm22-stairs-8254-man18-000.png' },
  { s: 8355, file: 'm22-stairs-8355-man18-001.png' },
  { s: 8520, file: 'm22-stairs-8520-man18-004.png' },
  { s: 8700, file: 'm22-stairs-8700-man18-007.png' },
  { s: 8876, file: 'm22-stairs-8876-man18-010.png' },
]
const allShots = [], allV4 = new Map(), consoleErrors = [], pageErrors = [], failed = []
for (const sh of shots) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(sh.file + ': ' + m.text().slice(0, 700)) })
  page.on('pageerror', (e) => pageErrors.push(sh.file + ': ' + String(e).slice(0, 1000)))
  page.on('requestfailed', (r) => { if (r.url().includes('/data/')) failed.push(sh.file + ': ' + r.url()) })
  page.on('response', (res) => { const u = res.url(); if (u.includes('/data/v4/') && /\.(png|glb|json)(\?|$)/.test(u)) allV4.set(u.split('/data/')[1], { status: res.status(), ct: res.headers()['content-type'] || '' }) })
  const t0 = Date.now()
  await page.goto(`${BASE}/?zone=stairs&quality=standard&run=${Date.now()}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 })
  const wallReadyMs = Date.now() - t0
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(300)
  const want = cellAt(sh.s)
  const t1 = Date.now()
  await page.evaluate((s) => window.__openworld.teleportAtS(s), sh.s)
  let waitOk = true
  try { await page.waitForFunction((w) => { const st = window.__openworld.state().streaming; return !!(st && st.current === w && st.loaded.includes(w) && (st.pending?.length ?? 0) === 0) }, want, { timeout: 120000 }) } catch { waitOk = false }
  const loadMs = Date.now() - t1
  await page.waitForTimeout(2800)
  const state = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, x: w.x, y: w.y, z: w.z, streaming: w.streaming && { current: w.streaming.current, loaded: w.streaming.loaded, pending: w.streaming.pending, cells: w.streaming.cells, loadedBytes: w.streaming.loadedBytes } } })
  const sceneInfo = await page.evaluate(() => { const app = window.__openworldApp; if (!app) return null; const sc = app.scene; return { meshes: sc.meshes.length, materials: [...new Set(sc.materials.map((m) => m.name))], textures: sc.textures.length, textureNames: [...new Set(sc.textures.map((t) => t.name))].slice(0, 30) } })
  await page.screenshot({ path: resolve(OUT, sh.file) })
  allShots.push({ ...sh, want, wallReadyMs, loadMs, waitOk, state, sceneInfo })
  console.log('shot', sh.file, 'want', want, 'current', state.streaming?.current, 'loaded', state.streaming?.loaded?.join(','), 'pending', state.streaming?.pending?.length, 'wallReadyMs', wallReadyMs, 'loadMs', loadMs, 'ok', waitOk)
  await context.close()
}
const v4Responses = [...allV4.entries()].map(([url, meta]) => ({ url, ...meta }))
const report = { base: BASE, generatedAt: new Date().toISOString(), template: 'per-shot fresh page (clean load timing; no cross-shot accumulation)', shots: allShots, v4Responses, consoleErrors, pageErrors, failed }
await writeFile(resolve(OUT, 'm22-verify-report.json'), JSON.stringify(report, null, 2) + '\n')
console.log('v4 requests', v4Responses.length, 'distinct', new Set(v4Responses.map(r => r.url)).size, 'bad', v4Responses.filter(r => r.status !== 200).length)
console.log('consoleErrors', consoleErrors.length, 'pageErrors', pageErrors.length, 'failed', failed.length)
if (consoleErrors.length) console.log(consoleErrors.slice(0, 5))
if (pageErrors.length) console.log(pageErrors.slice(0, 3))
await browser.close()
process.exit(consoleErrors.length || pageErrors.length || failed.length ? 1 : 0)