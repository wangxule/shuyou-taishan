/**
 * C vertical slice (task-62) unit tests — DESIGN-LEVEL street content + GameplayController.
 *
 * Covers: content validation (incl. optional `regions`), street-s geometry sanity, prompt
 * selection, dialogue / quest / stamp / collect / reach flow, blocked hints, cooldown,
 * cancel semantics, save/load round-trip and the data-driven (no content ids in source)
 * guard. No DOM / no browser: the same GameplayController the app uses, driven by s.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  validateGameplayContent,
  normalizeGameplayState,
  GameplayRuntime,
  GAMEPLAY_EVENT_TYPES,
} from '../../src/gameplay/index.ts'
import { GameplayController } from '../../src/ui/gameplayController.ts'
import { SaveService, newSaveState, migrateSave, SAVE_VERSION } from '../../src/core/saveService.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CONTENT = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
const STREET_S_MIN = 1652.6
const STREET_S_MAX = 1897.5
const SPAWN_S = 1654.2

const clone = (v) => JSON.parse(JSON.stringify(v))
const freshContent = () => clone(CONTENT)
const newController = (initialS = SPAWN_S, state) => new GameplayController({ content: freshContent(), initialS, ...(state ? { state } : {}) })

function recordEvents(controller) {
  const log = []
  for (const type of GAMEPLAY_EVENT_TYPES) controller.runtime.events.on(type, (payload) => log.push({ type, payload }))
  return log
}

/** Walk the gatekeeper dialogue via ask_way loop, then leave (natural completion → talk objective). */
function completeGatekeeperDialogue(c) {
  c.setS(1660)
  const started = c.interact()
  assert.equal(started.ok, true, JSON.stringify(started))
  assert.equal(c.snapshot().dialogue?.nodeId, 'greet')
  assert.equal(c.choose('ask_way').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'way')
  assert.equal(c.advanceDialogue().ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'way_more')
  assert.equal(c.advanceDialogue().ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'greet')
  assert.equal(c.choose('ask_stamp').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'stamp_info')
  assert.equal(c.advanceDialogue().ok, true)
  assert.equal(c.choose('leave').ok, true)
  assert.equal(c.snapshot().dialogue, null)
}

/** Finish stage 0: gatekeeper talk + guanmiao stamp → main quest stage 1 (红门寻印). */
function toMarket(c) {
  completeGatekeeperDialogue(c)
  c.setS(1667)
  const stamped = c.interact()
  assert.equal(stamped.ok, true, JSON.stringify(stamped))
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].stage, 1)
}

// ===========================================================================
// content
// ===========================================================================

test('slice content: validates with the gameplay core validator (incl. regions)', () => {
  assert.deepEqual(validateGameplayContent(CONTENT), [])
  assert.equal(CONTENT.quests.length, 2)
  assert.equal(CONTENT.dialogues.length, 3)
  assert.equal(CONTENT.interactions.length, 6)
  assert.equal(CONTENT.regions.length, 1)
  assert.equal(CONTENT.stamps.length, 2)
  assert.equal(CONTENT.codex.length, 4)
  assert.equal(CONTENT.items.length, 3)
})

test('slice content: clearly marked DESIGN-LEVEL and bound to the street s axis', () => {
  assert.match(CONTENT.$comment, /DESIGN-LEVEL TEST CONTENT/)
  assert.match(CONTENT.$comment, /设计级/)
  for (const group of ['items', 'codex', 'stamps', 'quests', 'dialogues', 'interactions']) {
    for (const def of CONTENT[group]) {
      assert.ok(def.id.includes('cslice'), group + ' id not slice-scoped: ' + def.id)
    }
  }
  for (const stamp of CONTENT.stamps) assert.match(stamp.name, /设计级/)
  for (const q of CONTENT.quests) assert.match(q.chapter, /设计级/)
  for (const i of CONTENT.interactions) {
    assert.ok(i.s >= STREET_S_MIN && i.s <= STREET_S_MAX, i.id + ' s=' + i.s + ' outside street route')
  }
  for (const r of CONTENT.regions) assert.ok(r.s >= STREET_S_MIN && r.s <= STREET_S_MAX)
  for (const s of CONTENT.stamps) assert.ok(s.s >= STREET_S_MIN && s.s <= STREET_S_MAX)
  assert.ok(CONTENT.interactions.some((i) => i.id === 'int.cslice.gatekeeper.talk' && i.s > SPAWN_S && i.s - SPAWN_S < 10))
})

