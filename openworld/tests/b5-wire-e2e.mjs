/**
 * B5 wiring e2e (task-58): proves the app actually uses the B5 speed tiers and CameraRig.
 *
 * Uses the real dev/e2e build + pointer-locked keyboard input on the street zone:
 *   - boot defaults: tierMode ON (brisk 2.2 m/s), CameraRig first person (eye 1.62)
 *   - V toggles the Havok spring-arm third person camera; camera pose follows the rig
 *   - T toggles tier mode ↔ legacy 2.3/5.0; 1..5 select a base tier; Q/E cycle
 *   - WASD + Shift / C / Shift+C produce run / walk / sprint; simulate() follows tier mode
 *     and accepts opts.speedTier; ?tier=legacy / ?camera=third URL options work
 *   - Space jump → landing telemetry (landingCount / lastLanding)
 *
 * Usage: node tests/b5-wire-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/b5-wire-e2e.json (override with B5_WIRE_E2E_OUT).
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.B5_WIRE_E2E_OUT || resolve(ROOT, 'evidence', 'b5-wire-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1000, height: 640 } })
const page = await context.newPage()
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
const checks = []
const samples = {}
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + detail : '')) }
const round = (x, n = 3) => x == null ? null : Number(x.toFixed(n))
const getState = () => page.evaluate(() => window.__openworld.state())
const getB5 = () => page.evaluate(() => window.__openworld.b5())
async function waitReady(p = page, n = 300) { for (let i = 0; i < n; i++) { try { if (await p.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await p.waitForTimeout(250) } return false }
async function waitFor(pred, timeout = 2500) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if (await pred()) return true; await page.waitForTimeout(60) } return false }
const fwdFromYawPitch = (yaw, pitch) => { const cp = Math.cos(pitch); return [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp] }
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

let apiErrors = []
try {
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready)
  await page.waitForTimeout(300)

  // ---- 1. boot defaults: tier mode brisk + CameraRig first person (legacy pose) ----
  let s = await getState(); let b = await getB5(); samples.boot = { tierMode: s.tierMode, speedTier: s.speedTier, cameraMode: s.cameraMode, arm: b.camera?.armLength }
  check('boot.tierModeDefault', s.tierMode === true && b.tierMode === true && b.baseTier === 'brisk', JSON.stringify({ tierMode: s.tierMode, baseTier: b.baseTier }))
  check('boot.speedTierBrisk', s.speedTier === 'brisk' && b.speedTier === 'brisk', 'speedTier=' + s.speedTier)
  check('boot.cameraFirst', s.cameraMode === 'first' && b.cameraMode === 'first' && b.camera?.mode === 'first' && b.camera?.armLength === 0, JSON.stringify({ cameraMode: s.cameraMode, arm: b.camera?.armLength }))
  check('boot.firstPoseEyeHeight', Math.abs(b.camera.position.y - (s.y + 1.62)) < 1e-6 && Math.abs(b.camera.position.x - s.x) < 1e-6 && Math.abs(b.camera.position.z - s.z) < 1e-6, 'cam.y=' + round(b.camera.position.y, 4) + ' feet.y+1.62=' + round(s.y + 1.62, 4))
  { const f = fwdFromYawPitch(s.yaw, s.pitch); const t = b.camera.target; const p = b.camera.position; const dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z; check('boot.firstPoseForward', Math.abs(dx - f[0]) < 1e-6 && Math.abs(dy - f[1]) < 1e-6 && Math.abs(dz - f[2]) < 1e-6, 'target-position=' + [dx, dy, dz].map((v) => round(v, 4)).join(',')) }
  { const hudTier = await page.locator('#hud-b5-tier').textContent(); const hudCam = await page.locator('#hud-b5-camera').textContent(); check('hud.b5Rows', /brisk/.test(hudTier) && /first/.test(hudCam), hudTier + ' | ' + hudCam) }

  // ---- 2. V toggles third person spring arm; camera pose is the rig pose ----
  await page.keyboard.press('KeyV')
  const thirdOk = await waitFor(async () => (await getState()).cameraMode === 'third')
  b = await getB5(); s = await getState(); samples.third = { cameraMode: s.cameraMode, arm: b.camera.armLength, desired: b.camera.desiredArmLength, blocked: b.camera.blocked, hit: b.camera.hitDistance }
  check('keyV.toThird', thirdOk && b.camera.mode === 'third' && b.camera.armLength > 0.5, JSON.stringify(samples.third))
  check('cameraRig.thirdArm', b.camera.armLength <= b.camera.desiredArmLength + 1e-9 && Math.abs(b.camera.desiredArmLength - Math.hypot(4.2, 0.3)) < 2e-3, 'arm=' + round(b.camera.armLength) + ' desired=' + round(b.camera.desiredArmLength))
  check('cameraRig.thirdPose', Math.abs(dist3(b.camera.pivot, b.camera.position) - b.camera.armLength) < 1e-6 && Math.abs(b.camera.pivot.y - (s.y + 1.55)) < 1e-6, 'pivot->pos=' + round(dist3(b.camera.pivot, b.camera.position)) + ' arm=' + round(b.camera.armLength))
  check('cameraRig.thirdBlockedConsistent', b.camera.blocked ? Math.abs(b.camera.armLength - Math.max(0.02, Math.min(b.camera.desiredArmLength, b.camera.hitDistance - 0.22))) < 1e-5 : b.camera.armLength === b.camera.desiredArmLength, 'blocked=' + b.camera.blocked + ' hit=' + round(b.camera.hitDistance))
  await page.keyboard.press('KeyV')
  check('keyV.backToFirst', await waitFor(async () => (await getState()).cameraMode === 'first') && (await getB5()).camera.armLength === 0)
  const apiCam = await page.evaluate(() => { const a = window.__openworld.setCameraMode('third'); const mid = window.__openworld.state().cameraMode; const c = window.__openworld.toggleCameraMode(); window.__openworld.setCameraMode('first'); return { a, mid, c } })
  check('api.cameraMode', apiCam.a === 'third' && apiCam.mid === 'third' && apiCam.c === 'first', JSON.stringify(apiCam))
  await page.waitForTimeout(150)

  // ---- 3. T toggles tier mode; digits 1..5 and Q/E pick base tiers ----
  await page.keyboard.press('KeyT')
  await page.waitForTimeout(250)
  s = await getState(); check('keyT.tierOff', s.tierMode === false && (await getB5()).tierMode === false, 'tierMode=' + s.tierMode)
  check('keyT.legacySpeedTierNull', s.speedTier === null, 'speedTier=' + s.speedTier)
  await page.keyboard.press('KeyT')
  await page.waitForTimeout(250)
  s = await getState(); check('keyT.tierOn', s.tierMode === true && s.speedTier === 'brisk', 'speedTier=' + s.speedTier)
  await page.keyboard.press('Digit3'); await page.waitForTimeout(200)
  let tierNow = (await getB5()); check('keyDigit3.jog', tierNow.baseTier === 'jog' && tierNow.speedTier === 'jog', JSON.stringify({ base: tierNow.baseTier, tier: tierNow.speedTier }))
  await page.keyboard.press('KeyE'); await page.waitForTimeout(150)
  check('keyE.cycle', (await getB5()).baseTier === 'run', 'baseTier=' + (await getB5()).baseTier)
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(150)
  check('keyQ.cycle', (await getB5()).baseTier === 'jog', 'baseTier=' + (await getB5()).baseTier)
  await page.keyboard.press('Digit2'); await page.waitForTimeout(200)
  check('keyDigit2.brisk', (await getB5()).baseTier === 'brisk' && (await getState()).speedTier === 'brisk')

  // ---- 4. simulate() follows tier mode by default; opts.speedTier overrides; legacy via tierMode off ----
  await page.evaluate(() => window.__openworld.reset()); await page.waitForTimeout(150)
  const simBrisk = await page.evaluate(() => window.__openworld.simulate(3).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks, speedTier: r.speedTier })))
  await page.evaluate(() => window.__openworld.reset()); await page.waitForTimeout(150)
  const simWalk = await page.evaluate(() => window.__openworld.simulate(3, { speedTier: 'walk' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks, speedTier: r.speedTier })))
  await page.evaluate(() => window.__openworld.reset()); await page.waitForTimeout(150)
  const simSprint = await page.evaluate(() => window.__openworld.simulate(3, { speedTier: 'sprint' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks, speedTier: r.speedTier })))
  await page.evaluate(() => window.__openworld.reset()); await page.evaluate(() => window.__openworld.setTierMode(false)); await page.waitForTimeout(150)
  const simLegacy = await page.evaluate(() => window.__openworld.simulate(3).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks, speedTier: r.speedTier })))
  await page.evaluate(() => window.__openworld.setTierMode(true)); await page.waitForTimeout(200)
  samples.simulate = { simBrisk, simWalk, simSprint, simLegacy }
  check('simulate.defaultTierBrisk', simBrisk.ok && simBrisk.speedTier === 'brisk' && simBrisk.endS - 1654.6 > 4, JSON.stringify(simBrisk))
  check('simulate.speedTierOptionWalk', simWalk.ok && simWalk.speedTier === 'walk' && simWalk.endS < simBrisk.endS - 1.5, JSON.stringify(simWalk))
  check('simulate.speedTierOptionSprint', simSprint.ok && simSprint.speedTier === 'sprint' && simSprint.endS > simBrisk.endS + 3, JSON.stringify(simSprint))
  check('simulate.legacyWhenTierOff', simLegacy.ok && simLegacy.speedTier === null, JSON.stringify(simLegacy))
  await page.evaluate(() => window.__openworld.reset()); await page.waitForTimeout(200)

  // ---- 5. real pointer-locked keyboard play: brisk / run / sprint / walk / jog / legacy ----
  await page.click('#start-btn')
  await page.waitForTimeout(500)
  const locked = await page.evaluate(() => document.pointerLockElement?.id === 'view')
  check('play.pointerLocked', locked)
  const speedSample = async () => { const st = await getState(); return { speed: st.speed, tier: st.speedTier, s: st.s } }
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1000)
  const kBrisk = await speedSample(); await page.keyboard.up('KeyW'); await page.waitForTimeout(350)
  samples.keyboard = { brisk: kBrisk }
  check('keyboard.brisk', kBrisk.tier === 'brisk' && Math.abs(kBrisk.speed - 2.2) < 0.12, JSON.stringify({ speed: round(kBrisk.speed), tier: kBrisk.tier }))
  await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(600)
  const kRun = await speedSample(); await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW'); await page.waitForTimeout(350)
  samples.keyboard.run = kRun
  check('keyboard.shiftRun', kRun.tier === 'run' && Math.abs(kRun.speed - 5.0) < 0.2, JSON.stringify({ speed: round(kRun.speed), tier: kRun.tier }))
  await page.keyboard.down('KeyW'); await page.waitForTimeout(200); await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyC'); await page.waitForTimeout(650)
  const kSprint = await speedSample(); await page.keyboard.up('KeyC'); await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW'); await page.waitForTimeout(350)
  samples.keyboard.sprint = kSprint
  check('keyboard.shiftCSprint', kSprint.tier === 'sprint' && Math.abs(kSprint.speed - 6.0) < 0.25, JSON.stringify({ speed: round(kSprint.speed), tier: kSprint.tier }))
  await page.keyboard.down('KeyC'); await page.keyboard.down('KeyW'); await page.waitForTimeout(700)
  const kWalk = await speedSample(); await page.keyboard.up('KeyW'); await page.keyboard.up('KeyC'); await page.waitForTimeout(350)
  samples.keyboard.walk = kWalk
  check('keyboard.cWalk', kWalk.tier === 'walk' && Math.abs(kWalk.speed - 1.35) < 0.12, JSON.stringify({ speed: round(kWalk.speed), tier: kWalk.tier }))
  await page.keyboard.press('Digit3'); await page.keyboard.down('KeyW'); await page.waitForTimeout(700)
  const kJog = await speedSample(); await page.keyboard.up('KeyW'); await page.waitForTimeout(350); await page.keyboard.press('Digit2')
  samples.keyboard.jog = kJog
  check('keyboard.digit3Jog', kJog.tier === 'jog' && Math.abs(kJog.speed - 3.4) < 0.15, JSON.stringify({ speed: round(kJog.speed), tier: kJog.tier }))
  await page.keyboard.press('KeyT'); await page.keyboard.down('KeyW'); await page.waitForTimeout(600)
  const kLegacy = await speedSample(); await page.keyboard.up('KeyW'); await page.waitForTimeout(300)
  samples.keyboard.legacy = kLegacy
  check('keyboard.tLegacySpeed', kLegacy.tier === null && Math.abs(kLegacy.speed - 2.3) < 0.12, JSON.stringify({ speed: round(kLegacy.speed), tier: kLegacy.tier }))
  await page.keyboard.press('KeyT'); await page.waitForTimeout(250)
  check('keyboard.tBackToTier', (await getState()).tierMode === true && (await getState()).speedTier === 'brisk')

  // ---- 6. jump + landing telemetry via the real tick loop ----
  await page.waitForTimeout(400)
  const beforeJump = await getB5()
  await page.keyboard.press('Space'); await page.waitForTimeout(420)
  const midJump = await getB5()
  await page.waitForTimeout(900)
  const afterJump = await getB5(); s = await getState()
  samples.jump = { jumpBefore: beforeJump.jumpCount, jumpMid: midJump.jumpCount, landingBefore: beforeJump.landingCount, landingAfter: afterJump.landingCount, lastLanding: afterJump.lastLanding, airTimeMid: midJump.lastLanding }
  check('jump.counted', midJump.jumpCount === beforeJump.jumpCount + 1, 'jumpCount ' + beforeJump.jumpCount + ' → ' + midJump.jumpCount)
  check('jump.landingTelemetry', afterJump.landingCount > beforeJump.landingCount && afterJump.lastLanding && afterJump.lastLanding.speed > 4 && afterJump.lastLanding.airTime > 0.5, JSON.stringify(afterJump.lastLanding))

  // ---- 7. camera toggle mid-play still solves the spring arm ----
  await page.keyboard.press('KeyV'); await page.waitForTimeout(350)
  b = await getB5(); s = await getState()
  check('play.thirdCamera', b.cameraMode === 'third' && b.camera.mode === 'third' && b.camera.armLength > 0.5 && Math.abs(dist3(b.camera.pivot, b.camera.position) - b.camera.armLength) < 1e-4, JSON.stringify({ arm: round(b.camera.armLength), blocked: b.camera.blocked, hit: round(b.camera.hitDistance) }))
  await page.keyboard.press('KeyV'); await page.waitForTimeout(250)
  check('play.backFirst', (await getState()).cameraMode === 'first' && (await getB5()).camera.armLength === 0)
  apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.mainPage', apiErrors.length === 0 && consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ api: apiErrors.length, console: consoleErrors.length, page: pageErrors.length }))

  // ---- 8. URL options: ?camera=third&tier=jog / ?tier=legacy ----
  const p2 = await context.newPage(); const ce2 = []; const pe2 = []
  p2.on('console', (m) => { if (m.type() === 'error') ce2.push(m.text().slice(0, 300)) }); p2.on('pageerror', (e) => pe2.push(String(e).slice(0, 300)))
  await p2.goto(BASE + '/?zone=street&quality=standard&camera=third&tier=jog&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady(p2); await p2.waitForTimeout(350)
  const s2 = await p2.evaluate(() => ({ ...window.__openworld.state(), b5: window.__openworld.b5() }))
  samples.urlThirdJog = { cameraMode: s2.cameraMode, tierMode: s2.tierMode, speedTier: s2.speedTier, baseTier: s2.b5.baseTier, arm: round(s2.b5.camera?.armLength) }
  check('url.cameraThirdTierJog', ready2 && s2.cameraMode === 'third' && s2.tierMode === true && s2.b5.baseTier === 'jog' && s2.speedTier === 'jog' && s2.b5.camera.armLength > 0.5, JSON.stringify(samples.urlThirdJog))
  await p2.close()
  const p3 = await context.newPage(); const ce3 = []; const pe3 = []
  p3.on('console', (m) => { if (m.type() === 'error') ce3.push(m.text().slice(0, 300)) }); p3.on('pageerror', (e) => pe3.push(String(e).slice(0, 300)))
  await p3.goto(BASE + '/?zone=street&quality=standard&tier=legacy&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready3 = await waitReady(p3); await p3.waitForTimeout(350)
  const s3 = await p3.evaluate(() => window.__openworld.state())
  samples.urlLegacy = { tierMode: s3.tierMode, speedTier: s3.speedTier, cameraMode: s3.cameraMode }
  check('url.tierLegacy', ready3 && s3.tierMode === false && s3.speedTier === null && s3.cameraMode === 'first', JSON.stringify(samples.urlLegacy))
  check('url.errors', ce2.length + pe2.length + ce3.length + pe3.length === 0)
  await p3.close()
} catch (e) {
  console.log('ERR', String(e && e.stack || e).slice(0, 1200))
  checks.push({ id: 'script.exception', ok: false, detail: String(e).slice(0, 500) })
}

const failed = checks.filter((c) => !c.ok)
const report = { schemaVersion: 'b5-wire-e2e-1', generatedAt: new Date().toISOString(), baseUrl: BASE, ok: failed.length === 0, pass: checks.length - failed.length, total: checks.length, checks, samples, consoleErrors, pageErrors }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nB5-WIRE-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' (' + report.pass + '/' + report.total + ') → ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1