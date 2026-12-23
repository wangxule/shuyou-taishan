/**
 * Panorama entry vista e2e (task-110) — REAL app, real DOM / keyboard, ?zone=full&mainline=1.
 *
 * Proves:
 *   boot      full/mainline default spawn is 岱庙正阳门外 48 m (岱庙坊前) facing north, s stays 0
 *   title     title screen copy + HUD 全景路线 button
 *   establish click 开始 → panoramic establishing shot: aerial 岱庙 + 泰山 + 3D 御道全览线
 *             + full-route overview SVG (26 station dots, plan + elevation) — whole route on screen
 *   line      toggling the 3D route line changes the rendered frame (pixel evidence files)
 *   handoff   #entry-vista-start → fly-down → first-person at the gate spawn, pointer lock, walk HUD
 *   walk      hold W: 岱庙坊 → 正阳门 → into 岱庙; 0 falls, s stays 0 (station s axis untouched)
 *   overview  L key / HUD 全景路线 button reopens the full-route overview on foot; Esc closes,
 *             player position is unchanged
 *   reset     R / reset() returns to the 岱庙正阳门外 spawn
 *   opt-out   ?vista=0 restores the legacy in-courtyard spawn (26.56,-4.30)
 *
 * Usage: node tests/entry-vista-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-entry-vista/entry-vista-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.ENTRY_VISTA_E2E_OUT || resolve(ROOT, 'evidence', 'pano-entry-vista', 'entry-vista-e2e.json')
const SHOT_DIR = process.env.ENTRY_VISTA_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-entry-vista', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const VISTA = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/entry-vista.json'), 'utf8'))
const GATE = VISTA.gate.world
const SPAWN = VISTA.spawn
const HERO = VISTA.shots.establishing

const checks = []
const samples = { shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const near = (a, b, tol) => Math.abs(a - b) <= tol
const xzDist = (x, z, gx, gz) => Math.hypot(x - gx, z - gz)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const waitFor = async (pred, timeout = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(50) } return false }
const ev = () => page.evaluate(() => window.__openworld.entryVista())
const st = () => page.evaluate(() => window.__openworld.state())
async function shot(name) {
  const p = resolve(SHOT_DIR, name)
  await page.screenshot({ path: p })
  samples.shots.push('evidence/pano-entry-vista/shots/' + name)
  return p
}

let failed = false
try {
  // ------------------------------------------------------------------ W15 loading prologue (observed while loading)
  // Delay one early loading fetch a little so the 泰山序章 screen stays observable for a moment.
  await page.route('**/data/world.v2.json*', async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue() })
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const prologueMounted = await waitFor(() => page.evaluate(() => !!document.querySelector('#load-layer.tp-layer .tp-step')), 8000)
  let prologueDom = null
  if (prologueMounted) {
    prologueDom = await page.evaluate(() => {
      const layer = document.getElementById('load-layer')
      return {
        visible: !!layer && !layer.classList.contains('is-hidden'),
        steps: layer ? layer.querySelectorAll('.tp-step').length : 0,
        ridges: layer ? layer.querySelectorAll('.tp-ridge').length : 0,
        title: (layer?.querySelector('.tp-title')?.textContent || '').replace(/\s+/g, ''),
        chapter: document.getElementById('load-chapter')?.textContent || '',
        phase: document.getElementById('load-phase')?.textContent || '',
        percent: document.getElementById('load-percent')?.textContent || '',
        onSteps: layer ? layer.querySelectorAll('.tp-step.is-on').length : 0,
        startHidden: document.getElementById('start-layer').classList.contains('is-hidden'),
        narrative: document.getElementById('load-narrative')?.textContent || '',
      }
    })
  }
  samples.prologue = prologueDom
  await shot('00-loading-prologue.png')
  check('prologue.mounted', prologueMounted && !!prologueDom && prologueDom.visible === true && prologueDom.steps === 26 && prologueDom.ridges === 3, JSON.stringify(prologueDom && { steps: prologueDom.steps, ridges: prologueDom.ridges, visible: prologueDom.visible }))
  check('prologue.taishanTheme', !!prologueDom && prologueDom.title === '泰山岩岩鲁邦所詹' && prologueDom.chapter.includes('第') && prologueDom.narrative.length > 4, JSON.stringify(prologueDom && { title: prologueDom.title, chapter: prologueDom.chapter, narrative: prologueDom.narrative }))
  check('prologue.notTitleOrBlank', !!prologueDom && prologueDom.startHidden === true && prologueDom.phase.length > 0 && prologueDom.percent.includes('%'), JSON.stringify(prologueDom && { startHidden: prologueDom.startHidden, phase: prologueDom.phase, percent: prologueDom.percent }))

  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 120000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(600)
  const prologueAfter = await page.evaluate(() => window.__openworld.prologue())
  samples.prologueAfter = prologueAfter
  check('prologue.completedAtReady', prologueAfter.mounted === true && prologueAfter.steps === 26 && prologueAfter.onSteps === 26 && prologueAfter.chapter.includes('岱顶'), JSON.stringify(prologueAfter))

  let e = await ev()
  let s = await st()
  samples.boot = { enabled: e.enabled, phase: e.phase, state: { x: s.x, y: s.y, z: s.z, s: s.s, yaw: s.yaw, pitch: s.pitch, grounded: s.grounded }, spawn: e.spawn, distances: e.distances, landmarkGate: e.landmarkGate }
  check('boot.vistaEnabled', e.enabled === true && e.phase === 'off' && e.overlayVisible === false, JSON.stringify({ enabled: e.enabled, phase: e.phase }))
  check('boot.screenTitle', s.screen === 'title', s.screen)
  // ---- W15 landmark gate: 岱庙 LOD0+LOD1 fully loaded BEFORE ready/title → establishing only after that ----
  const gate = e.landmarkGate
  const gateOrigin = await page.evaluate(() => Date.now() - performance.now())
  samples.landmarkGateBoot = gate
  check('gate.required', gate && gate.required === true, JSON.stringify(gate && { required: gate.required, ready: gate.ready }))
  check('gate.landmarkFullyLoadedBeforeReady', !!gate && gate.ready === true && gate.status === 'ready' && gate.lod0 === 'ready' && gate.lod1 === 'ready' && gate.loadedTriangles > 150000, JSON.stringify(gate))
  check('gate.loadedAtBeforeReadyAt', !!gate && gate.loadedAt != null && gate.readyAt != null && gate.loadedAt <= gateOrigin + gate.readyAt + 500, JSON.stringify({ loadedAt: gate.loadedAt, originPlusReadyAt: Math.round(gateOrigin + (gate.readyAt || 0)) }))
  check('gate.notOpenedBeforeStart', !!gate && gate.openedAt === null && gate.readyAt != null && gate.waitedMs > 0, JSON.stringify({ openedAt: gate.openedAt, waitedMs: gate.waitedMs }))
  const landmarkStation = await page.evaluate(() => { const t = window.__openworld.tourSnapshot(); const st = t && t.landmark && t.landmark.stations.find((x) => x.stationId === 'daimiao'); return st ? { status: st.status, lod0: st.lods.lod0.state, lod1: st.lods.lod1.state, meshes: st.meshes, activeLod: st.activeLod } : null })
  samples.landmarkStation = landmarkStation
  check('gate.landmarkStationReady', !!landmarkStation && landmarkStation.status === 'ready' && landmarkStation.lod0 === 'ready' && landmarkStation.lod1 === 'ready' && landmarkStation.meshes > 10, JSON.stringify(landmarkStation))
  check('boot.spawnAtGateVista', near(s.x, SPAWN.x, 0.35) && near(s.z, SPAWN.z, 0.35) && s.y > 153.8 && s.y < 154.35 && s.grounded === true, JSON.stringify({ x: s.x, y: s.y, z: s.z }))
  check('boot.notOldCourtyardSpawn', xzDist(s.x, s.z, 26.56, -4.3) > 200, 'distance from old s=0.5 point = ' + xzDist(s.x, s.z, 26.56, -4.3).toFixed(1) + ' m')
  check('boot.sAxisUnchangedAtZero', Math.abs(s.s) < 1e-6, 's=' + s.s)
  // bearing / facing: yaw points at the gate, bearing ≈ 352.8° (north, 7.2° west)
  const yawDeg = ((((s.yaw * 180) / Math.PI) % 360) + 360) % 360
  const bearing = +((180 - yawDeg + 360) % 360).toFixed(1)
  const yawToGate = Math.atan2(GATE[0] - s.x, GATE[1] - s.z)
  check('boot.facingGateNorth', near(bearing, SPAWN.bearingDeg, 0.6) && near(s.yaw, yawToGate, 0.01), 'bearing=' + bearing + '° want ' + SPAWN.bearingDeg + '°; yaw=' + s.yaw)
  check('boot.gateDistance48m', near(xzDist(s.x, s.z, GATE[0], GATE[1]), VISTA.distances.spawnToGateCentreM, 0.3), Math.hypot(GATE[0] - s.x, GATE[1] - s.z).toFixed(2) + ' m')
  check('boot.southOfGate', s.z > GATE[1] + 30, 'spawn z ' + s.z + ' vs gate z ' + GATE[1])
  const titleCopy = await page.evaluate(() => ({ chip: document.getElementById('start-zone-chip').textContent, lead: document.getElementById('start-lead').textContent, btn: document.getElementById('entry-vista-btn')?.textContent || null, btnVisible: !!document.getElementById('entry-vista-btn') && !document.getElementById('entry-vista-btn').classList.contains('is-hidden') }))
  samples.titleCopy = titleCopy
  check('boot.titleCopyMentionsGateVista', titleCopy.chip.includes('岱庙正阳门外') && titleCopy.lead.includes('48 m') && titleCopy.lead.includes('正阳门'), JSON.stringify(titleCopy).slice(0, 260))
  check('boot.hudOverviewButton', titleCopy.btn === '御道鸟瞰' && titleCopy.btnVisible === true)
  const land = await page.evaluate(() => { const l = window.__openworld.landscape(); return { enabled: l && l.enabled, terrain: !!(l && l.terrain) } })
  check('boot.taishanBackdropOn', land.enabled === true && land.terrain === true, JSON.stringify(land))
  await shot('01-title-gate-vista.png')

  // ------------------------------------------------------------------ establishing shot
  await page.click('#start-btn')
  const est = await waitFor(async () => (await ev()).phase === 'establishing', 5000)
  check('establishing.phase', est)
  await page.waitForTimeout(300)
  const earlyLod = await page.evaluate(() => { const t = window.__openworld.tourSnapshot(); const st = t && t.landmark && t.landmark.stations.find((x) => x.stationId === 'daimiao'); return st ? { activeLod: st.activeLod, distanceM: st.distanceM, status: st.status } : null })
  samples.earlyLod = earlyLod
  check('establishing.landmarkLod0FromFirstFrame', !!earlyLod && earlyLod.activeLod === 'lod0' && earlyLod.status === 'ready' && earlyLod.distanceM < 400, JSON.stringify(earlyLod))
  await page.waitForTimeout(900)
  await shot('02-establishing-early.png')
  await page.waitForTimeout(6500) // drift 6.5 s → settles at the hero vista
  e = await ev(); s = await st()
  const cam = e.camera
  samples.establishing = { phase: e.phase, overlay: e.overlayVisible, camera: cam, routeLine: e.routeLine, screen: e.screen }
  check('establishing.screenPlaying', s.screen === 'playing' && e.phase === 'establishing', s.screen + ' / ' + e.phase)
  check('establishing.overlayVisible', e.overlayVisible === true && await page.locator('#entry-vista-layer').isVisible())
  check('gate.openedAfterLandmarkReady', e.landmarkGate && e.landmarkGate.ready === true && e.landmarkGate.openedAt != null && e.landmarkGate.readyAt != null && e.landmarkGate.openedAt >= e.landmarkGate.readyAt, JSON.stringify({ readyAt: e.landmarkGate && e.landmarkGate.readyAt, openedAt: e.landmarkGate && e.landmarkGate.openedAt }))
  check('establishing.cameraAtHeroVista', cam && near(cam.position[0], HERO.position[0], 0.5) && near(cam.position[1], HERO.position[1], 0.5) && near(cam.position[2], HERO.position[2], 0.5) && near(cam.target[0], HERO.lookAt[0], 0.5) && near(cam.target[1], HERO.lookAt[1], 0.5) && near(cam.target[2], HERO.lookAt[2], 0.5) && near(cam.fovDeg, 45, 0.2), JSON.stringify(cam))
  check('establishing.aerialAboveTemple', cam && cam.position[1] > 200 && cam.position[2] > 335.68, 'cam ' + JSON.stringify(cam && cam.position))
  const dom = await page.evaluate(() => {
    const svg = document.getElementById('ev-route-svg')
    const layer = document.getElementById('entry-vista-layer')
    const route = layer ? layer.querySelector('.ev-route') : null
    const cs = route ? getComputedStyle(route) : null
    return {
      layer: !!layer,
      svg: !!svg,
      dots: svg ? svg.querySelectorAll('.ev-station-dot').length : 0,
      elevDots: svg ? svg.querySelectorAll('.ev-elev-dot').length : 0,
      planD: svg ? (svg.querySelector('#ev-route-plan-path')?.getAttribute('d') || '').length : 0,
      elevD: svg ? (svg.querySelector('#ev-route-elev-path')?.getAttribute('d') || '').length : 0,
      heading: layer?.querySelector('.ev-route-head h3')?.textContent || '',
      layerText: layer?.textContent || '',
      gateLine: document.getElementById('entry-vista-gate-line')?.textContent || '',
      startBtn: document.getElementById('entry-vista-start')?.textContent || '',
      stats: layer ? [...layer.querySelectorAll('.ev-route-stats b')].map((el) => el.textContent || '') : [],
      legend: layer ? [...layer.querySelectorAll('.ev-route-legend span')].map((el) => el.textContent || '') : [],
      chapters: svg ? new Set([...svg.querySelectorAll('.ev-station-dot')].map((el) => el.getAttribute('data-chapter'))).size : 0,
      title: layer?.querySelector('.ev-title')?.textContent || '',
      panelStyle: cs ? { backgroundImage: cs.backgroundImage, boxShadow: cs.boxShadow, backdropFilter: cs.backdropFilter, borderRadius: cs.borderRadius } : null,
    }
  })
  samples.dom = dom
  check('establishing.overviewSvg26Stations', dom.svg && dom.dots === 26 && dom.elevDots === 26 && dom.planD > 200 && dom.elevD > 200 && dom.chapters === 4, JSON.stringify({ dots: dom.dots, elevDots: dom.elevDots, planD: dom.planD, elevD: dom.elevD, chapters: dom.chapters }))
  check('establishing.overviewCopy', dom.layerText.includes('26 站') && dom.layerText.includes('9.887 km') && dom.layerText.includes('154') && dom.layerText.includes('1534') && dom.gateLine.includes('48 m') && dom.gateLine.includes('36.192932'), (dom.heading + ' | ' + dom.gateLine).slice(0, 200))
  check('establishing.primaryButton', dom.startBtn.includes('启程') && dom.startBtn.includes('正阳门'), dom.startBtn)
  check('establishing.w15PanelDesign', dom.stats.length === 4 && dom.legend.length === 4 && dom.chapters === 4 && !!dom.panelStyle && dom.panelStyle.backdropFilter.includes('blur') && dom.panelStyle.boxShadow !== 'none' && dom.panelStyle.backgroundImage.includes('gradient') && dom.panelStyle.borderRadius === '16px', JSON.stringify(dom.panelStyle).slice(0, 280))
  check('establishing.titleCopy', dom.title === '望岳之门', dom.title)
  check('establishing.routeLineVisible', e.routeLine && e.routeLine.visible === true && e.routeLine.built === true && e.routeLine.stationBeacons === 25 && e.routeLine.points === 496, JSON.stringify(e.routeLine && { visible: e.routeLine.visible, meshes: e.routeLine.meshes, beacons: e.routeLine.stationBeacons }))
  const sceneLine = await page.evaluate(() => {
    const sc = window.__openworldApp.scene
    const names = ['entry-vista-route-line-core', 'entry-vista-route-line-glow']
    return names.map((n) => { const m = sc.getMeshByName(n); return { n, exists: !!m, enabled: !!m && m.isEnabled(), verts: m ? m.getTotalVertices() : 0 } })
  })
  samples.sceneLine = sceneLine
  check('establishing.routeLineInScene', sceneLine.every((x) => x.exists && x.enabled && x.verts > 200), JSON.stringify(sceneLine))

  // screen-space coverage: project all 496 route samples with the live establishing camera
  const proj = await page.evaluate((pts) => {
    const c = window.__openworld.entryVista().camera
    const p = c.position, t = c.target
    let f = [t[0] - p[0], t[1] - p[1], t[2] - p[2]]; const L = Math.hypot(...f); f = f.map((x) => x / L)
    let r = [-f[2], 0, f[0]]; const rl = Math.hypot(...r); r = r.map((x) => x / rl)
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const fov = c.fovDeg * Math.PI / 180, asp = 1280 / 800, half = Math.tan(fov / 2)
    let inView = 0, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
    for (const q of pts) {
      const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
      const z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2]
      if (z <= 0) continue
      const nx = (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / (z * half * asp)
      const ny = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (z * half)
      if (Math.abs(nx) <= 1 && Math.abs(ny) <= 1) {
        inView++
        const sx = (nx + 1) * 640, sy = (1 - ny) * 400
        minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
      }
    }
    return { total: pts.length, inView, ratio: inView / pts.length, bbox: [Math.round(minX), Math.round(minY), Math.round(maxX), Math.round(maxY)] }
  }, VISTA.routeLine.points)
  samples.routeScreenCoverage = proj
  check('establishing.wholeRouteOnScreen', proj.ratio >= 0.98 && proj.bbox[3] < 400, 'inView ' + proj.inView + '/' + proj.total + ' (' + (proj.ratio * 100).toFixed(1) + '%) bbox ' + JSON.stringify(proj.bbox))

  await shot('03-establishing-settled.png')
  // clean shot: hide the drawer only (same camera, route line still on)
  await page.evaluate(() => document.getElementById('entry-vista-layer').classList.add('is-hidden'))
  await page.waitForTimeout(250)
  await shot('04-establishing-clean.png')
  await page.evaluate(() => document.getElementById('entry-vista-layer').classList.remove('is-hidden'))
  await page.waitForTimeout(250)

  // pixel evidence: toggle the 3D route line (screenshots compared by scripts/entry-vista-pixel-diff.py)
  await page.evaluate(() => window.__openworldApp.entryVistaRouteLine.setVisible(false))
  await page.waitForTimeout(500)
  await shot('05-establishing-route-line-off.png')
  await page.evaluate(() => window.__openworldApp.entryVistaRouteLine.setVisible(true))
  await page.waitForTimeout(500)
  const lineBack = await ev()
  check('establishing.routeLineToggleBack', lineBack.routeLine && lineBack.routeLine.visible === true)

  // ------------------------------------------------------------------ handoff
  await page.click('#entry-vista-start')
  const handed = await waitFor(async () => (await ev()).phase === 'off', 4000)
  check('handoff.completes', handed)
  await page.waitForTimeout(300)
  s = await st(); e = await ev()
  const b5 = await page.evaluate(() => window.__openworld.b5())
  samples.handoff = { state: { x: s.x, y: s.y, z: s.z, s: s.s, yaw: s.yaw, locked: s.locked, screen: s.screen }, overlay: e.overlayVisible, route: e.routeLine && e.routeLine.visible, camera: b5.camera }
  check('handoff.atGateSpawn', near(s.x, SPAWN.x, 0.3) && near(s.z, SPAWN.z, 0.3) && Math.abs(s.s) < 1e-6, JSON.stringify({ x: s.x, z: s.z, s: s.s }))
  check('handoff.overlayHidden', e.overlayVisible === false && !(await page.locator('#entry-vista-layer').isVisible()))
  check('handoff.routeLineHidden', !e.routeLine || e.routeLine.visible === false)
  check('handoff.screenPlaying', s.screen === 'playing')
  check('handoff.pointerLocked', s.locked === true, 'locked=' + s.locked)
  check('handoff.firstPersonEye', b5.camera && b5.camera.mode === 'first' && near(b5.camera.position.y, s.y + 1.62, 0.05) && near(b5.camera.position.x, s.x, 0.05) && near(b5.camera.position.z, s.z, 0.05), JSON.stringify(b5.camera && b5.camera.position))
  const fovAfter = await page.evaluate(() => window.__openworldApp.camera.fov * 180 / Math.PI)
  check('handoff.fovRestored', near(fovAfter, 67.609, 0.2), fovAfter.toFixed(2))
  await shot('06-handoff-gate.png')

  // ------------------------------------------------------------------ walk: 岱庙坊 → 正阳门 → 岱庙
  const track = []
  let reachedFang = false, reachedGate = false, reachedInside = false
  for (let i = 0; i < 32; i++) {
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1000); await page.keyboard.up('KeyW'); await page.waitForTimeout(60)
    const cur = await st()
    track.push({ i, x: +cur.x.toFixed(2), y: +cur.y.toFixed(2), z: +cur.z.toFixed(2), s: +cur.s.toFixed(2), grounded: cur.grounded, falls: cur.fallRespawns })
    if (!reachedFang && cur.z <= 232) { reachedFang = true; await shot('07-walk-daimiaofang.png') }
    if (!reachedGate && cur.z <= 205) { reachedGate = true; await shot('08-walk-through-zhengyangmen.png') }
    if (!reachedInside && cur.z <= 176) { reachedInside = true; await shot('09-walk-inside-daimiao.png'); break }
  }
  samples.walk = { reachedFang, reachedGate, reachedInside, track }
  const wEnd = await st()
  check('walk.approachToDaimiaoFang', reachedFang && wEnd.fallRespawns === 0, 'z=' + wEnd.z.toFixed(1))
  check('walk.throughZhengyangmen', reachedGate && wEnd.fallRespawns === 0)
  check('walk.insideDaimiao', reachedInside && wEnd.z < 180 && wEnd.grounded === true, JSON.stringify({ x: +wEnd.x.toFixed(1), y: +wEnd.y.toFixed(1), z: +wEnd.z.toFixed(1) }))
  check('walk.noFalls', wEnd.fallRespawns === 0)
  check('walk.sAxisStillZero', Math.abs(wEnd.s) < 1e-6, 's=' + wEnd.s)
  const walkedDist = Math.hypot(wEnd.x - SPAWN.x, wEnd.z - SPAWN.z)
  check('walk.walkedFromGateVista', walkedDist > 55, walkedDist.toFixed(1) + ' m walked')
  await page.screenshot({ path: resolve(SHOT_DIR, '09b-inside-daimiao-hud.png') }); samples.shots.push('evidence/pano-entry-vista/shots/09b-inside-daimiao-hud.png')

  // ------------------------------------------------------------------ on-foot overview (L key) + Esc
  const beforeOv = await st()
  await page.keyboard.press('KeyL')
  const ovOn = await waitFor(async () => (await ev()).phase === 'overview', 3000)
  check('overview.opensWithL', ovOn)
  await page.waitForTimeout(800)
  e = await ev(); s = await st()
  samples.overviewOnFoot = { phase: e.phase, overlay: e.overlayVisible, routeLine: e.routeLine && e.routeLine.visible, camera: e.camera, player: { x: s.x, z: s.z, s: s.s } }
  check('overview.overlayAndRouteLine', e.phase === 'overview' && e.overlayVisible === true && e.routeLine && e.routeLine.visible === true)
  check('overview.cameraAtVista', e.camera && near(e.camera.position[0], HERO.position[0], 0.5) && near(e.camera.position[1], HERO.position[1], 0.5) && near(e.camera.position[2], HERO.position[2], 0.5))
  check('overview.playerPositionFrozen', near(s.x, beforeOv.x, 0.01) && near(s.z, beforeOv.z, 0.01) && near(s.s, beforeOv.s, 0.01), JSON.stringify({ from: [beforeOv.x, beforeOv.z], to: [s.x, s.z] }))
  await shot('10-overview-on-foot.png')
  await page.keyboard.press('Escape')
  const ovOff = await waitFor(async () => (await ev()).phase === 'off', 3000)
  check('overview.escCloses', ovOff)
  await page.waitForTimeout(250)
  s = await st(); e = await ev()
  check('overview.closeKeepsPosition', near(s.x, beforeOv.x, 0.01) && near(s.z, beforeOv.z, 0.01) && s.screen === 'playing' && e.overlayVisible === false && e.routeLine && e.routeLine.visible === false, JSON.stringify({ x: s.x, z: s.z, screen: s.screen }))
  check('overview.escDoesNotPause', s.screen === 'playing', s.screen)
  await shot('11-back-on-foot.png')

  // HUD 全景路线 button is clickable once pointer lock is released (same path as L)
  const hudBtn = page.locator('#entry-vista-btn')
  check('hud.buttonVisibleAfterWalk', await hudBtn.isVisible())
  await hudBtn.click()
  const ovBtn = await waitFor(async () => (await ev()).phase === 'overview', 2500)
  check('hud.buttonOpensOverview', ovBtn)
  await page.waitForTimeout(400)
  const closeBtnVisible = await page.locator('#entry-vista-close').isVisible()
  check('overview.closeButtonVisible', closeBtnVisible)
  await page.click('#entry-vista-close')
  const ovBtnOff = await waitFor(async () => (await ev()).phase === 'off', 2500)
  check('overview.closeButtonCloses', ovBtnOff)

  // reset → back to the gate vista spawn
  await page.evaluate(() => window.__openworld.reset())
  await page.waitForTimeout(300)
  s = await st()
  check('reset.returnsToGateSpawn', near(s.x, SPAWN.x, 0.3) && near(s.z, SPAWN.z, 0.3), JSON.stringify({ x: s.x, z: s.z }))

  // ------------------------------------------------------------------ opt-out: ?vista=0 restores the legacy in-courtyard spawn
  const page2 = await context.newPage()
  try {
    await page2.goto(BASE + '/?zone=full&mainline=1&quality=standard&vista=0&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ready2 = await waitFor(() => page2.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 120000)
    check('optout.ready', ready2)
    const o = await page2.evaluate(() => ({ ev: window.__openworld.entryVista(), st: window.__openworld.state() }))
    samples.optout = { enabled: o.ev.enabled, x: o.st.x, z: o.st.z, s: o.st.s }
    // old spawn: route.spawn.s=0.5 on the guide -> settles around (26.4, -5.3) inside the courtyard
    check('optout.oldSpawnRestored', ready2 && o.ev.enabled === false && Math.hypot(o.st.x - 26.56, o.st.z + 4.3) < 2 && o.st.s < 2, JSON.stringify(samples.optout))
  } finally { await page2.close() }

  // ------------------------------------------------------------------ W15-fix: saved s inside 岱庙 must not pull 启程 inside
  //   (user feedback: 点击「启程 · 走进正阳门」 must stay in front of 正阳门, never inside 岱庙)
  const page3 = await context.newPage()
  page3.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('save: ' + m.text().slice(0, 500)) })
  page3.on('pageerror', (e) => pageErrors.push('save: ' + String(e).slice(0, 700)))
  try {
    await page3.goto(BASE + '/?quality=standard&w15save=' + Date.now(), { waitUntil: 'domcontentloaded' })
    let r3 = false; const t3 = Date.now(); while (Date.now() - t3 < 120000) { try { r3 = await page3.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); if (r3) break } catch {} await page3.waitForTimeout(150) }
    check('save.ready', r3)
    await page3.waitForTimeout(400)
    await page3.click('#start-btn')
    for (let i = 0; i < 100; i++) { try { if (await page3.evaluate(() => window.__openworld.entryVista().phase === 'establishing')) break } catch {} await page3.waitForTimeout(100) }
    await page3.click('#entry-vista-start')
    for (let i = 0; i < 100; i++) { try { if (await page3.evaluate(() => window.__openworld.entryVista().phase === 'off')) break } catch {} await page3.waitForTimeout(100) }
    await page3.waitForTimeout(300)
    await page3.evaluate(() => window.__openworld.teleportAtS(120))
    await page3.waitForTimeout(500)
    const inside = await page3.evaluate(() => window.__openworld.state())
    check('save.seededInsideDaimiao', inside.s > 100 && Math.abs(inside.z) > 60, JSON.stringify({ s: +inside.s.toFixed(1), x: +inside.x.toFixed(1), z: +inside.z.toFixed(1) }))
    await page3.evaluate(() => window.__openworld.gameplaySave('w15-inside-daimiao'))
    await page3.reload({ waitUntil: 'domcontentloaded' })
    let r3b = false; const t3b = Date.now(); while (Date.now() - t3b < 120000) { try { r3b = await page3.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); if (r3b) break } catch {} await page3.waitForTimeout(150) }
    await page3.waitForTimeout(400)
    const loaded = await page3.evaluate(() => { const s = window.__openworld.state(); const g = window.__openworld.gameplay(); return { screen: s.screen, s: s.s, x: s.x, z: s.z, savedGameplay: !!(g && g.saved) } })
    check('save.reloadReturnsToGateVista', r3b && loaded.screen === 'title' && Math.abs(loaded.s) < 1 && near(loaded.x, SPAWN.x, 0.5) && near(loaded.z, SPAWN.z, 0.5), JSON.stringify(loaded))
    check('save.gameplayProgressStillRestored', loaded.savedGameplay === true, JSON.stringify({ savedGameplay: loaded.savedGameplay }))
    await page3.click('#start-btn')
    for (let i = 0; i < 100; i++) { try { if (await page3.evaluate(() => window.__openworld.entryVista().phase === 'establishing')) break } catch {} await page3.waitForTimeout(100) }
    await page3.click('#entry-vista-start')
    for (let i = 0; i < 100; i++) { try { if (await page3.evaluate(() => window.__openworld.entryVista().phase === 'off')) break } catch {} await page3.waitForTimeout(100) }
    await page3.waitForTimeout(500)
    const after = await page3.evaluate(() => { const s = window.__openworld.state(); const e = window.__openworld.entryVista(); return { s: s.s, x: s.x, y: s.y, z: s.z, grounded: s.grounded, screen: s.screen, phase: e.phase } })
    samples.saveFix = { inside: { s: +inside.s.toFixed(1), x: +inside.x.toFixed(1), z: +inside.z.toFixed(1) }, after: { s: +after.s.toFixed(1), x: +after.x.toFixed(1), z: +after.z.toFixed(1) } }
    check('save.qichengStaysAtZhengyangmenFront', Math.abs(after.s) < 1 && near(after.x, SPAWN.x, 0.5) && near(after.z, SPAWN.z, 0.5) && after.grounded === true && after.screen === 'playing' && after.phase === 'off', JSON.stringify(after))
    await page3.screenshot({ path: resolve(SHOT_DIR, '13-after-save-qicheng-gate-front.png') }); samples.shots.push('evidence/pano-entry-vista/shots/13-after-save-qicheng-gate-front.png')
  } finally { await page3.close() }

  // ------------------------------------------------------------------ W15 gate proof: delay daimiao LOD0 by 2.5 s
  //   With the LOD0 response delayed, the app must stay on the 泰山序章 loading screen while the
  //   岱庙 gate caption is showing, only become ready after LOD0+LOD1 are loaded, and only then
  //   allow the establishing shot (openedAt >= readyAt).
  const gatePage = await context.newPage()
  gatePage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('gate: ' + m.text().slice(0, 500)) })
  gatePage.on('pageerror', (e) => pageErrors.push('gate: ' + String(e).slice(0, 700)))
  try {
    await gatePage.route('**/landmarks/daimiao/lod0.glb*', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue() })
    const tGate = Date.now()
    await gatePage.goto(BASE + '/?quality=standard&w15gate=' + Date.now(), { waitUntil: 'domcontentloaded' })
    let hold = null
    const tHold = Date.now()
    while (Date.now() - tHold < 30000) {
      try {
        const q = await gatePage.evaluate(() => ({
          ready: !!(window.__openworld && window.__openworld.state().ready),
          loadVisible: !document.getElementById('load-layer').classList.contains('is-hidden'),
          phase: document.getElementById('load-phase')?.textContent || '',
          startHidden: document.getElementById('start-layer').classList.contains('is-hidden'),
        }))
        if (q.ready) break
        if (q.loadVisible && q.startHidden && /岱庙|重檐/.test(q.phase)) { hold = { ...q, at: Date.now() - tGate }; break }
      } catch {}
      await gatePage.waitForTimeout(80)
    }
    samples.gateDelayHold = hold
    check('gate.delayHoldsOnDaimiaoDuringLoad', !!hold && hold.loadVisible === true && hold.startHidden === true && hold.ready === false, JSON.stringify(hold))
    let gReady = false
    const tW = Date.now()
    while (Date.now() - tW < 120000) { try { gReady = await gatePage.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)); if (gReady) break } catch {} await gatePage.waitForTimeout(150) }
    const gateReadyMs = Date.now() - tGate
    check('gate.delayedLodReadyEventually', gReady && gateReadyMs >= 2500, 'ready after ' + gateReadyMs + ' ms (lod0 delayed 2500 ms)')
    const g0 = await gatePage.evaluate(() => window.__openworld.entryVista())
    check('gate.delayedLandmarkFullyReady', !!g0.landmarkGate && g0.landmarkGate.ready === true && g0.landmarkGate.lod0 === 'ready' && g0.landmarkGate.lod1 === 'ready' && g0.landmarkGate.openedAt === null, JSON.stringify(g0.landmarkGate))
    await gatePage.click('#start-btn')
    let gEst = false
    for (let i = 0; i < 100; i++) { try { gEst = await gatePage.evaluate(() => window.__openworld.entryVista().phase === 'establishing'); if (gEst) break } catch {} await gatePage.waitForTimeout(100) }
    const g1 = await gatePage.evaluate(() => window.__openworld.entryVista())
    check('gate.delayedEstablishingAfterLoad', gEst && !!g1.landmarkGate && g1.landmarkGate.openedAt != null && g1.landmarkGate.readyAt != null && g1.landmarkGate.openedAt >= g1.landmarkGate.readyAt, JSON.stringify({ openedAt: g1.landmarkGate && g1.landmarkGate.openedAt, readyAt: g1.landmarkGate && g1.landmarkGate.readyAt }))
    await gatePage.waitForTimeout(7300) // let the establishing drift settle on the hero pose (LOD0)
    await gatePage.screenshot({ path: resolve(SHOT_DIR, '12-gate-delayed-lod-establishing.png') }); samples.shots.push('evidence/pano-entry-vista/shots/12-gate-delayed-lod-establishing.png')
  } finally { await gatePage.close() }

  // ------------------------------------------------------------------ error budgets
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('ENTRY-VISTA-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('ENTRY-VISTA-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
