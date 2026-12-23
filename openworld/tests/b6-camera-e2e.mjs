/**
 * B6 full-route camera-collision e2e (real app + real Havok, full route).
 *
 * Complements tests/b6-camera-collision.mjs (offline sweep over all 80 collision docs):
 * here the *shipped* app wiring is exercised through window.__openworld on ?zone=full
 * with the default third-person CameraRig and its Havok spring arm. The s samples come
 * from the same authoritative full-route walk (endpoint, mid-route, stairs, apexes),
 * so they are on the same track as the B6 walk trace.
 *
 * Per sample: teleport -> wait for the current cell gate (collision+navigation loaded)
 * -> setView(tangent + {0,+90,-90,180}deg, pitch {0,+0.85,+1.35}) -> snap the arm via
 * first<->third mode -> read b5().camera and assert:
 *   - camera is on the pivot->desired ray at exactly armLength
 *   - blocked  => armLength = min(desired, hitDistance - 0.22) and <= hitDistance - 0.22
 *   - !blocked => hitDistance null and armLength == desiredArmLength
 *   - target == position + forward * lookAhead(8)
 * Also checks the first-person eye (feet.y + 1.62) at the start and that the current
 * cell was gate-ready when sampled (no walkable empty cell for those samples).
 *
 * Usage: node tests/b6-camera-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/b6-camera-e2e.json (override: B6_CAMERA_E2E_OUT).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.B6_CAMERA_E2E_OUT || resolve(ROOT, 'evidence', 'b6-camera-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const worldBuf = readFileSync(resolve(ROOT, 'public/data/world.v2.json'))
const world = JSON.parse(worldBuf.toString('utf8'))
const full = world.routes.find((r) => r.id === 'full')
const worldContentHash = world.contentHash
const worldV2Sha256 = sha256(worldBuf)
const scriptSha256 = sha256(readFileSync(fileURLToPath(import.meta.url)))

// Same-track samples along the authoritative full-route walk: endpoints, mid-route
// spans, all three stair sections (7892.9-8502.6) and the steep/apex areas.
const SAMPLES = [1, 400, 800, 1200, 1600, 2000, 2600, 3200, 3800, 4400, 5000, 5600, 6200, 6800, 7400, 7900, 8000, 8200, 8400, 8650, 9000, 9400, 9700, 9860]
const YAW_OFFSETS = [0, Math.PI / 2, -Math.PI / 2, Math.PI]
const PITCHES = [0, 0.85, 1.35]
const RADIUS = 0.22
const MIN_SPRING_ARM = 0.02
const LOOK_AHEAD = 8
const EPS = 1e-3

const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail ? ' -- ' + detail : '')) }
const round = (x, n = 3) => x == null ? null : Number(x.toFixed(n))

const { chromium: _c } = { chromium }
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1000, height: 640 } })
const page = await context.newPage()
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))

async function waitReady(n = 400) { for (let i = 0; i < n; i++) { try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await page.waitForTimeout(250) } return false }
const getState = () => page.evaluate(() => window.__openworld.state())
const getB5 = () => page.evaluate(() => window.__openworld.b5())
const fwdFromYawPitch = (yaw, pitch) => { const cp = Math.cos(pitch); return [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp] }
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

const samplesOut = []
let violations = 0, blockedCount = 0, freeCount = 0, readyCount = 0
let minClearance = Infinity, maxError = 0
const violationDetails = []
const startedAt = new Date().toISOString(); const t0 = Date.now()

try {
  await page.goto(BASE + '/?zone=full&quality=standard&camera=third&b6cam=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = await waitReady()
  if (ready) { await page.reload({ waitUntil: 'domcontentloaded' }); ready = await waitReady() }
  check('boot.ready', ready)
  if (ready) {
    const boot = await getState(); const bootB5 = await getB5()
    check('boot.thirdCamera', boot.cameraMode === 'third' && bootB5.camera.mode === 'third', 'cameraMode=' + boot.cameraMode)
    check('boot.routeMaxS', Math.abs(boot.routeMaxS - full.sMax) < 1e-6, 'routeMaxS=' + boot.routeMaxS + ' vs ' + full.sMax)

    for (const targetS of SAMPLES) {
      await page.evaluate((s) => window.__openworld.teleportAtS(s), targetS)
      let gateOk = false; let lastStream = null
      const waitStart = Date.now()
      const sNow = (await getState()).s
      const c = full.cells.find((x) => sNow >= x.s[0] - 1e-9 && sNow <= x.s[1] + 1e-9) || full.cells.find((x) => x.id === full.cells[full.cells.length - 1].id)
      const expectedCell = c.id
      for (let i = 0; i < 160; i++) {
        const st = await getState()
        lastStream = st.streaming
        if (lastStream && lastStream.current === expectedCell && lastStream.loaded.includes(expectedCell)) { gateOk = true; break }
        await page.waitForTimeout(125)
      }
      if (gateOk) readyCount++
      let st = await getState()
      const yaw0 = st.yaw
      const row = { targetS, s: round(st.s, 2), expectedCell, cell: lastStream?.current ?? null, gateOk, waitMs: Date.now() - waitStart, poses: 0, blocked: 0, violations: 0 }
      for (const dy of YAW_OFFSETS) for (const pitch of PITCHES) {
        const out = await page.evaluate(([yaw, pitch]) => {
          const o = window.__openworld
          o.setView(yaw, pitch)
          o.setCameraMode('first'); o.setCameraMode('third')
          const b = o.b5(); const s = o.state()
          return { cam: b.camera, x: s.x, y: s.y, z: s.z, s: s.s, yaw: s.yaw, pitch: s.pitch, cell: s.streaming?.current ?? null }
        }, [yaw0 + dy, pitch])
        const c = out.cam
        row.poses++
        let bad = null
        const d = dist3(c.pivot, c.position)
        if (c.mode !== 'third') bad = 'mode ' + c.mode
        else if (Math.abs(d - c.armLength) > 2e-3) bad = 'pivot->camera ' + round(d, 4) + ' != arm ' + round(c.armLength, 4)
        else if (c.armLength < -1e-9 || c.armLength > c.desiredArmLength + 1e-4) bad = 'arm out of range'
        else if (c.blocked) {
          blockedCount++; row.blocked++
          if (c.hitDistance == null || !Number.isFinite(c.hitDistance)) bad = 'blocked without hitDistance'
          else {
            const allowed = Math.max(MIN_SPRING_ARM, Math.min(c.desiredArmLength, c.hitDistance - RADIUS))
            if (Math.abs(c.armLength - allowed) > 5e-3) bad = 'blocked arm ' + round(c.armLength, 4) + ' != allowed ' + round(allowed, 4)
            if (c.armLength > c.hitDistance - RADIUS + 2e-3 && c.hitDistance - RADIUS > MIN_SPRING_ARM) bad = 'camera within collisionRadius of hit'
            const clearance = c.hitDistance - RADIUS - c.armLength
            if (c.hitDistance >= RADIUS && clearance < minClearance) minClearance = clearance
            maxError = Math.max(maxError, Math.abs(c.armLength - allowed))
          }
        } else {
          freeCount++
          if (c.hitDistance !== null) bad = 'unblocked but hitDistance ' + c.hitDistance
          else if (Math.abs(c.armLength - c.desiredArmLength) > 5e-3) bad = 'unblocked arm ' + round(c.armLength, 3) + ' != desired ' + round(c.desiredArmLength, 3)
        }
        // view direction: target == position + forward * lookAhead (app convention)
        const f = fwdFromYawPitch(out.yaw, out.pitch)
        const texp = { x: c.position.x + f[0] * LOOK_AHEAD, y: c.position.y + f[1] * LOOK_AHEAD, z: c.position.z + f[2] * LOOK_AHEAD }
        if (!bad && dist3(c.target, texp) > 0.02) bad = 'target != position + forward*8 (err ' + round(dist3(c.target, texp), 4) + ')'
        if (!bad && out.cell && lastStream && out.cell === lastStream.current && !lastStream.loaded.includes(out.cell)) bad = 'current cell not gate-ready at sample'
        if (bad) { row.violations++; violations++; if (violationDetails.length < 30) violationDetails.push({ targetS, yawOffset: round(dy, 3), pitch, bad }) }
      }
      samplesOut.push(row)
      console.log('sample s=' + targetS + ' cell=' + row.cell + ' gateReady=' + gateOk + ' wait=' + row.waitMs + 'ms poses=' + row.poses + ' blocked=' + row.blocked + ' violations=' + row.violations)
    }

    // first-person eye height on the same route (default fallback): feet.y + 1.62
    const fp = await page.evaluate(() => { const o = window.__openworld; o.setCameraMode('first'); const b = o.b5(); const s = o.state(); return { pos: b.camera.position, y: s.y, mode: b.camera.mode, x: s.x, z: s.z } })
    check('firstPerson.eyeHeight', fp.mode === 'first' && Math.abs(fp.pos.y - (fp.y + 1.62)) < 1e-3 && Math.abs(fp.pos.x - fp.x) < 1e-3 && Math.abs(fp.pos.z - fp.z) < 1e-3, 'eye y=' + round(fp.pos.y, 3) + ' feet.y+1.62=' + round(fp.y + 1.62, 3))
    await page.evaluate(() => window.__openworld.setCameraMode('third'))

    check('camera.samples', samplesOut.length === SAMPLES.length && samplesOut.every((r) => r.poses === YAW_OFFSETS.length * PITCHES.length), 'samples=' + samplesOut.length + ' poses=' + samplesOut.reduce((a, r) => a + r.poses, 0))
    check('camera.gateReady', readyCount === SAMPLES.length, readyCount + '/' + SAMPLES.length + ' samples had current cell gate-ready (collision+navigation loaded)')
    check('camera.exercised', blockedCount > 0 && freeCount > 0, 'blocked=' + blockedCount + ' free=' + freeCount)
    check('camera.invariants', violations === 0, violations + ' violations over ' + samplesOut.reduce((a, r) => a + r.poses, 0) + ' poses; min clearance=' + round(minClearance, 4) + ' m; max clamp err=' + round(maxError, 5), { violations: violationDetails })
    check('camera.cellsCovered', new Set(samplesOut.map((r) => r.cell)).size >= 15, 'distinct cells=' + new Set(samplesOut.map((r) => r.cell)).size)
    check('errors.console', consoleErrors.length === 0, consoleErrors.length + ' console errors')
    check('errors.page', pageErrors.length === 0, pageErrors.length + ' page errors')
  }
} catch (e) {
  check('e2e.exception', false, String(e && e.stack ? e.stack : e).slice(0, 800))
} finally {
  await browser.close()
}

const ok = checks.every((c) => c.ok)
const report = {
  schemaVersion: 'b6-camera-e2e-1',
  generatedAt: new Date().toISOString(),
  startedAt,
  elapsedMs: Date.now() - t0,
  baseUrl: BASE,
  scriptSha256,
  binding: { worldContentHash, worldV2Sha256 },
  config: { samples: SAMPLES, yawOffsets: YAW_OFFSETS, pitches: PITCHES, collisionRadius: RADIUS, minSpringArm: MIN_SPRING_ARM, lookAhead: LOOK_AHEAD },
  summary: { ok, pass: checks.filter((c) => c.ok).length, total: checks.length, samples: samplesOut.length, poses: samplesOut.reduce((a, r) => a + r.poses, 0), blocked: blockedCount, free: freeCount, violations, gateReady: readyCount, distinctCells: new Set(samplesOut.map((r) => r.cell)).size, minClearance: round(minClearance, 4), maxClampError: round(maxError, 5) },
  samples: samplesOut,
  checks,
  violationDetails,
  consoleErrors, pageErrors,
  note: 'Real-app full-route camera collision e2e: ?zone=full&quality=standard&camera=third; teleports sample the same track as the authoritative walk; the real CameraRig + Havok spring arm is driven via window.__openworld.setView/setCameraMode/b5.',
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('B6 CAMERA E2E: ' + (ok ? 'PASS' : 'FAIL') + ' -- ' + report.summary.pass + '/' + report.summary.total + ' checks, ' + report.summary.poses + ' poses, blocked ' + blockedCount + ', violations ' + violations + ' -> ' + OUT)
process.exit(ok ? 0 : 1)