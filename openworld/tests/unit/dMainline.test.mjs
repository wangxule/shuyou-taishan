/**
 * D mainline content (task-75) — DESIGN-LEVEL four-chapter mainline 「一日登顶」.
 *
 * Covers: validateGameplayContent (0 errors), design-level markers, 4 chapters ↔ the
 * route-stations chapter groups, 26 stations → 26 stamps / 26 reach regions /
 * 26 seal + 26 stop interactions (every station has at least one required stop),
 * objective references, chapter chain, a full controller playthrough (26 stages,
 * 4 quests, all codex reachable), ahead-walk gating, save/load resume, and
 * id-namespace isolation from the C street slice.
 *
 * Design-level only: s anchors are nominal arc-s mirrored from route-stations.json
 * stations[].s — NOT surveyed anchors, NOT sNearestCurrent. See docs/plans/D-mainline-content.md.
 * Run: node --experimental-strip-types --test tests/unit/dMainline.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { validateGameplayContent } from '../../src/gameplay/index.ts'
import { GameplayController } from '../../src/ui/gameplayController.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CONTENT = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'd-mainline.content.json'), 'utf8'))
const ROUTE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'route-stations.json'), 'utf8'))
const STATIONS = ROUTE.stations
const STATION = new Map(STATIONS.map((s) => [s.id, s]))
const ROUTE_CHAPTERS = ['山麓', '红门幽境', '中天云梯', '岱顶天街']
const EPS = 0.0015

const clone = (v) => JSON.parse(JSON.stringify(v))
const newController = (initialS = 0) => new GameplayController({ content: clone(CONTENT), initialS })

/** Resolve the station covered by a quest stage via its required seal objective. */
function stationIdOfStage(stage) {
  const sealObj = stage.objectives.filter((o) => o.kind === 'interact' && /^int\.d\..+\.seal$/.test(o.target))
  assert.equal(sealObj.length, 1, 'stage ' + stage.id + ' needs exactly one seal objective')
  return sealObj[0].target.slice('int.d.'.length, -'.seal'.length)
}

/** Linear 26-stage plan across the 4 quests, in route-station order. */
const STAGE_PLAN = []
CONTENT.quests.forEach((quest, qi) => {
  quest.stages.forEach((stage, si) => {
    const sid = stationIdOfStage(stage)
    STAGE_PLAN.push({ quest, qi, si, station: STATION.get(sid), sid })
  })
})

const stampsByStation = new Map(CONTENT.stamps.map((s) => [s.stationId, s]))
const interactionsById = new Map(CONTENT.interactions.map((i) => [i.id, i]))
const dialoguesById = new Map(CONTENT.dialogues.map((d) => [d.id, d]))
const codexById = new Map(CONTENT.codex.map((c) => [c.id, c]))

/** Play the current dialogue to completion: first available choice, else advance. */
function playDialogue(c) {
  for (let guard = 0; guard < 100; guard++) {
    const view = c.snapshot().dialogue
    if (!view) return
    if (view.choices.length > 0) {
      const choice = view.choices.find((ch) => ch.available)
      assert.ok(choice, 'no available choice at ' + view.nodeId + ' (' + view.dialogueId + ')')
      const res = c.choose(choice.id)
      assert.equal(res.ok, true, JSON.stringify(res))
    } else {
      const res = c.advanceDialogue()
      assert.equal(res.ok, true, JSON.stringify(res))
    }
  }
  throw new Error('dialogue did not finish within 100 steps')
}

