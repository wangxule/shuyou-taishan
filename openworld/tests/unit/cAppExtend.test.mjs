/**
 * C extend (task-65) unit tests — design-level timeWeather + shop/wallet wiring.
 *
 * Covers: extension content validation/merge, data-driven guard, controller world
 * clock + runtime.setTime/setWeather sync, time/weather condition gates,
 * kind:'shop' interaction -> active shop view, wallet initial seeding (once),
 * buy/sell/stock/buyLimit/insufficient-funds gates, onBuy codex + collect quest,
 * and save round-trips (GameplayState counters + SaveStateV1.timeWeather).
 * No DOM / no browser: same GameplayController the app uses.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { validateGameplayContent } from '../../src/gameplay/index.ts'
import { validateShopContent } from '../../src/gameplay/shop.ts'
import { walletBalances } from '../../src/gameplay/wallet.ts'
import { GameplayController, WALLET_SEED_COUNTER } from '../../src/ui/gameplayController.ts'
import { mergeGameplayContent } from '../../src/ui/gameplayExtend.ts'
import { SaveService, newSaveState, migrateSave } from '../../src/core/saveService.ts'
import { deserializeTimeWeatherState, getTimeWeatherView } from '../../src/world/timeWeather.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const BASE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
const EXT_FILE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-slice-extend.json'), 'utf8'))
const EXT = EXT_FILE.gameplay
const SHOPS = EXT_FILE.shops
const WALLET_INITIAL = EXT_FILE.walletInitial
const CONTENT = mergeGameplayContent(BASE, EXT)
const STREET_S_MIN = 1652.6
const STREET_S_MAX = 1897.5
const SEED = 20261220

const clone = (v) => JSON.parse(JSON.stringify(v))
const freshContent = () => clone(CONTENT)
const freshShops = () => clone(SHOPS)
const newController = (initialS = 1654.2, over = {}) => new GameplayController({
  content: freshContent(),
  initialS,
  shopContent: freshShops(),
  walletInitial: { ...WALLET_INITIAL },
  timeWeatherOptions: { seed: SEED },
  ...over,
})

/** Open the morning market by using its kind:'shop' interaction at s=1808. */
function openMorning(c) {
  c.setS(1808)
  const out = c.interact()
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.equal(c.snapshot().shop?.id, 'shop.cslice.morning')
  return c.snapshot().shop
}

/** Open the incense shop at s=1888 (may be condition-locked). */
function openIncense(c) {
  c.setS(1888)
  const out = c.interact()
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.equal(c.snapshot().shop?.id, 'shop.cslice.incense')
  return c.snapshot().shop
}

const offer = (shop, id) => shop.offers.find((o) => o.id === id)

// ===========================================================================
// extension content
// ===========================================================================

test('extend content: merged gameplay + shop table validate; base slice content is unchanged', () => {
  assert.deepEqual(validateGameplayContent(CONTENT), [])
  assert.deepEqual(validateShopContent(SHOPS, CONTENT), [])
  // base (task-62) content still has its own shape (it was not edited)
  assert.equal(BASE.items.length, 3)
  assert.equal(BASE.codex.length, 4)
  assert.equal(BASE.quests.length, 2)
  assert.equal(BASE.dialogues.length, 3)
  assert.equal(BASE.interactions.length, 6)
  assert.equal(BASE.stamps.length, 2)
  assert.equal(BASE.regions.length, 1)
  assert.equal(CONTENT.items.length, 6)
  assert.equal(CONTENT.codex.length, 6)
  assert.equal(CONTENT.quests.length, 3)
  assert.equal(CONTENT.interactions.length, 8)
  assert.equal(SHOPS.shops.length, 2)
  assert.equal(SHOPS.currencies.length, 2)
})

