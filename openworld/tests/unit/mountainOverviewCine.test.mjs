/**
 * W34 (task-151) 泰山全景飞览 unit tests — pure timeline / camera model + playback.
 * Run: node --experimental-strip-types --test tests/unit/mountainOverviewCine.test.mjs
 *
 * W34b (user feedback 2026-12-21 13:42): keep the ORIGINAL close-up hero focus views (route pose,
 * 70 m before the station, looking at the world.v3 hero lookAt), but travel between focus beats as
 * STRAIGHT HORIZONTAL CHORDS (with a baked vertical clearance bump) instead of following the winding
 * route — no more hairpin turns, and no far-away sightseeing flight.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MOUNTAIN_OVERVIEW_CINE, buildMountainOverviewCine, overviewCinePoseAt, overviewCinePhaseAt,
  overviewCineStationIndexAt, overviewCineRoutePointAt, overviewCineAltitudeAt, nearestRouteArcS,
  MountainOverviewCinePlayback, OVERVIEW_CINE_STATION_COUNT, OVERVIEW_CINE_HERO_IDS,
  OVERVIEW_CINE_TIMING, OVERVIEW_CINE_SOUTH_POSE, OVERVIEW_CINE_TAGLINES, OVERVIEW_CINE_TRAVEL_LIFT_M,
} from '../../src/attractions/mountainOverviewCine.ts'
import { MAP_STATIONS, MAP_FULL_ROUTE_S_MAX } from '../../src/ui/mapData.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WORLD3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const ENTRY = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/entry-vista.json'), 'utf8'))
const ROUTE_PTS = ENTRY.routeLine.points

/** Same hero-view lookAt focus targets the app builds from world.v3 (daimiao keeps the route-anchor target). */
const FOCUS_TARGETS = {}
for (const a of WORLD3.attractions) {
  if (a.stationId === 'daimiao') continue
  const hero = (a.views || []).find((v) => v.id === 'hero' || v.role === 'hero') ?? a.views?.[0]
  if (hero?.lookAt) FOCUS_TARGETS[a.stationId] = hero.lookAt
}
const PLAN = buildMountainOverviewCine({ focusTargets: FOCUS_TARGETS })

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const nearRoute = (x, z) => { let d = Infinity; for (const p of ROUTE_PTS) { const q = Math.hypot(p[0] - x, p[2] - z); if (q < d) d = q } return d }

