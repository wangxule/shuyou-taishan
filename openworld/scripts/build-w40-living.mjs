/**
 * W40 living-taishan (task-157) — build the additive living-world anchors.
 *
 * Read-only over the frozen world (W49 P1c FINAL 4997064cd74b8e0d, W40 rebind): does NOT
 * touch world.v2/v3/v4, union, collision, nav or any 80-cell layer. Writes:
 *   world-src/living/living-taishan.anchors.json
 *   public/data/living/living-taishan.anchors.json
 *
 * Anchors are DESIGN-LEVEL: route s comes from route-stations.json (same s axis
 * as the full route); lateral offsets are art-directed for smoke visibility and
 * are not surveyed. The runtime resolves world x/z from the live guide.atS(s).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const stationsDoc = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8'))
const byId = new Map(stationsDoc.stations.map((s) => [s.id, s]))
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))

/** 香火 anchors: temple incense columns (smoke + ember), design-level. */
const incenseSites = [
  { id: 'incense-daimiao', stationId: 'daimiao', name: '岱庙 · 天贶殿前香炉', s: 52, lateralM: -3.0, heightM: 0.55, puffs: 6, note: '晨钟头炷香；岱庙中轴院落' },
  { id: 'incense-guandimiao', stationId: 'guandimiao', name: '关帝庙 · 山门香炉', s: 1683, lateralM: 3.0, heightM: 0.5, puffs: 5, note: '暮鼓所在；红门街市西口' },
  { id: 'incense-hongmengong', stationId: 'hongmengong', name: '红门宫 · 飞云阁香炉', s: 1904, lateralM: 2.6, heightM: 0.5, puffs: 4, note: '红门拱洞旁；关帝庙—红门街市东口' },
  { id: 'incense-doumugong', stationId: 'doumugong', name: '斗母宫 · 殿前香炉', s: 3175, lateralM: 2.8, heightM: 0.55, puffs: 5, note: '红门幽境中段；溪声与钟磬' },
  { id: 'incense-bixiaci', stationId: 'bixiaci', name: '碧霞祠 · 香亭', s: 9168, lateralM: 2.6, heightM: 0.55, puffs: 6, note: '岱顶天街；香火最盛' },
  { id: 'incense-yuhuangding', stationId: 'yuhuangding', name: '玉皇顶 · 玉皇庙香炉', s: 9601, lateralM: 2.6, heightM: 0.5, puffs: 5, note: '岱顶最高处；日出前后头炷香' },
]

/**
 * Six hero scenes (ONE-TAISHAN-V2 §3): each names the staging (tour view or walk s),
 * the staged season-day clock and weather, and the living cue under audit.
 */
const heroShots = [
  {
    id: 'hero1-dawn-bell', order: 1, title: '山麓晨钟', chapter: '岱庙—岱宗坊',
    mode: 'tour', stationId: 'daimiao', viewId: 'arrival', s: 0, altitudeM: 154,
    time: { hour: 6, minute: 20 }, weather: 'clear',
    expectLiving: 'dawnBell', expect: 'incense', camera: '岱庙 · 山门内望天贶殿（到站机位，晨钟时辰）',
    blurb: '岱庙晨钟 05:40–06:25；香烟头炷随钟声起，天色将明未明。',
  },
  {
    id: 'hero2-hongmen-market', order: 2, title: '红门街市', chapter: '关帝庙/一天门—红门宫',
    mode: 'walk', s: 1780, altitudeM: 234, pitch: -0.02, yawOffset: 0,
    time: { hour: 10, minute: 0 }, weather: 'clear',
    expectLiving: null, expect: 'market+voice+lanterns+npc', camera: '红门街市主街 · 步行视角',
    blurb: '市声鼎沸（满市）：山客 30 人、灯笼、幌子、蒸汽、街市人声；开市事件 07:15–07:55。',
  },
  {
    id: 'hero3-stream-bridge', order: 3, title: '松石溪桥', chapter: '万仙楼—中天门',
    mode: 'tour', stationId: 'yunbuqiao', viewId: 'waterfall', s: 7038.38, altitudeM: 892,
    time: { hour: 10, minute: 0 }, weather: 'afterrain',
    expectLiving: null, expect: 'stream+waterfall+mist', camera: '云步桥 · 云桥飞瀑（东南望西北）',
    blurb: '雨后飞瀑最壮；水声、雾汽与松石溪桥。',
  },
  {
    id: 'hero4-cloud-ladder', order: 4, title: '云梯天险', chapter: '十八盘',
    mode: 'tour', stationId: 'shibapan', viewId: 'hero', s: 8090.27, altitudeM: 1228,
    time: { hour: 9, minute: 0 }, weather: 'afterrain',
    expectLiving: null, expect: 'cloudSea+wind', camera: '十八盘 · 不紧不慢又十八（石阶仰望南天门）',
    blurb: '十八盘石阶仰视南天门；海拔 1228 m，雨后云海 0.76（另见 lookback 云海回头照）。',
  },
  {
    id: 'hero5-heaven-street', order: 5, title: '天门天街', chapter: '南天门—天街',
    mode: 'tour', stationId: 'nantianmen', viewId: 'hero', s: 8523.39, altitudeM: 1416,
    time: { hour: 16, minute: 45 }, weather: 'cloud',
    expectLiving: null, expect: 'lantern+wind+market', camera: '南天门 · 紧十八仰望（南天门门洞）',
    blurb: '南天门门洞与紧十八盘；风大天色变（阴），灯笼早亮一分；另见 hero5-tianjie 天街步行照。',
  },
  {
    id: 'hero6-summit-sunrise', order: 6, title: '岱顶日出', chapter: '碧霞祠—玉皇顶—日观峰',
    mode: 'tour', stationId: 'riguanfeng', viewId: 'sunrise', s: 9887.02, altitudeM: 1534,
    time: { hour: 6, minute: 52 }, weather: 'afterrain',
    expectLiving: 'sunrise', expect: 'cloudSea+goldenEdge+incense', camera: '日观峰 · 观日长廊日出云海',
    blurb: '日出 06:30–07:25；雨后云海最盛、金边日轮、岱顶香火（碧霞祠/玉皇顶）。',
  },
]

