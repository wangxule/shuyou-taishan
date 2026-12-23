/** pano-w23-single-model-e2e.mjs — runtime check: only w23 stair visuals in scene (no W16 man18arc / old full-visual paving); screenshots at seams. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4208'
const OUT = resolve(ROOT, 'evidence/pano-w23/w23-single-model-runtime.json')
const SHOT = resolve(ROOT, 'evidence/pano-w23/single-model'); mkdirSync(SHOT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const checks = []; const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail).slice(0, 240)) }
const samples = [4000, 7100, 7272, 7914, 8140, 9400]
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const responses = new Set(); const errs = []
page.on('response', (r) => { if (r.url().includes('/data/')) responses.add(r.url().split('/data/')[1].split('?')[0]) })
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
const rows = []; let w23req = [], pavreq = [], oldReq = []
try {
  await page.goto(BASE + '/?quality=standard&w23single=' + Date.now(), { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 })
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(600)
  for (const s of samples) {
    await page.evaluate((x) => window.__openworld.teleportAtS(x), s); await page.waitForTimeout(600)
    for (let k = 0; k < 120; k++) { const ok = await page.evaluate(() => { const st = window.__openworld.state().streaming; return Array.isArray(st.visualLoaded) && st.visualLoaded.includes(st.current) }); if (ok) break; await page.waitForTimeout(200) }
    await page.waitForTimeout(4500)
    const snap = await page.evaluate(() => { const sc = window.__openworldApp.scene; const vis = sc.meshes.filter((m) => m.isVisible !== false); const cnt = {}; let w23t = 0, oldN = 0, w23n = 0, pavn = 0, la = 0, bench = 0; for (const m of vis) { const nm = m.name || ''; if (nm.startsWith('Yudao_W23Stair_')) { w23n++; w23t += Math.round((m.getTotalIndices ? m.getTotalIndices() : 0) / 3) } else if (nm.startsWith('W23Paving_')) pavn++; else if (nm.startsWith('landscape:')) la++; else if (nm.startsWith('terrain-fusion:bench:')) bench++; if (/FullVisual_|Yudao_Man18Arc_|man18arc_|full_visual|FullVisual/i.test(nm)) oldN++; } return { s: +window.__openworld.state().s.toFixed(1), cur: window.__openworld.state().streaming.current, visible: vis.length, w23StairMeshes: w23n, w23StairTris: w23t, w23PavingMeshes: pavn, oldNamedMeshes: oldN, landscapeMeshes: la, benchMeshes: bench } })
    rows.push(snap)
    check('s' + s + '.oldNamedMeshes0', snap.oldNamedMeshes === 0, 'oldNamed ' + snap.oldNamedMeshes + ' (visible meshes ' + snap.visible + ')')
    check('s' + s + '.w23StairVisible', snap.w23StairMeshes > 0, 'W23Stair meshes ' + snap.w23StairMeshes + ' tris ' + snap.w23StairTris)
    await page.evaluate(() => { const app = window.__openworldApp; const s = window.__openworld.state().s; const g = app.zone.guide.atS(s); window.__openworld.setView(Math.atan2(g.tx, g.tz), -0.12) }); await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(SHOT, 'single-model-s' + s + '.png') })
  }
  oldReq = [...responses].filter((u) => /man18arc_|generated\/full-visual\/paving-|v4\/corridor\/man18_\d/.test(u))
  w23req = [...responses].filter((u) => /w23stair_\d+\.glb$/.test(u))
  pavreq = [...responses].filter((u) => /w23-paving-/.test(u))
  check('net.oldVisualRequests0', oldReq.length === 0, JSON.stringify(oldReq.slice(0, 3)))
  check('net.w23Loaded', w23req.length >= 12 && pavreq.length > 0, 'w23stair ' + w23req.length + ' / w23-paving ' + pavreq.length)
  check('errors0', errs.length === 0, errs.slice(0, 3).join(' | '))
} catch (e) { check('exception', false, String(e && e.stack || e).slice(0, 700)) } finally { await browser.close() }
const out = { schemaVersion: 'w23-single-model-runtime-1', task: 'task-141', generatedAt: new Date().toISOString(), base: BASE, pass: checks.every((c) => c.ok), checks, samples: rows, requests: { count: responses.size, w23stair: w23req.length, w23Paving: pavreq.length, old: oldReq.length } }
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
console.log('single-model runtime:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS ->', OUT)
process.exit(out.pass ? 0 : 1)