/** One station stage: arrive at the station s, then use prompts until the stage advances. */
function playStage(c, plan) {
  const { quest, qi, si, station } = plan
  c.setS(station.s)
  for (let guard = 0; guard < 20; guard++) {
    const qs = c.runtime.state.quests[quest.id]
    if (!qs || qs.status !== 'active' || qs.stage !== si) break
    const before = JSON.stringify(c.snapshot().prompt)
    const out = c.interact()
    assert.equal(out.ok, true, '[' + station.id + ' stage ' + si + '] interact failed: ' + JSON.stringify(out) + ' prompt=' + before)
    playDialogue(c)
  }
  const qs = c.runtime.state.quests[quest.id]
  assert.ok(qs, 'quest state exists for ' + quest.id)
  if (si < quest.stages.length - 1) {
    assert.equal(qs.status, 'active')
    assert.equal(qs.stage, si + 1, station.id + ': stage should advance')
  } else {
    assert.equal(qs.status, 'completed', station.id + ': last stage completes the chapter')
    if (qi < CONTENT.quests.length - 1) {
      const next = CONTENT.quests[qi + 1]
      assert.equal(c.runtime.state.quests[next.id].status, 'active', next.id + ' starts on chapter completion')
      assert.equal(c.runtime.state.quests[next.id].stage, 0)
    }
  }
}

function playMainline(c, from = 0) {
  for (let i = from; i < STAGE_PLAN.length; i++) playStage(c, STAGE_PLAN[i])
}

// ===========================================================================
// 1. schema-level validation
// ===========================================================================

test('d-mainline: validateGameplayContent returns zero errors and the runtime constructs', () => {
  assert.deepEqual(validateGameplayContent(CONTENT), [])
  const c = newController(0)
  assert.equal(c.runtime.state.quests[CONTENT.quests[0].id].status, 'active')
  assert.equal(c.runtime.state.quests[CONTENT.quests[0].id].stage, 0)
  assert.equal(c.runtime.state.inventory['item.d.permit'], 1)
})

test('d-mainline: top-level shape and id namespace (240 unique ids, no collision with C slice)', () => {
  assert.deepEqual(Object.keys(CONTENT).sort(), ['$comment', 'codex', 'dialogues', 'interactions', 'items', 'quests', 'regions', 'stamps'])
  assert.equal(CONTENT.quests.length, 4)
  assert.equal(CONTENT.stages, undefined)
  assert.equal(CONTENT.stamps.length, 26)
  assert.equal(CONTENT.regions.length, 26)
  assert.equal(CONTENT.items.length, 7)
  assert.equal(CONTENT.interactions.length, 59)
  assert.equal(CONTENT.dialogues.length, 33)
  assert.equal(CONTENT.codex.length, 85)
  const all = []
  for (const key of ['items', 'codex', 'stamps', 'regions', 'quests', 'dialogues', 'interactions']) {
    for (const entry of CONTENT[key]) all.push(entry.id)
  }
  assert.equal(all.length, 240)
  assert.equal(new Set(all).size, 240, 'ids are globally unique')
  for (const id of all) assert.match(id, /^(?:dmain\.|item\.d\.|[a-z]+\.d\.)/, 'unexpected id namespace: ' + id)

  const cSlice = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
  const cIds = new Set()
  for (const key of ['items', 'codex', 'stamps', 'regions', 'quests', 'dialogues', 'interactions']) {
    for (const entry of cSlice[key] ?? []) cIds.add(entry.id)
  }
  const overlap = all.filter((id) => cIds.has(id))
  assert.deepEqual(overlap, [], 'd-mainline ids must not collide with the C street slice ids')
  // the D content is a standalone document: no references into cslice.* ids
  const text = JSON.stringify(CONTENT)
  assert.equal(text.includes('cslice'), false)
})