test('plan: 26 beats in canonical order, 26/26 coverage, contiguous windows, chord-transit stats', () => {
  assert.equal(OVERVIEW_CINE_STATION_COUNT, 26)
  assert.equal(PLAN.stationCount, 26)
  assert.equal(PLAN.beats.length, 26)
  assert.equal(PLAN.coverageCount, 26)
  assert.deepEqual(PLAN.stationIds, MAP_STATIONS.map((s) => s.id))
  assert.deepEqual(PLAN.beats.map((b) => b.order), MAP_STATIONS.map((s) => s.order))
  assert.ok(PLAN.totalMs > 60000 && PLAN.totalMs < 100000, 'watchable flyover length: ' + PLAN.totalMs)
  assert.equal(PLAN.introMs, OVERVIEW_CINE_TIMING.introMs)
  assert.equal(PLAN.outroMs, OVERVIEW_CINE_TIMING.outroMs)
  assert.equal(PLAN.beats[0].windowStartMs, 0, 'the intro previews station 1 (岱庙)')
  assert.equal(PLAN.beats[25].windowEndMs, PLAN.totalMs)
  for (let i = 0; i < PLAN.beats.length; i++) {
    const b = PLAN.beats[i]
    assert.ok(b.focusEndMs > b.focusStartMs, 'non-empty focus ' + b.id)
    assert.ok(b.windowEndMs > b.windowStartMs, 'non-empty current-station window ' + b.id)
    assert.ok(b.midMs > b.focusStartMs && b.midMs < b.focusEndMs, 'mid inside focus ' + b.id)
    assert.ok(b.focusEndS > b.focusStartS, 'non-empty focus s ' + b.id)
    assert.ok(b.lookAt.length === 3 && b.lookAt.every(Number.isFinite), 'finite focus target ' + b.id)
    assert.equal(b.tagline.length > 3, true, 'tagline ' + b.id)
    assert.ok(Number.isFinite(b.sLook) && b.sLook >= 0, 'sLook ' + b.id)
    assert.ok(Number.isFinite(b.travelLiftM) && b.travelLiftM >= 0, 'travelLiftM ' + b.id)
    if (i === 25) assert.equal(b.travelLiftM, 0)
    if (i + 1 < PLAN.beats.length) {
      assert.equal(b.windowEndMs, PLAN.beats[i + 1].windowStartMs, 'windows tile without gaps ' + b.id)
      assert.equal(b.travelEndS, PLAN.beats[i + 1].focusStartS, 'travel lands on next focus start ' + b.id)
      assert.ok(b.focusEndMs <= PLAN.beats[i + 1].focusStartMs, 'focus does not overlap next ' + b.id)
      assert.ok(b.sLook <= PLAN.beats[i + 1].sLook + 1, 'sLook sequence non-decreasing ' + b.id)
      assert.ok(PLAN.beats[i + 1].focusStartS >= b.focusEndS - 1e-6, 'focus windows never go backwards ' + b.id)
    }
  }
  // transit: straight horizontal chords between close-up focus poses — shorter than the route they replace
  assert.equal(PLAN.transit.mode, 'straight-chord')
  assert.ok(PLAN.transit.chordTotalM > 7000 && PLAN.transit.chordTotalM < PLAN.transit.routeTotalM, 'chord total ' + PLAN.transit.chordTotalM)
  assert.ok(PLAN.transit.cutM > 1000, 'the chords cut >1 km of switchbacks: ' + PLAN.transit.cutM)
  assert.equal(PLAN.transit.liftApplied, PLAN.beats.filter((b) => b.travelLiftM > 0).length)
  assert.ok(PLAN.transit.liftApplied >= 1 && PLAN.transit.liftApplied <= 8, 'a few ridge-crossing chords get a lift')
  assert.equal(OVERVIEW_CINE_TRAVEL_LIFT_M.length, 25)
})

test('26/26 station coverage: every focus beat is a close-up of its station, timeline visits all 26 in order', () => {
  const seen = []
  let prev = -1
  for (let t = 0; t <= PLAN.totalMs; t += 50) {
    const i = overviewCineStationIndexAt(PLAN, t)
    assert.ok(i >= prev, 'station index never goes backwards')
    prev = i
    if (seen[seen.length - 1] !== i) seen.push(i)
  }
  assert.deepEqual(seen, Array.from({ length: 26 }, (_, i) => i), 'all 26 stations in canonical order')
  let minD = Infinity, maxD = 0
  for (const b of PLAN.beats) {
    const p = overviewCinePoseAt(PLAN, b.midMs)
    assert.equal(p.stationIndex, b.index, 'mid-beat station index ' + b.id)
    assert.equal(p.stationId, b.id)
    assert.equal(p.stationName, b.name)
    assert.equal(p.phase, 'focus', 'mid beat is a focus beat ' + b.id)
    assert.deepEqual(p.lookAt, b.lookAt, 'focus looks at the authored target ' + b.id)
    assert.ok(p.stationDistanceM > 20 && p.stationDistanceM < 95, 'CLOSE-UP focus distance: ' + b.id + ' ' + p.stationDistanceM.toFixed(1))
    minD = Math.min(minD, p.stationDistanceM)
    maxD = Math.max(maxD, p.stationDistanceM)
    assert.equal(overviewCinePhaseAt(PLAN, b.focusStartMs).index, b.index)
    assert.equal(overviewCineStationIndexAt(PLAN, b.windowEndMs - 1), b.index)
  }
  assert.ok(minD > 40 && maxD < 95, 'focus distances stay in the original close-up band: ' + minD.toFixed(1) + '–' + maxD.toFixed(1))
  assert.equal(overviewCinePoseAt(PLAN, 0).stationIndex, 0, 'intro previews 岱庙')
  assert.equal(overviewCinePoseAt(PLAN, PLAN.totalMs).stationIndex, 25)
})