test('extend content: design-level markers, street s bounds, disjoint prompt ranges', () => {
  assert.match(EXT_FILE.$comment, /DESIGN-LEVEL TEST CONTENT/)
  assert.match(EXT_FILE.$comment, /设计级/)
  for (const group of ['items', 'codex', 'quests', 'interactions']) {
    for (const def of EXT[group]) assert.ok(def.id.includes('cslice'), group + ' id not slice-scoped: ' + def.id)
  }
  for (const s of SHOPS.shops) assert.ok(s.id.includes('cslice') && s.name.includes('设计级'), s.id)
  for (const i of EXT.interactions) assert.ok(i.s >= STREET_S_MIN && i.s <= STREET_S_MAX, i.id + ' s out of street')
  for (const q of EXT.quests) assert.match(q.chapter, /设计级/)
  for (const item of EXT.items) assert.match(item.name, /设计级/)
  // merged ranges stay disjoint (one deterministic prompt at any s)
  const intervals = CONTENT.interactions.map((i) => ({ id: i.id, s: i.s, r: i.radiusM ?? 2.5 })).sort((a, b) => a.s - b.s)
  for (let i = 1; i < intervals.length; i++) {
    const prev = intervals[i - 1], cur = intervals[i]
    assert.ok(prev.s + prev.r < cur.s - cur.r + 1e-9, prev.id + ' overlaps ' + cur.id)
  }
  assert.ok(CONTENT.interactions.some((i) => i.id === 'int.cslice.morning.shop' && i.kind === 'shop'))
  assert.ok(CONTENT.interactions.some((i) => i.id === 'int.cslice.incense.shop' && i.kind === 'shop'))
})

test('extend content: shop references + wallet initial are well-formed', () => {
  const itemIds = new Set(CONTENT.items.map((i) => i.id))
  const codexIds = new Set(CONTENT.codex.map((c) => c.id))
  for (const shop of SHOPS.shops) {
    for (const o of shop.offers) assert.ok(itemIds.has(o.itemId), 'unknown item ' + o.itemId)
    for (const e of [...(shop.offers.flatMap((o) => [...(o.onBuy ?? []), ...(o.onSell ?? [])]))]) {
      if (e.type === 'unlockCodex') assert.ok(codexIds.has(e.id), 'unknown codex ' + e.id)
    }
  }
  const currencyIds = new Set(SHOPS.currencies.map((c) => c.id))
  for (const [cur, amount] of Object.entries(WALLET_INITIAL)) {
    assert.ok(currencyIds.has(cur), 'walletInitial currency not declared: ' + cur)
    assert.ok(Number.isInteger(amount) && amount > 0, 'walletInitial amount: ' + amount)
  }
  assert.deepEqual(Object.keys(WALLET_INITIAL).sort(), ['coin', 'token'])
})

test('extend source is data-driven: no extension content ids hardcoded in app / controller / ui', () => {
  const files = ['src/game/app.ts', 'src/ui/gameplayController.ts', 'src/ui/gameplayUi.ts', 'src/ui/gameplayExtend.ts']
  const sources = files.map((f) => readFileSync(join(ROOT, f), 'utf8'))
  const ids = []
  for (const group of ['items', 'codex', 'quests', 'interactions']) for (const def of EXT[group]) ids.push(def.id)
  for (const s of SHOPS.shops) ids.push(s.id)
  for (const c of SHOPS.currencies) ids.push(c.id)
  for (const id of ids) for (let i = 0; i < files.length; i++) assert.equal(sources[i].includes(id), false, files[i] + ' hardcodes ' + id)
  assert.ok(sources[0].includes('c-slice-extend.json'))
  assert.ok(sources[0].includes('mergeGameplayContent'))
})

// ===========================================================================
// time / weather -> runtime.setTime / setWeather
// ===========================================================================

