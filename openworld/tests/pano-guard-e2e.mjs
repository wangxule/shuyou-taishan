/**
 * W2 all-route guard e2e — **W25 physicalRoam semantics** (task-143).
 * Real app + real Havok + W9 terrain collision + TravelGuard fallback.
 *   - 18 s × 2 sides = 36 outward pushes at brisk walk (2 s): NO proactive edge block
 *     (edgeStops 0), walks beyond the old 2.5 m edge onto terrain, 0 fallRespawns.
 *   - 4 run-tier (5 m/s) pushes: no edge block, moved >2.5, 0 fall.
 *   - free-roam controls: Daimiao courtyard + W4 city street (wide ground) still walk >3 m.
 *   - bobby739: sprint from s=739.6 lateral −3.59 now roams >10 m with maxJump<=0.05, no fall.
 *   - normal autopilot through the 5623 m bump (0.70 m): 0 edge stops / 0 fall.
 *   - TravelGuard last-safe fallback still active (recoveries>=1 under outward tests, fallRespawns 0).
 * Usage: node tests/pano-guard-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-polish-travel/pano-guard-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.GUARD_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-travel', 'pano-guard-e2e.json')
const SHOT_DIR = process.env.GUARD_E2E_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-polish-travel', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

// S values confirmed by evidence/pano-polish-travel/guard-scan-cityoff.json (edge stop <=2.5 m).
const SAMPLE_S = [870, 1270, 2070, 2670, 3070, 3470, 3870, 4270, 4870, 5270, 5870, 6470, 7070, 7670, 8270, 8870, 9470, 9670]
const RUN_S = [[870, 'L'], [4470, 'R'], [7670, 'L'], [9670, 'R']]
const checks = []
const samples = { edges: [], run: [], free: [], walk: null, shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
try { await page.routeWebSocket('**', ws => ws.close()) } catch { /* W25: block Vite HMR reloads mid-run */ }
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('failed to connect to websocket')) consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
const waitFor = async (pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
async function shot(name) { await page.screenshot({ path: resolve(SHOT_DIR, name) }); samples.shots.push('evidence/pano-polish-travel/shots/' + name) }

async function pushOnce(s, side, tier, ticks) {
  return await page.evaluate(async ([s, side, tier, ticks]) => {
    const app = window.__openworldApp
    const g = app.zone.guide
    window.__openworld.setSpeedTier(tier)
    window.__openworld.teleportAtS(s, 0)
    await app.zone.ensureCoverage?.(s)
    await app.zone.ensureCoverage?.(s)
    const gg = g.atS(s)
    const gy = Math.atan2(gg.tx, gg.tz)
    const yaw = side === 'L' ? gy + Math.PI / 2 : gy - Math.PI / 2
    window.__openworld.setView(yaw, -0.02)
    const a = window.__openworld.state()
    const gd0 = window.__openworld.travelGuard()
    for (let i = 0; i < ticks; i++) app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02)
    const b = window.__openworld.state()
    const gd1 = window.__openworld.travelGuard()
    return { s, side, tier, ticks, moved: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2), startS: +a.s.toFixed(1), endS: +b.s.toFixed(1), endLat: +b.lateral.toFixed(2), fallDelta: b.fallRespawns - a.fallRespawns, edgeStops: gd1.edgeStops - gd0.edgeStops, blocks: gd1.edgeBlockedTicks - gd0.edgeBlockedTicks, rec: gd1.recoveries - gd0.recoveries, grounded: b.grounded, screen: b.screen, x: b.x, z: b.z }
  }, [s, side, tier, ticks])
}