test('d-mainline: all entities are explicitly design-level; no measured anchor is claimed', () => {
  const comment = CONTENT.$comment
  assert.ok(comment.includes('设计级'))
  assert.ok(comment.includes('非实测'))
  assert.ok(comment.includes('不是测绘实测锚点'))
  assert.ok(comment.includes('sNearestCurrent'))
  for (const key of ['items', 'codex', 'stamps', 'regions', 'quests', 'dialogues', 'interactions']) {
    assert.ok(Array.isArray(CONTENT[key]) && CONTENT[key].length > 0, key)
    for (const entry of CONTENT[key]) assert.equal(entry.designLevel, true, key + ' ' + entry.id + ' must carry designLevel:true')
  }
  for (const c of CONTENT.codex) assert.ok(c.name.includes('设计级'), 'codex name must say 设计级: ' + c.id)
  for (const s of CONTENT.stamps) assert.ok(s.name.includes('设计级'), 'stamp name must say 设计级: ' + s.id)
  for (const q of CONTENT.quests) {
    assert.ok(q.chapter.includes('设计级'), q.id + ' chapter must say 设计级')
    assert.ok(q.chapter.includes('一日登顶'), q.id + ' chapter names the mainline')
  }
  // No trust-me field: this file never claims a measured confidence/source.
  assert.equal(/\bmeasured\b/i.test(JSON.stringify(CONTENT)), false)
  assert.equal(JSON.stringify(CONTENT).includes('confidence'), false)
})

// ===========================================================================
// 2. stations: 26/26 coverage from route-stations.json
// ===========================================================================

test('d-mainline: anchors mirror the 26 route-stations arc s (design-level; NOT sNearestCurrent)', () => {
  assert.equal(STATIONS.length, 26)
  assert.deepEqual(STATIONS.map((s) => s.id), STAGE_PLAN.map((p) => p.station.id), 'stages cover the 26 stations in route order')
  for (const st of STATIONS) {
    const stamp = stampsByStation.get(st.id)
    assert.ok(stamp, 'stamp for ' + st.id)
    assert.equal(stamp.id, 'stamp.d.' + st.id)
    assert.ok(Math.abs(stamp.s - st.s) <= EPS, 'stamp.s mirrors route-stations stations[].s for ' + st.id)
    assert.equal(stamp.codexId, 'codex.d.station.' + st.id)
    assert.ok(stamp.name.includes(st.name), 'stamp name contains the station name: ' + st.id)
    const region = CONTENT.regions.find((r) => r.id === 'region.d.' + st.id)
    assert.ok(region, 'region for ' + st.id)
    assert.ok(Math.abs(region.s - st.s) <= EPS, 'region.s mirrors stations[].s for ' + st.id)
  }
  // s is the nominal arc s, not the nearest-point sNearestCurrent (they differ on several stations)
  const differs = STATIONS.filter((s) => Math.abs(s.s - s.sNearestCurrent) > 1)
  assert.ok(differs.length > 0, 's and sNearestCurrent are different fields in route-stations.json')
  for (const st of differs) {
    const stamp = stampsByStation.get(st.id)
    assert.ok(Math.abs(stamp.s - st.sNearestCurrent) > 1, 'anchor must follow nominal s, not sNearestCurrent: ' + st.id)
  }
})

test('d-mainline: 26 stamps, 26 reach regions, 26 seal + 26 stop interactions, one of each per station', () => {
  assert.equal(CONTENT.stamps.length, 26)
  assert.deepEqual([...stampsByStation.keys()].sort(), STATIONS.map((s) => s.id).sort())
  assert.equal(CONTENT.regions.length, 26)
  assert.deepEqual(CONTENT.regions.map((r) => r.id), STATIONS.map((s) => 'region.d.' + s.id))

  const seals = CONTENT.interactions.filter((i) => i.id.endsWith('.seal'))
  const stops = CONTENT.interactions.filter((i) => i.id.endsWith('.stop'))
  assert.equal(seals.length, 26)
  assert.equal(stops.length, 26)
  assert.deepEqual(seals.map((i) => i.id), STATIONS.map((s) => 'int.d.' + s.id + '.seal'))
  assert.deepEqual(stops.map((i) => i.id), STATIONS.map((s) => 'int.d.' + s.id + '.stop'))

  for (const st of STATIONS) {
    const seal = interactionsById.get('int.d.' + st.id + '.seal')
    const stop = interactionsById.get('int.d.' + st.id + '.stop')
    assert.equal(seal.kind, 'stamp')
    assert.equal(seal.once, true)
    assert.ok(Math.abs(seal.s - st.s) <= EPS, 'seal.s mirrors station s for ' + st.id)
    assert.equal(seal.effects.filter((e) => e.type === 'addStamp').length, 1)
    assert.equal(seal.effects.find((e) => e.type === 'addStamp').id, 'stamp.d.' + st.id)
    assert.ok(seal.conditions.some((c) => c.type === 'quest' && c.questId && c.stage !== undefined), 'seal is stage-gated for ' + st.id)

    assert.equal(stop.kind, 'inspect')
    assert.equal(stop.once, true)
    assert.ok(Math.abs(stop.s - st.s) <= EPS, 'stop.s mirrors station s for ' + st.id)
    assert.ok(stop.dialogue, 'stop has a story dialogue: ' + st.id)
    const dlg = dialoguesById.get(stop.dialogue)
    assert.ok(dlg, 'stop dialogue exists: ' + st.id)
    assert.ok(dlg.nodes.length >= 2, 'stop dialogue is a real 2-node stop: ' + st.id)
    assert.equal(dlg.nodes[0].id, dlg.start)
  }
} )

