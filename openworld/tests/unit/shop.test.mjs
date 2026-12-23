/**
 * Unit tests for the C-stage shop / wallet core (task-64).
 * Run: node --experimental-strip-types --test tests/unit/shop.test.mjs
 *
 * All content below is design-level test fixture data (not production copy).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  GAMEPLAY_EVENT_TYPES,
  GameplayRuntime,
  createGameplayState,
  normalizeGameplayState,
} from '../../src/gameplay/index.ts'
import { EventBus } from '../../src/core/eventBus.ts'
import {
  DEFAULT_CURRENCY,
  WALLET_COUNTER_PREFIX,
  WalletService,
  isWalletCounterId,
  validateCurrencies,
  walletBalance,
  walletBalances,
  walletCounterId,
  walletCurrencyOfCounter,
  walletEffect,
} from '../../src/gameplay/wallet.ts'
import { ShopContentError, ShopService, validateShopContent } from '../../src/gameplay/shop.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')

const clone = (value) => JSON.parse(JSON.stringify(value))

// ===========================================================================
// Fixture (design-level test content)
// ===========================================================================

const ITEMS = [
  { id: 'item.tea', name: '女儿茶', description: '泰山向阳坡女儿茶', category: 'consumable', price: 8 },
  { id: 'item.postcard', name: '红门明信片', description: '红门宫山门', category: 'souvenir', price: 3 },
  { id: 'item.incense', name: '线香', description: '一束线香', category: 'souvenir' },
  { id: 'item.giftbox', name: '茶礼盒', description: '两罐女儿茶', category: 'souvenir' },
  { id: 'item.snack', name: '山核桃', description: '一包山核桃', category: 'consumable' },
]

const CURRENCIES = [
  { id: 'coin', name: '铜钱', symbol: '文' },
  { id: 'token', name: '香火券', symbol: '券' },
]

const OFFER = {
  tea: 0,
  postcard: 1,
  giftbox: 2,
  dawn_tea: 3,
  rain_postcard: 4,
  quest_tea: 5,
  free_sample: 6,
  tradein_tea: 7,
  stamp_tea: 8,
  broken: 9,
  starter_pack: 10,
}

function gameplayContent() {
  return {
    items: clone(ITEMS),
    codex: [{ id: 'codex.tea', name: '泰山女儿茶' }],
    stamps: [{ id: 'stamp.tea', name: '茶肆印' }],
    quests: [
      {
        id: 'quest.market',
        title: '街市采买',
        autoStart: false,
        onStart: [{ type: 'setFlag', id: 'market.shopping' }],
        stages: [
          {
            id: 'stage.buy',
            title: '买两碗茶',
            objectives: [
              { id: 'o.collect.tea', kind: 'collect', target: 'item.tea', count: 2 },
              { id: 'o.talk.optional', kind: 'talk', target: 'npc.optional', optional: true },
            ],
            onComplete: [{ type: 'setFlag', id: 'market.tea.done' }],
          },
        ],
        onComplete: [{ type: 'setFlag', id: 'market.done' }],
      },
    ],
    interactions: [
      {
        id: 'int.tea.shop',
        kind: 'shop',
        label: '红门茶肆',
        prompt: '交易',
        effects: [{ type: 'openShop', id: 'shop.tea' }],
      },
      {
        id: 'int.stall.shop',
        kind: 'shop',
        label: '一天门货摊',
        prompt: '交易',
        effects: [{ type: 'openShop', id: 'shop.stall' }],
      },
    ],
  }
}

function shopContent() {
  return {
    $comment: 'design-level shop test fixture (task-64), not production copy',
    currencies: clone(CURRENCIES),
    shops: [
      {
        id: 'shop.tea',
        name: '红门茶肆',
        description: '卖茶，也收茶。',
        currency: 'coin',
        requireOpen: true,
        conditions: [{ type: 'flag', id: 'market.open' }],
        disabledHint: '茶肆还没开张',
        maxPerTrade: 5,
        offers: [
          { id: 'tea', itemId: 'item.tea', buyPrice: 6, sellPrice: 2, stock: 5, maxPerTrade: 3 },
          { id: 'postcard', itemId: 'item.postcard', buyPrice: 3, sellPrice: 1 },
          {
            id: 'giftbox',
            itemId: 'item.giftbox',
            buyPrice: 15,
            sellPrice: 5,
            stock: 2,
            buyLimit: 1,
            onBuy: [
              { type: 'unlockCodex', id: 'codex.tea' },
              { type: 'addStamp', id: 'stamp.tea' },
              { type: 'setFlag', id: 'market.gift.bought' },
            ],
          },
          {
            id: 'dawn_tea',
            itemId: 'item.tea',
            buyPrice: 4,
            conditions: [{ type: 'time', from: '05:00', to: '07:00' }],
            disabledHint: '清晨才供应的早茶',
          },
          {
            id: 'rain_postcard',
            itemId: 'item.postcard',
            buyPrice: 2,
            conditions: [{ type: 'weather', anyOf: ['rain'] }],
            disabledHint: '雨天特供',
          },
          {
            id: 'quest_tea',
            itemId: 'item.tea',
            buyPrice: 4,
            conditions: [{ type: 'quest', questId: 'quest.market', status: 'active' }],
            onBuy: [{ type: 'giveItem', id: 'item.snack', count: 1 }],
          },
          {
            id: 'free_sample',
            itemId: 'item.tea',
            buyPrice: 0,
            maxPerTrade: 1,
            buyLimit: 1,
            conditions: [{ type: 'flag', id: 'market.member' }],
            disabledHint: '会员可领',
          },
          {
            id: 'tradein_tea',
            itemId: 'item.tea',
            buyPrice: 2,
            conditions: [{ type: 'item', id: 'item.postcard', min: 1 }],
            disabledHint: '凭明信片换购',
          },
          {
            id: 'stamp_tea',
            itemId: 'item.tea',
            buyPrice: 1,
            conditions: [{ type: 'counter', id: 'market.visits', min: 3 }],
            disabledHint: '来满三回才卖',
          },
          {
            id: 'broken',
            itemId: 'item.tea',
            buyPrice: 1,
            onBuy: [{ type: 'takeItem', id: 'item.tea', count: 99 }],
          },
          {
            id: 'starter_pack',
            itemId: 'item.snack',
            buyPrice: 2,
            buyLimit: 2,
            onBuy: [{ type: 'startQuest', questId: 'quest.market' }],
          },
        ],
      },
      {
        id: 'shop.stall',
        name: '一天门货摊',
        maxPerTrade: 4,
        offers: [
          { id: 'postcard', itemId: 'item.postcard', buyPrice: 4, sellPrice: 2, stock: 2 },
          { id: 'tea', itemId: 'item.tea', sellPrice: 3 },
          {
            id: 'incense',
            itemId: 'item.incense',
            sellPrice: 2,
            conditions: [{ type: 'flag', id: 'stall.buys.incense' }],
            disabledHint: '今日不收线香',
          },
          {
            id: 'snack',
            itemId: 'item.snack',
            buyPrice: 2,
            sellPrice: 1,
            onSell: [{ type: 'addCounter', id: 'stall.snacks.sold', count: 1 }],
          },
          {
            id: 'lemon',
            itemId: 'item.incense',
            buyPrice: 3,
            sellPrice: 1,
            onSell: [{ type: 'takeItem', id: 'item.incense', count: 99 }],
          },
          { id: 'bundle', itemId: 'item.giftbox', buyPrice: 10, stock: 1 },
        ],
      },
      {
        id: 'shop.curio',
        name: '香火铺',
        currency: 'token',
        offers: [{ id: 'charm', itemId: 'item.incense', buyPrice: 2, sellPrice: 1, stock: 3 }],
      },
    ],
  }
}

const BASE_COUNTERS = { 'wallet.coin': 20, 'wallet.token': 5 }

function makeRuntime(options = {}) {
  const { seed = {}, time, weather, autoStart = false } = options
  const { counters: seedCounters, ...rest } = seed
  const state = createGameplayState({
    ...rest,
    counters: { ...BASE_COUNTERS, ...(seedCounters ?? {}) },
  })
  return new GameplayRuntime({
    content: gameplayContent(),
    state,
    autoStart,
    ...(time !== undefined ? { time } : {}),
    ...(weather !== undefined ? { weather } : {}),
  })
}

function makeShop(rt, mutate) {
  const content = shopContent()
  if (mutate) mutate(content)
  return new ShopService(rt, content)
}

/** Set the shop's flag condition and unlock it through the existing openShop effect. */
function openTeaShop(rt) {
  const report = rt.applyEffects(
    [
      { type: 'setFlag', id: 'market.open' },
      { type: 'openShop', id: 'shop.tea' },
    ],
    'test:open-tea-shop',
  )
  assert.equal(report.ok, true)
}

function recordGameplayEvents(rt) {
  const log = []
  for (const type of GAMEPLAY_EVENT_TYPES) rt.events.on(type, (payload) => log.push({ type, payload }))
  return log
}

// ===========================================================================
// 1. Wallet core (wallet.ts)
// ===========================================================================

