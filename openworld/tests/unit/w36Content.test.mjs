/**
 * W36 route-life content (task-153) — union test.
 *
 * Covers:
 *  - validateGameplayContent(w36 content) == 0 errors
 *  - 8 new side quests (+2 existing C-slice) => 10 total side quests
 *  - design-level markers; full-arc-s anchors in [0, sMax]; unique ids; no d-mainline/c-slice collisions
 *  - every new side quest is completable end-to-end through GameplayController (take -> steps -> turn-in)
 *  - phase gating: step interactions are blocked before the quest is taken
 *  - all 80 full cells covered by the W36 density ledger, and the 100 m sliding-window test passes
 * Run: node --experimental-strip-types --test tests/unit/w36Content.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { validateGameplayContent } from '../../src/gameplay/index.ts'
import { GameplayController } from '../../src/ui/gameplayController.ts'
import { collectLedger, windowScan } from '../../scripts/audit-content-density.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const W36 = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'w36-route-life.content.json'), 'utf8'))
const POIS = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'w36-route-life.pois.json'), 'utf8'))
const DMAIN = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'd-mainline.content.json'), 'utf8'))
const CSLICE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
const CSLICE_EXTEND = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-slice-extend.json'), 'utf8'))
const PROFILE = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'generated', 'full-profile.json'), 'utf8'))
const WORLD = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'world.v4.json'), 'utf8'))
const S_MAX = PROFILE.lengthM

const clone = (v) => JSON.parse(JSON.stringify(v))
const newController = () => new GameplayController({ content: clone(W36), initialS: 0 })
const intById = new Map(W36.interactions.map((i) => [i.id, i]))

test('w36: validateGameplayContent returns zero errors', () => {
  assert.deepEqual(validateGameplayContent(W36), [])
})

test('w36: counts — 8 new side quests (2 existing C-slice => 10 total), 259 POIs, 297 interactions', () => {
  assert.equal(W36.quests.length, 8)
  assert.equal(W36.quests.every((q) => q.id.startsWith('w36.side.')), true)
  assert.equal(W36.quests.some((q) => q.autoStart === true), false, 'side quests never autoStart the mainline')
  assert.equal(POIS.pois.length, 259)
  assert.equal(W36.interactions.length, 297)
  assert.equal(W36.codex.length, 267)
  assert.equal(W36.items.length, 8)
  assert.equal(W36.regions.length, 2)
  const existingSide = [
    ...CSLICE.quests.filter((q) => q.id.includes('.side.')),
    ...CSLICE_EXTEND.gameplay.quests.filter((q) => q.id.includes('.side.')),
  ]
  assert.equal(existingSide.length, 2, '2 existing side quests: cslice.side.tea + cslice.side.market')
  assert.equal(existingSide.length + W36.quests.length, 10, '支线 total 2 existing + 8 new = 10')
})

test('w36: design-level markers, arc-s bounds, global id uniqueness and namespace isolation', () => {
  assert.ok(W36.$comment.includes('设计级'))
  for (const key of ['items', 'codex', 'quests', 'interactions', 'regions']) {
    for (const e of W36[key]) assert.equal(e.designLevel, true, key + ' ' + e.id + ' designLevel')
  }
  for (const it of W36.interactions) {
    assert.ok(it.s >= 0 && it.s <= S_MAX, 's in bounds: ' + it.id + ' ' + it.s)
    assert.ok(it.id.startsWith('int.w36.'))
    assert.ok(it.percept === 'see' || it.percept === 'hear' || it.percept === 'do' || it.percept === 'keep', 'percept ' + it.id)
  }
  const all = []
  for (const key of ['items', 'codex', 'quests', 'interactions', 'regions']) for (const e of W36[key]) all.push(e.id)
  assert.equal(new Set(all).size, all.length, 'W36 ids unique')
  const other = new Set()
  for (const c of [DMAIN, CSLICE]) for (const key of ['items', 'codex', 'stamps', 'regions', 'quests', 'dialogues', 'interactions']) for (const e of c[key] ?? []) other.add(e.id)
  const overlap = all.filter((id) => other.has(id))
  assert.deepEqual(overlap, [], 'no id collision with d-mainline / c-street-slice')
  for (const p of POIS.pois) {
    assert.ok(W36.interactions.some((i) => i.id === p.interactionId), 'poi interaction exists ' + p.id)
    assert.ok(W36.codex.some((c) => c.id === p.codexId), 'poi codex exists ' + p.id)
  }
})

test('w36: every new side quest is completable end-to-end via GameplayController (take -> steps -> turn-in)', () => {
  for (const q of W36.quests) {
    const c = newController()
    const stage0 = q.stages[0]
    const takeObj = stage0.objectives.find((o) => o.kind === 'interact')
    assert.ok(takeObj, q.id + ' stage0 interact')
    const takeInt = intById.get(takeObj.target)
    assert.ok(takeInt, 'take interaction exists')
    // blocked? no — take is available from notStarted
    c.setS(takeInt.s)
    let res = c.runtime.useInteraction(takeInt.id)
    assert.equal(res.ok, true, q.id + ' take: ' + JSON.stringify(res))
    assert.equal(c.runtime.state.quests[q.id].status, 'active')
    assert.equal(c.runtime.state.quests[q.id].stage, 1, q.id + ' -> stage 1 after take')

    // stage 1: steps in order
    for (const o of q.stages[1].objectives) {
      if (o.kind === 'reach') {
        c.setS(0)
        c.setS(o.target === 'region.w36.sunrise' ? 9840 : 1677)
        assert.equal(c.runtime.state.quests[q.id].objectives[o.id], 1, q.id + ' reach ' + o.target + ' objective done')
      } else {
        const it = intById.get(o.target)
        assert.ok(it, 'step interaction exists ' + o.target)
        c.setS(it.s)
        res = c.runtime.useInteraction(it.id)
        assert.equal(res.ok, true, q.id + ' step ' + it.id + ': ' + JSON.stringify(res))
      }
    }
    assert.equal(c.runtime.state.quests[q.id].stage, 2, q.id + ' -> stage 2 after steps')

    const turninObj = q.stages[2].objectives.find((o) => o.kind === 'interact')
    const turnin = intById.get(turninObj.target)
    c.setS(turnin.s)
    res = c.runtime.useInteraction(turnin.id)
    assert.equal(res.ok, true, q.id + ' turn-in: ' + JSON.stringify(res))
    assert.equal(c.runtime.state.quests[q.id].status, 'completed', q.id + ' completed')
    assert.equal(c.runtime.state.flags['w36.side.' + q.id.split('.')[2] + '.done'] === true, true, q.id + ' done flag')
    assert.ok(c.runtime.state.inventory[q.onComplete.find((e) => e.type === 'giveItem').id] >= 1, q.id + ' reward item')
    assert.ok(c.runtime.state.codex.includes(q.onComplete.find((e) => e.type === 'unlockCodex').id), q.id + ' reward codex')
  }
})

test('w36: phase gating — a step interaction is blocked before the quest is taken', () => {
  const q = W36.quests[0]
  const stepInt = intById.get(q.stages[1].objectives.find((o) => o.kind === 'interact').target)
  const c = newController()
  c.setS(stepInt.s)
  const before = c.runtime.useInteraction(stepInt.id)
  assert.equal(before.ok, false, 'step must be gated before take')
  const inline = c.runtime.quests.getDef(q.id)
  assert.ok(inline)
  assert.equal(c.runtime.state.quests[q.id], undefined, 'quest not started before take')
})

test('w36: density ledger passes 100 m sliding window test and covers all 80 full cells', () => {
  const led = collectLedger({ includeW36: true })
  const scan = windowScan(led.points, S_MAX)
  assert.equal(scan.pass, true, 'below3=' + scan.below3Windows + '/' + scan.windowCount + ' min=' + scan.minWindowCount)
  assert.ok(scan.minWindowCount >= 3)
  const fullCells = WORLD.routes.find((r) => r.id === 'full').cells
  const empty = fullCells.filter((c) => !led.points.some((p) => p.s >= c.s[0] && p.s < c.s[1]))
  assert.deepEqual(empty.map((c) => c.id), [], 'all 66 full cells must contain >= 1 ledger point')
  const ids = new Set(led.points.map((p) => p.id))
  assert.equal(ids.size, led.points.length, 'ledger ids unique')
})