test('d-mainline: every station stage requires its own stop (and seal); reach except the start station', () => {
  assert.equal(STAGE_PLAN.length, 26)
  let reachCount = 0
  let interactCount = 0
  let talkCount = 0
  for (const { quest, qi, si, sid, station } of STAGE_PLAN) {
    const stage = quest.stages[si]
    const required = stage.objectives.filter((o) => o.optional !== true)
    const stopObj = required.find((o) => o.kind === 'interact' && o.target === 'int.d.' + sid + '.stop')
    const sealObj = required.find((o) => o.kind === 'interact' && o.target === 'int.d.' + sid + '.seal')
    assert.ok(stopObj, sid + ': every station stage has a REQUIRED stop objective (每站至少一处 stop)')
    assert.ok(sealObj, sid + ': every station stage has a REQUIRED seal objective')
    assert.equal(stopObj.optional, undefined)
    const reachObj = stage.objectives.find((o) => o.kind === 'reach')
    if (sid === 'daimiao') {
      assert.equal(reachObj, undefined, 'start station daimiao has no reach objective (initialS=0 is already inside its region)')
    } else {
      assert.ok(reachObj, sid + ': reach objective present')
      assert.equal(reachObj.target, 'region.d.' + sid)
    }
    for (const o of stage.objectives) {
      if (o.kind === 'reach') reachCount++
      else if (o.kind === 'interact') interactCount++
      else if (o.kind === 'talk') talkCount++
      else assert.fail('unexpected objective kind: ' + o.kind)
    }
    // descriptive copy is present on every objective
    for (const o of stage.objectives) assert.ok(typeof o.description === 'string' && o.description.length > 0, 'description for ' + o.id)
  }
  assert.equal(reachCount, 25)
  assert.equal(interactCount, 52)
  assert.equal(talkCount, 5)
  assert.equal(reachCount + interactCount + talkCount, 82)
})