test('close-up focus poses are the ORIGINAL route poses (70 m before sLook, altitude envelope, lateral sway)', () => {
  for (const b of PLAN.beats) {
    const p = overviewCinePoseAt(PLAN, b.midMs)
    assert.ok(Math.abs(p.s - (b.focusStartS + b.focusEndS) / 2) < 12, 'focus mid follows route s ' + b.id)
    assert.ok(p.altitudeM > 150, 'focus altitude sane ' + b.id)
    const rd = nearRoute(p.position[0], p.position[2])
    assert.ok(rd < (b.id === 'daimiao' ? 70 : 25), 'focus pose is on/near the route corridor ' + b.id + ': ' + rd.toFixed(1)) // daimiao focus starts 70 m south of s=0 (extrapolated)
    assert.ok(p.altitudeM >= overviewCineAltitudeAt(p.s) - 1e-6, 'focus altitude = envelope ' + b.id)
  }
  // the start and end of the focus window sit on the route pose (s-based), the mini-crawl is only ~24 m
  for (const b of PLAN.beats) assert.ok(b.focusEndS - b.focusStartS <= OVERVIEW_CINE_TIMING.focusCrawlM + 1e-6, 'focus crawl bounded ' + b.id)
  assert.ok(PLAN.beats[0].focusStartS === -OVERVIEW_CINE_TIMING.focusBackM, 'daimiao focus starts 70 m before s=0')
})

test('straight-chord transit: travel is a horizontal straight line between focus poses (no route-following turns)', () => {
  let maxOffChord = 0
  let maxRouteDist = 0
  let cutLegs = 0
  for (let i = 0; i < 25; i++) {
    const b = PLAN.beats[i]
    const nx = PLAN.beats[i + 1]
    const A = overviewCinePoseAt(PLAN, b.focusEndMs).position
    const B = overviewCinePoseAt(PLAN, nx.focusStartMs).position
    const ax = B[0] - A[0], az = B[2] - A[2]
    const chordH = Math.hypot(ax, az)
    const routeLeg = nx.focusStartS - b.focusEndS
    assert.ok(chordH <= routeLeg + 1e-6, 'chord never longer than route ' + i)
    if (routeLeg - chordH > 100) cutLegs++
    for (let k = 1; k < 20; k++) {
      const tt = k / 20
      const t = b.focusEndMs + (nx.focusStartMs - b.focusEndMs) * tt
      const p = overviewCinePoseAt(PLAN, t)
      assert.equal(p.phase, 'travel', 'sample is in travel ' + i)
      const tproj = ((p.position[0] - A[0]) * ax + (p.position[2] - A[2]) * az) / (ax * ax + az * az)
      const off = Math.hypot(A[0] + tproj * ax - p.position[0], A[2] + tproj * az - p.position[2])
      if (off > maxOffChord) maxOffChord = off
      const rd = nearRoute(p.position[0], p.position[2])
      if (rd > maxRouteDist) maxRouteDist = rd
    }
  }
  assert.ok(maxOffChord < 1e-6, 'travel xz is a straight chord (off-chord ' + maxOffChord + ' m)')
  assert.ok(cutLegs >= 3, 'several chords cut >100 m of switchbacks: ' + cutLegs)
  assert.ok(maxRouteDist > 80, 'a chord leaves the winding route corridor (>80 m from route): ' + maxRouteDist.toFixed(0) + ' m')
  // the biggest cut is 经石峪→壶天阁 (~500 m of switchbacks replaced by a 1.24 km chord)
  assert.ok(PLAN.transit.cutM > 1000)
})