test('timeWeather: boots at 08:00 spring clear and syncs runtime.setTime/setWeather', () => {
  const c = newController()
  const tw = c.snapshot().timeWeather
  assert.equal(tw.clockText, '08:00')
  assert.equal(tw.day, 0)
  assert.equal(tw.season, 'spring')
  assert.equal(tw.seasonLabel, '春')
  assert.equal(tw.weather, 'clear')
  assert.equal(tw.weatherLabel, '晴')
  assert.equal(tw.timeContext.minuteOfDay, 480)
  assert.equal(tw.timeContext.season, 'spring')
  assert.deepEqual(tw.runtimeTime, { minuteOfDay: 480, season: 'spring' })
  assert.equal(tw.runtimeWeather, 'clear')
  assert.deepEqual(c.runtime.time, { minuteOfDay: 480, season: 'spring' })
  assert.equal(c.runtime.weather, 'clear')
})

test('timeWeather: tickTimeWeather advances the clock and re-syncs runtime; advance() ticks too', () => {
  const c = newController()
  c.tickTimeWeather(1) // default 1 game minute per real second
  assert.equal(c.timeWeatherView().clockText, '08:01')
  assert.equal(c.timeWeatherView().timeContext.minuteOfDay, 481)
  assert.deepEqual(c.runtime.time, { minuteOfDay: 481, season: 'spring' })
  c.tickTimeWeather(0)
  c.tickTimeWeather(-5)
  assert.equal(c.timeWeatherView().clockText, '08:01', 'non-positive ticks are ignored')
  // a 90-second tick crosses the clear hold (end 09:11) and ends in sync with the new weather
  c.tickTimeWeather(90)
  const tw = c.timeWeatherView()
  assert.equal(tw.clockText, '09:31')
  assert.notEqual(tw.weather, 'clear', 'weather transitioned inside the tick')
  assert.equal(tw.runtimeWeather, tw.weather)
  assert.equal(tw.runtimeTime.minuteOfDay, tw.timeContext.minuteOfDay)
  // controller.advance also ticks the world clock (used by simulate's fixed loop)
  const before = c.timeWeatherView().timeContext.minuteOfDay
  c.advance(30, 1654.2)
  assert.equal(c.timeWeatherView().timeContext.minuteOfDay, before + 30)
  assert.equal(c.runtime.time.minuteOfDay, c.timeWeatherView().timeContext.minuteOfDay)
})

test('timeWeather: setTimeWeatherTime drives the 06:00-10:00 offer gate', () => {
  const c = newController()
  openMorning(c)
  assert.equal(offer(c.snapshot().shop, 'cake').canBuy, true, '08:00 is inside the morning window')
  c.setTimeWeatherTime({ hour: 14, minute: 0 })
  assert.equal(c.timeWeatherView().clockText, '14:00')
  assert.equal(c.runtime.time.minuteOfDay, 840)
  let cake = offer(c.snapshot().shop, 'cake')
  assert.equal(cake.canBuy, false)
  assert.equal(cake.buyReason, 'offer-locked')
  assert.match(cake.buyHint, /06:00/)
  c.setTimeWeatherTime({ hour: 10, minute: 0 })
  assert.equal(offer(c.snapshot().shop, 'cake').canBuy, false, '10:00 is the exclusive upper bound')
  c.setTimeWeatherTime({ hour: 9, minute: 59 })
  cake = offer(c.snapshot().shop, 'cake')
  assert.equal(cake.canBuy, true, '09:59 is inside the morning window')
  c.setTimeWeatherTime(8 * 60)
  assert.equal(c.timeWeatherView().clockText, '08:00')
})

test('timeWeather: setWeather / clearForcedWeather drives the weather offer gate', () => {
  const c = newController()
  openMorning(c)
  assert.equal(c.timeWeatherView().weather, 'clear')
  assert.equal(offer(c.snapshot().shop, 'ginger_tea').canBuy, false)
  assert.match(offer(c.snapshot().shop, 'ginger_tea').buyHint, /雨雪/)
  let tw = c.setWeather('rain')
  assert.equal(tw.weather, 'rain')
  assert.equal(tw.weatherLabel, '雨')
  assert.equal(tw.forced, true)
  assert.equal(tw.runtimeWeather, 'rain')
  assert.equal(c.runtime.weather, 'rain')
  assert.equal(offer(c.snapshot().shop, 'ginger_tea').canBuy, true)
  tw = c.clearForcedWeather()
  assert.equal(tw.forced, false)
  assert.equal(tw.weather, 'rain', 'clearing the override keeps the current weather until the next hold ends')
  assert.equal(c.runtime.weather, 'rain')
  c.setWeather('snow')
  assert.equal(offer(c.snapshot().shop, 'ginger_tea').canBuy, true)
  c.setWeather('clear')
  assert.equal(offer(c.snapshot().shop, 'ginger_tea').canBuy, false)
})

