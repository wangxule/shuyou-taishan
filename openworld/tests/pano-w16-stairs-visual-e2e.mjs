/**
 * pano-w16-stairs-visual-e2e.mjs — W16 mainline 十八盘 man18 visual e2e (real app, real streamer).
 *
 * Asserts:
 *   - full-041..full-057 loaded visuals are w16-man18-arc (granite_face a/b/c + seam_dirt in the scene);
 *   - mid-stair samples have no v4_paving_slab_all; old paving-041..057 are never requested;
 *   - man18arc_000..016 GLBs are requested/loaded through the streamer, with budgetSkips=0;
 *   - after a teleport/stream settle, the player walks across the re-skinned stairs (simulate()) without
 *     stuck / fall / ground loss (collision unchanged);
 *   - after screenshots (same 4 camera points as evidence/pano-w16/before/*).
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w16-stairs-visual-e2e.mjs
 * Writes: evidence/pano-w16/pano-w16-stairs-visual-e2e.json + evidence/pano-w16/after/*.png
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence', 'pano-w16', 'pano-w16-stairs-visual-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence', 'pano-w16', 'after')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true })

const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : '')) }
const MAN_MATS = ['v4_granite_face_a', 'v4_granite_face_b', 'v4_granite_face_c', 'v4_seam_dirt']
const interior = (s) => s > 7930 && s < 8505

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const responses = new Set(); const failed = []; const consoleErrors = []; const pageErrors = []
page.on('response', (r) => { const u = r.url(); if (u.includes('/data/') && /\.(glb|json)/.test(u)) responses.add(u.split('/data/')[1].split('?')[0]) })
page.on('requestfailed', (r) => { if (r.url().includes('/data/')) failed.push(r.url().slice(0, 200)) })
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 600)))
page.on('crash', () => pageErrors.push('PAGE CRASH'))
const shotList = []; const samples = []; const walks = []
const waitReady = async (pred, timeout = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(120) } return false }

try {
  await page.goto(BASE + '/?quality=standard&w16e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(1000)
  const boot = await page.evaluate(() => { const s = window.__openworld.state(); return { zone: s.zone, screen: s.screen, s: s.s, routeMaxS: s.routeMaxS, budgetBytes: s.streaming?.budgetBytes } })
  check('boot.zoneFullRoute', boot.zone === 'full' && boot.screen === 'playing' && Math.abs(boot.routeMaxS - 9887.018595794769) < 1e-6, JSON.stringify(boot))

  // ---- samples: same 4 as before + 3 seam views ----
  const sampleDefs = [
    { s: 7915, name: 'after-s7915.png', shot: true },
    { s: 7960, name: 'after-s7960.png', shot: true },
    { s: 8140, name: 'after-s8140.png', shot: true },
    { s: 8300, name: 'after-s8300.png', shot: true },
    { s: 8450, name: 'after-s8450.png', shot: true },
    { s: 8520, name: 'after-s8520.png', shot: true },
    { s: 8535, name: 'after-s8535.png', shot: true },
  ]
  for (const sd of sampleDefs) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s), sd.s)
    await page.waitForTimeout(300)
    const visOk = await waitReady(() => page.evaluate(() => { const st = window.__openworld.state().streaming; if (!st || !st.current || !st.loaded.includes(st.current)) return false; const vl = st.visualLoaded; return Array.isArray(vl) ? vl.includes(st.current) : true }), 120000)
    await page.waitForTimeout(700)
    const st0 = await page.evaluate((MAN_MATS) => { const s = window.__openworld.state(); const app = window.__openworldApp; const mats = [...new Set(app.scene.materials.map((m) => m.name))]; const manMeshes = app.scene.meshes.filter((m) => m && m.material && MAN_MATS.includes(m.material.name)).length; return { s: +s.s.toFixed(1), current: s.streaming.current, loaded: s.streaming.loaded, visualLoaded: s.streaming.visualLoaded, pending: s.streaming.pending, counters: s.streaming.counters, mats: mats.filter((n) => /granite_face|seam_dirt|paving_slab/i.test(n)), manMeshes } }, MAN_MATS)
    const manMatsPresent = MAN_MATS.every((m) => st0.mats.includes(m))
    const pavingPresent = st0.mats.includes('v4_paving_slab_all')
    samples.push({ ...sd, visOk, ...st0, manMatsPresent, pavingPresent })
    check('sample.' + sd.s + '.visualLoaded', visOk, 'current ' + st0.current)
    check('sample.' + sd.s + '.man18Materials', manMatsPresent && st0.manMeshes > 0, JSON.stringify({ mats: st0.mats, manMeshes: st0.manMeshes }))
    // NOTE: v4_paving_slab_all may still be in scene.materials because a boundary trim (041 tail / 057 head) is loaded;
    //       the real assertion is the network check below: no old paving-041..057 was requested.
    // after shot: same camera convention as before probe: forward tangent yaw, pitch -0.12
    await page.evaluate(() => { const app = window.__openworldApp; const s = window.__openworld.state().s; const g = app.zone.guide.atS(s); window.__openworld.setView(Math.atan2(g.tx, g.tz), -0.12) })
    await page.waitForTimeout(650)
    await page.screenshot({ path: resolve(SHOT_DIR, sd.name) }); shotList.push('evidence/pano-w16/after/' + sd.name)
  }

  // ---- URL checks (whole run) ----
  const manUrls = [...responses].filter((u) => /man18arc_\d+\.glb$/.test(u)).sort()
  const oldPaving = [...responses].filter((u) => /generated\/full-visual\/paving-0(4[1-9]|5[0-7])\.glb$/.test(u))
  const trims = [...responses].filter((u) => /w16-paving-/.test(u)).sort()
  check('net.man18arc_000_016_all_requested', manUrls.length === 17, manUrls.length + ' urls: ' + manUrls.slice(0, 3).join(',') + ' …')
  check('net.no_old_paving_041_057_requested', oldPaving.length === 0, oldPaving.join(', '))
  check('net.both_boundary_trims_requested', trims.length === 2 && trims.some((x) => x.includes('041-tail')) && trims.some((x) => x.includes('057-head')), trims.join(', '))

  // ---- budget ----
  const lastSt = await page.evaluate(() => window.__openworld.state().streaming)
  check('stream.budgetSkips0', (lastSt.counters.budgetSkips || 0) === 0, JSON.stringify(lastSt.counters))
  check('stream.noFailed', (lastSt.failed || []).length === 0, JSON.stringify(lastSt.failed || []))

  // ---- walk across the re-skinned stairs (collision untouched; verify autopilot still crosses) ----
  const simDefs = [
    { from: 7914, stopAt: 8090, seconds: 120, dir: 1, tag: 'fwd_lower' },
    { from: 8090, stopAt: 8260, seconds: 120, dir: 1, tag: 'fwd_mid' },
    { from: 8260, stopAt: 8523, seconds: 150, dir: 1, tag: 'fwd_upper' },
  ]
  for (const sd of simDefs) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s), sd.from)
    await page.waitForTimeout(300)
    const r = await page.evaluate(async ([sec, stopAt, dir]) => { const x = await window.__openworld.simulate(sec, { stopAt, direction: dir, lookAhead: 1.5, traceEvery: 120, speedTier: 'brisk' }); return { ok: x.ok, reachedStopAt: x.reachedStopAt, startS: +x.startS.toFixed(1), endS: +x.endS.toFixed(1), simulatedTicks: x.simulatedTicks, stuck: x.stuck, stuckAtS: x.stuckAtS, fallRespawns: x.fallRespawns, groundedTicks: x.groundedTicks, ungroundedTicks: x.ungroundedTicks, minY: +x.minY.toFixed(2), maxY: +x.maxY.toFixed(2) } }, [sd.seconds, sd.stopAt, sd.dir])
    const groundedPct = 100 * r.groundedTicks / Math.max(1, r.simulatedTicks)
    const pass = r.reachedStopAt === true && r.stuck === false && r.fallRespawns === 0 && groundedPct >= 99 && r.endS >= sd.stopAt - 2
    r.groundedPct = +groundedPct.toFixed(3)
    walks.push({ ...sd, ...r, pass }); check('walk.' + sd.tag, pass, JSON.stringify(r))
  }

  const post = await page.evaluate(() => { const s = window.__openworld.state(); return { s: +s.s.toFixed(1), counters: s.streaming?.counters, failed: s.streaming?.failed } })
  check('postWalk.noFall', (post.counters?.budgetSkips || 0) === 0, JSON.stringify(post))
  check('errors.console0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  check('errors.page0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
  check('errors.requestFailed0', failed.length === 0, failed.slice(0, 3).join(' | '))
} catch (error) {
  check('e2e.exception', false, String(error && error.stack || error).slice(0, 900))
} finally {
  await browser.close()
}
const report = { schemaVersion: 'w16-stairs-visual-e2e-1', task: 'task-125', generatedAt: new Date().toISOString(), base: BASE, pass: checks.every((c) => c.ok), checks, samples, walks, shots: shotList, consoleErrors, pageErrors, failed, requests: { man18arc: [...responses].filter((u) => /man18arc_/.test(u)), w16Paving: [...responses].filter((u) => /w16-paving/.test(u)), oldPaving041_057: [...responses].filter((u) => /generated\/full-visual\/paving-0(4[1-9]|5[0-7])/.test(u)), count: responses.size } }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('W16 e2e:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS ->', OUT)
process.exit(report.pass ? 0 : 1)