/** Supplementary hero shots (same staged times/weather; extra angles: 岱庙中轴 / 十八盘回望云海 / 天街步行 / 观日长廊). */
const heroExtras = [
  { id: 'hero1-daimiao-axial', title: '山麓晨钟 · 岱庙中轴全景', mode: 'tour', stationId: 'daimiao', viewId: 'hero', s: 0, altitudeM: 154, time: { hour: 6, minute: 20 }, weather: 'clear' },
  { id: 'hero4-shibapan-lookback', title: '云梯天险 · 十八盘回望云海', mode: 'tour', stationId: 'shibapan', viewId: 'lookback', s: 8090.27, altitudeM: 1228, time: { hour: 9, minute: 0 }, weather: 'afterrain' },
  { id: 'hero5-tianjie-walk', title: '天门天街 · 天街步行', mode: 'walk', s: 8760, altitudeM: 1440, pitch: 0.0, yawOffset: 0, time: { hour: 16, minute: 45 }, weather: 'cloud' },
  { id: 'hero6-riguanfeng-corridor', title: '岱顶日出 · 观日长廊', mode: 'tour', stationId: 'riguanfeng', viewId: 'corridor', s: 9887.02, altitudeM: 1534, time: { hour: 6, minute: 52 }, weather: 'afterrain' },
]

const eventDesign = [
  { id: 'dawnBell', title: '晨钟', anchor: 'sunrise', startOffsetMin: -70, endOffsetMin: -25, site: 'daimiao', siteS: 30 },
  { id: 'sunrise', title: '日出', anchor: 'sunrise', startOffsetMin: -20, endOffsetMin: 35, site: 'riguanfeng', siteS: 9840 },
  { id: 'marketOpen', title: '开市', anchor: 'sunrise', startOffsetMin: 25, endOffsetMin: 65, site: 'street', siteS: 1785 },
  { id: 'eveningDrum', title: '暮鼓', anchor: 'sunset', startOffsetMin: -15, endOffsetMin: 25, site: 'guandimiao', siteS: 1677 },
  { id: 'marketClose', title: '收市', anchor: 'sunset', startOffsetMin: 20, endOffsetMin: 60, site: 'street', siteS: 1785 },
]

const problems = []
for (const site of incenseSites) {
  const st = byId.get(site.stationId)
  if (!st) problems.push('unknown station ' + site.stationId)
  else if (!(Math.abs(st.s - site.s) <= 120)) problems.push('incense ' + site.id + ' s=' + site.s + ' far from station ' + site.stationId + ' s=' + st.s)
  if (!(site.s >= 0 && site.s <= 9887.02)) problems.push('incense ' + site.id + ' s out of full route range')
}
for (const h of heroShots) {
  if (!(h.s >= 0 && h.s <= 9887.02)) problems.push('hero ' + h.id + ' s out of range')
  if (h.mode === 'tour' && !byId.has(h.stationId)) problems.push('hero ' + h.id + ' unknown station ' + h.stationId)
}
if (problems.length > 0) { console.error(problems.join('\n')); process.exit(1) }

const doc = {
  schemaVersion: 'living-taishan-anchors-1',
  id: 'w40-living-taishan',
  title: 'W40 山事 · 泰山生活世界锚点',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-w40-living.mjs',
  status: 'design-level',
  confidence: 'design-level',
  worldContentHash: world.contentHash,
  source: 'design-level W40 (task-157): route s = world-src/route-stations.json station s; lateral offsets art-directed, not surveyed; no world/geometry changes',
  note: 'Additive presentation anchors only: incense smoke/embers, hero staging, NPC street range. No collision, no collider, no walkable change; the world contentHash is untouched.',
  sAxis: 'full-route arc s (0 .. 9887.02)',
  incenseSites,
  heroShots,
  heroExtras,
  eventDesign,
  npcStreet: { routeId: 'full', fromS: 1645, toS: 1905, rosterId: 'e-npc-roster', rosterCount: 30, note: 'W40 enables the existing street roster on the full route whenever the player is in the 红门街市 s-window (same s axis as the street zone).' },
  anchorsSha256: null,
}
const canonical = JSON.stringify({ ...doc, anchorsSha256: undefined })
doc.anchorsSha256 = createHash('sha256').update(canonical).digest('hex').slice(0, 16)

mkdirSync(resolve(ROOT, 'world-src/living'), { recursive: true })
mkdirSync(resolve(ROOT, 'public/data/living'), { recursive: true })
const text = JSON.stringify(doc, null, 2) + '\n'
writeFileSync(resolve(ROOT, 'world-src/living/living-taishan.anchors.json'), text)
writeFileSync(resolve(ROOT, 'public/data/living/living-taishan.anchors.json'), text)
console.log('[w40] anchors written:', incenseSites.length, 'incense sites,', heroShots.length, 'hero shots, sha', doc.anchorsSha256, 'world', doc.worldContentHash)
