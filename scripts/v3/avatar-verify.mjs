/**
 * M11-D v2 avatar QA (realistic Rocketbox "泰山行者 · 云阶").
 * Drives the standalone viewer in headless Chromium and asserts:
 *  - idle / walk / run state machine + crossfade,
 *  - natural-speed timeScale, slope scaling + stair ground snap,
 *  - Jump (explicit airborne + inferred from vertical motion) with landing recovery,
 *  - TurnLeft / TurnRight pivot clips with root-yaw compensation and clean hand-back,
 *  - spring-arm sphere-cast collision probe,
 *  - cloak attachment and console hygiene.
 * Saves 1440x900 screenshots to docs/v2/screenshots.
 *
 * Usage: start the Vite dev server, then: node scripts/v3/avatar-verify.mjs
 * Env: AVATAR_VIEWER_URL overrides the viewer URL.
 */
import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const shotsDir = path.join(root, 'docs/v2/screenshots')
const resultsPath = path.join(here, 'avatar-verify-results.json')
const viewerUrl = process.env.AVATAR_VIEWER_URL || 'http://127.0.0.1:4174/src/game/avatar/viewer.html'
fs.mkdirSync(shotsDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Users/xulew/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe',
  headless: true,
  args: ['--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = []
const consoleWarnings = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300))
  if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 300))
})
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)))

const snap = () => page.evaluate(() => window.__avatarDemo?.getSnapshot() ?? null)
const demo = (fn, arg) => page.evaluate(fn, arg)
const sleep = (ms) => page.waitForTimeout(ms)
const angleDelta = (from, to) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }
const failures = []
let passCount = 0
const check = (name, cond, detail) => {
  const ok = !!cond
  if (ok) passCount++
  if (!ok) failures.push(name + (detail ? ' :: ' + JSON.stringify(detail) : ''))
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + JSON.stringify(detail) : ''))
  return ok
}

async function shot(name) {
  await page.evaluate(() => window.__avatarDemo.setPaused(true))
  await sleep(140)
  const p = path.join(shotsDir, name)
  await page.screenshot({ path: p, timeout: 120000 })
  await page.evaluate(() => window.__avatarDemo.setPaused(false))
  console.log('shot', name)
}

async function waitFor(pred, label, timeout = 15000) {
  const start = Date.now()
  let last = null
  while (Date.now() - start < timeout) {
    last = await snap()
    if (last && pred(last)) return last
    await sleep(20)
  }
  throw new Error('timeout waiting for ' + label + ' last=' + JSON.stringify(last))
}

const result = { url: viewerUrl, viewport: '1440x900', startedAt: new Date().toISOString(), checks: {}, snapshots: {}, screenshots: [] }