test('d-mainline: all objective targets resolve to content entities and every required objective is event-reachable', () => {
  const regionIds = new Set(CONTENT.regions.map((r) => r.id))
  const interactionIds = new Set(CONTENT.interactions.map((i) => i.id))
  const npcIds = new Set(CONTENT.dialogues.filter((d) => typeof d.npc === 'string').map((d) => d.npc))
  for (const quest of CONTENT.quests) {
    for (const stage of quest.stages) {
      for (const o of stage.objectives) {
        if (o.kind === 'reach') assert.ok(regionIds.has(o.target), 'reach target region: ' + o.target)
        if (o.kind === 'interact') {
          assert.ok(interactionIds.has(o.target), 'interact target: ' + o.target)
          const inter = interactionsById.get(o.target)
          // Do not consume a one-shot interaction the stage actually needs in an unreachable way:
          // every required interact objective uses an interaction that exists and is stage-gated (seal/stop).
          assert.ok(inter.conditions && inter.conditions.some((c) => c.type === 'quest'), 'stage-gated interaction: ' + o.target)
        }
        if (o.kind === 'talk') {
          assert.ok(npcIds.has(o.target), 'talk target npc: ' + o.target)
          const dlg = CONTENT.dialogues.find((d) => d.npc === o.target)
          assert.ok(dlg, 'dialogue for npc ' + o.target)
          const talkInt = CONTENT.interactions.find((i) => i.dialogue === dlg.id && i.kind === 'talk')
          assert.ok(talkInt, 'talk interaction for npc ' + o.target)
          assert.ok(Math.abs(talkInt.s - STATION.get(o.id.split('.')[1]).s) <= EPS)
        }
      }
    }
  }
  // NPC talk objectives use the 5 named mainline NPCs; 2 more NPCs are optional chats.
  const talkNpcs = new Set()
  for (const quest of CONTENT.quests) for (const stage of quest.stages) for (const o of stage.objectives) if (o.kind === 'talk') talkNpcs.add(o.target)
  assert.equal(talkNpcs.size, 5)
  for (const npc of talkNpcs) {
    const dlg = CONTENT.dialogues.find((d) => d.npc === npc)
    assert.ok(dlg.nodes.some((n) => Array.isArray(n.choices) && n.choices.length >= 2), 'talk has choices' )
  }
})

test('d-mainline: 4 chapters map 1:1 to route-stations chapter groups (山麓/红门幽境/中天云梯/岱顶天街)', () => {
  assert.deepEqual([...new Set(STATIONS.map((s) => s.chapter))], ROUTE_CHAPTERS)
  assert.equal(CONTENT.quests.length, 4)
  ROUTE_CHAPTERS.forEach((rc, qi) => {
    const quest = CONTENT.quests[qi]
    const expected = STATIONS.filter((s) => s.chapter === rc).map((s) => s.id)
    const actual = quest.stages.map(stationIdOfStage)
    assert.deepEqual(actual, expected, 'quest ' + quest.id + ' covers route chapter ' + rc)
    assert.ok(quest.chapter.includes(rc), 'quest chapter names route chapter ' + rc)
    assert.ok(quest.chapter.includes('一日登顶'))
    assert.ok(quest.chapter.includes('设计级'))
    assert.ok(quest.description.includes('设计级') || quest.description.length > 20, 'quest ' + quest.id + ' has a description')
  })
  assert.deepEqual(CONTENT.quests.map((q) => q.stages.length), [4, 6, 10, 6])
  assert.deepEqual(CONTENT.quests.map((q) => q.id), ['dmain.ch1.shanlu', 'dmain.ch2.hongmen', 'dmain.ch3.yunti', 'dmain.ch4.daiding'])
  assert.deepEqual(CONTENT.quests.map((q) => q.title), ['第一章 · 山麓晨钟', '第二章 · 红门松石', '第三章 · 云梯天险', '第四章 · 岱顶日出'])
})

test('d-mainline: chapter chain is gated — only ch1 autoStarts, each onComplete starts the next, ch4 closes with flags', () => {
  const [q1, q2, q3, q4] = CONTENT.quests
  assert.equal(q1.autoStart, true)
  for (const q of [q2, q3, q4]) assert.notEqual(q.autoStart, true)
  assert.ok(q1.onStart.some((e) => e.type === 'giveItem' && e.id === 'item.d.permit'))
  for (const [i, q] of CONTENT.quests.entries()) {
    if (i < 3) {
      const next = CONTENT.quests[i + 1]
      assert.ok(q.onComplete.some((e) => e.type === 'startQuest' && e.questId === next.id), q.id + ' onComplete starts ' + next.id)
      assert.ok(q.onComplete.some((e) => e.type === 'unlockCodex' && e.id === 'codex.d.chapter.' + (i + 1)))
    } else {
      assert.equal(q.onComplete.some((e) => e.type === 'startQuest'), false)
      assert.ok(q.onComplete.some((e) => e.type === 'setFlag' && e.id === 'dmain.complete'))
      assert.ok(q.onComplete.some((e) => e.type === 'giveItem' && e.id === 'item.d.ribbon'))
    }
  }
  assert.equal(CONTENT.quests[0].onStart.length > 0, true)
  for (const q of CONTENT.quests.slice(1)) assert.ok(Array.isArray(q.onStart) && q.onStart.length > 0)
})