test('wallet: counter ids use the reserved prefix and reject invalid currency ids', () => {
  assert.equal(WALLET_COUNTER_PREFIX, 'wallet.')
  assert.equal(DEFAULT_CURRENCY, 'coin')
  assert.equal(walletCounterId(), 'wallet.coin')
  assert.equal(walletCounterId('token'), 'wallet.token')
  assert.equal(walletCurrencyOfCounter('wallet.coin'), 'coin')
  assert.equal(walletCurrencyOfCounter('wallet.'), null)
  assert.equal(walletCurrencyOfCounter('counter.coin'), null)
  assert.equal(isWalletCounterId('wallet.token'), true)
  assert.equal(isWalletCounterId('wallet.'), false)
  assert.equal(isWalletCounterId('walletx.token'), false)
  assert.throws(() => walletCounterId(''), RangeError)
  assert.throws(() => walletCounterId(null), RangeError)
})

test('wallet: balance helpers read wallet counters only and clamp invalid values', () => {
  const state = createGameplayState({
    counters: {
      'wallet.coin': 12,
      'wallet.token': 3,
      'wallet.neg': -7,
      'wallet.bad': Number.NaN,
      'wallet.frac': 4.9,
      'market.visits': 99,
    },
  })
  assert.equal(walletBalance(state), 12)
  assert.equal(walletBalance(state, 'token'), 3)
  assert.equal(walletBalance(state, 'missing'), 0)
  assert.equal(walletBalance(state, 'neg'), 0)
  assert.equal(walletBalance(state, 'bad'), 0)
  assert.equal(walletBalance(state, 'frac'), 4)
  assert.deepEqual(walletBalances(state), { coin: 12, token: 3, neg: 0, frac: 4 })
})

test('wallet: walletEffect builds addCounter effects for credits and debits', () => {
  assert.deepEqual(walletEffect(7), { type: 'addCounter', id: 'wallet.coin', count: 7 })
  assert.deepEqual(walletEffect(-3, 'token'), { type: 'addCounter', id: 'wallet.token', count: -3 })
  assert.deepEqual(walletEffect(0), { type: 'addCounter', id: 'wallet.coin', count: 0 })
  for (const bad of [1.5, Number.NaN, Infinity, '3']) assert.throws(() => walletEffect(bad), RangeError)
  assert.throws(() => walletEffect(1, ''), RangeError)
})

test('wallet: validateCurrencies checks shape, unknown fields and duplicate ids', () => {
  assert.deepEqual(validateCurrencies(undefined), [])
  assert.deepEqual(validateCurrencies(null), [])
  assert.deepEqual(validateCurrencies([{ id: 'coin', name: '铜钱', symbol: '文' }]), [])
  assert.deepEqual(validateCurrencies('coin'), ['currencies: currencies must be an array'])
  const errors = validateCurrencies([{ id: 'coin' }, { id: 'coin' }, { id: '', name: 3, extra: true }, 'x'])
  assert.ok(errors.includes('currencies[1]: duplicate currency id "coin"'))
  assert.ok(errors.includes('currencies[2].id: must be a non-empty string'))
  assert.ok(errors.includes('currencies[2].name: must be a string'))
  assert.ok(errors.includes('currencies[2]: unknown field "extra" for currency'))
  assert.ok(errors.includes('currencies[3]: currency must be an object'))
})

test('wallet: WalletService defaults, snapshots, labels and currency definitions', () => {
  const state = createGameplayState({
    counters: { 'wallet.coin': 9, 'wallet.token': 2, 'wallet.gem': 1 },
  })
  const plain = new WalletService(state)
  assert.equal(plain.defaultCurrency, 'coin')
  assert.equal(plain.canMutate, false)
  assert.deepEqual(plain.snapshot(), { coin: 9, token: 2, gem: 1 })
  assert.equal(plain.balance(), 9)
  assert.equal(plain.canAfford(9), true)
  assert.equal(plain.canAfford(10), false)
  assert.equal(plain.currencyLabel('coin'), 'coin')
  assert.equal(plain.currencyDef('coin'), undefined)

  const defs = new WalletService(state, { currencies: clone(CURRENCIES) })
  assert.equal(defs.defaultCurrency, 'coin')
  assert.equal(defs.currencyLabel('coin'), '文')
  assert.equal(defs.currencyLabel('token'), '券')
  assert.equal(defs.currencyDef('token').name, '香火券')
  assert.deepEqual(defs.snapshot(), { coin: 9, token: 2, gem: 1 })

  const tokenDefault = new WalletService(state, { currencies: clone(CURRENCIES), defaultCurrency: 'token' })
  assert.equal(tokenDefault.defaultCurrency, 'token')
  assert.equal(tokenDefault.balance(), 2)
  assert.throws(() => new WalletService(state, { currencies: clone(CURRENCIES), defaultCurrency: 'nope' }), /defaultCurrency/)
  assert.throws(() => new WalletService(state, { currencies: [{ id: 'coin' }, { id: 'coin' }] }), RangeError)
  assert.equal(new WalletService(state, { currencies: [{ id: 'token' }] }).defaultCurrency, 'token')
})

test('wallet: credit/debit through a runtime are atomic, emit counter.changed and refuse overdraft', () => {
  const rt = makeRuntime()
  const log = []
  rt.events.on('counter.changed', (event) => log.push(event))
  const wallet = new WalletService(rt, { currencies: clone(CURRENCIES) })
  assert.equal(wallet.canMutate, true)
  assert.equal(wallet.balance(), 20)

  const credited = wallet.credit(5)
  assert.equal(credited.ok, true)
  assert.equal(wallet.balance(), 25)
  assert.deepEqual(log.at(-1), { id: 'wallet.coin', value: 25 })

  const debited = wallet.debit(10, 'coin', 'test:debit')
  assert.equal(debited.ok, true)
  assert.equal(wallet.balance(), 15)
  assert.deepEqual(log.at(-1), { id: 'wallet.coin', value: 15 })

  const count = log.length
  const denied = wallet.debit(99)
  assert.equal(denied.ok, false)
  assert.match(denied.error, /insufficient/)
  assert.equal(wallet.balance(), 15)
  assert.equal(log.length, count)

  assert.throws(() => wallet.credit(0), RangeError)
  assert.throws(() => wallet.debit(-1), RangeError)
  assert.throws(() => wallet.credit(1.5), RangeError)

  const stateOnly = new WalletService(createGameplayState())
  assert.throws(() => stateOnly.credit(1), /needs a host/)
  assert.throws(() => stateOnly.debit(1), /needs a host/)
  assert.deepEqual(stateOnly.creditEffects(3), [{ type: 'addCounter', id: 'wallet.coin', count: 3 }])
  assert.deepEqual(stateOnly.debitEffects(3), [{ type: 'addCounter', id: 'wallet.coin', count: -3 }])
  assert.throws(() => stateOnly.creditEffects(0), RangeError)
})

test('wallet: balances persist through snapshotState -> JSON -> normalizeGameplayState', () => {
  const rt = makeRuntime()
  const wallet = new WalletService(rt)
  assert.equal(wallet.credit(7).ok, true)
  assert.equal(wallet.debit(4).ok, true)
  assert.equal(wallet.balance(), 23)

  const raw = JSON.parse(JSON.stringify(rt.snapshotState()))
  const restored = normalizeGameplayState(raw)
  assert.equal(restored.counters['wallet.coin'], 23)

  const rt2 = new GameplayRuntime({ content: gameplayContent(), state: restored })
  assert.equal(new WalletService(rt2).balance(), 23)
  assert.equal(restored.counters['wallet.coin'], 23)

  // The snapshot is an independent copy: editing it must not touch the live runtime.
  raw.counters['wallet.coin'] = 999
  assert.equal(rt.state.counters['wallet.coin'], 23)
})

test('wallet: currencies are independent counters', () => {
  const rt = makeRuntime()
  const wallet = new WalletService(rt, { currencies: clone(CURRENCIES) })
  assert.equal(wallet.balance('token'), 5)
  assert.equal(wallet.credit(2, 'token').ok, true)
  assert.equal(wallet.debit(3).ok, true)
  assert.equal(wallet.balance('token'), 7)
  assert.equal(wallet.balance('coin'), 17)
  assert.deepEqual(wallet.snapshot(), { coin: 17, token: 7 })
})

// ===========================================================================
// 2. Shop content validation (validateShopContent / ShopContentError)
// ===========================================================================

function withTeaOffer(mutator) {
  const content = shopContent()
  mutator(content.shops[0].offers[OFFER.tea], content)
  return validateShopContent(content, gameplayContent())
}

test('shop validation: the fixture content is valid and ShopService builds from it', () => {
  assert.deepEqual(validateShopContent(shopContent(), gameplayContent()), [])
  const rt = makeRuntime()
  const shop = new ShopService(rt, shopContent())
  assert.equal(shop.listDefs().length, 3)
  assert.equal(shop.getShop('shop.tea').name, '红门茶肆')
})

