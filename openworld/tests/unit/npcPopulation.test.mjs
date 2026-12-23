/**
 * E NPC population unit tests (task-80) — node:test, no browser, no engine.
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/npcPopulation.test.mjs
 *
 * Covers: roster structure (24 looks / 6 professions / 5 named / 30 slots),
 * validation, deterministic generator, look coverage, shift assignment,
 * 09:00-17:00 >= 12 street-visible coverage, LOD boundaries + hysteresis +
 * budgets + visible pool, avoidance steering, spawn spacing, and the bridge to
 * the existing npcSchedule core.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  NPC_ROSTER_SCHEMA_VERSION,
  NPC_POPULATION_VERSION,
  NPC_LOD_TIERS,
  STREET_VISIBLE_ACTIVITIES,
  NPC_AMBIENT_ID_PREFIX,
  validateNpcRoster,
  assertNpcRosterValid,
  generateNpcPopulation,
  normalizeNpcMinute,
  npcActivityAtMinute,
  getNpcActivityAt,
  isNpcStreetVisible,
  isNpcStreetVisibleAt,
  countNpcStreetVisible,
  buildNpcCoverage,
  classifyNpcLod,
  npcLodTierIndex,
  stabilizeNpcLodTier,
  buildNpcVisiblePool,
  npcStreetDistance,
  planNpcAvoidance,
  findNpcSpawnOverlaps,
  minNpcSpawnGap,
  toNpcScheduleBook,
  summarizeNpcPopulation,
} from '../../src/game/npcPopulation.ts'

import {
  NPC_ACTIVITIES,
  evaluateNpcSchedule,
  validateNpcSchedules,
  createNpcScheduleState,
  getNpcScheduleView,
  tickNpcSchedules,
} from '../../src/gameplay/npcSchedule.ts'

// ---------------------------------------------------------------------------
// Fixtures and helpers
// ---------------------------------------------------------------------------

const roster = JSON.parse(readFileSync(new URL('../../world-src/npc/e-npc-roster.json', import.meta.url), 'utf8'))
const cStreet = JSON.parse(
  readFileSync(new URL('../../world-src/gameplay/c-street-slice.content.json', import.meta.url), 'utf8'),
)
const POP = generateNpcPopulation(roster)
const AV = roster.avoidance

const clone = (value) => JSON.parse(JSON.stringify(value))
const at = (hour, minute = 0) => hour * 60 + minute
const near = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, 'expected ' + expected + ', got ' + actual)

function mutated(mutator) {
  const copy = clone(roster)
  mutator(copy)
  return validateNpcRoster(copy)
}

// ---------------------------------------------------------------------------
// 1. Roster data
// ---------------------------------------------------------------------------

test('roster: schema, targets and headline counts', () => {
  assert.deepEqual(validateNpcRoster(roster), [])
  assert.equal(roster.schemaVersion, NPC_ROSTER_SCHEMA_VERSION)
  assert.equal(roster.status, 'design-level')
  assert.equal(roster.targets.lookCount, 24)
  assert.equal(roster.targets.professionCount, 6)
  assert.equal(roster.targets.namedCount, 5)
  assert.equal(roster.targets.streetMarketMinConcurrentVisible, 12)
  assert.deepEqual(roster.targets.streetMarketSustainedWindow, ['09:00', '17:00'])

  assert.equal(roster.looks.length, 24)
  assert.equal(roster.professions.length, 6)
  assert.equal(roster.named.length, 5)
  assert.equal(roster.zones.length, 4)
  assert.equal(roster.zones.reduce((n, z) => n + z.slots.length, 0), 30)
  assert.equal(roster.shiftTemplates.length, 24)
  assert.equal(roster.population.size, 30)
  assert.equal(roster.population.namedCount, 5)
  assert.equal(roster.population.ambientCount, 25)
  assert.equal(
    Object.values(roster.population.distribution).reduce((a, b) => a + b, 0),
    roster.population.size,
  )
  assert.equal(new Set(roster.looks.map((l) => l.id)).size, 24)
  assert.equal(new Set(roster.professions.map((p) => p.id)).size, 6)
  assert.equal(new Set(roster.named.map((n) => n.npcId)).size, 5)
  assert.equal(new Set(roster.shiftTemplates.map((t) => t.id)).size, 24)
})

test('roster: 24 looks are distinct, each owned by one of 6 professions x 4', () => {
  const profIds = roster.professions.map((p) => p.id).sort()
  assert.deepEqual(profIds, ['food', 'guide', 'porter', 'tea', 'temple', 'vendor'])
  const seen = new Set()
  for (const prof of roster.professions) {
    assert.equal(prof.lookIds.length, 4, prof.id + ' should own exactly 4 looks')
    assert.equal(new Set(prof.lookIds).size, 4)
    for (const lookId of prof.lookIds) seen.add(lookId)
  }
  assert.equal(seen.size, 24)

  assert.equal(new Set(roster.looks.map((l) => l.silhouette)).size, 24, '24 distinct silhouettes')
  assert.equal(new Set(roster.looks.map((l) => l.palette.primary)).size, 24, '24 distinct primary colours')
  for (const look of roster.looks) {
    assert.ok(look.id.length > 0)
    assert.ok(look.label.length > 0)
    assert.equal(look.professionId, roster.professions.find((p) => p.lookIds.includes(look.id)).id)
    assert.ok(['female', 'male', 'youth'].includes(look.build))
    assert.ok(['teen', 'adult', 'elder'].includes(look.ageBand))
    assert.ok(look.heightM >= 1.3 && look.heightM <= 1.85, look.id + ' height ' + look.heightM)
    for (const key of ['primary', 'secondary', 'accent']) {
      assert.match(look.palette[key], /^#[0-9a-fA-F]{6}$/)
    }
    for (const part of ['head', 'top', 'bottom', 'shoes']) assert.ok(look.garments[part].length > 0)
    assert.ok(look.props.length >= 1)
    assert.ok(look.tags.length >= 1)
    assert.ok(look.silhouette.split(' · ').length >= 2, look.id + ' silhouette describes shape')
  }
  // named looks also carry the named tag
  for (const n of roster.named) {
    assert.ok(roster.looks.find((l) => l.id === n.lookId).tags.includes('named'), n.npcId)
  }
})

test('roster: 5 named NPCs bind valid looks, professions, slots and templates', () => {
  assert.equal(roster.named.length, 5)
  const slots = new Map(roster.zones.flatMap((z) => z.slots.map((sl) => [sl.id, { zoneId: z.id, slot: sl }])))
  const templates = new Map(roster.shiftTemplates.map((t) => [t.id, t]))
  const looks = new Map(roster.looks.map((l) => [l.id, l]))
  const seenSlots = new Set()
  for (const n of roster.named) {
    assert.ok(n.name.length > 0 && n.title.length > 0 && n.hook.length > 0)
    assert.ok(looks.has(n.lookId), n.npcId + ' look')
    assert.equal(looks.get(n.lookId).professionId, n.professionId)
    assert.ok(roster.professions.some((p) => p.id === n.professionId))
    assert.ok(slots.has(n.slotId), n.npcId + ' slot')
    assert.equal(slots.get(n.slotId).zoneId, n.zoneId)
    assert.equal(seenSlots.has(n.slotId), false, 'named slots unique: ' + n.slotId)
    seenSlots.add(n.slotId)
    const tpl = templates.get(n.shiftTemplateId)
    assert.ok(tpl, n.npcId + ' template')
    assert.ok(tpl.professionIds.includes(n.professionId))
    assert.ok(['c-street-slice', 'e-new'].includes(n.contentOrigin))
    assert.ok(Array.isArray(n.tags) && n.tags.length > 0)
  }
  assert.equal(new Set(roster.named.map((n) => n.name)).size, 5)
  assert.equal(new Set(roster.named.map((n) => n.title)).size, 5)
  assert.equal(roster.named.filter((n) => n.contentOrigin === 'c-street-slice').length, 3)
  assert.equal(roster.named.filter((n) => n.contentOrigin === 'e-new').length, 2)
})

test('roster: named dialogue refs match existing C-slice content (zero id conflict)', () => {
  const dialogueById = new Map(cStreet.dialogues.map((d) => [d.id, d]))
  const contentNpcIds = new Set(cStreet.dialogues.map((d) => d.npc).filter(Boolean))
  const existing = roster.named.filter((n) => n.contentOrigin === 'c-street-slice')
  assert.equal(existing.length, 3)

  for (const n of existing) {
    const dlg = dialogueById.get(n.dialogueRef)
    assert.ok(dlg, n.npcId + ' dialogueRef ' + n.dialogueRef + ' must exist in c-street-slice')
    assert.equal(dlg.npc, n.npcId)
    // the named title matches the dialogue speaker used by the existing content
    assert.equal(dlg.nodes[0].speaker, n.title)
  }
  assert.deepEqual(existing.map((n) => n.npcId).sort(), Array.from(contentNpcIds).sort())

  for (const n of roster.named.filter((x) => x.contentOrigin === 'e-new')) {
    assert.equal(n.dialogueRef, null, n.npcId + ' is new E content; dialogue is authored later')
    assert.ok(n.npcId.startsWith('npc.e.'))
  }
  // all 5 npcIds are distinct from one another and new ids do not collide with C content
  assert.equal(new Set(roster.named.map((n) => n.npcId)).size, 5)
  assert.equal(roster.named.filter((n) => contentNpcIds.has(n.npcId)).length, 3)
})

test('roster: zones partition the street and slots are well spaced', () => {
  assert.equal(roster.area.routeId, 'street')
  assert.equal(roster.area.sMin, 1652.6)
  assert.equal(roster.area.sMax, 1897.5)
  assert.deepEqual(roster.market.zoneIds, roster.zones.map((z) => z.id))
  assert.deepEqual(roster.zones.map((z) => z.order), [1, 2, 3, 4])

  let prevEnd = roster.area.sMin
  for (const zone of roster.zones) {
    assert.equal(zone.sRange[0], prevEnd, zone.id + ' starts where the previous zone ends')
    assert.ok(zone.sRange[1] > zone.sRange[0])
    prevEnd = zone.sRange[1]
    assert.ok(zone.slots.length > 0)
    for (const slot of zone.slots) {
      assert.ok(slot.s >= zone.sRange[0] && slot.s <= zone.sRange[1], slot.id + ' inside zone')
      assert.ok(Math.abs(slot.lateralM) <= AV.maxLateralM, slot.id + ' within corridor')
    }
  }
  assert.equal(prevEnd, roster.area.sMax)

  const slots = roster.zones.flatMap((z) => z.slots)
  assert.equal(new Set(slots.map((s) => s.id)).size, 30)
  assert.equal(new Set(slots.map((s) => s.s)).size, 30, 'no two slots share an s')
  let minPair = Infinity
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      minPair = Math.min(minPair, npcStreetDistance(slots[i], slots[j]))
    }
  }
  assert.ok(minPair >= 4, 'slot spacing >= 4 m, got ' + minPair)
})

test('roster: shift templates are ordered, non-overlapping and cover all 5 activities', () => {
  assert.equal(roster.shiftTemplates.length, 24)
  const activities = new Set()
  for (const tpl of roster.shiftTemplates) {
    assert.ok(tpl.professionIds.length >= 1)
    let prevTo = -1
    for (let i = 0; i < tpl.windows.length; i += 1) {
      const w = tpl.windows[i]
      const from = at(...w.from.split(':').map(Number))
      const to = at(...w.to.split(':').map(Number))
      assert.ok(from < to, tpl.id + ' window same-day')
      assert.ok(from >= prevTo, tpl.id + ' windows sorted/non-overlapping')
      prevTo = to
      activities.add(w.activity)
      assert.ok(NPC_ACTIVITIES.includes(w.activity))
    }
    assert.ok(tpl.windows.length >= 3, tpl.id + ' at least 3 windows')
  }
  assert.deepEqual(Array.from(activities).sort(), ['closeStall', 'meal', 'mountain', 'stall'])
  // rest is the implicit fallback; all 5 activities exist across the day
  for (const tpl of roster.shiftTemplates) {
    const dayActs = new Set()
    for (let m = 0; m < 1440; m += 5) dayActs.add(npcActivityAtMinute(tpl, m))
    assert.ok(dayActs.has('rest'), tpl.id + ' has rest fallback')
  }
  // every template is referenced by a profession or a named NPC
  const referenced = new Set()
  for (const p of roster.professions) for (const id of p.shiftTemplateIds) referenced.add(id)
  for (const n of roster.named) referenced.add(n.shiftTemplateId)
  assert.equal(referenced.size, 24)
})

test('roster: lod and avoidance config are coherent', () => {
  const lod = roster.lod
  assert.equal(lod.tiers.length, 3)
  assert.deepEqual(lod.tiers.map((t) => t.tier), ['full', 'reduced', 'billboard'])
  assert.ok(lod.tiers[0].maxDistanceM < lod.tiers[1].maxDistanceM)
  assert.ok(lod.tiers[1].maxDistanceM < lod.tiers[2].maxDistanceM)
  assert.ok(lod.tiers[2].maxDistanceM <= lod.viewDistanceM)
  assert.ok(lod.tiers.reduce((n, t) => n + t.budget, 0) >= lod.maxVisible)
  assert.equal(lod.minStreetVisible, roster.targets.streetMarketMinConcurrentVisible)
  assert.ok(lod.hysteresisM >= 0)
  for (const t of lod.tiers) assert.ok(t.description.length > 0)

  assert.ok(AV.personalSpaceM >= 2 * AV.agentRadiusM)
  assert.ok(AV.playerBubbleM >= AV.personalSpaceM)
  assert.ok(AV.lookAheadM > AV.sidestepM)
  assert.ok(AV.sidestepM >= AV.personalSpaceM, 'a sidestep can clear one personal-space bubble')
  assert.ok(AV.maxLateralM > AV.sidestepM)
  assert.ok(AV.slowSpeedScale > 0 && AV.slowSpeedScale < 1)
  assert.equal(AV.holdSpeedScale, 0)
  assert.ok(AV.minSpawnGapM > 0)
})

test('roster: validation catches malformed data', () => {
  const cases = [
    ['schemaVersion', (r) => { r.schemaVersion = 'v0' }, 'schemaVersion'],
    ['duplicate look id', (r) => { r.looks[1].id = r.looks[0].id }, 'duplicate look id'],
    ['bad palette hex', (r) => { r.looks[0].palette.primary = 'red' }, 'palette.primary'],
    ['duplicate silhouette', (r) => { r.looks[1].silhouette = r.looks[0].silhouette }, 'duplicate silhouette'],
    ['unknown named look', (r) => { r.named[0].lookId = 'look.nope' }, 'unknown look'],
    ['named look/profession mismatch', (r) => {
      const wrong = r.looks.find((l) => l.professionId !== r.named[0].professionId)
      r.named[0].lookId = wrong.id
    }, 'belongs to profession'],
    ['unknown named slot', (r) => { r.named[0].slotId = 'slot.nope' }, 'unknown slot'],
    ['duplicate named slot', (r) => { r.named[1].slotId = r.named[0].slotId; r.named[1].zoneId = r.named[0].zoneId }, 'already used'],
    ['overlapping shift window', (r) => { r.shiftTemplates[0].windows[1].from = '10:00' }, 'overlaps previous window'],
    ['overnight shift window', (r) => { r.shiftTemplates[0].windows[0].to = '04:00' }, 'from < to'],
    ['targets lookCount mismatch', (r) => { r.targets.lookCount = 23 }, 'targets.lookCount'],
    ['unknown named profession', (r) => { r.named[0].professionId = 'wizard' }, 'unknown profession'],
    ['slot out of zone range', (r) => { r.zones[0].slots[0].s = 9999 }, 'outside zone sRange'],
    ['missing distribution profession', (r) => { delete r.population.distribution.tea }, 'missing profession'],
    ['distribution sum mismatch', (r) => { r.population.distribution.tea = 99 }, 'counts sum'],
    ['distribution below named count', (r) => { r.population.distribution.tea = 0 }, 'exceeds distribution'],
    ['unknown market zone', (r) => { r.market.zoneIds.push('street.nowhere') }, 'unknown zone'],
    ['non-street visible activity', (r) => { r.market.visibleActivities.push('rest') }, 'visibleActivities'],
    ['lod tier distance not increasing', (r) => { r.lod.tiers[1].maxDistanceM = 10 }, 'increasing positive distance'],
    ['lod budget sum below maxVisible', (r) => { r.lod.tiers[0].budget = 1; r.lod.tiers[1].budget = 1; r.lod.tiers[2].budget = 1 }, 'smaller than lod.maxVisible'],
    ['lod minStreetVisible mismatch', (r) => { r.lod.minStreetVisible = 11 }, 'must equal targets.streetMarketMinConcurrentVisible'],
    ['slot lateral exceeds maxLateralM', (r) => { r.zones[0].slots[0].lateralM = 99 }, 'exceeds avoidance.maxLateralM'],
  ]
  for (const [label, mutate, needle] of cases) {
    const issues = mutated(mutate)
    assert.ok(issues.length > 0, label + ': expected validation issues')
    assert.ok(issues.some((s) => s.includes(needle)), label + ': expected issue containing "' + needle + '", got ' + JSON.stringify(issues).slice(0, 300))
  }
})

test('roster: assertNpcRosterValid throws on invalid and accepts the real roster', () => {
  assert.doesNotThrow(() => assertNpcRosterValid(roster))
  const bad = clone(roster)
  bad.schemaVersion = 'v0'
  assert.throws(() => assertNpcRosterValid(bad), /Invalid NPC roster/)
  assert.throws(() => assertNpcRosterValid(null), /Invalid NPC roster/)
  assert.throws(() => generateNpcPopulation(bad), /Invalid NPC roster/)
})

// ---------------------------------------------------------------------------
// 2. Deterministic generator
// ---------------------------------------------------------------------------

test('generator: deterministic and input-immutable', () => {
  const before = JSON.stringify(roster)
  const a = generateNpcPopulation(roster)
  const b = generateNpcPopulation(roster)
  assert.deepEqual(a, b)
  assert.equal(JSON.stringify(roster), before, 'generateNpcPopulation must not mutate the roster')
  assert.equal(a.version, NPC_POPULATION_VERSION)
  assert.equal(a.rosterId, roster.id)
  assert.equal(a.seed, roster.population.seed)
  assert.equal(a.size, 30)
  assert.equal(a.instances.length, 30)
  assert.equal(a.namedIds.length, 5)
  // same seed explicitly -> identical
  assert.deepEqual(generateNpcPopulation(roster, { seed: roster.population.seed }), a)
  // clone -> identical
  assert.deepEqual(generateNpcPopulation(clone(roster)), a)
})

test('generator: 30-instance cast matches distribution, named ids and ambient pattern', () => {
  const counts = {}
  for (const inst of POP.instances) counts[inst.professionId] = (counts[inst.professionId] ?? 0) + 1
  assert.deepEqual(counts, roster.population.distribution)

  assert.equal(new Set(POP.instances.map((i) => i.instanceId)).size, 30)
  assert.equal(new Set(POP.instances.map((i) => i.slotId)).size, 30)
  const namedInstances = POP.instances.filter((i) => i.named)
  assert.equal(namedInstances.length, 5)
  assert.deepEqual(namedInstances.map((i) => i.instanceId), roster.named.map((n) => n.npcId))
  assert.deepEqual(POP.namedIds, roster.named.map((n) => n.npcId))

  const ambient = POP.instances.filter((i) => !i.named)
  assert.equal(ambient.length, 25)
  for (const inst of ambient) {
    assert.ok(inst.instanceId.startsWith(NPC_AMBIENT_ID_PREFIX + inst.professionId + '.'), inst.instanceId)
    assert.equal(inst.name, null)
    assert.equal(inst.title, roster.looks.find((l) => l.id === inst.lookId).label)
    assert.equal(inst.npcId, inst.instanceId)
    assert.equal(Number.isInteger(inst.seed) && inst.seed >= 0 && inst.seed <= 0xffffffff, true)
  }
  for (const inst of namedInstances) {
    const src = roster.named.find((n) => n.npcId === inst.instanceId)
    assert.equal(inst.name, src.name)
    assert.equal(inst.title, src.title)
  }
})

test('generator: covers all 24 looks and 6 professions for every seed', () => {
  const seeds = [0, 1, 2, 3, 7, 17, 42, 1234, 20261220, 4294967295]
  for (const seed of seeds) {
    const pop = generateNpcPopulation(roster, { seed })
    const looks = new Set(pop.instances.map((i) => i.lookId))
    const profs = new Set(pop.instances.map((i) => i.professionId))
    assert.equal(looks.size, 24, 'seed ' + seed + ' covers all 24 looks')
    assert.equal(profs.size, 6, 'seed ' + seed + ' covers all 6 professions')
    for (const look of roster.looks) assert.ok(looks.has(look.id), 'seed ' + seed + ' uses ' + look.id)
    assert.equal(pop.instances.length, 30)
  }
})

test('generator: named slots, looks and templates are taken from data verbatim', () => {
  const slotById = new Map(roster.zones.flatMap((z) => z.slots.map((s) => [s.id, s])))
  for (const n of roster.named) {
    const inst = POP.instances.find((i) => i.instanceId === n.npcId)
    assert.ok(inst)
    assert.equal(inst.named, true)
    assert.equal(inst.lookId, n.lookId)
    assert.equal(inst.professionId, n.professionId)
    assert.equal(inst.zoneId, n.zoneId)
    assert.equal(inst.slotId, n.slotId)
    assert.equal(inst.s, slotById.get(n.slotId).s)
    assert.equal(inst.lateralM, slotById.get(n.slotId).lateralM)
    assert.equal(inst.shiftTemplateId, n.shiftTemplateId)
  }
})

test('generator: ambient slots follow profession.areaIds and are unique', () => {
  const profById = new Map(roster.professions.map((p) => [p.id, p]))
  const slotZone = new Map(roster.zones.flatMap((z) => z.slots.map((s) => [s.id, z.id])))
  for (const inst of POP.instances.filter((i) => !i.named)) {
    const prof = profById.get(inst.professionId)
    assert.ok(prof.areaIds.includes(inst.zoneId), inst.instanceId + ' zone ' + inst.zoneId + ' in areaIds')
    assert.equal(inst.zoneId, slotZone.get(inst.slotId))
    const slot = roster.zones.find((z) => z.id === inst.zoneId).slots.find((s) => s.id === inst.slotId)
    assert.equal(inst.s, slot.s)
    assert.equal(inst.lateralM, slot.lateralM)
  }
  // 25 ambient + 5 named cover every one of the 30 slots exactly once
  assert.deepEqual(
    POP.instances.map((i) => i.slotId).sort(),
    roster.zones.flatMap((z) => z.slots.map((s) => s.id)).sort(),
  )
  // ambient instance numbering is per profession and contiguous
  const byProf = new Map()
  for (const inst of POP.instances.filter((i) => !i.named)) {
    const list = byProf.get(inst.professionId) ?? []
    list.push(inst.instanceId)
    byProf.set(inst.professionId, list)
  }
  for (const [profId, ids] of byProf) {
    const expected = ids.map((_, i) => NPC_AMBIENT_ID_PREFIX + profId + '.' + String(i + 1).padStart(2, '0'))
    assert.deepEqual(ids, expected)
  }
})

test('generator: ambient shift templates cycle per profession', () => {
  const profById = new Map(roster.professions.map((p) => [p.id, p]))
  const byProf = new Map()
  for (const inst of POP.instances.filter((i) => !i.named)) {
    const list = byProf.get(inst.professionId) ?? []
    list.push(inst)
    byProf.set(inst.professionId, list)
  }
  for (const [profId, list] of byProf) {
    const prof = profById.get(profId)
    assert.equal(list.length, roster.population.distribution[profId] - roster.named.filter((n) => n.professionId === profId).length)
    list.forEach((inst, i) => {
      assert.equal(inst.shiftTemplateId, prof.shiftTemplateIds[i % prof.shiftTemplateIds.length], inst.instanceId)
    })
  }
})

test('generator: seed changes look tie-breaks only, never slots or shifts', () => {
  const other = generateNpcPopulation(roster, { seed: 1 })
  assert.equal(other.instances.length, 30)
  for (let i = 0; i < POP.instances.length; i += 1) {
    assert.equal(other.instances[i].instanceId, POP.instances[i].instanceId)
    assert.equal(other.instances[i].slotId, POP.instances[i].slotId)
    assert.equal(other.instances[i].zoneId, POP.instances[i].zoneId)
    assert.equal(other.instances[i].shiftTemplateId, POP.instances[i].shiftTemplateId)
  }
  assert.notEqual(JSON.stringify(other.instances.map((i) => i.lookId)), JSON.stringify(POP.instances.map((i) => i.lookId)))
  assert.ok(other.instances.some((inst, i) => inst.seed !== POP.instances[i].seed))
  // coverage is seed-invariant
  const base = buildNpcCoverage(POP, roster)
  const alt = buildNpcCoverage(other, roster)
  assert.equal(alt.peakVisible, base.peakVisible)
  assert.equal(alt.targetMinVisible, base.targetMinVisible)
  assert.equal(alt.sustainedMeetsTarget, true)
  assert.deepEqual(
    alt.samples.map((s) => s.streetVisible),
    base.samples.map((s) => s.streetVisible),
  )
})

// ---------------------------------------------------------------------------
// 3. Schedule read model and coverage
// ---------------------------------------------------------------------------

test('schedule: windows are half-open with rest fallback', () => {
  const tpl = roster.shiftTemplates.find((t) => t.id === 'tpl.tea.early')
  assert.equal(npcActivityAtMinute(tpl, at(5, 29)), 'rest')
  assert.equal(npcActivityAtMinute(tpl, at(5, 30)), 'stall')
  assert.equal(npcActivityAtMinute(tpl, at(11, 29)), 'stall')
  assert.equal(npcActivityAtMinute(tpl, at(11, 30)), 'meal')
  assert.equal(npcActivityAtMinute(tpl, at(12, 29)), 'meal')
  assert.equal(npcActivityAtMinute(tpl, at(12, 30)), 'stall')
  assert.equal(npcActivityAtMinute(tpl, at(17, 29)), 'stall')
  assert.equal(npcActivityAtMinute(tpl, at(17, 30)), 'closeStall')
  assert.equal(npcActivityAtMinute(tpl, at(18, 29)), 'closeStall')
  assert.equal(npcActivityAtMinute(tpl, at(18, 30)), 'rest')
  assert.equal(npcActivityAtMinute(tpl, at(0, 0)), 'rest')
  assert.equal(npcActivityAtMinute(tpl, -1), 'rest') // 23:59 wraps to rest
  // every template yields one of the five activities at every sampled minute
  for (const t of roster.shiftTemplates) {
    for (let m = 0; m < 1440; m += 13) assert.ok(NPC_ACTIVITIES.includes(npcActivityAtMinute(t, m)))
  }
})

test('schedule: activity helpers, visibility classification and minute normalisation', () => {
  assert.equal(normalizeNpcMinute(0), 0)
  assert.equal(normalizeNpcMinute(1439), 1439)
  assert.equal(normalizeNpcMinute(1440), 0)
  assert.equal(normalizeNpcMinute(1500), 60)
  assert.equal(normalizeNpcMinute(-1), 1439)
  assert.equal(normalizeNpcMinute(61.9), 61)
  assert.throws(() => normalizeNpcMinute(Number.NaN), RangeError)
  assert.throws(() => normalizeNpcMinute(Number.POSITIVE_INFINITY), RangeError)

  assert.deepEqual([...STREET_VISIBLE_ACTIVITIES].sort(), ['closeStall', 'meal', 'stall'])
  for (const a of ['stall', 'meal', 'closeStall']) assert.equal(isNpcStreetVisible(a), true)
  for (const a of ['mountain', 'rest']) assert.equal(isNpcStreetVisible(a), false)

  assert.equal(countNpcStreetVisible(POP, roster, at(10)), 27)
  assert.equal(countNpcStreetVisible(POP, roster, at(3)), 0)
  assert.equal(isNpcStreetVisibleAt(POP.instances[0], roster, at(10)), true)
  assert.equal(isNpcStreetVisibleAt(POP.instances[0], roster, at(3)), false)
  assert.equal(getNpcActivityAt(POP.instances[0], roster, at(10)), 'stall')
  assert.equal(getNpcActivityAt(POP.instances[0], roster, at(3)), 'rest')
})

test('schedule: toNpcScheduleBook agrees with the existing npcSchedule evaluator for all instances', () => {
  const book = toNpcScheduleBook(POP, roster)
  assert.equal(book.length, 30)
  assert.deepEqual(validateNpcSchedules(book), [])
  assert.equal(new Set(book.map((d) => d.npcId)).size, 30)
  for (const def of book) {
    const inst = POP.instances.find((i) => i.instanceId === def.npcId)
    assert.ok(inst)
    assert.equal(def.name, inst.name ?? inst.title)
    assert.equal(def.fallback, 'rest')
    assert.equal(def.rules.length, roster.shiftTemplates.find((t) => t.id === inst.shiftTemplateId).windows.length)
    for (let m = 0; m < 1440; m += 7) {
      const viaExisting = evaluateNpcSchedule(def, { day: 0, minuteOfDay: m, season: 'spring', weather: 'clear' }).activity
      assert.equal(viaExisting, getNpcActivityAt(inst, roster, m), inst.instanceId + ' @ ' + m)
    }
  }
})

test('schedule: existing tickNpcSchedules agrees with coverage byActivity', () => {
  const book = toNpcScheduleBook(POP, roster)
  const cov = buildNpcCoverage(POP, roster)
  const state600 = createNpcScheduleState(book, { day: 0, minuteOfDay: 600, season: 'spring', weather: 'clear' })
  const view600 = getNpcScheduleView(state600, book)
  const sample600 = cov.samples.find((s) => s.minuteOfDay === 600)
  for (const a of NPC_ACTIVITIES) assert.equal(view600.byActivity[a].length, sample600.byActivity[a], '600 ' + a)

  const ticked = tickNpcSchedules(state600, book, { day: 0, minuteOfDay: 720, season: 'spring', weather: 'clear' })
  const sample720 = cov.samples.find((s) => s.minuteOfDay === 720)
  for (const a of NPC_ACTIVITIES) assert.equal(ticked.view.byActivity[a].length, sample720.byActivity[a], '720 ' + a)
  assert.equal(ticked.state.tickCount, 1)
  assert.ok(ticked.changes.length > 0, 'activity changes at the 11:30-12:30 boundary')
})

test('coverage: 09:00-17:00 every 15-min sample has >= 12 street-visible NPCs', () => {
  const cov = buildNpcCoverage(POP, roster)
  assert.equal(cov.stepMinutes, 15)
  assert.equal(cov.samples.length, 96)
  assert.equal(cov.targetWindow.fromClock, '09:00')
  assert.equal(cov.targetWindow.toClock, '17:00')
  assert.equal(cov.targetWindow.fromMinute, 540)
  assert.equal(cov.targetWindow.toMinute, 1020)
  assert.equal(cov.targetSamples, 32)
  const inWindow = cov.samples.filter((s) => s.minuteOfDay >= 540 && s.minuteOfDay < 1020)
  assert.equal(inWindow.length, 32)
  assert.ok(inWindow.every((s) => s.streetVisible >= 12), 'every sample in the sustained window is >= 12')
  assert.equal(cov.targetMinVisible, 26)
  assert.equal(cov.sustainedMeetsTarget, true)
  assert.equal(cov.meetsStreetMinimum, true)
  assert.equal(cov.peakVisible, 30)
  assert.equal(cov.peakMinuteOfDay, 690)
  assert.equal(cov.peakStallOnly, 30)
  assert.equal(cov.sustainedWindow.fromClock, '06:30')
  assert.equal(cov.sustainedWindow.toClock, '19:30')
  assert.equal(cov.sustainedWindow.fromMinute, 390)
  assert.equal(cov.sustainedWindow.toMinute, 1170)
  assert.equal(cov.minVisible, 0)
  // whole-street count equals the direct helper for a sampled minute
  assert.equal(countNpcStreetVisible(POP, roster, 600), cov.samples.find((s) => s.minuteOfDay === 600).streetVisible)
})

test('coverage: quiet overnight, peak sample covers all professions, named NPCs and zones', () => {
  const cov = buildNpcCoverage(POP, roster)
  assert.ok(cov.samples.filter((s) => s.minuteOfDay < 300).every((s) => s.streetVisible === 0))
  assert.ok(cov.samples.filter((s) => s.minuteOfDay >= 1260).every((s) => s.streetVisible === 0))

  const s600 = cov.samples.find((s) => s.minuteOfDay === 600)
  assert.equal(s600.clockText, '10:00')
  assert.equal(s600.streetVisible, 27)
  assert.equal(s600.stallOnly, 27)
  assert.equal(s600.byActivity.stall, 27)
  assert.equal(s600.byActivity.mountain, 3)
  assert.equal(s600.byActivity.rest, 0)
  assert.equal(s600.byActivity.stall + s600.byActivity.meal + s600.byActivity.closeStall, s600.streetVisible)
  assert.equal(s600.visibleProfessions.length, 6)
  assert.deepEqual(s600.visibleProfessions, ['food', 'guide', 'porter', 'tea', 'temple', 'vendor'])
  assert.equal(s600.visibleNamedIds.length, 5)
  assert.deepEqual(s600.byZone, {
    'street.guandimiao': 4,
    'street.market': 14,
    'street.yitianmen': 5,
    'street.hongmengong': 4,
  })
  for (const z of roster.zones) assert.ok(s600.byZone[z.id] > 0, z.id + ' has visible NPCs at 10:00')
  // all five named NPCs are on street at 10:00 and 15:00
  for (const minute of [600, 900]) {
    const s = cov.samples.find((x) => x.minuteOfDay === minute)
    assert.deepEqual(s.visibleNamedIds, roster.named.map((n) => n.npcId).sort())
  }
})

test('coverage: restricted sampling range and option guards', () => {
  const sub = buildNpcCoverage(POP, roster, { fromMinute: 540, toMinute: 1020 })
  assert.equal(sub.samples.length, 32)
  assert.equal(sub.samples[0].minuteOfDay, 540)
  assert.equal(sub.samples[sub.samples.length - 1].minuteOfDay, 1005)
  assert.ok(sub.samples.every((s) => s.streetVisible >= 12))
  assert.equal(sub.sustainedWindow.fromMinute, 540)
  assert.equal(sub.sustainedWindow.toMinute, 1020)
  assert.equal(sub.targetSamples, 32)
  assert.equal(sub.targetMinVisible, 26)
  assert.equal(sub.meetsStreetMinimum, true)

  const narrow = buildNpcCoverage(POP, roster, { fromMinute: 0, toMinute: 300, stepMinutes: 30 })
  assert.equal(narrow.samples.length, 10)
  assert.ok(narrow.samples.every((s) => s.streetVisible === 0))

  assert.throws(() => buildNpcCoverage(POP, roster, { stepMinutes: 0 }), RangeError)
  assert.throws(() => buildNpcCoverage(POP, roster, { stepMinutes: 10000 }), RangeError)
  assert.throws(() => buildNpcCoverage(POP, roster, { fromMinute: 1020, toMinute: 540 }), RangeError)
  assert.throws(() => buildNpcCoverage(POP, roster, { toMinute: 2000 }), RangeError)
})

test('summary: meets every E target', () => {
  const summary = summarizeNpcPopulation(POP, roster)
  assert.equal(summary.size, 30)
  assert.equal(summary.namedCount, 5)
  assert.equal(summary.distinctLooks, 24)
  assert.equal(summary.distinctProfessions, 6)
  assert.deepEqual(summary.professionCounts, roster.population.distribution)
  assert.deepEqual(summary.zoneCounts, {
    'street.guandimiao': 4,
    'street.market': 16,
    'street.yitianmen': 5,
    'street.hongmengong': 5,
  })
  assert.ok(Object.values(summary.lookUsage).every((n) => n >= 1))
  assert.equal(Object.values(summary.lookUsage).reduce((a, b) => a + b, 0), 30)
  assert.deepEqual(summary.targets, {
    looks: true,
    professions: true,
    named: true,
    streetMarketVisible: true,
    sustainedWindow: true,
  })
  assert.equal(summary.meetsTargets, true)
  assert.equal(summary.coverage.peakStreetVisible, 30)
  assert.equal(summary.coverage.targetMinVisible, 26)
  assert.equal(summary.coverage.targetSamples, 32)
  assert.equal(summary.coverage.sustainedMeetsTarget, true)
  assert.deepEqual(summary.coverage.sustainedWindow, {
    fromMinute: 390,
    toMinute: 1170,
    fromClock: '06:30',
    toClock: '19:30',
  })
})

test('summary: all tested seeds meet every target', () => {
  const seeds = [0, 1, 2, 3, 7, 17, 42, 1234, 20261220, 4294967295]
  for (const seed of seeds) {
    const pop = generateNpcPopulation(roster, { seed })
    const summary = summarizeNpcPopulation(pop, roster)
    assert.equal(summary.meetsTargets, true, 'seed ' + seed + ' meets all targets')
    assert.equal(summary.distinctLooks, 24, 'seed ' + seed + ' looks')
    assert.equal(summary.coverage.peakStreetVisible, 30, 'seed ' + seed + ' peak')
    assert.equal(summary.coverage.targetMinVisible, 26, 'seed ' + seed + ' sustained min')
  }
})

// ---------------------------------------------------------------------------
// 4. LOD classification, hysteresis and visible pool
// ---------------------------------------------------------------------------

test('lod: classifyNpcLod distance boundaries', () => {
  const lod = roster.lod
  assert.deepEqual([...NPC_LOD_TIERS], ['full', 'reduced', 'billboard', 'culled'])
  assert.equal(npcLodTierIndex('full'), 0)
  assert.equal(npcLodTierIndex('billboard'), 2)
  assert.equal(npcLodTierIndex('culled'), 3)
  assert.equal(npcLodTierIndex('bogus'), -1)

  assert.equal(classifyNpcLod(0, lod), 'full')
  assert.equal(classifyNpcLod(14, lod), 'full')
  assert.equal(classifyNpcLod(14.01, lod), 'reduced')
  assert.equal(classifyNpcLod(34, lod), 'reduced')
  assert.equal(classifyNpcLod(34.01, lod), 'billboard')
  assert.equal(classifyNpcLod(120, lod), 'billboard')
  assert.equal(classifyNpcLod(120.01, lod), 'culled')
  assert.equal(classifyNpcLod(Number.POSITIVE_INFINITY, lod), 'culled')
  assert.equal(classifyNpcLod(Number.NaN, lod), 'culled')
})

test('lod: stabilizeNpcLodTier hysteresis sticks at every boundary', () => {
  const lod = roster.lod
  // moving farther needs to pass boundary + hysteresis
  assert.equal(stabilizeNpcLodTier('full', 16.4, lod), 'full')
  assert.equal(stabilizeNpcLodTier('full', 16.6, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier('reduced', 36.4, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier('reduced', 36.6, lod), 'billboard')
  assert.equal(stabilizeNpcLodTier('billboard', 122.4, lod), 'billboard')
  assert.equal(stabilizeNpcLodTier('billboard', 122.6, lod), 'culled')
  // moving nearer needs to pass boundary - hysteresis
  assert.equal(stabilizeNpcLodTier('reduced', 13, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier('reduced', 11.4, lod), 'full')
  assert.equal(stabilizeNpcLodTier('billboard', 33, lod), 'billboard')
  assert.equal(stabilizeNpcLodTier('billboard', 31.4, lod), 'reduced')
  // culled re-enters only when clearly inside the billboard range
  assert.equal(stabilizeNpcLodTier('culled', 117, lod), 'billboard')
  assert.equal(stabilizeNpcLodTier('culled', 118, lod), 'culled')
  // unknown / missing previous tier -> plain classification
  assert.equal(stabilizeNpcLodTier(null, 14.1, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier(undefined, 14.1, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier('bogus', 14.1, lod), 'reduced')
  assert.equal(stabilizeNpcLodTier('full', 14, lod), 'full')
  assert.equal(stabilizeNpcLodTier('full', 99, lod), 'billboard')
})

test('lod: visible pool at the market centre 10:00 meets the >= 12 target', () => {
  const pool = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600 })
  assert.equal(pool.meetsStreetMinimum, true)
  assert.equal(pool.entries.length, 23)
  assert.equal(pool.counts.visible, 23)
  assert.equal(pool.counts.inView, 23)
  assert.equal(pool.counts.streetVisible, 27)
  assert.equal(pool.counts.full + pool.counts.reduced + pool.counts.billboard, pool.entries.length)
  assert.equal(pool.counts.full, pool.byTier.full.length)
  assert.equal(pool.counts.reduced, pool.byTier.reduced.length)
  assert.equal(pool.counts.billboard, pool.byTier.billboard.length)
  assert.equal(pool.entries.length + pool.hidden.length, 30)
  assert.equal(pool.clockText, '10:00')
  assert.equal(pool.viewDistanceM, roster.lod.viewDistanceM)
  assert.equal(pool.maxVisible, roster.lod.maxVisible)
  assert.equal(pool.minStreetVisible, 12)
  assert.ok(pool.entries.every((e) => e.distanceM <= pool.viewDistanceM + 1e-9))
  assert.ok(pool.entries.every((e) => e.activity === 'stall'))
  assert.ok(pool.entries.every((e) => ['full', 'reduced', 'billboard'].includes(e.tier)))
  assert.equal(pool.entries.filter((e) => e.named).length, 5)
  assert.deepEqual(pool.entries.map((e) => e.rank), pool.entries.map((_, i) => i))
  for (const spec of roster.lod.tiers) {
    assert.ok(pool.byTier[spec.tier].length <= spec.budget, spec.tier + ' budget respected')
  }
  const hiddenReasons = pool.hidden.reduce((acc, h) => {
    acc[h.reason] = (acc[h.reason] ?? 0) + 1
    return acc
  }, {})
  assert.deepEqual(hiddenReasons, { 'off-shift': 3, 'out-of-range': 4 })
})

test('lod: camera sweep over 09:00-17:00 never drops below 12 visible NPCs', () => {
  let minVisible = Infinity
  let minAt = null
  let samples = 0
  for (let s = 1665; s <= 1885; s += 5) {
    for (let m = 540; m < 1020; m += 15) {
      const pool = buildNpcVisiblePool(POP, roster, { s, minuteOfDay: m })
      samples += 1
      if (pool.entries.length < minVisible) {
        minVisible = pool.entries.length
        minAt = [s, m]
      }
      assert.ok(pool.entries.length >= 12, 's=' + s + ' minute=' + m + ' visible=' + pool.entries.length)
      assert.equal(pool.meetsStreetMinimum, true)
      assert.equal(pool.entries.length + pool.hidden.length, 30)
    }
  }
  assert.equal(samples, 45 * 32)
  assert.ok(minVisible >= 12, 'camera sweep minimum is ' + minVisible + ' at ' + JSON.stringify(minAt))
  // observed minimum: 13 at the guandimiao end at 09:00 (design margin over the >= 12 target)
  assert.deepEqual(minAt, [1665, 540])
  assert.equal(minVisible, 13)
})

test('lod: preferNamed ranking vs preferNamed:false distance order', () => {
  const namedFirst = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600 })
  assert.deepEqual(namedFirst.entries.slice(0, 5).map((e) => e.named), [true, true, true, true, true])
  assert.equal(new Set(namedFirst.entries.slice(0, 5).map((e) => e.instanceId)).size, 5)
  assert.deepEqual(
    namedFirst.entries.filter((e) => e.named).map((e) => e.instanceId).sort(),
    roster.named.map((n) => n.npcId).sort(),
  )

  const plain = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600, preferNamed: false })
  assert.equal(plain.entries[0].named, false)
  for (let i = 1; i < plain.entries.length; i += 1) {
    assert.ok(plain.entries[i - 1].distanceM <= plain.entries[i].distanceM + 1e-9, 'plain order is by distance')
  }
  assert.equal(plain.entries.length, 23)
  assert.equal(new Set(plain.entries.map((e) => e.instanceId)).size, 23)
})

test('lod: maxVisible cap, budget hidden reasons and full partition', () => {
  const capped = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600, maxVisible: 12 })
  assert.equal(capped.entries.length, 12)
  assert.equal(capped.counts.inView, 23)
  assert.equal(capped.meetsStreetMinimum, true)
  assert.equal(capped.entries.length + capped.hidden.length, 30)
  assert.equal(capped.hidden.filter((h) => h.reason === 'budget').length, 11)
  assert.deepEqual(
    Array.from(new Set(capped.hidden.map((h) => h.reason))).sort(),
    ['budget', 'off-shift', 'out-of-range'],
  )
  assert.ok(capped.hidden.filter((h) => h.reason === 'budget').every((h) => h.distanceM !== null))

  // 12:00 has inView 25 but only 24 maxVisible -> exactly one budget-hidden candidate
  const noon = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 720 })
  assert.equal(noon.counts.streetVisible, 30)
  assert.equal(noon.counts.inView, 25)
  assert.equal(noon.counts.visible, 24)
  assert.equal(noon.hidden.filter((h) => h.reason === 'budget').length, 1)
  assert.equal(noon.entries.length + noon.hidden.length, 30)
  assert.equal(noon.meetsStreetMinimum, true)
})

test('lod: tier budgets are enforced with demotion in a tighter config', () => {
  const tight = clone(roster)
  tight.lod.maxVisible = 6
  tight.lod.tiers[0].budget = 1
  tight.lod.tiers[1].budget = 2
  tight.lod.tiers[2].budget = 3
  assert.deepEqual(validateNpcRoster(tight), [])

  const pool = buildNpcVisiblePool(POP, tight, { s: 1760, minuteOfDay: 600 })
  assert.equal(pool.counts.full, 1)
  assert.equal(pool.counts.reduced, 1)
  assert.equal(pool.counts.billboard, 3)
  assert.equal(pool.entries.length, 5)
  assert.ok(pool.entries.length <= 6)
  assert.equal(pool.byTier.full.length, 1)
  assert.ok(pool.byTier.reduced.length <= 2)
  assert.ok(pool.byTier.billboard.length <= 3)
  assert.ok(pool.entries.some((e) => e.tier === 'reduced'), 'a full-budget overflow was demoted to reduced')
  assert.ok(pool.hidden.some((h) => h.reason === 'budget'))
  assert.equal(pool.meetsStreetMinimum, false)
})

test('lod: hysteresis keeps a boundary candidate in its previous tier', () => {
  const a = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600 })
  const teaA = a.entries.find((e) => e.instanceId === 'npc.cslice.tea')
  assert.equal(teaA.tier, 'full')
  assert.ok(teaA.distanceM <= 14)

  const prev = Object.fromEntries(a.entries.map((e) => [e.instanceId, e.tier]))
  const b = buildNpcVisiblePool(POP, roster, { s: 1762, minuteOfDay: 600 })
  const teaB = b.entries.find((e) => e.instanceId === 'npc.cslice.tea')
  assert.equal(teaB.tier, 'reduced')
  assert.ok(teaB.distanceM > 14, 'tea has crossed the full boundary at s=1762')

  const c = buildNpcVisiblePool(POP, roster, { s: 1762, minuteOfDay: 600, previousTiers: prev })
  const teaC = c.entries.find((e) => e.instanceId === 'npc.cslice.tea')
  assert.equal(teaC.instanceId, teaB.instanceId)
  assert.equal(teaC.tier, 'full', 'hysteresis keeps the previous full tier inside the 14+2.5 band')
  assert.equal(teaC.distanceM, teaB.distanceM)
})

test('lod: minute null, off-peak and viewDistance override', () => {
  const night = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 180 })
  assert.equal(night.entries.length, 0)
  assert.equal(night.counts.streetVisible, 0)
  assert.equal(night.counts.inView, 0)
  assert.equal(night.meetsStreetMinimum, false)
  assert.equal(night.hidden.length, 30)
  assert.ok(night.hidden.every((h) => h.reason === 'off-shift'))

  const all = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: null })
  assert.equal(all.minuteOfDay, null)
  assert.equal(all.clockText, null)
  assert.equal(all.counts.streetVisible, 30)
  assert.equal(all.counts.inView, 25)
  assert.equal(all.entries.length, 24)
  assert.equal(all.meetsStreetMinimum, true)
  assert.equal(all.hidden.filter((h) => h.reason === 'budget').length, 1)

  const near = buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600, viewDistanceM: 20 })
  assert.equal(near.viewDistanceM, 20)
  assert.equal(near.entries.length, 4)
  assert.equal(near.counts.inView, 4)
  assert.ok(near.entries.every((e) => e.distanceM <= 20))
  assert.ok(near.hidden.filter((h) => h.reason === 'out-of-range').length > 0)
  assert.equal(near.meetsStreetMinimum, false)

  assert.throws(() => buildNpcVisiblePool(POP, roster, { s: Number.NaN, minuteOfDay: 600 }), RangeError)
  assert.throws(() => buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600, maxVisible: -1 }), RangeError)
  assert.throws(() => buildNpcVisiblePool(POP, roster, { s: 1760, minuteOfDay: 600, viewDistanceM: 0 }), RangeError)
})

// ---------------------------------------------------------------------------
// 5. Avoidance and spawn spacing
// ---------------------------------------------------------------------------

const selfAt = (over) => ({ instanceId: 'a', s: 100, lateralM: 0, dir: 1, ...over })

test('avoidance: clear path, behind-only and beyond-lookahead actors -> continue', () => {
  const plan = planNpcAvoidance(selfAt(), [
    { instanceId: 'behind', s: 98.5, lateralM: 0, dir: 1 },
    { instanceId: 'far', s: 103.5, lateralM: 0, dir: -1 },
    { instanceId: 'side', s: 101.5, lateralM: 1.5, dir: -1 },
  ], AV)
  assert.equal(plan.action, 'continue')
  assert.equal(plan.lateralOffsetM, 0)
  assert.equal(plan.targetLateralM, 0)
  assert.equal(plan.speedScale, 1)
  assert.equal(plan.blockingId, null)
  assert.equal(plan.gapM, null)

  assert.equal(planNpcAvoidance(selfAt(), [], AV).action, 'continue')
  // a walker directly behind is not a forward concern
  assert.equal(planNpcAvoidance(selfAt(), [{ instanceId: 'b', s: 99, lateralM: 0, dir: 1 }], AV).action, 'continue')
})

test('avoidance: head-on same-lane blocker -> deterministic sidestep that clears the personal space', () => {
  const others = [{ instanceId: 'b', s: 101.5, lateralM: 0, dir: -1 }]
  const plan = planNpcAvoidance(selfAt(), others, AV)
  assert.equal(plan.blockingId, 'b')
  assert.equal(plan.gapM, 1.5)
  assert.equal(plan.speedScale, 1)
  near(Math.abs(plan.lateralOffsetM), 0.9)
  near(Math.abs(plan.targetLateralM), 0.9)
  assert.equal(plan.action, plan.lateralOffsetM > 0 ? 'sidestep-right' : 'sidestep-left')
  assert.ok(Math.abs(plan.targetLateralM) >= AV.personalSpaceM, 'target clears the blocker personal space')
  // deterministic: same input -> same side
  assert.deepEqual(planNpcAvoidance(selfAt(), others, AV), plan)
  assert.deepEqual(planNpcAvoidance(selfAt(), [{ ...others[0] }], AV), plan)
})

test('avoidance: offset blocker -> step away from it, not toward it', () => {
  const plan = planNpcAvoidance(selfAt(), [{ instanceId: 'b', s: 101.2, lateralM: 0.3, dir: -1 }], AV)
  assert.equal(plan.action, 'sidestep-left')
  assert.ok(plan.lateralOffsetM < 0, 'moves left, away from the +0.3 blocker')
  near(plan.lateralOffsetM, -0.6)
  near(plan.targetLateralM, -0.6)
  assert.ok(Math.abs(0.3 - plan.targetLateralM) >= AV.personalSpaceM)
})

test('avoidance: candidate targets are clamped to maxLateralM', () => {
  const plan = planNpcAvoidance(
    selfAt({ lateralM: 1.6 }),
    [{ instanceId: 'b', s: 101.5, lateralM: 1.6, dir: -1 }],
    AV,
  )
  assert.equal(plan.action, 'sidestep-left')
  near(plan.targetLateralM, 0.7)
  near(plan.lateralOffsetM, -0.9)
  assert.ok(plan.targetLateralM >= -AV.maxLateralM && plan.targetLateralM <= AV.maxLateralM)
  assert.ok(Math.abs(1.6 - plan.targetLateralM) >= AV.personalSpaceM)
})

test('avoidance: both sides blocked -> slow, then hold when inside personal space', () => {
  const farBlockers = [
    { instanceId: 'b', s: 101.5, lateralM: 0.4, dir: -1 },
    { instanceId: 'c', s: 101.5, lateralM: -0.4, dir: 1 },
    { instanceId: 'd', s: 102, lateralM: 1.3, dir: 1 },
    { instanceId: 'e', s: 102, lateralM: -1.3, dir: 1 },
  ]
  const slow = planNpcAvoidance(selfAt(), farBlockers, AV)
  assert.equal(slow.action, 'slow')
  assert.equal(slow.lateralOffsetM, 0)
  assert.equal(slow.speedScale, AV.slowSpeedScale)
  assert.equal(slow.blockingId, 'b')
  assert.equal(slow.gapM, 1.5)

  const closeBlockers = [
    { instanceId: 'b', s: 100.5, lateralM: 0.4, dir: -1 },
    { instanceId: 'c', s: 100.5, lateralM: -0.4, dir: 1 },
    { instanceId: 'd', s: 102, lateralM: 1.3, dir: 1 },
    { instanceId: 'e', s: 102, lateralM: -1.3, dir: 1 },
  ]
  const hold = planNpcAvoidance(selfAt(), closeBlockers, AV)
  assert.equal(hold.action, 'hold')
  assert.equal(hold.lateralOffsetM, 0)
  assert.equal(hold.speedScale, AV.holdSpeedScale)
  assert.equal(hold.speedScale, 0)
  assert.equal(hold.gapM, 0.5)
})

test('avoidance: player bubble -> yield-player (sidestep when clear, slow/hold when boxed in)', () => {
  const direct = planNpcAvoidance(
    selfAt(),
    [{ instanceId: 'player', s: 101.6, lateralM: 0, dir: -1, isPlayer: true }],
    AV,
  )
  assert.equal(direct.action, 'yield-player')
  assert.equal(direct.blockingId, 'player')
  near(Math.abs(direct.targetLateralM), 1.6)
  assert.ok(Math.abs(direct.targetLateralM) >= AV.playerBubbleM)
  assert.equal(direct.speedScale, AV.slowSpeedScale)

  const offset = planNpcAvoidance(
    selfAt(),
    [{ instanceId: 'player', s: 101.6, lateralM: 0.8, dir: -1, isPlayer: true }],
    AV,
  )
  assert.equal(offset.action, 'yield-player')
  assert.ok(offset.lateralOffsetM < 0)
  near(offset.targetLateralM, -0.8)
  assert.ok(Math.abs(0.8 - offset.targetLateralM) >= AV.playerBubbleM)

  // boxed in: player ahead, bystanders block both candidate sidelanes -> slow, then hold
  const boxedSlow = planNpcAvoidance(selfAt(), [
    { instanceId: 'player', s: 101.2, lateralM: 0, dir: -1, isPlayer: true },
    { instanceId: 'd', s: 101.5, lateralM: 1.6, dir: 1 },
    { instanceId: 'e', s: 101.5, lateralM: -1.6, dir: 1 },
  ], AV)
  assert.equal(boxedSlow.action, 'yield-player')
  assert.equal(boxedSlow.lateralOffsetM, 0)
  assert.equal(boxedSlow.speedScale, AV.slowSpeedScale)

  const boxedHold = planNpcAvoidance(selfAt(), [
    { instanceId: 'player', s: 100.6, lateralM: 0, dir: -1, isPlayer: true },
    { instanceId: 'd', s: 101.5, lateralM: 1.6, dir: 1 },
    { instanceId: 'e', s: 101.5, lateralM: -1.6, dir: 1 },
  ], AV)
  assert.equal(boxedHold.action, 'yield-player')
  assert.equal(boxedHold.speedScale, AV.holdSpeedScale)
  assert.equal(boxedHold.speedScale, 0)
})

test('avoidance: standing actors use |ds|, input is not mutated, bad input throws', () => {
  const stand = planNpcAvoidance(selfAt({ dir: 0 }), [{ instanceId: 'b', s: 101.5, lateralM: 0, dir: 0 }], AV)
  assert.notEqual(stand.action, 'continue')
  assert.equal(stand.blockingId, 'b')
  assert.equal(stand.gapM, 1.5)
  const undefDir = planNpcAvoidance({ instanceId: 'a', s: 100, lateralM: 0 }, [{ instanceId: 'b', s: 101.5, lateralM: 0 }], AV)
  assert.ok(['sidestep-left', 'sidestep-right'].includes(undefDir.action))

  const self = selfAt()
  const others = [{ instanceId: 'b', s: 101.5, lateralM: 0, dir: -1 }]
  const before = JSON.stringify([self, others, AV])
  planNpcAvoidance(self, others, AV)
  assert.equal(JSON.stringify([self, others, AV]), before, 'planNpcAvoidance must not mutate inputs')

  assert.throws(() => planNpcAvoidance({ instanceId: 'a', s: Number.NaN, lateralM: 0 }, [], AV), RangeError)
  // malformed neighbour records are ignored rather than crashing
  const plan = planNpcAvoidance(selfAt(), [{ instanceId: 'bad', s: null, lateralM: 0 }], AV)
  assert.equal(plan.action, 'continue')
})

test('spacing: generated cast has no overlaps and a healthy minimum gap', () => {
  const overlaps = findNpcSpawnOverlaps(POP.instances, AV.minSpawnGapM)
  assert.deepEqual(overlaps, [])
  const gap = minNpcSpawnGap(POP.instances)
  assert.ok(gap >= 4, 'minimum pairwise street gap is ' + gap + ' m (>= 4)')
  near(gap, 4.61410879802373, 1e-9)
  assert.equal(Number.isFinite(gap), true)
  assert.equal(minNpcSpawnGap(POP.instances), gap)
  const wider = findNpcSpawnOverlaps(POP.instances, 5)
  assert.ok(wider.length > 0, 'a 5 m threshold does report the tight hongmengong cluster')
  assert.ok(wider.every((o) => o.distanceM < 5))
})

test('spacing: findNpcSpawnOverlaps reports synthetic overlaps and distance is symmetric', () => {
  const fake = [
    { instanceId: 'x', s: 0, lateralM: 0 },
    { instanceId: 'y', s: 0, lateralM: 0.5 },
    { instanceId: 'z', s: 10, lateralM: 0 },
  ]
  near(npcStreetDistance(fake[0], fake[1]), 0.5)
  assert.equal(npcStreetDistance(fake[0], fake[1]), npcStreetDistance(fake[1], fake[0]))
  assert.equal(npcStreetDistance(fake[0], fake[2]), 10)
  const found = findNpcSpawnOverlaps(fake, 1)
  assert.equal(found.length, 1)
  assert.equal(found[0].a, 'x')
  assert.equal(found[0].b, 'y')
  near(found[0].distanceM, 0.5)
  assert.deepEqual(findNpcSpawnOverlaps(fake, 0.1), [])
  assert.equal(minNpcSpawnGap(fake), 0.5)
  assert.equal(minNpcSpawnGap([]), Infinity)
  assert.throws(() => findNpcSpawnOverlaps(fake, -1), RangeError)
})
