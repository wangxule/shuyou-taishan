/**
 * W3 Daimiao exit connector e2e (task-112).
 * Continuous WALK (simulate, no per-step teleport) from the last courtyard point s=278.64
 * through the exit connector ramp (s 278.64..284.0) → full-001 (s≥284) → s≥330:
 *   - 100% grounded, 0 ungrounded ticks, 0 fallRespawns, no stuck, cell full-001 reached;
 *   - reverse walk s=331 → 284 also grounded;
 *   - screenshots at s≈284.3 and s≈330.7.
 * NOTE: the full gate→courtyard→exit→s330 continuous run is covered by
 * tests/pano-gate-exit-connect-e2e.mjs (task-117, courtyard waypoint route). This test proves
 * the exit connection segment on its own (compatible with previous W3 evidence).
 * Usage: node tests/pano-exit-connect-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-polish-travel/pano-exit-connect-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.EXIT_CONNECT_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-travel', 'pano-exit-connect-e2e.json')
const SHOT_DIR = process.env.EXIT_CONNECT_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-polish-travel', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })
const checks = []
const samples = { shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
const waitFor = async (pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
async function shot(name) { await page.screenshot({ path: resolve(SHOT_DIR, name) }); samples.shots.push('evidence/pano-polish-travel/shots/' + name) }

let failed = false
try {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&exitconnect=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(400)
  check('boot.guardEnabled', (await page.evaluate(() => window.__openworld.travelGuard().enabled)) === true, 'guard enabled')

  // ---- forward: s=278.64 (last courtyard point) -> through exit connector -> full-001 -> s≥330
  const fwd = await page.evaluate(async () => {
    window.__openworld.teleportAtS(278.64)
    const a = window.__openworld.state()
    const r = await window.__openworld.simulate(40, { stopAt: 340, lookAhead: 1.5, traceEvery: 30 })
    const b = window.__openworld.state()
    return { startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fall: r.fallRespawns, fallDelta: b.fallRespawns - a.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS, minY: r.minY, maxY: r.maxY, trace: r.trace, endState: { s: b.s, x: b.x, y: b.y, z: b.z, grounded: b.grounded, screen: b.screen, zone: b.zone } }
  })
  samples.forward = fwd
  const tr = fwd.trace
  const cells = [...new Set(tr.map((t) => t.cell).filter(Boolean))]
  let maxStep = 0
  for (let i = 1; i < tr.length; i++) maxStep = Math.max(maxStep, Math.abs(tr[i].s - tr[i - 1].s))
  check('exit.forwardReachedS330', fwd.endS >= 330 && fwd.endState.s >= 330, 'start=' + fwd.startS + ' end=' + fwd.endS)
  check('exit.forwardGrounded100pct', fwd.groundedTicks === fwd.ticks && fwd.ungroundedTicks === 0, fwd.groundedTicks + '/' + fwd.ticks + ' grounded; ungrounded=' + fwd.ungroundedTicks)
  check('exit.forwardNoFallNoStuck', fwd.fall === 0 && fwd.fallDelta === 0 && fwd.stuck === false && fwd.endState.grounded === true, 'fall=' + fwd.fall + ' stuck=' + fwd.stuck)
  check('exit.crossedS284IntoS001', tr.some((t) => t.s >= 284 && t.cell === 'full-001') && tr[0].s < 284, 'cells=' + cells.join(' → '))
  check('exit.noTeleportJump', maxStep < 3.0, 'max trace Δs/30tick = ' + maxStep.toFixed(2) + ' m')
  check('exit.connectorRampRowsWalked', tr.some((t) => t.s >= 278.64 && t.s < 284) && tr.some((t) => t.s >= 284 && t.s < 290), 'trace covers 278.64→284→290')
  check('exit.endPlaying', fwd.endState.screen === 'playing' && fwd.endState.zone === 'full', fwd.endState.screen + ' / ' + fwd.endState.zone)
  await shot('05-exit-connector-arrived-s330.png')

  // ---- reverse: s=331 -> 284 continuous walk back onto the connector
  const rev = await page.evaluate(async () => {
    window.__openworld.teleportAtS(331)
    await window.__openworldApp.zone.ensureCoverage?.(331)
    const a = window.__openworld.state()
    const r = await window.__openworld.simulate(40, { direction: -1, stopAt: 284, lookAhead: 1.5, traceEvery: 30 })
    const b = window.__openworld.state()
    return { startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallDelta: b.fallRespawns - a.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS, endS2: b.s, grounded: b.grounded }
  })
  samples.reverse = rev
  check('exit.reverseReached284Grounded', rev.endS <= 284.5 && rev.endS >= 283 && rev.groundedTicks === rev.ticks && rev.ungroundedTicks === 0 && rev.fallDelta === 0 && rev.stuck === false, JSON.stringify({ start: rev.startS, end: rev.endS, grounded: rev.groundedTicks + '/' + rev.ticks }))

  // ---- screenshot at the connector itself (visual evidence, not the continuity proof)
  await page.evaluate(() => window.__openworld.teleportAtS(284.3))
  await page.waitForTimeout(500)
  await shot('06-exit-connector-s284.png')
  const at284 = await page.evaluate(() => window.__openworld.state())
  check('exit.s284Grounded', at284.grounded === true && at284.s >= 283.5 && at284.s <= 285.5, JSON.stringify({ s: at284.s, y: at284.y }))

  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('exit.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('exit.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 2), page: pageErrors.slice(0, 2) }))
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 400) : String(error))
}
const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'pano-exit-connect-e2e-1', generatedAt: new Date().toISOString(), base: BASE, checks, passed, failed: checks.length - passed, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('EXIT-CONNECT-E2E: ' + (failed || passed !== checks.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed || passed !== checks.length ? 1 : 0)