test('shop validation: top-level shape errors', () => {
  assert.deepEqual(validateShopContent(null), ['shop content: must be an object'])
  assert.deepEqual(validateShopContent([]), ['shop content: must be an object'])
  const errors = validateShopContent({ shops: 'x', extra: 1 }, {})
  assert.ok(errors.includes('shop content: unknown top-level field "extra"'))
  assert.ok(errors.includes('shops: must be an array'))
  assert.ok(validateShopContent({}, {}).includes('shops: must be an array'))
})

test('shop validation: shop-level shape, ids, currency, conditions and offers', () => {
  let c = shopContent()
  c.shops[1].id = c.shops[0].id
  let errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('duplicate shop id "shop.tea"')))

  c = shopContent()
  delete c.shops[0].name
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.includes('shops[0].name: must be a non-empty string'))

  c = shopContent()
  c.shops[0].price = 1
  c.shops[0].maxPerTrade = 0
  c.shops[0].currency = 'gold'
  c.shops[0].requireOpen = 'yes'
  c.shops[0].conditions = [{ type: 'nope' }]
  c.shops[0].offers = []
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.includes('shops[0]: unknown field "price" for shop'))
  assert.ok(errors.includes('shops[0].maxPerTrade: must be an integer >= 1'))
  assert.ok(errors.includes('shops[0].currency: unknown currency "gold"'))
  assert.ok(errors.includes('shops[0].requireOpen: must be a boolean'))
  assert.ok(errors.includes('shops[0].conditions[0]: unknown condition type "nope"'))
  assert.ok(errors.includes('shops[0].offers: must be a non-empty array'))

  c = shopContent()
  c.currencies = [{ id: 'coin' }, { id: 'coin' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('duplicate currency id "coin"')))
  assert.ok(errors.some((e) => e.includes('unknown currency "token"')))

  c = shopContent()
  c.shops.push('not-a-shop')
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.includes('shops[3]: shop must be an object'))
})

test('shop validation: offer shape, prices, stock/limits, conditions and effects', () => {
  let errors = withTeaOffer((offer) => { offer.id = 'postcard' })
  assert.ok(errors.some((e) => e.includes('duplicate offer id "postcard" in shop')))

  errors = withTeaOffer((offer) => { delete offer.itemId })
  assert.ok(errors.includes('shops[0].offers[0].itemId: must be a non-empty string'))

  errors = withTeaOffer((offer) => { offer.buyPrice = -1; offer.sellPrice = 1.5 })
  assert.ok(errors.includes('shops[0].offers[0].buyPrice: must be an integer >= 0 or null'))
  assert.ok(errors.includes('shops[0].offers[0].sellPrice: must be an integer >= 0 or null'))

  errors = withTeaOffer((offer) => { delete offer.buyPrice; delete offer.sellPrice })
  assert.ok(errors.includes('shops[0].offers[0]: offer must define buyPrice and/or sellPrice'))

  errors = withTeaOffer((offer) => { offer.stock = -1; offer.maxPerTrade = 0; offer.buyLimit = 0 })
  assert.ok(errors.includes('shops[0].offers[0].stock: must be an integer >= 0 or null'))
  assert.ok(errors.includes('shops[0].offers[0].maxPerTrade: must be an integer >= 1'))
  assert.ok(errors.includes('shops[0].offers[0].buyLimit: must be an integer >= 1 or null'))

  errors = withTeaOffer((offer) => { offer.price = 5; offer.conditions = 'flag'; offer.onBuy = 'oops' })
  assert.ok(errors.includes('shops[0].offers[0]: unknown field "price" for offer'))
  assert.ok(errors.includes('shops[0].offers[0].conditions: conditions must be an array'))
  assert.ok(errors.includes('shops[0].offers[0].onBuy: effects must be an array'))

  errors = withTeaOffer((offer) => { offer.onBuy = [{ type: 'nope' }] })
  assert.ok(errors.includes('shops[0].offers[0].onBuy[0]: unknown effect type "nope"'))
})

