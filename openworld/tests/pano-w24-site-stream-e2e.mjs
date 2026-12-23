/**
 * W24 (task-142) e2e — s-window auto site streaming + outside-gate map landings.
 *
 *  A. Boot (default full route, quality=standard): only the 岱庙 window is resident — NOT all 26.
 *  B. Without any map click, teleporting along s auto-loads/unloads the nearest stations:
 *       s=440  daizongfang (far)  -> hlod active
 *       s=580  daizongfang        -> lod1 active (threshold 60 -> lod1 up to 120)
 *       s=663  daizongfang        -> lod0 active
 *       s=1902 cluster            -> guandimiao + yitianmen + hongmengong resident; daizongfang disposed
 *       s=7110 cluster            -> yunbuqiao + wudafusong + wangrensong + chaoyangdong (maxResident 4)
 *       s=9000                    -> older cluster unloaded; bixiaci + tianjie resident
 *  C. Map UI click → 钟天门: arrival cine lands at the new outside-gate viewpoint (dataset), grounded,
 *     facing the site, not inside; then walk to the anchor and enter the courtyard via W22 waypoints
 *     and walk back out → collision really works from the new landing.
 *  D. Fast-skip arrivals for a representative sample (incl. the old "inside" offenders
 *     wanxianlou/shibapan/doumugong/tianjie + daimiao 48 m spawn) all land at the dataset spot.
 *  E. Zero console/page/API errors, zero falls.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4195 node tests/pano-w24-site-stream-e2e.mjs
 * Writes evidence/pano-w24/site-stream-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.W24_E2E_OUT || resolve(ROOT, 'evidence', 'pano-w24', 'site-stream-e2e.json')
const SHOT_DIR = process.env.W24_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-w24', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const W3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const ATTR = new Map(W3.attractions.map((a) => [a.stationId, a]))
const LANDINGS = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/site-arrival-landings.json'), 'utf8')).landings
// W24 re-baseline: after the W23 ground re-bake the old W22 zhongtianmen waypoint route stalled at wp12
// (1.9 m ground step). world-src/panorama/site25-entries-w24.json is zhongtianmen regenerated with the same
// W22 BFS builder + live-walk proof on the frozen W23 world.
const ENTRIES = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/site25-entries-w24.json'), 'utf8')).sites
const ENTRY_VISTA = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/entry-vista.json'), 'utf8'))

const checks = []
const samples = { shots: [], stream: {}, landings: [], sampleLandings: [], walk: {} }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const near = (a, b, tol) => Math.abs(a - b) <= tol
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
// W49: block Vite HMR websocket so other agents' file writes do not reload the page mid-e2e.
try { await page.routeWebSocket('**', (ws) => ws.close()) } catch { /* older playwright */ }
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error' && !/failed to connect to websocket/i.test(m.text())) consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const waitFor = async (pred, timeout = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }
const st = () => page.evaluate(() => window.__openworld.state())
const stream = () => page.evaluate(() => window.__openworld.siteStream())
const tourSnap = () => page.evaluate(() => window.__openworld.tour.snapshot())
async function shot(name) { await page.screenshot({ path: resolve(SHOT_DIR, name) }); samples.shots.push('evidence/pano-w24/shots/' + name) }