try {
  await page.goto(viewerUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => !!window.__avatarDemo?.ready, undefined, { timeout: 90000 })
  await sleep(1500)

  // --- 1. idle, front-facing 3/4 portrait -----------------------------------
  await demo(() => {
    window.__avatarDemo.setMode('idle')
    window.__avatarDemo.setOrbit({ yawOffset: 2.55, pitch: 0.12, distance: 3.6 })
  })
  await sleep(1000)
  const idle = await snap()
  result.snapshots.idle = idle
  check('idle: state / clip / weight', idle.state === 'idle' && idle.clip === 'Idle' && idle.speed === 0 && idle.weights.Idle > 0.99, { state: idle.state, clip: idle.clip, w: idle.weights })
  check('idle: cloak attached', idle.cloak === true, { cloak: idle.cloak })
  check('idle: camera arm 3.6 (orbit unchanged, no collision)', Math.abs(idle.armLength - 3.6) < 0.02, { arm: idle.armLength })
  const idleCloak = await page.evaluate(() => new Promise((resolve) => {
    const out = []
    let n = 0
    const tick = () => {
      out.push(+window.__avatarDemo.getSnapshot().cloakStats.bottomCenterY.toFixed(4))
      if (++n < 90) requestAnimationFrame(tick)
      else resolve(out)
    }
    requestAnimationFrame(tick)
  }))
  const cloakRange = Math.max(...idleCloak) - Math.min(...idleCloak)
  result.snapshots.idleCloakTrace = { frames: idleCloak.length, min: Math.min(...idleCloak), max: Math.max(...idleCloak), range: +cloakRange.toFixed(4) }
  check('idle: cloak hem flutters in the wind (90-frame range 0.005–0.2 m)', cloakRange > 0.005 && cloakRange < 0.2, { range: +cloakRange.toFixed(4), frames: idleCloak.length })
  await shot('m11-avatar-idle-standing-1440.png')
  result.screenshots.push('m11-avatar-idle-standing-1440.png')

  // --- 2. fade idle -> walk, then walk screenshot ---------------------------
  const fade = await page.evaluate(async () => {
    const d = window.__avatarDemo
    const before = d.getSnapshot()
    d.setMode('walk')
    await new Promise((r) => setTimeout(r, 45))
    const mid = d.getSnapshot()
    await new Promise((r) => setTimeout(r, 420))
    const after = d.getSnapshot()
    return { before, mid, after }
  })
  result.snapshots.fadeIdleToWalk = fade
  check('fade: mid-crossfade has both Idle and Walk weight > 0', fade.mid.weights.Idle > 0 && fade.mid.weights.Walk > 0, fade.mid.weights)
  check('fade: after ~465ms Walk weight > .95, Idle < .05', fade.after.weights.Walk > 0.95 && (fade.after.weights.Idle ?? 0) < 0.05, fade.after.weights)
  await waitFor((s) => s.state === 'walk' && s.clip === 'Walk' && s.clipTime > 0.25 && s.clipTime < 0.45 && (s.weights.Walk ?? 0) > 0.95, 'walk clip phase')
  const walk = await snap()
  result.snapshots.walk = walk
  const walkTs = 1.5 / 1.495
  check('walk: state Walk / speed 1.5 / timeScale = speed / 1.495', walk.state === 'walk' && walk.clip === 'Walk' && walk.speed === 1.5 && Math.abs(walk.timeScale - walkTs) < 0.01, { state: walk.state, speed: walk.speed, ts: walk.timeScale, expected: walkTs })
  await shot('m11-avatar-walk-1440.png')
  result.screenshots.push('m11-avatar-walk-1440.png')

  // --- 2b. strafe: facing follows travel direction (A/D, W+A, W+D) -----------
  await demo(() => window.__avatarDemo.setMode('strafe'))
  const strafe = await waitFor((s) => s.state === 'walk' && s.clip === 'Walk' && s.clipTime > 0.2 && s.clipTime < 0.5 && Math.abs(angleDelta(s.inputHeading, s.heading)) > 0.9, 'strafe facing turn')
  result.snapshots.strafe = strafe
  const strafeInputOff = Math.abs(angleDelta(strafe.inputHeading, strafe.heading))
  check('strafe: facing turns away from the 90°-off input heading toward travel (~π/2)', strafeInputOff > 1.1 && strafeInputOff < 2.0, { inputHeading: strafe.inputHeading, facing: strafe.heading, off: strafeInputOff })
  const sp1 = await snap()
  await sleep(220)
  const sp2 = await snap()
  const moveDir = Math.atan2(sp2.avatarPosition[0] - sp1.avatarPosition[0], sp2.avatarPosition[2] - sp1.avatarPosition[2])
  const faceErr = Math.abs(angleDelta(moveDir, sp2.heading))
  result.snapshots.strafeMove = { moveDir, facing: sp2.heading, faceErr, dx: sp2.avatarPosition[0] - sp1.avatarPosition[0], dz: sp2.avatarPosition[2] - sp1.avatarPosition[2] }
  check('strafe: visible facing matches the actual travel direction (<0.2 rad)', faceErr < 0.2, { faceErr: +faceErr.toFixed(3), moveDir: +moveDir.toFixed(3), facing: +sp2.heading.toFixed(3) })
  await sleep(300)

  // --- 3. run ---------------------------------------------------------------
  await demo(() => window.__avatarDemo.setMode('run'))
  await waitFor((s) => s.state === 'run' && s.clip === 'Run' && (s.weights.Run ?? 0) > 0.95 && s.clipTime > 0.12 && s.clipTime < 0.3, 'run clip phase after fade')
  const run = await snap()
  result.snapshots.run = run
  const runTs = 5.6 / 5.839
  check('run: state Run / speed 5.6 / timeScale = speed / 5.839', run.state === 'run' && run.clip === 'Run' && run.speed === 5.6 && Math.abs(run.timeScale - runTs) < 0.01, { state: run.state, clip: run.clip, speed: run.speed, ts: run.timeScale, expected: runTs })
  await shot('m11-avatar-run-1440.png')
  result.screenshots.push('m11-avatar-run-1440.png')

  // --- 4. stairs: ground snap + slope-aware playback -------------------------
  await demo(() => window.__avatarDemo.setMode('steps', { s: 4.6 }))
  await sleep(900)
  const steps = await waitFor((s) => s.state === 'walk' && (s.clip === 'WalkSlow' || s.clip === 'Walk') && s.avatarPosition[1] > 1.0 && s.slopeDegrees > 25 && s.clipTime > 0.2 && s.clipTime < 0.45, 'steps climb')
  result.snapshots.steps = steps
  const stepY = steps.avatarPosition[1]
  const stepTarget = steps.groundTargetY
  const onStepTop = Math.abs(stepTarget / 0.16 - Math.round(stepTarget / 0.16)) < 1e-6
  const stepsNatural = steps.clip === 'WalkSlow' ? 1.012 : 1.495
  const expectedStepsTs = (1.0 / stepsNatural) * (1 + (steps.slopeDegrees * Math.PI / 180) * 0.5)
  check('steps: state walk on stair slope ~25.2°', steps.state === 'walk' && Math.abs(steps.slopeDegrees - 25.2) < 0.05, { slope: steps.slopeDegrees })
  check('steps: cloak re-hangs after the mode teleport (hem low, no flip)', steps.cloakStats && steps.cloakStats.bottomCenterY < 0.9 && steps.cloakStats.maxY < 1.52, steps.cloakStats)
  check('steps: ground target snapped to a 0.16 m stair tread top', onStepTop && stepTarget > 1.0, { target: stepTarget, y: stepY, z: steps.avatarPosition[2] })
  check('steps: root Y eased toward the tread target (no 0.16 m pop)', Math.abs(stepY - stepTarget) < 0.17, { y: stepY, target: stepTarget })
  check('steps: slope-aware timeScale = (speed/natural)*(1+slope*0.5)', Math.abs(steps.timeScale - expectedStepsTs) < 0.01, { got: steps.timeScale, expected: expectedStepsTs, clip: steps.clip })
  await shot('m11-avatar-steps-1440.png')
  result.screenshots.push('m11-avatar-steps-1440.png')

  // stair smoothness: sample root Y every rendered frame while climbing and measure the max jump
  const stairTrace = await page.evaluate(() => new Promise((resolve) => {
    const out = []
    let n = 0
    const tick = () => {
      const s = window.__avatarDemo.getSnapshot()
      out.push([+s.avatarPosition[1].toFixed(4), +s.groundTargetY.toFixed(4), s.state])
      if (++n < 90) requestAnimationFrame(tick)
      else resolve(out)
    }
    requestAnimationFrame(tick)
  }))
  let maxDy = 0
  for (let i = 1; i < stairTrace.length; i++) maxDy = Math.max(maxDy, Math.abs(stairTrace[i][0] - stairTrace[i - 1][0]))
  result.snapshots.stairTrace = { frames: stairTrace.length, maxFrameDeltaY: +maxDy.toFixed(4), first: stairTrace[0], last: stairTrace[stairTrace.length - 1] }
  check('steps: per-frame root-Y delta stays small (<0.08 m) — eased, no stair pop', maxDy < 0.08, { maxDy: +maxDy.toFixed(4), frames: stairTrace.length })

  // --- 5. 12° ramp -----------------------------------------------------------
  await demo(() => window.__avatarDemo.setMode('slope', { s: 4.0 }))
  await sleep(900)
  const slope = await waitFor((s) => s.state === 'walk' && Math.abs(s.slopeDegrees - 12) < 0.05 && s.clipTime > 0.2 && s.clipTime < 0.45, 'slope walk')
  result.snapshots.slope = slope
  const expectedSlopeTs = (1.5 / 1.495) * (1 + (12 * Math.PI / 180) * 0.5)
  check('slope: 12° slope, speed 1.5, timeScale slope-aware', Math.abs(slope.slopeDegrees - 12) < 0.05 && Math.abs(slope.timeScale - expectedSlopeTs) < 0.01, { slope: slope.slopeDegrees, ts: slope.timeScale, expected: expectedSlopeTs })
  check('slope: ground Y follows 12° ramp', slope.avatarPosition[1] > 0.8 && slope.avatarPosition[1] < 2.0, { y: slope.avatarPosition[1], z: slope.avatarPosition[2] })
  await shot('m11-avatar-slope-1440.png')
  result.screenshots.push('m11-avatar-slope-1440.png')

  // --- 6. Jump (explicit airborne signal) ------------------------------------
  await demo(() => window.__avatarDemo.setMode('jump'))
  const jumpAir = await waitFor((s) => s.state === 'jump' && s.clip === 'Jump' && s.avatarPosition[1] > 0.85 && s.clipTime > 0.18, 'jump apex window')
  result.snapshots.jumpAir = jumpAir
  check('jump: state Jump / clip Jump / airborne above 0.85 m', jumpAir.state === 'jump' && jumpAir.clip === 'Jump' && jumpAir.avatarPosition[1] > 0.85, { y: jumpAir.avatarPosition[1], clipTime: jumpAir.clipTime })
  check('jump: play rate 1.0 + jumpElapsed tracks the clip', Math.abs(jumpAir.timeScale - 1) < 0.01 && jumpAir.jumpElapsed > 0.18, { ts: jumpAir.timeScale, je: jumpAir.jumpElapsed })
  await shot('m11-avatar-jump-1440.png')
  result.screenshots.push('m11-avatar-jump-1440.png')

  // jump mode loops on the flat; stop it and wait for the landing recovery to end
  await demo(() => window.__avatarDemo.setMode('idle'))
  const afterJump = await waitFor((s) => s.state === 'idle' && s.clip === 'Idle', 'jump landing recovery -> idle', 9000)
  result.snapshots.afterJump = afterJump
  check('jump: landing recovery releases to Idle', afterJump.state === 'idle', { state: afterJump.state })
  await sleep(600)
  const afterJumpCloak = await snap()
  result.snapshots.afterJumpCloak = afterJumpCloak.cloakStats
  check('jump: cloak hangs back down after landing (not bunched on the shoulders)', afterJumpCloak.cloakStats.bottomCenterY < 0.9 && afterJumpCloak.cloakStats.minY < 0.8 && afterJumpCloak.cloakStats.maxY < 1.5, afterJumpCloak.cloakStats)

  // --- 7. Jump with no explicit signals (fallback inference from groundY) ----
  await demo(async () => {
    window.__avatarDemo.setJumpSignal(true)
    window.__avatarDemo.setMode('jump')
  })
  const inferred = await waitFor((s) => s.state === 'jump' && s.avatarPosition[1] > 0.5, 'inferred jump')
  result.snapshots.jumpInferred = inferred
  check('jump (inferred): vertical motion alone enters Jump', inferred.state === 'jump' && inferred.clip === 'Jump' && inferred.avatarPosition[1] > 0.5, { y: inferred.avatarPosition[1] })
  await demo(() => window.__avatarDemo.setMode('idle'))
  await waitFor((s) => s.state === 'idle', 'inferred jump recovery -> idle', 9000)
  await demo(() => window.__avatarDemo.setJumpSignal(false))
  await sleep(400)

  // --- 8. TurnLeft (pivot clip + root-yaw compensation) ----------------------
  await demo(() => window.__avatarDemo.setMode('idle', { s: 2.2 }))
  await waitFor((s) => s.state === 'idle' && s.clip === 'Idle', 'idle at turn base', 5000)
  await sleep(400)
  const beforeTurn = await snap()
  await demo(() => window.__avatarDemo.setMode('turnLeft'))
  const turnL = await waitFor((s) => s.state === 'turnLeft' && s.clip === 'TurnLeft' && s.clipTime > 1.1 && s.clipTime < 2.0, 'turnLeft late pivot (large yaw compensation)')
  result.snapshots.turnLeft = turnL
  check('turnLeft: state / clip / heading increased', turnL.state === 'turnLeft' && turnL.clip === 'TurnLeft' && turnL.heading - beforeTurn.heading > 0.4, { dHeading: turnL.heading - beforeTurn.heading })
  check('turnLeft: root yaw compensated (rootYaw != heading)', Math.abs(turnL.heading - turnL.rootYaw) > 0.3, { heading: turnL.heading, rootYaw: turnL.rootYaw, delta: turnL.heading - turnL.rootYaw })
  await shot('m11-avatar-turn-left-1440.png')
  result.screenshots.push('m11-avatar-turn-left-1440.png')
  const afterTurnL = await waitFor((s) => s.state === 'idle' && s.clip === 'Idle', 'turnLeft -> idle', 6000)
  await sleep(350)
  const settledL = await snap()
  result.snapshots.afterTurnLeft = settledL
  check('turnLeft: cloak settles back behind after the pivot', settledL.cloakStats.bottomCenterY < 0.9 && settledL.cloakStats.maxY < 1.5, settledL.cloakStats)
  check('turnLeft: finishes at +90° and hand-back is clean', Math.abs(settledL.heading - beforeTurn.heading - Math.PI / 2) < 0.04 && Math.abs(settledL.rootYaw - settledL.heading) < 0.03, { dHeading: settledL.heading - beforeTurn.heading, rootYaw: settledL.rootYaw, heading: settledL.heading })

  // --- 9. TurnRight ----------------------------------------------------------
  await demo(() => window.__avatarDemo.setMode('turnRight'))
  const turnR = await waitFor((s) => s.state === 'turnRight' && s.clip === 'TurnRight' && s.clipTime > 0.3 && s.clipTime < 0.95, 'turnRight mid pivot')
  result.snapshots.turnRight = turnR
  check('turnRight: state / clip', turnR.state === 'turnRight' && turnR.clip === 'TurnRight', { state: turnR.state, clip: turnR.clip })
  await shot('m11-avatar-turn-right-1440.png')
  result.screenshots.push('m11-avatar-turn-right-1440.png')
  await waitFor((s) => s.state === 'idle' && s.clip === 'Idle', 'turnRight -> idle', 6000)
  await sleep(350)
  const settledR = await snap()
  check('turnRight: ends at -90° from start, root yaw clean', Math.abs(settledR.heading - (beforeTurn.heading - Math.PI / 2)) < 0.04 && Math.abs(settledR.rootYaw - settledR.heading) < 0.03, { heading: settledR.heading, rootYaw: settledR.rootYaw })

  // --- 10. spring-arm sphere-cast collision probe ----------------------------
  await demo(() => window.__avatarDemo.setMode('idle'))
  await waitFor((s) => s.state === 'idle', 'back to idle for probe', 5000)
  await sleep(700)
  const probe = await demo(() => window.__avatarDemo.probeCollision())
  result.snapshots.collisionProbe = probe
  check('spring-arm: probe wall at 1.9 m shortens the arm', probe.hits && probe.blockedArm < probe.restArm - 0.5, probe)
  check('spring-arm: shortens but stays sane (>0.8 m, < wall distance)', probe.blockedArm > 0.8 && probe.blockedArm < probe.wallDistance, { rest: probe.restArm, blocked: probe.blockedArm })
  await sleep(700)
  const afterProbe = await snap()
  check('spring-arm: restores rest length after wall removed', afterProbe.blocked === false && Math.abs(afterProbe.armLength - afterProbe.distance) < 0.15, { arm: afterProbe.armLength, distance: afterProbe.distance, blocked: afterProbe.blocked })
  result.snapshots.afterProbe = afterProbe

  result.checks = {
    passed: passCount,
    total: passCount + failures.length,
    consoleErrors: consoleErrors.length,
    consoleWarnings: consoleWarnings.length,
    failures,
    fps: idle.fps,
    restArm: probe.restArm,
    blockedArm: probe.blockedArm,
    armShrink: probe.shrink,
  }
  result.ok = failures.length === 0 && consoleErrors.length === 0
  result.finishedAt = new Date().toISOString()
} catch (err) {
  result.ok = false
  result.error = String(err && err.stack ? err.stack : err)
  failures.push('exception: ' + String(err))
  console.error('VERIFY EXCEPTION', err)
} finally {
  await browser.close()
}

fs.writeFileSync(resultsPath, JSON.stringify(result, null, 2) + '\n')
console.log('\n--- console errors (' + consoleErrors.length + '): ' + JSON.stringify(consoleErrors))
console.log('--- console warnings (' + consoleWarnings.length + '): ' + JSON.stringify(consoleWarnings.slice(0, 5)))
console.log('--- result: ' + (result.ok ? 'OK' : 'FAILED') + ' -> ' + resultsPath)
if (!result.ok) process.exitCode = 1