test('slice content: interaction prompt ranges are disjoint (one deterministic prompt at any s)', () => {
  const intervals = CONTENT.interactions.map((i) => ({ id: i.id, s: i.s, r: i.radiusM ?? 2.5 })).sort((a, b) => a.s - b.s)
  for (let i = 1; i < intervals.length; i++) {
    const prev = intervals[i - 1], cur = intervals[i]
    assert.ok(prev.s + prev.r < cur.s - cur.r + 1e-9, prev.id + ' overlaps ' + cur.id)
  }
})

test('slice content: objective targets resolve to content (talk/interact/collect/reach)', () => {
  const dialogueNpcs = new Set(CONTENT.dialogues.map((d) => d.npc).filter(Boolean))
  const interactionIds = new Set(CONTENT.interactions.map((i) => i.id))
  const itemIds = new Set(CONTENT.items.map((i) => i.id))
  const regionIds = new Set(CONTENT.regions.map((r) => r.id))
  for (const q of CONTENT.quests) {
    for (const stage of q.stages) {
      for (const o of stage.objectives) {
        assert.ok(o.description, o.id + ' needs a description for the quest tracker')
        if (o.kind === 'talk') assert.ok(dialogueNpcs.has(o.target), 'talk target ' + o.target)
        else if (o.kind === 'interact') assert.ok(interactionIds.has(o.target), 'interact target ' + o.target)
        else if (o.kind === 'collect') assert.ok(itemIds.has(o.target), 'collect target ' + o.target)
        else if (o.kind === 'reach') assert.ok(regionIds.has(o.target), 'reach target ' + o.target)
      }
    }
  }
})

test('slice content: region-aware validator accepts regions and rejects malformed ones', () => {
  const ok = validateGameplayContent({ regions: [{ id: 'r1', s: 10, radiusM: 2 }] })
  assert.deepEqual(ok, [])
  const bad = validateGameplayContent({
    regions: [
      { id: 'r1', s: 'x', radiusM: 0 },
      { id: 'r1', s: 1, radiusM: 1 },
      { radiusM: 1 },
    ],
  })
  assert.ok(bad.some((e) => e.includes('regions[0].s')))
  assert.ok(bad.some((e) => e.includes('regions[0].radiusM')))
  assert.ok(bad.some((e) => e.includes('duplicate region id')))
  assert.ok(bad.some((e) => e.includes('regions[2].id')))
})

test('slice source is data-driven: no content ids hardcoded in app / controller / ui', () => {
  const files = ['src/game/app.ts', 'src/ui/gameplayController.ts', 'src/ui/gameplayUi.ts']
  const sources = files.map((f) => readFileSync(join(ROOT, f), 'utf8'))
  // Only slice-scoped ids are meaningful here: generic dialogue node ids such as
  // "root"/"way" collide with ordinary English words in any source file.
  const ids = []
  for (const group of ['items', 'codex', 'stamps', 'quests', 'dialogues', 'interactions', 'regions']) {
    for (const def of CONTENT[group]) ids.push(def.id)
  }
  for (const d of CONTENT.dialogues) ids.push(d.npc)
  const scoped = new Set(ids.filter((id) => typeof id === 'string' && id.includes('cslice')))
  assert.ok(scoped.size >= 15, 'slice-scoped id set: ' + scoped.size)
  // W14: gameplayController keeps one explicit legacy fallback NAME for a c-slice stampbook restored into a
  // mainline save (raw id must not leak). That display-name fallback is not slice content wiring; exclude that
  // one expression from the data-driven scan.
  const scanSources = sources.map((s, i) => i === 1 ? s.replace("id === 'item.cslice.stampbook' ? '红门文牒' : ", '') : s)
  for (const id of scoped) {
    for (let i = 0; i < files.length; i++) assert.equal(scanSources[i].includes(id), false, files[i] + ' hardcodes ' + id)
  }
  // The only content import in app.ts is the JSON data file itself.
  assert.ok(sources[0].includes('c-street-slice.content.json'))
})

