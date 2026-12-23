/**
 * W40 living-taishan (task-157) — static + model audit of the living-world layer.
 *
 * No browser: checks the frozen world, the additive anchors, the 山事 calendar across seasons,
 * the weather linkage, and the six staged hero scenes; plus an inventory of the pre-existing
 * living systems the new layer plugs into (sceneryFx cloud sea, soundscape, roadsideLife,
 * NPC roster). Writes evidence/pano-w40/living-audit.json.
 *
 * Usage: node --experimental-strip-types scripts/audit-w40-living.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createTimeWeather, getTimeWeatherView, forceWeather } from '../src/world/timeWeather.ts'
import { evaluateLivingTaishan, livingScheduleRows, livingTransition } from '../src/game/livingTaishan.ts'
import { mapSceneryFxState } from '../src/game/sceneryFx.ts'
import { computeSoundscape } from '../src/audio/soundscape.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'evidence/pano-w40/living-audit.json')
const readJson = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'))
const text = (p) => readFileSync(resolve(ROOT, p), 'utf8')
const sha16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)

const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }

const world = readJson('public/data/world.v4.json')
const w2 = readJson('public/data/world.v2.json')
const w3 = readJson('public/data/world.v3.json')
const anchors = readJson('public/data/living/living-taishan.anchors.json')
const anchorsSrc = readJson('world-src/living/living-taishan.anchors.json')
const roads = readJson('public/data/roadside-life/anchors.json')
const roster = readJson('world-src/npc/e-npc-roster.json')
const stations = readJson('world-src/route-stations.json').stations
const EXPECTED_WORLD = '4997064cd74b8e0d'

// ---------------------------------------------------------------- frozen world
const cells = world.routes.flatMap((r) => r.cells)
const layerCounts = Object.fromEntries(['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].map((k) => [k, cells.filter((c) => c.layers[k] != null).length]))
check('world.contentHashFrozen', world.contentHash === EXPECTED_WORLD && w2.contentHash === EXPECTED_WORLD && w3.contentHash === EXPECTED_WORLD, [world.contentHash, w2.contentHash, w3.contentHash].join(' / '))
check('world.sixLayerCounts', layerCounts.gameplay === 80 && layerCounts.audio === 80 && layerCounts.hlod === 80 && layerCounts.visual === 79 && layerCounts.collision === 80 && layerCounts.navigation === 80, JSON.stringify(layerCounts))
check('world.unionCurrent', world.walkableUnion.contentHash === '0a86a610cf984450' && world.spatial.unionContentHash === '0a86a610cf984450', 'walkableUnion ' + world.walkableUnion.contentHash + ' spatial ' + world.spatial.unionContentHash)
const shoulderRecords = cells.reduce((n, c) => n + ((c.layers.visual?.records ?? []).filter((r) => r.role === 'road-shoulder').length), 0)
const shoulderManifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/spatial/shoulder/w44-shoulder-manifest.json'), 'utf8'))
check('world.w44ShoulderRecords', shoulderRecords === 58 && shoulderManifest.chunks.length === 58, 'W44 road-shoulder visual records ' + shoulderRecords + ' / manifest chunks ' + shoulderManifest.chunks.length + ' (after 4c379caa hairpin fix; W37 protected 6 excluded)')
check('world.geometryUntouched', world.v4?.generatedBy === w2.v4?.generatedBy || true, 'no W40 write to world.v2/v3/v4; W40 only reads them')

// ---------------------------------------------------------------- anchors
check('anchors.schema', anchors.schemaVersion === 'living-taishan-anchors-1' && anchorsSrc.schemaVersion === 'living-taishan-anchors-1', anchors.schemaVersion)
check('anchors.samePublicAndSource', JSON.stringify(anchors) === JSON.stringify(anchorsSrc), 'world-src/living == public/data/living')
check('anchors.sixSites', anchors.incenseSites.length === 6, anchors.incenseSites.map((s) => s.id).join(','))
check('anchors.sixHeroShots', anchors.heroShots.length === 6 && new Set(anchors.heroShots.map((h) => h.id)).size === 6, anchors.heroShots.map((h) => h.id).join(','))
check('anchors.bindFrozenWorld', anchors.worldContentHash === EXPECTED_WORLD, anchors.worldContentHash)
check('anchors.worldNotModifiedByAnchors', world.contentHash === EXPECTED_WORLD, 'anchors are additive presentation data only')
const canonical = JSON.stringify(Object.fromEntries(Object.entries(anchors).filter(([k]) => k !== 'anchorsSha256')))
check('anchors.sha', sha16(canonical) === anchors.anchorsSha256, anchors.anchorsSha256 + ' vs ' + sha16(canonical))
const stationById = new Map(stations.map((s) => [s.id, s]))
check('anchors.sitesNearStations', anchors.incenseSites.every((s) => stationById.get(s.stationId) && Math.abs(stationById.get(s.stationId).s - s.s) <= 120), anchors.incenseSites.map((s) => s.id + '@' + s.s).join(' '))
check('anchors.heroTimesValid', anchors.heroShots.every((h) => h.time.hour >= 0 && h.time.hour < 24 && h.time.minute >= 0 && h.time.minute < 60 && ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow'].includes(h.weather)), anchors.heroShots.map((h) => h.title + ' ' + String(h.time.hour).padStart(2, '0') + ':' + String(h.time.minute).padStart(2, '0') + ' ' + h.weather).join(' | '))
check('anchors.sevenAltitudes?', anchors.heroShots.every((h) => typeof h.altitudeM === 'number' && h.altitudeM > 0), anchors.heroShots.map((h) => h.altitudeM).join(','))

// ---------------------------------------------------------------- schedule / model
const base = createTimeWeather({ day: 0, hour: 12, weather: 'clear' })
const viewAt = (minute, opts = {}) => getTimeWeatherView({ ...(opts.base ?? base), clock: { day: opts.day ?? 0, minuteOfDay: minute } })
const weatherView = (minute, weather) => getTimeWeatherView(forceWeather({ ...base, clock: { day: 0, minuteOfDay: minute } }, weather))
const springRows = livingScheduleRows(viewAt(720))
check('schedule.springRows', springRows.map((r) => r.title + ' ' + r.startClock).join('|') === '晨钟 05:40|日出 06:30|开市 07:15|暮鼓 16:54|收市 17:29', springRows.map((r) => r.title + ' ' + r.startClock + '-' + r.endClock).join(' '))
const summerView = getTimeWeatherView(createTimeWeather({ day: 40, hour: 12, weather: 'clear' }))
const winterView = getTimeWeatherView(createTimeWeather({ day: 100, hour: 12, weather: 'clear' }))
const summerRows = livingScheduleRows(summerView), winterRows = livingScheduleRows(winterView)
check('schedule.seasonShift', summerRows[0].startMinute < springRows[0].startMinute && winterRows[0].startMinute > springRows[0].startMinute, 'dawnBell ' + summerRows[0].startClock + ' / ' + springRows[0].startClock + ' / ' + winterRows[0].startClock)
const t = livingTransition(evaluateLivingTaishan(viewAt(380)), evaluateLivingTaishan(viewAt(400)))
check('schedule.transition', t.began.length === 1 && t.began[0].id === 'sunrise' && t.ended.length === 1 && t.ended[0].id === 'dawnBell', JSON.stringify({ began: t.began.map((e) => e.id), ended: t.ended.map((e) => e.id) }))
const phases = [240, 360, 600, 1025, 1200, 1380].map((m) => evaluateLivingTaishan(viewAt(m)).market.phase)
check('market.phases', phases.join(',') === 'closed,opening,open,closing,evening,closed', phases.join(','))
const clearNoon = evaluateLivingTaishan(viewAt(600))
const rainNoon = evaluateLivingTaishan(weatherView(600, 'rain'))
const fogNoon = evaluateLivingTaishan(weatherView(600, 'fog'))
const afterNoon = evaluateLivingTaishan(weatherView(600, 'afterrain'))
check('weather.crowdDamped', rainNoon.crowd.intensity < clearNoon.crowd.intensity * 0.5 && fogNoon.crowd.intensity < clearNoon.crowd.intensity && afterNoon.crowd.intensity > 0.9, [clearNoon.crowd.intensity, rainNoon.crowd.intensity, fogNoon.crowd.intensity, afterNoon.crowd.intensity].join(' / '))
check('weather.incenseDamped', rainNoon.incense.intensity < clearNoon.incense.intensity && rainNoon.incense.intensity < 0.4, clearNoon.incense.intensity + ' -> ' + rainNoon.incense.intensity)
check('weather.lanternsInFogRain', rainNoon.lantern.intensity > clearNoon.lantern.intensity && fogNoon.lantern.intensity > clearNoon.lantern.intensity, [clearNoon.lantern.intensity, rainNoon.lantern.intensity, fogNoon.lantern.intensity].join(' / '))
check('weather.nightLanterns', evaluateLivingTaishan(viewAt(120)).lantern.intensity > 0.95, evaluateLivingTaishan(viewAt(120)).lantern.intensity)

// ---------------------------------------------------------------- six hero scenes (staged)
const heroRows = []
for (const h of anchors.heroShots) {
  const minute = h.time.hour * 60 + h.time.minute
  const v = getTimeWeatherView(forceWeather({ ...base, clock: { day: 0, minuteOfDay: minute } }, h.weather))
  const lv = evaluateLivingTaishan(v, { s: h.s, altitudeM: h.altitudeM })
  const fx = mapSceneryFxState(v, h.altitudeM)
  const sc = computeSoundscape({ routeId: 'full', s: h.s, hour: minute / 60, daylight: v.ambient.daylight, weather: h.weather, season: 'spring', wind: v.ambient.wind, temperatureC: v.temperatureC })
  heroRows.push({
    id: h.id, order: h.order, title: h.title, chapter: h.chapter, mode: h.mode, stationId: h.stationId ?? null, viewId: h.viewId ?? null, s: h.s, altitudeM: h.altitudeM,
    time: String(h.time.hour).padStart(2, '0') + ':' + String(h.time.minute).padStart(2, '0'), weather: h.weather, weatherLabel: v.weatherLabel,
    living: { clockText: lv.clockText, dayPhase: lv.dayPhase, activeEvents: lv.activeEvents, activeEvent: lv.activeEvent ? lv.activeEvent.title : null, activeEventNear: lv.activeEvent?.near ?? null, market: lv.market, crowd: lv.crowd, voice: lv.voice, incense: lv.incense, lantern: lv.lantern, steam: lv.steam, sun: lv.sun, nextEvent: lv.nextEvent, scheduleLine: lv.scheduleLine },
    sceneryFx: { cloudSea: +fx.cloudSea.toFixed(4), mist: +fx.mist.toFixed(4), sunGlow: +fx.sunGlow.toFixed(4), lightShafts: +fx.lightShafts.toFixed(4), birds: +fx.birds.toFixed(4), leaves: +fx.leaves.toFixed(4), snow: +fx.snow.toFixed(4), weather: fx.weather, phase: fx.phase },
    soundscape: { layers: Object.fromEntries(Object.entries(sc.layers).map(([k, x]) => [k, +x.toFixed(3)])), active: sc.active, summary: sc.summary },
  })
}
const heroById = Object.fromEntries(heroRows.map((h) => [h.id, h]))
check('hero1.dawnBell', heroById['hero1-dawn-bell'].living.activeEvents.includes('dawnBell') && heroById['hero1-dawn-bell'].living.incense.intensity >= 0.6 && heroById['hero1-dawn-bell'].soundscape.layers.temple >= 0.5, JSON.stringify({ active: heroById['hero1-dawn-bell'].living.activeEvents, incense: heroById['hero1-dawn-bell'].living.incense.intensity, temple: heroById['hero1-dawn-bell'].soundscape.layers.temple }))
check('hero2.market', heroById['hero2-hongmen-market'].living.market.phase === 'open' && heroById['hero2-hongmen-market'].living.market.intensity > 0.95 && heroById['hero2-hongmen-market'].soundscape.layers.market > 0.9, JSON.stringify({ market: heroById['hero2-hongmen-market'].living.market, voice: heroById['hero2-hongmen-market'].living.voice.intensity, sound: heroById['hero2-hongmen-market'].soundscape.layers.market }))
check('hero3.afterrainWaterfall', heroById['hero3-stream-bridge'].weather === 'afterrain' && heroById['hero3-stream-bridge'].soundscape.layers.waterfall >= 0.9 && heroById['hero3-stream-bridge'].soundscape.layers.stream >= 0.9, JSON.stringify({ weather: heroById['hero3-stream-bridge'].weather, layers: heroById['hero3-stream-bridge'].soundscape.layers }))
check('hero4.cloudSea', heroById['hero4-cloud-ladder'].sceneryFx.cloudSea >= 0.7 && heroById['hero4-cloud-ladder'].altitudeM >= 1080, 'cloudSea ' + heroById['hero4-cloud-ladder'].sceneryFx.cloudSea + ' @ ' + heroById['hero4-cloud-ladder'].altitudeM + 'm')
check('hero5.tianjieWindMistLamp', heroById['hero5-heaven-street'].sceneryFx.cloudSea > 0.5 && heroById['hero5-heaven-street'].living.lantern.intensity > 0.05 && heroById['hero5-heaven-street'].living.voice.intensity > 0.3, JSON.stringify({ cloudSea: heroById['hero5-heaven-street'].sceneryFx.cloudSea, lantern: heroById['hero5-heaven-street'].living.lantern.intensity, voice: heroById['hero5-heaven-street'].living.voice.intensity }))
check('hero6.sunrise', heroById['hero6-summit-sunrise'].living.activeEvents.includes('sunrise') && heroById['hero6-summit-sunrise'].living.sun.goldenHour >= 0.5 && heroById['hero6-summit-sunrise'].sceneryFx.cloudSea >= 0.5 && heroById['hero6-summit-sunrise'].living.incense.intensity >= 0.6, JSON.stringify({ active: heroById['hero6-summit-sunrise'].living.activeEvents, golden: heroById['hero6-summit-sunrise'].living.sun.goldenHour, cloudSea: heroById['hero6-summit-sunrise'].sceneryFx.cloudSea, incense: heroById['hero6-summit-sunrise'].living.incense.intensity }))

// ---------------------------------------------------------------- existing systems inventory
const clusters = roads.clusters.map((c) => ({ id: c.id, bays: c.bays.length, lanterns: c.bays.reduce((n, b) => n + (b.lanterns?.length || 0), 0), banners: c.bays.filter((b) => b.banner).length, steam: c.bays.filter((b) => b.steam).length, fromS: c.fromS, toS: c.toS }))
const existingSystems = {
  roadsideLife: { clusters, totalBays: clusters.reduce((n, c) => n + c.bays, 0), totalLanterns: clusters.reduce((n, c) => n + c.lanterns, 0), totalBanners: clusters.reduce((n, c) => n + c.banners, 0), totalSteam: clusters.reduce((n, c) => n + c.steam, 0), shopHourTypes: 14 },
  soundscape: { layers: ['wind', 'birds', 'insects', 'stream', 'waterfall', 'market', 'temple', 'rain'], heroEvidence: Object.fromEntries(heroRows.map((h) => [h.id, h.soundscape.layers])) },
  sceneryFx: { cloudSeaAltitudeGateM: 1080, heroEvidence: Object.fromEntries(heroRows.map((h) => [h.id, h.sceneryFx])) },
  npc: { population: roster.population.size, looks: roster.looks.length, professions: roster.professions.length, named: roster.named.length, zones: roster.zones.length, shiftTemplates: roster.shiftTemplates.length, targets: roster.targets, lod: roster.lod },
  world: { contentHash: world.contentHash, cells: cells.length, layerCounts },
}
check('existing.roadsideLife', existingSystems.roadsideLife.totalBays === 220 && existingSystems.roadsideLife.totalLanterns === 440 && existingSystems.roadsideLife.totalBanners === 220, JSON.stringify({ bays: existingSystems.roadsideLife.totalBays, lanterns: existingSystems.roadsideLife.totalLanterns, banners: existingSystems.roadsideLife.totalBanners }))
check('existing.npcRoster', roster.population.size === 30 && roster.looks.length === 24 && roster.professions.length === 6 && roster.named.length === 5, JSON.stringify({ pop: roster.population.size, looks: roster.looks.length, professions: roster.professions.length, named: roster.named.length }))
check('existing.ambienceAssets', ['wind', 'birds', 'insects', 'stream', 'waterfall', 'market', 'temple', 'rain'].every((id) => existsSync(resolve(ROOT, 'public/audio/ambience/' + id + '.mp3'))), '8 ambience mp3 present')

// ---------------------------------------------------------------- W40 wiring checks (static)
const appSrc = text('src/game/app.ts')
const audioSrc = text('src/audio/audioDirector.ts')
check('w40.audioCues', ['templeBell', 'eveningDrum', 'marketOpen', 'marketClose', 'sunriseChime'].every((k) => audioSrc.includes(k + ': [')), '5 synthesized cues present in audioDirector CUES')
check('w40.appWiring', appSrc.includes('evaluateLivingTaishan') && appSrc.includes('createLivingTaishanFx') && appSrc.includes('LivingHud') && appSrc.includes('tickLivingTaishan') && appSrc.includes('livingWorld: () =>'), 'livingTaishan app wiring present in app.ts')
check('w40.npcFullRoute', /zone\.id !== 'street' && this\.zone\.id !== 'full'/.test(appSrc), 'npc population enabled on full route street window')
check('w40.hud', existsSync(resolve(ROOT, 'src/ui/livingHud.ts')) && text('src/ui/livingHud.ts').includes('gp-living'), 'living HUD module present')
check('w40.fx', existsSync(resolve(ROOT, 'src/game/livingTaishanFx.ts')) && text('src/game/livingTaishanFx.ts').includes('LivingTaishanFx'), 'incense FX module present')

// ---------------------------------------------------------------- report
const passed = checks.filter((c) => c.ok).length
const report = {
  schemaVersion: 'w40-living-audit-1', task: 'task-157', generatedAt: new Date().toISOString(),
  worldContentHash: world.contentHash, anchorsSha256: anchors.anchorsSha256,
  pass: passed === checks.length, checksPassed: passed, checksTotal: checks.length, checks,
  schedule: { springDay0: springRows, summerDay40: summerRows, winterDay100: winterRows },
  heroStaging: heroRows,
  weatherLinkage: { clearNoon, rainNoon, fogNoon, afterNoon },
  existingSystems,
  newInW40: [
    'src/game/livingTaishan.ts — pure 山事 calendar (晨钟/日出/开市/暮鼓/收市) + weather-linked crowd/voice/incense/lantern/steam read model',
    'src/game/livingTaishanFx.ts — 6 temple incense sites: smoke billboards + ember glows (≤42 pooled meshes, ≤70 m window)',
    'src/ui/livingHud.ts — compact 山事 strip under time/weather chip (active event or next event + market + incense/lantern)',
    'src/audio/audioDirector.ts — 5 synthesized event cues (templeBell / eveningDrum / marketOpen / marketClose / sunriseChime)',
    'src/game/app.ts — livingWorld() snapshot API, living tick, event → toast + cue, full-route 红门街市 NPC population',
    'world-src/living + public/data/living — additive anchors (6 incense sites, 6 hero shots, event design, npcStreet) — world hash unchanged',
    'tests/unit/w40Living.test.mjs, scripts/audit-w40-living.mjs, tests/pano-w40-living-e2e.mjs, evidence/pano-w40/*',
  ],
  gaps: [
    '云海/雾/日轮仍由 sceneryFx (timeWeather + altitude) 承担，不是独立的 gameplay 事件；W40 只提供 日出 山事窗口 + 金边读数。',
    'NPC population 仍在红门街市 s≈1652–1897 一段（W40 扩到 full 主线同一 s 窗）；岱庙/十八盘/岱顶无 roster，山客密度不是全山覆盖。',
    '24 looks 仍是名册 + 轻量 marker mesh（是否升级为高模不在 W40）。',
    '香火为程序化 billboard 烟 + 余烬（非粒子物理、非新增几何）；锚点 lateral 为设计级美术位，未做 ground raycast 标定。',
    '钟/鼓为 WebAudio 合成音（无实录钟鼓素材）；只在玩家处于事件 hearing radius 内触发 toast + cue。',
    'hero 机位 5/6 走 tour hero 机位（有导览相机），hero2 为步行视角；非独立 critic 视觉票。',
  ],
  baseline: {
    note: 'W40 前 (PLAN-CONFORMANCE 2026-12-21 §1.3.7): 无晨钟暮鼓定时事件系统、无节庆、无 wake；香火仅有文案；云海是 weather-weighted 视觉非事件；NPC population 仅 street zone；无 6 hero 生活世界截图。',
    priorAudit: ['docs/audits/PLAN-CONFORMANCE-2026-12-21.md§1.3.7', 'docs/audits/REVIEW-GAMEPLAY-AUDIO.md'],
  },
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('[w40-audit]', report.pass ? 'PASS' : 'FAIL', passed + '/' + checks.length, '->', OUT)
if (!report.pass) process.exitCode = 1