test('timeWeather: a scripted clock jump keeps the in-flight weather hold; day rollover works', () => {
  const c = newController()
  const before = c.timeWeatherView()
  c.setTimeWeatherTime({ hour: 14, minute: 0 })
  const after = c.timeWeatherView()
  assert.equal(after.weather, before.weather)
  assert.equal(after.weatherRemainingMinutes, before.weatherRemainingMinutes, 'hold remaining is preserved by the shift')
  assert.equal(after.wetness, before.wetness)
  assert.equal(c.runtime.time.minuteOfDay, 840)
  c.setTimeWeatherTime({ day: 0, hour: 23, minute: 59 })
  c.tickTimeWeather(2)
  const rolled = c.timeWeatherView()
  assert.equal(rolled.day, 1)
  assert.equal(rolled.clockText, '00:01')
  assert.equal(rolled.timeContext.minuteOfDay, 1)
  assert.deepEqual(c.runtime.time, { minuteOfDay: 1, season: 'spring' })
})

test('timeWeather: save snapshot round-trips through the controller; corrupt input falls back', () => {
  const c = newController()
  c.setTimeWeatherTime({ hour: 21, minute: 30 })
  c.setWeather('snow', 45)
  c.tickTimeWeather(2)
  const saved = c.timeWeatherSave()
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved)
  const resumed = newController(1654.2, { timeWeather: saved })
  assert.deepEqual(resumed.timeWeatherView(), c.timeWeatherView())
  assert.equal(resumed.runtime.weather, 'snow')
  assert.equal(resumed.runtime.time.minuteOfDay, c.runtime.time.minuteOfDay)
  const corrupt = newController(1654.2, { timeWeather: { version: 99, clock: 'nope' } })
  assert.equal(corrupt.timeWeatherView().clockText, '08:00')
  assert.equal(corrupt.timeWeatherView().weather, 'clear')
  // deserialize helper agrees with the controller state
  assert.deepEqual(deserializeTimeWeatherState(saved).clock, saved.clock)
  assert.equal(getTimeWeatherView(deserializeTimeWeatherState(saved)).clockText, c.timeWeatherView().clockText)
})

// ===========================================================================
// wallet
// ===========================================================================

test('wallet: initial balances are seeded once from content; walletView lists declared currencies', () => {
  const c = newController()
  const w = c.snapshot().wallet
  assert.deepEqual(w.currencies.map((x) => [x.id, x.name, x.symbol, x.amount]), [
    ['coin', '铜钱', '文', 30],
    ['token', '香火券', '券', 2],
  ])
  assert.deepEqual(w.balances, { coin: 30, token: 2 })
  assert.deepEqual(walletBalances(c.runtime.state), { coin: 30, token: 2 })
  assert.equal(c.runtime.state.counters[WALLET_SEED_COUNTER], 1)
  assert.equal(WALLET_SEED_COUNTER.startsWith('wallet.'), false, 'seed marker must not look like a currency counter')
})