test('shop validation: dangling references are checked when a catalog is supplied', () => {
  let errors = withTeaOffer((offer) => { offer.itemId = 'item.nope' })
  assert.ok(errors.includes('shops[0].offers[0].itemId: unknown item "item.nope"'))

  let c = shopContent()
  c.shops[0].offers[OFFER.tradein_tea].conditions = [{ type: 'item', id: 'item.nope', min: 1 }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('condition references unknown item "item.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.quest_tea].conditions = [{ type: 'quest', questId: 'quest.nope', status: 'active' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('condition references unknown quest "quest.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.quest_tea].conditions = [{ type: 'quest', questId: 'quest.market', stage: 3 }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('stage 3 is out of range for quest "quest.market" (1 stages)')))

  c = shopContent()
  c.shops[0].offers[OFFER.quest_tea].conditions = [{ type: 'objective', questId: 'quest.market', objectiveId: 'o.nope' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('condition references unknown objective "quest.market/o.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.giftbox].onBuy = [{ type: 'unlockCodex', id: 'codex.nope' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('effect references unknown codex "codex.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.giftbox].onBuy = [{ type: 'startQuest', questId: 'quest.nope' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('effect references unknown quest "quest.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.giftbox].onBuy = [{ type: 'addStamp', id: 'stamp.nope' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('effect references unknown stamp "stamp.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.giftbox].onBuy = [{ type: 'giveItem', id: 'item.nope', count: 1 }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('effect references unknown item "item.nope"')))

  c = shopContent()
  c.shops[0].offers[OFFER.giftbox].onBuy = [{ type: 'setObjective', questId: 'quest.market', objectiveId: 'o.nope' }]
  errors = validateShopContent(c, gameplayContent())
  assert.ok(errors.some((e) => e.includes('effect references unknown objective "quest.market/o.nope"')))

  // Without a catalog, reference checks are skipped (structure still validated).
  c = shopContent()
  c.shops[0].offers[OFFER.tea].itemId = 'item.nope'
  assert.deepEqual(validateShopContent(c, {}), [])
})

test('shop: ShopService constructor throws ShopContentError with the full error list', () => {
  const rt = makeRuntime()
  const bad = shopContent()
  bad.shops[0].offers.push({ id: 'tea', itemId: 'item.tea', buyPrice: 1 })
  let caught = null
  try {
    new ShopService(rt, bad)
  } catch (error) {
    caught = error
  }
  assert.ok(caught instanceof ShopContentError)
  assert.ok(caught.errors.length >= 1)
  assert.ok(caught.errors.some((e) => e.includes('duplicate offer id "tea" in shop')))
  assert.match(caught.message, /Invalid shop content/)
})

// ===========================================================================
// 3. Shop views + gates (no mutation of state by reads)
// ===========================================================================

test('shop views: offer view exposes prices, stock, limits, names and availability', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const view = shop.shopView('shop.tea')
  assert.equal(view.id, 'shop.tea')
  assert.equal(view.name, '红门茶肆')
  assert.equal(view.description, '卖茶，也收茶。')
  assert.equal(view.currency, 'coin')
  assert.equal(view.open, true)
  assert.equal(view.offers.length, shopContent().shops[0].offers.length)
  assert.equal(view.offers.every((offer) => offer.shopId === 'shop.tea'), true)

  const tea = view.offers.find((offer) => offer.id === 'tea')
  assert.equal(tea.itemId, 'item.tea')
  assert.equal(tea.name, '女儿茶')
  assert.equal(tea.description, '泰山向阳坡女儿茶')
  assert.equal(tea.buyPrice, 6)
  assert.equal(tea.sellPrice, 2)
  assert.equal(tea.stock, 5)
  assert.equal(tea.initialStock, 5)
  assert.equal(tea.purchased, 0)
  assert.equal(tea.owned, 0)
  assert.equal(tea.buyLimit, null)
  assert.equal(tea.maxPerTrade, 3)
  assert.equal(tea.canBuy, true)
  assert.equal(tea.buyReason, undefined)
  assert.equal(tea.canSell, false)
  assert.equal(tea.sellReason, 'insufficient-items')
  assert.equal(tea.maxBuy, 3) // min(per-trade 3, stock 5, floor(20/6)=3)
  assert.equal(tea.maxSell, 0)

  const postcard = view.offers.find((offer) => offer.id === 'postcard')
  assert.equal(postcard.name, '红门明信片')
  assert.equal(postcard.stock, null)
  assert.equal(postcard.initialStock, null)
  assert.equal(postcard.maxPerTrade, 5) // shop-level default
  assert.equal(postcard.maxBuy, 5) // min(shop cap 5, floor(20/3)=6)

  const giftbox = view.offers.find((offer) => offer.id === 'giftbox')
  assert.equal(giftbox.buyLimit, 1)
  assert.equal(giftbox.stock, 2)
  assert.equal(giftbox.maxBuy, 1) // min(5, stock 2, buyLimit 1, floor(20/15)=1)

  const dawnTea = view.offers.find((offer) => offer.id === 'dawn_tea')
  assert.equal(dawnTea.canBuy, false)
  assert.equal(dawnTea.buyReason, 'offer-locked')
  assert.equal(dawnTea.buyHint, '清晨才供应的早茶')
  assert.equal(dawnTea.sellReason, 'offer-locked')
  assert.equal(dawnTea.maxBuy, 0)
  assert.equal(dawnTea.buyPrice, 4)

  const freeSample = view.offers.find((offer) => offer.id === 'free_sample')
  assert.equal(freeSample.canBuy, false)
  assert.equal(freeSample.buyReason, 'offer-locked')
  assert.equal(freeSample.buyHint, '会员可领')

  const starter = view.offers.find((offer) => offer.id === 'starter_pack')
  assert.equal(starter.canBuy, true)
  assert.equal(starter.maxBuy, 2) // buyLimit 2, stock unlimited
  assert.equal(starter.sellReason, 'not-buying')

  const stall = shop.shopView('shop.stall')
  assert.equal(stall.open, true)
  assert.equal(stall.currency, 'coin')
  const stallPostcard = stall.offers.find((offer) => offer.id === 'postcard')
  assert.equal(stallPostcard.buyPrice, 4)
  assert.equal(stallPostcard.sellPrice, 2)
  assert.equal(stallPostcard.stock, 2)
  const stallTea = stall.offers.find((offer) => offer.id === 'tea')
  assert.equal(stallTea.buyPrice, null)
  assert.equal(stallTea.canBuy, false)
  assert.equal(stallTea.buyReason, 'not-for-sale')
  assert.equal(stallTea.sellPrice, 3)
  assert.equal(stallTea.sellReason, 'insufficient-items')

  const curio = shop.shopView('shop.curio')
  assert.equal(curio.currency, 'token')
  const charm = curio.offers.find((offer) => offer.id === 'charm')
  assert.equal(charm.maxBuy, 2) // floor(5 token / 2) and stock 3
  assert.equal(charm.name, '线香')
  assert.equal(shop.shopViews().map((entry) => entry.id).join(','), 'shop.tea,shop.stall,shop.curio')
})

test('shop views: unknown ids are safe and every check is a pure read', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const before = JSON.stringify(rt.snapshotState())

  assert.equal(shop.shopView('nope'), null)
  assert.equal(shop.shopView('__proto__'), null)
  assert.equal(shop.getShop('constructor'), undefined)
  assert.equal(shop.getOffer('shop.tea', 'nope'), undefined)
  assert.equal(shop.stockLeft('nope', 'nope'), null)

  let check = shop.checkBuy('nope', 'nope')
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'unknown-shop')
  assert.equal(check.maxQty, 0)
  assert.equal(check.balance, 20)
  check = shop.checkBuy('shop.tea', 'nope')
  assert.equal(check.reason, 'unknown-offer')
  check = shop.checkSell('shop.tea', 'nope')
  assert.equal(check.reason, 'unknown-offer')

  let result = shop.buy('nope', 'nope')
  assert.equal(result.reason, 'unknown-shop')
  assert.equal(result.balance, 20)
  result = shop.sell('shop.tea', 'nope')
  assert.equal(result.reason, 'unknown-offer')

  // Views and checks never mutate state (snapshot equality, including flags/shops).
  shop.shopViews()
  shop.checkBuy('shop.tea', 'tea', 2)
  shop.checkSell('shop.stall', 'tea', 1)
  shop.stockLeft('shop.tea', 'tea')
  shop.purchased('shop.tea', 'tea')
  assert.equal(JSON.stringify(rt.snapshotState()), before)
})

test('shop gates: requireOpen (openShop) and shop conditions both gate the shop', () => {
  const rt = makeRuntime()
  const shop = makeShop(rt)
  let view = shop.shopView('shop.tea')
  assert.equal(view.open, false)
  assert.equal(view.reason, 'shop-locked')
  assert.equal(view.hint, '茶肆还没开张')
  assert.equal(view.offers.every((offer) => !offer.canBuy && offer.buyReason === 'shop-locked'), true)
  assert.equal(view.offers.every((offer) => offer.maxBuy === 0), true)

  const before = JSON.stringify(rt.snapshotState())
  let result = shop.buy('shop.tea', 'tea', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'shop-locked')
  assert.equal(result.hint, '茶肆还没开张')
  assert.equal(result.balance, 20)
  assert.equal(JSON.stringify(rt.snapshotState()), before)

  // Flag only: requireOpen is still unsatisfied.
  rt.applyEffects([{ type: 'setFlag', id: 'market.open' }])
  assert.equal(shop.shopView('shop.tea').open, false)
  assert.equal(shop.buy('shop.tea', 'tea', 1).reason, 'shop-locked')

  // openShop now satisfies requireOpen; both gates are open.
  rt.applyEffects([{ type: 'openShop', id: 'shop.tea' }])
  assert.equal(shop.shopView('shop.tea').open, true)
  assert.equal(shop.checkBuy('shop.tea', 'tea').ok, true)
  assert.equal(shop.buy('shop.tea', 'tea', 1).ok, true)

  // openShop alone (without the flag condition) is not enough.
  const rt2 = makeRuntime()
  rt2.applyEffects([{ type: 'openShop', id: 'shop.tea' }])
  assert.equal(makeShop(rt2).shopView('shop.tea').open, false)
  assert.equal(makeShop(rt2).buy('shop.tea', 'tea', 1).reason, 'shop-locked')

  // The existing interaction + openShop effect path unlocks the shop (and emits shop.opened).
  const rt3 = makeRuntime()
  rt3.applyEffects([{ type: 'setFlag', id: 'market.open' }])
  const log = recordGameplayEvents(rt3)
  const use = rt3.useInteraction('int.tea.shop')
  assert.equal(use.ok, true)
  assert.deepEqual(rt3.state.shops, ['shop.tea'])
  assert.deepEqual(log.filter((e) => e.type === 'shop.opened').map((e) => e.payload), [{ id: 'shop.tea' }])
  assert.equal(makeShop(rt3).shopView('shop.tea').open, true)
})

test('offer conditions: time / weather / flag / quest / item / counter drive availability via runtime', () => {
  const rt = makeRuntime({ time: { minuteOfDay: 6 * 60, season: 'autumn' }, weather: 'clear' })
  openTeaShop(rt)
  const shop = makeShop(rt)

  // time [05:00, 07:00)
  assert.equal(shop.checkBuy('shop.tea', 'dawn_tea').ok, true)
  rt.setTime({ minuteOfDay: 7 * 60 })
  let check = shop.checkBuy('shop.tea', 'dawn_tea')
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'offer-locked')
  assert.equal(check.hint, '清晨才供应的早茶')
  rt.setTime({ minuteOfDay: 5 * 60 })
  assert.equal(shop.checkBuy('shop.tea', 'dawn_tea').ok, true)

  // weather
  check = shop.checkBuy('shop.tea', 'rain_postcard')
  assert.equal(check.reason, 'offer-locked')
  assert.equal(check.hint, '雨天特供')
  rt.setWeather('rain')
  assert.equal(shop.checkBuy('shop.tea', 'rain_postcard').ok, true)
  rt.setWeather(undefined)
  assert.equal(shop.checkBuy('shop.tea', 'rain_postcard').ok, false)

  // flag
  assert.equal(shop.checkBuy('shop.tea', 'free_sample').reason, 'offer-locked')
  rt.applyEffects([{ type: 'setFlag', id: 'market.member' }])
  assert.equal(shop.checkBuy('shop.tea', 'free_sample').ok, true)

  // quest
  assert.equal(shop.checkBuy('shop.tea', 'quest_tea').reason, 'offer-locked')
  rt.startQuest('quest.market')
  assert.equal(shop.checkBuy('shop.tea', 'quest_tea').ok, true)

  // item
  assert.equal(shop.checkBuy('shop.tea', 'tradein_tea').reason, 'offer-locked')
  rt.applyEffects([{ type: 'giveItem', id: 'item.postcard', count: 1 }])
  assert.equal(shop.checkBuy('shop.tea', 'tradein_tea').ok, true)

  // counter
  assert.equal(shop.checkBuy('shop.tea', 'stamp_tea').reason, 'offer-locked')
  rt.applyEffects([{ type: 'addCounter', id: 'market.visits', count: 3 }])
  assert.equal(shop.checkBuy('shop.tea', 'stamp_tea').ok, true)
  assert.equal(shop.checkBuy('shop.tea', 'stamp_tea').hint, undefined)
})

test('shop checks: maxQty reflects balance, per-trade cap, stock and buyLimit', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)

  let check = shop.checkBuy('shop.tea', 'tea', 1)
  assert.equal(check.ok, true)
  assert.equal(check.unitPrice, 6)
  assert.equal(check.total, 6)
  assert.equal(check.balance, 20)
  assert.equal(check.maxQty, 3)
  check = shop.checkBuy('shop.tea', 'tea', 4)
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'per-trade-limit')
  assert.equal(check.total, 24)
  assert.equal(check.maxQty, 3)
  assert.equal(shop.checkBuy('shop.tea', 'postcard').maxQty, 5)
  assert.equal(shop.checkBuy('shop.tea', 'giftbox').maxQty, 1)
  assert.equal(shop.checkBuy('shop.tea', 'broken').maxQty, 5)
  assert.equal(shop.checkBuy('shop.tea', 'starter_pack').maxQty, 2)
  assert.equal(shop.checkSell('shop.stall', 'tea').maxQty, 0)

  // Low balance: maxQty drops to 0 and the reason is insufficient-funds.
  rt.applyEffects([{ type: 'addCounter', id: 'wallet.coin', count: -19 }])
  check = shop.checkBuy('shop.tea', 'tea', 1)
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'insufficient-funds')
  assert.equal(check.maxQty, 0)
  assert.equal(check.balance, 1)
  assert.equal(check.hint, '余额不足，还差 5 文')
  assert.equal(shop.checkBuy('shop.tea', 'free_sample').maxQty, 0) // still offer-locked

  // Owned items cap maxSell (stall cap 4 vs owned 7 -> 4; tea offer cap 3 -> 3).
  rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 7 }])
  assert.equal(shop.checkSell('shop.stall', 'tea').maxQty, 4)
  assert.equal(shop.checkSell('shop.tea', 'tea').maxQty, 3)
  assert.equal(shop.checkSell('shop.tea', 'tea', 3).ok, true)
})