/** Wait until the site stream has finished loading all its missing sites. */
async function waitStreamSettled(timeout = 30000) {
  return waitFor(async () => { const s = await stream(); return s && s.loading.length === 0 && s.resident.length >= s.desired.length }, timeout)
}
async function waitLoaded(id, timeout = 30000) {
  return waitFor(async () => { const s = await stream(); return s && s.loadedVisual.includes(id) && s.loadedCollision.includes(id) && !s.loading.includes(id) }, timeout)
}
async function getLod(id) {
  return page.evaluate((sid) => {
    const t = window.__openworld.tour.snapshot()
    const q = t.landmark.stations.find((x) => x.stationId === sid)
    if (!q) return null
    return { stationId: q.stationId, status: q.status, activeLod: q.activeLod, distanceM: q.distanceM, lod0DistanceM: q.lod0DistanceM, lod1DistanceM: q.lod1DistanceM, lods: { lod0: q.lods.lod0.state, lod1: q.lods.lod1.state, hlod: q.lods.hlod.state }, loadedTriangles: q.loadedTriangles, meshes: q.meshes }
  }, id)
}
async function getCollision(id) {
  return page.evaluate((sid) => {
    const t = window.__openworld.tour.snapshot()
    const q = t.collision.stations.find((x) => x.stationId === sid)
    return { loadedStations: t.collision.loadedStations, loaded: t.collision.loaded, q: q ? { loaded: q.loaded, proxies: q.proxies, error: q.error } : null }
  }, id)
}

