/**
 * pano-w23-stairs-route-e2e.mjs — W23 山路全线阶梯化 runtime visual e2e (real app, streamer + scene).
 * Asserts: sampled new stair windows + 十八盘 show man18 materials (granite_face a/b/c + seam_dirt),
 *   current cell visual is a w23stair chunk, old paving-0XX / man18arc are never requested, budgetSkips 0, no console errors.
 * Usage: OPENWORLD_URL=http://127.0.0.1:4207 node tests/pano-w23-stairs-route-e2e.mjs
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence', 'pano-w23', 'w23-stairs-route-e2e.json')
const SHOT = resolve(ROOT, 'evidence', 'pano-w23', 'screens')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true })
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const full = world.routes.find((r) => r.id === 'full')
const man = JSON.parse(readFileSync(resolve(ROOT, 'public/data/v4/corridor/w23stair-full-manifest.json'), 'utf8'))
const cellOf = (s) => full.cells.find((c) => s >= c.s[0] && s < c.s[1]) || full.cells[full.cells.length - 1]
const manByCell = new Map(man.chunks.map((c) => [c.cellId, c]))
const checks = []; const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : '')) }
const MAN = ['v4_granite_face_a', 'v4_granite_face_b', 'v4_granite_face_c', 'v4_seam_dirt']
const samples = [1920, 2360, 4000, 5800, 6600, 7100, 7400, 7800, 8140, 8550, 9200, 9400]
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const responses = new Set(); const consoleErrors = []; const pageErrors = []; const failed = []
page.on('response', (r) => { const u = r.url(); if (u.includes('/data/')) responses.add(u.split('/data/')[1].split('?')[0]) })
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)))
page.on('requestfailed', (r) => { if (r.url().includes('/data/')) failed.push(r.url().slice(-120)) })
const seen = []
try {
  await page.goto(BASE + '/?quality=standard&w23e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 })
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(1000)
  const boot = await page.evaluate(() => { const s = window.__openworld.state(); return { zone: s.zone, screen: s.screen, routeMaxS: s.routeMaxS } })
  check('boot.fullRoute', boot.zone === 'full' && boot.screen === 'playing' && Math.abs(boot.routeMaxS - 9887.018595794769) < 1e-6, JSON.stringify(boot))
  for (const s of samples) {
    const cell = cellOf(s); const ch = manByCell.get(cell.id)
    await page.evaluate((x) => window.__openworld.teleportAtS(x), s)
    await page.waitForTimeout(600)
    let visOk = false; for (let k = 0; k < 120 && !visOk; k++) { visOk = await page.evaluate(() => { const st = window.__openworld.state().streaming; if (!st) return false; const vl = st.visualLoaded; return Array.isArray(vl) ? vl.includes(window.__openworld.state().streaming.current) : false }); if (!visOk) await page.waitForTimeout(200) }
    // let old cells evict (teleportHold 5s) and the new lookahead window fully load
    await page.waitForTimeout(5200)
    const snap = await page.evaluate(() => { const st = window.__openworld.state(); const app = window.__openworldApp; const mats = [...new Set(app.scene.materials.map((m) => m.name))]; const manMeshes = app.scene.meshes.filter((m) => m.material && ['v4_granite_face_a','v4_granite_face_b','v4_granite_face_c','v4_seam_dirt'].includes(m.material.name)).length; return { s: +st.s.toFixed(1), cur: st.streaming.current, loaded: st.streaming.loaded.length, pending: st.streaming.pending.length, loadedBytes: st.streaming.loadedBytes, peakBytes: st.streaming.peakBytes, budgetBytes: st.streaming.budgetBytes, counters: st.streaming.counters, mats: mats.filter((n) => /granite_face|seam_dirt|paving_slab/i.test(n)), manMeshes } })
    const manMats = MAN.every((m) => snap.mats.includes(m))
    const wantUrl = 'v4/corridor/' + ch.file.split('/').pop()
    const requested = responses.has(wantUrl) || responses.has(ch.file)
    const rec = { s, cell: cell.id, wantChunk: ch.file, ...snap, manMats, requested, visOk }
    seen.push(rec)
    check('s' + s + '.cell', snap.cur === cell.id, snap.cur + ' vs ' + cell.id)
    check('s' + s + '.man18Materials', manMats && snap.manMeshes > 0, JSON.stringify({ mats: snap.mats, manMeshes: snap.manMeshes }))
    check('s' + s + '.chunkRequested', requested, ch.file)
    check('s' + s + '.visualLoaded', visOk, 'visualLoaded ' + visOk)
    await page.evaluate(() => { const app = window.__openworldApp; const s = window.__openworld.state().s; const g = app.zone.guide.atS(s); window.__openworld.setView(Math.atan2(g.tx, g.tz), -0.12) })
    await page.waitForTimeout(600)
    await page.screenshot({ path: resolve(SHOT, 'w23-s' + s + '.png') })
  }
  const w23req = [...responses].filter((u) => /v4\/corridor\/w23stair_\d+\.glb$/.test(u))
  const oldPaving = [...responses].filter((u) => /generated\/full-visual\/paving-\d+\.glb$/.test(u))
  const man18 = [...responses].filter((u) => /man18arc_|man18_\d+\.glb$/.test(u))
  check('net.w23stairChunksLoaded', w23req.length >= 12, w23req.length + ' w23stair chunks requested')
  check('net.noOldPaving', oldPaving.length === 0, oldPaving.slice(0, 3).join(', '))
  check('net.noOldMan18Arc', man18.length === 0, man18.slice(0, 3).join(', '))
  const st = await page.evaluate(() => window.__openworld.state().streaming)
  check('stream.budgetSkips0', (st.counters.budgetSkips || 0) === 0, JSON.stringify(st.counters))
  check('stream.noFailed', (st.failed || []).length === 0, JSON.stringify(st.failed || []))
  check('errors.console0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  check('errors.page0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
  check('errors.requestFailed0', failed.length === 0, failed.slice(0, 3).join(' | '))
} catch (e) { check('e2e.exception', false, String(e && e.stack || e).slice(0, 900)) } finally { await browser.close() }
const report = { schemaVersion: 'w23-stairs-route-e2e-1', task: 'task-141', generatedAt: new Date().toISOString(), base: BASE, pass: checks.every((c) => c.ok), checks, samples: seen, responses: { count: responses.size, w23stair: [...responses].filter((u) => /w23stair/.test(u)), oldPaving: [...responses].filter((u) => /paving/.test(u)).slice(0, 20) } }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('W23 e2e:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS ->', OUT)
process.exit(report.pass ? 0 : 1)
