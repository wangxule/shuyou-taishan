/**
 * audioAutoGuide.test.mjs — task-112 pure proximity auto-guide controller tests.
 *
 * Covers: trigger table built from the guide (26 station anchors + 28 POIs),
 * enter/exit hysteresis, re-entry, cooldown, priority queue + queue cap,
 * dropping entries the player has walked away from, enable/disable reset and
 * start-failure rollback. The AudioExperience integration is tested in
 * panoramaAudio.test.mjs (fake AudioContext).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  AUTO_GUIDE_DEFAULTS,
  AutoGuideController,
  autoGuideOptionsFrom,
  buildAutoGuideTriggers,
} from '../../src/audio/autoGuide.ts'
import { DEFAULT_SETTINGS, applySettingsPatch, sanitizeSettings } from '../../src/core/settings.ts'
import { settingsControlPatch } from '../../src/ui/settingsPanel.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'))
const GUIDE = readJson('public/audio/guide.json')
const ROUTE = readJson('world-src/route-stations.json')

function tr(id, x, z, radiusM = 10, priority = 0, kind = 'station', stationId = null) {
  return { id, kind, name: id, title: id, x, z, radiusM, stationId, priority }
}

test('autoGuide: trigger table = 26 station anchors + 28 POI triggers (x/z finite, unique ids)', () => {
  const triggers = buildAutoGuideTriggers(GUIDE)
  assert.equal(triggers.length, 54)
  assert.equal(new Set(triggers.map((t) => t.id)).size, 54)
  const stations = triggers.filter((t) => t.kind === 'station')
  const pois = triggers.filter((t) => t.kind === 'poi')
  assert.equal(stations.length, 26)
  assert.equal(pois.length, 28)
  const byId = new Map(ROUTE.stations.map((s) => [s.id, s]))
  for (const t of stations) {
    const rs = byId.get(t.id)
    assert.ok(rs, 'route station ' + t.id)
    assert.equal(t.x, rs.x)
    assert.equal(t.z, rs.z)
    assert.equal(t.priority, 0)
    assert.equal(t.stationId, t.id)
    assert.ok(t.radiusM > 0 && t.radiusM <= 60)
  }
  const kinds = new Set(GUIDE.pois.map((p) => p.kind))
  for (const k of ['建筑', '碑刻', '古树', '泉瀑', '山石', '门坊', '观景']) assert.ok(kinds.has(k), 'POI kind ' + k)
  const stationIds = new Set(GUIDE.stations.map((s) => s.id))
  for (const t of pois) {
    assert.equal(t.priority, 1)
    assert.ok(Number.isFinite(t.x) && Number.isFinite(t.z), t.id + ' x/z')
    assert.ok(t.radiusM > 0, t.id + ' radius')
    assert.ok(stationIds.has(t.stationId), t.id + ' stationId')
    assert.ok(t.title.length > t.name.length, t.id + ' descriptive title')
  }
  assert.deepEqual(autoGuideOptionsFrom(GUIDE), { hysteresisM: 12, queueMax: 4, cooldownMs: 15000 })
  assert.deepEqual(autoGuideOptionsFrom(null), { ...AUTO_GUIDE_DEFAULTS })
  assert.deepEqual(autoGuideOptionsFrom({ autoGuide: { hysteresisM: -5, queueMax: 999, cooldownMs: -1 } }),
    { hysteresisM: 0, queueMax: 12, cooldownMs: 0 })
  // entries without finite x/z are skipped, never throw
  assert.deepEqual(buildAutoGuideTriggers({ stations: [{ id: 'x', name: 'x', title: 'x' }], faq: [] }), [])
  assert.deepEqual(buildAutoGuideTriggers(null), [])
})

test('autoGuide: enter at radius, leave only beyond radius+hysteresis, re-enter triggers again', () => {
  const c = new AutoGuideController([tr('a', 0, 0, 10)], { hysteresisM: 5, cooldownMs: 0 })
  let o = c.observe(0, 0, 0)
  assert.deepEqual(o.entered.map((t) => t.id), ['a'])
  assert.deepEqual(o.exited, [])
  assert.deepEqual(c.queue, ['a'])
  assert.equal(c.takeNext(0).id, 'a')
  assert.equal(c.playingId, 'a')
  assert.equal(c.takeNext(0), null, 'no overlapping narration while one is playing')
  c.onFinished('a')
  assert.equal(c.playingId, null)

  // 14 m: outside the enter radius, still inside the exit radius → stays inside
  o = c.observe(14, 0, 100)
  assert.deepEqual(o.entered, [])
  assert.deepEqual(o.exited, [])
  assert.equal(c.isInside('a'), true)
  // 15.01 m: leaves
  o = c.observe(15.01, 0, 200)
  assert.deepEqual(o.exited, ['a'])
  assert.equal(c.isInside('a'), false)
  // come back → enters again and plays
  o = c.observe(2, 0, 300)
  assert.deepEqual(o.entered.map((t) => t.id), ['a'])
  assert.equal(c.takeNext(300).id, 'a')
})

test('autoGuide: per-trigger cooldown blocks spam, then a later re-entry plays again', () => {
  const c = new AutoGuideController([tr('a', 0, 0, 10)], { hysteresisM: 5, cooldownMs: 15000 })
  c.observe(0, 0, 0)
  assert.equal(c.takeNext(0).id, 'a')
  c.onFinished('a')
  c.observe(20, 0, 100) // leave
  let o = c.observe(0, 0, 200) // re-enter while cooling down: entered event, but not queued
  assert.deepEqual(o.entered.map((t) => t.id), ['a'])
  assert.deepEqual(c.queue, [])
  assert.equal(c.takeNext(200), null)
  c.observe(20, 0, 1000)
  o = c.observe(0, 0, 16000) // after cooldown
  assert.deepEqual(o.entered.map((t) => t.id), ['a'])
  assert.equal(c.takeNext(16000).id, 'a')
})

test('autoGuide: queue prefers stations over POIs, then nearer; queueMax keeps the best', () => {
  // At the Wudafusong anchor both the station (priority 0) and its pine POI (priority 1) are in range.
  const triggers = buildAutoGuideTriggers(GUIDE)
  const ws = triggers.find((t) => t.id === 'wudafusong')
  const c = new AutoGuideController(triggers, autoGuideOptionsFrom(GUIDE))
  const o = c.observe(ws.x, ws.z, 0)
  const entered = o.entered.map((t) => t.id)
  assert.ok(entered.includes('wudafusong'), 'station entered: ' + entered.join(','))
  assert.ok(entered.includes('poi.wudafusong.gusong'), 'POI entered: ' + entered.join(','))
  assert.equal(c.queue[0], 'wudafusong', 'station goes first: ' + c.queue.join(','))
  assert.ok(c.queue.indexOf('poi.wudafusong.gusong') > 0)
  assert.equal(c.takeNext(0).id, 'wudafusong')
  c.onFinished('wudafusong')
  assert.equal(c.takeNext(0).id, 'poi.wudafusong.gusong', 'queued POI still inside → plays next')

  // custom queue: two stations + one POI, queueMax=2 → only the two stations are kept
  const custom = new AutoGuideController([
    tr('poi.p', 0, 0, 10, 1, 'poi'), tr('s1', 1, 0, 10, 0), tr('s2', 2, 0, 10, 0),
  ], { queueMax: 2, hysteresisM: 5, cooldownMs: 0 })
  custom.observe(0, 0, 0)
  assert.deepEqual(custom.queue, ['s1', 's2'])
})

test('autoGuide: queued triggers the player walked away from are dropped (not played late)', () => {
  const c = new AutoGuideController([tr('a', 0, 0, 10), tr('b', 1, 0, 10)], { hysteresisM: 5, cooldownMs: 0 })
  c.observe(0, 0, 0)
  assert.deepEqual(c.queue, ['a', 'b'])
  assert.equal(c.takeNext(0).id, 'a')
  const o = c.observe(100, 100, 10) // both left while a was playing
  assert.deepEqual(o.exited.sort(), ['a', 'b'])
  c.onFinished('a')
  assert.equal(c.takeNext(10), null, 'b must not play after leaving its zone')
  assert.deepEqual(c.queue, [])
  // re-enter b only → it may play again
  c.observe(1, 0, 20)
  assert.equal(c.takeNext(20).id, 'b')
})

test('autoGuide: disable clears queue/inside; re-enable rediscovers the zone; start-failure rolls back', () => {
  const c = new AutoGuideController([tr('a', 0, 0, 10)], { hysteresisM: 5, cooldownMs: 5000 })
  c.observe(0, 0, 0)
  assert.equal(c.takeNext(0).id, 'a')
  c.setEnabled(false)
  assert.equal(c.isInside('a'), false)
  assert.deepEqual(c.queue, [])
  assert.deepEqual(c.observe(0, 0, 10).entered, [])
  assert.equal(c.takeNext(10), null)
  c.setEnabled(true)
  assert.deepEqual(c.observe(0, 0, 20).entered.map((t) => t.id), ['a'], 'rediscovers entered zone after enabling')
  assert.equal(c.takeNext(20).id, 'a')

  // start failure rolls back playing + cooldown so a later re-entry retries
  const d = new AutoGuideController([tr('a', 0, 0, 10)], { hysteresisM: 5, cooldownMs: 60000 })
  d.observe(0, 0, 0)
  assert.equal(d.takeNext(0).id, 'a')
  d.onStartFailed('a')
  assert.equal(d.playingId, null)
  d.observe(100, 0, 10)
  d.observe(0, 0, 20)
  assert.equal(d.takeNext(20).id, 'a', 'failure deleted cooldown → re-entry retries immediately')

  // reset wipes everything
  d.reset()
  assert.equal(d.playingId, null)
  assert.deepEqual(d.queue, [])
  assert.deepEqual(d.insideIds, [])
})

test('autoGuide: real guide anchors trigger the expected entries at a few landmarks', () => {
  const triggers = buildAutoGuideTriggers(GUIDE)
  const ws = triggers.find((t) => t.id === 'wudafusong')
  const daimiao = triggers.find((t) => t.id === 'daimiao')
  const tk = triggers.find((t) => t.id === 'poi.daimiao.tiankuangdian')
  const c = new AutoGuideController(triggers, autoGuideOptionsFrom(GUIDE))
  c.observe(daimiao.x, daimiao.z, 0)
  assert.ok(c.queue.includes('daimiao'))
  assert.equal(c.takeNext(0).id, 'daimiao')
  c.onFinished('daimiao')
  // Tiankuangdian POI is ~84 m from the station anchor → only the POI is in range there.
  c.reset()
  const entered = c.observe(tk.x, tk.z, 100).entered.map((t) => t.id)
  assert.deepEqual(entered, ['poi.daimiao.tiankuangdian'])
  assert.equal(c.takeNext(100).id, 'poi.daimiao.tiankuangdian')
  // Wudafusong is the dense case: station + pine POI both enter in the same frame.
  c.reset()
  c.observe(ws.x, ws.z, 200)
  assert.equal(c.queue[0], 'wudafusong')
  assert.ok(c.queue.includes('poi.wudafusong.gusong'))
})

test('settings: audio-v2 autoGuide/guideSubtitles defaults, sanitize and control patches', () => {
  assert.equal(DEFAULT_SETTINGS.autoGuide, true)
  assert.equal(DEFAULT_SETTINGS.guideSubtitles, true)
  assert.equal(sanitizeSettings({}).autoGuide, true)
  assert.equal(sanitizeSettings({}).guideSubtitles, true)
  assert.equal(sanitizeSettings({ autoGuide: false }).autoGuide, false)
  assert.equal(sanitizeSettings({ guideSubtitles: false }).guideSubtitles, false)
  assert.equal(sanitizeSettings({ autoGuide: 'false' }).autoGuide, true, 'only strict false disables')
  assert.equal(sanitizeSettings({ guideSubtitles: 0 }).guideSubtitles, true)
  assert.deepEqual(settingsControlPatch('settings-autoguide', false), { autoGuide: false })
  assert.deepEqual(settingsControlPatch('settings-autoguide', true), { autoGuide: true })
  assert.deepEqual(settingsControlPatch('settings-guidesubtitles', false), { guideSubtitles: false })
  const off = applySettingsPatch(DEFAULT_SETTINGS, { autoGuide: false })
  assert.equal(off.autoGuide, false)
  assert.equal(off.guideSubtitles, true, 'other field preserved')
  assert.equal(applySettingsPatch(off, { guideSubtitles: false }).guideSubtitles, false)
})