test('wallet: seeding is idempotent across loadState / new controller and never tops up a saved balance', () => {
  const c = newController()
  openMorning(c)
  assert.equal(c.trade('buy', 'shop.cslice.morning', 'cake', 1).ok, true)
  assert.equal(c.snapshot().wallet.balances.coin, 26)
  const saved = c.saveState()
  // reload via loadState on the same controller
  c.loadState(saved)
  assert.equal(c.snapshot().wallet.balances.coin, 26, 'loadState must not re-seed')
  // reload via a new controller (app path)
  const resumed = newController(1808, { state: clone(saved) })
  assert.equal(resumed.snapshot().wallet.balances.coin, 26)
  assert.equal(resumed.runtime.state.counters[WALLET_SEED_COUNTER], 1)
  // an old v1-only save (no wallet counters) gets the one-time seed
  const legacy = newController(1654.2)
  legacy.loadState({ flags: {}, stamps: [], inventory: {}, quests: {} })
  assert.deepEqual(legacy.snapshot().wallet.balances, { coin: 30, token: 2 })
  legacy.loadState(legacy.saveState())
  assert.deepEqual(legacy.snapshot().wallet.balances, { coin: 30, token: 2 })
  // reset = fresh new game -> seed applied again exactly once
  c.reset()
  assert.deepEqual(c.snapshot().wallet.balances, { coin: 30, token: 2 })
  assert.equal(c.runtime.state.counters[WALLET_SEED_COUNTER], 1)
})

// ===========================================================================
// shop gate + UI view model
// ===========================================================================

test('shop: requireOpen gate + kind:shop interaction surfaces the active shop view', () => {
  const c = newController()
  let shops = c.shopsView()
  assert.equal(shops.views.length, 2)
  assert.equal(shops.views[0].id, 'shop.cslice.morning')
  assert.equal(shops.views[0].open, false)
  assert.equal(shops.views[0].reason, 'shop-locked')
  assert.match(shops.views[0].hint, /按 G 开张/)
  assert.equal(shops.activeShopId, null)
  assert.equal(c.snapshot().shop, null)
  assert.equal(c.snapshot().prompt, null)
  c.setS(1808)
  const prompt = c.snapshot().prompt
  assert.equal(prompt.id, 'int.cslice.morning.shop')
  assert.equal(prompt.kind, 'shop')
  assert.equal(prompt.prompt, '逛早市')
  assert.equal(prompt.available, true)
  const out = c.interact()
  assert.equal(out.ok, true)
  assert.equal(c.snapshot().shop.id, 'shop.cslice.morning')
  assert.equal(c.snapshot().shop.open, true)
  assert.equal(c.shopsView().activeShopId, 'shop.cslice.morning')
  assert.ok(c.runtime.state.shops.includes('shop.cslice.morning'))
  // re-using the interaction keeps the same shop active (openShop is idempotent)
  c.closeShop()
  assert.equal(c.snapshot().shop, null)
  assert.equal(c.interact().ok, true)
  assert.equal(c.snapshot().shop.id, 'shop.cslice.morning')
  // refresh restores the unlocked shop; active overlay state is ephemeral
  const resumed = newController(1808, { state: clone(c.saveState()) })
  assert.equal(resumed.shopsView().views[0].open, true)
  assert.equal(resumed.snapshot().shop, null)
})

test('shop: stamp condition gate blocks the incense shop until the hongmen stamp exists', () => {
  const c = newController()
  let incense = openIncense(c)
  assert.equal(incense.open, false)
  assert.equal(incense.reason, 'shop-locked')
  assert.match(incense.hint, /红门宫/)
  assert.equal(incense.offers[0].canBuy, false)
  assert.equal(incense.offers[0].buyReason, 'shop-locked')
  assert.ok(c.runtime.state.shops.includes('shop.cslice.incense'), 'openShop effect still ran')
  const before = JSON.stringify(c.runtime.state)
  const denied = c.trade('buy', 'shop.cslice.incense', 'incense', 1)
  assert.equal(denied.ok, false)
  assert.equal(denied.reason, 'shop-locked')
  assert.equal(JSON.stringify(c.runtime.state), before, 'blocked trade has zero side effects')
  c.runtime.applyEffects([{ type: 'addStamp', id: 'stamp.cslice.hongmen' }], 'unit-test')
  incense = c.snapshot().shop
  assert.equal(incense.open, true)
  assert.equal(incense.offers[0].canBuy, true)
})