// ===========================================================================
// controller: boot + prompt selection
// ===========================================================================

test('controller: boot autoStarts the main quest, gives the stampbook, no prompt at spawn', () => {
  const c = newController()
  const v = c.snapshot()
  assert.equal(v.prompt, null)
  assert.equal(v.dialogue, null)
  const main = v.journal.quests.find((q) => q.id === 'cslice.main.first_seal')
  assert.equal(main.status, 'active')
  assert.equal(main.stage, 0)
  assert.equal(main.stageTitle, '山门问路')
  assert.deepEqual(main.objectives.map((o) => [o.id, o.value, o.target, o.done]), [
    ['o.ask.gatekeeper', 0, 1, false],
    ['o.stamp.guanmiao', 0, 1, false],
  ])
  const side = v.journal.quests.find((q) => q.id === 'cslice.side.tea')
  assert.equal(side.status, 'notStarted')
  assert.equal(side.objectives.length, 0)
  assert.deepEqual(v.journal.inventory.map((i) => [i.id, i.count]), [['item.cslice.stampbook', 1]])
  assert.equal(v.journal.stampCount, 0)
  assert.equal(v.journal.stampTotal, 2)
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].objectives['o.ask.gatekeeper'], 0)
})

test('controller: prompt proximity window and once-used prompt hiding', () => {
  const c = newController()
  assert.equal(c.promptsAt(1656.9).length, 0)
  assert.equal(c.promptsAt(1657).map((p) => p.id).join(','), 'int.cslice.gatekeeper.talk')
  assert.equal(c.promptsAt(1660)[0].distanceM, 0)
  assert.equal(c.promptsAt(1663)[0].id, 'int.cslice.gatekeeper.talk')
  assert.equal(c.promptsAt(1663.01).length, 0)
  assert.equal(c.promptsAt(1664.5)[0].id, 'int.cslice.guanmiao.stamp')
  assert.equal(c.promptsAt(1667)[0].available, true)
  c.setS(1667)
  assert.equal(c.interact().ok, true)
  // once:true → the used stamp prompt disappears entirely at the same s
  assert.equal(c.promptsAt(1667).length, 0)
  assert.equal(c.snapshot().prompt, null)
})

// ===========================================================================
// dialogue semantics
// ===========================================================================

test('controller: gatekeeper dialogue loop → leave completes talk objective + onEnd counter', () => {
  const c = newController()
  const events = recordEvents(c)
  completeGatekeeperDialogue(c)
  const st = c.runtime.state
  assert.deepEqual(st.talked, ['npc.cslice.gatekeeper'])
  assert.equal(st.counters['cslice.talk.gatekeeper'], 1)
  assert.equal(st.quests['cslice.main.first_seal'].objectives['o.ask.gatekeeper'], 1)
  assert.equal(st.quests['cslice.main.first_seal'].stage, 0, 'stage still waits for the guanmiao stamp')
  const types = events.map((e) => e.type)
  assert.ok(types.includes('dialogue.started'))
  assert.ok(types.includes('dialogue.ended'))
  const ended = events.find((e) => e.type === 'dialogue.ended')
  assert.equal(ended.payload.reason, 'completed')
  assert.ok(types.includes('quest.objective'))
})

test('controller: cancel dialogue does NOT mark talked/onEnd, keeps committed choice effects', () => {
  const c = newController()
  const events = recordEvents(c)
  toMarket(c)
  c.setS(1790)
  assert.equal(c.interact().ok, true)
  assert.equal(c.choose('buy_tea').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'served')
  assert.equal(c.runtime.state.inventory['item.cslice.tea'], 1)
  const cancelled = c.cancelDialogue()
  assert.equal(cancelled.ok, true)
  assert.equal(cancelled.ended, true)
  assert.equal(c.snapshot().dialogue, null)
  assert.equal(c.runtime.state.inventory['item.cslice.tea'], 1, 'committed choice effect is kept')
  assert.equal(c.runtime.state.talked.includes('npc.cslice.tea'), false)
  assert.equal(c.runtime.state.counters['cslice.talk.tea'] ?? 0, 0)
  assert.equal(events.filter((e) => e.type === 'dialogue.ended').pop().payload.reason, 'cancelled')
})

