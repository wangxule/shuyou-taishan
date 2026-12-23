/** W39 (task-156) probe-w39-landmark-hlod — 26-station landmark 3-tier HLOD runtime check on the final W39 world.
 * Boots full at s=0, teleports to s=440 (daizongfang at 248 m), waits for activeLod='hlod' and asserts
 * lod0/lod1/hlod all ready, distanceM > lod1DistanceM. Writes evidence/pano-w39/hlod-landmark-tier.json.
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/probe-w39-landmark-hlod.mjs */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w39/hlod-landmark-tier.json')
const SHOTS = resolve(ROOT, 'evidence/pano-w39/shots'); mkdirSync(SHOTS, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const checks = []; const check = (id, ok, detail='') => { checks.push({ id, ok: !!ok, detail: String(detail).slice(0, 400) }); if (!ok) console.log('FAIL ' + id + ' — ' + detail) }
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  await page.goto(BASE + '/?zone=full&quality=standard&w39landmarkhlod=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const t0 = Date.now(); let ready = false; while (Date.now() - t0 < 180000) { try { ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); if (ready) break } catch {} await page.waitForTimeout(200) }
  check('boot.ready', ready, Date.now() - t0 + ' ms')
  if (ready) {
    await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(300)
    const loadedHash = await page.evaluate(async () => (await (await fetch('./data/world.v2.json', { cache: 'no-store' })).json()).contentHash)
    check('world.contentHash', loadedHash === world.contentHash, loadedHash + ' vs ' + world.contentHash)
    await page.evaluate(() => window.__openworld.teleportAtS(440))
    let q = null
    for (let i = 0; i < 100; i++) { await page.waitForTimeout(500); q = await page.evaluate(() => { const t = window.__openworld.tour.snapshot(); const x = t.landmark.stations.find((z) => z.stationId === 'daizongfang'); return x ? { status: x.status, activeLod: x.activeLod, distanceM: x.distanceM, lod0DistanceM: x.lod0DistanceM, lod1DistanceM: x.lod1DistanceM, lods: { lod0: x.lods.lod0.state, lod1: x.lods.lod1.state, hlod: x.lods.hlod.state }, loadedTriangles: x.loadedTriangles, meshes: x.meshes } : null }); if (q && q.activeLod === 'hlod' && q.lods.hlod === 'ready') break }
    check('landmark.daizongfang.hlodActive', !!q && q.status === 'ready' && q.activeLod === 'hlod' && q.lods.hlod === 'ready' && q.lods.lod0 === 'ready' && q.lods.lod1 === 'ready', JSON.stringify(q))
    check('landmark.daizongfang.farTier', !!q && q.distanceM > q.lod1DistanceM && q.distanceM > q.lod0DistanceM, JSON.stringify({ d: q && q.distanceM, t0: q && q.lod0DistanceM, t1: q && q.lod1DistanceM }))
    check('landmark.hlodTriangles', !!q && q.loadedTriangles > 0 && q.meshes > 0, JSON.stringify({ tris: q && q.loadedTriangles, meshes: q && q.meshes }))
    await page.screenshot({ path: resolve(SHOTS, 'w39-landmark-hlod-tier.png') })
    check('noErrors', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
    const passed = checks.filter((c) => c.ok).length
    const rep = { schemaVersion: 'w39-hlod-landmark-tier-1', generatedAt: new Date().toISOString(), worldContentHash: world.contentHash, scenario: 'full boot s=0 -> teleportAtS(440) -> daizongfang at ~248 m', measurement: q, pass: passed === checks.length, checksPassed: passed, checksTotal: checks.length, checks, screenshot: 'evidence/pano-w39/shots/w39-landmark-hlod-tier.png' }
    writeFileSync(OUT, JSON.stringify(rep, null, 2) + '\n')
    console.log('[w39-hlod-landmark]', rep.pass ? 'PASS' : 'FAIL', passed + '/' + checks.length, JSON.stringify(q))
    if (!rep.pass) process.exitCode = 1
  }
} finally { await browser.close() }