test('shop: unknown / non-active shop views stay pure reads (no state mutation)', () => {
  const c = newController()
  const before = JSON.stringify(c.runtime.state)
  c.shopsView()
  c.snapshot()
  assert.equal(JSON.stringify(c.runtime.state), before)
  assert.equal(c.shop.shopView('shop.nope'), null)
  assert.equal(c.openShop('shop.nope'), false)
  assert.equal(c.snapshot().shop, null)
})

// ===========================================================================
// buy / sell / gates
// ===========================================================================

test('shop: buy/sell move wallet + inventory + stock + purchase counters and emit shop events', () => {
  const c = newController()
  openMorning(c)
  const log = []
  c.shop.events.on('shop.buy', (e) => log.push(['buy', e.offerId, e.qty, e.total, e.balance]))
  c.shop.events.on('shop.sell', (e) => log.push(['sell', e.offerId, e.qty, e.total, e.balance]))
  c.shop.events.on('shop.denied', (e) => log.push(['denied', e.offerId, e.reason]))
  const buy = c.trade('buy', 'shop.cslice.morning', 'cake', 1)
  assert.equal(buy.ok, true)
  assert.equal(buy.total, 4)
  assert.equal(buy.balance, 26)
  assert.equal(buy.owned, 1)
  assert.equal(buy.stock, 5)
  assert.equal(c.snapshot().wallet.balances.coin, 26)
  assert.equal(c.runtime.state.inventory['item.cslice.cake'], 1)
  assert.equal(c.runtime.state.counters['shop.bought.shop.cslice.morning.cake'], 1)
  let cake = offer(c.snapshot().shop, 'cake')
  assert.equal(cake.owned, 1)
  assert.equal(cake.stock, 5)
  assert.equal(cake.purchased, 1)
  assert.equal(cake.maxBuy, 1, 'buyLimit 2 with 1 purchased leaves maxBuy 1')
  const sell = c.trade('sell', 'shop.cslice.morning', 'cake', 1)
  assert.equal(sell.ok, true)
  assert.equal(sell.total, 1)
  assert.equal(sell.balance, 27)
  assert.equal(sell.owned, 0)
  assert.equal(sell.stock, 5, 'selling does not restock the shelf')
  assert.equal(c.runtime.state.inventory['item.cslice.cake'], undefined)
  cake = offer(c.snapshot().shop, 'cake')
  assert.equal(cake.canSell, false)
  assert.equal(cake.buyReason, undefined, 'buyLimit is lifetime: after selling, buying is still capped at 2 total')
  assert.equal(cake.purchased, 1)
  const before = JSON.stringify(c.runtime.state)
  const denied = c.trade('sell', 'shop.cslice.morning', 'cake', 1)
  assert.equal(denied.ok, false)
  assert.equal(denied.reason, 'insufficient-items')
  assert.equal(JSON.stringify(c.runtime.state), before)
  assert.deepEqual(log, [['buy', 'cake', 1, 4, 26], ['sell', 'cake', 1, 1, 27], ['denied', 'cake', 'insufficient-items']])
})