// ===========================================================================
// 4. Buy command
// ===========================================================================

test('buy: commits wallet debit, item grant, stock/purchased counters and events', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)
  const shopLog = []
  shop.events.on('shop.buy', (payload) => shopLog.push(payload))
  shop.events.on('shop.denied', (payload) => shopLog.push(['denied', payload]))

  const result = shop.buy('shop.tea', 'tea', 2)
  assert.equal(result.ok, true)
  assert.equal(result.action, 'buy')
  assert.equal(result.shopId, 'shop.tea')
  assert.equal(result.offerId, 'tea')
  assert.equal(result.itemId, 'item.tea')
  assert.equal(result.qty, 2)
  assert.equal(result.unitPrice, 6)
  assert.equal(result.total, 12)
  assert.equal(result.currency, 'coin')
  assert.equal(result.balance, 8)
  assert.equal(result.owned, 2)
  assert.equal(result.stock, 3)
  assert.equal(result.report.ok, true)
  assert.deepEqual(result.report.applied.map((entry) => entry.effect.type), ['addCounter', 'giveItem', 'addCounter'])

  assert.equal(rt.state.inventory['item.tea'], 2)
  assert.equal(rt.state.counters['wallet.coin'], 8)
  assert.equal(rt.state.counters['shop.bought.shop.tea.tea'], 2)
  assert.equal(shop.stockLeft('shop.tea', 'tea'), 3)
  assert.equal(shop.purchased('shop.tea', 'tea'), 2)
  assert.equal(shop.owned('item.tea'), 2)

  assert.deepEqual(runtimeLog.map((entry) => entry.type), ['counter.changed', 'item.changed', 'counter.changed'])
  assert.deepEqual(runtimeLog[0].payload, { id: 'wallet.coin', value: 8 })
  assert.deepEqual(runtimeLog[1].payload, { id: 'item.tea', count: 2, delta: 2 })
  assert.deepEqual(runtimeLog[2].payload, { id: 'shop.bought.shop.tea.tea', value: 2 })
  assert.deepEqual(shopLog, [
    {
      shopId: 'shop.tea',
      offerId: 'tea',
      itemId: 'item.tea',
      qty: 2,
      unitPrice: 6,
      total: 12,
      currency: 'coin',
      balance: 8,
      owned: 2,
      stock: 3,
    },
  ])
})

test('buy: insufficient funds rejects without changing state and emits only shop.denied', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  rt.applyEffects([{ type: 'addCounter', id: 'wallet.coin', count: -19 }]) // balance 1
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)
  const denied = []
  shop.events.on('shop.denied', (payload) => denied.push(payload))
  const before = JSON.stringify(rt.snapshotState())

  const result = shop.buy('shop.tea', 'tea', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'insufficient-funds')
  assert.equal(result.qty, 1)
  assert.equal(result.itemId, 'item.tea')
  assert.equal(result.unitPrice, 6)
  assert.equal(result.total, 6)
  assert.equal(result.balance, 1)
  assert.equal(result.owned, 0)
  assert.equal(result.stock, 5)
  assert.equal(result.hint, '余额不足，还差 5 文')
  assert.equal(result.report, undefined)
  assert.equal(JSON.stringify(rt.snapshotState()), before)
  assert.deepEqual(runtimeLog, [])
  assert.deepEqual(denied, [
    { action: 'buy', shopId: 'shop.tea', offerId: 'tea', qty: 1, reason: 'insufficient-funds' },
  ])
})

test('buy: unknown ids and invalid quantities fail cleanly without side effects', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const before = JSON.stringify(rt.snapshotState())

  assert.equal(shop.buy('nope', 'tea').reason, 'unknown-shop')
  assert.equal(shop.buy('shop.tea', 'nope').reason, 'unknown-offer')
  for (const qty of [0, -1, 1.5, Number.NaN, Infinity, '2', null, Number.MAX_SAFE_INTEGER]) {
    const result = shop.buy('shop.tea', 'tea', qty)
    assert.equal(result.ok, false, 'qty=' + String(qty))
    assert.equal(result.reason, 'bad-quantity', 'qty=' + String(qty))
    assert.equal(result.hint, '数量必须是正整数')
  }
  assert.equal(shop.buy('shop.tea', 'tea', 1e9).reason, 'per-trade-limit')
  assert.equal(JSON.stringify(rt.snapshotState()), before)
  assert.equal(shop.purchased('shop.tea', 'tea'), 0)
  assert.equal(shop.owned('item.tea'), 0)
})

test('buy: per-trade limit is enforced (offer override and shop default)', () => {
  let rt = makeRuntime()
  openTeaShop(rt)
  let shop = makeShop(rt)
  let result = shop.buy('shop.tea', 'tea', 4)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'per-trade-limit')
  assert.equal(result.hint, '单次最多 3 件')
  result = shop.buy('shop.tea', 'tea', 3)
  assert.equal(result.ok, true)
  assert.equal(result.total, 18)
  assert.equal(result.balance, 2)
  assert.equal(result.stock, 2)
  assert.equal(result.owned, 3)

  rt = makeRuntime()
  openTeaShop(rt)
  shop = makeShop(rt)
  result = shop.buy('shop.tea', 'postcard', 6)
  assert.equal(result.reason, 'per-trade-limit')
  assert.equal(result.hint, '单次最多 5 件')
  result = shop.buy('shop.tea', 'postcard', 5)
  assert.equal(result.ok, true)
  assert.equal(result.total, 15)
  assert.equal(result.balance, 5)
  assert.equal(rt.state.inventory['item.postcard'], 5)

  rt = makeRuntime()
  shop = makeShop(rt)
  assert.equal(shop.buy('shop.stall', 'postcard', 5).reason, 'per-trade-limit') // shop default 4
  assert.equal(shop.buy('shop.stall', 'postcard', 4).ok, false) // stock 2, still capped at 4
})

test('buy: finite stock decrements, rejects partial overshoot, then sold-out', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)

  let result = shop.buy('shop.tea', 'tea', 3)
  assert.equal(result.ok, true)
  assert.equal(result.total, 18)
  assert.equal(result.balance, 2)
  assert.equal(result.stock, 2)

  rt.applyEffects([{ type: 'addCounter', id: 'wallet.coin', count: 30 }]) // balance 32
  result = shop.buy('shop.tea', 'tea', 3)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'insufficient-stock')
  assert.equal(result.hint, '库存不足，仅剩 2 件')
  assert.equal(result.stock, 2)
  assert.equal(result.balance, 32)

  result = shop.buy('shop.tea', 'tea', 2)
  assert.equal(result.ok, true)
  assert.equal(result.balance, 20)
  assert.equal(result.stock, 0)
  result = shop.buy('shop.tea', 'tea', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'sold-out')
  assert.equal(result.hint, '已售罄')
  assert.equal(result.stock, 0)
  assert.equal(result.balance, 20)

  assert.equal(shop.stockLeft('shop.tea', 'tea'), 0)
  assert.equal(shop.purchased('shop.tea', 'tea'), 5)
  assert.equal(shop.owned('item.tea'), 5)
  const teaView = shop.shopView('shop.tea').offers.find((offer) => offer.id === 'tea')
  assert.equal(teaView.stock, 0)
  assert.equal(teaView.purchased, 5)
  assert.equal(teaView.canBuy, false)
  assert.equal(teaView.buyReason, 'sold-out')
  assert.equal(teaView.maxBuy, 0)

  // Stock is per offer: a separate offer for the same item has its own stock.
  rt.setTime({ minuteOfDay: 6 * 60 })
  assert.equal(shop.checkBuy('shop.tea', 'dawn_tea').ok, true)
  assert.equal(shop.stockLeft('shop.tea', 'dawn_tea'), null)
})

