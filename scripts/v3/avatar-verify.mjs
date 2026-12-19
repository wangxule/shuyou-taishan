/**
 * M11-D avatar QA: drives the standalone viewer in headless Chromium, asserts
 * the idle/walk/run movie state machine, speed + slope scaling, stair ground
 * sync and the spring-arm collision probe, and saves the 1440x900 screenshots.
 *
 * Usage: start the Vite dev server (port 4174 by default), then
 *   node scripts/v3/avatar-verify.mjs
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
const failures = []
const check = (name, cond, detail) => {
  const ok = !!cond
  if (!ok) failures.push(name + (detail ? ' :: ' + JSON.stringify(detail) : ''))
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + JSON.stringify(detail) : ''))
  return ok
}

async function shot(name) {
  await page.evaluate(() => window.__avatarDemo.setPaused(true))
  await sleep(120)
  const p = path.join(shotsDir, name)
  await page.screenshot({ path: p, timeout: 120000 })
  await page.evaluate(() => window.__avatarDemo.setPaused(false))
  console.log('shot', name)
}

async function waitFor(pred, label, timeout = 12000) {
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
  await page.waitForFunction(() => !!window.__avatarDemo?.ready, undefined, { timeout: 60000 })
  await sleep(1200)

  // --- 1. idle, front-facing 3/4 portrait -----------------------------------
  await demo(() => {
    window.__avatarDemo.setMode('idle')
    window.__avatarDemo.setOrbit({ yawOffset: 2.55, pitch: 0.12, distance: 3.6 })
  })
  await sleep(1000)
  const idle = await snap()
  result.snapshots.idle = idle
  check('idle: state', idle.state === 'idle' && idle.speed === 0 && idle.weights.idle > 0.99, { state: idle.state, w: idle.weights })
  check('idle: camera distance/arm 3.6 (orbit unchanged, no collision)', Math.abs(idle.armLength - 3.6) < 0.02, { arm: idle.armLength })
  await shot('m11-avatar-idle-standing-1440.png')
  result.screenshots.push('m11-avatar-idle-standing-1440.png')

  // --- 2. fade idle -> walk, then walk screenshot ---------------------------
  const fade = await page.evaluate(async () => {
    const d = window.__avatarDemo
    const before = d.getSnapshot()
    d.setMode('walk')
    await new Promise((r) => setTimeout(r, 45))
    const mid = d.getSnapshot()
    await new Promise((r) => setTimeout(r, 400))
    const after = d.getSnapshot()
    return { before, mid, after }
  })
  result.snapshots.fadeIdleToWalk = fade
  check('fade: mid-crossfade has both idle and walk weight > 0', fade.mid.weights.idle > 0 && fade.mid.weights.walk > 0, fade.mid.weights)
  check('fade: after 445ms walk weight > .95, idle < .05', fade.after.weights.walk > 0.95 && fade.after.weights.idle < 0.05, fade.after.weights)
  await waitFor((s) => s.state === 'walk' && s.clipTime > 0.25 && s.clipTime < 0.42, 'walk clip phase')
  const walk = await snap()
  result.snapshots.walk = walk
  check('walk: state / speed 1.35 / timeScale 1', walk.state === 'walk' && walk.speed === 1.35 && Math.abs(walk.timeScale - 1) < 0.01, { state: walk.state, speed: walk.speed, ts: walk.timeScale })
  await shot('m11-avatar-walk-1440.png')
  result.screenshots.push('m11-avatar-walk-1440.png')

  // --- 3. run ---------------------------------------------------------------
  await demo(() => window.__avatarDemo.setMode('run'))
  await waitFor((s) => s.state === 'run' && s.weights.run > 0.95 && s.clipTime > 0.2 && s.clipTime < 0.42, 'run clip phase after fade')
  const run = await snap()
  result.snapshots.run = run
  check('run: state / speed 4.0 / timeScale 1 / full run weight', run.state === 'run' && run.speed === 4.0 && Math.abs(run.timeScale - 1) < 0.01 && run.weights.run > 0.95, { state: run.state, speed: run.speed, ts: run.timeScale, w: run.weights })
  await shot('m11-avatar-run-1440.png')
  result.screenshots.push('m11-avatar-run-1440.png')

  // --- 4. stairs: ground snap + slope-aware playback -------------------------
  await demo(() => window.__avatarDemo.setMode('steps', { s: 4.6 }))
  await sleep(900)
  const steps = await waitFor((s) => s.state === 'walk' && s.avatarPosition[1] > 1.0 && s.slopeDegrees > 25 && s.clipTime > 0.2 && s.clipTime < 0.45, 'steps climb')
  result.snapshots.steps = steps
  const stepY = steps.avatarPosition[1]
  const onStepTop = Math.abs(stepY / 0.16 - Math.round(stepY / 0.16)) < 1e-6
  const expectedStepsTs = (1.0 / 1.35) * (1 + (25.201123645475068 * Math.PI / 180) * 0.5)
  check('steps: state walk on stair slope ~25.2°', steps.state === 'walk' && Math.abs(steps.slopeDegrees - 25.2) < 0.05, { slope: steps.slopeDegrees })
  check('steps: feet snapped to a 0.16 m stair tread top', onStepTop && stepY > 1.0, { y: stepY, z: steps.avatarPosition[2] })
  check('steps: slope-aware timeScale = (1.0/1.35)*(1+slope*0.5)', Math.abs(steps.timeScale - expectedStepsTs) < 0.01, { got: steps.timeScale, expected: expectedStepsTs })
  await shot('m11-avatar-steps-1440.png')
  result.screenshots.push('m11-avatar-steps-1440.png')

  // --- 5. 12° ramp -----------------------------------------------------------
  await demo(() => window.__avatarDemo.setMode('slope', { s: 4.0 }))
  await sleep(900)
  const slope = await waitFor((s) => s.state === 'walk' && Math.abs(s.slopeDegrees - 12) < 0.05 && s.clipTime > 0.2 && s.clipTime < 0.45, 'slope walk')
  result.snapshots.slope = slope
  const expectedSlopeTs = (1.25 / 1.35) * (1 + (12 * Math.PI / 180) * 0.5)
  check('slope: 12° slope, speed 1.25, timeScale slope-aware', Math.abs(slope.slopeDegrees - 12) < 0.05 && Math.abs(slope.timeScale - expectedSlopeTs) < 0.01, { slope: slope.slopeDegrees, ts: slope.timeScale, expected: expectedSlopeTs })
  check('slope: ground Y follows 12° ramp', slope.avatarPosition[1] > 0.8 && slope.avatarPosition[1] < 2.0, { y: slope.avatarPosition[1], z: slope.avatarPosition[2] })
  await shot('m11-avatar-slope-1440.png')
  result.screenshots.push('m11-avatar-slope-1440.png')

  // --- 6. spring-arm sphere-cast collision probe -----------------------------
  await demo(() => window.__avatarDemo.setMode('idle'))
  await sleep(800)
  const probe = await demo(() => window.__avatarDemo.probeCollision())
  result.snapshots.collisionProbe = probe
  check('spring-arm: probe wall at 1.9 m shortens the arm', probe.hits && probe.blockedArm < probe.restArm - 0.5, probe)
  check('spring-arm: shortens but stays sane (>0.8 m, < wall distance)', probe.blockedArm > 0.8 && probe.blockedArm < probe.wallDistance, { rest: probe.restArm, blocked: probe.blockedArm })
  await sleep(600)
  const after = await snap()
  check('spring-arm: restores rest length after wall removed', Math.abs(after.armLength - after.distance) < 0.15 || after.blocked === false, { arm: after.armLength, distance: after.distance, blocked: after.blocked })
  result.snapshots.afterProbe = after

  // --- 7. back to idle after run, weights fade back ---------------------------
  await demo(() => window.__avatarDemo.setMode('run'))
  await sleep(350)
  const run2 = await snap()
  await demo(() => window.__avatarDemo.setMode('idle'))
  await sleep(400)
  const idle2 = await snap()
  check('state machine: run -> idle returns to idle with full idle weight', run2.state === 'run' && idle2.state === 'idle' && idle2.weights.idle > 0.95, { run2: run2.state, idle2: idle2.state, w: idle2.weights })

  result.checks = {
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