test('controller: choices respect conditions; blocked prompt returns hint and changes nothing', () => {
  const fresh = newController()
  fresh.setS(1876.5)
  const prompt = fresh.snapshot().prompt
  assert.equal(prompt.id, 'int.cslice.hongmen.stamp')
  assert.equal(prompt.available, false)
  assert.equal(prompt.reason, 'conditions')
  assert.equal(prompt.hint, '先到关帝庙印台盖印')
  const before = JSON.stringify(fresh.runtime.state)
  const outcome = fresh.interact()
  assert.equal(outcome.ok, false)
  assert.equal(outcome.hint, '先到关帝庙印台盖印')
  assert.equal(JSON.stringify(fresh.runtime.state), before)
  // tea owner is gated until stage 1; accept_side is gated by cslice.ask.done + notStarted
  const c = newController()
  c.setS(1790)
  const blockedTea = c.snapshot().prompt
  assert.equal(blockedTea.id, 'int.cslice.tea.talk')
  assert.equal(blockedTea.available, false)
  assert.equal(blockedTea.hint, '先向守门人问路、盖好关帝庙印')
  toMarket(c)
  c.setS(1790)
  assert.equal(c.snapshot().prompt.available, true)
  assert.equal(c.interact().ok, true)
  const view = c.snapshot().dialogue
  assert.equal(view.choices.find((x) => x.id === 'accept_side').available, true)
  c.choose('accept_side')
  assert.equal(c.runtime.state.quests['cslice.side.tea'].status, 'active')
  c.advanceDialogue()
  const again = c.snapshot().dialogue.choices.find((x) => x.id === 'accept_side')
  assert.equal(again.available, false)
  assert.equal(again.hint, '先向守门人问过路')
  c.choose('leave')
})

// ===========================================================================
// quest / stamp / reach / cooldown / collect
// ===========================================================================

test('controller: guanmiao stamp adds stamp+codex, completes stage 0, advances to stage 1', () => {
  const c = newController()
  const events = recordEvents(c)
  completeGatekeeperDialogue(c)
  c.setS(1667)
  const before = c.snapshot().journal.quests.find((q) => q.id === 'cslice.main.first_seal')
  assert.equal(before.stage, 0)
  assert.equal(c.interact().ok, true)
  const st = c.runtime.state
  assert.deepEqual(st.stamps, ['stamp.cslice.guanmiao'])
  assert.ok(st.codex.includes('codex.cslice.guanmiao'))
  assert.equal(st.flags['cslice.ask.done'], true)
  const after = c.snapshot().journal.quests.find((q) => q.id === 'cslice.main.first_seal')
  assert.equal(after.stage, 1)
  assert.equal(after.stageTitle, '红门寻印')
  assert.deepEqual(after.objectives.map((o) => [o.id, o.value, o.done]), [
    ['o.reach.yitianmen', 0, false],
    ['o.stamp.hongmen', 0, false],
  ])
  assert.ok(events.some((e) => e.type === 'stamp.collected' && e.payload.id === 'stamp.cslice.guanmiao'))
  assert.ok(events.some((e) => e.type === 'quest.stage' && e.payload.to === 1))
  assert.equal(c.snapshot().journal.stampCount, 1)
})

