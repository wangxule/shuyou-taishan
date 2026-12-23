/**
 * W1 map → station travel e2e (task-112).
 * Real Chrome + real UI clicks (26 rows, one keyboard Enter, one SVG node).
 * Flow: default title → 路线图 → click station → map closes → guided arrival lands at the
 * station anchor (grounded, no fall) → tour.exit → 1 s walk moves >=0.5 m → next station.
 * Usage: node tests/pano-map-entry-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-polish-travel/pano-map-entry-e2e.json + shots/*.png
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.MAP_ENTRY_E2E_OUT || resolve(ROOT, 'evidence', 'pano-polish-travel', 'pano-map-entry-e2e.json')
const SHOT_DIR = process.env.MAP_ENTRY_SHOT_DIR || resolve(ROOT, 'evidence', 'pano-polish-travel', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const W3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
// W24 (task-142): map arrival now lands at the outside-gate viewpoint dataset (route point BEFORE the
// station, clearance + LOS checked), not the old s−15 point that sat inside gates/halls.
const LANDINGS = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/site-arrival-landings.json'), 'utf8')).landings
const STATIONS = W3.attractions.slice().sort((a, b) => a.order - b.order).map((a) => ({ id: a.stationId, order: a.order, name: a.name, s: a.s, ax: a.stationAnchor.x, az: a.stationAnchor.z, ay: a.stationAnchor.y }))
const checks = []
const samples = { stations: [], shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
const waitFor = async (pred, timeout = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
async function shot(name) { const p = resolve(SHOT_DIR, name); await page.screenshot({ path: p }); samples.shots.push('evidence/pano-polish-travel/shots/' + name); return p }
const st = () => page.evaluate(() => window.__openworld.state())
const travel = () => page.evaluate(() => window.__openworld.mapTravel())
const tour = () => page.evaluate(() => window.__openworld.tour.snapshot())
async function waitArrival(id, timeout = 60000) {
  // W17 (task-126): map click now plays a cinematic arrival and hands over THIRD-PERSON walking
  // (the old guided/arrival tour is no longer the landing state).  The landing contract is unchanged.
  return await waitFor(async () => {
    const r = await page.evaluate((sid) => { const m = window.__openworld.mapTravel(); const t = window.__openworld.tour.snapshot(); const a = window.__openworld.stationArrival(); const s = window.__openworld.state(); return { inflight: m.inFlight, lastId: m.last && m.last.stationId, lastOk: m.last && m.last.ok, open: window.__openworld.map().open, tMode: t && t.mode, screen: s.screen, cam: s.cameraMode, aActive: a.active, aSid: a.stationId, aFinished: a.finishedAt } }, id)
    return !r.inflight && r.lastId === id && r.lastOk === true && r.open === false && r.tMode === 'walk' && r.screen === 'playing' && r.cam === 'third' && r.aActive === false && r.aSid === id && r.aFinished != null
  }, timeout)
}

async function verifyArrival(id, index, via) {
  const a = STATIONS[index]
  const r = await travel()
  const s = await st()
  const t = await tour()
  // W1 (task-118): map travel lands 15 m BEFORE the station anchor facing the attraction;
  // daimiao lands at the 正阳门外 entry-vista spawn facing the gate.
  const isDaimiao = id === 'daimiao'
  const landing = isDaimiao ? null : LANDINGS[id]
  let expected
  if (landing) expected = { targetS: landing.s, x: landing.x, z: landing.z, yaw: landing.yawRad, kind: landing.approachKind }
  else expected = await page.evaluate(() => { const sp = window.__openworld.entryVista().spawn; return { targetS: 0, x: sp.x, z: sp.z, yaw: sp.yawRad, kind: 'entry-vista-spawn' } })
  const dx = s.x - expected.x
  const dz = s.z - expected.z
  const horiz = Math.hypot(s.x - a.ax, s.z - a.az)
  const faceS = a.s - s.s
  const facingErr = Math.abs(Math.atan2(Math.sin(s.yaw - expected.yaw), Math.cos(s.yaw - expected.yaw)))
  // W24: the landing is a surveyed viewpoint BEFORE the station (dAnchorM 17..131 m from the anchor
  // centre); a few sites have their anchor off the route so s-delta alone can be only ~6 m even though
  // the viewpoint is 45+ m from the anchor. Use the dataset's anchor distance for the "outside" criterion.
  const landingDistOk = !landing || (landing.dAnchorM >= 14 && landing.dAnchorM <= 140)
  const landedFront = isDaimiao
    ? Math.abs(dx) < 0.8 && Math.abs(dz) < 0.8 && Math.abs(s.s) <= 1
    : Math.abs(s.s - expected.targetS) <= 1.5 && Math.abs(dx) < 0.7 && Math.abs(dz) < 0.7 && faceS >= 3 && faceS <= 160 && landingDistOk
  const facingOk = facingErr <= 0.12
  samples.stations.push({ id, via, travel: r.last, s: +s.s.toFixed(2), wantS: +a.s.toFixed(2), targetS: +expected.targetS.toFixed(2), approachKind: expected.kind, faceS: +faceS.toFixed(2), x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), ex: +expected.x.toFixed(2), ez: +expected.z.toFixed(2), dx: +dx.toFixed(2), dz: +dz.toFixed(2), anchorDist: +horiz.toFixed(2), facingErr: +facingErr.toFixed(3), landedFront, facingOk, grounded: s.grounded, fallRespawns: s.fallRespawns, screen: s.screen, cameraMode: s.cameraMode, tourMode: t && t.mode, viewId: t && t.viewId })
  check('w1.' + id + '.clickArrived', !!r.last && r.last.stationId === id && r.last.ok === true && r.last.mode === 'tour', JSON.stringify(r.last).slice(0, 260))
  const mapClosedNow = await page.evaluate(() => ({ open: window.__openworld.map().open, hidden: document.getElementById('map-layer').classList.contains('is-hidden') }))
  check('w1.' + id + '.tileClosedAfterClick', mapClosedNow.open === false && mapClosedNow.hidden === true, JSON.stringify(mapClosedNow))
  check('w1.' + id + '.landedInFrontOfStation', landedFront, JSON.stringify({ gotS: s.s, targetS: expected.targetS, wantS: a.s, faceS: +faceS.toFixed(2), dx: +dx.toFixed(2), dz: +dz.toFixed(2), anchorDist: +horiz.toFixed(2), kind: expected.kind }))
  check('w1.' + id + '.facingAttraction', facingOk, 'yaw=' + s.yaw.toFixed(3) + ' err=' + facingErr.toFixed(3) + ' rad')
  check('w1.' + id + '.groundedNoFall', s.grounded === true && s.fallRespawns === 0, 'grounded=' + s.grounded + ' fall=' + s.fallRespawns)
  const arrivalSnap = await page.evaluate(() => window.__openworld.stationArrival())
  check('w1.' + id + '.cinematicWalkArrival', s.screen === 'playing' && s.cameraMode === 'third' && !!t && t.mode === 'walk' && arrivalSnap.stationId === id && arrivalSnap.active === false && arrivalSnap.finishedAt != null, JSON.stringify({ mode: t && t.mode, cam: s.cameraMode, aSid: arrivalSnap.stationId, aActive: arrivalSnap.active }).slice(0, 220))
  return samples.stations[samples.stations.length - 1]
}

async function exitAndWalk(index) {
  const a = STATIONS[index]
  await page.evaluate(() => window.__openworld.tour.exit())
  await waitFor(async () => (await page.evaluate(() => window.__openworld.tour.snapshot().mode)) === 'walk', 4000)
  const before = await st()
  const sim = await page.evaluate(() => window.__openworld.simulate(1, { lookAhead: 1.5 }))
  const after = await st()
  const moved = Math.hypot(after.x - before.x, after.z - before.z)
  const res = { id: a.id, moved: +moved.toFixed(2), fallDelta: after.fallRespawns - before.fallRespawns, grounded: after.grounded, endS: +after.s.toFixed(1), screen: after.screen, simOk: sim.ok, stuck: sim.stuck }
  check('w1.' + a.id + '.walkAfterExitMoved', moved >= 0.5 && res.fallDelta === 0 && after.grounded === true && after.screen === 'playing' && sim.stuck === false, JSON.stringify(res))
  return res
}

let failed = false
try {
  // ---- default entry (W6): title → 路线图 → 点第一站 (daimiao): title-path must enter playing + guided.
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&mapentry=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(500)
  samples.boot = await page.evaluate(() => ({ screen: window.__openworld.state().screen, zone: window.__openworld.state().zone, mapTitleBtn: !!document.getElementById('map-title-btn'), mapOpenBtnVisible: !!document.getElementById('map-open-btn') && document.getElementById('map-open-btn').getClientRects().length > 0 }))
  check('boot.titleAndMapEntry', samples.boot.screen === 'title' && samples.boot.zone === 'full' && samples.boot.mapTitleBtn === true, JSON.stringify(samples.boot))
  await page.click('#map-title-btn')
  check('title.mapOpens', await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && await page.locator('#map-layer').isVisible(), 4000))
  await page.waitForTimeout(250)
  const mapDom = await page.evaluate(() => ({
    rows: document.querySelectorAll('#map-stations [data-station-id]').length,
    buttons: document.querySelectorAll('#map-stations [role="button"][tabindex="0"][data-station-id]').length,
    svgNodes: document.querySelectorAll('#map-svg .map-node[data-station-id]').length,
    svgRoles: document.querySelectorAll('#map-svg .map-node[role="button"]').length,
    hint: document.getElementById('map-select-hint') ? document.getElementById('map-select-hint').textContent : '',
    rowNames: [...document.querySelectorAll('.map-station-name')].map((e) => e.textContent),
    aria: [...document.querySelectorAll('#map-stations [role="button"]')].every((e) => (e.getAttribute('aria-label') || '').length > 0),
    title: document.getElementById('map-zone-title') ? document.getElementById('map-zone-title').textContent : '',
  }))
  samples.mapDom = { rows: mapDom.rows, buttons: mapDom.buttons, svgNodes: mapDom.svgNodes, hint: mapDom.hint }
  check('map.26ClickableRows', mapDom.rows === 26 && mapDom.buttons === 26 && mapDom.aria === true, JSON.stringify({ rows: mapDom.rows, buttons: mapDom.buttons, aria: mapDom.aria }))
  check('map.26ClickableSvgNodes', mapDom.svgNodes === 26 && mapDom.svgRoles === 26, JSON.stringify({ svgNodes: mapDom.svgNodes, svgRoles: mapDom.svgRoles }))
  check('map.selectHintShown', mapDom.hint.includes('点击') && mapDom.hint.includes('26'), mapDom.hint)
  check('map.all26Names', mapDom.rowNames.length === 26 && STATIONS.every((s, i) => mapDom.rowNames[i] === s.name), mapDom.rowNames.slice(0, 3).join(' / '))
  await shot('01-map-open-from-title.png')

  for (let i = 0; i < STATIONS.length; i++) {
    const a = STATIONS[i]
    if (i === 0) {
      // title → map → click row (first station: also proves title → guided arrival → playing)
      await page.click('#map-stations [data-station-id="' + a.id + '"]')
    } else {
      check('w1.' + a.id + '.mapReopens', await waitFor(async () => { const m = await page.evaluate(() => window.__openworld.map()); return m.open === false }, 2000) && await (async () => { await page.click('#map-open-btn'); return await waitFor(async () => await page.evaluate(() => window.__openworld.map().open === true), 4000) })())
      await page.waitForTimeout(120)
      if (i === 1) {
        // keyboard path: focus row, Enter (the map's own keydown activates; window keydown must not interact)
        await page.locator('#map-stations [data-station-id="' + a.id + '"]').focus()
        await page.keyboard.press('Enter')
      } else if (i === 2) {
        await page.locator('#map-svg .map-node[data-station-id="' + a.id + '"]').click({ force: true })
      } else {
        await page.locator('#map-stations [data-station-id="' + a.id + '"]').scrollIntoViewIfNeeded()
        await page.click('#map-stations [data-station-id="' + a.id + '"]')
      }
    }
    const arrived = await waitArrival(a.id, 30000)
    if (!arrived) { check('w1.' + a.id + '.arrived', false, 'timeout'); failed = true; break }
    const via = i === 0 ? 'title-row-click' : i === 1 ? 'keyboard-enter' : i === 2 ? 'svg-node-click' : 'row-click'
    await verifyArrival(a.id, i, via)
    if (i === 0) await shot('02-arrived-daimiao-after-title-click.png')
    if (i === 7) await shot('03-arrived-jingshiyu.png')
    await exitAndWalk(i)
  }

  // ---- aggregates + error budget
  const n = STATIONS.length
  const agg = samples.stations
  check('w1.all26Clicked', agg.length === n, agg.length + ' / ' + n)
  check('w1.all26LandedInFrontOfStation', agg.length === n && agg.every((r) => r.landedFront === true), 'faceS=' + Math.min(...agg.map((r) => r.faceS)).toFixed(1) + '..' + Math.max(...agg.map((r) => r.faceS)).toFixed(1) + ' m before anchor; maxDxy=' + Math.max(...agg.map((r) => Math.max(Math.abs(r.dx), Math.abs(r.dz)))).toFixed(2))
  check('w1.all26FacingAttraction', agg.length === n && agg.every((r) => r.facingOk === true), 'maxFacingErr=' + Math.max(...agg.map((r) => r.facingErr)).toFixed(3) + ' rad')
  check('w1.all26GroundedNoFall', agg.length === n && agg.every((r) => r.grounded && r.fallRespawns === 0), 'all grounded, 0 fallRespawns')
  check('w1.all26CinematicWalkArrival', agg.length === n && agg.every((r) => r.tourMode === 'walk' && r.cameraMode === 'third' && r.screen === 'playing'), 'all cinematic → third-person walk')
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('w1.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
  check('w1.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 2), page: pageErrors.slice(0, 2) }))
  samples.aggregate = { stations: n, approachM: 15, minFaceS: Math.min(...agg.map((r) => r.faceS)), maxFaceS: Math.max(...agg.map((r) => r.faceS)), maxFacingErr: Math.max(...agg.map((r) => r.facingErr)), maxApproachDxy: Math.max(...agg.map((r) => Math.max(Math.abs(r.dx), Math.abs(r.dz)))) }
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 400) : String(error))
}
const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'pano-map-entry-e2e-1', generatedAt: new Date().toISOString(), base: BASE, checks, passed, failed: checks.length - passed, samples, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('MAP-ENTRY-E2E: ' + (failed || passed !== checks.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed || passed !== checks.length ? 1 : 0)