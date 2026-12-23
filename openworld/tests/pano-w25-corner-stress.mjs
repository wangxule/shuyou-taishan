
/**
 * W25 (task-143) corner stress e2e.
 * - Build corner list from generated/full-profile.json curvature (clusters, peak >= 35 deg).
 * - For each corner: teleport 4 m before the peak at lateral offsets [0, ±0.8, ±1.4, ±1.8, ±2.2],
 *   then drive the fixedTick autopilot (same as simulate: lookAhead 1.5 + lateral centring) for 360 ticks.
 *   PASS if it rounds the corner (s progress >= 2.5 m) with 0 recoveries and 0 fallRespawns.
 * - Lateral reach: at 3 straight sections, start on centreline, hold strafe right/left 150 ticks with guard on;
 *   record the max |lateral| reached (W25 widened side margin target: >= 1.95 m; pre-W25 was ~1.85, now 1.99 after probeAheadM 0.46->0.34).
 * - Corner-hug: at each corner start + lateral 1.4 (outside), walk diagonally (forward + outward strafe) 240 ticks;
 *   PASS if progress >= 1.0 m without fall.
 * Writes evidence/pano-w25/corner-stress.json.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, process.env.W25_CORNER_OUT || 'evidence/pano-w25/corner-stress.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const fp = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const n = fp.s.length
let pts = []
for (let i = 5; i < n - 10; i++) {
  const k = 5, ds = fp.s[i + k] - fp.s[i]
  if (ds < 0.5) continue
  let d = Math.atan2(fp.tx[i + k], fp.tz[i + k]) - Math.atan2(fp.tx[i], fp.tz[i])
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  d = Math.abs(d) * 180 / Math.PI
  if (d > 25) pts.push([i, d])
}
let cls = [], cur = null
for (const [i, d] of pts) { if (!cur || i - cur.end > 40) { cur = { start: i, end: i, peak: 0, peakI: i }; cls.push(cur) } cur.end = i; if (d > cur.peak) { cur.peak = d; cur.peakI = i } }
const corners = cls.filter(c => c.peak >= 35).sort((a, b) => b.peak - a.peak).map(c => ({ s: +fp.s[c.peakI].toFixed(1), ang: +c.peak.toFixed(0) }))
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
try { await page.routeWebSocket('**', ws => ws.close()) } catch { /* older playwright */ }
const consoleErrors = [], pageErrors = []
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)))
await page.goto(BASE + '/?quality=standard&w25corner=' + Date.now(), { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) break; await page.waitForTimeout(100) }
await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(300)
async function fresh() {
  await page.reload({ waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) break; await page.waitForTimeout(100) }
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(300)
}
const checks = []
const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail).slice(0, 200)) }
const samples = { corners: [], lateralReach: [], cornerHug: [] }
// ---- corner autopilot rounds
const offsets = [0, 0.8, -0.8, 1.4, -1.4, 1.8, -1.8, 2.2, -2.2]
for (const c of corners) {
  await fresh()
  for (const lat of offsets) {
    const r = await page.evaluate(async ({ cs, lat }) => {
      const app = window.__openworldApp; const g = app.zone.guide
      window.__openworld.setSpeedTier('brisk')
      window.__openworld.teleportAtS(cs - 4, lat); await app.zone.ensureCoverage?.(cs - 4)
      await new Promise(r => setTimeout(r, 250))
      const gd0 = window.__openworld.travelGuard(); const s0 = app.state().s
      let last = window.__openworld.state().s
      for (let i = 0; i < 360; i++) {
        const f = app.player.feet
        const near = g.nearest(f.x, f.z, last); last = near.s
        const ahead = g.atS(Math.min(g.sMax, near.s + 1.5))
        const ty = Math.atan2(ahead.x - f.x, ahead.z - f.z)
        const sc = Math.max(-0.32, Math.min(0.32, near.lateral * 0.24))
        // W41: chunk seam at 8908.8 (full-059|060) — sync fixedTick loop never yields so next chunk can't load.
        // Periodic await ensureCoverage (same as app.simulate does every tick) lets the seam chunk load.
        if (i % 30 === 0) await app.zone.ensureCoverage?.(Math.min(g.sMax, near.s + 2))
        app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, ty + sc, -0.02)
        if (app.state().fallRespawns > 0) break
      }
      const st = app.state(); const gd = window.__openworld.travelGuard()
      return { s0: +s0.toFixed(1), s1: +st.s.toFixed(1), prog: +(st.s - s0).toFixed(1), latEnd: +st.lateral.toFixed(1), es: gd.edgeStops - gd0.edgeStops, rec: gd.recoveries - gd0.recoveries, fall: st.fallRespawns }
    }, { cs: c.s, lat })
    samples.corners.push({ corner: c.s, ang: c.ang, lat, ...r })
    check('corner.' + c.s + '.lat' + lat, r.prog >= 2.5 && r.rec === 0 && r.fall === 0, JSON.stringify(r))
  }
}
// ---- lateral reach at straight segments (walk sideways with guard on)
const straight = [520, 3600, 6400]
for (const s of straight) {
  await fresh()
  for (const side of [1, -1]) {
    const r = await page.evaluate(async ({ s, side }) => {
      const app = window.__openworldApp
      window.__openworld.setSpeedTier('brisk')
      window.__openworld.teleportAtS(s, 0); await app.zone.ensureCoverage?.(s)
      await new Promise(r => setTimeout(r, 250))
      let maxAbs = 0
      for (let i = 0; i < 150; i++) {
        if (i % 30 === 0) await app.zone.ensureCoverage?.(s) // W41: keep chunk covered across seams
        app.fixedTick({ forward: 0, strafe: side, run: false, jump: false }, app.input.yaw, -0.02)
        const st = app.state(); maxAbs = Math.max(maxAbs, Math.abs(st.lateral))
      }
      const st = app.state()
      return { maxAbs: +maxAbs.toFixed(2), endLat: +st.lateral.toFixed(2), fall: st.fallRespawns }
    }, { s, side })
    samples.lateralReach.push({ s, side, ...r })
    check('lateralReach.' + s + '.' + (side > 0 ? 'R' : 'L'), r.maxAbs >= 1.95 && r.fall === 0, JSON.stringify(r))
  }
}
// ---- corner-hug: start outside at 1.4 lateral and walk diagonally outward
for (const c of corners.slice(0, 16)) {
  await fresh()
  for (const side of [1, -1]) {
    const r = await page.evaluate(async ({ cs, side }) => {
      const app = window.__openworldApp; const g = app.zone.guide
      window.__openworld.setSpeedTier('brisk')
      window.__openworld.teleportAtS(cs - 4, side * 1.4); await app.zone.ensureCoverage?.(cs - 4)
      await new Promise(r => setTimeout(r, 250))
      const gd0 = window.__openworld.travelGuard(); const s0 = app.state().s
      let last = window.__openworld.state().s
      for (let i = 0; i < 240; i++) {
        const f = app.player.feet
        const near = g.nearest(f.x, f.z, last); last = near.s
        const ahead = g.atS(Math.min(g.sMax, near.s + 1.5))
        const ty = Math.atan2(ahead.x - f.x, ahead.z - f.z)
        if (i % 30 === 0) await app.zone.ensureCoverage?.(Math.min(g.sMax, near.s + 2)) // W41 chunk seam fix
        app.fixedTick({ forward: 1, strafe: side * 0.45, run: false, jump: false }, ty, -0.02)
        if (app.state().fallRespawns > 0) break
      }
      const st = app.state(); const gd = window.__openworld.travelGuard()
      return { s0: +s0.toFixed(1), s1: +st.s.toFixed(1), prog: +(st.s - s0).toFixed(1), latEnd: +st.lateral.toFixed(1), es: gd.edgeStops - gd0.edgeStops, rec: gd.recoveries - gd0.recoveries, fall: st.fallRespawns }
    }, { cs: c.s, side })
    samples.cornerHug.push({ corner: c.s, side, ...r })
    check('cornerHug.' + c.s + '.' + (side > 0 ? 'R' : 'L'), r.prog >= 1.0 && r.fall === 0, JSON.stringify(r))
  }
}
const passed = checks.filter(c => c.ok).length
const report = { schemaVersion: 'pano-w25-corner-stress-1', generatedAt: new Date().toISOString(), base: BASE, corners: corners.length, checked: checks.length, passed, failed: checks.length - passed, checks, samples, consoleErrors, pageErrors }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW25-CORNER-STRESS: ' + (passed === checks.length ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(passed === checks.length ? 0 : 1)