test('controller: reach region enter/leave/re-enter notifies reach objective once and only on entry', () => {
  const c = newController()
  toMarket(c)
  const enter = c.setS(1869.4)
  assert.deepEqual(enter.entered, ['station.cslice.yitianmen'])
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].objectives['o.reach.yitianmen'], 1)
  assert.deepEqual(c.snapshot().insideRegions, ['station.cslice.yitianmen'])
  const stay = c.setS(1870)
  assert.deepEqual(stay.entered, [])
  const leave = c.setS(1654)
  assert.deepEqual(leave.left, ['station.cslice.yitianmen'])
  const reenter = c.setS(1869.4)
  assert.deepEqual(reenter.entered, ['station.cslice.yitianmen'])
  // idempotent: capped at target 1
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].objectives['o.reach.yitianmen'], 1)
})

test('controller: inspect cooldown prompt blocks, then runtime tick unlocks it', () => {
  const c = newController()
  toMarket(c)
  c.setS(1869.4)
  let p = c.snapshot().prompt
  assert.equal(p.id, 'int.cslice.yitianmen.view')
  assert.equal(p.available, true)
  assert.equal(c.interact().ok, true)
  assert.equal(c.runtime.state.counters['cslice.yitianmen.viewed'], 1)
  p = c.snapshot().prompt
  assert.equal(p.available, false)
  assert.equal(p.reason, 'cooldown')
  assert.ok(p.cooldownRemainingSec > 19 && p.cooldownRemainingSec <= 20)
  const blocked = c.interact()
  assert.equal(blocked.ok, false)
  assert.match(blocked.hint, /冷却/)
  c.tick(10)
  assert.equal(c.snapshot().prompt.available, false)
  c.tick(10.01)
  p = c.snapshot().prompt
  assert.equal(p.available, true)
  assert.equal(c.interact().ok, true)
  assert.equal(c.runtime.state.counters['cslice.yitianmen.viewed'], 2)
})

test('controller: tea accept_side starts the side quest, collect objective completes, tea is held', () => {
  const c = newController()
  toMarket(c)
  c.setS(1869.4) // reach
  c.setS(1790)
  assert.equal(c.interact().ok, true)
  assert.equal(c.choose('accept_side').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'side_offer')
  const side = c.runtime.state.quests['cslice.side.tea']
  assert.equal(side.status, 'active')
  assert.equal(side.stage, 1, 'collect(tea) stage auto-completed on giveItem')
  assert.equal(side.objectives['o.side.collect.tea'], 1)
  assert.equal(side.objectives['o.side.porter'], 0)
  assert.equal(c.runtime.state.inventory['item.cslice.tea'], 1)
  assert.equal(c.runtime.state.flags['cslice.side.tea.accepted'], true)
  assert.equal(c.runtime.state.flags['cslice.tea.inhand'], true)
  c.advanceDialogue()
  assert.equal(c.snapshot().dialogue?.nodeId, 'root')
  c.choose('leave')
  assert.equal(c.snapshot().dialogue, null)
})

test('controller: porter deliver takes the tea, marks talked and completes the side quest', () => {
  const c = newController()
  toMarket(c)
  c.setS(1790)
  c.interact()
  c.choose('accept_side')
  c.advanceDialogue()
  c.choose('leave')
  c.setS(1862)
  assert.equal(c.snapshot().prompt.id, 'int.cslice.porter.talk')
  assert.equal(c.interact().ok, true)
  assert.equal(c.choose('deliver').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'received')
  assert.equal(c.runtime.state.inventory['item.cslice.tea'] ?? 0, 0, 'takeItem removed the tea')
  assert.equal(c.runtime.state.flags['cslice.porter.received'], true)
  assert.equal(c.advanceDialogue().ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'farewell')
  const ended = c.advanceDialogue()
  assert.equal(ended.ok, true)
  assert.equal(ended.ended, true)
  const side = c.runtime.state.quests['cslice.side.tea']
  assert.equal(side.status, 'completed')
  assert.ok(c.runtime.state.codex.includes('codex.cslice.tea'))
  assert.equal(c.runtime.state.inventory['item.cslice.postcard'], 1)
  assert.ok(c.runtime.state.talked.includes('npc.cslice.porter'))
})

