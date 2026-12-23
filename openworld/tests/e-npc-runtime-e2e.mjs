/**
 * E NPC population runtime e2e (task-83): real app + real Babylon scene + debug API.
 *
 * Verifies that the E roster population (world-src/npc/e-npc-roster.json → npcPopulation.ts)
 * is wired into the street app by default and is configurable:
 *
 *   counts  — street-visible (active) count, rendered visible pool count, byActivity, hidden reasons
 *   active  — schedule activity → tint colour + display pose (stall → meal → closeStall → rest)
 *   LOD     — full/reduced/billboard tier assignment vs distance, budgets, hysteresis, maxVisible cap
 *   avoid   — player-bubble yield (planNpcAvoidance) shifts lateral only, returns to base afterwards
 *   config  — ?npcs=12 caps visible; ?npcs=0 disables (npcPopulation() === null); API toggles work
 *   meshes  — lightweight marker mesh enabled counts track the pool tiers exactly
 *
 * The NPCs are DESIGN-LEVEL lightweight markers (cylinders / spheres / billboards), NOT final art.
 * All numbers are asserted from the running app via window.__openworld.npcPopulation().
 *
 * Usage: node tests/e-npc-runtime-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/e-npc-runtime-e2e.json + evidence/e-npc-runtime-*.png.
 */
import { writeFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.E_NPC_E2E_OUT || resolve(ROOT, 'evidence', 'e-npc-runtime-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const shaOf = (rel) => { try { return sha256(readFileSync(resolve(ROOT, rel))) } catch { return null } }
const roster = JSON.parse(readFileSync(resolve(ROOT, 'world-src/npc/e-npc-roster.json'), 'utf8'))
const rosterSha = shaOf('world-src/npc/e-npc-roster.json')
const LOD_TIERS = [...roster.lod.tiers].sort((a, b) => a.maxDistanceM - b.maxDistanceM)
const ACTIVITY_COLORS = {
  stall: [0.95, 0.55, 0.14],
  mountain: [0.4, 0.8, 0.42],
  meal: [0.97, 0.78, 0.22],
  closeStall: [0.68, 0.48, 0.9],
  rest: [0.36, 0.58, 0.82],
}
const STREET_VISIBLE_ACTIVITIES = roster.market?.visibleActivities || ['stall', 'meal', 'closeStall']
const NAMED_IDS = roster.named.map((n) => n.npcId)

const checks = []
const samples = {}
const consoleErrors = []
const pageErrors = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null && detail !== '' ? ' — ' + String(detail).slice(0, 260) : ''))
}
const approx = (a, b, eps = 0.05) => Number.isFinite(a) && Math.abs(a - b) <= eps
const coll = (arr) => arr.join(',')
const tierCounts = (p) => ({ full: p.byTier.full.length, reduced: p.byTier.reduced.length, billboard: p.byTier.billboard.length })
const hiddenReasons = (p) => p.hidden.reduce((acc, h) => { acc[h.reason] = (acc[h.reason] || 0) + 1; return acc }, {})
const classify = (d) => { for (const t of LOD_TIERS) if (d <= t.maxDistanceM) return t.tier; return 'culled' }
function summarize(p) {
  if (!p) return null
  return {
    minuteOfDay: p.minuteOfDay, clockText: p.clockText, centerS: p.centerS, centerLateralM: p.centerLateralM,
    counts: p.counts, active: p.active, visible: p.visible, byTier: tierCounts(p),
    byActivity: p.byActivity, allByActivity: p.allByActivity,
    meshStats: p.meshStats, hysteresis: p.hysteresis,
    engaged: p.avoidance.engagedIds, avoidance: p.avoidance.actionCounts,
    hiddenReasons: hiddenReasons(p), meetsStreetMinimum: p.meetsStreetMinimum,
  }
}
const brief = (e) => e && ({ instanceId: e.instanceId, name: e.name, activity: e.activity, activityLabel: e.activityLabel, color: e.color, s: e.s, lateralM: e.lateralM, baseS: e.baseS, baseLateralM: e.baseLateralM, sOffsetM: e.sOffsetM, lateralOffsetM: e.lateralOffsetM, tier: e.tier, distanceM: e.distanceM, world: e.world, avoidance: e.avoidance })

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const waitFor = async (pred, timeout = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(100) } return false }
const waitReadyOn = async (p, timeout = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await p.evaluate(() => !!window.__openworld?.state().ready)) return true } catch {} await p.waitForTimeout(100) } return false }
const waitReady = () => waitReadyOn(page, 90000)
const pop = () => page.evaluate(() => window.__openworld.npcPopulation())
const setTime = (hour, minute) => page.evaluate(([h, m]) => window.__openworld.gameplaySetTime({ hour: h, minute: m }), [hour, minute])
const teleport = (s) => page.evaluate((v) => window.__openworld.teleportAtS(v, 0), s)
const resetLod = () => page.evaluate(() => window.__openworld.npcPopulationResetLod())
const tierOk = (p) => {
  const tc = tierCounts(p)
  return tc.full === p.counts.full && tc.reduced === p.counts.reduced && tc.billboard === p.counts.billboard &&
    tc.full + tc.reduced + tc.billboard === p.counts.visible && p.entries.length === p.counts.visible && p.visibleIds.length === p.counts.visible
}
const budgetOk = (p) => {
  const b = Object.fromEntries(roster.lod.tiers.map((t) => [t.tier, t.budget]))
  return p.counts.full <= b.full && p.counts.reduced <= b.reduced && p.counts.billboard <= b.billboard && p.counts.visible <= p.lod.maxVisible
}
const meshOk = (p) => p.meshStats.total === roster.population.size * 4 &&
  p.meshStats.enabled === p.counts.full * 2 + p.counts.reduced + p.counts.billboard &&
  p.meshStats.byTier.full === p.counts.full * 2 && p.meshStats.byTier.reduced === p.counts.reduced && p.meshStats.byTier.billboard === p.counts.billboard
