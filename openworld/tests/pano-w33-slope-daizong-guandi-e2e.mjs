/** pano-w33-slope-daizong-guandi-e2e.mjs — W33 岱宗坊→关帝庙 连续斜上坡石道：data slope + runtime y + W33 visuals + partial walk. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence/pano-w33/w33-slope-e2e.json')
const SHOT = resolve(ROOT, 'evidence/pano-w33/screens'); mkdirSync(SHOT, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const S0 = 694.126365, S1 = 1677.312876
const checks = []; const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: String(detail ?? '').slice(0, 600) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail ?? '').slice(0, 240)) }
const w2 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8')); const w3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const full = w2.routes.find((r) => r.id === 'full'); const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')); const A = prof.arrays
const interp = (arr, s) => { let lo = 0, hi = A.s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (A.s[m] < s) lo = m + 1; else hi = m } const i = lo; const t = (s - A.s[i - 1]) / (A.s[i] - A.s[i - 1]); return arr[i - 1] + (arr[i] - arr[i - 1]) * t }
let wmn = 1e9, wmx = -1e9; for (let s = S0; s + 100 <= S1 + 1e-9; s += 1) { const g = 100 * (interp(A.y, s + 100) - interp(A.y, s)) / 100; wmn = Math.min(wmn, g); wmx = Math.max(wmx, g) }
let lmn = 1e9, lmx = -1e9; for (let i = 0; i < A.s.length - 1; i++) { if (A.s[i + 1] <= S0 || A.s[i] >= S1) continue; const g = 100 * (A.y[i + 1] - A.y[i]) / (A.s[i + 1] - A.s[i]); lmn = Math.min(lmn, g); lmx = Math.max(lmx, g) }
let stepsInRange = 0; for (let i = 0; i < A.s.length; i++) if (A.s[i] >= S0 && A.s[i] <= S1 && (A.stepIdx[i] >= 0 || A.riser[i] === 1)) stepsInRange++
const dy = interp(A.y, S1) - interp(A.y, S0)
check('data.totalDelta', Math.abs(dy - 64.686) < 0.002, 'Δy ' + dy.toFixed(4) + 'm / avg ' + (100 * dy / (S1 - S0)).toFixed(3) + '%')
check('data.window100_4to9', wmn >= 4 && wmx <= 9, 'min ' + wmn.toFixed(2) + ' max ' + wmx.toFixed(2) + '% (100m sliding)')
check('data.local4to9', lmn >= 4 && lmx <= 9, 'per-row ' + lmn.toFixed(2) + '–' + lmx.toFixed(2) + '%')
check('data.noStairInRange', stepsInRange === 0 && prof.stairSections.length === 15, 'step/riser rows in range ' + stepsInRange + '; stairSections ' + prof.stairSections.length)
const daz = w3.attractions.find((x) => x.stationId === 'daizongfang'), guan = w3.attractions.find((x) => x.stationId === 'guandimiao')
check('data.anchorsPinned', Math.abs(interp(A.y, S0) - daz.stationAnchor.y) < 0.01 && Math.abs(interp(A.y, S1) - guan.stationAnchor.y) < 0.01, 'anchor dy ' + Math.abs(interp(A.y, S0) - daz.stationAnchor.y).toExponential(2) + ' / ' + Math.abs(interp(A.y, S1) - guan.stationAnchor.y).toExponential(2))
check('world.w33Applied', full.cells.filter((c) => c.layers.visual?.artSet === 'w33-slope-daizong-guandi').length === 6, 'w33 cells ' + full.cells.filter((c) => c.layers.visual?.artSet === 'w33-slope-daizong-guandi').length + '/6; contentHash ' + w2.contentHash)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const responses = new Set(); const consoleErrors = []; const pageErrors = []; const failed = []
page.on('response', (r) => { const u = r.url(); if (u.includes('/data/')) responses.add(u.split('/data/')[1].split('?')[0]) })
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)))
page.on('requestfailed', (r) => { if (r.url().includes('/data/')) failed.push(r.url().slice(-160)) })
const samples = [700, 900, 1100, 1300, 1500, 1620]; const seen = []; const stateSamples = []; let fwd = null, rev = null, slopes = []
try {
  await page.goto(BASE + '/?quality=standard&w33e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 })
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(1200)
  // A) runtime y sampling every 100m from the live state (collision-rebaked profile)
  for (const t of [700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1660]) { await page.evaluate((x) => window.__openworld.teleportAtS(x), t); await page.waitForTimeout(300); const st = await page.evaluate(() => { const s = window.__openworld.state(); return { target: 0, s: s.s, y: s.y, cur: s.streaming.current } }); stateSamples.push({ target: t, s: +st.s.toFixed(2), y: +st.y.toFixed(3), cur: st.cur }) }
  slopes = []; for (let i = 1; i < stateSamples.length; i++) { const a = stateSamples[i - 1], b = stateSamples[i]; slopes.push(+(100 * (b.y - a.y) / (b.s - a.s)).toFixed(2)) }
  check('runtime.ySlope4to9', slopes.every((g) => g >= 4 && g <= 9), JSON.stringify(slopes))
  check('runtime.yTotal', stateSamples[stateSamples.length - 1].y - stateSamples[0].y > 55, (stateSamples[stateSamples.length - 1].y - stateSamples[0].y).toFixed(2) + 'm (700→1660)')
  // B) W33 visuals + screenshots at 6 points
  for (const s of samples) {
    const cell = full.cells.find((c) => s >= c.s[0] && s < c.s[1]); await page.evaluate((x) => window.__openworld.teleportAtS(x), s); await page.waitForTimeout(600)
    let visOk = false; for (let k = 0; k < 120 && !visOk; k++) { visOk = await page.evaluate(() => { const st = window.__openworld.state().streaming; return Array.isArray(st.visualLoaded) && st.visualLoaded.includes(st.current) }) ; if (!visOk) await page.waitForTimeout(200) }
    await page.waitForTimeout(1500)
    const snap = await page.evaluate(() => { const st = window.__openworld.state(); const app = window.__openworldApp; const w33 = app.scene.meshes.filter((m) => /W33Slope/i.test(m.name || '')); const w23p = app.scene.meshes.filter((m) => /W23Paving_/.test(m.name || '')); return { s: +st.s.toFixed(1), cur: st.streaming.current, w33Meshes: w33.length, w33Tris: w33.reduce((a, m) => a + Math.round((m.getTotalIndices ? m.getTotalIndices() : 0) / 3), 0), w23PavingMeshes: w23p.length, streaming: { loaded: st.streaming.loaded.length, pending: st.streaming.pending.length, loadedBytes: st.streaming.loadedBytes, counters: st.streaming.counters } } })
    const want = 'generated/full-visual-w33/' + (cell ? cell.id.replace('full-', 'full-') : '') + '.glb'
    const got = [...responses].some((u) => /w33-slope-full-/.test(u) && u.endsWith((cell ? cell.id : '') + '.glb'))
    seen.push({ target: s, cell: cell?.id, ...snap, gotChunk: got, visOk })
    check('s' + s + '.w33Visual', snap.w33Meshes > 0 && got && visOk, JSON.stringify({ cur: snap.cur, w33Meshes: snap.w33Meshes, got }))
    await page.evaluate(() => { const app = window.__openworldApp; const s = window.__openworld.state().s; const g = app.zone.guide.atS(s); window.__openworld.setView(Math.atan2(g.tx, g.tz), -0.06) }); await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(SHOT, 'w33-s' + s + '.png') })
  }
  // C) partial walk: 岱宗坊 → 关帝庙 forward + reverse
  await page.evaluate(() => window.__openworld.teleportAtS(694.63)); await page.waitForTimeout(1200)
  fwd = await page.evaluate(() => window.__openworld.simulate(6000, { stopAt: 1676.8, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, grounded: r.groundedTicks, ungrounded: r.ungroundedTicks, fall: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
  await page.evaluate(() => window.__openworld.teleportAtS(1676.8)); await page.waitForTimeout(1200)
  rev = await page.evaluate(() => window.__openworld.simulate(6000, { stopAt: 694.63, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, grounded: r.groundedTicks, ungrounded: r.ungroundedTicks, fall: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
  check('walk.forward.reached', fwd.ok && fwd.reached && !fwd.stuck && fwd.fall === 0, JSON.stringify(fwd))
  check('walk.reverse.reached', rev.ok && rev.reached && !rev.stuck && rev.fall === 0, JSON.stringify(rev))
  check('walk.groundedAll', fwd.ungrounded === 0 && rev.ungrounded === 0, 'fwd ungrounded ' + fwd.ungrounded + ' rev ' + rev.ungrounded)
  const w33req = [...responses].filter((u) => /w33-slope-full-00[3-8]\.glb$/.test(u)); check('net.w33ChunksLoaded', w33req.length >= 6, w33req.length + ' W33 GLBs requested: ' + w33req.slice(0, 8).join(','))
  const oldPav = [...responses].filter((u) => /w23-paving-full-00[3-8]-/.test(u)); check('net.noOldPaving003to008', oldPav.length === 0, oldPav.slice(0, 3).join(','))
  check('errors.console0', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  check('errors.page0', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
  check('errors.requestFailed0', failed.length === 0, failed.slice(0, 3).join(' | '))
} catch (e) { check('e2e.exception', false, String(e && e.stack || e).slice(0, 900)) } finally { await browser.close() }
const report = { schemaVersion: 'w33-slope-e2e-1', task: 'task-150', generatedAt: new Date().toISOString(), base: BASE, worldContentHash: w2.contentHash, attractionsHash: w3.attractionsHash, profileSha: createHash('sha256').update(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'))).digest('hex'), pass: checks.every((c) => c.ok), checks, stateSamples, slopes, samples: seen, walk: { forward: fwd, reverse: rev }, responses: { count: responses.size, w33: [...responses].filter((u) => /w33-slope/.test(u)) } }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('W33 e2e:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS ->', OUT)
process.exit(report.pass ? 0 : 1)
