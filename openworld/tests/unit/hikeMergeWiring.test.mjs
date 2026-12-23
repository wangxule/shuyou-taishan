/**
 * W35 hike-merge wiring guard (static): app.ts really wires the hike shell, input unlock and package scripts.
 * The browser proof is tests/pano-hike-merge-e2e.mjs.
 * Run: node --experimental-strip-types --test tests/unit/hikeMergeWiring.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const INPUT = readFileSync(resolve(ROOT, 'src/game/input.ts'), 'utf8')
const MAIN = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8')
const HIKE = readFileSync(resolve(ROOT, 'src/ui/hikeMode.ts'), 'utf8')
const HASH = readFileSync(resolve(ROOT, 'src/ui/hikeHash.ts'), 'utf8')
const PKG = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'))

test('wiring: app imports hike modules + declares one hikeActive (W34 field) and the shell fields', () => {
  for (const needle of [
    "from '../ui/hikeMode'",
    "from '../ui/hikeHash'",
    "from '../ui/hikeModel'",
    'HikeModeController',
    'HikeHashRouter',
    'isHikeHash',
    'hikeHashForStop',
    'hikeFovDegToRad',
    'clampHikeSensitivity',
    'private hikeMode: HikeModeController | null = null',
    'private hikeRouter: HikeHashRouter | null = null',
    'private hikeLastRoute: HikeHashRoute | null = null',
    'private hikeStopSeq = 0',
  ]) assert.ok(APP.includes(needle), 'app.ts should contain ' + JSON.stringify(needle))
  assert.equal((APP.match(/private hikeActive\b/g) || []).length, 1, 'exactly one hikeActive declaration (W34 owns it)')
  assert.equal((APP.match(/private overviewCineActive\b/g) || []).length, 1, 'W34 overviewCineActive field present once')
})

test('wiring: boot hash is detected before entry-vista setup; hike suppresses entry vista', () => {
  const a = APP.indexOf('this.hikeActive = isHikeHash(location.hash)')
  const b = APP.indexOf('this.entryVistaEnabled =')
  assert.ok(a > 0 && b > 0 && a < b, 'hikeActive must be set before entryVistaEnabled is computed')
  assert.ok(/this\.entryVistaEnabled\s*=\s*!this\.hikeActive\s*&&\s*entryVistaEnabledFor/.test(APP), 'entry vista disabled for #/hike')
  const beginAt = APP.indexOf('private async begin(')
  const beginBody = APP.slice(beginAt, APP.indexOf('startForTest(): void', beginAt))
  assert.ok(beginBody.includes('!this.hikeActive'), 'begin() must not open the entry-vista establishing shot in hike mode')
  assert.ok(beginBody.includes('this.mainlineRequested'), 'begin() mainline entry-vista branch still intact')
})

test('wiring: init mounts the hike router/controller at the end of init (after ready)', () => {
  assert.ok(APP.includes('this.initHikeMode()'), 'init calls initHikeMode')
  const callAt = APP.indexOf('this.initHikeMode()')
  const readyAt = APP.indexOf('this.ready = true')
  const loopAt = APP.indexOf('runRenderLoop(')
  assert.ok(callAt > readyAt, 'hike mode mounts after ready')
  assert.ok(loopAt > callAt, 'hike mode mounts before the render loop starts')
  assert.ok(APP.includes('new HikeHashRouter(windowHashEnvironment()'), 'hash router uses the window environment')
  assert.ok(APP.includes('this.hikeRouter.start()') || APP.includes('this.hikeRouter?.start()'), 'router is started')
})

test('wiring: host callbacks go through existing app paths (same world/save/settings)', () => {
  const hostBlock = APP.slice(APP.indexOf('private hikeHost()'), APP.indexOf('private onHikeRoute('))
  for (const needle of [
    'snapshot: () => this.hikeRuntimeSnapshot()',
    'start: () => { void this.begin()',
    'pause: () => this.enterPause()',
    'resume: () => this.resumeFromPause()',
    'toggleFullscreen: () => { void this.toggleFullscreen() }',
    'setFovDeg: (deg) => { this.settingsUpdate({ fov: hikeFovDegToRad(deg) }) }',
    'setSensitivity: (value) => { this.settingsUpdate({ sensitivity: clampHikeSensitivity(value) }) }',
    'toggleView: () => this.toggleCameraMode()',
    'lookBy: (deltaYaw, deltaPitch) => { this.setView(this.input.yaw + deltaYaw, this.input.pitch + deltaPitch) }',
    'resetToStart: () => this.hikeResetToStart()',
    'setStopHash: (stopId) => this.hikeSetStopHash(stopId)',
  ]) assert.ok(hostBlock.includes(needle), 'hikeHost should contain ' + JSON.stringify(needle))
  assert.ok(APP.includes('fovRad: this.camera?.fov ?? this.settings.fov'))
  assert.ok(APP.includes('sensitivity: this.settings.sensitivity'))
  assert.ok(APP.includes('overviewActive: this.overviewCineActive'), 'snapshot carries W34 overview flag')
  assert.ok(APP.includes('locked: document.pointerLockElement === this.canvas'))
  assert.ok(APP.includes('fullscreen: !!document.fullscreenElement'))
  const hikeBlock = APP.slice(APP.indexOf('private initHikeMode(): void'), APP.indexOf('  installApi(): void {'))
  assert.ok(hikeBlock.length > 5000, 'hike method block located')
  assert.ok(!hikeBlock.includes('new SaveService(') && !hikeBlock.includes('SETTINGS_STORAGE_KEY'), 'hike block has no forked settings/save store')
})

test('wiring: #/hike lifecycle (enter/leave/stop) does not fork the world or reload', () => {
  const hikeBlock = APP.slice(APP.indexOf('private initHikeMode(): void'), APP.indexOf('  installApi(): void {'))
  assert.ok(APP.includes('private onHikeRoute(route: HikeHashRoute): void'))
  assert.ok(APP.includes('private enterHikeRoute(route: HikeHashRoute): void'))
  assert.ok(APP.includes('private leaveHikeRoute(): void'))
  assert.ok(APP.includes('private async applyHikeRouteStop(route: HikeHashRoute): Promise<void>'))
  assert.ok(APP.includes('private async hikeTeleportToS(targetS: number): Promise<void>'))
  assert.ok(APP.includes('await this.zone.ensureCoverage?.(targetS'), 'deep link waits for streamed coverage')
  assert.ok(APP.includes('this.teleportAtS(targetS)'), 'deep link uses the normal teleport path')
  assert.ok(APP.includes('this.input.allowUnlockedIntent = true'), 'unlocked walk intent only inside hike')
  assert.ok(APP.includes('this.input.allowUnlockedIntent = false'), 'unlocked walk intent is removed on leave')
  assert.ok(APP.includes('this.hikeStopSeq += 1') || APP.includes('++this.hikeStopSeq'), 'stop sequence guard')
  assert.ok(APP.includes('private hikeSetStopHash(stopId: string): void'), 'station picker drives the same hash deep link')
  assert.ok(APP.includes('location.hash = hash'), 'station picker updates the hash (deep link)')
  assert.ok(!hikeBlock.includes('location.reload'), 'hike entry must not reload the page')
  assert.ok(!hikeBlock.includes('location.assign') && !hikeBlock.includes('window.open'), 'hike entry stays in the same SPA instance')
})

test('wiring: head-bob hook sits after updateCameraFromState(dt) in frame(); dispose clears hike UI', () => {
  const frame = APP.slice(APP.indexOf('private frame(): void'), APP.indexOf('private fixedTick('))
  const camAt = frame.indexOf('this.updateCameraFromState(dt)')
  const bobAt = frame.indexOf('applyHeadBob(')
  assert.ok(camAt > 0 && bobAt > camAt, 'head-bob applied after the frame camera pose')
  assert.ok(frame.slice(camAt, bobAt).length < 400, 'head-bob is adjacent to the normal camera branch')
  assert.ok(frame.includes('this.hikeMode?.isActive'))
  assert.ok(frame.includes("this.gameRoot.state === 'playing'") && frame.includes('this.cameraMode, this.lastS'), 'bob gets screen/camera/s inputs')
  const dispose = APP.slice(APP.indexOf('dispose(): void'), APP.indexOf('private npcScheduleRow()'))
  assert.ok(dispose.includes('this.hikeRouter?.stop()'), 'dispose stops the hash router')
  assert.ok(dispose.includes('this.hikeMode?.dispose()'), 'dispose removes the hike DOM')
  assert.ok(dispose.includes("document.body.classList.remove('hike-mode')"))
})

test('wiring: OpenWorldApi exposes hike() + hikeSetStop() and installApi includes them', () => {
  assert.ok(APP.includes('hike(): HikeDebugInfo | null'))
  assert.ok(APP.includes('hikeSetStop(stopId: string): boolean'))
  assert.ok(APP.includes('hike: () => (this.hikeMode ? this.hikeMode.debug() : null)'))
  assert.ok(APP.includes('hikeSetStop: (stopId) => this.hikeSetStopApi(stopId)'))
  assert.ok(APP.includes('private hikeSetStopApi(stopId: string): boolean'))
  assert.ok(APP.includes('HikeDebugInfo') && APP.includes('HikeRuntimeSnapshot') && APP.includes('HikeHost'))
})

test('input: allowUnlockedIntent flag gates only the pointer-lock early return', () => {
  assert.ok(INPUT.includes('public allowUnlockedIntent = false'))
  assert.ok(INPUT.includes('if (!this.isLocked() && !this.allowUnlockedIntent) return { ...IDLE_INTENT }'))
  assert.ok(!INPUT.includes('allowUnlockedIntent = true'), 'input.ts only defaults the flag; app switches it per mode')
})

test('package: openworld dev stays 4180 (4174 belongs to restored legacy site); hike unit/e2e scripts exist', () => {
  assert.equal(PKG.scripts.dev, 'vite --host 127.0.0.1 --port 4180 --strictPort', 'openworld dev must stay on 4180')
  assert.equal(PKG.scripts['dev:4174'], undefined, 'no dev:4174 takeover after user feedback (4174 = legacy site)')
  assert.ok(PKG.scripts['pano:hike:e2e'].includes('tests/pano-hike-merge-e2e.mjs'))
  assert.ok(PKG.scripts['pano:hike:unit'].includes('tests/unit/hikeMerge.test.mjs'))
  assert.ok(PKG.scripts['pano:hike:unit'].includes('tests/unit/hikeMergeWiring.test.mjs'))
  assert.ok(PKG.scripts['test:unit'].includes('tests/unit/hikeMerge.test.mjs'))
  assert.ok(PKG.scripts['test:unit'].includes('tests/unit/hikeMergeWiring.test.mjs'))
})

test('hike module: no second save/settings key; only head-bob prefs key', () => {
  assert.ok(HIKE.includes("HIKE_PREFS_STORAGE_KEY = 'shuyou-ts.hike.v1'"))
  assert.ok(!/shuyou-ts\.settings|shuyou-ts\.save/.test(HIKE + HASH), 'hike modules never touch shared save/settings storage directly')
  assert.ok(HIKE.includes('setFovDeg(deg: number): void') && HIKE.includes('setSensitivity(value: number): void'))
  assert.ok(HIKE.includes('host.setHudHidden(false)'))
  assert.ok(HIKE.includes("this.doc.body.classList.add('hike-mode')"))
  assert.ok(HIKE.includes("this.doc.body.classList.remove('hike-mode')"))
})


test('routing revision: 4180 homepage only LINKS OUT to legacy 4174 (new window) — no UI link to 4180/#/hike', () => {
  for (const needle of [
    "const LEGACY_SITE_URL = 'http://127.0.0.1:4174/'",
    "const LEGACY_HIKE_URL = 'http://127.0.0.1:4174/#/hike'",
    'id="hike-link"',
    'id="official-site-link"',
    'href="${LEGACY_HIKE_URL}" target="_blank" rel="noopener noreferrer"',
    'href="${LEGACY_SITE_URL}" target="_blank" rel="noopener noreferrer"',
    '键盘徒步 ↗',
    '回官网 ↗',
  ]) assert.ok(MAIN.includes(needle), 'main.ts should contain ' + JSON.stringify(needle))
  assert.ok(!/href=["']#\/hike/.test(MAIN), 'openworld homepage must not link its own #/hike from the UI')
  assert.ok(!/href=["'][^"']*4180\/#\/hike/.test(MAIN), 'homepage hike link must point at 4174, not 4180/#/hike')
})