let failed = false
try {
  await page.goto(BASE + '/?quality=standard&guard_e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(500)
  const g0 = await page.evaluate(() => window.__openworld.travelGuard())
  samples.boot = g0
  check('guard.enabledOnDefaultFullRoute', g0.enabled === true && g0.physicalRoam === true && g0.probeAheadM > 0 && g0.maxStepDownM >= 0.7, JSON.stringify({ enabled: g0.enabled, physicalRoam: g0.physicalRoam, probe: g0.probeAheadM, stepDown: g0.maxStepDownM }))
  const spawn = await page.evaluate(() => window.__openworld.state())

  // ---- 36 outward pushes (18 s × both sides), brisk tier
  for (const s of SAMPLE_S) {
    for (const side of ['L', 'R']) {
      const r = await pushOnce(s, side, 'brisk', 120)
      samples.edges.push(r)
      // W25 physicalRoam: NO proactive edge block — outward walk now roams onto terrain collision; no fallRespawn; fallback may recover.
      const ok = r.moved > 2.5 && r.fallDelta === 0 && r.screen === 'playing' && r.edgeStops === 0 && r.blocks === 0 && Math.hypot(r.x - spawn.x, r.z - spawn.z) > 10
      check('guard.edge.' + s + '.' + side, ok, JSON.stringify({ moved: r.moved, lat: r.endLat, edgeStops: r.edgeStops, blocks: r.blocks, rec: r.rec, fall: r.fallDelta, grounded: r.grounded }))
      if (s === 870 && side === 'L') await shot('04-guard-edge-stop-s870L.png')
    }
  }
  const edges = samples.edges
  check('guard.36SamplesNoEdgeBlock', edges.length === 36 && edges.every((r) => r.edgeStops === 0 && r.blocks === 0), 'edgeStops sum=' + edges.reduce((a, r) => a + r.edgeStops, 0))
  check('guard.36SamplesRoamBeyondOldEdge', edges.length === 36 && edges.every((r) => r.moved > 2.5), 'minMoved=' + Math.min(...edges.map((r) => r.moved)).toFixed(2) + ' maxMoved=' + Math.max(...edges.map((r) => r.moved)).toFixed(2))
  check('guard.36SamplesNoFallRespawn', edges.length === 36 && edges.every((r) => r.fallDelta === 0), 'fallDelta sum=' + edges.reduce((a, r) => a + r.fallDelta, 0) + ' recoveries=' + edges.reduce((a, r) => a + r.rec, 0))
  // W44: route-ground widened to 13 cols (±6.5 m deck) + terrain corridor continues beyond -> the 2 s outward
  // pushes now stay grounded on real colliders and need no fallback. (Fallback is exercised by the deep probe below.)
  // W45 FINAL: 59 full chunks use the 13-col wide ramp (+shoulder), but the 6 W37 interior chunks
  // (full-009/027/036/059/062/063) were reverted to the pre-W44 3-col ramp (lats ±2.3). So a 2 s outward
  // push is either held by the wide deck/corridor (grounded, rec 0) or reaches the 3-col edge and is
  // last-safe recovered (rec>=1, 0 fallRespawn). Both are valid outcomes.
  const held = edges.filter((r) => r.grounded === true && r.rec === 0).length
  const fb = edges.filter((r) => r.rec >= 1).length
  check('guard.36SamplesHeldOrFallbackOK', edges.length === 36 && edges.every((r) => (r.grounded === true && r.rec === 0) || r.rec >= 1), 'held=' + held + ' fallbackRecovered=' + fb + ' ungrounded=' + edges.filter((r) => !r.grounded).length)
  check('guard.36SamplesFallbackWorks', edges.length === 36 && fb >= 1, 'fallbackRecovered=' + fb + ' recoveries=' + edges.reduce((a, r) => a + r.rec, 0))
  samples.fallbackDeepProbe = await page.evaluate(async () => {
    const app = window.__openworldApp; const g = app.zone.guide
    window.__openworld.setSpeedTier('brisk')
    window.__openworld.teleportAtS(870, 0); await app.zone.ensureCoverage?.(870)
    const gg = g.atS(870); const gy = Math.atan2(gg.tx, gg.tz); const yaw = gy + Math.PI / 2
    window.__openworld.setView(yaw, -0.02)
    const a = window.__openworld.state(); const gd0 = window.__openworld.travelGuard()
    let ticks = 0
    for (; ticks < 1200; ticks++) {
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02)
      if (window.__openworld.travelGuard().recoveries - gd0.recoveries > 0) break
    }
    const b = window.__openworld.state(); const gd = window.__openworld.travelGuard()
    return { ticks, rec: gd.recoveries - gd0.recoveries, fall: b.fallRespawns - a.fallRespawns, lat: +b.lateral.toFixed(1), grounded: b.grounded, lastReason: gd.lastReason }
  })
  check('guard.fallbackDeepProbeRecovers', samples.fallbackDeepProbe.rec >= 1 && samples.fallbackDeepProbe.fall === 0, JSON.stringify(samples.fallbackDeepProbe))
  check('guard.36SamplesNeverBackToSpawn', edges.length === 36 && edges.every((r) => Math.hypot(r.x - spawn.x, r.z - spawn.z) > 10), 'minDist=' + Math.min(...edges.map((r) => Math.hypot(r.x - spawn.x, r.z - spawn.z))).toFixed(1))

  // ---- run tier (5 m/s) pushes: stopping distance must remain ≤2.5 m
  for (const [s, side] of RUN_S) {
    const r = await pushOnce(s, side, 'run', 120)
    samples.run.push(r)
    check('guard.run.' + s + '.' + side, r.moved > 2.5 && r.fallDelta === 0 && r.edgeStops === 0, JSON.stringify({ moved: r.moved, lat: r.endLat, edgeStops: r.edgeStops, blocks: r.blocks, rec: r.rec, fall: r.fallDelta }))
  }

  // ---- free-roam controls: courtyard (s=50) and W4 street wide ground (s=400) must NOT be clamped
  for (const [s, side] of [[50, 'L'], [50, 'R'], [400, 'L'], [400, 'R']]) {
    const r = await pushOnce(s, side, 'brisk', 120)
    samples.free.push(r)
    check('guard.freeRoam.' + s + '.' + side, r.moved > 3.0 && r.fallDelta === 0 && r.edgeStops === 0 && r.rec === 0 && r.grounded === true, JSON.stringify({ moved: r.moved, lat: r.endLat, edgeStops: r.edgeStops, fall: r.fallDelta }))
  }

  // ---- task-118 user report: s=739.6 lateral −3.59 (daizongfang terrace edge) at sprint.
  //      Before haltHorizontal this looped: guard blocks -> sprint slide past the edge -> fall ->
  //      last-safe recovery -> repeat (the observed up/down bobbing). Now: hard stop, y stable.
  samples.bobby739 = await page.evaluate(async () => {
    const app = window.__openworldApp
    window.__openworld.teleportAtS(739.6, -3.59)
    await app.zone.ensureCoverage?.(739.6)
    // W20 (task-131): W8 y-reprofile raised the teleport spawn at this lateral (guide y 167.11 vs
    // terrace y 166.77 = 0.34 m drop). Settle the landing FIRST (idle ticks until grounded and
    // y stable); only then measure the 300-tick sprint. The old sample started at the airborne
    // teleport y, so its ys range counted that initial drop as "bobbing".
    let settle = 0, prevSettleY = Number.NaN
    for (; settle < 120; settle++) {
      app.fixedTick({ forward: 0, strafe: 0, run: false, jump: false }, app.input.yaw, -0.02)
      const st = app.state()
      if (st.grounded && Math.abs(st.y - prevSettleY) < 0.0005) break
      prevSettleY = st.y
    }
    const settledY = app.state().y
    const settledGrounded = app.state().grounded
    window.__openworld.setSpeedTier('sprint')
    const gd0 = window.__openworld.travelGuard()
    const yaw = app.input.yaw
    const a = window.__openworld.state()
    let ungr = 0, minY = 999, maxY = -999, maxJump = 0, prevY = a.y, ys = []
    for (let i = 0; i < 300; i++) {
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02)
      const s = app.state()
      if (!s.grounded) ungr++
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y)
      maxJump = Math.max(maxJump, Math.abs(s.y - prevY)); prevY = s.y
      if (i % 30 === 0) ys.push(+s.y.toFixed(2))
    }
    const b = window.__openworld.state(); const gd = window.__openworld.travelGuard()
    return { settle, settledY: +settledY.toFixed(2), settledGrounded, moved: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2), ungr, minY: +minY.toFixed(2), maxY: +maxY.toFixed(2), maxJump: +maxJump.toFixed(3), endY: +b.y.toFixed(2), grounded: b.grounded, edgeStops: gd.edgeStops - gd0.edgeStops, blocks: gd.edgeBlockedTicks - gd0.edgeBlockedTicks, rec: gd.recoveries - gd0.recoveries, fall: b.fallRespawns - a.fallRespawns, ys }
  })
  // W25 physicalRoam: s=739.6 sprint now roams onto the terrace (old edge stop gone) but must NOT bob: maxJump<=0.05, no fall, 0 rec, grounded, no respawn; moved>10 (not blocked at edge).
  check('guard.bobby739.sprintRoamNoBobbing', samples.bobby739.settledGrounded === true && samples.bobby739.grounded === true && samples.bobby739.rec === 0 && samples.bobby739.fall === 0 && samples.bobby739.edgeStops === 0 && samples.bobby739.maxJump <= 0.05 && samples.bobby739.moved > 10, JSON.stringify({ ...samples.bobby739, ys: undefined }))
  await shot('12-guard-sprint-edge-stop-s739.png')

  // ---- normal autopilot through the 0.70 m bump at s≈5623 with the guard ON (fixedTick path, not simulate)
  samples.walk = await page.evaluate(async () => {
    const app = window.__openworldApp
    const g = app.zone.guide
    window.__openworld.setSpeedTier('brisk')
    window.__openworld.teleportAtS(5610)
    await app.zone.ensureCoverage?.(5610)
    const gd0 = window.__openworld.travelGuard()
    const st0 = window.__openworld.state()
    let last = st0.s, ticks = 0
    for (let i = 0; i < 3000; i++) {
      await app.zone.ensureCoverage?.(last)
      const f = app.player.feet
      const near = g.nearest(f.x, f.z, last)
      last = near.s
      if (near.s >= 5650) break
      const ah = g.atS(Math.min(g.sMax, near.s + 1.5))
      const target = Math.atan2(ah.x - f.x, ah.z - f.z)
      const steer = Math.max(-0.32, Math.min(0.32, near.lateral * 0.24))
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, target + steer, -0.02)
      ticks++
    }
    const st = window.__openworld.state()
    const gd1 = window.__openworld.travelGuard()
    return { ticks, endS: +st.s.toFixed(1), fall: st.fallRespawns, edgeStops: gd1.edgeStops - gd0.edgeStops, blocks: gd1.edgeBlockedTicks - gd0.edgeBlockedTicks, rec: gd1.recoveries - gd0.recoveries, grounded: st.grounded }
  })
  check('guard.normalBumpWalkNotBlocked', samples.walk.endS >= 5649 && samples.walk.fall === 0 && samples.walk.edgeStops === 0 && samples.walk.rec === 0 && samples.walk.grounded === true, JSON.stringify(samples.walk))
  const gEnd = await page.evaluate(() => window.__openworld.travelGuard())
  samples.guardEnd = gEnd
  const endState = await page.evaluate(() => window.__openworld.state())
  check('guard.fallbackRecoveredWithoutFall', samples.fallbackDeepProbe.rec >= 1 && endState.fallRespawns === 0, 'deepProbeRec=' + samples.fallbackDeepProbe.rec + ' gEndRec=' + gEnd.recoveries + ' fallRespawns=' + endState.fallRespawns + ' lastReason=' + gEnd.lastReason)
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('guard.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('guard.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 2), page: pageErrors.slice(0, 2) }))
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 400) : String(error))
}
const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'pano-guard-e2e-1', generatedAt: new Date().toISOString(), base: BASE, checks, passed, failed: checks.length - passed, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('GUARD-E2E: ' + (failed || passed !== checks.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed || passed !== checks.length ? 1 : 0)