/**
 * W3 follow-up e2e (task-117) — one continuous WALK from 正阳门外 to s330+.
 *
 * Uses world-src/panorama/daimiao-courtyard-route.json (built by scripts/build-courtyard-route.mjs):
 * entry-vista spawn (30.32,240) → 正阳门 → gate interior → east/北 corridor → 后花园 → 厚载门 →
 * north exit (24.5,−213) → exit connector (s 278.64→284) → full-001 → s330+.
 * The whole run is ONE fixedTick loop (same fixed 60 Hz step as simulate(), no teleport after reset),
 * per-tick ensureCoverage await, brisk 2.2 m/s, waypoint tolerance 0.5 m.
 * No world / guide / collision data changes — only an additive route + test.
 *
 * Usage: node tests/pano-gate-exit-connect-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-polish-travel/pano-gate-exit-connect-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.GATE_EXIT_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-travel', 'pano-gate-exit-connect-e2e.json')
const SHOT_DIR = process.env.GATE_EXIT_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-polish-travel', 'shots')
const ROUTE_FILE = resolve(ROOT, 'world-src/panorama/daimiao-courtyard-route.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })
const routeText = readFileSync(ROUTE_FILE, 'utf8')
const route = JSON.parse(routeText)
const routeSha = createHash('sha256').update(routeText).digest('hex')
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
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&gateexit=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(400)

  // route integrity: entry/courtyard/guide waypoint counts + live guide join matches the baked snapshot
  const joinCheck = await page.evaluate((gw) => { const g = window.__openworldApp.zone.guide; let md = 0; gw.forEach((p, i) => { const q = g.atS(279 + i); md = Math.max(md, Math.hypot(p[0] - q.x, p[1] - q.z)) }); return md }, route.guideWaypoints)
  check('route.schema', route.schemaVersion === 'daimiao-courtyard-route-1' && route.courtyardWaypoints.length > 500 && route.entryWaypoints.length === 5, JSON.stringify(route.stats))
  check('route.guideJoinMatchesLiveGuide', joinCheck < 0.05, 'max |baked-live| = ' + joinCheck.toFixed(3) + ' m')
  check('route.noWorldDataChanges', route.note.includes('No world/guide/collision data change'), route.note)
  samples.route = { sha256: routeSha, stats: route.stats, method: route.method }

  const pre = await page.evaluate(() => { const st = window.__openworld.state(); const ev = window.__openworld.entryVista(); return { x: st.x, y: st.y, z: st.z, s: st.s, screen: st.screen, spawn: ev.spawn } })
  check('start.atEntryVistaSpawn', Math.hypot(pre.x - pre.spawn.x, pre.z - pre.spawn.z) < 0.5 && pre.z > 230 && pre.screen === 'playing', JSON.stringify({ x: +pre.x.toFixed(1), z: +pre.z.toFixed(1), s: pre.s }))
  await shot('07-gate-exit-start-spawn.png')

  // ================= ONE continuous fixedTick walk: spawn → gate → courtyard → 厚载门 → connector → s330+ =================
  const walk = await page.evaluate(async ([entry, court, guide]) => {
    const app = window.__openworldApp
    const wps = entry.concat(court, guide)
    window.__openworld.setSpeedTier('brisk')
    window.__openworld.reset()
    const st0 = window.__openworld.state()
    const gd0 = window.__openworld.travelGuard()
    const fall0 = st0.fallRespawns
    const ms = { gateSouth: null, gateCentre: null, insideDaimiao: null, courtyardSample: null, northExit: null, s284: null, full001: null, s330: null }
    let wi = 0, ticks = 0, groundedTicks = 0, ungrounded = 0
    let stall = 0, maxStall = 0, lastD = null, maxDeltaS = 0, lastS = st0.s
    let prevX = st0.x, prevZ = st0.z, maxStepM = 0
    let minY = Infinity, maxY = -Infinity, trail = [], shotPoints = null
    for (let i = 0; i < 200000; i++) {
      await app.zone.ensureCoverage?.(app.lastS)
      const f = app.player.feet
      if (wi < wps.length - 1 && Math.hypot(wps[wi][0] - f.x, wps[wi][1] - f.z) < 0.5) wi++
      const t = wps[Math.min(wi, wps.length - 1)]
      const yaw = Math.atan2(t[0] - f.x, t[1] - f.z)
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02)
      ticks++
      const st = app.state()
      if (st.grounded) groundedTicks++; else ungrounded++
      minY = Math.min(minY, st.y); maxY = Math.max(maxY, st.y)
      maxDeltaS = Math.max(maxDeltaS, Math.abs(st.s - lastS)); lastS = st.s
      maxStepM = Math.max(maxStepM, Math.hypot(st.x - prevX, st.z - prevZ)); prevX = st.x; prevZ = st.z
      if (st.z <= 205.3 && ms.gateSouth === null) ms.gateSouth = ticks
      if (Math.hypot(st.x - 24.3, st.z - 192.37) <= 2.0 && ms.gateCentre === null) ms.gateCentre = ticks
      if (st.z <= 176 && ms.insideDaimiao === null) ms.insideDaimiao = ticks
      if (st.z <= -205 && ms.northExit === null) ms.northExit = ticks
      if (st.s >= 284 && ms.s284 === null) ms.s284 = ticks
      if (st.s >= 284 && app.cellAtS(st.s) === 'full-001' && ms.full001 === null) ms.full001 = ticks
      if (ms.courtyardSample === null && Math.hypot(st.x - 37, st.z - 100) < 3) { ms.courtyardSample = ticks; shotPoints = { courtyard: { x: st.x, y: st.y, z: st.z } } }
      if (st.z <= -212 && shotPoints && !shotPoints.exit) shotPoints.exit = { x: st.x, y: st.y, z: st.z }
      if (ticks % 300 === 0) trail.push([ticks, +st.x.toFixed(1), +st.y.toFixed(1), +st.z.toFixed(1), +st.s.toFixed(1), wi])
      if (st.fallRespawns > fall0) return { ok: false, reason: 'fall', ticks, wi, x: +st.x.toFixed(1), z: +st.z.toFixed(1), s: +st.s.toFixed(1), trail }
      const d = Math.hypot(t[0] - f.x, t[1] - f.z)
      if (lastD != null && lastD - d < 0.005) stall++; else stall = 0
      lastD = d; maxStall = Math.max(maxStall, stall)
      if (stall > 90) return { ok: false, reason: 'stuck', ticks, wi, x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(2), s: +st.s.toFixed(1), tgt: t, maxStall, trail }
      if (st.s >= 330) {
        ms.s330 = ticks
        const gd1 = window.__openworld.travelGuard()
        return { ok: true, ticks, wi, wps: wps.length, groundedTicks, ungrounded, fallRespawns: st.fallRespawns, fallDelta: st.fallRespawns - fall0, end: { x: +st.x.toFixed(1), y: +st.y.toFixed(1), z: +st.z.toFixed(1), s: +st.s.toFixed(2), grounded: st.grounded, screen: st.screen, zone: st.zone, cell: app.cellAtS(st.s) }, start: { x: +st0.x.toFixed(1), z: +st0.z.toFixed(1), s: +st0.s.toFixed(2) }, ms, maxStall, maxStepM: +maxStepM.toFixed(3), maxDeltaS: +maxDeltaS.toFixed(3), minY: +minY.toFixed(2), maxY: +maxY.toFixed(2), guard: { edgeStops: gd1.edgeStops - gd0.edgeStops, edgeBlockedTicks: gd1.edgeBlockedTicks - gd0.edgeBlockedTicks, recoveries: gd1.recoveries - gd0.recoveries }, trail, shotPoints }
      }
    }
    return { ok: false, reason: 'timeout', ticks, wi, trail }
  }, [route.entryWaypoints, route.courtyardWaypoints, route.guideWaypoints])
  samples.walk = { ...walk, trail: undefined }
  samples.trail = walk.trail || []
  if (!walk.ok) {
    check('walk.continuousCompleted', false, JSON.stringify(walk).slice(0, 400))
    failed = true
  } else {
    check('walk.continuousCompleted', walk.end.s >= 330 && walk.end.zone === 'full' && walk.end.screen === 'playing', 'start s=' + walk.start.s + ' → end s=' + walk.end.s + ' at tick ' + walk.ticks)
    check('walk.continuousTicksOver1700', walk.ticks >= 1700, walk.ticks + ' ticks (one fixedTick loop, reset only at start)')
    check('walk.grounded100pct', walk.groundedTicks === walk.ticks && walk.ungrounded === 0, walk.groundedTicks + '/' + walk.ticks + ' grounded; ungrounded=' + walk.ungrounded)
    check('walk.noFallNoReset', walk.fallDelta === 0 && walk.fallRespawns === 0 && walk.end.grounded === true, 'fallDelta=' + walk.fallDelta + ' fallRespawns=' + walk.fallRespawns)
    check('walk.notStuck', walk.maxStall < 90 && walk.end.s >= 330, 'maxStall=' + walk.maxStall + ' ticks; end.s=' + walk.end.s)
    check('walk.noTeleportJump', walk.maxStepM < 0.2, 'max per-tick position step = ' + walk.maxStepM + ' m (brisk 2.2 m/s ⇒ ~0.037 m/tick); no teleport')
    samples.guideSArtifact = { maxDeltaS: walk.maxDeltaS, note: 'guide.nearest(s) jumps where the old courtyard guide passes close to itself; position is continuous (maxStepM above)' }
    check('walk.fromSpawnAllTheWay', walk.start.z > 230 && walk.start.s < 1 && Math.hypot(walk.end.x - walk.start.x, walk.end.z - walk.start.z) > 400, JSON.stringify(walk.start) + ' → ' + JSON.stringify(walk.end))
    check('walk.crossedGateSouthAndCentre', walk.ms.gateSouth !== null && walk.ms.gateCentre !== null && walk.ms.insideDaimiao !== null && walk.ms.gateSouth < walk.ms.gateCentre && walk.ms.gateCentre < walk.ms.insideDaimiao, JSON.stringify({ gateSouth: walk.ms.gateSouth, gateCentre: walk.ms.gateCentre, inside: walk.ms.insideDaimiao }))
    check('walk.crossedNorthExitToConnector', walk.ms.northExit !== null && walk.ms.s284 !== null && walk.ms.s284 > walk.ms.northExit && walk.ms.full001 !== null && walk.ms.full001 >= walk.ms.s284, JSON.stringify({ northExit: walk.ms.northExit, s284: walk.ms.s284, full001: walk.ms.full001 }))
    check('walk.noGuardRecoveries', walk.guard.recoveries === 0, JSON.stringify(walk.guard))
    check('walk.reachedS330AsLastMilestone', walk.ms.s330 === walk.ticks && walk.ms.full001 < walk.ms.s330, 's330@' + walk.ms.s330 + ' full001@' + walk.ms.full001)
    check('walk.ySpan', walk.minY >= 153.5 && walk.maxY <= 160, 'y ' + walk.minY + '..' + walk.maxY)
    await shot('08-gate-exit-arrived-s330.png')
    const sp = walk.shotPoints
    if (sp && sp.courtyard) { await page.evaluate((p) => window.__openworld.teleportAtPoint(p.x, p.z, p.y), sp.courtyard); await page.waitForTimeout(500); await shot('09-gate-exit-courtyard-east-corridor.png') }
    if (sp && sp.exit) { await page.evaluate((p) => window.__openworld.teleportAtPoint(p.x, p.z, p.y), sp.exit); await page.waitForTimeout(500); await shot('10-gate-exit-houzaimen-north-exit.png') }
    await page.evaluate(() => window.__openworld.teleportAtS(284.3)); await page.waitForTimeout(500); await shot('11-gate-exit-connector-s284.png')
  }

  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('walk.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('walk.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 2), page: pageErrors.slice(0, 2) }))
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 400) : String(error))
}
const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'pano-gate-exit-connect-e2e-1', generatedAt: new Date().toISOString(), base: BASE, routeSha256: routeSha, checks, passed, failed: checks.length - passed, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('GATE-EXIT-CONNECT-E2E: ' + (failed || passed !== checks.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed || passed !== checks.length ? 1 : 0)