/**
 * Panorama P1 runtime unit tests (task-94): AttractionRegistry (world.v3 read + hash
 * checks) and the pure TourDirector state machine (walk / guided / orbit / overview).
 * Run with: node --experimental-strip-types --test tests/unit/panoramaRuntime.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { buildAttractionRegistry, loadAttractionRegistry, orderedAttractionViews, AttractionRegistry } from '../../src/attractions/attractionRegistry.ts'
import {
  TourDirector, viewPose, cameraPose, applyOrbit, lerpCameraPose,
  DEFAULT_TOUR_TRANSITION_MS, DEFAULT_ORBIT_YAW_LIMIT_DEG,
} from '../../src/attractions/tourDirector.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const worldV3 = JSON.parse(readFileSync(resolve(root, 'public/data/world.v3.json'), 'utf8'))
const clone = (v) => structuredClone(v)

function makeClock(start = 0) {
  const clock = { t: start }
  clock.now = () => clock.t
  return clock
}

const registry = await buildAttractionRegistry(worldV3)
const DAIMIAO_ARRIVAL = registry.view('daimiao', 'arrival')
const DAIMIAO_HERO = registry.view('daimiao', 'hero')
const BATCH1_IDS = ['daizongfang', 'guandimiao', 'yitianmen', 'hongmengong']
const BATCH2_IDS = ['wanxianlou', 'doumugong', 'jingshiyu', 'hutian', 'huimaling', 'zhongtianmen', 'kuaihuosanli', 'yunbuqiao', 'wudafusong', 'wangrensong', 'chaoyangdong', 'duisongshan', 'shibapan', 'shengxianfang', 'nantianmen', 'tianjie', 'bixiaci', 'tangmoya', 'wuyueduzun', 'yuhuangding', 'riguanfeng']
const VISITABLE_IDS = worldV3.attractions.map((a) => a.stationId)
const BATCH1 = Object.fromEntries(BATCH1_IDS.map((id) => [id, worldV3.attractions.find((a) => a.stationId === id)]))
const BATCH2 = Object.fromEntries(BATCH2_IDS.map((id) => [id, worldV3.attractions.find((a) => a.stationId === id)]))

test('registry reads world.v3: 26 attractions, all 26 visitable (batch1 + batch2 merged)', () => {
  assert.equal(registry.size, 26)
  assert.deepEqual(registry.ids(), worldV3.attractions.map((a) => a.stationId))
  for (const id of VISITABLE_IDS) assert.equal(registry.visitable(id), true, id + ' is visitable')
  assert.equal(VISITABLE_IDS.length, 26)
  const s = registry.summary('daimiao')
  assert.equal(s.viewIds[0], 'arrival')
  assert.equal(s.viewIds[1], 'hero')
  assert.equal(s.lod0, 'ready')
  assert.equal(s.lod1, 'ready')
  // daimiao LOD triangles are pinned to the staged manifest (the P1 LOD/HLOD pass may lower lod0).
  assert.equal(s.lod0Triangles, worldV3.attractions[0].lods.lod0.triangles)
  assert.equal(s.lod1Triangles, worldV3.attractions[0].lods.lod1.triangles)
  assert.equal(s.order, 1)
  assert.equal(s.area, '山麓')
  const ov = registry.overview()
  assert.equal(ov.total, 26)
  assert.equal(ov.visitable, 26)
  assert.equal(ov.lod0Ready, 26)
  assert.equal(ov.lod1Ready, 26)
  assert.equal(ov.collisionReady, 26)
  assert.equal(ov.hlodReady, worldV3.attractions.filter((a) => a.lods.hlod.state === 'ready').length)
  assert.equal(ov.byStatus['contract-only'] ?? 0, 0)
  // task-103 HLOD batch: all 26 attractions complete (hlod added for the 25 remaining stations).
  assert.equal(ov.hlodReady, 26)
  assert.equal(ov.byStatus.ready, 26)
  assert.equal(ov.byStatus.partial ?? 0, 0)
  assert.equal(ov.views, 52)
  // P1 batch1 + batch2: every non-daimiao station carries arrival+hero and its curated tour views.
  for (const id of [...BATCH1_IDS, ...BATCH2_IDS]) {
    const a = worldV3.attractions.find((x) => x.stationId === id)
    assert.deepEqual(a.views.map((v) => v.id), ['arrival', 'hero'], id + ' contract views')
    assert.equal(a.lods.lod0.state, 'ready'); assert.equal(a.lods.lod1.state, 'ready')
    assert.equal(a.collision.state, 'ready')
    assert.ok(a.bounds && a.bounds.min && a.bounds.max)
    const ids = registry.tourViewIds(id)
    assert.equal(new Set(ids).size, ids.length, id + ' tour view ids unique')
    const expectedIds = ['arrival', 'hero', ...(a.tourExtraViewIds ?? [])].filter((x, i, arr) => arr.indexOf(x) === i)
    assert.deepEqual(ids, expectedIds, id + ' tour view ids = arrival,hero + deduped tourExtraViewIds')
    assert.ok(ids.length >= 2, id + ' has at least arrival+hero, got ' + ids.length)
    assert.equal(ids.length, expectedIds.length, id + ' tour view count')
  }
})

test('registry view helpers: ordered arrival -> hero, unknown ids fail cleanly', () => {
  assert.deepEqual(registry.viewIds('daimiao'), ['arrival', 'hero'])
  assert.deepEqual(orderedAttractionViews(registry.require('daimiao')).map((v) => v.id), ['arrival', 'hero'])
  // Guided tour also offers curated old-site (anchor-transformed) front cameras.
  assert.deepEqual(registry.tourViewIds('daimiao'), ['arrival', 'hero', 'tiankuang', 'tiankuang_3q', 'zhengyangmen'])
  assert.deepEqual(registry.tourViews('daimiao').find((v) => v.id === 'tiankuang').position, [7.3, 166.5, -14.03])
  assert.equal(registry.view('daimiao', 'nope'), null)
  assert.equal(registry.get('nope'), null)
  assert.throws(() => registry.require('nope'), /unknown station/)
  const summaries = registry.summaries()
  assert.equal(summaries.length, 26)
  assert.deepEqual(summaries.map((s) => s.order), Array.from({ length: 26 }, (_, i) => i + 1))
  assert.equal(summaries.filter((s) => s.visitable).map((s) => s.id).join(','), VISITABLE_IDS.join(','))
  // P1 batch1 curated legacy tours: arrival (curated) + hero + tourExtraViewIds, no duplicate ids.
  assert.deepEqual(registry.tourViewIds('daizongfang'), ['arrival', 'hero', 'detail', 'north'])
  assert.deepEqual(registry.tourViewIds('guandimiao'), ['arrival', 'hero', 'gate', 'detail', 'courtyard'])
  assert.deepEqual(registry.tourViewIds('yitianmen'), ['arrival', 'hero', 'tianjie', 'aerial'])
  assert.deepEqual(registry.tourViewIds('hongmengong'), ['arrival', 'hero', 'detail', 'archways', 'aerial', 'interior'])
  // P1 batch2 curated tours (21 stations): a few pinned + counts for all.
  assert.deepEqual(registry.tourViewIds('wanxianlou'), ['arrival', 'hero', 'detail', 'north'])
  assert.deepEqual(registry.tourViewIds('shibapan'), ['arrival', 'hero', 'slow18', 'longmen', 'tight18', 'overview', 'lookback', 'nantianmen'])
  assert.deepEqual(registry.tourViewIds('shengxianfang'), ['arrival', 'hero', 'detail_plaque', 'detail_roof', 'tianmen_yunti'])
  assert.deepEqual(registry.tourViewIds('duisongshan'), ['arrival', 'hero', 'inscriptions', 'overlook'])
  assert.deepEqual(registry.tourViewIds('bixiaci'), ['arrival', 'hero', 'shanmen', 'hall', 'courtyard'])
  assert.equal(registry.tourViewIds('shibapan').length, 8)
  for (const id of BATCH2_IDS) { const ids2 = registry.tourViewIds(id); assert.equal(new Set(ids2).size, ids2.length, id + ' tour view ids unique'); assert.ok(ids2.length >= 2, id + ' tour views') }
  // batch1 arrival is a curated legacy camera (the station-derived eye was blocked at these 4 sites)
  assert.deepEqual(registry.view('daizongfang', 'arrival').position, [14.21, 176, -603.76])
})

test('registry verifies contentHash + attractionsHash; tampered manifests are rejected', async () => {
  assert.ok((await buildAttractionRegistry(clone(worldV3))) instanceof AttractionRegistry) // valid clone resolves
  const badHash = clone(worldV3)
  badHash.attractionsHash = '0'.repeat(16)
  await assert.rejects(() => buildAttractionRegistry(badHash), /attractionsHash mismatch/)
  const badContent = clone(worldV3)
  badContent.contentHash = '0'.repeat(16)
  await assert.rejects(() => buildAttractionRegistry(badContent), /contentHash mismatch/)
  const badSchema = clone(worldV3)
  badSchema.schemaVersion = 'world.v2'
  await assert.rejects(() => buildAttractionRegistry(badSchema), /world.v3/)
  const dupe = clone(worldV3)
  dupe.attractions[1].stationId = 'daimiao'
  dupe.attractions[1].id = 'daimiao'
  await assert.rejects(() => buildAttractionRegistry(dupe, { verifyHashes: false }), /duplicate stationId/)
  assert.ok(registry instanceof AttractionRegistry)
})

test('loadAttractionRegistry uses an injectable fetch (no DOM / no network in tests)', async () => {
  const fakeFetch = async (url) => ({ ok: url.endsWith('world.v3.json'), status: 200, json: async () => clone(worldV3) })
  const r = await loadAttractionRegistry('./data/world.v3.json', { fetchImpl: fakeFetch, expectedCount: 26 })
  assert.equal(r.size, 26)
  await assert.rejects(() => loadAttractionRegistry('./nope.json', { fetchImpl: fakeFetch }), /HTTP 200|HTTP 404|HTTP/)
  await assert.rejects(() => buildAttractionRegistry(worldV3, { expectedCount: 27 }), /expected 27 attractions/)
})

test('viewPose: arrival/hero become world camera poses with fovDeg converted to radians', () => {
  const a = viewPose(DAIMIAO_ARRIVAL)
  assert.deepEqual(a.position, { x: 26.56, y: 155.65, z: -4.3 })
  assert.deepEqual(a.target, { x: -10.13, y: 165, z: -80.16 })
  assert.ok(Math.abs(a.fovDeg - 55) < 1e-9)
  assert.ok(Math.abs(a.fov - (55 * Math.PI) / 180) < 1e-9)
  assert.ok(a.position.y > 154 && a.target.y > a.position.y) // eyes above ground, looking up towards the hall
  const h = viewPose(DAIMIAO_HERO)
  assert.ok(Math.abs(h.fovDeg - 21.7) < 1e-9)
  assert.ok(h.position.z > 300) // hero is the south-axis panorama outside the wall
  // Round-trip: a pose built from the arrival camera yields the same yaw/pitch.
  const back = cameraPose(a.position, a.target, a.fov)
  assert.ok(Math.abs(back.yaw - a.yaw) < 1e-9)
  assert.ok(Math.abs(back.pitch - a.pitch) < 1e-9)
  const mid = lerpCameraPose(a, h, 0.5)
  assert.ok(mid.position.x > a.position.x && mid.position.x < h.position.x)
  assert.ok(mid.fov > h.fov && mid.fov < a.fov)
})

test('guide transition: walk camera -> arrival -> hero -> arrival -> hero; emits poses on a fake clock', () => {
  const clock = makeClock(1000)
  const tour = new TourDirector(registry, { now: clock.now, transitionMs: 700 })
  assert.equal(tour.mode, 'walk')
  assert.equal(tour.pose(), null)
  tour.setExternalCamera(cameraPose({ x: 26.56, y: 155.62, z: -4.3 }, { x: 0, y: 155, z: 20 }, 1.18))

  let s = tour.enterStation('daimiao')
  assert.equal(s.mode, 'guided')
  assert.equal(s.stationId, 'daimiao')
  assert.equal(s.viewId, 'arrival')
  assert.deepEqual(s.viewIds, ['arrival', 'hero', 'tiankuang', 'tiankuang_3q', 'zhengyangmen'])
  assert.equal(s.transition.active, true)
  assert.equal(s.transition.toViewId, 'arrival')
  const early = tour.pose()
  assert.ok(early && early.position.x === 26.56) // transition starts at the player eye
  clock.t += 350
  const half = tour.pose()
  assert.ok(half && half.position.y > 155.62 && half.position.y < 155.65) // mid transition
  clock.t += 400
  s = tour.snapshot()
  assert.equal(s.transition.active, false)
  assert.deepEqual(s.camera.position, viewPose(DAIMIAO_ARRIVAL).position)
  assert.deepEqual(s.camera.target, viewPose(DAIMIAO_ARRIVAL).target)
  assert.ok(Math.abs(s.camera.fov - viewPose(DAIMIAO_ARRIVAL).fov) < 1e-9)

  s = tour.setView('hero')
  assert.equal(s.viewId, 'hero')
  assert.equal(s.viewIndex, 1)
  assert.equal(s.transition.active, true)
  clock.t += 700
  s = tour.snapshot()
  assert.equal(s.transition.active, false)
  assert.deepEqual(s.camera.position, viewPose(DAIMIAO_HERO).position)

  s = tour.prevView()
  assert.equal(s.viewId, 'arrival')
  clock.t += 700
  s = tour.nextView()
  assert.equal(s.viewId, 'hero')
  clock.t += 700
  for (const id of ['tiankuang', 'tiankuang_3q', 'zhengyangmen']) {
    s = tour.nextView()
    assert.equal(s.viewId, id)
    clock.t += 700
  }
  s = tour.nextView() // wraps
  assert.equal(s.viewId, 'arrival')
  assert.equal(tour.snapshot().viewIndex, 0)

  s = tour.startTour()
  assert.equal(s.mode, 'guided')
  assert.equal(s.viewId, 'arrival')
})

test('setMode overview releases the camera; closeOverview restores the previous guided view', () => {
  const clock = makeClock(0)
  const tour = new TourDirector(registry, { now: clock.now, transitionMs: 0 })
  tour.enterStation('daimiao')
  assert.equal(tour.snapshot().mode, 'guided')

  let s = tour.setMode('overview')
  assert.equal(s.mode, 'overview')
  assert.equal(s.overviewOpen, true)
  assert.equal(s.camera, null)
  assert.equal(s.stationId, 'daimiao') // keeps the active station context
  tour.setExternalCamera(cameraPose({ x: 26.56, y: 155.62, z: -4.3 }, { x: 0, y: 155, z: 20 }, 1.18))
  s = tour.closeOverview()
  assert.equal(s.mode, 'guided')
  assert.equal(s.viewId, 'arrival')
  assert.ok(s.camera)
  assert.deepEqual(s.camera.position, viewPose(DAIMIAO_ARRIVAL).position)

  s = tour.setMode('overview')
  assert.equal(s.mode, 'overview')
  s = tour.leave()
  assert.equal(s.mode, 'walk')
  assert.equal(s.stationId, null)
  assert.equal(s.camera, null)
  assert.equal(s.overviewOpen, false)
  assert.equal(s.station, null)
})

test('orbit mode: bounded yaw/pitch around the view eye, camera position fixed, guided restores base', () => {
  const clock = makeClock(0)
  const tour = new TourDirector(registry, { now: clock.now, transitionMs: 0 })
  tour.enterStation('daimiao')
  const arrival = viewPose(DAIMIAO_ARRIVAL)
  let s = tour.setMode('orbit')
  assert.equal(s.mode, 'orbit')
  assert.ok(s.orbit)
  assert.equal(s.orbit.yawDeg, 0)
  assert.deepEqual(s.camera.position, arrival.position)
  s = tour.orbitBy(30, 10)
  assert.equal(s.orbit.yawDeg, 30)
  assert.equal(s.orbit.pitchDeg, 10)
  assert.ok(s.camera.yaw > arrival.yaw)
  assert.deepEqual(s.camera.position, arrival.position) // look-around only: eye stays fixed
  s = tour.orbitBy(9999, -9999)
  assert.equal(s.orbit.yawDeg, DEFAULT_ORBIT_YAW_LIMIT_DEG)
  assert.equal(s.orbit.pitchDeg, s.orbit.pitchMinDeg)
  s = tour.setOrbit(-20, 5)
  assert.equal(s.orbit.yawDeg, -20)
  assert.equal(s.orbit.pitchDeg, 5)
  const o = applyOrbit(arrival, { yawDeg: 10, pitchDeg: 2, yawLimitDeg: 110, pitchMinDeg: -28, pitchMaxDeg: 34 })
  assert.deepEqual(o.position, arrival.position)
  assert.ok(Math.abs(Math.hypot(o.target.x - o.position.x, o.target.y - o.position.y, o.target.z - o.position.z) - Math.hypot(arrival.target.x - arrival.position.x, arrival.target.y - arrival.position.y, arrival.target.z - arrival.position.z)) < 1e-9)

  s = tour.setMode('guided')
  assert.equal(s.mode, 'guided')
  assert.equal(s.orbit, null)
  assert.deepEqual(s.camera.position, arrival.position)
  assert.deepEqual(s.camera.target, arrival.target)
  // orbitBy on a guided station switches to orbit automatically
  s = tour.orbitBy(15, 0)
  assert.equal(s.mode, 'orbit')
  assert.equal(s.orbit.yawDeg, 15)
})

test('P1 batch2: the 21 remaining stations are enterable and their curated tour views cycle', () => {
  const tour = new TourDirector(registry, { now: () => 0, transitionMs: 0 })
  for (const id of BATCH2_IDS) {
    const b = tour.enterStation(id)
    assert.equal(b.mode, 'guided'); assert.equal(b.viewId, 'arrival'); assert.equal(b.stationId, id)
    assert.deepEqual(b.viewIds, registry.tourViewIds(id))
    assert.equal(b.viewIds[0], 'arrival'); assert.equal(b.viewIds[1], 'hero')
    for (const vid of b.viewIds.slice(1)) {
      const vs = tour.setView(vid)
      assert.equal(vs.viewId, vid)
      assert.ok(vs.camera, id + '/' + vid + ' snapshot.camera')
      assert.deepEqual(vs.camera.position, viewPose(registry.tourViews(id).find((v) => v.id === vid)).position)
    }
    assert.equal(tour.nextView().viewId, 'arrival') // wraps back to arrival
  }
})
test('unavailable attractions / bad view ids / no-station calls throw clear errors', async () => {
  const tour = new TourDirector(registry, { now: () => 0, transitionMs: 0 })
  assert.throws(() => tour.setView('arrival'), /setView needs an active station/)
  assert.throws(() => tour.setMode('guided'), /needs an active station/)
  assert.throws(() => tour.enterStation('ghost'), /unknown station/)
  tour.enterStation('daimiao')
  assert.throws(() => tour.setView('nope'), /unknown view/)
  assert.throws(() => tour.setMode('bogus'), /unknown mode/)
  // No contract-only stations remain: a synthetic registry with views=[] must still be rejected.
  const stripped = clone(worldV3)
  const wl = stripped.attractions.find((a) => a.stationId === 'wanxianlou')
  wl.views = []; wl.tourExtraViewIds = []; wl.legacyViews = []
  const bareTour = new TourDirector(await buildAttractionRegistry(stripped, { verifyHashes: false }), { now: () => 0, transitionMs: 0 })
  assert.throws(() => bareTour.enterStation('wanxianlou'), /attraction-not-visitable: wanxianlou/)
})

test('P1 batch1: the 4 new stations are enterable and their curated tour views cycle', () => {
  const tour = new TourDirector(registry, { now: () => 0, transitionMs: 0 })
  for (const id of BATCH1_IDS) {
    const b = tour.enterStation(id)
    assert.equal(b.mode, 'guided'); assert.equal(b.viewId, 'arrival'); assert.equal(b.stationId, id)
    assert.deepEqual(b.viewIds, registry.tourViewIds(id))
    assert.ok(b.viewIds.length >= 4, id + ' tour views ' + b.viewIds.join(','))
    for (const vid of b.viewIds.slice(1)) {
      const vs = tour.setView(vid)
      assert.equal(vs.viewId, vid)
      // P1 batch1: legacy tour views must also resolve to a camera pose (currentView uses tourViews).
      assert.ok(vs.camera, id + '/' + vid + ' snapshot.camera')
      assert.deepEqual(vs.camera.position, viewPose(registry.tourViews(id).find((v) => v.id === vid)).position)
    }
    assert.equal(tour.nextView().viewId, 'arrival') // wraps back to arrival
  }
})

test('tour snapshot carries all 26 stations + the active station summary', () => {
  const clock = makeClock(0)
  const tour = new TourDirector(registry, { now: clock.now })
  tour.setExternalCamera(cameraPose({ x: 26.56, y: 155.62, z: -4.3 }, { x: 0, y: 155, z: 20 }, 1.18))
  const s = tour.enterStation('daimiao')
  clock.t += 1000
  const settled = tour.snapshot()
  assert.equal(s.stations.length, 26)
  assert.equal(s.stations.filter((x) => x.visitable).length, 26)
  assert.equal(s.station.id, 'daimiao')
  assert.equal(s.station.viewCount, 2)
  assert.deepEqual(s.views.map((v) => v.id), ['arrival', 'hero', 'tiankuang', 'tiankuang_3q', 'zhengyangmen'])
  assert.equal(s.views.find((v) => v.active)?.id, 'arrival')
  assert.equal(settled.camera.fovDeg, 55)
  assert.equal(s.transition.active, true)
  assert.equal(s.transition.durationMs, DEFAULT_TOUR_TRANSITION_MS)
  assert.equal(settled.transition.active, false)
  assert.equal(s.photoActive, false)
  tour.setPhotoActive(true)
  assert.equal(tour.snapshot().photoActive, true)
})