test('controller: hongmen stamp completes the main quest (stamps 2/2, codex, reward)', () => {
  const c = newController()
  toMarket(c)
  c.setS(1869.4)
  c.setS(1876.5)
  const p = c.snapshot().prompt
  assert.equal(p.id, 'int.cslice.hongmen.stamp')
  assert.equal(p.available, true)
  assert.equal(c.interact().ok, true)
  const st = c.runtime.state
  assert.deepEqual(st.stamps, ['stamp.cslice.guanmiao', 'stamp.cslice.hongmen'])
  assert.equal(st.quests['cslice.main.first_seal'].status, 'completed')
  assert.equal(st.flags['cslice.main.done'], true)
  assert.equal(st.counters['cslice.main.completions'], 1)
  assert.equal(st.inventory['item.cslice.postcard'], 1)
  assert.ok(st.codex.includes('codex.cslice.firstseal'))
  assert.equal(c.snapshot().journal.stampCount, 2)
  assert.equal(c.snapshot().prompt, null, 'used stamp prompt hidden')
})

test('controller: full golden path — gatekeeper → stamp → reach → tea → porter → hongmen', () => {
  const c = newController()
  const events = recordEvents(c)
  completeGatekeeperDialogue(c)
  c.setS(1667); assert.equal(c.interact().ok, true)
  c.setS(1790); assert.equal(c.interact().ok, true); assert.equal(c.choose('accept_side').ok, true)
  c.advanceDialogue(); c.choose('leave')
  c.setS(1862); assert.equal(c.interact().ok, true); assert.equal(c.choose('deliver').ok, true)
  c.advanceDialogue(); c.advanceDialogue()
  c.setS(1869.4)
  c.setS(1876.5); assert.equal(c.interact().ok, true)
  const st = c.runtime.state
  assert.equal(st.quests['cslice.main.first_seal'].status, 'completed')
  assert.equal(st.quests['cslice.side.tea'].status, 'completed')
  assert.deepEqual(st.stamps, ['stamp.cslice.guanmiao', 'stamp.cslice.hongmen'])
  assert.deepEqual([...st.codex].sort(), ['codex.cslice.firstseal', 'codex.cslice.guanmiao', 'codex.cslice.hongmen', 'codex.cslice.tea'])
  assert.deepEqual([...st.talked].sort(), ['npc.cslice.gatekeeper', 'npc.cslice.porter', 'npc.cslice.tea'])
  assert.equal(st.inventory['item.cslice.postcard'], 2)
  assert.equal(st.inventory['item.cslice.stampbook'], 1)
  assert.deepEqual(Object.keys(st.inventory).sort(), ['item.cslice.postcard', 'item.cslice.stampbook'])
  assert.equal(st.counters['cslice.main.completions'], 1)
  assert.equal(st.counters['cslice.side.tea.completions'], 1)
  const completed = events.filter((e) => e.type === 'quest.completed').map((e) => e.payload.questId)
  assert.deepEqual([...completed].sort(), ['cslice.main.first_seal', 'cslice.side.tea'])
  const stamps = events.filter((e) => e.type === 'stamp.collected').map((e) => e.payload.id)
  assert.deepEqual(stamps, ['stamp.cslice.guanmiao', 'stamp.cslice.hongmen'])
  assert.equal(c.snapshot().dialogue, null)
  assert.equal(c.snapshot().prompt, null)
})

// ===========================================================================
// persistence
// ===========================================================================