test('buy: lifetime buyLimit is enforced and persists across save/load', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  let result = shop.buy('shop.tea', 'giftbox', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 15)
  assert.equal(result.balance, 5)
  assert.equal(result.stock, 1)
  assert.equal(shop.purchased('shop.tea', 'giftbox'), 1)

  rt.applyEffects([{ type: 'addCounter', id: 'wallet.coin', count: 40 }]) // balance 45
  result = shop.buy('shop.tea', 'giftbox', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'buy-limit')
  assert.equal(result.hint, '限购 1 件，已购 1 件')
  assert.equal(result.balance, 45)
  assert.equal(result.stock, 1)
  assert.equal(rt.state.inventory['item.giftbox'], 1)

  // Reload from the full gameplay snapshot: state.shops / flags / counters all survive.
  const restored = normalizeGameplayState(JSON.parse(JSON.stringify(rt.snapshotState())))
  const rt2 = new GameplayRuntime({ content: gameplayContent(), state: restored })
  const shop2 = new ShopService(rt2, shopContent())
  assert.equal(shop2.purchased('shop.tea', 'giftbox'), 1)
  assert.equal(shop2.stockLeft('shop.tea', 'giftbox'), 1)
  assert.equal(shop2.shopView('shop.tea').open, true)
  assert.equal(shop2.wallet.balance(), 45)
  const again = shop2.buy('shop.tea', 'giftbox', 1)
  assert.equal(again.reason, 'buy-limit')
  assert.equal(again.balance, 45)
  assert.equal(rt2.state.inventory['item.giftbox'], 1)
})

test('buy: zero-price offer is valid and does not touch the wallet', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  rt.applyEffects([{ type: 'setFlag', id: 'market.member' }])
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)

  const result = shop.buy('shop.tea', 'free_sample', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 0)
  assert.equal(result.balance, 20)
  assert.equal(result.owned, 1)
  assert.equal(rt.state.inventory['item.tea'], 1)
  assert.equal(rt.state.counters['wallet.coin'], 20)
  assert.equal(rt.state.counters['shop.bought.shop.tea.free_sample'], 1)
  assert.equal(runtimeLog.some((entry) => entry.type === 'counter.changed' && entry.payload.id === 'wallet.coin'), false)
  assert.equal(runtimeLog.some((entry) => entry.type === 'item.changed'), true)

  // Free sample has buyLimit 1 (and maxPerTrade 1).
  const again = shop.buy('shop.tea', 'free_sample', 1)
  assert.equal(again.ok, false)
  assert.equal(again.reason, 'buy-limit')
  assert.equal(rt.state.inventory['item.tea'], 1)
})

test('buy: onBuy effects run in the same transaction (codex + stamp + flag)', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)

  const result = shop.buy('shop.tea', 'giftbox', 1)
  assert.equal(result.ok, true)
  assert.equal(result.balance, 5)
  assert.equal(rt.state.codex.includes('codex.tea'), true)
  assert.equal(rt.state.stamps.includes('stamp.tea'), true)
  assert.equal(rt.state.flags['market.gift.bought'], true)
  assert.deepEqual(runtimeLog.map((entry) => entry.type), [
    'counter.changed',
    'item.changed',
    'counter.changed',
    'codex.unlocked',
    'stamp.collected',
    'flag.changed',
  ])
  assert.deepEqual(runtimeLog[3].payload, { id: 'codex.tea' })
  assert.deepEqual(runtimeLog[4].payload, { id: 'stamp.tea' })
  assert.deepEqual(runtimeLog[5].payload, { id: 'market.gift.bought', value: true })
  assert.deepEqual(result.report.applied.map((entry) => entry.effect.type), [
    'addCounter',
    'giveItem',
    'addCounter',
    'unlockCodex',
    'addStamp',
    'setFlag',
  ])
})

test('buy: an onBuy failure rolls back the whole purchase and publishes no runtime events', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)
  const denied = []
  shop.events.on('shop.denied', (payload) => denied.push(payload))
  const before = JSON.stringify(rt.snapshotState())

  const result = shop.buy('shop.tea', 'broken', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'effect-failed')
  assert.match(result.error, /takeItem/)
  assert.equal(result.report.ok, false)
  assert.match(result.report.error, /takeItem/)
  assert.equal(result.balance, 20)
  assert.equal(result.owned, 0)
  assert.equal(result.stock, null)
  assert.equal(result.itemId, 'item.tea')
  assert.equal(result.unitPrice, 1)
  assert.equal(result.total, 1)
  assert.equal(JSON.stringify(rt.snapshotState()), before)
  assert.equal(rt.state.counters['shop.bought.shop.tea.broken'], undefined)
  assert.equal(rt.state.inventory['item.tea'], undefined)
  assert.deepEqual(runtimeLog, [])
  assert.deepEqual(denied, [
    { action: 'buy', shopId: 'shop.tea', offerId: 'broken', qty: 1, reason: 'effect-failed' },
  ])
})

test('integration: onBuy startQuest + collect objectives complete a quest from purchases', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)

  const first = shop.buy('shop.tea', 'starter_pack', 1)
  assert.equal(first.ok, true)
  assert.equal(first.balance, 18)
  assert.equal(rt.quests.status('quest.market'), 'active')
  assert.equal(rt.state.flags['market.shopping'], true)
  assert.equal(rt.state.inventory['item.snack'], 1)
  assert.equal(rt.quests.progress('quest.market', 'o.collect.tea'), 0)
  assert.equal(shop.checkBuy('shop.tea', 'quest_tea').ok, true)

  // qty 2 completes the collect objective (count 2). onBuy runs once per transaction.
  const second = shop.buy('shop.tea', 'quest_tea', 2)
  assert.equal(second.ok, true)
  assert.equal(second.total, 8)
  assert.equal(second.balance, 10)
  assert.equal(rt.state.inventory['item.tea'], 2)
  assert.equal(rt.state.inventory['item.snack'], 2)
  assert.equal(rt.quests.progress('quest.market', 'o.collect.tea'), 2)
  assert.equal(rt.quests.status('quest.market'), 'completed')
  assert.equal(rt.state.flags['market.tea.done'], true)
  assert.equal(rt.state.flags['market.done'], true)
  assert.equal(rt.state.flags['market.shopping'], true)
  assert.equal(runtimeLog.some((entry) => entry.type === 'quest.completed' && entry.payload.questId === 'quest.market'), true)
  assert.equal(runtimeLog.some((entry) => entry.type === 'quest.objective' && entry.payload.objectiveId === 'o.collect.tea' && entry.payload.value === 2), true)
  // completed quest => the quest-gated offer locks again
  assert.equal(shop.checkBuy('shop.tea', 'quest_tea').reason, 'offer-locked')
  assert.equal(shop.buy('shop.tea', 'quest_tea', 1).reason, 'offer-locked')
})

test('buy: runtime setTime/setWeather drive condition-gated offers end to end', () => {
  const rt = makeRuntime({ time: { minuteOfDay: 6 * 60, season: 'autumn' }, weather: 'clear' })
  openTeaShop(rt)
  const shop = makeShop(rt)

  let result = shop.buy('shop.tea', 'dawn_tea', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 4)
  assert.equal(result.balance, 16)
  assert.equal(rt.state.inventory['item.tea'], 1)

  rt.setTime({ minuteOfDay: 9 * 60 })
  result = shop.buy('shop.tea', 'dawn_tea', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'offer-locked')
  assert.equal(result.balance, 16)

  result = shop.buy('shop.tea', 'rain_postcard', 1)
  assert.equal(result.reason, 'offer-locked')
  rt.setWeather('rain')
  result = shop.buy('shop.tea', 'rain_postcard', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 2)
  assert.equal(result.balance, 14)
  assert.equal(rt.state.inventory['item.postcard'], 1)
})

test('buy: a shop currency reads its own wallet balance (multi-currency)', () => {
  const rt = makeRuntime()
  const shop = makeShop(rt)
  const view = shop.shopView('shop.curio')
  assert.equal(view.currency, 'token')
  assert.equal(view.open, true)
  const check = shop.checkBuy('shop.curio', 'charm', 1)
  assert.equal(check.currency, 'token')
  assert.equal(check.balance, 5)
  assert.equal(check.maxQty, 2) // floor(5 token / 2), stock 3

  let result = shop.buy('shop.curio', 'charm', 2)
  assert.equal(result.ok, true)
  assert.equal(result.currency, 'token')
  assert.equal(result.total, 4)
  assert.equal(result.balance, 1)
  assert.equal(result.stock, 1)
  assert.equal(rt.state.counters['wallet.token'], 1)
  assert.equal(rt.state.counters['wallet.coin'], 20)

  result = shop.buy('shop.curio', 'charm', 1)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'insufficient-funds')
  assert.equal(result.hint, '余额不足，还差 1 券')
  assert.equal(rt.state.counters['wallet.token'], 1)
})

test('buy: a caller-provided EventBus receives shop.buy events; default qty is 1', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const bus = new EventBus()
  const shop = new ShopService(rt, shopContent(), { events: bus })
  assert.equal(shop.events, bus)
  const seen = []
  bus.on('shop.buy', (payload) => seen.push(payload))
  const result = shop.buy('shop.tea', 'postcard')
  assert.equal(result.ok, true)
  assert.equal(result.qty, 1)
  assert.equal(result.total, 3)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].offerId, 'postcard')
})

