/**
 * B4 NPC runtime e2e (task-60): proves the app actually runs NpcWalker on a real
 * NavWorld path and walks across cells (portals) on the app's fixed 60 Hz tick.
 *
 * Two real-browser scenarios (dev server / e2e build with window.__openworld):
 *
 * A. ?npc=street&npcSpeed=30 (query opt-in). No debug stepping: the app's FixedStepClock
 *    fixedTick loop drives the NPC from tick 0 to arrival (465 ticks at 30 m/s -> 0.5 m/tick).
 *    Polls collect a trace of tick/cellId/s, then assert the portal events at ticks 161/386,
 *    all three street cells in order [street-a, street-b, street-c], telemetry, and that the
 *    minimal marker mesh is synced to the walker (x/z, y+0.9) on every sampled snapshot.
 *
 * B. No query. npc() is null before opt-in (feature off by default). npcPause() pins the
 *    loop, then npcStart()/npcStep() deterministically step the same walker at the default
 *    2 m/s: exact portal boundaries at ticks 2404 (street-a -> street-b) and 5783
 *    (street-b -> street-c), arrival at 6962; then a cross-route NavWorld path
 *    street(1660) -> full(1750): 67 waypoints, 1965 ticks, seam route event at tick 103
 *    (street-a -> full-008) after the P2 courtyard-cut/smoothing nav rebind (was 95 wp / 2804 ticks,
 *    street-b -> full-008 before S15). npcStop() clears; npcResume() + npcStart() proves the loop
 *    resumes stepping.
 *
 * Every value asserted here comes from the real app runtime; the world/geometry/nav data is
 * read only (contentHash binding below) and is never modified by this test.
 *
 * Usage: node tests/b4-npc-e2e.mjs           (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/b4-npc-e2e.json (override: B4_NPC_E2E_OUT).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.B4_NPC_E2E_OUT || resolve(ROOT, 'evidence', 'b4-npc-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const scriptSha256 = sha256(readFileSync(fileURLToPath(import.meta.url)))
const worldBuf = readFileSync(resolve(ROOT, 'public/data/world.v2.json'))
const world = JSON.parse(worldBuf.toString('utf8'))
const worldContentHash = world.contentHash
const worldV2Sha256 = sha256(worldBuf)
const street = world.routes.find((r) => r.id === 'street')
const streetCells = street.cells.map((c) => c.id)
const fileSha = (rel) => { try { return sha256(readFileSync(resolve(ROOT, rel))) } catch { return null } }

const DEFAULTS = {
  streetWaypoints: 244,
  streetDistanceM: 232.04940838758841,
  streetTicks2: 6962,
  streetTicks30: 465,
  streetPortalTicks2: [2404, 5783],
  streetPortalTicks30: [161, 386],
  streetStart: [-200.545, 229.083, -1570.128],
  streetEnd: [-258.293, 242.859, -1777.816],
  acrossWaypoints: 67,
  acrossDistanceM: 65.48767220255533,
  acrossCostM: 65.73767220255533,
  acrossTicks: 1965,
  acrossSeamTick: 1935,
  acrossArrivalTick: 1965,
  markerYOffsetM: 0.9,
}
const ROUND_DIGITS = 3
const round = (x, n = ROUND_DIGITS) => x == null || !Number.isFinite(x) ? null : Number(x.toFixed(n))
const approx = (a, b, eps) => Number.isFinite(a) && Math.abs(a - b) <= eps
const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const closePoint = (a, b, eps = 1e-6) => !!a && !!b && Math.abs(a.x - b[0]) <= eps && Math.abs(a.y - b[1]) <= eps && Math.abs(a.z - b[2]) <= eps
const markerSynced = (info) => {
  if (!info || !info.position || !info.marker || !info.marker.enabled) return false
  const m = info.marker
  return Math.abs(m.x - info.position.x) <= 1e-9 && Math.abs(m.z - info.position.z) <= 1e-9 &&
    Math.abs(m.y - (info.position.y + m.yOffsetM)) <= 1e-9 && Math.abs(m.yOffsetM - DEFAULTS.markerYOffsetM) <= 1e-12
}
const eventTypes = (events) => (events || []).map((e) => e.type)
const eventsOf = (events, type) => (events || []).filter((e) => e.type === type)

const checks = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null && detail !== '' ? ' — ' + detail : ''))
}
const samples = { query: {}, deterministic: {}, across: {}, loopResume: {} }
const consoleErrors = []
const pageErrors = []
const startedAt = new Date().toISOString()
const t0 = Date.now()

const { chromium } = await import(PW)
const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'],
})
const context = await browser.newContext({ viewport: { width: 1000, height: 640 } })

function wirePage(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(tag + ': ' + m.text().slice(0, 400)) })
  page.on('pageerror', (e) => pageErrors.push(tag + ': ' + String(e).slice(0, 500)))
}
async function waitReady(page, tries = 360) {
  for (let i = 0; i < tries; i++) {
    try { if (await page.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {}
    await page.waitForTimeout(250)
  }
  return false
}

try {
  // =========================================================================
  // A. Query opt-in: ?npc=street&npcSpeed=30 -> the real app fixed-tick loop walks
  //    the full street NavWorld path across 3 cells / 2 portals, unassisted.
  // =========================================================================
  const qPage = await context.newPage()
  wirePage(qPage, 'query')
  await qPage.goto(BASE + '/?zone=street&quality=standard&npc=street&npcSpeed=30&b4npc=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const qReady = await waitReady(qPage)
  check('query.ready', qReady, 'app ready -> window.__openworld')

  let first = null
  for (let i = 0; i < 240 && qReady; i++) {
    first = await qPage.evaluate(() => window.__openworld.npc())
    if (first) break
    await qPage.waitForTimeout(250)
  }
  check('query.enabledViaQuery', !!first && first.enabled === true && first.source === 'query' && first.autoStep === true,
    first ? JSON.stringify({ enabled: first.enabled, source: first.source, autoStep: first.autoStep, tick: first.tick }) : 'npc() stayed null after ?npc=street')

  if (first) {
    const pl = first.plan
    samples.query.plan = pl
    samples.query.first = { tick: first.tick, state: first.state, cellId: first.cellId, loopTicks: first.loopTicks, apiTicks: first.apiTicks, position: first.position, marker: first.marker }
    check('query.planFromNavWorld', !!pl && pl.pathKind === 'route' && pl.routeIds.join(',') === 'street' && pl.cellIds.join(',') === streetCells.join(',') &&
      pl.waypointCount === DEFAULTS.streetWaypoints && approx(pl.totalDistanceM, DEFAULTS.streetDistanceM, 1e-9) && pl.expectedTicks === DEFAULTS.streetTicks30 &&
      pl.portalCount === 2 && pl.cellTransitions === 2 && pl.routeTransitions === 0 && pl.speedMps === 30 && approx(pl.dtSeconds, 1 / 60, 1e-12),
      pl ? JSON.stringify({ pathKind: pl.pathKind, routeIds: pl.routeIds, cellIds: pl.cellIds, waypoints: pl.waypointCount, totalM: round(pl.totalDistanceM, 3), expectedTicks: pl.expectedTicks, portals: pl.portalCount, cellTransitions: pl.cellTransitions, speedMps: pl.speedMps }) : 'no plan')
    check('query.loopDriveStarts', first.tick >= 0 && first.loopTicks === first.tick && first.apiTicks === 0 && first.loopTicks > 0,
      'tick=' + first.tick + ' loopTicks=' + first.loopTicks + ' apiTicks=' + first.apiTicks + ' (FixedStepClock loop, no debug stepping)')
    check('query.markerInitial', markerSynced(first), JSON.stringify(first.marker))

    // Poll while the real loop walks it to arrival; record a compact cell/tick trace.
    const trace = []
    let last = null
    const tPoll = Date.now()
    for (let i = 0; i < 900; i++) {
      const s = await qPage.evaluate(() => {
        const n = window.__openworld.npc()
        if (!n) return null
        return {
          tick: n.tick, state: n.state, cellId: n.cellId, s: +n.s.toFixed(3), waypointIndex: n.waypointIndex,
          loopTicks: n.loopTicks, apiTicks: n.apiTicks, x: n.position?.x ?? null, y: n.position?.y ?? null, z: n.position?.z ?? null,
          markerOk: (() => {
            if (!n.position || !n.marker || !n.marker.enabled) return false
            const m = n.marker
            return Math.abs(m.x - n.position.x) <= 1e-9 && Math.abs(m.z - n.position.z) <= 1e-9 && Math.abs(m.y - (n.position.y + m.yOffsetM)) <= 1e-9
          })(),
          marker: n.marker ? { enabled: n.marker.enabled, yOffsetM: n.marker.yOffsetM } : null,
        }
      })
      if (s) {
        last = s
        const prev = trace[trace.length - 1]
        if (!prev || prev.tick !== s.tick || prev.cellId !== s.cellId || prev.waypointIndex !== s.waypointIndex || prev.state !== s.state) {
          trace.push({ tMs: Date.now() - tPoll, ...s })
        }
        if (s.state === 'arrived') break
      }
      await qPage.waitForTimeout(100)
    }
    const final = await qPage.evaluate(() => window.__openworld.npc())
    samples.query.trace = trace
    samples.query.final = final ? {
      tick: final.tick, state: final.state, routeId: final.routeId, cellId: final.cellId, s: final.s, waypointIndex: final.waypointIndex, targetWaypointIndex: final.targetWaypointIndex,
      traveledM: final.traveledM, remainingM: final.remainingM, distanceToTargetM: final.distanceToTargetM, position: final.position, marker: final.marker,
      telemetry: final.telemetry, events: final.events, loopTicks: final.loopTicks, apiTicks: final.apiTicks,
    } : null
    samples.query.elapsedMs = Date.now() - tPoll

    check('query.arrivedViaLoop', !!final && final.state === 'arrived' && final.tick === DEFAULTS.streetTicks30 && final.loopTicks === DEFAULTS.streetTicks30 && final.apiTicks === 0,
      final ? JSON.stringify({ state: final.state, tick: final.tick, loopTicks: final.loopTicks, apiTicks: final.apiTicks, elapsedMs: samples.query.elapsedMs }) : 'null final snapshot')

    const seq = []
    for (const r of trace) if (seq[seq.length - 1] !== r.cellId) seq.push(r.cellId)
    const ticksOk = trace.length > 5 && trace.every((r, i) => i === 0 || r.tick >= trace[i - 1].tick)
    const sOk = trace.every((r, i) => i === 0 || r.s >= trace[i - 1].s - 1e-9)
    check('query.cellTrace', seq.join(',') === streetCells.join(',') && ticksOk && sOk && trace.every((r) => r.loopTicks === r.tick && r.apiTicks === 0),
      'observed cell order [' + seq.join(' → ') + '] over ' + trace.length + ' samples, tick monotonic=' + ticksOk + ', s nondecreasing=' + sOk)
    check('query.markerEverySample', trace.length > 0 && trace.every((r) => r.markerOk === true),
      trace.length + ' sampled snapshots: marker.x/z == position, marker.y == position.y + 0.9; yOffset=' + (trace.find((r) => r.marker)?.marker?.yOffsetM))

    if (final) {
      const ev = final.events
      const types = eventTypes(ev)
      check('query.eventSequence', types.join(',') === 'cell,portal,cell,portal,arrived', JSON.stringify(types))
      const portals = eventsOf(ev, 'portal')
      const cells = eventsOf(ev, 'cell')
      const p0 = portals[0] || {}; const p1 = portals[1] || {}
      check('query.portalBoundaries', portals.length === 2 && p0.tick === DEFAULTS.streetPortalTicks30[0] && p1.tick === DEFAULTS.streetPortalTicks30[1] &&
        p0.waypointIndex === 80 && p0.fromNodeId === 241 && p0.toNodeId === 244 && p0.fromCellId === 'street-a' && p0.toCellId === 'street-b' &&
        p1.waypointIndex === 193 && p1.fromNodeId === 580 && p1.toNodeId === 583 && p1.fromCellId === 'street-b' && p1.toCellId === 'street-c' &&
        cells.length === 2 && cells[0].tick === p0.tick && cells[1].tick === p1.tick && cells[0].toCellId === 'street-b' && cells[1].toCellId === 'street-c',
        JSON.stringify(portals.map((p) => ({ tick: p.tick, wp: p.waypointIndex, from: p.fromNodeId + '→' + p.toNodeId, cells: p.fromCellId + '→' + p.toCellId }))))
      const tm = final.telemetry
      check('query.telemetryClean', tm.portalsCrossed === 2 && tm.cellTransitions === 2 && tm.routeTransitions === 0 && tm.fallEvents === 0 && tm.stuck === false && tm.stuckEvents === 0 &&
        tm.ungroundedTicks === 0 && tm.offPathTicks === 0 && tm.groundedTicks === DEFAULTS.streetTicks30 && tm.maxOffPathM === 0 && tm.maxVerticalErrorM === 0 &&
        tm.expectedTicks === DEFAULTS.streetTicks30 && tm.arrivedAtTick === DEFAULTS.streetTicks30 && tm.planKind === 'route',
        JSON.stringify({ portals: tm.portalsCrossed, cellTransitions: tm.cellTransitions, fall: tm.fallEvents, stuck: tm.stuck, grounded: tm.groundedTicks + '/' + tm.tick, maxOffPathM: tm.maxOffPathM, arrivedAtTick: tm.arrivedAtTick }))
      check('query.finalAtEnd', final.routeId === 'street' && final.cellId === 'street-c' && final.waypointIndex === 243 && final.targetWaypointIndex === 243 &&
        approx(final.traveledM, DEFAULTS.streetDistanceM, 1e-9) && final.remainingM === 0 && approx(final.s, 1896.6, 0.01) &&
        closePoint(final.position, DEFAULTS.streetEnd, 1e-3) && (final.plan && closePoint(final.position, final.plan.endPoint, 1e-9)),
        JSON.stringify({ cell: final.cellId, wp: final.waypointIndex, s: round(final.s, 2), position: final.position }))
      check('query.markerFinal', markerSynced(final), JSON.stringify(final.marker))
    }
    const qErr = await qPage.evaluate(() => window.__openworld.errors())
    samples.query.apiErrors = qErr
    check('query.errors', qErr.length === 0 && consoleErrors.length === 0 && pageErrors.length === 0,
      'api=' + qErr.length + ' console=' + consoleErrors.length + ' page=' + pageErrors.length)
  }
  await qPage.close()

  // =========================================================================
  // B. Debug API deterministic stepping (no query opt-in): exact boundaries at
  //    default 2 m/s, then the cross-route seam path; then loop resume.
  // =========================================================================
  const aPage = await context.newPage()
  wirePage(aPage, 'api')
  const beforeApiConsole = consoleErrors.length
  const beforeApiPage = pageErrors.length
  await aPage.goto(BASE + '/?zone=street&quality=standard&b4npcapi=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const aReady = await waitReady(aPage)
  check('api.ready', aReady, 'app ready without ?npc=')

  const off = aReady ? await aPage.evaluate(() => ({ npc: window.__openworld.npc(), apiKeys: Object.keys(window.__openworld).filter((k) => k.startsWith('npc')) })) : { npc: null, apiKeys: [] }
  check('api.offByDefault', off.npc === null, 'npc() = ' + JSON.stringify(off.npc) + '; api keys ' + off.apiKeys.join(','))
  check('api.surface', ['npc', 'npcStart', 'npcStep', 'npcPause', 'npcResume', 'npcStop'].every((k) => off.apiKeys.includes(k)), off.apiKeys.join(','))

  let det = null
  if (aReady) {
    det = await aPage.evaluate(async () => {
      const o = window.__openworld
      const pick = (i) => i === null ? null : {
        enabled: i.enabled, autoStep: i.autoStep, active: i.active, state: i.state, tick: i.tick, routeId: i.routeId, cellId: i.cellId, s: i.s,
        waypointIndex: i.waypointIndex, targetWaypointIndex: i.targetWaypointIndex, traveledM: i.traveledM, remainingM: i.remainingM,
        distanceToTargetM: i.distanceToTargetM, position: i.position, marker: i.marker, plan: i.plan, telemetry: i.telemetry,
        events: i.events, lastTickEvents: i.lastTickEvents, lastTick: i.lastTick, loopTicks: i.loopTicks, apiTicks: i.apiTicks, source: i.source, speedMps: i.speedMps,
      }
      o.npcPause()
      const a0 = await o.npcStart({ routeId: 'street' })
      const a1 = o.npcStep(2403)
      const a2 = o.npcStep(1)
      const a3 = o.npcStep(3379)
      const a4 = o.npcStep(1179)
      const a5 = o.npcStop()
      const b0 = await o.npcStart({ kind: 'across', from: { routeId: 'street', s: 1660 }, to: { routeId: 'full', s: 1750 } })
      const b1 = o.npcStep(2223)
      const b2 = o.npcStep(581)
      const b3 = o.npcStop()
      o.npcResume()
      return { a0: pick(a0), a1: pick(a1), a2: pick(a2), a3: pick(a3), a4: pick(a4), a5: pick(a5), b0: pick(b0), b1: pick(b1), b2: pick(b2), b3: pick(b3) }
    })
  }

  if (det) {
    const { a0, a1, a2, a3, a4, a5, b0, b1, b2, b3 } = det
    samples.deterministic = { a0: { tick: a0.tick, state: a0.state, plan: a0.plan, autoStep: a0.autoStep, source: a0.source, marker: a0.marker }, a1: { tick: a1.tick, cellId: a1.cellId, waypointIndex: a1.waypointIndex, targetWaypointIndex: a1.targetWaypointIndex, apiTicks: a1.apiTicks, loopTicks: a1.loopTicks }, a2: { tick: a2.tick, cellId: a2.cellId, waypointIndex: a2.waypointIndex, lastTickEvents: a2.lastTickEvents, marker: a2.marker, position: a2.position }, a3: { tick: a3.tick, cellId: a3.cellId, waypointIndex: a3.waypointIndex, lastTickEvents: a3.lastTickEvents }, a4: { tick: a4.tick, state: a4.state, cellId: a4.cellId, waypointIndex: a4.waypointIndex, targetWaypointIndex: a4.targetWaypointIndex, traveledM: a4.traveledM, remainingM: a4.remainingM, position: a4.position, marker: a4.marker, telemetry: a4.telemetry, events: a4.events, lastTickEvents: a4.lastTickEvents, loopTicks: a4.loopTicks, apiTicks: a4.apiTicks }, a5: { active: a5.active, state: a5.state, marker: a5.marker } }
    samples.across = { b0: { plan: b0.plan, marker: b0.marker, state: b0.state, tick: b0.tick }, b1: { tick: b1.tick, cellId: b1.cellId, state: b1.state, lastTickEvents: b1.lastTickEvents }, b2: { tick: b2.tick, state: b2.state, routeId: b2.routeId, cellId: b2.cellId, waypointIndex: b2.waypointIndex, targetWaypointIndex: b2.targetWaypointIndex, position: b2.position, telemetry: b2.telemetry, events: b2.events, lastTickEvents: b2.lastTickEvents }, b3: { active: b3.active, state: b3.state, marker: b3.marker } }

    check('api.startAtTick0', a0.state === 'walking' && a0.tick === 0 && a0.loopTicks === 0 && a0.apiTicks === 0 && a0.autoStep === false && a0.source === 'api' &&
      a0.plan.pathKind === 'route' && a0.plan.waypointCount === DEFAULTS.streetWaypoints && a0.plan.expectedTicks === DEFAULTS.streetTicks2 &&
      approx(a0.plan.totalDistanceM, DEFAULTS.streetDistanceM, 1e-9) && a0.plan.cellIds.join(',') === streetCells.join(',') && a0.speedMps === 2 &&
      closePoint(a0.position, DEFAULTS.streetStart, 1e-3),
      JSON.stringify({ tick: a0.tick, state: a0.state, waypoints: a0.plan.waypointCount, expectedTicks: a0.plan.expectedTicks, autoStep: a0.autoStep, start: a0.position }))
    check('api.markerSyncedAfterStart', markerSynced(a0), JSON.stringify(a0.marker))

    check('api.beforeFirstPortal', a1.tick === 2403 && a1.state === 'walking' && a1.cellId === 'street-a' && a1.waypointIndex === 79 && a1.targetWaypointIndex === 80 && a1.apiTicks === 2403 && a1.loopTicks === 0,
      JSON.stringify({ tick: a1.tick, cellId: a1.cellId, wp: a1.waypointIndex, target: a1.targetWaypointIndex, apiTicks: a1.apiTicks, loopTicks: a1.loopTicks }))
    const a2ev = a2.lastTickEvents || []
    const a2portal = eventsOf(a2ev, 'portal')[0] || {}
    check('api.portal1AtTick2404', a2.tick === 2404 && a2.cellId === 'street-b' && a2.waypointIndex === 80 && a2.targetWaypointIndex === 81 &&
      eventTypes(a2ev).join(',') === 'cell,portal' && a2portal.tick === 2404 && a2portal.waypointIndex === 80 && a2portal.fromNodeId === 241 && a2portal.toNodeId === 244 &&
      a2portal.fromCellId === 'street-a' && a2portal.toCellId === 'street-b' && a2portal.routeId === 'street', JSON.stringify({ tick: a2.tick, cellId: a2.cellId, last: a2ev }))
    check('api.markerSyncedAtBoundary', markerSynced(a2), JSON.stringify(a2.marker))

    const a3ev = a3.lastTickEvents || []
    const a3portal = eventsOf(a3ev, 'portal')[0] || {}
    check('api.portal2AtTick5783', a3.tick === 5783 && a3.cellId === 'street-c' && a3.waypointIndex === 193 &&
      eventTypes(a3ev).join(',') === 'cell,portal' && a3portal.tick === 5783 && a3portal.fromNodeId === 580 && a3portal.toNodeId === 583 && a3portal.fromCellId === 'street-b' && a3portal.toCellId === 'street-c',
      JSON.stringify({ tick: a3.tick, cellId: a3.cellId, last: a3ev }))

    const a4tm = a4.telemetry
    const a4types = eventTypes(a4.events)
    check('api.arrivedAt6962', a4.state === 'arrived' && a4.tick === 6962 && a4.cellId === 'street-c' && a4.routeId === 'street' && a4.waypointIndex === 243 && a4.targetWaypointIndex === 243 &&
      approx(a4.traveledM, DEFAULTS.streetDistanceM, 1e-9) && a4.remainingM === 0 && closePoint(a4.position, DEFAULTS.streetEnd, 1e-3) &&
      a4.apiTicks === 6962 && a4.loopTicks === 0 && a4types.join(',') === 'cell,portal,cell,portal,arrived' &&
      a4.events[4].tick === 6962 && eventTypes(a4.lastTickEvents).join(',') === 'arrived',
      JSON.stringify({ tick: a4.tick, state: a4.state, cellId: a4.cellId, wp: a4.waypointIndex, pos: a4.position, apiTicks: a4.apiTicks, loopTicks: a4.loopTicks }))
    check('api.telemetryClean', a4tm.portalsCrossed === 2 && a4tm.cellTransitions === 2 && a4tm.routeTransitions === 0 && a4tm.fallEvents === 0 && a4tm.stuck === false && a4tm.stuckEvents === 0 &&
      a4tm.ungroundedTicks === 0 && a4tm.offPathTicks === 0 && a4tm.groundedTicks === 6962 && a4tm.maxOffPathM === 0 && a4tm.maxVerticalErrorM === 0 &&
      a4tm.arrivedAtTick === 6962 && a4tm.expectedTicks === 6962 && a4tm.planKind === 'route' && a4tm.maxWaypointDropM === 0,
      JSON.stringify({ portals: a4tm.portalsCrossed, cellTransitions: a4tm.cellTransitions, fall: a4tm.fallEvents, stuck: a4tm.stuck, grounded: a4tm.groundedTicks, avgSpeed: round(a4tm.averageSpeedMps, 4), arrivedAtTick: a4tm.arrivedAtTick }))
    check('api.markerFinalAtEnd', markerSynced(a4), JSON.stringify(a4.marker))
    check('api.stopClears', a5.active === false && a5.state === null && a5.marker && a5.marker.enabled === false, JSON.stringify({ active: a5.active, state: a5.state, markerEnabled: a5.marker?.enabled }))

    const bp = b0.plan
    check('api.acrossPlanFromNavWorld', bp.pathKind === 'cross-route' && bp.routeIds.join(',') === 'street,full' && bp.cellIds.join(',') === 'street-a,full-008' &&
      bp.waypointCount === DEFAULTS.acrossWaypoints && approx(bp.totalDistanceM, DEFAULTS.acrossDistanceM, 1e-9) && approx(bp.pathCost, DEFAULTS.acrossCostM, 1e-9) &&
      bp.expectedTicks === DEFAULTS.acrossTicks && bp.routeTransitions === 1 && bp.cellTransitions === 1 && bp.portalCount === 0,
      JSON.stringify({ pathKind: bp.pathKind, routeIds: bp.routeIds, cellIds: bp.cellIds, waypoints: bp.waypointCount, totalM: round(bp.totalDistanceM, 3), costM: round(bp.pathCost, 3), expectedTicks: bp.expectedTicks, routes: bp.routeTransitions }))
    const b1ev = b1.lastTickEvents || []
    check('api.acrossArrivedAt1965', b1.tick === 1965 && b1.cellId === 'full-008' && b1.state === 'arrived' && eventTypes(b1ev).join(',') === 'arrived',
      JSON.stringify({ tick: b1.tick, cellId: b1.cellId, last: b1ev }))

    const b2ev = b2.events || []
    const routeEv = eventsOf(b2ev, 'route')[0] || {}
    const b2types = eventTypes(b2ev)
    check('api.acrossSeamAt1935', b2.state === 'arrived' && b2.tick === 1965 && b2.routeId === 'full' && b2.cellId === 'full-008' && b2.waypointIndex === 66 && b2.targetWaypointIndex === 66 &&
      b2types.join(',') === 'cell,route,arrived' && eventTypes(b2.lastTickEvents).join(',') === 'arrived' &&
      routeEv.tick === 1935 && routeEv.waypointIndex === 65 && routeEv.fromRouteId === 'street' && routeEv.toRouteId === 'full' &&
      routeEv.fromNodeId === 214 && routeEv.toNodeId === 5173 && routeEv.fromCellId === 'street-a' && routeEv.toCellId === 'full-008' &&
      approx(routeEv.distanceM, 0.40555394215810353, 1e-9),
      JSON.stringify({ tick: b2.tick, state: b2.state, routeId: b2.routeId, cellId: b2.cellId, routeEvent: routeEv }))
    check('api.acrossTelemetry', b2.telemetry.portalsCrossed === 0 && b2.telemetry.cellTransitions === 1 && b2.telemetry.routeTransitions === 1 && b2.telemetry.fallEvents === 0 && b2.telemetry.stuck === false && b2.telemetry.groundedTicks === 1965,
      JSON.stringify({ portals: b2.telemetry.portalsCrossed, cellTransitions: b2.telemetry.cellTransitions, routeTransitions: b2.telemetry.routeTransitions, fall: b2.telemetry.fallEvents, stuck: b2.telemetry.stuck }))
    check('api.stopAfterAcross', b3.active === false && b3.state === null && b3.marker && b3.marker.enabled === false, JSON.stringify({ active: b3.active, state: b3.state }))
  }

  // Loop resume: npcResume() + npcStart() -> the real fixedTick loop advances again.
  if (aReady) {
    const started = await aPage.evaluate(() => window.__openworld.npcStart({ routeId: 'street' }))
    await aPage.waitForTimeout(500)
    const resumed = await aPage.evaluate(() => window.__openworld.npc())
    samples.loopResume = resumed ? { tick: resumed.tick, state: resumed.state, loopTicks: resumed.loopTicks, apiTicks: resumed.apiTicks, autoStep: resumed.autoStep, cellId: resumed.cellId } : null
    check('api.loopResumesAfterResume', !!resumed && resumed.autoStep === true && resumed.tick > 0 && resumed.tick === resumed.loopTicks && resumed.apiTicks === 0,
      resumed ? JSON.stringify(samples.loopResume) : 'null')
    await aPage.evaluate(() => window.__openworld.npcStop())
  }
  const aErr = aReady ? await aPage.evaluate(() => window.__openworld.errors()) : []
  check('api.errors', aErr.length === 0 && consoleErrors.length === beforeApiConsole && pageErrors.length === beforeApiPage,
    'api=' + aErr.length + ' console=' + (consoleErrors.length - beforeApiConsole) + ' page=' + (pageErrors.length - beforeApiPage))
  await aPage.close()
} catch (e) {
  check('e2e.exception', false, String(e && e.stack ? e.stack : e).slice(0, 1200))
} finally {
  await browser.close()
}

const failed = checks.filter((c) => !c.ok)
const report = {
  schemaVersion: 'b4-npc-e2e-1',
  generatedAt: new Date().toISOString(),
  startedAt,
  elapsedMs: Date.now() - t0,
  baseUrl: BASE,
  scriptSha256,
  binding: {
    worldContentHash,
    worldV2Sha256,
    appTsSha256: fileSha('src/game/app.ts'),
    npcRuntimeSha256: fileSha('src/game/npcRuntime.ts'),
    npcWalkerSha256: fileSha('src/game/npcWalker.ts'),
  },
  config: { queryUrl: '?zone=street&quality=standard&npc=street&npcSpeed=30', defaults: DEFAULTS, streetCells, worldContentHash },
  summary: { ok: failed.length === 0, pass: checks.length - failed.length, total: checks.length },
  checks,
  samples,
  consoleErrors,
  pageErrors,
  note: 'Real-browser NPC runtime e2e: ?npc=street&npcSpeed=30 runs NpcWalker on a NavWorld.findPathBetweenS path driven by the app fixed-tick loop (465 ticks, street-a -> street-b via portal tick 161 -> street-c via portal tick 386 -> arrived); debug API npcStart/npcStep reproduces exact 2 m/s boundaries (2404, 5783, 6962) and a cross-route seam path (street -> full, route event tick 2804). Marker = minimal non-colliding sphere at position.y+0.9; state is window.__openworld.npc().',
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nB4 NPC E2E: ' + (report.summary.ok ? 'PASS' : 'FAIL') + ' (' + report.summary.pass + '/' + report.summary.total + ') -> ' + OUT)
process.exitCode = report.summary.ok ? 0 : 1
