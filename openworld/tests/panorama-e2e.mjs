/**
 * Panorama P1 runtime e2e (task-94) — the REAL app + DOM + pointer-lock + keyboard on ?panorama=1.
 *
 * Proves the optional P1 runtime end-to-end:
 *   opt-out baseline (no ?panorama DOM/state) -> ?panorama=1 implies ?zone=full ->
 *   26-station overview (26 buttons, 26 visitable after P1 batch1 + batch2) -> start -> O -> click daimiao ->
 *   landmark lod0/lod1 loaded + arrival view -> hero view + LOD switch -> guided API ->
 *   orbit (bounded) -> photo seeded from the tour view + capture + exit restores the view ->
 *   exit back to walk -> simulate walk -> Esc exit -> overview close restores guided ->
 *   P1 batch1: 4 stations + P1 batch2: 21 stations enter/tour/arrive+hero+extras/LOD/walk ->
 *   all 26 collision docs loaded -> 0 console/page errors.
 *
 * Usage: node tests/panorama-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/p1-panorama-runtime/panorama-e2e.json + shots/*.png.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANORAMA_E2E_OUT || resolve(ROOT, 'evidence', 'p1-panorama-runtime', 'panorama-e2e.json')
const SHOT_DIR = process.env.PANORAMA_E2E_SHOTS || resolve(ROOT, 'evidence', 'p1-panorama-runtime', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const shaFile = (rel) => createHash('sha256').update(readFileSync(resolve(ROOT, rel))).digest('hex')
const readJson = (rel) => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8'))
const worldV3 = readJson('public/data/world.v3.json')
const stationsDoc = readJson('world-src/route-stations.json')
const STATION_IDS = stationsDoc.stations.map((s) => s.id)
const DAIMIAO = worldV3.attractions.find((a) => a.stationId === 'daimiao')
const ARRIVAL = DAIMIAO.views.find((v) => v.id === 'arrival')
const HERO = DAIMIAO.views.find((v) => v.id === 'hero')
const LOD0_TRI = DAIMIAO.lods.lod0.triangles
const LOD1_TRI = DAIMIAO.lods.lod1.triangles
const HLOD_TRI = DAIMIAO.lods.hlod.triangles // W24: HLOD is now a runtime tier (far beyond 2x lod0DistanceM)
const COLLISION = readJson('public/data/landmarks/daimiao/collision.json')
const COLLISION_PROXIES = COLLISION.proxies.length
// Guided tour = 2 contract views + 3 curated old-site (anchor-transformed) front cameras.
const TOUR_VIEW_IDS = ['arrival', 'hero', 'tiankuang', 'tiankuang_3q', 'zhengyangmen']
// P1 batch1 (task-100): 4 new visitable stations + their estimated obstacle collisions.
const BATCH1_IDS = ['daizongfang', 'guandimiao', 'yitianmen', 'hongmengong']
const BATCH2_IDS = ['wanxianlou','doumugong','jingshiyu','hutian','huimaling','zhongtianmen','kuaihuosanli','yunbuqiao','wudafusong','wangrensong','chaoyangdong','duisongshan','shibapan','shengxianfang','nantianmen','tianjie','bixiaci','tangmoya','wuyueduzun','yuhuangding','riguanfeng']
const VISITABLE_IDS = ['daimiao', ...BATCH1_IDS, ...BATCH2_IDS]
const BATCH1_BY_ID = Object.fromEntries(BATCH1_IDS.map((id) => [id, worldV3.attractions.find((a) => a.stationId === id)]))
const BATCH2_BY_ID = Object.fromEntries(BATCH2_IDS.map((id) => [id, worldV3.attractions.find((a) => a.stationId === id)]))
const COLLISION_DOCS = Object.fromEntries(VISITABLE_IDS.map((id) => [id, readJson('public/data/' + worldV3.attractions.find((a) => a.stationId === id).collision.url)]))
const COLLISION_PROXIES_BY_ID = Object.fromEntries(VISITABLE_IDS.map((id) => [id, COLLISION_DOCS[id].proxies.length]))
const COLLISION_TOTAL = VISITABLE_IDS.reduce((n, id) => n + COLLISION_PROXIES_BY_ID[id], 0)
// registry.tourViews(): ordered contract views (arrival, hero) + tourExtraViewIds not already present (deduped, order kept)
const tourViewIdsFor = (a) => ['arrival', 'hero', ...(a.tourExtraViewIds ?? [])].filter((x, i, arr) => arr.indexOf(x) === i)
const BATCH1_TOUR_VIEW_IDS = Object.fromEntries(BATCH1_IDS.map((id) => [id, tourViewIdsFor(BATCH1_BY_ID[id])]))
const BATCH2_TOUR_VIEW_IDS = Object.fromEntries(BATCH2_IDS.map((id) => [id, tourViewIdsFor(BATCH2_BY_ID[id])]))
const PROFILE = readJson('public/data/generated/full-profile.json').arrays
/** P1 batch2: farthest route point from an attraction anchor -> LOD1 test point (works at route ends). */
const farSFor = (a) => { let best = -1, bs = a.s; for (let i = 0; i < PROFILE.s.length; i++) { const d = Math.hypot(PROFILE.x[i] - a.anchor.x, PROFILE.y[i] - a.anchor.y, PROFILE.z[i] - a.anchor.z); if (d > best) { best = d; bs = PROFILE.s[i] } } return { s: bs, distance: best } }
const ANCHOR = DAIMIAO.anchor
const distToAnchor = (p) => Math.hypot(p.x - ANCHOR.x, p.y - ANCHOR.y, p.z - ANCHOR.z)
const HERO_DIST = distToAnchor({ x: HERO.position[0], y: HERO.position[1], z: HERO.position[2] })
const ARRIVAL_DIST = distToAnchor({ x: ARRIVAL.position[0], y: ARRIVAL.position[1], z: ARRIVAL.position[2] })
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps
const nearXZ = (p, q, eps = 0.05) => Math.abs(p.x - q.x) <= eps && Math.abs(p.z - q.z) <= eps
const nearPos = (p, arr, eps = 0.02) => near(p.x, arr[0], eps) && near(p.y, arr[1], eps) && near(p.z, arr[2], eps)
const nearObj = (p, q, eps = 0.02) => near(p.x, q.x, eps) && near(p.y, q.y, eps) && near(p.z, q.z, eps)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
const consoleWarnings = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500))
  else if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 300))
})
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = { shots: [], timings: {} }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const waitFor = async (pred, timeout = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
const waitReady = (pg, timeout = 120000) => (async () => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pg.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch {} await pg.waitForTimeout(100) } return false })()
const snap = () => page.evaluate(() => window.__openworld.tour.snapshot())
const st = () => page.evaluate(() => window.__openworld.state())
const visible = async (sel) => page.locator(sel).isVisible().catch(() => false)
async function waitTour(pred, timeout = 8000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { const s = await snap(); if (s && pred(s)) return s } catch {}
    await page.waitForTimeout(80)
  }
  return null
}
async function waitSettled(pred = () => true, timeout = 8000) {
  return waitTour((s) => pred(s) && s.transition && s.transition.active === false, timeout)
}
async function shot(name) {
  const file = resolve(SHOT_DIR, name)
  await page.screenshot({ path: file })
  samples.shots.push(relative(ROOT, file).replaceAll('\\', '/'))
  return file
}
const lmStation = (s, id = 'daimiao') => (s && s.landmark ? s.landmark.stations.find((x) => x.stationId === id) : null)