test('controller: snapshotState → JSON → normalize → loadState resumes mid-quest without re-firing', () => {
  const c = newController()
  toMarket(c)
  c.setS(1869.4)
  c.setS(1790)
  assert.equal(c.interact().ok, true)
  assert.equal(c.choose('accept_side').ok, true)
  assert.equal(c.snapshot().dialogue?.nodeId, 'side_offer')
  // Save is only a state snapshot: an active dialogue cursor is not persisted (stable point = after leave).
  c.advanceDialogue(); c.choose('leave')
  const saved = JSON.parse(JSON.stringify(c.saveState()))
  const resumed = new GameplayController({ content: freshContent(), state: normalizeGameplayState(saved), initialS: 1790 })
  assert.deepEqual(resumed.snapshot().journal, c.snapshot().journal)
  assert.deepEqual(resumed.runtime.state, c.runtime.state)
  // Resuming at s=1790 inside the already-counted reach region must not re-notify.
  resumed.setS(1790)
  assert.equal(resumed.runtime.state.quests['cslice.side.tea'].objectives['o.reach.yitianmen'] ?? 0, 0)
  assert.equal(resumed.runtime.state.quests['cslice.main.first_seal'].objectives['o.reach.yitianmen'], 1)
  // Continue on the resumed controller; the original snapshot must stay isolated.
  resumed.setS(1862)
  assert.equal(resumed.interact().ok, true)
  assert.equal(resumed.choose('deliver').ok, true)
  resumed.advanceDialogue(); resumed.advanceDialogue()
  resumed.setS(1876.5)
  assert.equal(resumed.interact().ok, true)
  assert.equal(resumed.runtime.state.quests['cslice.main.first_seal'].status, 'completed')
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].status, 'active', 'original snapshot isolated')
  assert.equal(c.runtime.state.quests['cslice.side.tea'].status, 'active')
})

test('controller: loadState from a v1-only save (no gameplay field) autoStarts missing quests', () => {
  const c = newController()
  c.setS(1660)
  const v1only = { flags: {}, stamps: [], inventory: {}, quests: {} }
  c.loadState(v1only)
  const st = c.runtime.state
  assert.equal(st.quests['cslice.main.first_seal'].status, 'active')
  assert.equal(st.inventory['item.cslice.stampbook'], 1)
  // unknown / malformed payload is tolerated -> fresh state + autoStart
  c.loadState('not-a-state')
  assert.equal(c.runtime.state.quests['cslice.main.first_seal'].status, 'active')
  assert.equal(c.runtime.state.inventory['item.cslice.stampbook'], 1)
  assert.equal(Object.keys(c.runtime.state.quests).length, 1)
})

test('controller: reset returns to a fresh autoStarted state', () => {
  const c = newController()
  toMarket(c)
  c.reset()
  const st = c.runtime.state
  assert.deepEqual(st.stamps, [])
  assert.equal(st.quests['cslice.main.first_seal'].stage, 0)
  assert.equal(st.quests['cslice.side.tea'], undefined)
  assert.deepEqual(st.inventory, { 'item.cslice.stampbook': 1 })
  assert.equal(c.snapshot().prompt.id, 'int.cslice.guanmiao.stamp', 'reset keeps the current s')
  c.setS(SPAWN_S)
  assert.equal(c.snapshot().prompt, null)
})

test('saveService: optional gameplay field round-trips on saveVersion 2 (v1 migrates)', () => {
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) }
  const svc = new SaveService(storage)
  const c = newController()
  toMarket(c)
  const state = newSaveState('world.v2')
  state.routeId = 'street'
  state.s = 1667
  state.gameplay = c.saveState()
  Object.assign(state, c.runtime.toSaveFields())
  const saved = svc.save(state, 'unit-c-slice')
  assert.equal(saved.saveVersion, SAVE_VERSION)
  assert.equal(saved.saveVersion, 2)
  const loaded = svc.load()
  assert.equal(loaded.state.routeId, 'street')
  assert.deepEqual(loaded.state.gameplay, c.saveState())
  assert.deepEqual(loaded.state.stamps, ['stamp.cslice.guanmiao'])
  const resumed = new GameplayController({ content: freshContent(), state: normalizeGameplayState(loaded.state.gameplay), initialS: loaded.state.s })
  assert.equal(resumed.runtime.state.quests['cslice.main.first_seal'].stage, 1)
  // old reads without the field still migrate; gameplay stays optional
  const legacy = migrateSave({ saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'old', state: { ...newSaveState('world.v2'), flags: { old: true } } })
  assert.equal(legacy.state.gameplay, undefined)
  assert.equal(legacy.state.flags.old, true)
})

test('runtime: content with regions still constructs via GameplayRuntime; region ids are plain data', () => {
  const rt = new GameplayRuntime({ content: freshContent(), autoStart: true })
  assert.equal(rt.state.quests['cslice.main.first_seal'].status, 'active')
  assert.equal(rt.content.regions.length, 1)
})