test('travel altitude uses a smooth clearance lift only on ridge-crossing chords; overall low→high (170 → ~1626 m)', () => {
  const start = overviewCinePoseAt(PLAN, 0)
  const end = overviewCinePoseAt(PLAN, PLAN.totalMs)
  assert.equal(start.altitudeM, 170, 'starts low (170 m)')
  assert.ok(end.altitudeM > 1600 && end.altitudeM < 1700, 'ends high: ' + end.altitudeM.toFixed(0))
  assert.ok(end.position[2] < -6800 && start.position[2] > 300, 'south → north')
  // no deep altitude dips: running max only ever drops on the 5 lift hops, by < 30 m
  let runMax = -Infinity, maxDip = 0
  for (let t = 0; t <= PLAN.totalMs; t += 16) {
    const a = overviewCinePoseAt(PLAN, t).altitudeM
    if (a < runMax - 0.01) maxDip = Math.max(maxDip, runMax - a)
    runMax = Math.max(runMax, a)
  }
  assert.ok(maxDip < 30, 'no deep altitude dips (max dip ' + maxDip.toFixed(1) + ' m)')
  // the lift only applies during its travel leg, never in focus; it is 0 at both ends of the leg
  for (let i = 0; i < 25; i++) {
    const b = PLAN.beats[i]
    const nx = PLAN.beats[i + 1]
    if (b.travelLiftM === 0) continue
    const tl = (t) => { const a = overviewCinePoseAt(PLAN, b.focusEndMs).position, c = overviewCinePoseAt(PLAN, nx.focusStartMs).position; const p = overviewCinePoseAt(PLAN, t).position; const f = (t - b.focusEndMs) / (nx.focusStartMs - b.focusEndMs); return p[1] - (a[1] + (c[1] - a[1]) * f) }
    assert.ok(Math.abs(tl(b.focusEndMs)) < 1e-6, 'lift 0 at leg start ' + i)
    assert.ok(Math.abs(tl(nx.focusStartMs - 1e-3)) < 0.5, 'lift ~0 at leg end ' + i)
    assert.ok(tl((b.focusEndMs + nx.focusStartMs) / 2) > 1, 'lift raises mid-leg ' + i)
  }
})

test('hero focus targets: world.v3 hero-view lookAt used (25 stations), daimiao anchors on the gate axis', () => {
  assert.equal(Object.keys(FOCUS_TARGETS).length, 25)
  const yuhuang = PLAN.beats.find((b) => b.id === 'yuhuangding')
  assert.deepEqual(yuhuang.lookAt, FOCUS_TARGETS.yuhuangding.map(Number))
  assert.ok(Math.hypot(yuhuang.lookAt[0] - yuhuang.x, yuhuang.lookAt[2] - yuhuang.z) > 30, 'yuhuangding target is the real landmark, not the route anchor')
  assert.ok(Math.abs(yuhuang.sLook - yuhuang.s) > 30, 'focus arc shifted to the nearest route point of the landmark')
  const daimiao = PLAN.beats[0]
  assert.deepEqual(daimiao.lookAt, [26.56, 162, -4.3], 'daimiao keeps the route-anchor look target')
  assert.ok(Math.abs(daimiao.sLook) < 1, 'daimiao sLook = 0')
  for (let i = 1; i < PLAN.beats.length; i++) assert.ok(PLAN.beats[i].sLook >= PLAN.beats[i - 1].sLook - 1, 'sLook monotonic ' + PLAN.beats[i].id)
  assert.equal(MOUNTAIN_OVERVIEW_CINE.coverageCount, 26)
  assert.equal(MOUNTAIN_OVERVIEW_CINE.beats.length, 26)
  assert.equal(MOUNTAIN_OVERVIEW_CINE.transit.mode, 'straight-chord')
})

test('camera path continuity: no teleport-size position jumps and no sharp look snaps (16 ms samples)', () => {
  let prev = overviewCinePoseAt(PLAN, 0)
  let prevAng = null
  let maxStep = 0
  let maxTurn = 0
  for (let t = 16; t <= PLAN.totalMs; t += 16) {
    const p = overviewCinePoseAt(PLAN, t)
    const d = dist3(p.position, prev.position)
    if (d > maxStep) maxStep = d
    const dx = p.lookAt[0] - p.position[0]
    const dy = p.lookAt[1] - p.position[1]
    const dz = p.lookAt[2] - p.position[2]
    const yaw = Math.atan2(dx, dz)
    const pitch = Math.atan2(dy, Math.hypot(dx, dz))
    assert.ok(Math.hypot(dx, dy, dz) > 5, 'look target never coincides with the camera at t=' + t)
    if (prevAng) {
      let dyaw = yaw - prevAng[0]
      while (dyaw > Math.PI) dyaw -= Math.PI * 2
      while (dyaw < -Math.PI) dyaw += Math.PI * 2
      const deg = (Math.max(Math.abs(dyaw), Math.abs(pitch - prevAng[1])) * 180) / Math.PI
      if (deg > maxTurn) maxTurn = deg
    }
    prevAng = [yaw, pitch]
    prev = p
  }
  assert.ok(maxStep < 14, 'max 16ms step ' + maxStep.toFixed(2) + ' m')
  assert.ok(maxTurn < 15, 'max look turn per 16ms ' + maxTurn.toFixed(1) + '° — no hairpin snaps')
})