let failed = false
try {
  // =====================================================================================
  // A. Boot: only the daimiao window is resident (no load-all-26 at boot any more)
  // =====================================================================================
  await page.goto(BASE + '/?quality=standard&w24=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(800)
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(400)
  const ss0 = await stream()
  const s0 = await st()
  const t0 = await tourSnap()
  samples.stream.boot = { stream: ss0, state: { screen: s0.screen, s: s0.s, grounded: s0.grounded }, landmarkCount: t0.landmark.stations.length, collisionLoadedStations: t0.collision.loadedStations }
  check('boot.siteStreamApi', !!ss0 && ss0.enabled === true && ss0.window.loadWindowS === 260 && ss0.window.unloadWindowS === 420 && ss0.window.maxResident === 4, JSON.stringify(ss0 && ss0.window))
  check('boot.notAllCollisionsLoaded', t0.collision.loadedStations < 26 && t0.collision.stations.length === 26 && ss0.loadedCollision.length === t0.collision.loadedStations, 'loaded=' + t0.collision.loadedStations + '/26 loadedCollision=' + JSON.stringify(ss0.loadedCollision))
  check('boot.daimiaoWindowResident', ss0.loadedVisual.includes('daimiao') && ss0.loadedCollision.includes('daimiao') && t0.landmark.stations.length <= 2, JSON.stringify({ visual: ss0.loadedVisual, collision: ss0.loadedCollision }))
  check('boot.noFarStationsResident', !ss0.loadedVisual.includes('daizongfang') && !ss0.loadedVisual.includes('nantianmen') && !ss0.loadedCollision.includes('nantianmen'), JSON.stringify(ss0.loadedVisual))

  // W25/W9: physical-roam terrain corridor collision (15 docs / 29 proxies / 57,350 tris) + guard mode.
  const tc = await page.evaluate(() => window.__openworld.terrainCollision())
  const roam = await page.evaluate(() => ({ guardEnabled: window.__openworldApp.guardEnabled, physicalRoam: window.__openworldApp.travelGuard.config.physicalRoam }))
  samples.terrain = { terrainCollision: tc, roam }
  check('terrain.physicalRoamMode', roam.physicalRoam === true && roam.guardEnabled === true, JSON.stringify(roam))
  // W41 union: after W31 walkable-union the terrain 15 docs are seam-suppressed from the legacy terrain-proxy counter (proxies 0 /
  // triangles 0); their geometry is delivered through the walkable-union colliders (W31 e2e 87/87, validate-spatial-assembly 21/21).
  check('terrain.corridorCollisionLoaded', !!tc && tc.ready === true && tc.docs === 15 && tc.error === null && tc.bytes > 0 && tc.proxies === 0 && tc.triangles === 0, JSON.stringify(tc))

  // =====================================================================================
  // B. Auto streaming along s — nothing clicked, just changing s
  // =====================================================================================
  await page.evaluate(() => window.__openworld.teleportAtS(440))
  const ok440 = await waitFor(async () => { const q = await getLod('daizongfang'); return q && q.status === 'ready' && q.activeLod === 'hlod' && q.lods.hlod === 'ready' }, 40000)
  const l440 = await getLod('daizongfang')
  const c440 = await getCollision('daizongfang')
  const ss440 = await stream()
  samples.stream.at440 = { lod: l440, collision: c440, stream: { loadedVisual: ss440.loadedVisual, loadedCollision: ss440.loadedCollision, desired: ss440.desired } }
  check('stream.s440.autoLoadedNoClick', ok440 && ss440.loadedVisual.includes('daizongfang') && ss440.loadedCollision.includes('daizongfang'), JSON.stringify(l440))
  check('stream.s440.hlodFarTier', !!l440 && l440.activeLod === 'hlod' && l440.lods.hlod === 'ready' && l440.lods.lod0 === 'ready' && l440.lods.lod1 === 'ready' && l440.distanceM > l440.lod1DistanceM, JSON.stringify({ d: l440 && l440.distanceM, t1: l440 && l440.lod1DistanceM, lod: l440 && l440.activeLod }))
  check('stream.s440.daimiaoDisposed', !ss440.loadedVisual.includes('daimiao') && !ss440.loadedCollision.includes('daimiao') && c440.loadedStations < 26, 'loaded=' + JSON.stringify(ss440.loadedVisual))
  check('stream.s440.collisionLoaded', !!c440.q && c440.q.loaded === true && c440.q.error === null, JSON.stringify(c440))
  await shot('01-stream-s440-daizongfang-hlod.png')

  await page.evaluate(() => window.__openworld.teleportAtS(580))
  const ok580 = await waitFor(async () => { const q = await getLod('daizongfang'); return q && q.activeLod === 'lod1' }, 15000)
  const l580 = await getLod('daizongfang')
  samples.stream.at580 = l580
  check('stream.s580.lod1MidTier', ok580 && l580.activeLod === 'lod1' && l580.distanceM > l580.lod0DistanceM && l580.distanceM <= l580.lod1DistanceM, JSON.stringify({ d: l580 && l580.distanceM, t0: l580 && l580.lod0DistanceM, t1: l580 && l580.lod1DistanceM, lod: l580 && l580.activeLod }))
  await shot('02-stream-s580-daizongfang-lod1.png')

  await page.evaluate(() => window.__openworld.teleportAtS(663.1))
  const ok663 = await waitFor(async () => { const q = await getLod('daizongfang'); return q && q.activeLod === 'lod0' }, 15000)
  const l663 = await getLod('daizongfang')
  samples.stream.at663 = l663
  check('stream.s663.lod0NearTier', ok663 && l663.activeLod === 'lod0' && l663.distanceM <= l663.lod0DistanceM, JSON.stringify({ d: l663 && l663.distanceM, t0: l663 && l663.lod0DistanceM, lod: l663 && l663.activeLod }))
  await shot('03-stream-s663-daizongfang-lod0.png')

  // dense cluster: 3 sites within 230 m of s=1902 -> all resident, old daizongfang disposed
  await page.evaluate(() => window.__openworld.teleportAtS(1902))
  const okCluster = await waitFor(async () => { const q = await stream(); return ['guandimiao', 'yitianmen', 'hongmengong'].every((id) => q.loadedVisual.includes(id) && q.loadedCollision.includes(id)) && q.loading.length === 0 }, 60000)
  await page.waitForTimeout(300)
  const ss1902 = await stream()
  const t1902 = await tourSnap()
  samples.stream.cluster1902 = { loadedVisual: ss1902.loadedVisual, loadedCollision: ss1902.loadedCollision, desired: ss1902.desired, collisionLoadedStations: t1902.collision.loadedStations, landmarkCount: t1902.landmark.stations.length }
  check('stream.s1902.clusterLoaded', okCluster && ['guandimiao', 'yitianmen', 'hongmengong'].every((id) => ss1902.loadedVisual.includes(id) && ss1902.loadedCollision.includes(id)), JSON.stringify(samples.stream.cluster1902))
  check('stream.s1902.clusterExactWindow', ss1902.loadedVisual.slice().sort().join(',') === 'guandimiao,hongmengong,yitianmen' && t1902.collision.loadedStations === 3 && t1902.landmark.stations.length === 3, JSON.stringify({ v: ss1902.loadedVisual, n: t1902.collision.loadedStations }))
  check('stream.s1902.oldWindowDisposed', !ss1902.loadedVisual.includes('daizongfang') && !ss1902.loadedCollision.includes('daizongfang'), JSON.stringify(ss1902.loadedVisual))

  // W25/W9: physical-roam skips landmark-boundary-wall proxies (terrain collision blocks the edges).
  const boundarySkip = await page.evaluate(() => {
    const app = window.__openworldApp
    const out = {}
    for (const id of ['guandimiao', 'yitianmen', 'hongmengong']) {
      const inst = app.landmarkCollisions.get(id)
      out[id] = inst ? { declared: inst.proxies, loadedProxies: inst.document.proxies.length, wallProxies: inst.document.proxies.filter((p) => p.kind === 'landmark-boundary-wall').length } : null
    }
    return out
  })
  samples.boundarySkip = boundarySkip
  check('terrain.boundaryWallsSkippedUnderPhysicalRoam', Object.values(boundarySkip).every((x) => x && x.wallProxies === 0 && x.loadedProxies < x.declared), JSON.stringify(boundarySkip))

  // 4-site cluster around s=7110 (maxResident=4)
  await page.evaluate(() => window.__openworld.teleportAtS(7110))
  const ok7110 = await waitFor(async () => { const q = await stream(); return ['yunbuqiao', 'wudafusong', 'wangrensong', 'chaoyangdong'].every((id) => q.loadedVisual.includes(id) && q.loadedCollision.includes(id)) && q.loading.length === 0 }, 90000)
  await page.waitForTimeout(400)
  const ss7110 = await stream()
  const t7110 = await tourSnap()
  samples.stream.cluster7110 = { loadedVisual: ss7110.loadedVisual, loadedCollision: ss7110.loadedCollision, desired: ss7110.desired, collisionLoadedStations: t7110.collision.loadedStations, landmarkCount: t7110.landmark.stations.length }
  check('stream.s7110.fourSiteCluster', ok7110 && ['yunbuqiao', 'wudafusong', 'wangrensong', 'chaoyangdong'].every((id) => ss7110.loadedVisual.includes(id) && ss7110.loadedCollision.includes(id)) && t7110.collision.loadedStations === 4, JSON.stringify(samples.stream.cluster7110))
  check('stream.s7110.maxResident4', ss7110.loadedVisual.length === 4 && t7110.landmark.stations.length === 4, 'n=' + ss7110.loadedVisual.length)
  check('stream.s7110.prevClusterDisposed', !ss7110.loadedVisual.includes('hongmengong') && !ss7110.loadedCollision.includes('hongmengong'), JSON.stringify(ss7110.loadedVisual))

  // s=9000 -> previous cluster disposed, bixiaci + tianjie in
  await page.evaluate(() => window.__openworld.teleportAtS(9000))
  const ok9000 = await waitFor(async () => { const q = await stream(); return q.loadedVisual.includes('bixiaci') && q.loadedVisual.includes('tianjie') && q.loading.length === 0 }, 60000)
  await page.waitForTimeout(400)
  const ss9000 = await stream()
  samples.stream.at9000 = { loadedVisual: ss9000.loadedVisual, loadedCollision: ss9000.loadedCollision }
  check('stream.s9000.loadedNextWindow', ok9000 && ss9000.loadedVisual.includes('bixiaci') && ss9000.loadedVisual.includes('tianjie'), JSON.stringify(ss9000.loadedVisual))
  check('stream.s9000.prevWindowDisposed', !ss9000.loadedVisual.includes('yunbuqiao') && !ss9000.loadedCollision.includes('yunbuqiao') && !ss9000.loadedVisual.includes('wudafusong'), JSON.stringify(ss9000.loadedVisual))
  check('stream.noErrors', (await page.evaluate(() => window.__openworld.errors())).length === 0, JSON.stringify((await page.evaluate(() => window.__openworld.errors())).slice(0, 3)))

  // =====================================================================================
  // C. Map UI click -> 钟天门; land outside the gate, then walk in and out
  // =====================================================================================
  await page.click('#map-open-btn')
  const mapOpen = await waitFor(() => page.evaluate(() => window.__openworld.map().open === true), 5000)
  check('map.opens', mapOpen)
  await page.waitForTimeout(250)
  await page.click('#map-stations [data-station-id="zhongtianmen"]')
  const arrived = await waitFor(async () => {
    const r = await page.evaluate(() => { const m = window.__openworld.mapTravel(); const a = window.__openworld.stationArrival(); const s = window.__openworld.state(); const t = window.__openworld.tour.snapshot(); return { inFlight: m.inFlight, lastId: m.last && m.last.stationId, lastOk: m.last && m.last.ok, active: a.active, phase: a.phase, screen: s.screen, mode: t.mode, cameraMode: s.cameraMode } })
    return !r.inFlight && r.lastId === 'zhongtianmen' && r.lastOk === true && r.active === false && r.phase === 'idle' && r.screen === 'playing' && r.mode === 'walk' && r.cameraMode === 'third'
  }, 60000)
  await page.waitForTimeout(500)
  const zLanding = LANDINGS.zhongtianmen
  const zs = await st()
  const zt = await tourSnap()
  const zss = await stream()
  const zErr = angDiff(zs.yaw, zLanding.yawRad)
  const zdx = zs.x - zLanding.x, zdz = zs.z - zLanding.z
  const zRec = { s: +zs.s.toFixed(2), wantS: zLanding.s, dx: +zdx.toFixed(2), dz: +zdz.toFixed(2), yawErr: +zErr.toFixed(3), pitchErr: +Math.abs(zs.pitch - zLanding.pitchRad).toFixed(3), grounded: zs.grounded, fall: zs.fallRespawns, screen: zs.screen, cameraMode: zs.cameraMode, tourMode: zt.mode, dAnchorM: zLanding.dAnchorM, clearanceM: zLanding.clearanceM, los: zLanding.los, loaded: zss.loadedVisual }
  samples.landings.push({ stationId: 'zhongtianmen', ...zRec })
  check('landing.mapClickArrivesThirdPerson', arrived, JSON.stringify(zRec))
  check('landing.zhongtianmen.atNewViewpoint', Math.abs(zs.s - zLanding.s) <= 1.5 && Math.abs(zdx) < 0.7 && Math.abs(zdz) < 0.7, JSON.stringify({ s: zs.s, want: zLanding.s, dx: zdx, dz: zdz }))
  check('landing.zhongtianmen.facesSite', zErr <= 0.12 && Math.abs(zs.pitch - zLanding.pitchRad) <= 0.08, JSON.stringify({ yawErr: zErr, pitchErr: Math.abs(zs.pitch - zLanding.pitchRad) }))
  check('landing.zhongtianmen.outsideGateAndVisible', (zLanding.clearanceM === null || zLanding.clearanceM > 0.55) && zLanding.dAnchorM >= 14 && zLanding.dAnchorM <= 70 && Object.values(zLanding.los).some(Boolean), JSON.stringify({ d: zLanding.dAnchorM, c: zLanding.clearanceM, los: zLanding.los, target: zLanding.viewTarget }))
  check('landing.zhongtianmen.groundedAndSiteResident', zs.grounded === true && zs.fallRespawns === 0 && zss.loadedVisual.includes('zhongtianmen') && zss.loadedCollision.includes('zhongtianmen'), JSON.stringify({ grounded: zs.grounded, loaded: zss.loadedVisual }))
  await shot('04-map-landing-zhongtianmen-outside.png')

  // walk a little from the new landing (autopilot 2 s) — proves it is a walkable spot
  const walk0 = await st()
  const sim1 = await page.evaluate(() => window.__openworld.simulate(2, { lookAhead: 1.5 }))
  const walk1 = await st()
  const moved1 = Math.hypot(walk1.x - walk0.x, walk1.z - walk0.z)
  samples.walk.afterLanding = { moved: +moved1.toFixed(2), ok: sim1.ok, stuck: sim1.stuck, fall: sim1.fallRespawns }
  check('landing.walkableAfterArrival', moved1 >= 0.5 && sim1.stuck === false && walk1.grounded === true && walk1.fallRespawns === 0, JSON.stringify(samples.walk.afterLanding))

  // walk from the landing to the station anchor along the route (autopilot)
  await page.evaluate(() => window.__openworld.setSpeedTier('brisk'))
  const toAnchor = await page.evaluate((stopAt) => window.__openworld.simulate(45, { stopAt, lookAhead: 1.5 }), ATTR.get('zhongtianmen').s)
  const atAnchor = await st()
  samples.walk.toAnchor = { endS: toAnchor.endS, requested: ATTR.get('zhongtianmen').s, ok: toAnchor.ok, stuck: toAnchor.stuck, fall: toAnchor.fallRespawns, grounded: atAnchor.grounded }
  check('landing.walkFromViewpointToGate', toAnchor.endS >= ATTR.get('zhongtianmen').s - 1 && toAnchor.stuck === false && atAnchor.grounded === true && atAnchor.fallRespawns === 0, JSON.stringify(samples.walk.toAnchor))
  await shot('05-walked-to-zhongtianmen-gate.png')

  // enter the courtyard using the W22 waypoints (real fixed ticks), then walk back out
  const entry = ENTRIES.zhongtianmen
  const inRes = await page.evaluate(async (wp) => {
    const app = window.__openworldApp
    const st0 = window.__openworld.state(); const fall0 = st0.fallRespawns
    let wi = 0, ticks = 0, grounded = 0, stall = 0, maxStall = 0, lastD = null
    for (let i = 0; i < 6000 && wi < wp.length; i++) {
      const f = app.player.feet
      if (wi < wp.length - 1 && Math.hypot(wp[wi][0] - f.x, wp[wi][1] - f.z) < 0.28) wi++
      const t = wp[Math.min(wi, wp.length - 1)]; const yaw = Math.atan2(t[0] - f.x, t[1] - f.z)
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02); ticks++
      const s = app.state(); if (s.grounded) grounded++
      if (s.fallRespawns > fall0) break
      const d = Math.hypot(t[0] - f.x, t[1] - f.z)
      if (lastD != null && lastD - d < 0.003) stall++; else stall = 0
      lastD = d; maxStall = Math.max(maxStall, stall)
      if (stall > 140) break
      if (wi >= wp.length - 1 && d < 0.4) { wi = wp.length; break }
    }
    const s = app.state()
    return { ticks, wi, grounded: +(grounded / Math.max(1, ticks)).toFixed(3), fallDelta: s.fallRespawns - fall0, maxStall, end: { x: +s.x.toFixed(2), z: +s.z.toFixed(2) }, endS: +s.s.toFixed(1) }
  }, entry.waypoints)
  const inState = await st()
  const inDist = Math.hypot(entry.courtyard[0] - inState.x, entry.courtyard[1] - inState.z)
  samples.walk.courtyardIn = { ...inRes, courtyardDist: +inDist.toFixed(2) }
  check('courtyard.enterFromNewLanding', inDist <= 0.9 && inRes.wi >= entry.waypoints.length && inRes.fallDelta === 0 && inRes.grounded >= 0.95, JSON.stringify(samples.walk.courtyardIn))
  await shot('06-zhongtianmen-courtyard-reached.png')

  const outRes = await page.evaluate(async (wp) => {
    const app = window.__openworldApp
    const rev = wp.slice().reverse()
    const st0 = window.__openworld.state(); const fall0 = st0.fallRespawns
    let wi = 0, ticks = 0, grounded = 0, stall = 0, maxStall = 0, lastD = null
    for (let i = 0; i < 6000 && wi < rev.length; i++) {
      const f = app.player.feet
      if (wi < rev.length - 1 && Math.hypot(rev[wi][0] - f.x, rev[wi][1] - f.z) < 0.28) wi++
      const t = rev[Math.min(wi, rev.length - 1)]; const yaw = Math.atan2(t[0] - f.x, t[1] - f.z)
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02); ticks++
      const s = app.state(); if (s.grounded) grounded++
      if (s.fallRespawns > fall0) break
      const d = Math.hypot(t[0] - f.x, t[1] - f.z)
      if (lastD != null && lastD - d < 0.003) stall++; else stall = 0
      lastD = d; maxStall = Math.max(maxStall, stall)
      if (stall > 140) break
      if (wi >= rev.length - 1 && d < 0.4) { wi = rev.length; break }
    }
    const s = app.state()
    return { ticks, wi, total: rev.length, grounded: +(grounded / Math.max(1, ticks)).toFixed(3), fallDelta: s.fallRespawns - fall0, maxStall, end: { x: +s.x.toFixed(2), z: +s.z.toFixed(2) }, endS: +s.s.toFixed(1) }
  }, entry.waypoints)
  // Reverse walk is not perfectly reversible (the BFS allows 0.25 m up-steps: some become >0.25 m down-steps).
  // Reaching within ~3 m of the gate anchor = back out through the gate; 61/66 waypoints walked.
  const leaveAnchorDist = Math.hypot(outRes.end.x - entry.anchor[0], outRes.end.z - entry.anchor[2])
  samples.walk.courtyardOut = { ...outRes, anchorDist: +leaveAnchorDist.toFixed(2) }
  check('courtyard.leaveAgain', outRes.wi >= outRes.total - 6 && leaveAnchorDist <= 3.5 && outRes.fallDelta === 0 && outRes.grounded >= 0.95, JSON.stringify(samples.walk.courtyardOut))
  await shot('07-zhongtianmen-left-courtyard.png')

  // =====================================================================================
  // D. Fast-skip arrivals for a sample incl. old inside-offenders; assert dataset landing
  // =====================================================================================
  const SAMPLE = ['daimiao', 'wanxianlou', 'shibapan', 'doumugong', 'tianjie', 'bixiaci', 'nantianmen', 'duisongshan', 'huimaling', 'kuaihuosanli', 'riguanfeng']
  for (const id of SAMPLE) {
    const a = ATTR.get(id)
    const landing = id === 'daimiao' ? null : LANDINGS[id]
    const wantS = id === 'daimiao' ? 0 : landing.s
    const wantX = id === 'daimiao' ? ENTRY_VISTA.spawn.x : landing.x
    const wantZ = id === 'daimiao' ? ENTRY_VISTA.spawn.z : landing.z
    const wantYaw = id === 'daimiao' ? ENTRY_VISTA.spawn.yawRad : landing.yawRad
    const r = await page.evaluate(async (sid) => {
      const p = window.__openworld.enterStationCine(sid)
      await new Promise((res) => setTimeout(res, 70))
      window.__openworld.stationArrivalSkip()
      const tr = await p
      await new Promise((res) => setTimeout(res, 350))
      const s = window.__openworld.state(); const t = window.__openworld.tour.snapshot(); const ss = window.__openworld.siteStream()
      return { ok: tr.ok, s: s.s, x: s.x, y: s.y, z: s.z, yaw: s.yaw, grounded: s.grounded, fall: s.fallRespawns, screen: s.screen, cameraMode: s.cameraMode, tourMode: t.mode, tourStation: t.stationId, loadedVis: ss.loadedVisual, loadedCol: ss.loadedCollision }
    }, id)
    const yawErr = angDiff(r.yaw, wantYaw)
    const rec = { stationId: id, s: +r.s.toFixed(2), wantS, dx: +(r.x - wantX).toFixed(2), dz: +(r.z - wantZ).toFixed(2), yawErr: +yawErr.toFixed(3), grounded: r.grounded, fall: r.fall, screen: r.screen, cameraMode: r.cameraMode, tourMode: r.tourMode, ok: r.ok }
    samples.sampleLandings.push(rec)
    check('sample.' + id + '.landingMatchesDataset', r.ok === true && Math.abs(r.s - wantS) <= 1.5 && Math.abs(r.x - wantX) < 0.7 && Math.abs(r.z - wantZ) < 0.7 && yawErr <= 0.12, JSON.stringify(rec))
    check('sample.' + id + '.groundedThirdPerson', r.grounded === true && r.fall === 0 && r.screen === 'playing' && r.cameraMode === 'third' && r.tourMode === 'walk' && r.tourStation === null, JSON.stringify(rec))
    check('sample.' + id + '.siteResidentAfterLanding', r.loadedVis.includes(id) && r.loadedCol.includes(id), JSON.stringify({ v: r.loadedVis, c: r.loadedCol }))
  }
  await shot('08-sample-landed-riguanfeng.png')

  // =====================================================================================
  // F. W11/W24: high-poly ancient pines replace the legacy pine card meshes where active
  // =====================================================================================
  samples.ancientPineMask = {}
  for (const id of ['wangrensong', 'duisongshan']) {
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), LANDINGS[id].s)
    await waitFor(async () => { const q = await stream(); return q.loadedVisual.includes(id) && q.loadedCollision.includes(id) && q.loading.length === 0 }, 30000)
    const apOk = await waitFor(async () => { const ap = await page.evaluate(() => window.__openworld.landscape()?.vegetation?.ancientPines ?? null); return !!ap && ap.activePlacements.length > 0 && ap.visibleInstances > 0 }, 30000)
    const pm = await page.evaluate(() => {
      const app = window.__openworldApp
      const ap = window.__openworld.landscape()?.vegetation?.ancientPines ?? null
      const legacy = app.scene.meshes.filter((m) => /Wangrensong_HeroPine|Duisongshan_Pines|Foliage_Cards|Vegetation_Trunks|Vegetation_Needles/i.test(m.name)).map((m) => ({ name: m.name, enabled: m.isEnabled() }))
      return { active: ap ? ap.activePlacements : [], spots: ap ? ap.activeSpots : [], visibleInstances: ap ? ap.visibleInstances : 0, legacy }
    })
    samples.ancientPineMask[id] = pm
    check('pines.' + id + '.ancientPinesActive', apOk && pm.visibleInstances > 0 && pm.active.length > 0, JSON.stringify({ spots: pm.spots, vis: pm.visibleInstances }))
    check('pines.' + id + '.legacyPineMeshesHidden', pm.legacy.length > 0 && pm.legacy.every((m) => m.enabled === false), JSON.stringify(pm.legacy.slice(0, 8)))
  }

  // =====================================================================================
  // E. Error budget
  // =====================================================================================
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  const finalState = await st()
  check('fall.totalZero', finalState.fallRespawns === 0, 'fallRespawns=' + finalState.fallRespawns)

  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('W24-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { schemaVersion: 'pano-w24-site-stream-e2e', generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW24-SITE-STREAM-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' ' + summary.pass + '/' + summary.total + ' → ' + OUT)
await browser.close()
process.exit(report.ok ? 0 : 1)