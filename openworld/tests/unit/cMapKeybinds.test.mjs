/**
 * C route map + keybind remapping unit tests (task-73).
 * Pure: keybind map model, settings integration, 26-station data, map view model & SVG,
 * and a source-level wiring guard (the browser e2e covers the real DOM/keyboard path).
 * Run: node --experimental-strip-types --test tests/unit/cMapKeybinds.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  KEYBIND_ACTIONS, KEYBIND_META, KEYBIND_ACTION_LABELS, DEFAULT_KEYBINDS, FIXED_KEY_CODES,
  keybindRejectReason, isBindableKey, keybindCodeLabel, sanitizeKeybinds, assignKeybind,
  resolveKeybindCode, actionForCode, cloneKeybinds,
} from '../../src/ui/keybindings.ts'
import { MAP_STATIONS, MAP_STATION_COUNT, MAP_FULL_ROUTE_S_MAX, MAP_FULL_ROUTE_NAME } from '../../src/ui/mapData.ts'
import {
  MAP_NEAR_RADIUS_M, MAP_SVG_WIDTH, MAP_SVG_HEIGHT, MAP_SVG_PAD, MAP_ROUTE_PATH_D,
  buildMapModel, buildMapSvgInner, describeStationDelta, mapPointAtS, mapSubPathD, mapSvgPoint,
} from '../../src/ui/mapPanel.ts'
import { DEFAULT_SETTINGS, freshSettings, sanitizeSettings, applySettingsPatch, SettingsService, SETTINGS_STORAGE_KEY } from '../../src/core/settings.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const INPUT_SRC = readFileSync(resolve(ROOT, 'src/game/input.ts'), 'utf8')
const PANEL_SRC = readFileSync(resolve(ROOT, 'src/ui/settingsPanel.ts'), 'utf8')
const MAP_SRC = readFileSync(resolve(ROOT, 'src/ui/mapPanel.ts'), 'utf8')
const STATIONS_JSON = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8'))
const WORLD = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const WORLD3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))

const streetRoute = WORLD.routes.find((r) => r.id === 'street')
const stairsRoute = WORLD.routes.find((r) => r.id === 'stairs')
const fullRoute = WORLD.routes.find((r) => r.id === 'full')

function streetAt(s) {
  return buildMapModel({ routeId: 'street', routeTitle: streetRoute.title, sMin: streetRoute.sMin, sMax: streetRoute.sMax, s, lateral: 0, x: -200.45, y: 229.2, z: -1570.72, yaw: Math.PI, mapKeyCode: 'KeyM' })
}
function stairsAt(s) {
  return buildMapModel({ routeId: 'stairs', routeTitle: stairsRoute.title, sMin: stairsRoute.sMin, sMax: stairsRoute.sMax, s, lateral: 0.4, x: -2259.51, y: 1341, z: -6649.74, yaw: Math.PI / 2, mapKeyCode: 'KeyM' })
}
function fullAt(s) {
  return buildMapModel({ routeId: 'full', routeTitle: fullRoute.title, sMin: fullRoute.sMin, sMax: fullRoute.sMax, s, lateral: 0, x: -200, y: 229, z: -1570, yaw: 0, mapKeyCode: 'KeyN' })
}

// ---------------------------------------------------------------------------
// keybind map model
// ---------------------------------------------------------------------------

test('keybinds: 11 actions with unique, bindable default codes', () => {
  assert.deepEqual([...KEYBIND_ACTIONS], ['map', 'journal', 'interact', 'photo', 'camera', 'tierMode', 'tierPrev', 'tierNext', 'reset', 'hud', 'fullscreen'])
  assert.equal(KEYBIND_META.length, KEYBIND_ACTIONS.length)
  assert.equal(new Set(KEYBIND_ACTIONS.map((a) => DEFAULT_KEYBINDS[a])).size, KEYBIND_ACTIONS.length)
  for (const action of KEYBIND_ACTIONS) {
    assert.ok(isBindableKey(DEFAULT_KEYBINDS[action]), action + ' default must be bindable')
    assert.equal(typeof KEYBIND_ACTION_LABELS[action], 'string')
    assert.ok(KEYBIND_ACTION_LABELS[action].length > 0)
  }
  assert.equal(DEFAULT_KEYBINDS.map, 'KeyM')
  assert.equal(DEFAULT_KEYBINDS.photo, 'KeyP')
  assert.equal(DEFAULT_KEYBINDS.journal, 'KeyJ')
  assert.equal(DEFAULT_KEYBINDS.interact, 'KeyG')
  assert.equal(DEFAULT_KEYBINDS.camera, 'KeyV')
  assert.equal(DEFAULT_KEYBINDS.tierMode, 'KeyT')
  assert.equal(DEFAULT_KEYBINDS.tierPrev, 'KeyQ')
  assert.equal(DEFAULT_KEYBINDS.tierNext, 'KeyE')
  assert.equal(DEFAULT_KEYBINDS.reset, 'KeyR')
  assert.equal(DEFAULT_KEYBINDS.hud, 'Tab')
  assert.equal(DEFAULT_KEYBINDS.fullscreen, 'KeyF')
  assert.ok(Object.isFrozen(DEFAULT_KEYBINDS))
})

test('keybinds: labels + fixed / unsupported key rejection', () => {
  assert.equal(keybindCodeLabel('KeyM'), 'M')
  assert.equal(keybindCodeLabel('KeyN'), 'N')
  assert.equal(keybindCodeLabel('Digit0'), '0')
  assert.equal(keybindCodeLabel('F12'), 'F12')
  assert.equal(keybindCodeLabel('Tab'), 'Tab')
  assert.equal(keybindCodeLabel('Backquote'), '`')
  assert.equal(keybindCodeLabel('BracketLeft'), '[')
  assert.equal(keybindCodeLabel('Semicolon'), ';')
  for (const code of ['Escape', 'Enter', 'NumpadEnter', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Digit1', 'Digit5', 'Digit9']) {
    assert.equal(keybindRejectReason(code), 'reserved', code + ' must be reserved')
    assert.equal(isBindableKey(code), false)
  }
  for (const code of ['Unidentified', 'MetaLeft', 'CapsLock', 'F13', 'KeyAA', '', 'Key1']) {
    assert.equal(keybindRejectReason(code), 'unsupported', code + ' must be unsupported')
  }
  for (const code of ['KeyN', 'KeyB', 'KeyZ', 'Digit0', 'F1', 'F12', 'Tab', 'Backquote', 'Minus', 'Equal', 'Slash', 'Period']) {
    assert.equal(keybindRejectReason(code), null, code + ' should be bindable')
  }
  assert.ok(FIXED_KEY_CODES.includes('Escape') && FIXED_KEY_CODES.includes('KeyW') && FIXED_KEY_CODES.includes('Digit1'))
})

test('keybinds: sanitizeKeybinds fills defaults, rejects bad values and resolves duplicates', () => {
  assert.deepEqual(sanitizeKeybinds(undefined), DEFAULT_KEYBINDS)
  assert.deepEqual(sanitizeKeybinds(null), DEFAULT_KEYBINDS)
  assert.deepEqual(sanitizeKeybinds('garbage'), DEFAULT_KEYBINDS)
  assert.deepEqual(sanitizeKeybinds({ map: 'KeyN' }).map, 'KeyN')
  assert.equal(sanitizeKeybinds({ map: 'KeyN' }).photo, 'KeyP')
  assert.equal(sanitizeKeybinds({ map: 'Escape' }).map, 'KeyM')
  assert.equal(sanitizeKeybinds({ map: 'KeyW' }).map, 'KeyM')
  assert.equal(sanitizeKeybinds({ map: 42, photo: null }).map, 'KeyM')
  assert.deepEqual(Object.keys(sanitizeKeybinds({ map: 'KeyN' })), [...KEYBIND_ACTIONS])
  // Duplicates: the first action in KEYBIND_ACTIONS order keeps the code; the loser falls back.
  const dup = sanitizeKeybinds({ map: 'KeyP', photo: 'KeyP' })
  assert.equal(dup.map, 'KeyP')
  assert.equal(new Set(Object.values(dup)).size, KEYBIND_ACTIONS.length, 'sanitized map must stay conflict-free')
  assert.notEqual(dup.photo, 'KeyP')
  assert.ok(isBindableKey(dup.photo))
  const many = sanitizeKeybinds({ map: 'KeyP', journal: 'KeyP', interact: 'KeyP', photo: 'KeyP', camera: 'KeyP' })
  assert.equal(new Set(Object.values(many)).size, KEYBIND_ACTIONS.length)
  for (const action of KEYBIND_ACTIONS) assert.ok(isBindableKey(many[action]))
})

test('keybinds: assignKeybind changes one action, rejects conflicts/reserved, never mutates', () => {
  const base = sanitizeKeybinds(undefined)
  const ok = assignKeybind(base, 'map', 'KeyN')
  assert.equal(ok.ok, true)
  assert.equal(ok.changed, true)
  assert.equal(ok.keybinds.map, 'KeyN')
  assert.equal(ok.keybinds.photo, 'KeyP')
  assert.equal(base.map, 'KeyM', 'input map must not be mutated')
  assert.notEqual(ok.keybinds, base)
  const same = assignKeybind(base, 'map', 'KeyM')
  assert.equal(same.ok, true)
  assert.equal(same.changed, false)
  assert.deepEqual(same.keybinds, base)
  const conflict = assignKeybind(base, 'map', 'KeyP')
  assert.equal(conflict.ok, false)
  assert.equal(conflict.reason, 'conflict')
  assert.equal(conflict.conflict, 'photo')
  assert.ok(conflict.message.includes('拍照模式'))
  const reserved = assignKeybind(base, 'map', 'Escape')
  assert.equal(reserved.ok, false)
  assert.equal(reserved.reason, 'reserved')
  const unsupported = assignKeybind(base, 'map', 'CapsLock')
  assert.equal(unsupported.ok, false)
  assert.equal(unsupported.reason, 'unsupported')
  assert.equal(assignKeybind(base, 'bogus', 'KeyN').ok, false)
  // Once the conflicting action moved away, its old default key is free again.
  const moved = assignKeybind(base, 'photo', 'KeyB').keybinds
  const took = assignKeybind(moved, 'camera', 'KeyP')
  assert.equal(took.ok, true)
  assert.equal(took.keybinds.camera, 'KeyP')
  assert.equal(took.keybinds.photo, 'KeyB')
})

test('keybinds: swap via a temp key, then resolveKeybindCode maps new keys and kills old ones', () => {
  let cur = sanitizeKeybinds(undefined)
  cur = assignKeybind(cur, 'map', 'KeyN').keybinds
  cur = assignKeybind(cur, 'photo', 'KeyM').keybinds
  cur = assignKeybind(cur, 'map', 'KeyP').keybinds
  assert.equal(cur.map, 'KeyP')
  assert.equal(cur.photo, 'KeyM')
  assert.equal(resolveKeybindCode(cur, 'KeyP'), 'KeyM', 'physical P now drives the map canonical KeyM')
  assert.equal(resolveKeybindCode(cur, 'KeyM'), 'KeyP', 'physical M now drives photo canonical KeyP')
  assert.equal(actionForCode(cur, 'KeyP'), 'map')
  assert.equal(actionForCode(cur, 'KeyM'), 'photo')
  // Default map: own codes pass through canonically; unbound things pass through unchanged.
  assert.equal(resolveKeybindCode(DEFAULT_KEYBINDS, 'KeyV'), 'KeyV')
  assert.equal(resolveKeybindCode(DEFAULT_KEYBINDS, 'Escape'), 'Escape')
  assert.equal(resolveKeybindCode(DEFAULT_KEYBINDS, 'KeyZ'), 'KeyZ')
  assert.equal(resolveKeybindCode(DEFAULT_KEYBINDS, 'Digit3'), 'Digit3')
  // Rebound map KeyM→KeyN: N resolves to canonical KeyM; old M resolves to '' (no action).
  const reb = assignKeybind(DEFAULT_KEYBINDS, 'map', 'KeyN').keybinds
  assert.equal(resolveKeybindCode(reb, 'KeyN'), 'KeyM')
  assert.equal(resolveKeybindCode(reb, 'KeyM'), '')
  assert.equal(resolveKeybindCode(reb, 'KeyV'), 'KeyV')
  assert.equal(actionForCode(reb, 'KeyM'), null)
  const copy = cloneKeybinds(reb)
  assert.deepEqual(copy, reb)
  copy.map = 'KeyZ'
  assert.equal(reb.map, 'KeyN', 'cloneKeybinds must be independent')
})

// ---------------------------------------------------------------------------
// GameSettings integration
// ---------------------------------------------------------------------------

test('settings: keybinds default, fresh copy and legacy migration', () => {
  assert.deepEqual(DEFAULT_SETTINGS.keybinds, DEFAULT_KEYBINDS)
  assert.equal(DEFAULT_SETTINGS.schemaVersion, 2)
  const a = freshSettings()
  const b = freshSettings()
  assert.notEqual(a.keybinds, b.keybinds)
  assert.notEqual(a.keybinds, DEFAULT_SETTINGS.keybinds)
  a.keybinds.map = 'KeyN'
  assert.equal(b.keybinds.map, 'KeyM')
  assert.equal(DEFAULT_SETTINGS.keybinds.map, 'KeyM')
  const legacy = sanitizeSettings({ schemaVersion: 1, sensitivity: 2, viewMode: 'third' })
  assert.deepEqual(legacy.keybinds, DEFAULT_KEYBINDS)
  assert.equal(legacy.schemaVersion, 2)
  const bad = sanitizeSettings({ keybinds: { map: 'KeyN', photo: 'Escape', camera: 7 } })
  assert.equal(bad.keybinds.map, 'KeyN')
  assert.equal(bad.keybinds.photo, 'KeyP')
  assert.equal(bad.keybinds.camera, 'KeyV')
  assert.deepEqual(sanitizeSettings({}), DEFAULT_SETTINGS)
})

test('settings: applySettingsPatch merges partial keybinds and reset restores defaults', () => {
  const base = freshSettings()
  const patched = applySettingsPatch(base, { keybinds: { map: 'KeyN' } })
  assert.equal(patched.keybinds.map, 'KeyN')
  assert.equal(patched.keybinds.photo, 'KeyP')
  assert.equal(base.keybinds.map, 'KeyM')
  const other = applySettingsPatch(patched, { sensitivity: 2.25 })
  assert.equal(other.keybinds.map, 'KeyN')
  assert.equal(other.sensitivity, 2.25)
  assert.deepEqual(applySettingsPatch(patched, DEFAULT_SETTINGS), DEFAULT_SETTINGS)
  assert.deepEqual(applySettingsPatch(patched, { keybinds: { ...DEFAULT_KEYBINDS } }).keybinds, DEFAULT_KEYBINDS)
  assert.deepEqual(applySettingsPatch(patched, null), sanitizeSettings(patched))
})

test('settings: SettingsService round-trips keybinds inside the existing v2 record', () => {
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  const svc = new SettingsService(storage)
  svc.save({ ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS, map: 'KeyN' } })
  const raw = JSON.parse(data.get(SETTINGS_STORAGE_KEY))
  assert.equal(raw.schemaVersion, 2)
  assert.equal(raw.keybinds.map, 'KeyN')
  assert.equal(raw.keybinds.photo, 'KeyP')
  const got = svc.load()
  assert.equal(got.keybinds.map, 'KeyN')
  assert.deepEqual(got.keybinds, { ...DEFAULT_KEYBINDS, map: 'KeyN' })
  // Corrupt keybinds in storage are repaired, not fatal.
  data.set(SETTINGS_STORAGE_KEY, JSON.stringify({ schemaVersion: 2, keybinds: { map: 'KeyP', photo: 'KeyP' } }))
  const repaired = svc.load()
  assert.equal(new Set(Object.values(repaired.keybinds)).size, KEYBIND_ACTIONS.length)
})

// ---------------------------------------------------------------------------
// 26-station data + map view model
// ---------------------------------------------------------------------------

test('map data: MAP_STATIONS mirrors the 26 nominal route-stations s + world.v3 stationAnchor x/z', () => {
  assert.equal(MAP_STATION_COUNT, 26)
  assert.equal(MAP_STATIONS.length, 26)
  assert.equal(STATIONS_JSON.stations.length, 26)
  for (let i = 0; i < 26; i++) {
    const src = STATIONS_JSON.stations[i]
    const got = MAP_STATIONS[i]
    assert.equal(got.order, src.order)
    assert.equal(got.id, src.id)
    assert.equal(got.name, src.name)
    assert.equal(got.s, src.s) // task-112: nominal station s (no longer sNearestCurrent)
    assert.equal(got.chapter, src.chapter)
    assert.equal(got.type, src.type)
    assert.equal(got.altitudeM, src.altitudeM)
    const anchor = WORLD3.attractions[i].stationAnchor
    assert.equal(got.x, +anchor.x.toFixed(2))
    assert.equal(got.z, +anchor.z.toFixed(2))
  }
  assert.equal(new Set(MAP_STATIONS.map((s) => s.id)).size, 26)
  assert.equal(new Set(MAP_STATIONS.map((s) => s.name)).size, 26)
  assert.equal(MAP_FULL_ROUTE_S_MAX, STATIONS_JSON.snapshot.fullProfile.sMax)
  assert.equal(MAP_FULL_ROUTE_S_MAX, fullRoute.sMax)
  assert.equal(MAP_FULL_ROUTE_NAME, '泰山御道')
})

test('map data: street / stairs zone membership comes from world.v2 route s ranges', () => {
  assert.equal(streetRoute.sMin, 1652.6)
  assert.equal(streetRoute.sMax, 1897.5)
  assert.equal(stairsRoute.sMin, 8251.5)
  assert.equal(stairsRoute.sMax, 8890.1)
  // P2 (task-98): full-route station s shifted +33.691 (Daimiao detour). street s stays its own
  // raw-s domain 1652.6..1897.5; after the P2 B2 turn smoothing yitianmen's map s is 1897.5 (== street.sMax),
  // so it is in the street zone again together with guandimiao (1677.3). hongmengong (1904) stays beyond.
  // Cross-route s is NOT one ruler (known B1 G2 caveat).
  assert.deepEqual(streetAt(1654.6).zoneStations.map((s) => s.id), ['guandimiao', 'yitianmen'])
  assert.deepEqual(stairsAt(8352.4).zoneStations.map((s) => s.id), ['shengxianfang', 'nantianmen', 'tianjie'])
  assert.equal(fullAt(5000).zoneStations.length, 26)
})

test('map: street spawn model — s progress, 26 stations, player marker, nearest / next', () => {
  const m = streetAt(1654.6)
  assert.equal(m.stationCount, 26)
  assert.equal(m.stations.length, 26)
  assert.equal(m.s, 1654.6)
  assert.equal(m.percent, 0.8)
  assert.equal(m.fullPercent, 16.7)
  assert.equal(m.nearestStation.id, 'guandimiao')
  assert.equal(m.nearestStation.name, '关帝庙')
  assert.equal(m.nearestStation.deltaM, -22.7)
  assert.equal(m.nextStation.id, 'guandimiao')
  assert.equal(m.passedCount, 2)
  assert.equal(m.nearCount, 1) // after P2 B2 smoothing guandimiao is 22.7 m away -> near
  assert.equal(m.stations.find((s) => s.id === 'daimiao').status, 'passed')
  assert.equal(m.stations.find((s) => s.id === 'guandimiao').status, 'near')
  assert.equal(m.stations.find((s) => s.id === 'guandimiao').nearest, true)
  assert.equal(m.stations.find((s) => s.id === 'yitianmen').status, 'ahead')
  assert.equal(m.stations.find((s) => s.id === 'guandimiao').inZone, true)
  assert.equal(m.stations.find((s) => s.id === 'yitianmen').inZone, true) // 1897.5 == street.sMax boundary (post-smoothing)
  assert.equal(m.stations.find((s) => s.id === 'hongmengong').inZone, false)
  assert.equal(m.keyLabel, 'M')
  assert.equal(m.keyCode, 'KeyM')
  assert.deepEqual(m.playerSvg, mapSvgPoint(-200.45, -1570.72))
  assert.equal(m.bearingLabel, '北')
  assert.ok(m.x === -200.45 && m.z === -1570.72 && m.lateral === 0)
})

test('map: station states near / passed / ahead at s=1899.5 (yitianmen reached; post-smoothing s)', () => {
  const m = fullAt(1899.5)
  assert.equal(m.percent, 19.2)
  assert.equal(m.passedCount, 3)
  assert.equal(m.nearCount, 2)
  assert.equal(m.nearestStation.id, 'yitianmen')
  assert.equal(m.nextStation.id, 'hongmengong')
  assert.equal(m.stations.find((s) => s.id === 'yitianmen').status, 'near')
  assert.equal(m.stations.find((s) => s.id === 'hongmengong').status, 'near')
  assert.equal(m.stations.find((s) => s.id === 'wanxianlou').status, 'ahead')
  assert.equal(m.stations.find((s) => s.id === 'guandimiao').status, 'passed')
  assert.equal(m.nearCount, m.stations.filter((s) => Math.abs(m.s - s.s) <= MAP_NEAR_RADIUS_M).length)
  const mid = fullAt(2500)
  assert.equal(mid.passedCount, 6)
  assert.equal(mid.nearCount, 0)
  assert.equal(mid.nearestStation.id, 'wanxianlou')
  assert.equal(mid.nextStation.id, 'doumugong')
})

test('map: full-route extremes clamp progress and station states', () => {
  const start = fullAt(0)
  assert.equal(start.percent, 0)
  assert.equal(start.fullPercent, 0)
  assert.equal(start.passedCount, 0)
  assert.equal(start.nearestStation.id, 'daimiao')
  assert.equal(start.nextStation.id, 'daizongfang')
  const end = fullAt(MAP_FULL_ROUTE_S_MAX)
  assert.equal(end.percent, 100)
  assert.equal(end.fullPercent, 100)
  assert.equal(end.passedCount, 25)
  assert.equal(end.nearestStation.id, 'riguanfeng')
  assert.equal(end.nextStation.id, 'riguanfeng')
  const over = fullAt(MAP_FULL_ROUTE_S_MAX + 500)
  assert.equal(over.percent, 100)
  assert.equal(over.fullPercent, 100)
  assert.equal(over.fullS, MAP_FULL_ROUTE_S_MAX)
  assert.equal(fullAt(-100).fullPercent, 0)
  assert.equal(fullAt(2000).percent, 20.2)
})

test('map: stairs zone station states and percent', () => {
  const m = stairsAt(8386.2)
  assert.equal(m.percent, 21.1)
  assert.equal(m.nearestStation.id, 'shengxianfang')
  assert.equal(m.nextStation.id, 'nantianmen')
  assert.equal(m.passedCount, 18)
  assert.equal(m.nearCount, 1)
  assert.equal(m.stations.find((s) => s.id === 'nantianmen').status, 'ahead')
  assert.equal(m.stations.find((s) => s.id === 'tianjie').inZone, true)
  assert.equal(m.stations.find((s) => s.id === 'shibapan').inZone, false)
  assert.equal(m.bearingLabel, '东')
})

test('map: yaw → bearing + NaN-safe defaults', () => {
  const withYaw = (yaw) => buildMapModel({ routeId: 'street', routeTitle: 'x', sMin: 0, sMax: 100, s: 50, lateral: 0, x: 0, y: 0, z: 0, yaw, mapKeyCode: 'KeyM' })
  assert.equal(withYaw(Math.PI).bearingLabel, '北')
  assert.equal(withYaw(0).bearingLabel, '南')
  assert.equal(withYaw(Math.PI / 2).bearingLabel, '东')
  assert.equal(withYaw(-Math.PI / 2).bearingLabel, '西')
  assert.equal(withYaw(Math.PI).bearingDeg, 0)
  const weird = buildMapModel({ routeId: '', routeTitle: '', sMin: NaN, sMax: NaN, s: NaN, lateral: NaN, x: NaN, y: NaN, z: NaN, yaw: NaN, mapKeyCode: '' })
  assert.equal(weird.stationCount, 26)
  assert.equal(weird.percent, 0)
  assert.equal(weird.fullPercent, 0)
  assert.equal(weird.s, 0)
  assert.equal(weird.keyLabel, 'M')
  assert.equal(weird.lateral, 0)
  assert.equal(weird.routeId, 'unknown')
  assert.ok(Number.isFinite(weird.playerSvg.x) && Number.isFinite(weird.playerSvg.y))
})

test('map: SVG projection, sub-paths and inner markup (26 numbered nodes + player marker)', () => {
  assert.ok(MAP_SVG_WIDTH > 0 && MAP_SVG_HEIGHT > MAP_SVG_WIDTH && MAP_SVG_PAD > 0)
  const startPt = mapSvgPoint(MAP_STATIONS[0].x, MAP_STATIONS[0].z)
  const endPt = mapSvgPoint(MAP_STATIONS[25].x, MAP_STATIONS[25].z)
  assert.deepEqual(mapPointAtS(0), startPt)
  assert.deepEqual(mapPointAtS(MAP_FULL_ROUTE_S_MAX), endPt)
  assert.ok(startPt.y > endPt.y, '岱庙 is at the bottom, 日观峰 at the top')
  assert.equal(startPt.x, MAP_SVG_WIDTH - MAP_SVG_PAD)
  assert.equal(startPt.y, MAP_SVG_HEIGHT - MAP_SVG_PAD)
  assert.ok(endPt.y <= MAP_SVG_PAD + 10, '日观峰 is near the top edge')
  for (const st of MAP_STATIONS) {
    const p = mapSvgPoint(st.x, st.z)
    assert.ok(p.x >= MAP_SVG_PAD && p.x <= MAP_SVG_WIDTH - MAP_SVG_PAD, st.id + ' x in bounds')
    assert.ok(p.y >= MAP_SVG_PAD && p.y <= MAP_SVG_HEIGHT - MAP_SVG_PAD, st.id + ' y in bounds')
  }
  // Between stations the s→point mapping is linear in s (daimiao → daizongfang midpoint).
  const mid = mapPointAtS(MAP_STATIONS[1].s / 2)
  const expectMid = mapSvgPoint((MAP_STATIONS[0].x + MAP_STATIONS[1].x) / 2, (MAP_STATIONS[0].z + MAP_STATIONS[1].z) / 2)
  assert.ok(Math.abs(mid.x - expectMid.x) <= 0.02 && Math.abs(mid.y - expectMid.y) <= 0.02)
  // 1 start + 25 stations with s in (0, sMax) + 1 end point = 27 path points.
  assert.equal(MAP_ROUTE_PATH_D.split(' L ').length, 27)
  assert.ok(MAP_ROUTE_PATH_D.startsWith('M ' + startPt.x + ' ' + startPt.y))
  assert.ok(mapSubPathD(0, 0).startsWith('M ' + startPt.x + ' ' + startPt.y))
  assert.ok(mapSubPathD(1652.6, 1897.5).split(' L ').length >= 3)
  const model = fullAt(1903.1)
  const inner = buildMapSvgInner(model)
  assert.equal((inner.match(/class="map-node /g) || []).length, 26)
  assert.equal((inner.match(/data-station-id=/g) || []).length, 26)
  assert.ok(inner.includes('id="map-player-marker"'))
  assert.ok(inner.includes('data-s="1903.10"'))
  assert.ok(inner.includes('id="map-zone-path"'))
  assert.ok(inner.includes('id="map-passed-path"'))
  assert.ok(inner.includes('<title>26. 日观峰·拱北石 · 9887.0 m</title>'))
  assert.ok(!inner.includes('NaN'))
  assert.equal(describeStationDelta(0), '正好在站')
  assert.equal(describeStationDelta(5.4), '已过 5.4 m')
  assert.equal(describeStationDelta(-6.5), '尚差 6.5 m')
})


// ---------------------------------------------------------------------------
// source-level wiring guard (real DOM/keyboard path is covered by c-slice-e2e)
// ---------------------------------------------------------------------------

test('wiring: app/input/settingsPanel/mapPanel connect map + keybinds', () => {
  for (const needle of [
    "from '../ui/mapPanel'",
    'new MapPanel({',
    'buildMapModel({',
    'this.initMapUi()',
    'this.input.resolveKeyCode = (code) => resolveKeybindCode(this.settings.keybinds, code)',
    'resolveKeybindCode(this.settings.keybinds, code)',
    'this.mapPanel?.isOpen()',
    '!this.mapPanel?.isOpen()',
    'this.mapPanel.show(this.mapModel())',
    'this.mapPanel.render(this.mapModel())',
    'this.mapPanel.setKeyLabel(keybindCodeLabel(s.keybinds.map))',
    "if (code === 'Escape' || code === 'KeyM') this.closeMap()",
    "if (code === 'KeyM' && (this.gameRoot.state === 'playing' || this.gameRoot.state === 'title')) { this.openMap(); return }",
    'map: () => this.mapDebugInfo()',
    'mapToggle: (force) => this.mapToggle(force)',
    'mapOpen: !!this.mapPanel?.isOpen()',
    'document.exitPointerLock?.()',
  ]) assert.ok(APP_SRC.includes(needle), 'app.ts should contain: ' + needle)
  for (const needle of ['public resolveKeyCode', 'this.onKey?.(this.resolveKeyCode(e.code))']) {
    assert.ok(INPUT_SRC.includes(needle), 'input.ts should contain: ' + needle)
  }
  for (const needle of [
    'assignKeybind(settings.keybinds, action, code)',
    'data-keybind-edit',
    'settings-keybind-',
    'settings-keybinds-reset',
    "window.addEventListener('keydown', handler, true)",
    'event.stopImmediatePropagation()',
    'KEYBIND_META.map(',
    'kb-row',
    'kb-code',
  ]) assert.ok(PANEL_SRC.includes(needle), 'settingsPanel.ts should contain: ' + needle)
  for (const needle of ['map-layer', 'map-close-btn', 'map-open-btn', 'map-title-btn', 'map-svg', 'map-s-text', 'map-progress-pct', 'map-progress-fill', 'map-full-progress-text', 'map-player-pos', 'map-player-marker', 'map-nearest-station', 'map-key-hint', 'map-stations', 'map-station-name', 'map-zone-title', 'map-zone-stations', 'map-counter']) {
    assert.ok(MAP_SRC.includes(needle), 'mapPanel.ts should reference ' + needle)
  }
  assert.ok(MAP_SRC.includes('event.stopPropagation()') === false, 'sanity: mapPanel must not stop keydown propagation')
})
