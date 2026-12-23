/**
 * W24 (task-142) unit tests — pure s-window site stream policy + LOD tier selection.
 * Run: node --experimental-strip-types --test tests/unit/siteStream.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  decideSiteStream, pickSiteLod, siteStreamDecisionSummary,
  SITE_STREAM_DEFAULTS, SITE_LOD1_FACTOR,
} from '../../src/attractions/siteStream.ts'

const STATIONS = [
  { stationId: 'daimiao', s: 0 },
  { stationId: 'daizongfang', s: 694 },
  { stationId: 'guandimiao', s: 1677 },
  { stationId: 'yitianmen', s: 1897 },
  { stationId: 'hongmengong', s: 1902 },
  { stationId: 'wanxianlou', s: 2299 },
  { stationId: 'zhongtianmen', s: 6019 },
  { stationId: 'nantianmen', s: 8523 },
  { stationId: 'riguanfeng', s: 9887 },
]

test('s-window: at 岱庙 (s=0) only daimiao is desired; 岱宗坊 enters before its s', () => {
  let d = decideSiteStream(STATIONS, [], 0)
  assert.deepEqual(d.desired, ['daimiao'])
  assert.deepEqual(d.missing, ['daimiao'])
  assert.deepEqual(d.unload, [])
  assert.equal(d.distances.daizongfang, 694)

  // at 430 (s=694-264) is still just outside the 260 m load window
  d = decideSiteStream(STATIONS, ['daimiao'], 430)
  assert.equal(d.desired.includes('daizongfang'), false)
  // at 440 daizongfang = 254 m ahead -> preload starts; daimiao (440) is outside unload 420 -> drop
  d = decideSiteStream(STATIONS, ['daimiao'], 440)
  assert.deepEqual(d.desired, ['daizongfang'])
  assert.deepEqual(d.missing, ['daizongfang'])
  assert.deepEqual(d.unload, ['daimiao'])
})

test('hysteresis: loaded site stays inside unloadWindow, is dropped outside it', () => {
  let d = decideSiteStream(STATIONS, ['daizongfang'], 430) // 264 m behind: > load 260, < unload 420
  assert.deepEqual(d.desired, ['daizongfang'])
  assert.deepEqual(d.unload, [])
  d = decideSiteStream(STATIONS, ['daizongfang'], 270) // 424 m behind: > unload 420
  assert.deepEqual(d.desired, [])
  assert.deepEqual(d.unload, ['daizongfang'])
})

test('dense cluster near 1900: adjacent stations co-reside; nearest-first order; cap applies', () => {
  const d = decideSiteStream(STATIONS, [], 1902)
  assert.deepEqual([...d.desired].sort(), ['guandimiao', 'hongmengong', 'yitianmen'])
  assert.equal(d.desired[0], 'hongmengong') // 0 m
  assert.equal(d.desired[1], 'yitianmen')   // 5 m
  assert.equal(d.desired[2], 'guandimiao')  // 225 m
  const capped = decideSiteStream(STATIONS, [], 1902, [], { maxResident: 2 })
  assert.deepEqual(capped.desired, ['hongmengong', 'yitianmen'])
  assert.equal(capped.missing.length, 2)
})

test('pinned (active tour station) is always desired and never unloaded', () => {
  const d = decideSiteStream(STATIONS, ['daimiao', 'daizongfang'], 6019, ['daimiao'])
  assert.ok(d.desired.includes('daimiao'))
  assert.equal(d.unload.includes('daimiao'), false)
  assert.ok(d.desired.includes('zhongtianmen'))
  assert.deepEqual(d.unload, ['daizongfang'])
  assert.deepEqual(d.pinned, ['daimiao'])
})

test('decision partitions: desired = keep + missing; unload = loaded - keep; keep ⊆ loaded', () => {
  const d = decideSiteStream(STATIONS, ['daimiao', 'daizongfang', 'zhongtianmen'], 6100)
  for (const id of d.missing) assert.equal(d.loaded.includes(id), false)
  for (const id of d.keep) assert.ok(d.loaded.includes(id) || d.pinned.includes(id))
  assert.deepEqual([...d.keep, ...d.missing].sort(), [...d.desired].sort())
  assert.deepEqual([...d.keep, ...d.unload].sort(), d.loaded)
})

test('defaults are sane: load 260 / unload 420 / max 4', () => {
  assert.equal(SITE_STREAM_DEFAULTS.loadWindowS, 260)
  assert.equal(SITE_STREAM_DEFAULTS.unloadWindowS, 420)
  assert.equal(SITE_STREAM_DEFAULTS.maxResident, 4)
})

test('pickSiteLod: three tiers by camera distance with hysteresis at both borders', () => {
  // lod0 inside 60; lod1 60..120; hlod beyond 120 (60 * factor 2)
  assert.equal(SITE_LOD1_FACTOR, 2)
  assert.equal(pickSiteLod(10, 60), 'lod0')
  assert.equal(pickSiteLod(60, 60), 'lod0')
  assert.equal(pickSiteLod(61, 60), 'lod1')
  assert.equal(pickSiteLod(120, 60), 'lod1')
  assert.equal(pickSiteLod(121, 60), 'hlod')
  assert.equal(pickSiteLod(5000, 60), 'hlod')
  // hysteresis: previous lod0 at 62 still lod0; previous hlod at 122 still hlod
  assert.equal(pickSiteLod(62, 60, ['lod0', 'lod1', 'hlod'], 'lod0', 4), 'lod0')
  assert.equal(pickSiteLod(118, 60, ['lod0', 'lod1', 'hlod'], 'hlod', 4), 'hlod')
  // per-station override: daimiao threshold 400 -> lod1 up to 800, hlod beyond
  assert.equal(pickSiteLod(390, 400), 'lod0')
  assert.equal(pickSiteLod(500, 400), 'lod1')
  assert.equal(pickSiteLod(900, 400), 'hlod')
  // fallback when a tier failed / missing: coarser first, then finer
  assert.equal(pickSiteLod(10, 60, ['lod0', 'hlod']), 'lod0')
  assert.equal(pickSiteLod(80, 60, ['lod0', 'hlod']), 'hlod')
  assert.equal(pickSiteLod(500, 60, ['lod0', 'lod1']), 'lod1')
  assert.equal(pickSiteLod(10, 60, []), null)
})

test('decision summary helper (for app debug/e2e)', () => {
  const d = decideSiteStream(STATIONS, ['daimiao'], 700)
  const sum = siteStreamDecisionSummary(d)
  assert.equal(sum.desiredCount, d.desired.length)
  assert.equal(sum.missingCount, d.missing.length)
  assert.equal(sum.unloadCount, d.unload.length)
  assert.equal(sum.currentS, 700)
  assert.deepEqual(sum.desired, d.desired)
})