test('d-mainline: 35 inscription + 14 tree codex entries (49 ≥ 36) plus 26 station / 6 culture / 4 chapter', () => {
  const byCat = {}
  for (const c of CONTENT.codex) byCat[c.category] = (byCat[c.category] ?? 0) + 1
  assert.deepEqual(byCat, { station: 26, inscription: 35, tree: 14, culture: 6, chapter: 4 })
  assert.ok(byCat.inscription + byCat.tree >= 36, '≥36 石刻/题刻与古树名木 entries')
  for (const c of CONTENT.codex) assert.ok(c.description && c.description.length >= 20, c.id + ' has description')
})

// ===========================================================================
// 3. full golden path via the real GameplayController
// ===========================================================================

test('d-mainline: full golden path — 4 chapters, 26 stages, 26 stamp stops, 85 codex all reachable', () => {
  const c = newController(0)
  assert.equal(c.runtime.state.quests[CONTENT.quests[0].id].status, 'active')
  assert.equal(c.runtime.state.inventory['item.d.permit'], 1)
  playMainline(c, 0)

  const state = c.runtime.state
  for (const q of CONTENT.quests) assert.equal(state.quests[q.id].status, 'completed', q.id + ' completed')
  assert.equal(state.stamps.length, 26)
  for (const st of STATIONS) assert.ok(state.stamps.includes('stamp.d.' + st.id), 'stamp ' + st.id)
  assert.equal(state.quests[CONTENT.quests[3].id].stage, CONTENT.quests[3].stages.length - 1)
  assert.equal(state.flags['dmain.complete'], true)
  assert.equal(state.flags['dmain.sunrise'], true)
  assert.equal(state.counters['dmain.chapters'], 4)
  assert.equal(state.counters['dmain.mainline.completions'], 1)
  for (const flag of ['dmain.ch1.done', 'dmain.ch2.done', 'dmain.ch3.done', 'dmain.ch4.done']) assert.equal(state.flags[flag], true, flag)

  // rewards along the way
  assert.equal(state.inventory['item.d.permit'], 1)
  assert.equal(state.inventory['item.d.rubbing'], 1)
  assert.equal(state.inventory['item.d.spring'], 1)
  assert.equal(state.inventory['item.d.sachet'], 1)
  assert.equal(state.inventory['item.d.postcard'], 1)
  assert.equal(state.inventory['item.d.ribbon'], 1)
  assert.equal(state.inventory['item.d.tea'], undefined, 'tea comes from the optional 快活三里 chat')

  // 5 required NPC talks were completed (talk objectives need dialogue natural end + markTalked)
  const talked = new Set(state.talked)
  for (const npc of ['npc.d.daimiao.keeper', 'npc.d.jingshiyu.keeper', 'npc.d.zhongtianmen.porter', 'npc.d.bixiaci.attendant', 'npc.d.riguanfeng.watcher']) {
    assert.ok(talked.has(npc), 'talked ' + npc)
  }
  assert.equal(state.talked.length, 5)

  // after the main path only the 2 optional-chat codex entries remain
  const missing = CONTENT.codex.filter((c2) => !state.codex.includes(c2.id)).map((c2) => c2.id).sort()
  assert.deepEqual(missing, ['codex.d.culture.tea', 'codex.d.culture.tianjie'])
  assert.equal(state.codex.length, CONTENT.codex.length - 2)

  // optional chats: two extra talk stops at station s (+1.5 m), each unlocks a culture codex
  for (const [sid, codexId] of [['kuaihuosanli', 'codex.d.culture.tea'], ['tianjie', 'codex.d.culture.tianjie']]) {
    c.setS(STATION.get(sid).s)
    const prompt = c.snapshot().prompt
    assert.ok(prompt, 'chat prompt at ' + sid)
    assert.equal(prompt.id, 'int.d.' + sid + '.chat')
    assert.equal(prompt.available, true)
    const out = c.interact()
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.ok(c.snapshot().dialogue, 'chat dialogue starts at ' + sid)
    playDialogue(c)
    assert.ok(c.runtime.state.codex.includes(codexId), 'chat unlocks ' + codexId)
  }
  assert.equal(c.runtime.state.inventory['item.d.tea'], 1)
  assert.equal(c.runtime.state.codex.length, CONTENT.codex.length)
  assert.equal(c.runtime.state.talked.length, 7)
  for (const c2 of CONTENT.codex) assert.ok(c.runtime.state.codex.includes(c2.id), 'codex reachable: ' + c2.id)
})