test('shop: per-trade limit, buyLimit and finite stock gates', () => {
  const c = newController()
  openMorning(c)
  c.runtime.applyEffects([{ type: 'addCounter', id: 'wallet.coin', count: 100 }], 'unit-test')
  let r = c.trade('buy', 'shop.cslice.morning', 'cake', 3)
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'per-trade-limit')
  assert.match(r.hint, /单次最多 2 件/)
  r = c.trade('buy', 'shop.cslice.morning', 'cake', 2)
  assert.equal(r.ok, true)
  assert.equal(c.snapshot().wallet.balances.coin, 122)
  let cake = offer(c.snapshot().shop, 'cake')
  assert.equal(cake.purchased, 2)
  assert.equal(cake.stock, 4)
  assert.equal(cake.canBuy, false)
  assert.equal(cake.buyReason, 'buy-limit')
  assert.match(cake.buyHint, /限购 2 件/)
  assert.equal(cake.maxBuy, 0)
  const before = JSON.stringify(c.runtime.state)
  r = c.trade('buy', 'shop.cslice.morning', 'cake', 1)
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'buy-limit')
  assert.equal(JSON.stringify(c.runtime.state), before)
  // weather gate must be open before ginger tea can trade
  r = c.trade('buy', 'shop.cslice.morning', 'ginger_tea', 1)
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'offer-locked')
  c.setWeather('rain')
  r = c.trade('buy', 'shop.cslice.morning', 'ginger_tea', 2)
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'per-trade-limit')
  for (let i = 0; i < 4; i++) {
    const b = c.trade('buy', 'shop.cslice.morning', 'ginger_tea', 1)
    assert.equal(b.ok, true, 'ginger buy ' + i)
    assert.equal(b.stock, 3 - i)
  }
  let ginger = offer(c.snapshot().shop, 'ginger_tea')
  assert.equal(ginger.stock, 0)
  assert.equal(ginger.canBuy, false)
  assert.equal(ginger.buyReason, 'sold-out')
  assert.match(ginger.buyHint, /售罄/)
  r = c.trade('buy', 'shop.cslice.morning', 'ginger_tea', 1)
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'sold-out')
})

test('shop: insufficient funds is a structured deny with zero side effects', () => {
  const c = newController()
  c.runtime.applyEffects([{ type: 'addStamp', id: 'stamp.cslice.hongmen' }], 'unit-test')
  openIncense(c)
  const buy = c.trade('buy', 'shop.cslice.incense', 'incense', 1)
  assert.equal(buy.ok, true)
  assert.equal(buy.currency, 'token')
  assert.equal(buy.total, 2)
  assert.equal(buy.balance, 0)
  assert.equal(c.snapshot().wallet.balances.token, 0)
  assert.equal(c.snapshot().wallet.balances.coin, 30, 'coin is a separate currency')
  const incense = offer(c.snapshot().shop, 'incense')
  assert.equal(incense.canBuy, false)
  assert.equal(incense.buyReason, 'insufficient-funds')
  assert.match(incense.buyHint, /余额不足/)
  const before = JSON.stringify(c.runtime.state)
  const denied = c.trade('buy', 'shop.cslice.incense', 'incense', 1)
  assert.equal(denied.ok, false)
  assert.equal(denied.reason, 'insufficient-funds')
  assert.match(denied.hint, /余额不足/)
  assert.equal(JSON.stringify(c.runtime.state), before)
})

test('shop: onBuy effects unlock a codex; buying cake completes the autoStart collect quest', () => {
  const c = newController()
  let q = c.snapshot().journal.quests.find((x) => x.id === 'cslice.side.market')
  assert.equal(q.status, 'active')
  assert.equal(q.objectives[0].id, 'o.market.cake')
  assert.equal(q.objectives[0].value, 0)
  assert.equal(c.snapshot().journal.codex.find((x) => x.id === 'codex.cslice.market').unlocked, false)
  openMorning(c)
  const r = c.trade('buy', 'shop.cslice.morning', 'cake', 1)
  assert.equal(r.ok, true)
  q = c.snapshot().journal.quests.find((x) => x.id === 'cslice.side.market')
  assert.equal(q.status, 'completed')
  assert.equal(c.snapshot().journal.codex.find((x) => x.id === 'codex.cslice.market').unlocked, true)
  assert.equal(c.runtime.state.flags['cslice.market.tasted'], true)
  assert.equal(c.runtime.state.counters['cslice.side.market.completions'], 1)
  // incense onBuy -> unlockCodex (and the codex entry only unlocks after buying)
  c.runtime.applyEffects([{ type: 'addStamp', id: 'stamp.cslice.hongmen' }], 'unit-test')
  openIncense(c)
  assert.equal(c.snapshot().journal.codex.find((x) => x.id === 'codex.cslice.incense').unlocked, false)
  assert.equal(c.trade('buy', 'shop.cslice.incense', 'incense', 1).ok, true)
  assert.equal(c.snapshot().journal.codex.find((x) => x.id === 'codex.cslice.incense').unlocked, true)
})