// ===========================================================================
// 5. Sell command
// ===========================================================================

test('sell: removes items, credits the wallet and emits item.changed/counter.changed + shop.sell', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.tea': 3 } } })
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)
  const sells = []
  shop.events.on('shop.sell', (payload) => sells.push(payload))

  const result = shop.sell('shop.stall', 'tea', 2)
  assert.equal(result.ok, true)
  assert.equal(result.action, 'sell')
  assert.equal(result.qty, 2)
  assert.equal(result.itemId, 'item.tea')
  assert.equal(result.unitPrice, 3)
  assert.equal(result.total, 6)
  assert.equal(result.balance, 26)
  assert.equal(result.owned, 1)
  assert.equal(result.stock, null)
  assert.equal(result.report.ok, true)
  assert.deepEqual(result.report.applied.map((entry) => entry.effect.type), ['takeItem', 'addCounter'])

  assert.equal(rt.state.inventory['item.tea'], 1)
  assert.equal(rt.state.counters['wallet.coin'], 26)
  assert.equal(shop.purchased('shop.stall', 'tea'), 0) // selling does not touch the bought counter
  assert.equal(shop.stockLeft('shop.stall', 'postcard'), 2)

  assert.deepEqual(runtimeLog.map((entry) => entry.type), ['item.changed', 'counter.changed'])
  assert.deepEqual(runtimeLog[0].payload, { id: 'item.tea', count: 1, delta: -2 })
  assert.deepEqual(runtimeLog[1].payload, { id: 'wallet.coin', value: 26 })
  assert.deepEqual(sells, [
    {
      shopId: 'shop.stall',
      offerId: 'tea',
      itemId: 'item.tea',
      qty: 2,
      unitPrice: 3,
      total: 6,
      currency: 'coin',
      balance: 26,
      owned: 1,
      stock: null,
    },
  ])
})

test('sell: rejects insufficient items and invalid quantities without changing state', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.tea': 1 } } })
  const shop = makeShop(rt)
  const runtimeLog = recordGameplayEvents(rt)
  const denied = []
  shop.events.on('shop.denied', (payload) => denied.push(payload))
  const before = JSON.stringify(rt.snapshotState())

  const result = shop.sell('shop.stall', 'tea', 2)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'insufficient-items')
  assert.equal(result.hint, '持有不足（需要 2，只有 1）')
  assert.equal(result.owned, 1)
  assert.equal(result.balance, 20)
  assert.equal(result.qty, 2)
  assert.equal(result.unitPrice, 3)
  assert.equal(result.total, 6)
  assert.equal(JSON.stringify(rt.snapshotState()), before)
  assert.deepEqual(runtimeLog, [])
  assert.deepEqual(denied, [
    { action: 'sell', shopId: 'shop.stall', offerId: 'tea', qty: 2, reason: 'insufficient-items' },
  ])

  const rt2 = makeRuntime()
  const shop2 = makeShop(rt2)
  assert.equal(shop2.sell('shop.stall', 'tea', 1).reason, 'insufficient-items')
  for (const qty of [0, -1, 1.5, Number.NaN, '2', null]) {
    assert.equal(shop2.sell('shop.stall', 'tea', qty).reason, 'bad-quantity')
  }
  assert.equal(rt2.state.counters['wallet.coin'], 20)
})

test('sell: offers without sellPrice report not-buying; buy-only offers report not-for-sale', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)

  let check = shop.checkSell('shop.tea', 'starter_pack')
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'not-buying')
  assert.equal(check.unitPrice, null)
  assert.equal(check.total, null)
  assert.equal(check.maxQty, 0)
  assert.equal(shop.sell('shop.tea', 'starter_pack', 1).reason, 'not-buying')

  check = shop.checkBuy('shop.stall', 'tea')
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'not-for-sale')
  assert.equal(check.unitPrice, null)
  assert.equal(check.maxQty, 0)
  assert.equal(shop.buy('shop.stall', 'tea', 1).reason, 'not-for-sale')

  // Bidirectional offer: buy is available, sell has its own independent reason.
  assert.equal(shop.checkBuy('shop.stall', 'postcard').ok, true)
  const sellCheck = shop.checkSell('shop.stall', 'postcard')
  assert.equal(sellCheck.ok, false)
  assert.equal(sellCheck.reason, 'insufficient-items')
})

test('sell: per-trade limit is enforced (shop default / offer override) without touching stock', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.tea': 10 } } })
  const shop = makeShop(rt)
  let check = shop.checkSell('shop.stall', 'tea')
  assert.equal(check.maxQty, 4)
  assert.equal(check.unitPrice, 3)
  let result = shop.sell('shop.stall', 'tea', 5)
  assert.equal(result.reason, 'per-trade-limit')
  assert.equal(result.hint, '单次最多 4 件')
  assert.equal(rt.state.inventory['item.tea'], 10)
  assert.equal(rt.state.counters['wallet.coin'], 20)

  openTeaShop(rt)
  result = shop.sell('shop.tea', 'tea', 4)
  assert.equal(result.reason, 'per-trade-limit')
  assert.equal(result.hint, '单次最多 3 件')
  result = shop.sell('shop.tea', 'tea', 3)
  assert.equal(result.ok, true)
  assert.equal(result.total, 6)
  assert.equal(result.owned, 7)
  assert.equal(result.balance, 26)
  assert.equal(shop.stockLeft('shop.tea', 'tea'), 5) // selling does not replenish the shop's stock
})

test('sell: shop and offer conditions gate selling too', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.incense': 2, 'item.tea': 2 } } })
  const shop = makeShop(rt)

  let check = shop.checkSell('shop.stall', 'incense')
  assert.equal(check.ok, false)
  assert.equal(check.reason, 'offer-locked')
  assert.equal(check.hint, '今日不收线香')
  let result = shop.sell('shop.stall', 'incense', 1)
  assert.equal(result.reason, 'offer-locked')
  assert.equal(rt.state.inventory['item.incense'], 2)

  rt.applyEffects([{ type: 'setFlag', id: 'stall.buys.incense' }])
  check = shop.checkSell('shop.stall', 'incense', 1)
  assert.equal(check.ok, true)
  result = shop.sell('shop.stall', 'incense', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 2)
  assert.equal(result.balance, 22)
  assert.equal(result.owned, 1)

  // The closed tea shop blocks selling as well as buying.
  result = shop.sell('shop.tea', 'tea', 1)
  assert.equal(result.reason, 'shop-locked')
  assert.equal(rt.state.inventory['item.tea'], 2)
  openTeaShop(rt)
  assert.equal(shop.checkSell('shop.tea', 'tea', 1).ok, true)
})

test('sell: onSell effects run in the same transaction; failure rolls back item + wallet', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.snack': 2, 'item.incense': 1 } } })
  const shop = makeShop(rt)

  const result = shop.sell('shop.stall', 'snack', 2)
  assert.equal(result.ok, true)
  assert.equal(result.total, 2)
  assert.equal(result.balance, 22)
  assert.equal(result.owned, 0)
  assert.equal(rt.state.counters['stall.snacks.sold'], 1) // onSell executes once per transaction
  assert.equal('item.snack' in rt.state.inventory, false)
  assert.ok(
    result.report.applied.some(
      (entry) => entry.effect.type === 'addCounter' && entry.effect.id === 'stall.snacks.sold',
    ),
  )

  const before = JSON.stringify(rt.snapshotState())
  const runtimeLog = recordGameplayEvents(rt)
  const denied = []
  shop.events.on('shop.denied', (payload) => denied.push(payload))
  const bad = shop.sell('shop.stall', 'lemon', 1) // onSell takeItem(incense, 99) must fail
  assert.equal(bad.ok, false)
  assert.equal(bad.reason, 'effect-failed')
  assert.match(bad.error, /takeItem/)
  assert.equal(bad.report.ok, false)
  assert.equal(bad.balance, 22)
  assert.equal(bad.owned, 1)
  assert.equal(JSON.stringify(rt.snapshotState()), before)
  assert.equal(rt.state.inventory['item.incense'], 1)
  assert.equal(rt.state.counters['wallet.coin'], 22)
  assert.deepEqual(runtimeLog, [])
  assert.deepEqual(denied, [
    { action: 'sell', shopId: 'shop.stall', offerId: 'lemon', qty: 1, reason: 'effect-failed' },
  ])
})