test('intro & outro: low south opening, high north close; fov 46→52→46', () => {
  const i0 = overviewCinePoseAt(PLAN, 0)
  assert.deepEqual(i0.position, OVERVIEW_CINE_SOUTH_POSE.position)
  assert.deepEqual(i0.lookAt, OVERVIEW_CINE_SOUTH_POSE.lookAt)
  assert.equal(i0.fovDeg, OVERVIEW_CINE_SOUTH_POSE.fovDeg)
  assert.equal(i0.phase, 'intro')
  const introEnd = overviewCinePoseAt(PLAN, PLAN.introMs)
  assert.equal(introEnd.phase, 'focus')
  assert.equal(introEnd.fovDeg, OVERVIEW_CINE_TIMING.fovDeg)
  assert.equal(overviewCinePoseAt(PLAN, PLAN.introMs - 1).phase, 'intro')
  const outro = overviewCinePoseAt(PLAN, PLAN.totalMs)
  assert.equal(outro.phase, 'outro')
  assert.ok(outro.fovDeg < 50, 'outro widens the gaze (fov ' + outro.fovDeg.toFixed(1) + ')')
  assert.ok(outro.lookAt[0] > outro.position[0] + 100, 'final gaze turns east toward the horizon')
  assert.equal(overviewCinePoseAt(PLAN, PLAN.totalMs - 1).phase, 'outro')
  assert.ok(overviewCinePoseAt(PLAN, PLAN.beats[25].focusEndMs - 1).lookAt[0] < outro.lookAt[0])
})

test('playback state machine: start / tick / pause / resume / seek / seekStation / next / prev / rate', () => {
  const pb = new MountainOverviewCinePlayback(PLAN)
  assert.equal(pb.active, false)
  assert.equal(pb.pose(), null)
  assert.equal(pb.snapshot().active, false)
  assert.equal(pb.start({ auto: false, source: 'api', now: 1000 }), true)
  assert.equal(pb.start(), false, 'cannot start twice')
  assert.equal(pb.active, true)
  pb.tick(500, 1500)
  assert.equal(Math.round(pb.tMs), 500)
  assert.equal(pb.pause(), true)
  pb.tick(1000, 2500)
  assert.equal(Math.round(pb.tMs), 500, 'paused clock does not advance')
  assert.equal(pb.snapshot().paused, true)
  assert.equal(pb.resume(), true)
  pb.tick(400, 2900)
  assert.equal(Math.round(pb.tMs), 900)
  assert.equal(pb.seekStation(12), true)
  assert.equal(pb.snapshot().stationIndex, 12)
  assert.equal(pb.nextStation(), true)
  assert.equal(pb.snapshot().stationIndex, 13)
  assert.equal(pb.prevStation(), true)
  assert.equal(pb.snapshot().stationIndex, 12)
  assert.equal(pb.seekStation('yuhuangding'), true)
  assert.equal(pb.snapshot().stationId, 'yuhuangding')
  assert.equal(pb.seekStation('nope'), false)
  assert.equal(pb.seek(PLAN.totalMs - 1), true)
  assert.equal(pb.setRate(8), 8)
  pb.tick(1000, 3000)
  assert.equal(pb.active, false, 'running past totalMs completes the flyover')
  const done = pb.snapshot()
  assert.equal(done.endReason, 'completed')
  assert.equal(done.skipped, false)
  assert.ok(Math.abs(done.tMs - done.totalMs) < 1, 'completes at totalMs (snapshot rounded): ' + done.tMs + ' vs ' + done.totalMs)
  assert.equal(done.endedAt, 3000)
})

test('playback: skip and exit end the cine with their own reason; a fresh start resets state', () => {
  const pb = new MountainOverviewCinePlayback(PLAN)
  assert.equal(pb.skip(), false, 'skip is a no-op while inactive')
  assert.equal(pb.exit(), false)
  pb.start({ source: 'api', now: 10 })
  pb.tick(1000, 20)
  const before = pb.tMs
  assert.equal(pb.skip(30), true)
  assert.equal(pb.active, false)
  assert.equal(pb.snapshot().skipped, true)
  assert.equal(pb.snapshot().endReason, 'skipped')
  assert.equal(pb.snapshot().tMs, before, 'skip keeps the elapsed time for diagnostics')
  pb.start({ source: 'button', now: 40 })
  assert.equal(pb.active, true)
  assert.equal(pb.snapshot().endReason, null)
  assert.equal(pb.snapshot().skipped, false)
  assert.equal(pb.tMs, 0, 'restart resets the clock')
  assert.equal(pb.exit(50), true)
  assert.equal(pb.snapshot().endReason, 'exited')
  assert.equal(pb.snapshot().skipped, false)
})