test('d-mainline: ahead-walk gating — a later station seal is blocked (hint, no state change), then still completable', () => {
  const c = newController(0)
  c.setS(STATION.get('daizongfang').s)
  const p = c.snapshot().prompt
  assert.ok(p, 'blocked prompt is shown')
  assert.equal(p.id, 'int.d.daizongfang.seal')
  assert.equal(p.available, false)
  assert.equal(p.reason, 'conditions')
  const blocked = c.interact()
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'conditions')
  assert.match(blocked.hint, /第 2 站/)
  assert.equal(c.runtime.state.stamps.length, 0)
  assert.equal(c.runtime.state.quests[CONTENT.quests[0].id].stage, 0)
  // walking back to the start still allows the full mainline (no state was burnt)
  c.setS(0)
  playMainline(c, 0)
  assert.equal(c.runtime.state.stamps.length, 26)
  for (const q of CONTENT.quests) assert.equal(c.runtime.state.quests[q.id].status, 'completed')
})

test('d-mainline: save → load mid-quest resumes at the same stage and finishes (cuts at ch2 start, ch3 mid, ch4 start)', () => {
  for (const cut of [4, 11, 20]) {
    const c = newController(0)
    for (let i = 0; i < cut; i++) playStage(c, STAGE_PLAN[i])
    assert.ok(c.runtime.state.stamps.length > 0)
    const saved = JSON.parse(JSON.stringify(c.saveState()))
    const resumeS = STATIONS[cut - 1].s
    const c2 = new GameplayController({ content: clone(CONTENT), initialS: resumeS })
    c2.loadState(saved)
    const plan = STAGE_PLAN[cut]
    assert.equal(c2.runtime.state.quests[plan.quest.id].status, 'active', 'resume cut ' + cut)
    assert.equal(c2.runtime.state.quests[plan.quest.id].stage, plan.si, 'resume cut ' + cut + ' stage')
    playMainline(c2, cut)
    for (const q of CONTENT.quests) assert.equal(c2.runtime.state.quests[q.id].status, 'completed', 'resume cut ' + cut + ' ' + q.id)
    assert.equal(c2.runtime.state.stamps.length, 26, 'resume cut ' + cut + ' stamps')
    assert.equal(new Set(c2.runtime.state.stamps).size, 26)
    assert.equal(c2.runtime.state.codex.length, CONTENT.codex.length - 2)
  }
})

test('d-mainline: repeat interactions are idempotent — 26 unique stamps, no duplicate dialogue/talk state after re-talk', () => {
  const c = newController(0)
  playMainline(c, 0)
  const stampCount = c.runtime.state.stamps.length
  // talk interaction is repeatable by design (not once); revisiting must not re-award stamps/codex
  c.setS(STATION.get('riguanfeng').s)
  const prompt = c.snapshot().prompt
  assert.ok(prompt, 'post-game prompt at 日观峰 is the repeatable talk')
  assert.equal(prompt.id, 'int.d.riguanfeng.talk')
  const out = c.interact()
  assert.equal(out.ok, true, JSON.stringify(out))
  playDialogue(c)
  assert.equal(c.runtime.state.stamps.length, stampCount)
  assert.equal(new Set(c.runtime.state.stamps).size, 26)
})