test('sell: selling the last unit removes the inventory key; a 0-price sell works', () => {
  const rt = makeRuntime({ seed: { inventory: { 'item.tea': 1, 'item.snack': 1 } } })
  const content = shopContent()
  content.shops[1].offers.push({ id: 'recycle', itemId: 'item.snack', sellPrice: 0 })
  const shop = new ShopService(rt, content)

  const result = shop.sell('shop.stall', 'tea', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 3)
  assert.equal(result.balance, 23)
  assert.equal(result.owned, 0)
  assert.equal('item.tea' in rt.state.inventory, false)
  assert.equal(shop.checkSell('shop.stall', 'tea').reason, 'insufficient-items')

  const recycled = shop.sell('shop.stall', 'recycle', 1)
  assert.equal(recycled.ok, true)
  assert.equal(recycled.total, 0)
  assert.equal(recycled.balance, 23)
  assert.equal(recycled.owned, 0)
  assert.equal(recycled.report.applied.length, 1)
  assert.equal('item.snack' in rt.state.inventory, false)
})

// ===========================================================================
// 6. Persistence + integration + robustness
// ===========================================================================

test('integration: snapshot JSON restores wallet, stock, limits, unlock state; trading continues after reload', () => {
  const rt = makeRuntime({ seed: { counters: { 'wallet.coin': 50 } } })
  openTeaShop(rt)
  const shop = makeShop(rt)
  assert.equal(shop.buy('shop.tea', 'tea', 2).ok, true) // 50 -> 38, stock 3, bought 2
  assert.equal(shop.buy('shop.tea', 'giftbox', 1).ok, true) // 38 -> 23, stock 1, bought 1
  const sale = shop.sell('shop.tea', 'tea', 1)
  assert.equal(sale.ok, true)
  assert.equal(sale.balance, 25)

  const saved = JSON.parse(JSON.stringify(rt.snapshotState()))
  const rt2 = new GameplayRuntime({ content: gameplayContent(), state: normalizeGameplayState(saved) })
  const shop2 = new ShopService(rt2, shopContent())

  assert.equal(shop2.wallet.balance(), 25)
  assert.equal(rt2.state.inventory['item.tea'], 1)
  assert.equal(rt2.state.inventory['item.giftbox'], 1)
  assert.equal(shop2.purchased('shop.tea', 'tea'), 2)
  assert.equal(shop2.purchased('shop.tea', 'giftbox'), 1)
  assert.equal(shop2.stockLeft('shop.tea', 'tea'), 3)
  assert.equal(shop2.stockLeft('shop.tea', 'giftbox'), 1)
  assert.equal(shop2.shopView('shop.tea').open, true)
  assert.equal(rt2.state.codex.includes('codex.tea'), true)
  assert.equal(rt2.state.stamps.includes('stamp.tea'), true)
  assert.equal(rt2.state.flags['market.gift.bought'], true)

  let result = shop2.buy('shop.tea', 'giftbox', 1)
  assert.equal(result.reason, 'buy-limit')
  result = shop2.buy('shop.tea', 'tea', 2)
  assert.equal(result.ok, true)
  assert.equal(result.balance, 13)
  assert.equal(result.stock, 1)
  assert.equal(shop2.purchased('shop.tea', 'tea'), 4)
  result = shop2.buy('shop.tea', 'tea', 1)
  assert.equal(result.ok, true)
  assert.equal(result.balance, 7)
  assert.equal(result.stock, 0)
  assert.equal(shop2.buy('shop.tea', 'tea', 1).reason, 'sold-out')
})

test('integration: the real C street-slice content accepts a shop table and trades (no core edits)', () => {
  const slice = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
  const shopContent2 = {
    currencies: [{ id: 'coin', name: '铜钱', symbol: '文' }],
    shops: [
      {
        id: 'shop.cslice.tea',
        name: '红门茶肆（设计级）',
        currency: 'coin',
        requireOpen: true,
        conditions: [{ type: 'flag', id: 'cslice.market.entered' }],
        disabledHint: '先到红门街市',
        offers: [
          { id: 'tea', itemId: 'item.cslice.tea', buyPrice: 5, sellPrice: 2, stock: 3 },
          { id: 'postcard', itemId: 'item.cslice.postcard', buyPrice: 3, sellPrice: 1 },
        ],
      },
    ],
  }
  assert.deepEqual(validateShopContent(shopContent2, slice), [])

  const badItem = clone(shopContent2)
  badItem.shops[0].offers[0].itemId = 'item.cslice.nope'
  assert.ok(validateShopContent(badItem, slice).some((e) => e.includes('unknown item "item.cslice.nope"')))

  const state = createGameplayState({ counters: { 'wallet.coin': 12 } })
  const rt = new GameplayRuntime({ content: clone(slice), state })
  const shop = new ShopService(rt, shopContent2)
  assert.equal(shop.shopView('shop.cslice.tea').open, false)
  assert.equal(shop.buy('shop.cslice.tea', 'tea', 1).reason, 'shop-locked')

  rt.applyEffects([
    { type: 'setFlag', id: 'cslice.market.entered' },
    { type: 'openShop', id: 'shop.cslice.tea' },
  ])
  const view = shop.shopView('shop.cslice.tea')
  assert.equal(view.open, true)
  assert.equal(view.offers.find((offer) => offer.id === 'tea').name, '女儿茶（设计级）')

  let result = shop.buy('shop.cslice.tea', 'tea', 2)
  assert.equal(result.ok, true)
  assert.equal(result.total, 10)
  assert.equal(result.balance, 2)
  assert.equal(result.stock, 1)
  assert.equal(rt.state.inventory['item.cslice.tea'], 2)
  assert.equal(rt.state.counters['shop.bought.shop.cslice.tea.tea'], 2)

  result = shop.sell('shop.cslice.tea', 'tea', 1)
  assert.equal(result.ok, true)
  assert.equal(result.total, 2)
  assert.equal(result.balance, 4)
  assert.equal(rt.state.inventory['item.cslice.tea'], 1)
  assert.equal(shop.stockLeft('shop.cslice.tea', 'tea'), 1)
})

test('shop: malformed persisted counters are clamped and never throw', () => {
  const state = createGameplayState({
    flags: { 'market.open': true },
    shops: ['shop.tea'],
    counters: {
      'wallet.coin': -10,
      'wallet.token': 5,
      'shop.bought.shop.tea.tea': -3,
      'shop.bought.shop.tea.giftbox': 8,
    },
  })
  const rt = new GameplayRuntime({ content: gameplayContent(), state })
  const shop = new ShopService(rt, shopContent())
  assert.equal(shop.balance(), 0)
  assert.equal(shop.purchased('shop.tea', 'tea'), 0)
  assert.equal(shop.stockLeft('shop.tea', 'tea'), 5)
  assert.equal(shop.stockLeft('shop.tea', 'giftbox'), 0)
  assert.equal(shop.buy('shop.tea', 'tea', 1).reason, 'insufficient-funds')
  assert.equal(shop.buy('shop.tea', 'giftbox', 1).reason, 'sold-out')
  assert.equal(walletBalance(normalizeGameplayState(JSON.parse(JSON.stringify(state)))), 0)
})

test('data-driven: shop.ts and wallet.ts hardcode no fixture content ids', () => {
  const shopSource = readFileSync(join(ROOT, 'src', 'gameplay', 'shop.ts'), 'utf8')
  const walletSource = readFileSync(join(ROOT, 'src', 'gameplay', 'wallet.ts'), 'utf8')
  const forbidden = [
    'item.tea',
    'item.postcard',
    'item.incense',
    'item.giftbox',
    'item.snack',
    'shop.tea',
    'shop.stall',
    'shop.curio',
    'quest.market',
    'codex.tea',
    'stamp.tea',
    'market.open',
    'market.member',
    'market.visits',
    'stall.buys.incense',
  ]
  for (const token of forbidden) {
    assert.equal(shopSource.includes(token), false, token + ' leaked into shop.ts')
    assert.equal(walletSource.includes(token), false, token + ' leaked into wallet.ts')
  }
  // Reserved state namespaces are part of the documented contract (not content).
  assert.ok(shopSource.includes('shop.bought.'))
  assert.ok(walletSource.includes('wallet.'))
})

test('integration: ShopService stays valid across runtime.replaceState (in-place state restore)', () => {
  const rt = makeRuntime()
  openTeaShop(rt)
  const shop = makeShop(rt)
  assert.equal(shop.buy('shop.tea', 'tea', 1).ok, true) // balance 14, tea 1, stock 4
  const saved = JSON.parse(JSON.stringify(rt.snapshotState()))
  assert.equal(shop.buy('shop.tea', 'tea', 1).ok, true) // further changes: balance 8, tea 2
  assert.equal(shop.wallet.balance(), 8)

  rt.replaceState(normalizeGameplayState(saved))
  assert.equal(shop.wallet.balance(), 14)
  assert.equal(shop.owned('item.tea'), 1)
  assert.equal(shop.purchased('shop.tea', 'tea'), 1)
  assert.equal(shop.stockLeft('shop.tea', 'tea'), 4)
  assert.equal(shop.shopView('shop.tea').open, true)
  const result = shop.buy('shop.tea', 'tea', 1)
  assert.equal(result.ok, true)
  assert.equal(result.balance, 8)
  assert.equal(result.stock, 3)

  rt.replaceState(createGameplayState())
  assert.equal(shop.wallet.balance(), 0)
  assert.equal(shop.owned('item.tea'), 0)
  assert.equal(shop.shopView('shop.tea').open, false)
})