test('playback: auto completion at exactly totalMs; auto flag + source recorded; rate clamped', () => {
  const pb = new MountainOverviewCinePlayback(PLAN)
  pb.start({ auto: true, source: 'auto', now: 1 })
  assert.equal(pb.snapshot().auto, true)
  assert.equal(pb.snapshot().source, 'auto')
  pb.tick(PLAN.totalMs - 10, 2)
  assert.equal(pb.active, true)
  pb.tick(20, 3)
  assert.equal(pb.active, false)
  assert.equal(pb.snapshot().endReason, 'completed')
  assert.equal(pb.snapshot().endedAt, 3)
  assert.ok(Math.abs(pb.snapshot().tMs - PLAN.totalMs) < 1)
  pb.start()
  assert.equal(pb.setRate(1000), 32)
  assert.equal(pb.setRate(0.01), 0.25)
  assert.equal(pb.setRate(NaN), 1)
})

test('hero ids + taglines + timing sanity; route helpers round-trip; stream arc covers the whole route axis', () => {
  for (const id of OVERVIEW_CINE_HERO_IDS) assert.ok(MAP_STATIONS.some((s) => s.id === id), 'hero id exists ' + id)
  for (const st of MAP_STATIONS) assert.ok((OVERVIEW_CINE_TAGLINES[st.id] ?? '').length > 3, 'tagline for ' + st.id)
  assert.ok(OVERVIEW_CINE_TIMING.introMs > 0 && OVERVIEW_CINE_TIMING.outroMs > 0)
  assert.ok(OVERVIEW_CINE_TIMING.travelMps > 0 && OVERVIEW_CINE_TIMING.focusCrawlM > 0)
  for (const st of MAP_STATIONS) {
    const sLook = nearestRouteArcS([st.x, st.altitudeM + 8, st.z])
    assert.ok(Math.abs(sLook - st.s) < 110, 'anchor sLook near station s for ' + st.id + ': ' + sLook + ' vs ' + st.s)
  }
  const p0 = overviewCineRoutePointAt(0)
  assert.ok(Math.abs(p0[0] - 26.56) < 0.1 && Math.abs(p0[2] + 4.3) < 0.1, 'route starts at the 岱庙 gate axis')
  assert.ok(overviewCineRoutePointAt(-100)[2] > 90, 'negative s extrapolates south of the gate axis')
  assert.ok(overviewCineRoutePointAt(99999)[2] < -6800, 'beyond sMax clamps to the 日观峰 end')
  assert.ok(overviewCineAltitudeAt(0) > overviewCineRoutePointAt(0)[1] + 20, 'altitude envelope clears the route')
  assert.ok(overviewCineAltitudeAt(MAP_FULL_ROUTE_S_MAX) > 1550, 'envelope rises toward the summit')
  // the stream arc (pose.s) is monotonic and covers the whole canonical route axis
  let sPrev = -Infinity
  for (let t = 0; t <= PLAN.totalMs; t += 50) {
    const p = overviewCinePoseAt(PLAN, t)
    assert.ok(p.s >= sPrev - 1e-6, 'stream arc non-decreasing at ' + t)
    sPrev = p.s
  }
  assert.equal(overviewCinePoseAt(PLAN, 0).s, -ENTRY.distances.spawnToStationS0M)
  assert.equal(overviewCinePoseAt(PLAN, PLAN.totalMs).s, MAP_FULL_ROUTE_S_MAX)
  let sMin = Infinity, sMax = -Infinity
  for (let t = 0; t <= PLAN.totalMs; t += 25) { const s = overviewCinePoseAt(PLAN, t).s; sMin = Math.min(sMin, s); sMax = Math.max(sMax, s) }
  for (const b of PLAN.beats) assert.ok(sMin <= b.s + 1 && sMax >= b.s - 1, 'stream arc covers station s ' + b.id)
})