test('shop: purchased / stock / wallet / quest state survives snapshot -> new controller', () => {
  const c = newController()
  openMorning(c)
  c.trade('buy', 'shop.cslice.morning', 'cake', 1)
  const snap = c.saveState()
  const resumed = newController(1808, { state: clone(snap) })
  assert.equal(resumed.snapshot().wallet.balances.coin, 26)
  assert.equal(resumed.snapshot().journal.quests.find((q) => q.id === 'cslice.side.market').status, 'completed')
  assert.equal(resumed.snapshot().journal.codex.find((x) => x.id === 'codex.cslice.market').unlocked, true)
  openMorning(resumed)
  let cake = offer(resumed.snapshot().shop, 'cake')
  assert.equal(cake.purchased, 1)
  assert.equal(cake.stock, 5)
  assert.equal(cake.owned, 1)
  assert.equal(cake.maxBuy, 1)
  const second = resumed.trade('buy', 'shop.cslice.morning', 'cake', 1)
  assert.equal(second.ok, true)
  cake = offer(resumed.snapshot().shop, 'cake')
  assert.equal(cake.purchased, 2)
  assert.equal(cake.canBuy, false)
  assert.equal(resumed.snapshot().wallet.balances.coin, 22)
})

// ===========================================================================
// save format
// ===========================================================================

test('saveService: optional timeWeather field round-trips on saveVersion 2', () => {
  const map = new Map()
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
  const svc = new SaveService(storage)
  const c = newController()
  openMorning(c)
  c.trade('buy', 'shop.cslice.morning', 'cake', 1)
  c.setTimeWeatherTime({ hour: 22, minute: 15 })
  c.setWeather('snow', 45)
  const state = newSaveState('world.v2')
  state.routeId = 'street'
  state.s = 1808
  state.gameplay = c.saveState()
  state.timeWeather = c.timeWeatherSave()
  Object.assign(state, c.runtime.toSaveFields())
  const env = svc.save(state, 'unit-c-extend')
  assert.equal(env.saveVersion, 2)
  const loaded = svc.load()
  assert.deepEqual(loaded.state.timeWeather, state.timeWeather)
  assert.equal(loaded.state.gameplay.counters['wallet.coin'], 26)
  assert.equal(loaded.state.gameplay.counters['shop.bought.shop.cslice.morning.cake'], 1)
  // resumed controller: clock/weather restored, wallet + purchased restored, no re-seed
  const resumed = newController(1808, { state: loaded.state.gameplay, timeWeather: loaded.state.timeWeather })
  assert.equal(resumed.timeWeatherView().clockText, '22:15')
  assert.equal(resumed.timeWeatherView().weather, 'snow')
  assert.equal(resumed.timeWeatherView().forced, true)
  assert.equal(resumed.runtime.weather, 'snow')
  assert.equal(resumed.runtime.time.minuteOfDay, 22 * 60 + 15)
  assert.equal(resumed.snapshot().wallet.balances.coin, 26)
  // legacy envelope (no timeWeather) still migrates; timeWeather stays optional
  const legacy = migrateSave({ saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'old', state: { ...newSaveState('world.v2'), flags: { old: true } } })
  assert.equal(legacy.state.timeWeather, undefined)
  assert.equal(legacy.state.flags.old, true)
})

test('controller snapshot: timeWeather + wallet + shop are plain JSON (round-trip safe)', () => {
  const c = newController()
  openMorning(c)
  const view = c.snapshot()
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(view))), JSON.stringify(view), 'snapshot survives JSON round-trip')
  assert.ok(view.timeWeather && view.wallet && view.shop)
  assert.equal(typeof view.timeWeather.clockText, 'string')
  assert.equal(view.shop.id, 'shop.cslice.morning')
})