const tierDistanceOk = (p) => p.entries.every((e) => {
  const expected = classify(e.distanceM)
  return expected === e.tier || (expected === 'full' && p.counts.full >= roster.lod.tiers[0].budget) || (expected === 'reduced' && p.counts.reduced >= roster.lod.tiers[1].budget)
})

let failed = false
try {
  // ==========================================================================
  // A. default street boot (no query): population on, 08:00 at spawn s=1654.6
  // ==========================================================================
  await page.goto(BASE + '/?zone=street&quality=standard&e-npc=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(250)

  const apiKeys = await page.evaluate(() => Object.keys(window.__openworld).filter((k) => k.toLowerCase().includes('population')))
  check('boot.api', ['npcPopulation', 'npcPopulationSetEnabled', 'npcPopulationSetMaxVisible', 'npcPopulationResetLod'].every((k) => apiKeys.includes(k)), apiKeys.join(','))
  let p = await pop()
  samples.boot = summarize(p)
  check('boot.enabledDefault', p && p.enabled === true && p.source === 'default' && p.query === null && p.populationSize === roster.population.size && p.rosterId === roster.id,
    JSON.stringify({ enabled: p?.enabled, source: p?.source, size: p?.populationSize }))
  check('counts.bootTime', p.minuteOfDay === 480 && p.clockText === '08:00' && approx(p.centerS, 1654.6, 1.0), p.minuteOfDay + ' · ' + p.clockText + ' · s=' + p.centerS)
  check('counts.bootActive', p.active === 20 && p.counts.streetVisible === 20 && p.activeIds.length === 20 && p.allByActivity.stall === 20 && p.allByActivity.mountain === 2 && p.allByActivity.rest === 8,
    JSON.stringify(p.allByActivity))
  check('counts.bootVisibleAtSpawn', p.counts.visible === 9 && p.visible === 9 && p.entries.length === 9 && p.visibleIds.length === 9 && p.counts.inView === 9 && p.meetsStreetMinimum === false,
    JSON.stringify(p.counts))
  check('counts.bootTierConsistent', tierOk(p) && budgetOk(p), JSON.stringify({ tier: tierCounts(p), budgets: roster.lod.tiers.map((t) => t.budget), counts: p.counts }))
  check('counts.bootHiddenReasons', p.hidden.length === 21 && p.hidden.filter((h) => h.reason === 'off-shift').length === 10 && p.hidden.filter((h) => h.reason === 'out-of-range').length === 11,
    JSON.stringify(hiddenReasons(p)))
  check('counts.bootEntriesWellFormed', p.entries.every((e) => Number.isFinite(e.world.x) && Number.isFinite(e.world.z) && Number.isFinite(e.distanceM) && STREET_VISIBLE_ACTIVITIES.includes(e.activity) && Array.isArray(e.color) && e.color.length === 3) && new Set(p.visibleIds).size === p.visibleIds.length,
    'entries=' + p.entries.length)
  check('mesh.bootStats', meshOk(p) && p.meshStats.enabled === 11 && p.meshStats.total === 120, JSON.stringify(p.meshStats))
  check('counts.bootVisibleByActivity', p.byActivity.stall === 9 && Object.values(p.byActivity).reduce((a, b) => a + b, 0) === p.counts.visible, JSON.stringify(p.byActivity))
  check('errors.boot', (await page.evaluate(() => window.__openworld.errors())).length === 0 && consoleErrors.length === 0 && pageErrors.length === 0, 'console=' + consoleErrors.length + ' page=' + pageErrors.length)

  // ==========================================================================
  // B. main street centre (s≈1759.6 at 08:00): >= 12 visible + all 5 named
  // ==========================================================================
  await teleport(1760)
  await page.waitForTimeout(150)
  p = await pop()
  samples.main0800 = summarize(p)
  check('counts.mainStreetVisible0800', approx(p.centerS, 1759.6, 0.2) && p.counts.visible === 18 && p.meetsStreetMinimum === true, JSON.stringify({ centerS: p.centerS, counts: p.counts }))
  check('counts.mainStreetAtLeast12', p.counts.visible >= 12 && p.counts.streetVisible === 20 && p.activeIds.length === 20, 'visible=' + p.counts.visible + ' active=' + p.counts.streetVisible)
  check('lod.main0800Tiers', tierCounts(p).full === 3 && tierCounts(p).reduced === 1 && tierCounts(p).billboard === 14 && tierOk(p) && budgetOk(p), JSON.stringify(tierCounts(p)))
  check('active.mainAllNamedVisible', p.entries.filter((e) => e.named).length === 5 && NAMED_IDS.every((id) => p.visibleIds.includes(id)), p.entries.filter((e) => e.named).map((e) => e.instanceId).join(','))
  check('mesh.mainStats', meshOk(p) && p.meshStats.enabled === 21, JSON.stringify(p.meshStats))
  check('avoid.mainCentreEngaged', p.avoidance.engagedIds.includes('npc.e.amb.food.05') && p.avoidance.actionCounts['yield-player'] >= 1 && p.entries.find((e) => e.instanceId === 'npc.e.amb.food.05')?.avoidance.action === 'yield-player', JSON.stringify(p.avoidance.engagedIds))
  await resetLod()
  p = await pop()
  check('lod.main0800DistanceRule', p.hysteresis.applied === false && tierDistanceOk(p) && p.entries.every((e) => classify(e.distanceM) === e.tier), 'fresh classification after resetLod')

  // ==========================================================================
  // C. 10:00 activity wall: 27 on-shift / 23 visible at the market centre
  // ==========================================================================
  await setTime(10, 0)
  p = await pop()
  samples.tenHundred = summarize(p)
  check('counts.1000Active27', p.minuteOfDay === 600 && p.clockText === '10:00' && p.active === 27 && p.counts.streetVisible === 27 && p.activeIds.length === 27,
    'minute=' + p.minuteOfDay + ' active=' + p.active + ' streetVisible=' + p.counts.streetVisible)
  check('active.1000AllStall', p.allByActivity.stall === 27 && p.allByActivity.mountain === 3 && p.byActivity.stall === p.counts.visible && p.byActivity.meal === 0 && p.allByActivity.meal === 0,
    JSON.stringify(p.allByActivity))
  check('counts.1000Visible23', p.counts.visible === 23 && p.visible === 23 && p.entries.length === 23 && p.meetsStreetMinimum === true && p.counts.inView === 23,
    JSON.stringify(p.counts))
  check('counts.1000Hidden', p.hidden.length === 7 && hiddenReasons(p)['off-shift'] === 3 && hiddenReasons(p)['out-of-range'] === 4, JSON.stringify(hiddenReasons(p)))
  {
    const r = await resetLod()
    check('lod.1000FreshCounts', r.counts.visible === 23 && r.counts.full === 3 && r.counts.reduced === 4 && r.counts.billboard === 16 && tierDistanceOk(r) && budgetOk(r), JSON.stringify(tierCounts(r)))
    check('lod.1000MeshTracksTiers', meshOk(r) && r.meshStats.enabled === 26, JSON.stringify(r.meshStats))
  }
  p = await pop()
  const pancakeStall = brief(p.entries.find((e) => e.instanceId === 'npc.e.street.pancake'))
  check('active.1000PancakeStallPose', pancakeStall && pancakeStall.activity === 'stall' && pancakeStall.activityLabel === '摆摊' && pancakeStall.s === 1705 && pancakeStall.lateralM === -1.2 && coll(pancakeStall.color) === coll(ACTIVITY_COLORS.stall), JSON.stringify(pancakeStall))
  const teaAtTen = p.entries.find((e) => e.instanceId === 'npc.cslice.tea')
  const vendorAtTen = p.entries.find((e) => e.instanceId === 'npc.e.amb.vendor.01')
  samples.tenEntries = { pancake: pancakeStall, tea: brief(teaAtTen), vendor01: brief(vendorAtTen), byTier: p.byTier }
  check('active.1000NamedTeaAndVendorVisible', !!teaAtTen && teaAtTen.named && teaAtTen.activity === 'stall' && !!vendorAtTen && vendorAtTen.activity === 'stall' && vendorAtTen.tier === 'full', 'tea=' + teaAtTen?.tier + ' vendor01=' + vendorAtTen?.tier)

  // ==========================================================================
  // D. 11:00 → pancake switches stall → meal: colour + position change
  // ==========================================================================
  await setTime(11, 0)
  p = await pop()
  samples.elevenHundred = summarize(p)
  const pancakeMeal = brief(p.entries.find((e) => e.instanceId === 'npc.e.street.pancake'))
  check('active.1100MealColorAndPose', p.minuteOfDay === 660 && pancakeMeal && pancakeMeal.activity === 'meal' && pancakeMeal.activityLabel === '用膳' && coll(pancakeMeal.color) === coll(ACTIVITY_COLORS.meal), JSON.stringify(pancakeMeal))
  check('active.1100MealOffset', pancakeMeal.s === 1706.6 && pancakeMeal.lateralM === -0.78 && pancakeMeal.sOffsetM === 1.6 && approx(pancakeMeal.lateralOffsetM, 0.42, 0.001), JSON.stringify({ s: pancakeMeal.s, lat: pancakeMeal.lateralM, ds: pancakeMeal.sOffsetM, dl: pancakeMeal.lateralOffsetM }))
  check('active.1100WorldMoved', Math.hypot(pancakeMeal.world.x - pancakeStall.world.x, pancakeMeal.world.z - pancakeStall.world.z) > 0.5, 'Δxz=' + Math.hypot(pancakeMeal.world.x - pancakeStall.world.x, pancakeMeal.world.z - pancakeStall.world.z).toFixed(2))
  check('active.1100MealCounts', p.byActivity.meal === 1 && p.allByActivity.meal === 2 && p.active === 26 && p.counts.visible === 22 && p.counts.streetVisible === 26, JSON.stringify({ byActivity: p.byActivity, all: p.allByActivity, counts: p.counts }))
  check('active.1100ColorChanged', coll(pancakeMeal.color) !== coll(pancakeStall.color) && tierOk(p) && budgetOk(p), JSON.stringify({ from: pancakeStall.color, to: pancakeMeal.color }))

  // ==========================================================================
  // E. 18:30 → closeStall: pack-up pose (s +0.9, lateral +0.25 outwards), purple tint
  // ==========================================================================
  await setTime(18, 30)
  p = await pop()
  samples.eighteenThirty = summarize(p)
  const vendorClose = brief(p.entries.find((e) => e.instanceId === 'npc.e.amb.vendor.01'))
  check('active.1830CloseStall', p.minuteOfDay === 1110 && vendorClose && vendorClose.activity === 'closeStall' && vendorClose.activityLabel === '收摊' && coll(vendorClose.color) === coll(ACTIVITY_COLORS.closeStall), JSON.stringify(vendorClose))
  check('active.1830CloseStallPose', vendorClose.s === 1768.9 && vendorClose.lateralM === -1.55 && vendorClose.sOffsetM === 0.9 && approx(vendorClose.lateralOffsetM, -0.25, 0.001), JSON.stringify({ s: vendorClose.s, lat: vendorClose.lateralM }))
  check('active.1830Counts', p.active === 17 && p.counts.streetVisible === 17 && p.byActivity.closeStall === 9 && p.byActivity.stall === 6 && p.allByActivity.closeStall === 11 && p.allByActivity.rest === 13 && p.counts.visible === 15,
    JSON.stringify({ byActivity: p.byActivity, all: p.allByActivity, counts: p.counts }))
  check('active.1830TierConsistent', tierOk(p) && budgetOk(p), JSON.stringify(tierCounts(p)))

  // ==========================================================================
  // F. 03:00 → all 30 rest: zero visible, zero enabled meshes, all off-shift
  // ==========================================================================
  await setTime(3, 0)
  p = await pop()
  samples.threeAm = summarize(p)
  check('counts.0300NoVisible', p.minuteOfDay === 180 && p.active === 0 && p.visible === 0 && p.counts.visible === 0 && p.entries.length === 0 && p.activeIds.length === 0 && p.meetsStreetMinimum === false, JSON.stringify(p.counts))
  check('counts.0300AllRestOffShift', p.allByActivity.rest === 30 && p.hidden.length === 30 && p.hidden.every((h) => h.reason === 'off-shift') && Object.values(p.byActivity).every((v) => v === 0), JSON.stringify(p.allByActivity))
  check('mesh.0300AllDisabled', p.meshStats.enabled === 0 && p.meshStats.byTier.full === 0 && p.meshStats.byTier.reduced === 0 && p.meshStats.byTier.billboard === 0, JSON.stringify(p.meshStats))

  // Back to 10:00 → state restores
  await setTime(10, 0)
  await resetLod()
  p = await pop()
  check('counts.1000Restored', p.minuteOfDay === 600 && p.counts.visible === 23 && p.active === 27 && tierOk(p) && meshOk(p), JSON.stringify(p.counts))

  // ==========================================================================
  // G. LOD distance: 1660 → 14 visible (3/2/9), culled/out-of-range counted; 1760 → 23
  // ==========================================================================
  await teleport(1660)
  p = await pop()
  samples.lod1660 = summarize(p)
  check('lod.1660Counts', approx(p.centerS, 1659.6, 0.2) && p.counts.visible === 14 && p.counts.full === 3 && p.counts.reduced === 2 && p.counts.billboard === 9 && p.counts.inView === 14, JSON.stringify({ centerS: p.centerS, counts: p.counts }))
  check('lod.1660HiddenOutOfRange', hiddenReasons(p)['out-of-range'] === 13 && hiddenReasons(p)['off-shift'] === 3 && hiddenReasons(p)['budget'] === undefined,
    JSON.stringify(hiddenReasons(p)))
  check('lod.1660DistanceRule', p.hysteresis.applied === false && tierDistanceOk(p) && p.entries.every((e) => classify(e.distanceM) === e.tier), 'fresh classification after >20m jump')
  check('lod.1660MeetsStreetMinimum', p.meetsStreetMinimum === true && p.counts.visible >= 12 && meshOk(p) && budgetOk(p), 'visible=' + p.counts.visible + ' meshes=' + p.meshStats.enabled)
  const fullAt1660 = coll(p.byTier.full)
  await teleport(1760)
  await resetLod()
  p = await pop()
  samples.lod1760Fresh = summarize(p)
  check('lod.1760FreshCounts', p.counts.visible === 23 && p.counts.full === 3 && p.counts.reduced === 4 && p.counts.billboard === 16 && tierDistanceOk(p), JSON.stringify(tierCounts(p)))
  check('lod.tierSetsDifferByCamera', fullAt1660 !== coll(p.byTier.full) && fullAt1660.length > 0 && p.byTier.full.length > 0, 'full@1660=[' + fullAt1660 + '] full@1760=[' + coll(p.byTier.full) + ']')

  // hysteresis: a small camera step (<20 m) keeps previous tiers and reports applied=true
  await teleport(1761)
  p = await pop()
  samples.lodHysteresis = { centerS: p.centerS, hysteresis: p.hysteresis, counts: p.counts }
  check('lod.hysteresisAppliedOnSmallStep', p.hysteresis.applied === true && p.hysteresis.trackedTiers > 0 && p.counts.visible >= 12 && tierOk(p) && budgetOk(p), JSON.stringify(p.hysteresis))
  const r2 = await resetLod()
  check('lod.resetDropsHysteresis', r2.hysteresis.applied === false && tierDistanceOk(r2), JSON.stringify(r2.hysteresis))

  // maxVisible cap = 12 via API → 12 visible (>= street min), budget-hidden 11
  await teleport(1760)
  const capped = await page.evaluate(() => window.__openworld.npcPopulationSetMaxVisible(12))
  await page.waitForTimeout(100)
  samples.maxVisible12 = summarize(capped)
  check('lod.maxVisibleCap12', capped.counts.visible === 12 && capped.entries.length === 12 && capped.visible === 12 && capped.counts.inView === 23 && capped.lod.maxVisible === 12 && capped.config.maxVisibleOverride === 12,
    JSON.stringify({ counts: capped.counts, lod: capped.lod }))
  check('lod.maxVisible12HiddenBudget', hiddenReasons(capped)['budget'] === 11 && capped.meetsStreetMinimum === true && tierOk(capped) && budgetOk(capped) && meshOk(capped), JSON.stringify(hiddenReasons(capped)))
  const restoredCap = await page.evaluate(() => window.__openworld.npcPopulationSetMaxVisible(null))
  await page.waitForTimeout(100)
  check('lod.maxVisibleRestored', restoredCap.counts.visible === 23 && restoredCap.lod.maxVisible === 24 && restoredCap.config.maxVisibleOverride === null && meshOk(restoredCap), JSON.stringify(restoredCap.counts))

  // ==========================================================================
  // H. avoidance: stand next to vendor.01 (s=1768, lateral -1.3) → yield-player lateral shift
  // ==========================================================================
  await teleport(1767.5)
  p = await pop()
  samples.avoidNear = { centerS: p.centerS, engaged: p.avoidance.engagedIds, avoidance: p.avoidance.actionCounts }
  const vendorAvoid = brief(p.entries.find((e) => e.instanceId === 'npc.e.amb.vendor.01'))
  check('active.avoidYieldPlayer', p.avoidance.engagedIds.includes('npc.e.amb.vendor.01') && vendorAvoid && vendorAvoid.avoidance.action === 'yield-player' && vendorAvoid.avoidance.blockingId === 'player' && approx(vendorAvoid.avoidance.gapM, 0.4, 0.15),
    JSON.stringify(vendorAvoid?.avoidance))
  check('active.avoidLateralOnly', vendorAvoid.lateralM === -1.6 && vendorAvoid.baseLateralM === -1.3 && approx(vendorAvoid.avoidance.lateralOffsetM, -0.3, 0.001) && vendorAvoid.s === 1768 && vendorAvoid.baseS === 1768,
    JSON.stringify({ base: vendorAvoid.baseLateralM, now: vendorAvoid.lateralM, s: vendorAvoid.s }))
  check('active.avoidPlayerRecorded', p.avoidance.player && approx(p.avoidance.player.s, p.centerS, 0.01) && p.avoidance.player.lateralM === p.centerLateralM, JSON.stringify(p.avoidance.player))
  await teleport(1700)
  p = await pop()
  const vendorFar = p.instances.find((i) => i.instanceId === 'npc.e.amb.vendor.01')
  check('active.avoidReleasesWhenPlayerLeaves', p.avoidance.engagedIds.length === 0 && vendorFar && vendorFar.avoidance.action === 'continue' && vendorFar.lateralM === vendorFar.baseLateralM && vendorFar.s === vendorFar.baseS,
    JSON.stringify({ engaged: p.avoidance.engagedIds, lat: vendorFar?.lateralM }))
  check('active.avoidCountsSumToOnShift', Object.values(p.avoidance.actionCounts).reduce((a, b) => a + b, 0) === p.active, JSON.stringify(p.avoidance.actionCounts))

  // ==========================================================================
  // I. API enable toggle: all meshes off → all back on
  // ==========================================================================
  const offRet = await page.evaluate(() => window.__openworld.npcPopulationSetEnabled(false))
  const offView = await pop()
  check('counts.disabledByApi', offRet === false && offView.enabled === false && offView.counts.visible === 0 && offView.entries.length === 0 && offView.meshStats.enabled === 0 && offView.meshStats.total === 120,
    JSON.stringify({ enabled: offView.enabled, counts: offView.counts, mesh: offView.meshStats.enabled }))
  const onRet = await page.evaluate(() => window.__openworld.npcPopulationSetEnabled(true))
  await page.waitForTimeout(100)
  p = await pop()
  check('counts.enabledAgain', onRet === true && p.enabled === true && p.counts.visible === 16 && p.entries.length === 16 && meshOk(p) && tierOk(p), JSON.stringify(p.counts))

  // return to the market centre at 10:00 for the visual evidence shot
  await teleport(1760)
  await resetLod()
  await page.waitForTimeout(250)
  p = await pop()
  samples.finalTenHundred = summarize(p)
  check('counts.finalMarketVisible', p.minuteOfDay === 600 && p.counts.visible === 23 && p.active === 27 && p.meetsStreetMinimum === true, JSON.stringify(p.counts))
  const hudBefore = await page.evaluate(() => document.getElementById('hud-npc-pop')?.textContent ?? null)
  check('hud.npcReadout', hudBefore !== null && hudBefore.includes('23 可见') && hudBefore.includes('27 在岗'), String(hudBefore))
  // Hide the title overlay (same path as the Start button) so the screenshot shows the live street.
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(500)
  const shotPath = resolve(SHOT_DIR, 'e-npc-runtime-market-10h.png')
  await page.screenshot({ path: shotPath })
  let shotBytes = 0
  try { shotBytes = statSync(shotPath).size } catch {}
  check('shot.market10h', shotBytes > 100000, shotBytes + ' B → ' + shotPath)
  samples.screenshot = { path: shotPath, bytes: shotBytes }

  // 18:30 closing shot: same camera, live street, closeStall purple markers.
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 18, minute: 30 }))
  await page.waitForTimeout(350)
  const closing = await pop()
  check('shot.closingCloseStallVisible', closing.byActivity.closeStall >= 9 && closing.minuteOfDay >= 1110 && closing.minuteOfDay <= 1112, JSON.stringify({ minute: closing.minuteOfDay, byActivity: closing.byActivity }))
  const shotPath2 = resolve(SHOT_DIR, 'e-npc-runtime-market-1830-closing.png')
  await page.screenshot({ path: shotPath2 })
  let shotBytes2 = 0
  try { shotBytes2 = statSync(shotPath2).size } catch {}
  check('shot.closingPng', shotBytes2 > 100000, shotBytes2 + ' B → ' + shotPath2)
  samples.screenshotClosing = { path: shotPath2, bytes: shotBytes2, minuteOfDay: closing.minuteOfDay, byActivity: closing.byActivity }

  check('errors.final', (await page.evaluate(() => window.__openworld.errors())).length === 0 && consoleErrors.length === 0 && pageErrors.length === 0, 'console=' + consoleErrors.length + ' page=' + pageErrors.length + ' api=' + JSON.stringify(await page.evaluate(() => window.__openworld.errors())))
  await context.close()

  // ==========================================================================
  // J. query config: ?npcs=12 caps visible and still meets the 12 minimum
  // ==========================================================================
  const ctx12 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page12 = await ctx12.newPage()
  const errs12 = []
  page12.on('console', (m) => { if (m.type() === 'error') errs12.push(m.text().slice(0, 300)) })
  page12.on('pageerror', (e) => errs12.push(String(e).slice(0, 300)))
  await page12.goto(BASE + '/?zone=street&quality=standard&npcs=12&e-npc=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready12 = await waitReadyOn(page12, 90000)
  check('cfg12.ready', ready12)
  if (ready12) {
    await page12.evaluate(() => window.__openworld.teleportAtS(1760, 0))
    await page12.evaluate(() => window.__openworld.gameplaySetTime({ hour: 10, minute: 0 }))
    await page12.evaluate(() => window.__openworld.npcPopulationResetLod())
    await page12.waitForTimeout(150)
    const q12 = await page12.evaluate(() => window.__openworld.npcPopulation())
    samples.cfg12 = summarize(q12)
    check('cfg12.clear', q12 && q12.enabled === true && q12.source === 'query' && q12.query === '12' && q12.config.maxVisibleOverride === 12 && q12.lod.maxVisible === 12, JSON.stringify({ source: q12?.source, query: q12?.query, config: q12?.config }))
    check('cfg12.visible12', q12.counts.visible === 12 && q12.entries.length === 12 && q12.counts.inView === 23 && q12.meetsStreetMinimum === true, JSON.stringify(q12.counts))
    check('cfg12.meshAndBudget', meshOk(q12) && tierOk(q12) && budgetOk(q12) && hiddenReasons(q12)['budget'] === 11, JSON.stringify({ mesh: q12.meshStats, hidden: hiddenReasons(q12) }))
    check('cfg12.noErrors', errs12.length === 0 && (await page12.evaluate(() => window.__openworld.errors())).length === 0, 'errs=' + errs12.length)
  }
  await ctx12.close()

  // ==========================================================================
  // K. query config: ?npcs=0 disables the population (and leaves B4 npc() null)
  // ==========================================================================
  const ctx0 = await browser.newContext({ viewport: { width: 1000, height: 640 } })
  const page0 = await ctx0.newPage()
  const errs0 = []
  page0.on('console', (m) => { if (m.type() === 'error') errs0.push(m.text().slice(0, 300)) })
  page0.on('pageerror', (e) => errs0.push(String(e).slice(0, 300)))
  await page0.goto(BASE + '/?zone=street&quality=standard&npcs=0&e-npc=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready0 = await waitReadyOn(page0, 90000)
  check('cfg0.ready', ready0)
  if (ready0) {
    const offAll = await page0.evaluate(() => ({ pop: window.__openworld.npcPopulation(), b4: window.__openworld.npc(), errors: window.__openworld.errors() }))
    check('cfg0.populationNull', offAll.pop === null, 'npcPopulation() = ' + JSON.stringify(offAll.pop))
    check('cfg0.b4Untouched', offAll.b4 === null && offAll.errors.length === 0 && errs0.length === 0, JSON.stringify({ b4: offAll.b4, errors: offAll.errors }))
  }
  await ctx0.close()

  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('E-NPC-RUNTIME-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  ok: !failed && summary.fail === 0,
  summary,
  checks,
  samples,
  consoleErrors,
  pageErrors,
  provenance: {
    note: 'design-level lightweight NPC markers (cylinders/spheres/billboards) — NOT final art',
    rosterId: roster.id,
    rosterPopSize: roster.population.size,
    rosterSha256: rosterSha,
    appSha256: shaOf('src/game/app.ts'),
    frameSha256: shaOf('src/game/npcPopulationFrame.ts'),
    runtimeSha256: shaOf('src/game/npcPopulationRuntime.ts'),
    e2eSha256: shaOf('tests/e-npc-runtime-e2e.mjs'),
  },
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nE-NPC-RUNTIME-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks → ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
