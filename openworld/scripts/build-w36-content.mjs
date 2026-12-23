#!/usr/bin/env node
/**
 * W36 route-life content builder (task-153, content-route-life).
 *
 * DESIGN-LEVEL content generator. Deterministic:
 *   1. baseline perceptible-point ledger (scripts/audit-content-density.mjs, includeW36:false)
 *   2. seed the 8 new side quests' interaction anchors
 *   3. set-cover gap fill: pick design-level s anchors so every 100 m sliding window
 *      (stride 25 m) has >= 3 perceptible points, then attach a theme from
 *      scripts/w36-route-life.seed.mjs
 *   4. write world-src/gameplay/w36-route-life.{content,pois,nodes,manifest}.json
 *   5. validate with src/gameplay/validate.ts validateGameplayContent (must be 0 errors)
 *
 * All new copy is design-level (designLevel:true); s anchors are design-level estimates.
 * No d-mainline / c-street-slice files are modified; no world file is written.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { collectLedger, windowScan, WINDOW_M, STRIDE_M, MIN_PER_WINDOW } from './audit-content-density.mjs'
import { THEMES, THEME_ORDER } from './w36-route-life.seed.mjs'
import { validateGameplayContent } from '../src/gameplay/index.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const r3 = (v) => Math.round(v * 1000) / 1000
const NOW = new Date().toISOString()
const OUT_CONTENT = 'world-src/gameplay/w36-route-life.content.json'
const OUT_POIS = 'world-src/gameplay/w36-route-life.pois.json'
const OUT_NODES = 'world-src/gameplay/w36-route-life.nodes.json'
const OUT_MANIFEST = 'world-src/gameplay/w36-route-life.manifest.json'

const fp = readJson('public/data/generated/full-profile.json')
const S_MAX = fp.lengthM
const world = readJson('public/data/world.v4.json')
const fullCells = world.routes.find((r) => r.id === 'full').cells
const rs = readJson('world-src/route-stations.json')
const stations = rs.stations
function cellOfS(s) { for (const c of fullCells) if (s >= c.s[0] && s < c.s[1]) return c.id; return fullCells[fullCells.length - 1].id }
const areaBounds = stations.map((st, i) => (i === 0 ? 0 : (stations[i - 1].s + st.s) / 2)); areaBounds.push(S_MAX)
function areaOf(s) { for (let i = 0; i < stations.length; i++) if (s < areaBounds[i + 1]) return stations[i].id; return stations[stations.length - 1].id }
const stationById = Object.fromEntries(stations.map((s) => [s.id, s]))

// ---------------------------------------------------------------------------
// Side quest specifications (8 new side quests => 2 existing C-slice + 8 = 10)
// ---------------------------------------------------------------------------
const SIDE_SPECS = [
  {
    key: 'songshi', title: '松石铭记', sAnchor: 3739,
    description: '经石峪的石，五大夫松的松。守经人托你沿路寻三处松石旧刻，拓一张「松石铭记」。',
    take: { s: 3739, label: '经石峪 · 守经人', prompt: '接取「松石铭记」' },
    steps: [
      { key: 'jingang', s: 3739, label: '《金刚经》摩崖 · 对石描字', prompt: '描字', kind: 'inspect', desc: '在《金刚经》摩崖前描下一个「佛」字' },
      { key: 'gaoshan', s: 3739, label: '「高山流水」题刻 · 听水', prompt: '听水', kind: 'inspect', desc: '在「高山流水」题刻前听一听经石峪的溪声' },
      { key: 'wudafu', s: 7077, label: '「五大夫松」碑 · 拓松', prompt: '拓松', kind: 'inspect', desc: '在五大夫松碑前拓下一片松影' },
    ],
    turnin: { s: 7077, label: '五大夫松 · 交拓包', prompt: '交付「松石铭记」' },
    reward: { item: 'item.w36.songshi_rubbing', name: '松石拓片（设计级）', desc: '一张松石拓片：经石峪的字，五大夫松的影。设计级奖励。' },
    codex: { name: '松石铭记（设计级）', desc: '经石峪的石与五大夫松的松，合称「松石」。三处旧刻走完，拓片上的墨还带着山里的潮气。设计级支线图鉴。' },
  },
  {
    key: 'sunrise', title: '等一场日出', sAnchor: 9800,
    description: '日观峰上等一场日出：走到观日台，认一认题刻，摸一摸拱北石，再写一张日出笺。',
    take: { s: 9800, label: '日观峰 · 观日台', prompt: '接取「等一场日出」' },
    steps: [
      { key: 'reach', kind: 'reach', target: 'region.w36.sunrise', s: 9840, desc: '走到日观峰观日台' },
      { key: 'riguan', s: 9800, label: '「日观峰」题刻 · 认字', prompt: '认字', kind: 'inspect', desc: '在日观峰题刻前认一认石上的字' },
      { key: 'gongbei', s: 9830, label: '拱北石 · 摸石', prompt: '摸石', kind: 'inspect', desc: '伸手摸一摸斜探天穹的拱北石' },
    ],
    turnin: { s: 9875, label: '日观峰 · 写一张日出笺', prompt: '写日出笺' },
    reward: { item: 'item.w36.sunrise_postcard', name: '日出明信片（设计级）', desc: '一张岱顶日出明信片：云海金边，山风作邮戳。设计级奖励。' },
    codex: { name: '等一场日出（设计级）', desc: '日观峰上等的那一场日出，把云海染成金边。看过日出，再摸一摸拱北石，算是与岱顶道过别。设计级支线图鉴。' },
  },
  {
    key: 'spring', title: '听泉辨水', sAnchor: 7038,
    description: '云步桥的瀑、快活三里的溪、中天门的泉——循着水声听三处泉响，辨一辨哪一处最清。',
    take: { s: 7038, label: '云步桥 · 听瀑人', prompt: '接取「听泉辨水」' },
    steps: [
      { key: 'yunbu', s: 7038, label: '云步桥瀑布 · 听瀑', prompt: '听瀑', kind: 'inspect', desc: '站到云步桥瀑布前，听一听水声' },
      { key: 'kuaihuo', s: 6600, label: '快活三里溪 · 辨水', prompt: '辨水', kind: 'inspect', desc: '在快活三里溪边辨一辨水的清浊' },
      { key: 'zhongtian', s: 6019, label: '中天门山泉 · 尝泉', prompt: '尝泉', kind: 'inspect', desc: '在中天门山泉边尝一口泉水' },
    ],
    turnin: { s: 7038, label: '云步桥 · 交泉笺', prompt: '交泉笺' },
    reward: { item: 'item.w36.spring_note', name: '听泉笺（设计级）', desc: '一张听泉笺，记着云步桥的瀑、快活三里的溪、中天门的泉。设计级奖励。' },
    codex: { name: '听泉辨水（设计级）', desc: '山里的水各有各的声：瀑如鼓，溪如弦，泉如磬。三处听遍，便知道哪一处最清。设计级支线图鉴。' },
  },
  {
    key: 'poem', title: '寻诗摩崖', sAnchor: 9368,
    description: '从《纪泰山铭》到「五岳独尊」，在岱顶石壁上寻三处题刻，抄下一句诗。',
    take: { s: 9368, label: '唐摩崖 · 读碑人', prompt: '接取「寻诗摩崖」' },
    steps: [
      { key: 'jitaishanming', s: 9368, label: '《纪泰山铭》唐摩崖 · 读铭', prompt: '读铭', kind: 'inspect', desc: '在《纪泰山铭》唐摩崖前读一段隶书大字' },
      { key: 'tianxiadaguan', s: 9368, label: '「天下大观」题刻 · 寻字', prompt: '寻字', kind: 'inspect', desc: '在大观峰石壁上寻「天下大观」四字' },
      { key: 'wuyueduzun', s: 9530, label: '「五岳独尊」题刻 · 对字', prompt: '对字', kind: 'inspect', desc: '在「五岳独尊」石刻前对一对字' },
    ],
    turnin: { s: 9530, label: '五岳独尊 · 交诗签', prompt: '交诗签' },
    reward: { item: 'item.w36.poem_slip', name: '摩崖诗签（设计级）', desc: '一枚摩崖诗签，抄着《纪泰山铭》里的一句。设计级奖励。' },
    codex: { name: '寻诗摩崖（设计级）', desc: '岱顶的摩崖不是死字：山风一吹，字就活了。三处题刻走完，诗签上落了一句自己的注。设计级支线图鉴。' },
  },
  {
    key: 'pine', title: '五松认名', sAnchor: 7077,
    description: '五大夫松、望人松、对松山——一路认三处名松，记下它们的名字与姿态。',
    take: { s: 7077, label: '五大夫松 · 守松人', prompt: '接取「五松认名」' },
    steps: [
      { key: 'wudafu', s: 7077, label: '五大夫松 · 认松', prompt: '认松', kind: 'inspect', desc: '在五大夫松下认一认这株受封的古松' },
      { key: 'wangren', s: 7198, label: '望人松 · 认松', prompt: '认松', kind: 'inspect', desc: '在望人松下看一看探向山下的松枝' },
      { key: 'duisong', s: 7722, label: '对松山 · 认松', prompt: '认松', kind: 'inspect', desc: '在对松山看双峰夹道的松林' },
    ],
    turnin: { s: 7722, label: '对松山 · 交松签', prompt: '交松签' },
    reward: { item: 'item.w36.pine_bookmark', name: '松针书签（设计级）', desc: '一枚松针书签，夹着五大夫松、望人松与对松山的风。设计级奖励。' },
    codex: { name: '五松认名（设计级）', desc: '泰山古松各有名字：五大夫松受过封，望人松探着枝，对松山满壑松涛。认全三处，才算认过泰山的松。设计级支线图鉴。' },
  },
  {
    key: 'bell', title: '晨钟暮鼓', sAnchor: 0,
    description: '岱庙晨钟，关帝庙暮鼓。循着钟鼓声走一趟山麓，把一天的开头与收束都听全。',
    take: { s: 0, label: '岱庙 · 守钟人', prompt: '接取「晨钟暮鼓」' },
    steps: [
      { key: 'morning', s: 0, label: '岱庙晨钟 · 听钟', prompt: '听钟', kind: 'inspect', desc: '在岱庙听一声晨钟' },
      { key: 'reach_guandi', kind: 'reach', target: 'region.w36.bell.guandi', s: 1677, desc: '走过山麓，到关帝庙去' },
      { key: 'drum', s: 1677, label: '关帝庙暮鼓 · 听鼓', prompt: '听鼓', kind: 'inspect', desc: '在关帝庙听一声暮鼓' },
    ],
    turnin: { s: 1677, label: '关帝庙 · 交钟鼓帖', prompt: '交钟鼓帖' },
    reward: { item: 'item.w36.bell_card', name: '钟鼓帖（设计级）', desc: '一张钟鼓帖：岱庙的晨钟，关帝庙的暮鼓。设计级奖励。' },
    codex: { name: '晨钟暮鼓（设计级）', desc: '岱庙的晨钟敲开山麓，关帝庙的暮鼓收住一天。钟鼓声里走完这趟，登山才算有始有终。设计级支线图鉴。' },
  },
  {
    key: 'street', title: '红门街市 · 灯笼帖', sAnchor: 1897,
    description: '红门街市的热闹，藏在香铺、茶肆与灯笼铺里。替街市引路人把一张灯笼帖盖齐三处店印。',
    take: { s: 1897, label: '一天门 · 街市引路人', prompt: '接取「灯笼帖」' },
    steps: [
      { key: 'xiangpu', s: 1740, label: '红门街市 · 香铺', prompt: '盖店印', kind: 'use', desc: '在红门街市的香铺盖一枚店印' },
      { key: 'chasi', s: 1790, label: '红门街市 · 茶肆', prompt: '盖店印', kind: 'use', desc: '在红门街市的茶肆盖一枚店印' },
      { key: 'denglong', s: 1830, label: '红门街市 · 灯笼铺', prompt: '盖店印', kind: 'use', desc: '在红门街市的灯笼铺盖一枚店印' },
    ],
    turnin: { s: 1897, label: '一天门 · 交灯笼帖', prompt: '交灯笼帖' },
    reward: { item: 'item.w36.lantern_charm', name: '红门灯笼签（设计级）', desc: '一枚红门灯笼签，盖齐了香铺、茶肆、灯笼铺三处店印。设计级奖励。' },
    codex: { name: '红门街市 · 灯笼帖（设计级）', desc: '红门街市的香铺、茶肆、灯笼铺，是登山前最后一段人间烟火。灯笼帖盖满三印，街市的灯就为你亮一回。设计级支线图鉴。' },
  },
  {
    key: 'photo', title: '岱顶留影', sAnchor: 9530,
    description: '在五岳独尊、玉皇顶、日观峰各留一张影，把岱顶的云与石装进一张明信片。',
    take: { s: 9530, label: '五岳独尊 · 摄影人', prompt: '接取「岱顶留影」' },
    steps: [
      { key: 'wuyue', s: 9530, label: '五岳独尊 · 留影', prompt: '留影', kind: 'inspect', desc: '在「五岳独尊」石刻前留一张影' },
      { key: 'yuhuang', s: 9602, label: '玉皇顶 · 留影', prompt: '留影', kind: 'inspect', desc: '在玉皇顶留一张影' },
      { key: 'riguan', s: 9887, label: '日观峰 · 留影', prompt: '留影', kind: 'inspect', desc: '在日观峰留一张影' },
    ],
    turnin: { s: 9887, label: '日观峰 · 取明信片', prompt: '取明信片' },
    reward: { item: 'item.w36.photo_postcard', name: '岱顶明信片（设计级）', desc: '一张岱顶明信片，五岳独尊、玉皇顶、日观峰都印在上面。设计级奖励。' },
    codex: { name: '岱顶留影（设计级）', desc: '五岳独尊的石、玉皇顶的云、日观峰的日出——三张影，一张明信片，把岱顶带下山。设计级支线图鉴。' },
  },
]

// ---------------------------------------------------------------------------
// Build side-quest content objects
// ---------------------------------------------------------------------------
const content = {
  $comment: 'W36 ROUTE-LIFE CONTENT (task-153, content-route-life) — DESIGN-LEVEL 设计级内容，非实测。8 条新支线 + 沿线可感知点（look/listen/do/keep）：全部 designLevel:true，s 锚为 full arc-s 轴上的设计级估算（gap-fill），非测绘实测。与 d-mainline.content.json / c-street-slice.content.json 命名空间隔离（w36.* / int.w36.* / codex.w36.* / item.w36.* / region.w36.*）。未改 d-mainline。',
  items: [], codex: [], stamps: [], regions: [], quests: [], dialogues: [], interactions: [],
}
const sideInteractions = []
const sideQuestMeta = []
let sideCodexN = 0
let sideItemN = 0

for (const spec of SIDE_SPECS) {
  const qid = 'w36.side.' + spec.key
  const takeId = 'int.w36.side.' + spec.key + '.take'
  const turninId = 'int.w36.side.' + spec.key + '.turnin'
  const codexId = 'codex.w36.side.' + spec.key
  const flags = 'w36.side.' + spec.key

  // take interaction
  const takeInt = { id: takeId, kind: 'inspect', label: spec.take.label, prompt: spec.take.prompt, s: spec.take.s, radiusM: 3.2, once: true, percept: 'do', perceptKind: '支线接取', conditions: [{ type: 'quest', questId: qid, status: 'notStarted' }], disabledHint: '这条支线已经接过了。', effects: [{ type: 'startQuest', questId: qid }], designLevel: true }
  content.interactions.push(takeInt); sideInteractions.push(takeInt)

  const stages = []
  stages.push({ id: 'stage.w36.' + spec.key + '.take', title: '接下「' + spec.title + '」', objectives: [{ id: 'o.w36.' + spec.key + '.take', kind: 'interact', target: takeId, description: '在' + spec.take.label + '接取支线' }] })

  // step stage: each step is either an interact interaction or a reach region
  const stepObjectives = []
  for (const st of spec.steps) {
    if (st.kind === 'reach') {
      stepObjectives.push({ id: 'o.w36.' + spec.key + '.' + st.key, kind: 'reach', target: st.target, description: st.desc })
    } else {
      const sid = 'int.w36.side.' + spec.key + '.' + st.key
      const it = { id: sid, kind: st.kind || 'inspect', label: st.label, prompt: st.prompt, s: st.s, radiusM: 3.2, once: true, percept: 'do', perceptKind: '支线互动', conditions: [{ type: 'quest', questId: qid, status: 'active', stage: 1 }], disabledHint: '先接下「' + spec.title + '」这条支线。', designLevel: true }
      content.interactions.push(it); sideInteractions.push(it)
      stepObjectives.push({ id: 'o.w36.' + spec.key + '.' + st.key, kind: 'interact', target: sid, description: st.desc })
    }
  }
  stages.push({ id: 'stage.w36.' + spec.key + '.steps', title: '按图索骥', objectives: stepObjectives })

  // turn-in interaction
  const turninInt = { id: turninId, kind: 'inspect', label: spec.turnin.label, prompt: spec.turnin.prompt, s: spec.turnin.s, radiusM: 3.2, once: true, percept: 'do', perceptKind: '支线交付', conditions: [{ type: 'quest', questId: qid, status: 'active', stage: 2 }], disabledHint: '先完成前面的步骤，再来交付。', designLevel: true }
  content.interactions.push(turninInt); sideInteractions.push(turninInt)
  stages.push({ id: 'stage.w36.' + spec.key + '.turnin', title: '交付「' + spec.title + '」', objectives: [{ id: 'o.w36.' + spec.key + '.turnin', kind: 'interact', target: turninId, description: '完成支线并领取奖励' }] })

  content.items.push({ id: spec.reward.item, name: spec.reward.name, description: spec.reward.desc, category: 'w36-side-reward', designLevel: true })
  sideItemN++
  content.codex.push({ id: codexId, name: spec.codex.name, description: spec.codex.desc, category: 'w36-side-quest', designLevel: true })
  sideCodexN++

  content.quests.push({
    id: qid, title: spec.title, chapter: '支线 · ' + spec.title + '（设计级）', description: spec.description + '（W36 设计级支线；全部为设计级文案与设计级 s 锚。）',
    onStart: [{ type: 'setFlag', id: flags + '.accepted' }],
    stages,
    onComplete: [
      { type: 'giveItem', id: spec.reward.item, count: 1 },
      { type: 'unlockCodex', id: codexId },
      { type: 'setFlag', id: flags + '.done' },
      { type: 'addCounter', id: 'w36.side.completions', count: 1 },
    ],
    designLevel: true,
  })
  sideQuestMeta.push({ id: qid, title: spec.title, source: 'w36-route-life.content.json', anchorS: spec.sAnchor, stageCount: stages.length, objectiveCount: stages.reduce((n, st) => n + st.objectives.length, 0) })
}
// reach regions for reach objectives
content.regions.push({ id: 'region.w36.sunrise', label: '日观峰 · 观日台（设计级）', s: 9840, radiusM: 20, designLevel: true })
content.regions.push({ id: 'region.w36.bell.guandi', label: '关帝庙 · 到站（设计级）', s: 1677, radiusM: 15, designLevel: true })

// ---------------------------------------------------------------------------
// Gap fill: set-cover over the 100 m sliding window scan (stride 25 m)
// ---------------------------------------------------------------------------
const baseLed = collectLedger({ includeW36: false })
let fillPts = baseLed.points.map((p) => ({ s: p.s, category: p.category }))
for (const it of sideInteractions) fillPts.push({ s: it.s, category: 'do' })
let fillAttempts = 0
const added = []
for (let iter = 0; iter < 600; iter++) {
  const scan = windowScan(fillPts, S_MAX)
  if (scan.below3Windows === 0) break
  fillAttempts++
  const winc = scan.windows.map((w) => ({ ...w, deficit: Math.max(0, MIN_PER_WINDOW - w.count) }))
  let best = null
  for (let s = 0; s <= S_MAX; s += 10) {
    if (fillPts.some((p) => Math.abs(p.s - s) < 2)) continue
    let cover = 0
    for (const w of winc) if (s >= w.start && s < w.end && w.deficit > 0) cover += w.deficit
    if (!best || cover > best.cover) best = { s, cover }
  }
  if (!best || best.cover <= 0) break
  added.push(best.s)
  fillPts.push({ s: best.s, category: 'x' })
}
if (added.length === 0) console.warn('no gap-fill needed')
added.sort((a, b) => a - b)

// Assign themes by area (bucket order == sorted s order); then phase-2 top-up so the
// interaction-only conformance proxy also passes the same 100 m sliding-window test.
const byAreaNeed = {}
for (const s of added) { const a = areaOf(s); (byAreaNeed[a] ||= []).push(s) }
const pois = []
const themeUsed = {}
let themeShort = []
function addThemePoi(area, s) {
  const pool = THEMES[area] || []
  const i = themeUsed[area] || 0
  if (i >= pool.length) { themeShort.push(area + ': need ' + (i + 1) + ' > pool ' + pool.length); return false }
  themeUsed[area] = i + 1
  const [label, kind, category, description] = pool[i]
  const slug = 'w36.' + category + '.' + area + '.' + String(i + 1).padStart(2, '0')
  const interactionId = 'int.' + slug
  const codexId = 'codex.' + slug
  const prompt = category === 'see' ? '细看' : category === 'hear' ? '侧耳' : category === 'do' ? '尝试' : '收下'
  const iKind = category === 'do' ? 'use' : 'inspect'
  pois.push({ id: slug, interactionId, codexId, s: r3(s), area, category, kind, label, description })
  content.interactions.push({ id: interactionId, kind: iKind, label, prompt, s: r3(s), radiusM: 2.6, once: true, percept: category, perceptKind: kind, effects: [{ type: 'unlockCodex', id: codexId }], designLevel: true })
  content.codex.push({ id: codexId, name: label + '（设计级）', description, category: 'route-life-' + category, designLevel: true })
  return true
}
for (const area of THEME_ORDER) for (const s of (byAreaNeed[area] || [])) addThemePoi(area, s)

const interPts = baseLed.points.filter((p) => p.entity === 'interaction').map((p) => ({ s: p.s }))
for (const it of content.interactions) interPts.push({ s: it.s })
const topup = []
for (let iter = 0; iter < 200; iter++) {
  const scan = windowScan(interPts, S_MAX)
  if (scan.below3Windows === 0) break
  const winc = scan.windows.map((w) => ({ ...w, deficit: Math.max(0, MIN_PER_WINDOW - w.count) }))
  let best = null
  for (let s = 0; s <= S_MAX; s += 10) {
    if (interPts.some((p) => Math.abs(p.s - s) < 2)) continue
    let cover = 0
    for (const w of winc) if (s >= w.start && s < w.end && w.deficit > 0) cover += w.deficit
    if (!best || cover > best.cover) best = { s, cover }
  }
  if (!best || best.cover <= 0) break
  topup.push(best.s); interPts.push({ s: best.s })
}
topup.sort((a, b) => a - b)
for (const s of topup) addThemePoi(areaOf(s), s)
// Phase 3: full-cell coverage — every one of the 66 full cells must contain >= 1 ledger point
{
  const covered = new Set()
  for (const p of baseLed.points) covered.add(cellOfS(p.s))
  for (const it of sideInteractions) covered.add(cellOfS(it.s))
  for (const p of pois) covered.add(cellOfS(p.s))
  var cellTopup = []
  for (const c of fullCells) {
    if (covered.has(c.id)) continue
    const sMid = r3((c.s[0] + c.s[1]) / 2)
    addThemePoi(areaOf(sMid), sMid)
    cellTopup.push({ cellId: c.id, s: sMid })
    covered.add(c.id)
  }
  if (themeShort.length) { console.error('THEME SHORTAGE: ' + themeShort.join(' | ')); process.exit(1) }
  if (cellTopup.length) console.log('  cell coverage top-up: ' + cellTopup.length + ' -> ' + cellTopup.map((x) => x.cellId + '@' + x.s).join(', '))
}

// Phase 4: stairs-zone numeric overlap coverage (W39 projects full-axis points to the
// stairs guide; keep at least one point inside each stairs cell's numeric s range).
{
  const stairsCells = world.routes.find((r) => r.id === 'stairs').cells
  const allPts = [...baseLed.points, ...sideInteractions, ...pois]
  for (const c of stairsCells) {
    if (allPts.some((p) => p.s >= c.s[0] && p.s < c.s[1])) continue
    const sMid = r3((c.s[0] + c.s[1]) / 2)
    addThemePoi(areaOf(sMid), sMid)
    console.log('  stairs overlap top-up: ' + c.id + '@' + sMid)
  }
  if (themeShort.length) { console.error('THEME SHORTAGE: ' + themeShort.join(' | ')); process.exit(1) }
}

// ---------------------------------------------------------------------------
// Validation + ordering
// ---------------------------------------------------------------------------
const errors = validateGameplayContent(content)
if (errors.length) { console.error('validateGameplayContent ERRORS (' + errors.length + '):'); for (const e of errors.slice(0, 40)) console.error(' - ' + e); process.exit(1) }

const poisDoc = {
  schemaVersion: 'w36-route-life-pois-1', generatedAt: NOW, generatedBy: 'scripts/build-w36-content.mjs',
  designLevel: true,
  note: 'W36 new perceptible points (design-level). One row per new interaction+codex POI; s is a design-level anchor on the full arc-s axis. Interaction ids = interactionId; ledger ids use int.<id>.',
  counts: {
    total: pois.length,
    byCategory: Object.fromEntries(['see', 'hear', 'do', 'keep'].map((c) => [c, pois.filter((p) => p.category === c).length])),
    byArea: Object.fromEntries(THEME_ORDER.map((a) => [a, pois.filter((p) => p.area === a).length]).filter(([, n]) => n > 0)),
  },
  pois,
}

const nodes = []
{
  for (const p of pois) nodes.push({ id: p.interactionId, nodeKind: p.category === 'see' ? 'look' : p.category === 'hear' ? 'listen' : p.category === 'keep' ? 'collect' : 'interaction', gameplay: p.category === 'do', label: p.label, s: p.s, cellId: cellOfS(p.s), category: p.category, kind: p.kind, contentId: p.codexId, source: OUT_CONTENT, designLevel: true })
  for (const it of sideInteractions) {
    const q = it.id.includes('.take') ? 'w36.side.' + it.id.split('.')[3] : it.id.includes('.turnin') ? 'w36.side.' + it.id.split('.')[3] : null
    const qid2 = q || ('w36.side.' + it.id.split('.')[3])
    nodes.push({ id: it.id, nodeKind: 'side', gameplay: true, label: it.label, s: it.s, cellId: cellOfS(it.s), category: 'do', kind: '支线互动', questId: qid2, source: OUT_CONTENT, designLevel: true })
  }
  nodes.sort((a, b) => a.s - b.s || String(a.id).localeCompare(String(b.id)))
}
const nodesDoc = { schemaVersion: 'w36-route-life-nodes-1', generatedAt: NOW, generatedBy: 'scripts/build-w36-content.mjs', note: 'Flat full-arc-s gameplay leaf nodes for W39 cell gameplay layers. gameplay:true = playable/side/interaction; gameplay:false = scenic look/listen/collect. cellId pre-bucketed from world.v4 full cells.', designLevel: true, counts: { total: nodes.length, gameplay: nodes.filter((n) => n.gameplay).length, scenic: nodes.filter((n) => !n.gameplay).length, byNodeKind: nodes.reduce((a, n) => { a[n.nodeKind] = (a[n.nodeKind] || 0) + 1; return a }, {}) }, nodes }

const contentStr = JSON.stringify(content, null, 2) + '\n'
const poisStr = JSON.stringify(poisDoc, null, 2) + '\n'
const nodesStr = JSON.stringify(nodesDoc, null, 2) + '\n'
fs.writeFileSync(path.join(ROOT, OUT_CONTENT), contentStr)
fs.writeFileSync(path.join(ROOT, OUT_POIS), poisStr)
fs.writeFileSync(path.join(ROOT, OUT_NODES), nodesStr)

const manifest = {
  schemaVersion: 'w36-route-life-manifest-1', generatedAt: NOW, generatedBy: 'scripts/build-w36-content.mjs (task-153 content-route-life)',
  designLevel: true,
  note: 'W36 route-life content pack. Design-level copy/anchors; not surveyed. Validated by src/gameplay/validate.ts validateGameplayContent (0 errors). Does not modify d-mainline/c-street-slice; world cells are for W39.',
  counts: { quests: content.quests.length, interactions: content.interactions.length, codex: content.codex.length, items: content.items.length, regions: content.regions.length, pois: pois.length, sideInteractions: sideInteractions.length, byCategory: poisDoc.counts.byCategory },
  sideQuests: [
    { id: 'cslice.side.tea', title: '一壶女儿茶', source: 'world-src/gameplay/c-street-slice.content.json', origin: 'existing' },
    { id: 'cslice.side.market', title: '街市问价', source: 'world-src/gameplay/c-street-slice.content.json', origin: 'existing' },
    ...sideQuestMeta.map((q) => ({ ...q, origin: 'new' })),
  ],
  totalSideQuests: 10,
  files: { content: { path: OUT_CONTENT, sha256: sha256(contentStr), bytes: Buffer.byteLength(contentStr) }, pois: { path: OUT_POIS, sha256: sha256(poisStr), bytes: Buffer.byteLength(poisStr) }, nodes: { path: OUT_NODES, sha256: sha256(nodesStr), bytes: Buffer.byteLength(nodesStr) } },
  inputs: { baselineLedgerPoints: baseLed.points.length, gapFillPoints: added.length, gapFillAttempts: fillAttempts, interactionTopupPoints: topup.length, wp: 'scripts/w36-route-life.seed.mjs', audit: 'scripts/audit-content-density.mjs' },
  gapFill: added.map(r3),
  interactionTopup: topup.map(r3),
  cellCoverageTopup: cellTopup,
}
fs.writeFileSync(path.join(ROOT, OUT_MANIFEST), JSON.stringify(manifest, null, 2) + '\n')

console.log('W36 content built: quests=' + content.quests.length + ' interactions=' + content.interactions.length + ' codex=' + content.codex.length + ' items=' + content.items.length + ' regions=' + content.regions.length)
console.log('  new POIs=' + pois.length + ' byCategory=' + JSON.stringify(poisDoc.counts.byCategory))
console.log('  gapFill=' + added.length + ' sideInteractions=' + sideInteractions.length + ' baselinePts=' + baseLed.points.length)
console.log('  validateGameplayContent: 0 errors')
console.log('  files: content sha256=' + manifest.files.content.sha256.slice(0, 16) + ' bytes=' + manifest.files.content.bytes)