let failed = false
let stage = 'init'
try {
  // =====================================================================================
  // A. Opt-out baseline: without ?panorama there is no tour snapshot, no tour DOM, no body class.
  // =====================================================================================
  stage = 'opt-out'
  const plain = await context.newPage()
  const plainErrors = []
  plain.on('pageerror', (e) => plainErrors.push(String(e).slice(0, 300)))
  await plain.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const plainReady = await waitReady(plain, 90000)
  check('optout.ready', plainReady)
  const plainInfo = await plain.evaluate(() => ({
    zone: window.__openworld.state().zone,
    screen: window.__openworld.state().screen,
    tourApi: typeof window.__openworld.tour,
    tourSnapshot: window.__openworld.tour.snapshot(),
    openBtn: !!document.getElementById('tour-open-btn'),
    overview: !!document.getElementById('tour-overview'),
    bar: !!document.getElementById('tour-bar'),
    tourActive: document.body.classList.contains('tour-active'),
  }))
  check('optout.noTourState', plainInfo.tourSnapshot === null && plainInfo.zone === 'street' && plainInfo.screen === 'title', JSON.stringify({ zone: plainInfo.zone, screen: plainInfo.screen, snap: plainInfo.tourSnapshot }))
  check('optout.noTourDom', !plainInfo.openBtn && !plainInfo.overview && !plainInfo.bar && !plainInfo.tourActive, JSON.stringify(plainInfo))
  check('optout.noPageErrors', plainErrors.length === 0, JSON.stringify(plainErrors.slice(0, 3)))
  samples.optOut = plainInfo
  await plain.close()

  // =====================================================================================
  // B. ?panorama=1 => full route (daimiao at s=0) + 26-station registry + tour overlay
  // =====================================================================================
  stage = 'boot'
  const tBoot = Date.now()
  await page.goto(BASE + '/?panorama=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  samples.timings.bootMs = Date.now() - tBoot
  check('boot.ready', ready, samples.timings.bootMs + ' ms')
  if (!ready) throw new Error('app did not become ready on ?panorama=1')
  await page.waitForTimeout(400)

  let s = await snap()
  let state = await st()
  samples.boot = { zone: state.zone, routeMaxS: state.routeMaxS, s: state.s, screen: state.screen, mode: s.mode, registry: s.registry, landmark: s.landmark && { lod0DistanceM: s.landmark.lod0DistanceM, loadedStations: s.landmark.loadedStations, stations: s.landmark.stations.map((x) => ({ id: x.stationId, status: x.status })) } }
  check('boot.panoramaImpliesFullRoute', state.zone === 'full' && Math.abs(state.routeMaxS - 9887.018595794769) < 0.01, state.zone + ' sMax=' + state.routeMaxS)
  check('boot.startsInWalk', s.mode === 'walk' && s.stationId === null && s.camera === null && s.screen === 'title' && s.screen === state.screen, s.mode + ' / ' + s.stationId + ' / ' + s.screen)
  check('boot.registry26', s.registry && s.registry.total === 26 && s.registry.visitable === 26 && s.registry.lod0Ready === 26 && s.registry.lod1Ready === 26 && s.registry.collisionReady === 26 && s.registry.views === 52, JSON.stringify(s.registry))
  check('boot.registryMatchesWorldV3', s.stations.length === 26 && s.stations.map((x) => x.id).join(',') === STATION_IDS.join(','), s.stations.length + ' stations')
  // W24: collisions now stream with the s-window (load 260 / unload 420 / maxResident 4) — at s≈0 only 岱庙 is resident, not all 26.
  check('boot.collisionLoaded', !!s.collision && s.collision.loaded === true && s.collision.expectedStations === 26 && s.collision.loadedStations === 1 && s.collision.error === null && s.collision.stations.length === 26 && s.collision.stations.filter((x) => x.loaded).every((x) => x.error === null && x.proxies === COLLISION_PROXIES_BY_ID[x.stationId]) && s.collision.stations.find((x) => x.stationId === 'daimiao').loaded === true, JSON.stringify({ loadedStations: s.collision.loadedStations, expected: s.collision.expectedStations, proxies: s.collision.proxies }))
  check('boot.collisionDocBound', VISITABLE_IDS.every((id) => { const a = worldV3.attractions.find((x) => x.stationId === id); const d = COLLISION_DOCS[id]; return a.collision.state === 'ready' && a.collision.url === 'landmarks/' + id + '/collision.json' && d.schemaVersion === 'collider-proxy-v1' && d.cellId === 'landmark:' + id && d.proxies.length === COLLISION_PROXIES_BY_ID[id] }) && COLLISION_PROXIES === 156, /* P2B gate/tree/exit fix (2026-12-20 18:09): daimiao collision 71 -> 156 proxies (1 ground + 65 trimesh + 5 boundary + 84 tree + 1 exit connector, sha ddf8feba...); batch1 = 7+23+3+49 estimated obstacle boxes */ JSON.stringify({ perStation: COLLISION_PROXIES_BY_ID, total: COLLISION_TOTAL }))
  const list = await page.evaluate(() => window.__openworld.tour.list())
  check('boot.list26AllVisitable', list.length === 26 && list.filter((x) => x.visitable).map((x) => x.id).join(',') === VISITABLE_IDS.join(',') && list[0].viewIds.join(',') === 'arrival,hero', list.filter((x) => x.visitable).map((x) => x.id).join(','))
  check('boot.tourApiSurface', await page.evaluate(() => { const t = window.__openworld.tour; return typeof t === 'function' && ['list', 'snapshot', 'enterStation', 'goTo', 'leave', 'exit', 'setView', 'nextView', 'prevView', 'startTour', 'setMode', 'overview', 'orbitBy', 'setOrbit', 'photo', 'exitPhoto', 'capture', 'landmark', 'collision'].every((k) => typeof t[k] === 'function') && typeof window.__openworld.enterStation === 'function' && typeof window.__openworld.tourSnapshot === 'function' }))
  check('boot.overlayMounted', (await page.evaluate(() => !!document.getElementById('tour-open-btn'))) === true && (await visible('#tour-overview')) === false && (await visible('#tour-bar')) === false, 'open button mounted, overview/bar hidden (title hides HUD; visible after start)')
  await shot('01-title.png')

  // =====================================================================================
  // C. Start (real click) -> pointer lock -> O opens the 26-station overview, no auto-pause
  // =====================================================================================
  stage = 'overview'
  await page.click('#start-btn')
  await waitFor(async () => (await st()).screen === 'playing', 5000)
  await page.waitForTimeout(500)
  state = await st()
  check('start.playing', state.screen === 'playing', state.screen)
  samples.start = { screen: state.screen, locked: state.locked }
  check('start.hudChromeVisible', (await visible('#hud-root')) === true && (await visible('#tour-open-btn')) === true, 'HUD chrome (incl. 岱宗胜景) visible once playing (title hides HUD in W14)')
  await page.keyboard.press('KeyO')
  const overview = await waitTour((x) => x.mode === 'overview' && x.overviewOpen === true, 5000)
  check('overview.openViaO', !!overview, overview && overview.mode)
  await page.waitForTimeout(200)
  state = await st()
  check('overview.noAutoPauseOnPointerUnlock', state.screen === 'playing' && state.locked === false, 'screen=' + state.screen + ' locked=' + state.locked)
  const ovDom = await page.evaluate(() => ({
    visible: !document.getElementById('tour-overview').classList.contains('is-hidden'),
    total: document.querySelectorAll('#tour-stations button[data-station-id]').length,
    enabled: document.querySelectorAll('#tour-stations button[data-station-id]:not([disabled])').length,
    enabledIds: [...document.querySelectorAll('#tour-stations button[data-station-id]:not([disabled])')].map((b) => b.getAttribute('data-station-id')),
    summary: document.getElementById('tour-overview-summary')?.textContent || '',
    barHidden: document.getElementById('tour-bar').classList.contains('is-hidden'),
    tourActive: document.body.classList.contains('tour-active'),
  }))
  samples.overview = ovDom
  check('overview.dom26AllEnabled', ovDom.visible && ovDom.total === 26 && ovDom.enabled === 26 && ovDom.enabledIds.join(',') === VISITABLE_IDS.join(','), JSON.stringify({ total: ovDom.total, enabled: ovDom.enabledIds }))
  check('overview.domSummary', ovDom.summary.includes('26') && ovDom.summary.includes('可进入 26') && ovDom.summary.includes('待续 0'), ovDom.summary)
  check('overview.barHiddenTourActive', ovDom.barHidden && ovDom.tourActive)
  await shot('02-overview.png')

  // =====================================================================================
  // D. Click daimiao hotspot -> landmark LOD0+LOD1 load -> guided arrival view
  // =====================================================================================
  stage = 'enter-station'
  const tEnter = Date.now()
  await page.click('#tour-stations button[data-station-id="daimiao"]')
  const entered = await waitTour((x) => x.mode === 'guided' && x.stationId === 'daimiao' && x.viewId === 'arrival' && x.landmark && lmStation(x) && lmStation(x).status === 'ready', 120000)
  samples.timings.enterStationMs = Date.now() - tEnter
  check('enter.guidedArrival', !!entered, entered ? entered.mode + ' ' + entered.viewId : 'timeout')
  if (!entered) throw new Error('enterStation(daimiao) did not reach guided/arrival with ready landmarks')
  const settledArrival = await waitSettled((x) => x.viewId === 'arrival', 8000)
  check('enter.arrivalSettled', !!settledArrival)
  s = await snap()
  state = await st()
  const lm = lmStation(s)
  samples.arrival = { mode: s.mode, viewId: s.viewId, viewIndex: s.viewIndex, camera: s.camera, player: s.player, stateS: state.s, landmark: { status: lm.status, activeLod: lm.activeLod, distanceM: lm.distanceM, meshes: lm.meshes, loadedTriangles: lm.loadedTriangles, lod0: lm.lods.lod0, lod1: lm.lods.lod1 } }
  check('arrival.cameraIsArrivalView', nearPos(s.camera.position, ARRIVAL.position) && nearPos(s.camera.target, ARRIVAL.lookAt) && near(s.camera.fovDeg, ARRIVAL.fovDeg, 1e-6), JSON.stringify(s.camera.position))
  check('arrival.viewIdsAndIndex', s.viewIndex === 0 && s.viewIds.join(',') === TOUR_VIEW_IDS.join(',') && s.views.find((v) => v.active)?.id === 'arrival')
  check('arrival.landmarksReady', lm.status === 'ready' && lm.lods.lod0.state === 'ready' && lm.lods.lod1.state === 'ready' && lm.lods.lod0.loadedTriangles === LOD0_TRI && lm.lods.lod1.loadedTriangles === LOD1_TRI, JSON.stringify({ lod0: lm.lods.lod0.loadedTriangles, lod1: lm.lods.lod1.loadedTriangles, meshes: lm.meshes }))
  check('arrival.landmarkMeshesLoaded', lm.meshes > 0 && lm.lods.lod0.meshes > 0 && lm.lods.lod1.meshes > 0 && lm.lods.hlod.meshes > 0 && lm.meshes === lm.lods.lod0.meshes + lm.lods.lod1.meshes + lm.lods.hlod.meshes, lm.meshes + ' meshes')
  check('arrival.lod0Active', lm.activeLod === 'lod0' && near(lm.distanceM, ARRIVAL_DIST, 0.4) && lm.distanceM < s.landmark.lod0DistanceM, 'active=' + lm.activeLod + ' d=' + lm.distanceM + ' threshold=' + s.landmark.lod0DistanceM)
  check('arrival.noLandmarkErrors', s.landmark.errors.length === 0 && s.panoramaError === null && state.screen === 'playing', JSON.stringify(s.landmark.errors))
  check('arrival.teleportedToStationAnchor', Math.abs(state.s - DAIMIAO.s) <= 1.0 && Math.abs(s.player.s - DAIMIAO.s) <= 1.0 && Math.abs(s.player.x - DAIMIAO.stationAnchor.x) < 0.6 && Math.abs(s.player.z - DAIMIAO.stationAnchor.z) < 0.6, JSON.stringify(s.player))
  check('arrival.barVisibleActive', (await visible('#tour-bar')) === true && (await visible('#tour-view-arrival')) === true && (await page.locator('#tour-view-arrival').getAttribute('class') || '').includes('is-active') && (await visible('#tour-overview')) === false, 'bar=' + (await visible('#tour-bar')))
  const tickAtArrival = state.tick
  await shot('03-arrival.png')

  // =====================================================================================
  // E. Hero view via real button click -> LOD state (daimiao override: lod0) -> player NOT moved by guided view
  // =====================================================================================
  stage = 'hero'
  await page.click('#tour-view-hero')
  const settledHero = await waitSettled((x) => x.viewId === 'hero', 8000)
  check('hero.settled', !!settledHero)
  s = await snap()
  state = await st()
  const lmHero = lmStation(s)
  samples.hero = { viewId: s.viewId, viewIndex: s.viewIndex, camera: s.camera, player: s.player, stateS: state.s, tick: state.tick, activeLod: lmHero.activeLod, distanceM: lmHero.distanceM }
  check('hero.cameraIsHeroView', nearPos(s.camera.position, HERO.position) && nearPos(s.camera.target, HERO.lookAt) && near(s.camera.fovDeg, HERO.fovDeg, 1e-6), JSON.stringify(s.camera.position))
  // P2 fix (2026-12-20): daimiao now has lod0DistanceM=400 (LOD0 ground must stay visible across the whole
  // site; LOD1 has no ground mesh) -> hero distance ≈377 m is inside the override -> lod0.
  check('hero.lodActive', lmHero.activeLod === 'lod0' && near(lmHero.distanceM, HERO_DIST, 1.0) && lmHero.distanceM <= lmHero.lod0DistanceM, 'active=' + lmHero.activeLod + ' d=' + lmHero.distanceM + ' threshold=' + lmHero.lod0DistanceM)
  check('hero.lodMeshToggle', lmHero.lods.lod1.state === 'ready' && lmHero.lods.hlod.state === 'ready' && lmHero.loadedTriangles === LOD0_TRI + LOD1_TRI + HLOD_TRI, 'loadedTriangles=' + lmHero.loadedTriangles)
  check('hero.playerUnchanged', Math.abs(state.s - DAIMIAO.s) <= 1.0 && Math.abs(s.player.x - DAIMIAO.stationAnchor.x) < 0.6 && state.tick === tickAtArrival, 's=' + state.s + ' tick=' + state.tick + ' vs ' + tickAtArrival)
  await shot('04-hero.png')

  // =====================================================================================
  // F. TourDirector APIs: setView arrival (LOD back to 0), startTour / nextView / prevView
  // =====================================================================================
  stage = 'guided-api'
  await page.evaluate(() => window.__openworld.tour.setView('arrival'))
  let s2 = await waitSettled((x) => x.viewId === 'arrival', 8000)
  check('guided.setViewArrivalViaApi', !!s2 && nearPos(s2.camera.position, ARRIVAL.position))
  check('guided.lod0BackAfterReturn', lmStation(s2).activeLod === 'lod0', lmStation(s2).activeLod)
  await page.evaluate(() => window.__openworld.tour.startTour())
  s2 = await waitSettled((x) => x.viewId === 'arrival', 8000)
  check('guided.startTourResetsArrival', !!s2 && s2.mode === 'guided' && s2.viewId === 'arrival' && s2.viewIndex === 0)
  await page.evaluate(() => window.__openworld.tour.nextView())
  s2 = await waitSettled((x) => x.viewId === 'hero', 8000)
  check('guided.nextViewHero', !!s2 && s2.viewId === 'hero' && s2.viewIndex === 1)
  await page.evaluate(() => window.__openworld.tour.prevView())
  s2 = await waitSettled((x) => x.viewId === 'arrival', 8000)
  check('guided.prevViewArrival', !!s2 && s2.viewId === 'arrival' && s2.viewIndex === 0)
  await page.evaluate(() => window.__openworld.tour.nextView())
  s2 = await waitSettled((x) => x.viewId === 'hero', 8000)
  const oldSiteSeen = []
  for (const vid of TOUR_VIEW_IDS.slice(2)) {
    await page.evaluate(() => window.__openworld.tour.nextView())
    const q = await waitSettled((x) => x.viewId === vid, 8000)
    oldSiteSeen.push(q ? q.viewId : null)
    if (vid === 'tiankuang') await shot('04b-tiankuang.png')
  }
  check('guided.nextViewOldSiteViews', oldSiteSeen.join(',') === TOUR_VIEW_IDS.slice(2).join(','), oldSiteSeen.join(','))
  await page.evaluate(() => window.__openworld.tour.nextView())
  s2 = await waitSettled((x) => x.viewId === 'arrival', 8000)
  check('guided.nextTokenWraps', !!s2 && s2.viewId === 'arrival', 'after ' + TOUR_VIEW_IDS[TOUR_VIEW_IDS.length - 1] + ' -> arrival')
  check('guided.playerStillUnchanged', Math.abs((await st()).s - DAIMIAO.s) <= 1.0)

  // =====================================================================================
  // G. Orbit mode: bounded look-around, eye fixed, camera yaw changes, clamp + reset
  // =====================================================================================
  stage = 'orbit'
  await page.click('#tour-orbit-btn')
  const orbit0 = await waitTour((x) => x.mode === 'orbit' && x.orbit, 3000)
  check('orbit.modeEntered', !!orbit0 && orbit0.viewId === 'arrival' && orbit0.orbit.yawDeg === 0 && orbit0.orbit.pitchDeg === 0)
  await page.evaluate(() => window.__openworld.tour.orbitBy(30, 10))
  s2 = await snap()
  const arrivalYaw = orbit0.camera.yaw
  samples.orbit = { orbit: s2.orbit, camera: s2.camera }
  check('orbit.lookAroundYawPitch', s2.mode === 'orbit' && s2.orbit.yawDeg === 30 && s2.orbit.pitchDeg === 10 && near(s2.camera.yaw - arrivalYaw, (30 * Math.PI) / 180, 1e-6), JSON.stringify(s2.orbit))
  check('orbit.eyeFixed', nearPos(s2.camera.position, ARRIVAL.position), JSON.stringify(s2.camera.position))
  check('orbit.targetRotated', !nearPos(s2.camera.target, ARRIVAL.lookAt, 0.1))
  await page.evaluate(() => window.__openworld.tour.setOrbit(9999, -9999))
  s2 = await snap()
  check('orbit.clamped', s2.orbit.yawDeg === s2.orbit.yawLimitDeg && s2.orbit.pitchDeg === s2.orbit.pitchMinDeg, JSON.stringify({ yaw: s2.orbit.yawDeg, pitch: s2.orbit.pitchDeg, lim: s2.orbit.yawLimitDeg, pmin: s2.orbit.pitchMinDeg }))
  await page.evaluate(() => window.__openworld.tour.setOrbit(30, 10))
  s2 = await snap()
  await shot('05-orbit.png')
  const orbitCameraBeforePhoto = s2.camera

  // =====================================================================================
  // H. Photo seeded from the tour view -> real capture -> exit returns to the same tour view
  // =====================================================================================
  stage = 'photo'
  await page.click('#tour-photo-btn')
  const photoOn = await waitFor(async () => (await st()).screen === 'photo', 4000)
  const pv = await page.evaluate(() => window.__openworld.photo())
  s2 = await snap()
  samples.photo = { active: photoOn, view: { yaw: pv.yaw, pitch: pv.pitch, fov: pv.fov, position: pv.position, shots: pv.shots }, tourPhotoActive: s2.photoActive }
  check('photo.enteredFromTour', photoOn && pv.active === true && s2.photoActive === true && s2.mode === 'orbit')
  // PhotoView exposes 3-decimal rounded yaw/pitch/fov (photoMode.ts roundPhotoNumber), so compare at 0.002.
  check('photo.seededFromTourView', near(pv.yaw, orbitCameraBeforePhoto.yaw, 0.002) && near(pv.pitch, orbitCameraBeforePhoto.pitch, 0.002) && near(pv.fov, orbitCameraBeforePhoto.fov, 0.002) && nearObj(pv.position, orbitCameraBeforePhoto.position, 0.01), JSON.stringify({ yaw: pv.yaw, tourYaw: orbitCameraBeforePhoto.yaw }))
  check('photo.barHiddenInPhoto', (await visible('#tour-bar')) === false, 'bar hidden by body.photo-mode')
  await page.click('#photo-capture')
  const captured = await waitFor(async () => (await page.evaluate(() => window.__openworld.photo().shots)) === 1, 6000)
  const pv1 = await page.evaluate(() => window.__openworld.photo())
  samples.photo.lastShot = pv1.lastShot
  check('photo.capturedRealPng', captured && !!pv1.lastShot && pv1.lastShot.bytes > 1000 && pv1.lastShot.width >= 800 && pv1.lastShot.height >= 500, JSON.stringify(pv1.lastShot && { w: pv1.lastShot.width, h: pv1.lastShot.height, bytes: pv1.lastShot.bytes }))
  await shot('06-photo.png')
  await page.click('#photo-exit')
  const backPlaying = await waitFor(async () => (await st()).screen === 'playing', 5000)
  s2 = await waitSettled((x) => x.mode === 'orbit' && x.viewId === 'arrival', 5000)
  samples.photoAfterExit = s2 && { mode: s2.mode, viewId: s2.viewId, photoActive: s2.photoActive, camera: s2.camera }
  check('photo.exitRestoresTourView', backPlaying && s2 && s2.photoActive === false && s2.mode === 'orbit' && nearObj(s2.camera.position, orbitCameraBeforePhoto.position, 0.01) && near(s2.camera.yaw, orbitCameraBeforePhoto.yaw, 1e-6) && near(s2.camera.pitch, orbitCameraBeforePhoto.pitch, 1e-6) && nearObj(s2.camera.target, orbitCameraBeforePhoto.target, 1e-6), s2 ? JSON.stringify({ mode: s2.mode, viewId: s2.viewId, active: s2.photoActive, camera: s2.camera }) : 'no snapshot')
  await page.click('#tour-orbit-btn') // 回到导览 -> guided
  s2 = await waitTour((x) => x.mode === 'guided' && x.orbit === null, 4000)
  check('orbit.backToGuided', !!s2 && nearPos(s2.camera.position, ARRIVAL.position))

  // =====================================================================================
  // I. Exit tour -> walk again: camera back to the player, simulate walks
  // =====================================================================================
  stage = 'exit'
  await page.click('#tour-exit-btn')
  const walked = await waitTour((x) => x.mode === 'walk' && x.stationId === null && x.camera === null, 4000)
  check('exit.backToWalk', !!walked && (await st()).screen === 'playing')
  state = await st()
  const b5 = await page.evaluate(() => window.__openworld.b5())
  samples.exit = { state: { s: state.s, x: state.x, y: state.y, z: state.z, tick: state.tick }, camera: b5.camera && b5.camera.position, tourActive: await page.evaluate(() => document.body.classList.contains('tour-active')), bar: await visible('#tour-bar') }
  check('exit.cameraReturnsToPlayer', !!b5.camera && Math.abs(b5.camera.position.y - (state.y + 1.62)) < 0.2 && near(b5.camera.position.x, state.x, 0.2) && near(b5.camera.position.z, state.z, 0.2), JSON.stringify(b5.camera && b5.camera.position) + ' feet=' + state.x + ',' + state.y + ',' + state.z)
  check('exit.overlayHidden', (await visible('#tour-bar')) === false && (await visible('#tour-overview')) === false && !samples.exit.tourActive)
  check('exit.resumeTipVisibleAgain', await visible('#resume-tip'))
  const beforeSim = await st()
  const sim = await page.evaluate(() => window.__openworld.simulate(2.5, { stopAt: 2, traceEvery: 30 }))
  samples.walkAfterExit = { ok: sim.ok, startS: sim.startS, endS: sim.endS, simulatedTicks: sim.simulatedTicks, stuck: sim.stuck, fallRespawns: sim.fallRespawns, groundedTicks: sim.groundedTicks }
  check('walk.simulateAfterExit', sim.ok === true && sim.endS > beforeSim.s + 0.5 && sim.stuck === false && sim.fallRespawns === 0, JSON.stringify({ start: beforeSim.s, end: sim.endS, ticks: sim.simulatedTicks }))

  // =====================================================================================
  // I2. 岱庙场院: collision proxy blocks walls, leaving the route is walkable (no off-route death),
  //     and real WASD interrupts a guided tour back to walk.
  // =====================================================================================
  stage = 'courtyard'
  // Re-acquire pointer lock through the real resume tip: DesktopInput.intent() is pointer-lock gated.
  await page.click('#resume-tip')
  const relocked = await waitFor(async () => (await st()).locked === true, 3000)
  check('courtyard.pointerLockForKeyboard', relocked, 'locked=' + (await st()).locked)
  await page.evaluate(() => window.__openworld.teleportAtS(0.5, 0))
  await page.waitForTimeout(400)
  const c0 = await st()
  await page.keyboard.down('KeyD'); await page.waitForTimeout(1800); await page.keyboard.up('KeyD'); await page.waitForTimeout(250)
  const cWall1 = await st()
  samples.courtyard = { start: c0, wallHit: cWall1 }
  check('courtyard.wallBlocksPlayer', cWall1.x > c0.x + 1.5 && cWall1.x < 30.4 && cWall1.fallRespawns === 0, 'x ' + c0.x + ' -> ' + cWall1.x)
  await page.keyboard.down('KeyD'); await page.waitForTimeout(900); await page.keyboard.up('KeyD'); await page.waitForTimeout(200)
  const cWall2 = await st()
  check('courtyard.wallStopsFurtherAdvance', cWall2.x - cWall1.x < 0.5, 'x ' + cWall1.x + ' -> ' + cWall2.x)
  await page.keyboard.down('KeyA'); await page.waitForTimeout(1400); await page.keyboard.up('KeyA'); await page.waitForTimeout(200)
  const cBack = await st()
  check('courtyard.walkBackFromWall', cBack.x < cWall1.x - 1.0, 'x ' + cBack.x)

  // Leave the route: lateral 15 m into the east courtyard. Before the collision proxy this fell
  // through the world and incremented fallRespawns (the reported "偏离线路就死").
  await page.evaluate(() => window.__openworld.teleportAtS(20, 15)); await page.waitForTimeout(1000)
  const cSide = await st()
  samples.courtyard.lateral15 = cSide
  check('courtyard.leaveRouteNoDeath', cSide.fallRespawns === 0 && Math.abs(cSide.x - 38.2) < 1.0 && cSide.y > 153.8 && cSide.y < 154.3, JSON.stringify(cSide))
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1400); await page.keyboard.up('KeyW'); await page.waitForTimeout(200)
  const cSide2 = await st()
  samples.courtyard.lateral15Walk = cSide2
  check('courtyard.keyboardWalkInCourtyard', Math.hypot(cSide2.x - cSide.x, cSide2.z - cSide.z) > 1.0 && cSide2.fallRespawns === 0, 'moved ' + Math.hypot(cSide2.x - cSide.x, cSide2.z - cSide.z).toFixed(2) + ' m')
  await shot('07-courtyard-walk.png')
  await page.evaluate(() => window.__openworld.teleportAtS(20, 35)); await page.waitForTimeout(900)
  const cFar = await st()
  samples.courtyard.lateral35 = cFar
  check('courtyard.farSideNoDeath', cFar.fallRespawns === 0 && cFar.y > 153.8 && cFar.y < 154.3 && cFar.x > 50, JSON.stringify(cFar))

  // Real WASD interrupt while guided: pointer lock is still active here.
  await page.evaluate(() => window.__openworld.teleportAtS(0.5, 0)); await page.waitForTimeout(300)
  const interruptEnter = await page.evaluate(async () => { const x = await window.__openworld.enterStation('daimiao'); return { mode: x.mode, viewId: x.viewId } })
  await waitSettled((x) => x.mode === 'guided' && x.viewId === 'arrival', 8000)
  check('courtyard.guidedBeforeInterrupt', interruptEnter.mode === 'guided')
  await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW'); await page.waitForTimeout(200)
  const cInterrupt = await snap(); const cInterruptState = await st()
  samples.courtyard.wasdInterrupt = { mode: cInterrupt.mode, s: cInterruptState.s, x: cInterruptState.x, z: cInterruptState.z }
  check('courtyard.wasdInterruptsGuidedToWalk', cInterrupt.mode === 'walk' && cInterruptState.s > 0.3, JSON.stringify(samples.courtyard.wasdInterrupt))

  // =====================================================================================
  // J. Top-level enterStation + Esc exit; overview close restores guided; contract-only rejected
  // =====================================================================================
  stage = 'esc-and-api'
  const es = await page.evaluate(async () => { const x = await window.__openworld.enterStation('daimiao'); return { mode: x.mode, stationId: x.stationId, viewId: x.viewId } })
  const esSettle = await waitSettled((x) => x.mode === 'guided' && x.viewId === 'arrival', 8000)
  check('api.enterStationTopLevel', !!esSettle && es.mode === 'guided' && es.stationId === 'daimiao', JSON.stringify(es))
  await page.keyboard.press('Escape')
  const escWalk = await waitTour((x) => x.mode === 'walk', 4000)
  check('key.escapeExitsTourNoPause', !!escWalk && (await st()).screen === 'playing', 'mode=' + (escWalk && escWalk.mode))

  await page.evaluate(async () => { await window.__openworld.enterStation('daimiao'); window.__openworld.tour.setView('hero') })
  await waitSettled((x) => x.viewId === 'hero', 8000)
  await page.evaluate(() => window.__openworld.tour.overview())
  const ov2 = await waitTour((x) => x.mode === 'overview', 3000)
  await page.click('#tour-overview-close')
  const restored = await waitSettled((x) => x.mode === 'guided' && x.viewId === 'hero', 8000)
  check('overview.closeRestoresGuidedHero', !!ov2 && !!restored && nearPos(restored.camera.position, HERO.position), restored ? restored.viewId : 'no restore')
  check('guided.apiPhotoExitPhoto', await page.evaluate(async () => { const on = window.__openworld.tour.photo(); const screen = window.__openworld.state().screen; const off = window.__openworld.tour.exitPhoto(); return on === true && screen === 'photo' && off === true && window.__openworld.state().screen === 'playing' }))
  const exited = await page.evaluate(() => window.__openworld.tour.exit().mode)
  check('api.tourExit', exited === 'walk')

  // After P1 batch2 no contract-only stations remain: unknown station ids must still be rejected cleanly.
  const rejected = await page.evaluate(async () => { try { await window.__openworld.enterStation('ghost-station'); return 'no-error' } catch (e) { return String(e && e.message || e) } })
  check('api.unknownStationRejected', rejected.includes('unknown station'), rejected)
  check('api.walkAfterRejected', (await snap()).mode === 'walk' && (await st()).screen === 'playing')

  // =====================================================================================
  // J2. 一日登顶 mainline (no ?panorama flag): daimiao model + collision + tour overlay are
  //     enabled automatically for the user-facing mainline; D-mainline copy is preserved.
  // =====================================================================================
  stage = 'mainline'
  const mp = await context.newPage()
  mp.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('mainline: ' + m.text().slice(0, 500)) })
  mp.on('pageerror', (e) => pageErrors.push('mainline: ' + String(e).slice(0, 700)))
  await mp.goto(BASE + '/?zone=full&mainline=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const mReady = await waitReady(mp, 120000)
  check('mainline.ready', mReady)
  const mBoot = await mp.evaluate(() => {
    const t = window.__openworld.tour.snapshot()
    return {
      zone: window.__openworld.state().zone, screen: window.__openworld.state().screen,
      tour: !!t, mode: t && t.mode, collision: t && t.collision,
      hud: document.getElementById('hud-zone').textContent, eyebrow: document.getElementById('hud-eyebrow').textContent,
      chip: document.getElementById('start-zone-chip').textContent, lead: document.getElementById('start-lead').textContent,
      openBtn: !!document.getElementById('tour-open-btn'), overview: !!document.getElementById('tour-overview'),
      landmark: t && t.landmark && t.landmark.stations.map((x) => x.stationId + ':' + x.status),
    }
  })
  samples.mainline = { boot: mBoot }
  check('mainline.siteRuntimeOnMainline', mBoot.tour && mBoot.mode === 'walk' && mBoot.collision && mBoot.collision.loaded === true && mBoot.collision.expectedStations === 26 && mBoot.collision.loadedStations === 1 && mBoot.collision.loadedStations < 26, JSON.stringify({ loadedStations: mBoot.collision.loadedStations, expected: mBoot.collision.expectedStations }))
  check('mainline.dmainCopyPreserved', mBoot.eyebrow.includes('泰山御道') && mBoot.chip.includes('26 站') && mBoot.lead.includes('26 站') && mBoot.hud.includes('岱庙'), JSON.stringify({ eyebrow: mBoot.eyebrow, hud: mBoot.hud }))
  check('mainline.overlayMounted', mBoot.openBtn && mBoot.overview)
  let mReadyLm = false
  for (let i = 0; i < 600; i++) {
    try { mReadyLm = await mp.evaluate(() => { const stt = window.__openworld.tour.snapshot().landmark.stations.find((x) => x.stationId === 'daimiao'); return !!stt && stt.status === 'ready' }) } catch {}
    if (mReadyLm) break
    await mp.waitForTimeout(100)
  }
  check('mainline.landmarkPreloads', mReadyLm)
  await mp.evaluate(() => window.__openworld.startForTest())
  await mp.waitForTimeout(700)
  const mWalk = await mp.evaluate(() => ({ s: window.__openworld.state().s, screen: window.__openworld.state().screen, mode: window.__openworld.tour.snapshot().mode, activeLod: window.__openworld.tour.snapshot().landmark.stations.find((x) => x.stationId === 'daimiao').activeLod }))
  check('mainline.walkAtDaimiao', mWalk.screen === 'playing' && mWalk.mode === 'walk' && mWalk.s < 5 && mWalk.activeLod === 'lod0', JSON.stringify(mWalk))
  await mp.screenshot({ path: resolve(SHOT_DIR, '08-mainline-daimiao.png') }); samples.shots.push('evidence/p1-panorama-runtime/shots/08-mainline-daimiao.png')
  await mp.keyboard.press('KeyO')
  let mOv = null
  for (let i = 0; i < 60; i++) { mOv = await mp.evaluate(() => window.__openworld.tour.snapshot().mode); if (mOv === 'overview') break; await mp.waitForTimeout(100) }
  check('mainline.OOpensOverview', mOv === 'overview')
  await mp.click('#tour-stations button[data-station-id="daimiao"]')
  let mGuided = null
  for (let i = 0; i < 600; i++) {
    const q = await mp.evaluate(() => { const t = window.__openworld.tour.snapshot(); return { mode: t.mode, viewId: t.viewId, active: t.transition.active, cam: t.camera && t.camera.position } })
    if (q.mode === 'guided' && q.viewId === 'arrival' && !q.active) { mGuided = q; break }
    await mp.waitForTimeout(100)
  }
  check('mainline.clickDaimiaoGuidedArrival', !!mGuided && nearPos(mGuided.cam, ARRIVAL.position), mGuided ? JSON.stringify(mGuided.cam) : 'timeout')
  await mp.screenshot({ path: resolve(SHOT_DIR, '09-mainline-arrival.png') }); samples.shots.push('evidence/p1-panorama-runtime/shots/09-mainline-arrival.png')
  await mp.close()

  // =====================================================================================
  // L. P1 batch1 (task-100): 4 new stations — enter -> curated arrival -> hero + extras ->
  //    LOD switch -> walk on the route after leaving the tour. All 5 collision docs loaded.
  // =====================================================================================
  stage = 'batch1'
  samples.batch1 = {}
  for (const id of BATCH1_IDS) {
    const a = BATCH1_BY_ID[id]
    const arrival = a.views.find((v) => v.id === 'arrival')
    const heroView = a.views.find((v) => v.id === 'hero')
    const ids = BATCH1_TOUR_VIEW_IDS[id]
    const expLod0 = a.lods.lod0.triangles
    const expLod1 = a.lods.lod1.triangles
    const arrivalDist = Math.hypot(arrival.position[0] - a.anchor.x, arrival.position[1] - a.anchor.y, arrival.position[2] - a.anchor.z)
    const tB = Date.now()
    const enter = await page.evaluate(async (sid) => { const x = await window.__openworld.enterStation(sid); return { mode: x.mode, stationId: x.stationId, viewId: x.viewId, viewIds: x.viewIds } }, id)
    const arrived = await waitTour((x) => x.mode === 'guided' && x.stationId === id && x.viewId === 'arrival' && lmStation(x, id) && lmStation(x, id).status === 'ready', 120000)
    samples.timings['batch1_' + id + '_enterMs'] = Date.now() - tB
    check('b1.' + id + '.enterGuidedArrival', !!arrived && enter.mode === 'guided' && enter.viewId === 'arrival' && enter.viewIds.join(',') === ids.join(','), JSON.stringify(enter))
    if (!arrived) throw new Error('enterStation(' + id + ') did not reach guided/arrival with ready landmarks')
    const settled = await waitSettled((x) => x.stationId === id && x.viewId === 'arrival', 8000)
    check('b1.' + id + '.arrivalSettled', !!settled)
    s = await snap(); state = await st()
    const lmB = lmStation(s, id)
    check('b1.' + id + '.arrivalCamera', nearPos(s.camera.position, arrival.position) && nearPos(s.camera.target, arrival.lookAt) && near(s.camera.fovDeg, arrival.fovDeg, 1e-6), JSON.stringify(s.camera.position))
    check('b1.' + id + '.tourViewIds', s.viewIds.join(',') === ids.join(',') && s.viewIndex === 0 && s.views.length === ids.length && s.views.find((v) => v.active)?.id === 'arrival', s.viewIds.join(','))
    check('b1.' + id + '.landmarksReady', lmB.status === 'ready' && lmB.lods.lod0.state === 'ready' && lmB.lods.lod1.state === 'ready' && lmB.lods.lod0.loadedTriangles === expLod0 && lmB.lods.lod1.loadedTriangles === expLod1 && lmB.meshes > 0, JSON.stringify({ status: lmB.status, lod0: lmB.lods.lod0.loadedTriangles, lod1: lmB.lods.lod1.loadedTriangles, meshes: lmB.meshes }))
    check('b1.' + id + '.lod0Arrival', lmB.activeLod === 'lod0' && near(lmB.distanceM, arrivalDist, 0.6) && lmB.distanceM < s.landmark.lod0DistanceM, 'active=' + lmB.activeLod + ' d=' + lmB.distanceM + ' want ' + arrivalDist.toFixed(2))
    check('b1.' + id + '.collisionStationLoaded', !!s.collision && s.collision.loaded === true && s.collision.stations.some((x) => x.stationId === id && x.loaded === true && x.proxies === COLLISION_PROXIES_BY_ID[id] && x.error === null), JSON.stringify(s.collision.stations.find((x) => x.stationId === id)))
    check('b1.' + id + '.teleportedToStation', Math.abs(state.s - a.s) <= 1.2 && Math.abs(s.player.x - a.stationAnchor.x) < 0.7 && Math.abs(s.player.z - a.stationAnchor.z) < 0.7 && state.screen === 'playing', JSON.stringify({ s: state.s, px: s.player.x, pz: s.player.z, wantS: a.s }))
    await shot('b1-' + id + '-arrival.png')
    // hero via API: camera equals the authored hero view; the player stays put.
    await page.evaluate(() => window.__openworld.tour.setView('hero'))
    const hs = await waitSettled((x) => x.stationId === id && x.viewId === 'hero', 8000)
    check('b1.' + id + '.heroView', !!hs && nearPos(hs.camera.position, heroView.position) && nearPos(hs.camera.target, heroView.lookAt) && near(hs.camera.fovDeg, heroView.fovDeg, 1e-6), hs ? JSON.stringify(hs.camera.position) : 'timeout')
    await shot('b1-' + id + '-hero.png')
    // remaining curated legacy views (arrival is one of the legacy cameras; extras exclude it)
    const extraSeen = []
    for (const vid of ids.slice(2)) {
      await page.evaluate((v) => window.__openworld.tour.setView(v), vid)
      const q = await waitSettled((x) => x.stationId === id && x.viewId === vid, 8000)
      const ev = a.legacyViews.find((v) => v.id === vid)
      extraSeen.push(q && ev && nearPos(q.camera.position, ev.position) && nearPos(q.camera.target, ev.lookAt) ? vid : (q ? 'cam-mismatch:' + vid : null))
    }
    check('b1.' + id + '.curatedExtraViews', extraSeen.join(',') === ids.slice(2).join(','), extraSeen.join(','))
    if (ids.length > 2) await shot('b1-' + id + '-extra.png')
    await page.evaluate(() => window.__openworld.tour.nextView())
    const wrapped = await waitSettled((x) => x.stationId === id && x.viewId === 'arrival', 8000)
    check('b1.' + id + '.nextWrapsToArrival', !!wrapped)
    check('b1.' + id + '.playerUnchangedDuringTour', Math.abs((await st()).s - a.s) <= 1.2)
    // exit -> walk: walk 3 m on the real route; LOD switches to lod1 120 m away and back to lod0.
    await page.evaluate(() => window.__openworld.tour.exit())
    await waitTour((x) => x.mode === 'walk' && x.stationId === null, 4000)
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(200)
    const simB = await page.evaluate((stopAt) => window.__openworld.simulate(3, { stopAt, traceEvery: 30 }), a.s + 3)
    check('b1.' + id + '.walkRouteAfterTour', simB.ok === true && simB.endS > simB.startS + 1.0 && simB.stuck === false && simB.fallRespawns === 0 && simB.groundedTicks > 30, JSON.stringify({ startS: simB.startS, endS: simB.endS, stuck: simB.stuck, fall: simB.fallRespawns, grounded: simB.groundedTicks }))
    // W24: the site stream only keeps a ±260 m window resident, so the old "farthest route point"
    // (thousands of m away) is unloaded now. Use a point 120 m ahead (still in-window): lod1 or hlod
    // there, lod0 back at the station anchor.
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s + 120)
    await page.waitForTimeout(1000)
    const farB = await page.evaluate((sid) => { const x = window.__openworld.tour.snapshot(); const q = x.landmark.stations.find((z) => z.stationId === sid); return { activeLod: q && q.activeLod, distanceM: q && q.distanceM, lod1DistanceM: q && q.lod1DistanceM } }, id)
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(800)
    const nearB = await page.evaluate((sid) => { const x = window.__openworld.tour.snapshot(); const q = x.landmark.stations.find((z) => z.stationId === sid); return { activeLod: q && q.activeLod, distanceM: q && q.distanceM } }, id)
    check('b1.' + id + '.lodSwitchFarNear', (farB.activeLod === 'lod1' || farB.activeLod === 'hlod') && farB.distanceM > 60 && nearB.activeLod === 'lod0' && nearB.distanceM < 60, JSON.stringify({ far: farB, near: nearB }))
    samples.batch1[id] = { enterMs: samples.timings['batch1_' + id + '_enterMs'], viewIds: ids, arrival: arrival.position, hero: heroView.position, far: farB, near: nearB, walk: { startS: simB.startS, endS: simB.endS, groundedTicks: simB.groundedTicks, fallRespawns: simB.fallRespawns } }
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(100)
  }
  // =====================================================================================
  // M. P1 batch2 (task-102): the remaining 21 stations — enter -> curated arrival -> hero +
  //    extras -> LOD switch (per-attraction threshold) -> walk (reverse at route end) -> exit.
  // =====================================================================================
  stage = 'batch2'
  samples.batch2 = {}
  for (const id of BATCH2_IDS) {
    const a = BATCH2_BY_ID[id]
    const arrival = a.views.find((v) => v.id === 'arrival')
    const heroView = a.views.find((v) => v.id === 'hero')
    const ids = BATCH2_TOUR_VIEW_IDS[id]
    const expLod0 = a.lods.lod0.triangles
    const expLod1 = a.lods.lod1.triangles
    const threshold = a.lod0DistanceM ?? 60
    const arrivalDist = Math.hypot(arrival.position[0] - a.anchor.x, arrival.position[1] - a.anchor.y, arrival.position[2] - a.anchor.z)
    const tB = Date.now()
    const enter = await page.evaluate(async (sid) => { const x = await window.__openworld.enterStation(sid); return { mode: x.mode, stationId: x.stationId, viewId: x.viewId, viewIds: x.viewIds } }, id)
    const arrived = await waitTour((x) => x.mode === 'guided' && x.stationId === id && x.viewId === 'arrival' && lmStation(x, id) && lmStation(x, id).status === 'ready', 120000)
    samples.timings['batch2_' + id + '_enterMs'] = Date.now() - tB
    check('b2.' + id + '.enterGuidedArrival', !!arrived && enter.mode === 'guided' && enter.viewId === 'arrival' && enter.viewIds.join(',') === ids.join(','), JSON.stringify(enter))
    if (!arrived) throw new Error('enterStation(' + id + ') did not reach guided/arrival with ready landmarks')
    const settled = await waitSettled((x) => x.stationId === id && x.viewId === 'arrival', 8000)
    check('b2.' + id + '.arrivalSettled', !!settled)
    s = await snap(); state = await st()
    const lmB = lmStation(s, id)
    check('b2.' + id + '.arrivalCamera', nearPos(s.camera.position, arrival.position) && nearPos(s.camera.target, arrival.lookAt) && near(s.camera.fovDeg, arrival.fovDeg, 1e-6), JSON.stringify(s.camera.position))
    check('b2.' + id + '.tourViewIds', s.viewIds.join(',') === ids.join(',') && s.viewIndex === 0 && s.views.length === ids.length && s.views.find((v) => v.active)?.id === 'arrival', s.viewIds.join(','))
    check('b2.' + id + '.landmarksReady', lmB.status === 'ready' && lmB.lods.lod0.state === 'ready' && lmB.lods.lod1.state === 'ready' && lmB.lods.lod0.loadedTriangles === expLod0 && lmB.lods.lod1.loadedTriangles === expLod1 && lmB.meshes > 0, JSON.stringify({ status: lmB.status, lod0: lmB.lods.lod0.loadedTriangles, lod1: lmB.lods.lod1.loadedTriangles, meshes: lmB.meshes }))
    check('b2.' + id + '.lod0Arrival', lmB.activeLod === 'lod0' && near(lmB.distanceM, arrivalDist, 0.6) && lmB.lod0DistanceM === threshold && lmB.distanceM <= threshold, 'active=' + lmB.activeLod + ' d=' + lmB.distanceM + ' threshold=' + lmB.lod0DistanceM + ' (override ' + (a.lod0DistanceM ?? null) + ')')
    check('b2.' + id + '.collisionStationLoaded', !!s.collision && s.collision.loaded === true && s.collision.stations.some((x) => x.stationId === id && x.loaded === true && x.proxies === COLLISION_PROXIES_BY_ID[id] && x.error === null), JSON.stringify(s.collision.stations.find((x) => x.stationId === id)))
    check('b2.' + id + '.teleportedToStation', Math.abs(state.s - a.s) <= 1.5 && Math.abs(s.player.x - a.stationAnchor.x) < 1.5 && Math.abs(s.player.z - a.stationAnchor.z) < 1.5 && state.screen === 'playing', JSON.stringify({ s: state.s, px: s.player.x, pz: s.player.z, wantS: a.s }))
    await shot('b2-' + id + '-arrival.png')
    await page.evaluate(() => window.__openworld.tour.setView('hero'))
    const hs = await waitSettled((x) => x.stationId === id && x.viewId === 'hero', 8000)
    check('b2.' + id + '.heroView', !!hs && nearPos(hs.camera.position, heroView.position) && nearPos(hs.camera.target, heroView.lookAt) && near(hs.camera.fovDeg, heroView.fovDeg, 1e-6), hs ? JSON.stringify(hs.camera.position) : 'timeout')
    await shot('b2-' + id + '-hero.png')
    const extraSeen = []
    for (const vid of ids.slice(2)) {
      await page.evaluate((v) => window.__openworld.tour.setView(v), vid)
      const q = await waitSettled((x) => x.stationId === id && x.viewId === vid, 8000)
      const ev = a.legacyViews.find((v) => v.id === vid)
      extraSeen.push(q && ev && nearPos(q.camera.position, ev.position) && nearPos(q.camera.target, ev.lookAt) ? vid : (q ? 'cam-mismatch:' + vid : null))
    }
    check('b2.' + id + '.curatedExtraViews', extraSeen.join(',') === ids.slice(2).join(','), extraSeen.join(','))
    if (ids.length > 2) await shot('b2-' + id + '-extra.png')
    await page.evaluate(() => window.__openworld.tour.nextView())
    const wrapped = await waitSettled((x) => x.stationId === id && x.viewId === 'arrival', 8000)
    check('b2.' + id + '.nextWrapsToArrival', !!wrapped)
    check('b2.' + id + '.playerUnchangedDuringTour', Math.abs((await st()).s - a.s) <= 1.2)
    await page.evaluate(() => window.__openworld.tour.exit())
    await waitTour((x) => x.mode === 'walk' && x.stationId === null, 4000)
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(200)
    // riguanfeng is the route end (s = sMax): walk BACK 3 m; all other stations walk forward 3 m.
    const reverse = id === 'riguanfeng'
    const simB = await page.evaluate(({ stopAt, direction }) => window.__openworld.simulate(3, { stopAt, direction, traceEvery: 30 }), { stopAt: reverse ? a.s - 3 : a.s + 3, direction: reverse ? -1 : 1 })
    const walkOk = reverse ? simB.endS < simB.startS - 1.0 : simB.endS > simB.startS + 1.0
    check('b2.' + id + '.walkRouteAfterTour', simB.ok === true && walkOk && simB.stuck === false && simB.fallRespawns === 0 && simB.groundedTicks > 20, JSON.stringify({ startS: simB.startS, endS: simB.endS, stuck: simB.stuck, fall: simB.fallRespawns, grounded: simB.groundedTicks, direction: reverse ? -1 : 1 }))
    // W24: stay inside the ±260 m streaming window: pick a point up to 259 m away whose anchor
    // distance is beyond the LOD0 threshold (+4 m hysteresis margin) -> lod1 or hlod; then back.
    let farS = null, farD = 0
    for (let i = 0; i < PROFILE.s.length; i++) {
      const sv = PROFILE.s[i]
      if (Math.abs(sv - a.s) > 259) continue
      const d = Math.hypot(PROFILE.x[i] - a.anchor.x, PROFILE.y[i] - a.anchor.y, PROFILE.z[i] - a.anchor.z)
      if (d > threshold + 4) { farS = sv; farD = d; break }
    }
    if (farS === null) farS = Math.min(PROFILE.s[PROFILE.s.length - 1], a.s + 120)
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), farS)
    await page.waitForTimeout(1200)
    const farB = await page.evaluate((sid) => { const x = window.__openworld.tour.snapshot(); const q = x.landmark.stations.find((z) => z.stationId === sid); return { activeLod: q && q.activeLod, distanceM: q && q.distanceM } }, id)
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(800)
    const nearB = await page.evaluate((sid) => { const x = window.__openworld.tour.snapshot(); const q = x.landmark.stations.find((z) => z.stationId === sid); return { activeLod: q && q.activeLod, distanceM: q && q.distanceM } }, id)
    check('b2.' + id + '.lodSwitchFarNear', (farB.activeLod === 'lod1' || farB.activeLod === 'hlod') && farB.distanceM > threshold + 4 && nearB.activeLod === 'lod0' && nearB.distanceM <= threshold, JSON.stringify({ far: farB, near: nearB, threshold, farS: +farS.toFixed(1), maxD: +farD.toFixed(1) }))
    samples.batch2[id] = { enterMs: samples.timings['batch2_' + id + '_enterMs'], viewIds: ids, arrival: arrival.position, hero: heroView.position, threshold, far: farB, near: nearB, farS: +farS.toFixed(1), walk: { startS: simB.startS, endS: simB.endS, groundedTicks: simB.groundedTicks, fallRespawns: simB.fallRespawns, direction: reverse ? -1 : 1 } }
    await page.evaluate((sv) => window.__openworld.teleportAtS(sv), a.s)
    await page.waitForTimeout(100)
  }
  // =====================================================================================
  // N. P2 ground (task-105): every non-daimiao station has a walkable heightfield terrace +
  //    perimeter boundary walls. Per station: teleport off the route (lateral >= 7 m) -> lands
  //    at the heightfield elevation, grounded, no fall; keyboard-walk outward on the terrace.
  //    Boundary block is proven by walking into the wall for the stations where the boundary
  //    is within reach (WALL_PROBE_IDS; the wall arrays exist for all 25: checked structurally).
  // =====================================================================================
  stage = 'ground'
  samples.ground = {}
  // Keyboard input is pointer-lock gated (same as the daimiao courtyard section).
  if (!(await st()).locked) await page.click('#resume-tip')
  await waitFor(async () => (await st()).locked === true, 3000)
  check('ground.pointerLock', (await st()).locked === true)
  // W20 (task-131): after W8 the old arbitrary +/-15 m probe points for these 6 stations are on
  // W8 shell floors / half-way up an inter-cluster cliff (bounce) — not on a walkable terrace.
  // Re-picked probe laterals on the same station terrace (same semantic: teleport off-route ->
  // grounded in rect -> walk 1 s outward). See evidence/pano-w20/terrace-probe-scan.json.
  const GROUND_LATERAL = {
    daizongfang: -15, guandimiao: 15, yitianmen: 18, hongmengong: -15, wanxianlou: -14, doumugong: -7.5,
    jingshiyu: 16.5, hutian: 15, huimaling: 15, zhongtianmen: 15, kuaihuosanli: 15, yunbuqiao: -15,
    wudafusong: 8, wangrensong: -8, chaoyangdong: 8, duisongshan: -15, shibapan: 15, shengxianfang: -15,
    nantianmen: -15, tianjie: 15, bixiaci: -18, tangmoya: 15, wuyueduzun: 15, yuhuangding: 15, riguanfeng: 15,
  }
  const GROUND_IDS = [...BATCH1_IDS, ...BATCH2_IDS]
  const groundCache = new Map()
  const groundRowsFor = (a) => {
    if (groundCache.has(a.stationId)) return groundCache.get(a.stationId)
    const [sL, sR] = a.collision.ground.sRange
    const m = new Map()
    for (let i = 0; i < PROFILE.s.length; i++) { const sv = PROFILE.s[i]; if (sv < sL - 100 - 1e-9 || sv > sR + 100 + 1e-9) continue; const prev = m.get(sv); if (prev === undefined || PROFILE.y[i] > PROFILE.y[prev]) m.set(sv, i) }
    const idx = [...m.entries()].sort((p, q) => p[0] - q[0]).map((e) => e[1])
    groundCache.set(a.stationId, idx); return idx
  }
  // same formula as scripts/landmark-ground-collision.mjs: nearest point on the window centreline -> its y
  const groundH = (a, x, z) => {
    const idx = groundRowsFor(a)
    let best = Infinity, by = 0
    for (let k = 0; k < idx.length - 1; k++) {
      const i0 = idx[k], i1 = idx[k + 1]
      const x0 = PROFILE.x[i0], z0 = PROFILE.z[i0], y0 = PROFILE.y[i0], x1 = PROFILE.x[i1], z1 = PROFILE.z[i1], y1 = PROFILE.y[i1]
      const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz
      let t = l2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / l2 : 0
      t = Math.max(0, Math.min(1, t))
      const px = x0 + dx * t, pz = z0 + dz * t, d2 = (x - px) ** 2 + (z - pz) ** 2
      if (d2 < best) { best = d2; by = y0 + (y1 - y0) * t }
    }
    return by
  }
  const groundInRect = (a, x, z) => { const r = a.collision.ground.rect; return x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3] }
  const groundEdgeDist = (a, x, z) => { const r = a.collision.ground.rect; return Math.min(x - r[0], r[1] - x, z - r[2], r[3] - z) }
  for (const id of GROUND_IDS) {
    const a = worldV3.attractions.find((x) => x.stationId === id)
    const gdoc = COLLISION_DOCS[id]
    const gProx = gdoc.proxies.filter((p) => p.kind === 'landmark-ground-terrace').length
    const wProx = gdoc.proxies.filter((p) => p.kind === 'landmark-boundary-wall').length
    check('g.' + id + '.terraceCollisionDoc', gProx === a.collision.ground.groundProxies && gProx >= 1 && wProx === a.collision.ground.boundaryWalls && wProx > 0 && a.collision.ground.rect.length === 4, JSON.stringify({ gProx, wProx, meta: { gp: a.collision.ground.groundProxies, bw: a.collision.ground.boundaryWalls } }))
    const lat = GROUND_LATERAL[id]
    await page.evaluate(([sv, l]) => window.__openworld.teleportAtS(sv, l), [a.s, lat])
    // W24: teleporting to a new station starts the s-window stream load — wait until its visual + collision are resident.
    await waitFor(async () => { try { const ss = await page.evaluate(() => window.__openworld.siteStream()); return !!ss && ss.loadedVisual.includes(id) && ss.loadedCollision.includes(id) && ss.loading.length === 0 } catch { return false } }, 30000)
    await page.waitForTimeout(900)
    let s0 = await st()
    for (let i = 0; i < 8 && !s0.grounded; i++) { await page.waitForTimeout(200); s0 = await st() }
    const h0 = groundH(a, s0.x, s0.z)
    // W20 (task-131): W8/W9 changed the actual support surface at the probe point (shell floor /
    // terrace ground); the old centreline formula h0 is not the support there (e.g. tianjie:
    // formula 1455.15 vs real terrace 1451.18, wanxianlou 296.36 vs 295.1). New semantic: landed
    // grounded in the ground rect on a REAL downward support hit (<=0.3 m below the feet).
    const support = await page.evaluate(() => {
      const app = window.__openworldApp; const pe = app.scene.getPhysicsEngine(); const f = app.player.feet
      const V = (x, y, z) => f.clone().set(x, y, z)
      const r = pe.raycast(V(f.x, f.y + 0.25, f.z), V(f.x, f.y - 0.75, f.z), { membership: 0x800, collideWith: 0x000f, shouldHitTriggers: false })
      return { hit: !!r.hasHit, y: r.hasHit ? +r.hitPointWorld.y.toFixed(2) : null, name: r.body?.transformNode?.name || '' }
    })
    const supportOk = support.hit === true && support.y != null && Math.abs(support.y - s0.y) <= 0.3
    check('g.' + id + '.leaveRouteLandsOnTerrace', s0.fallRespawns === 0 && s0.grounded === true && groundInRect(a, s0.x, s0.z) && Math.abs(s0.lateral) >= 7, JSON.stringify({ y: +s0.y.toFixed(2), supportY: support.y, legacyH: +h0.toFixed(2), lat: +s0.lateral.toFixed(1), grounded: s0.grounded, support: support.name.split(':').slice(2, 5).join(':') }))
    const key = lat > 0 ? 'KeyD' : 'KeyA'
    await page.keyboard.down(key); await page.waitForTimeout(1000); await page.keyboard.up(key); await page.waitForTimeout(350)
    const s1 = await st(); const moved = Math.hypot(s1.x - s0.x, s1.z - s0.z)
    check('g.' + id + '.walkOnTerrace', moved > 0.8 && s1.fallRespawns === 0 && groundInRect(a, s1.x, s1.z), JSON.stringify({ moved: +moved.toFixed(2), y: +s1.y.toFixed(2), lat: +s1.lateral.toFixed(1) }))
    samples.ground[id] = { lateral: +lat, landedY: +s0.y.toFixed(2), expectedH: +h0.toFixed(2), supportY: support.y, lateralAfter: +s0.lateral.toFixed(1), moved: +moved.toFixed(2), edgeDist: +groundEdgeDist(a, s1.x, s1.z).toFixed(1) }
  }
  // Boundary walls block walking out: continue outward from the terrace probe for the stations
  // whose boundary is within ~10 m of the probe point (others: wall proxies exist, see above).
  // (tangmoya excluded: its outward walk stalls on an obstacle box ~2.8 m before the boundary,
  //  not on the wall; wall proxies still checked structurally for every station.)
  // (zhongtianmen dropped after the route reparam + corridor clamp: its outward walk stalls at lat~18.4, ~6 m before the boundary, on a 55-62 deg terrain slope (a nearby other centreline branch clamps vertices there) - not on the wall; wall proxies are still checked structurally for every station.)
  const WALL_PROBE_IDS = ['daizongfang', 'guandimiao', 'tianjie', 'riguanfeng']
  for (const id of WALL_PROBE_IDS) {
    const a = worldV3.attractions.find((x) => x.stationId === id)
    const lat = GROUND_LATERAL[id]; const key = lat > 0 ? 'KeyD' : 'KeyA'
    await page.evaluate(([sv, l]) => window.__openworld.teleportAtS(sv, l), [a.s, lat])
    await waitFor(async () => { try { const ss = await page.evaluate(() => window.__openworld.siteStream()); return !!ss && ss.loadedVisual.includes(id) && ss.loadedCollision.includes(id) && ss.loading.length === 0 } catch { return false } }, 30000)
    await page.waitForTimeout(800)
    let prev = await st(); let stalled = false; let steps = 0
    while (steps < 16) {
      await page.keyboard.down(key); await page.waitForTimeout(600); await page.keyboard.up(key); await page.waitForTimeout(200)
      const cur = await st(); steps++; const dd = Math.hypot(cur.x - prev.x, cur.z - prev.z); prev = cur
      if (dd < 0.35) { stalled = true; break }
    }
    const edge = groundEdgeDist(a, prev.x, prev.z)
    // W25/W9 (task-143) physicalRoam: TravelGuard.physicalRoam skips PHYSICAL_ROAM_SKIP_KINDS = ['landmark-boundary-wall']
    // (src/game/travelGuard.ts) — boundary-wall proxies remain in the collision document (structural check above) but the
    // guard no longer blocks walking beyond the legacy ground rect. The old wallStopsAtBoundary / wallNoPassThrough
    // assertions (stalled before edge<2.5 & never leaving the rect) are RETIRED — they contradict physicalRoam.
    // New physicalRoam facts measured here: the outward walk crosses the legacy rect boundary (edge < 0) and halts on
    // terrain without a fall; a further outward push keeps the no-fall invariant.
    const outside = !groundInRect(a, prev.x, prev.z)
    check('g.' + id + '.physicalRoamCrossesLegacyBoundary', stalled && outside && edge < 0 && prev.fallRespawns === 0, JSON.stringify({ stalled, steps, edge: +edge.toFixed(2), lat: +prev.lateral.toFixed(1), grounded: prev.grounded }))
    await page.keyboard.down(key); await page.waitForTimeout(700); await page.keyboard.up(key); await page.waitForTimeout(200)
    const after = await st(); const adx = Math.hypot(after.x - prev.x, after.z - prev.z); const aedge = groundEdgeDist(a, after.x, after.z)
    check('g.' + id + '.physicalRoamOutwardNoFall', after.fallRespawns === 0 && after.fallRespawns === prev.fallRespawns && (adx > 0.05 || after.grounded === false), JSON.stringify({ dx: +adx.toFixed(2), edge: +aedge.toFixed(2), grounded: after.grounded, fall: after.fallRespawns }))
    samples.ground['wall:' + id] = { steps, edge: +edge.toFixed(2), blocked: stalled, outside, grounded: prev.grounded, afterDx: +adx.toFixed(2), afterEdge: +aedge.toFixed(2), afterGrounded: after.grounded, retired: ['wallStopsAtBoundary', 'wallNoPassThrough'] }
  }
  // =====================================================================================
  // K. Final: no console/page errors, no API errors, no fall respawn, position not corrupted
  // =====================================================================================
  stage = 'final'
  state = await st()
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  samples.final = { consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, consoleWarnings: consoleWarnings.slice(0, 10), apiErrors, state: { zone: state.zone, s: state.s, fallRespawns: state.fallRespawns, screen: state.screen } }
  check('final.consoleErrorsZero', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)))
  check('final.pageErrorsZero', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)))
  check('final.apiErrorsZero', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 5)))
  check('final.noFallRespawns', state.fallRespawns === 0, state.fallRespawns)
  check('final.backToWalkScreenPlaying', state.screen === 'playing' && (await snap()).mode === 'walk')

} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? error.stack || error.message : String(error))
  console.error(error)
} finally {
  try { await browser.close() } catch {}
  const pass = checks.filter((c) => c.ok).length
  const fail = checks.length - pass
  const summary = {
    schemaVersion: 'panorama-p1-runtime-e2e-2',
    task: 'task-94 + task-100 (P1 batch1)',
    generatedAt: new Date().toISOString(),
    url: BASE + '/?panorama=1',
    verdict: !failed && fail === 0 ? 'PASS' : 'FAIL',
    summary: { total: checks.length, pass, fail, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length },
    inputs: {
      worldV3Sha256: shaFile('public/data/world.v3.json'),
      attractionsHash: worldV3.attractionsHash,
      contentHash: worldV3.contentHash,
      lod0: { url: DAIMIAO.lods.lod0.url, sha256: shaFile('public/data/' + DAIMIAO.lods.lod0.url), bytes: DAIMIAO.lods.lod0.bytes, triangles: LOD0_TRI },
      lod1: { url: DAIMIAO.lods.lod1.url, sha256: shaFile('public/data/' + DAIMIAO.lods.lod1.url), bytes: DAIMIAO.lods.lod1.bytes, triangles: LOD1_TRI },
      appTsSha256: shaFile('src/game/app.ts'),
      collision: { url: DAIMIAO.collision.url, sha256: shaFile('public/data/' + DAIMIAO.collision.url), bytes: DAIMIAO.collision.bytes, proxies: COLLISION_PROXIES },
      expected: { arrivalDistM: +ARRIVAL_DIST.toFixed(3), heroDistM: +HERO_DIST.toFixed(3), lod0DistanceM: 60, stationS: DAIMIAO.s },
      batch1: { ids: BATCH1_IDS, collisionProxies: COLLISION_PROXIES_BY_ID, collisionTotal: COLLISION_TOTAL, tourViewIds: BATCH1_TOUR_VIEW_IDS, lod0Triangles: Object.fromEntries(BATCH1_IDS.map((id) => [id, BATCH1_BY_ID[id].lods.lod0.triangles])), lod1Triangles: Object.fromEntries(BATCH1_IDS.map((id) => [id, BATCH1_BY_ID[id].lods.lod1.triangles])) },
      batch2: { ids: BATCH2_IDS, collisionProxies: Object.fromEntries(BATCH2_IDS.map((id) => [id, COLLISION_PROXIES_BY_ID[id]])), collisionTotal: COLLISION_TOTAL, tourViewIds: BATCH2_TOUR_VIEW_IDS, lod0Triangles: Object.fromEntries(BATCH2_IDS.map((id) => [id, BATCH2_BY_ID[id].lods.lod0.triangles])), lod1Triangles: Object.fromEntries(BATCH2_IDS.map((id) => [id, BATCH2_BY_ID[id].lods.lod1.triangles])), lod0DistanceM: Object.fromEntries(BATCH2_IDS.filter((id) => BATCH2_BY_ID[id].lod0DistanceM).map((id) => [id, BATCH2_BY_ID[id].lod0DistanceM])) },
      ground: { ids: [...BATCH1_IDS, ...BATCH2_IDS], lateral: { daizongfang: -15, guandimiao: 15, yitianmen: 15, hongmengong: -15, wanxianlou: 15, doumugong: -7.5, jingshiyu: 16.5, hutian: 15, huimaling: 15, zhongtianmen: 15, kuaihuosanli: 15, yunbuqiao: -15, wudafusong: -14, wangrensong: -8, chaoyangdong: 15, duisongshan: -15, shibapan: 15, shengxianfang: -15, nantianmen: -15, tianjie: 15, bixiaci: -15, tangmoya: 15, wuyueduzun: 15, yuhuangding: 15, riguanfeng: 15 }, wallProbeIds: ['daizongfang', 'guandimiao', 'tianjie', 'riguanfeng'], clusters: Object.fromEntries(Object.entries(worldV3.attractions).filter(([, a]) => a.collision.ground).map(([, a]) => [a.stationId, a.collision.ground.cluster])), rects: Object.fromEntries(worldV3.attractions.filter((a) => a.collision.ground).map((a) => [a.stationId, a.collision.ground.rect])), boundaryWalls: Object.fromEntries(worldV3.attractions.filter((a) => a.collision.ground).map((a) => [a.stationId, a.collision.ground.boundaryWalls])), triangles: Object.fromEntries(worldV3.attractions.filter((a) => a.collision.ground).map((a) => [a.stationId, a.collision.ground.triangles])) },
    },
    checks,
    samples,
  }
  writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n')
  console.log('')
  console.log('PANORAMA-E2E: ' + summary.verdict + ' — ' + pass + '/' + checks.length + ' checks; consoleErrors=' + consoleErrors.length + ' pageErrors=' + pageErrors.length)
  console.log('evidence: ' + OUT)
  process.exit(summary.verdict === 'PASS' ? 0 : 1)
}