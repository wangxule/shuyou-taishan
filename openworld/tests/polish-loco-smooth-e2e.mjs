/**
 * pano-loco-smooth W5 e2e — running over slightly uneven ground must not play the Jump
 * (fall/land) animation; real jumps (Space) still work.
 *
 * Real app (Vite dev/e2e build) + fixed 60 Hz simulate() + real keyboard jump on the
 * 3rd-person avatar. Wraps avatar.updateFromPlayer + player.step in-page to record every
 * animation state transition (the same way the W5 baseline/fix scans did).
 *
 * Usage: node tests/polish-loco-smooth-e2e.mjs
 *   env: OPENWORLD_URL (default http://127.0.0.1:4180)
 *        W5_E2E_OUT / W5_E2E_SHOTS optional.
 * Writes evidence/pano-polish-loco/w5-loco-e2e.json + shots/*.png.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.W5_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-loco', 'w5-loco-e2e.json')
const SHOT_DIR = process.env.W5_E2E_SHOTS || resolve(ROOT, 'evidence', 'pano-polish-loco', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true })

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 300) : '')) }
const shot = async (name) => { const f = resolve(SHOT_DIR, name); await page.screenshot({ path: f }); return f }
const waitReady = async (n = 600) => { for (let i = 0; i < n; i++) { try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await page.waitForTimeout(250) } return false }
const st = () => page.evaluate(() => window.__openworld.state())

let result = null
try {
  await page.goto(BASE + '/?zone=full&vista=0&camera=third&tier=run&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  check('boot.ready', await waitReady())
  await page.waitForTimeout(500)
  // real Start click → pointer lock → real keyboard jump path works like b5-wire-e2e
  await page.click('#start-btn')
  await page.waitForTimeout(600)
  const boot = await st()
  check('boot.thirdTierRun', boot.cameraMode === 'third' && boot.tierMode === true && boot.speedTier === 'run', JSON.stringify({ cameraMode: boot.cameraMode, tierMode: boot.tierMode, speedTier: boot.speedTier }))
  const avatar0 = await page.evaluate(() => window.__openworld.avatar())
  check('boot.avatarVisibleReady', !!avatar0 && avatar0.ready === true && avatar0.shouldBeVisible === true, avatar0 ? (avatar0.state + ' / ' + avatar0.clip) : 'null')

  // ---- in-page per-tick probe (same hooks as the baseline/fix scans) -----------------
  await page.evaluate(() => {
    const app = window.__openworldApp, av = app.avatarVisual
    const p = { on: false, stateTicks: {}, trans: [], ungroundedTicks: 0, runs: [], landings: 0, lastY: undefined, curRun: null, fallLandTrans: [] }
    window.__w5 = p
    p.reset = () => { p.stateTicks = {}; p.trans = []; p.ungroundedTicks = 0; p.runs = []; p.landings = 0; p.lastY = undefined; p.curRun = null; p.fallLandTrans = [] }
    const ou = av.updateFromPlayer.bind(av)
    av.updateFromPlayer = function (sample, dt) {
      const prev = av.currentState; const snap = ou(sample, dt)
      if (dt > 0) {
        p.stateTicks[snap.state] = (p.stateTicks[snap.state] || 0) + 1
        if (prev !== snap.state) {
          const rec = { tick: app.simTicks, s: +app.lastS.toFixed(2), from: prev, to: snap.state, clip: snap.clip, grounded: sample.grounded !== false }
          p.trans.push(rec)
          if (['jump', 'fall', 'land'].includes(snap.state)) p.fallLandTrans.push(rec)
        }
        if (sample.grounded === false) {
          p.ungroundedTicks++
          if (!p.curRun) p.curRun = { fromTick: app.simTicks, fromS: +app.lastS.toFixed(2), n: 0 }
          p.curRun.n++; p.curRun.toS = +app.lastS.toFixed(2)
        } else if (p.curRun) { p.runs.push({ ...p.curRun }); p.curRun = null }
      }
      return snap
    }
    const ost = app.player.step.bind(app.player)
    app.player.step = function (input) { const o = ost(input); if (o.landed) p.landings++; return o }
  })
  const resetProbe = () => page.evaluate(() => window.__w5.reset())
  const readProbe = () => page.evaluate(() => ({ stateTicks: window.__w5.stateTicks, trans: window.__w5.trans, fallLandTrans: window.__w5.fallLandTrans, ungroundedTicks: window.__w5.ungroundedTicks, runs: window.__w5.runs, landings: window.__w5.landings }))
  async function runRange(from, to, direction = 1, seconds = 60) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s, 0), from)
    await page.waitForTimeout(250)
    await resetProbe()
    let cur = from; let guard = 0
    while (guard++ < 12 && (direction === 1 ? cur < to - 1 : cur > to + 1)) {
      const r = await page.evaluate(({ to, d }) => window.__openworld.simulate(20, { speedTier: 'run', stopAt: to, direction: d, traceEvery: 600 }).then((x) => ({ endS: x.endS, ticks: x.simulatedTicks, stuck: x.stuck })), { to, d: direction })
      cur = r.endS; if (r.ticks === 0 || r.stuck) break
    }
    return { from, to, direction, reachedS: cur }
  }

  // ---- A. flat/gentle 'slightly uneven' stretch 6330→6370 (baseline: 15+ dropouts here) ---
  const runA = await runRange(6330, 6370, 1)
  const probeA = await readProbe()
  const stateA = await st()
  const avatarA = await page.evaluate(() => window.__openworld.avatar())
  check('flatBumpy.reached', runA.reachedS >= 6369, 'reached ' + runA.reachedS)
  check('flatBumpy.noFallLandAnimation', probeA.fallLandTrans.length === 0 && (probeA.stateTicks.fall || 0) === 0 && (probeA.stateTicks.land || 0) === 0 && (probeA.stateTicks.jump || 0) === 0, JSON.stringify(probeA.stateTicks))
  check('flatBumpy.noGroundingDropout', probeA.ungroundedTicks === 0, 'ungrounded ticks ' + probeA.ungroundedTicks + ' runs ' + probeA.runs.length)
  { const total = Object.values(probeA.stateTicks).reduce((a, b) => a + b, 0); check('flatBumpy.runningClip', (probeA.stateTicks.run || 0) >= 0.9 * total && avatarA.airborne === false, 'runTicks=' + (probeA.stateTicks.run || 0) + '/' + total + ' now=' + avatarA.state + ' / ' + avatarA.clip) }
  // in-motion screenshot with the real keyboard run (W + Shift) so the HUD shows the run tier/speed
  await page.keyboard.down('KeyW'); await page.waitForTimeout(250); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(700)
  const runShotState = await st()
  await shot('w5-A-flat-bumpy-run.png')
  await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW'); await page.waitForTimeout(200)
  check('flatBumpy.realKeyboardRun', runShotState.speed > 4.5 && runShotState.speedTier === 'run', 'speed=' + runShotState.speed.toFixed(2) + ' tier=' + runShotState.speedTier)

  // ---- B. steep uphill stair stretch 8330→8400: physics still has transient support blips,
  //         animation tolerance keeps the gait (no fall/land Jump clip) ---------------------
  const runB = await runRange(8330, 8400, 1)
  const probeB = await readProbe()
  const avatarB = await page.evaluate(() => window.__openworld.avatar())
  await shot('w5-B-steep-uphill-run.png')
  check('steepUphill.reached', runB.reachedS >= 8399, 'reached ' + runB.reachedS)
  check('steepUphill.tolerated', probeB.ungroundedTicks > 0 && probeB.fallLandTrans.length === 0, 'ungroundedTicks=' + probeB.ungroundedTicks + ' fallLandTrans=' + probeB.fallLandTrans.length)
  check('steepUphill.staysRun', (probeB.stateTicks.run || 0) >= 0.95 * Object.values(probeB.stateTicks).reduce((a, b) => a + b, 0), JSON.stringify(probeB.stateTicks))

  // ---- C. steep downhill at run 8400→8251 (baseline: 56 landings / 1647 fall ticks) -------
  const runC = await runRange(8400, 8251, -1)
  const probeC = await readProbe()
  const stateC = await st()
  const avatarC = await page.evaluate(() => window.__openworld.avatar())
  await shot('w5-C-steep-downhill-run.png')
  check('steepDownhill.reached', runC.reachedS <= 8252.5, 'reached ' + runC.reachedS)
  check('steepDownhill.noFallLandAnimation', probeC.fallLandTrans.length === 0 && (probeC.stateTicks.fall || 0) === 0 && (probeC.stateTicks.land || 0) === 0, JSON.stringify(probeC.stateTicks))
  check('steepDownhill.grounded', probeC.ungroundedTicks === 0, 'ungrounded ticks ' + probeC.ungroundedTicks)
  { const total = Object.values(probeC.stateTicks).reduce((a, b) => a + b, 0); check('steepDownhill.runningClip', (probeC.stateTicks.run || 0) >= 0.9 * total && avatarC.airborne === false, 'runTicks=' + (probeC.stateTicks.run || 0) + '/' + total + ' now=' + avatarC.state + ' / ' + avatarC.clip) }

  // ---- D. real jump (Space) is preserved: jump → fall → land → run -----------------------
  await page.evaluate(() => window.__openworld.teleportAtS(337, 0))
  await page.waitForTimeout(500)
  await resetProbe()
  const beforeJump = await st()
  await page.keyboard.press('Space')
  let sawAir = false; let sawLand = false; let shotJump = false
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(25)
    const a = await page.evaluate(() => window.__openworld.avatar())
    if (a.state === 'jump' || a.state === 'fall') { sawAir = true; if (!shotJump) { shotJump = true; await shot('w5-D-real-jump.png') } }
    if (a.state === 'land') sawLand = true
    if (sawLand && (a.state === 'run' || a.state === 'jog')) break
  }
  const afterJump = await st()
  const probeD = await readProbe()
  const avatarD = await page.evaluate(() => window.__openworld.avatar())
  check('realJump.counted', afterJump.jumpCount === beforeJump.jumpCount + 1, 'jumpCount ' + beforeJump.jumpCount + ' → ' + afterJump.jumpCount)
  check('realJump.airStateSeen', sawAir && (probeD.stateTicks.jump || 0) + (probeD.stateTicks.fall || 0) > 0, JSON.stringify(probeD.stateTicks))
  check('realJump.landingSeen', sawLand && afterJump.landingCount > beforeJump.landingCount, 'landingCount ' + beforeJump.landingCount + ' → ' + afterJump.landingCount)
  check('realJump.returnsToLocomotion', ['idle', 'walk', 'jog', 'run'].includes(avatarD.state) && avatarD.airborne === false, avatarD.state + ' / ' + avatarD.clip)
  check('realJump.landAnimationPlayed', (probeD.stateTicks.land || 0) > 0, JSON.stringify(probeD.stateTicks))

  // ---- E. a larger real drop (walking off the Daimiao ledge is not in this path); sanity: continuous walk after jump
  await page.waitForTimeout(300)
  const finalState = await st()
  check('errors.zero', consoleErrors.length === 0 && pageErrors.length === 0, 'console=' + consoleErrors.length + ' page=' + pageErrors.length + ' ' + JSON.stringify(consoleErrors.slice(0, 2)))

  result = { ok: checks.every((c) => c.ok), generatedAt: new Date().toISOString(), base: BASE, checks, ranges: { flatBumpy: runA, steepUphill: runB, steepDownhill: runC }, probes: { flatBumpy: probeA, steepUphill: probeB, steepDownhill: probeC, realJump: probeD }, finalState: { x: finalState.x, y: finalState.y, z: finalState.z, s: finalState.s, grounded: finalState.grounded, jumpCount: finalState.jumpCount, landingCount: finalState.landingCount }, consoleErrors, pageErrors, shots: ['w5-A-flat-bumpy-run.png', 'w5-B-steep-uphill-run.png', 'w5-C-steep-downhill-run.png', 'w5-D-real-jump.png'] }
  writeFileSync(OUT, JSON.stringify(result, null, 1))
} catch (error) {
  console.error(error && error.stack ? error.stack : String(error))
  result = { ok: false, error: String(error), checks, consoleErrors, pageErrors }
  try { writeFileSync(OUT, JSON.stringify(result, null, 1)) } catch {}
} finally {
  await browser.close()
}
const failed = checks.filter((c) => !c.ok)
console.log('W5 LOCO SMOOTH E2E: ' + (failed.length === 0 && checks.length > 0 ? 'PASS' : 'FAIL') + ' (' + (checks.length - failed.length) + '/' + checks.length + ') → ' + OUT)
process.exit(failed.length === 0 && checks.length > 0 ? 0 : 1)