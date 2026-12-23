/**
 * Data-driven shop / trade core for the C-stage economy (task-64).
 *
 * A ShopService sits on top of the existing GameplayRuntime WITHOUT editing it:
 *   - conditions (shop gate + offer gate) are evaluated by runtime.conditionsMet
 *     using the existing Condition DSL (flag/item/counter/stamp/codex/talked/
 *     quest/objective/time/weather + all/any/not);
 *   - every trade is a single runtime.applyEffects list: wallet addCounter,
 *     giveItem/takeItem, a `shop.bought.<shop>.<offer>` counter, then the offer's
 *     optional onBuy/onSell effects. GameplayRuntime rolls everything back
 *     atomically on any failure (and emits nothing);
 *   - wallet balances and shop purchase counters live in GameplayState.counters
 *     ("wallet.<currency>", "shop.bought.<shopId>.<offerId>"), so they are
 *     already covered by snapshotState() / the SaveStateV1.gameplay field.
 *
 * Shop content is a separate table (`ShopContent { shops, currencies? }`)
 * because validateGameplayContent() rejects unknown top-level fields and the
 * core files must stay untouched; ShopService validates the table itself
 * (shapes, duplicate ids, dangling references, conditions/effects via the
 * shared validators).
 *
 * `ShopHost` is the structural subset of GameplayRuntime this module needs.
 * In production just pass the GameplayRuntime instance:
 *
 *   const shop = new ShopService(runtime, shopContent)
 *   const view = shop.shopView('shop.example')
 *   const result = shop.buy('shop.example', 'offer.example', 2)
 */

import { EventBus } from '../core/eventBus.ts'
import { validateConditions, validateEffects } from './conditions.ts'
import type { Condition, Effect, EffectReport } from './conditions.ts'
import type { GameplayState } from './state.ts'
import { WalletService, validateCurrencies, walletEffect } from './wallet.ts'
import type { CurrencyDef, WalletHost } from './wallet.ts'

// ---------------------------------------------------------------------------
// Content types
// ---------------------------------------------------------------------------

export type ShopSide = 'buy' | 'sell'

/** Machine-readable reason a trade is blocked (UI/hint text is separate). */
export type ShopReason =
  | 'unknown-shop'
  | 'unknown-offer'
  | 'bad-quantity'
  | 'shop-locked'
  | 'offer-locked'
  | 'not-for-sale'
  | 'not-buying'
  | 'per-trade-limit'
  | 'sold-out'
  | 'insufficient-stock'
  | 'buy-limit'
  | 'insufficient-funds'
  | 'insufficient-items'
  | 'effect-failed'

export interface ShopOfferDef {
  /** Unique within its shop. */
  id: string
  /** Item granted on buy / taken on sell (must exist in the item catalog when one is supplied). */
  itemId: string
  /** Optional display overrides; default to the item catalog name/description. */
  name?: string
  description?: string
  /** Price per unit to buy from the shop. undefined/null = this shop does not sell it. */
  buyPrice?: number | null
  /** Price per unit received when selling to the shop. undefined/null = the shop does not buy it. */
  sellPrice?: number | null
  /** Finite shop stock for buying. undefined/null = unlimited. Persisted as a sold counter. */
  stock?: number | null
  /** Max units per single transaction (overrides shop.maxPerTrade). */
  maxPerTrade?: number
  /** Lifetime purchase cap per save for this offer. undefined/null = no cap. */
  buyLimit?: number | null
  /** Conditions for the offer to be usable at all (both buy and sell; evaluated by the runtime). */
  conditions?: readonly Condition[]
  /** Hint shown when the offer's conditions fail. */
  disabledHint?: string
  /** Effects queued after the built-in buy effects (giveItem, wallet debit, bought counter). */
  onBuy?: readonly Effect[]
  /** Effects queued after the built-in sell effects (takeItem, wallet credit). */
  onSell?: readonly Effect[]
}

export interface ShopDef {
  id: string
  name: string
  description?: string
  /** Currency id for the shop's offers. Defaults to the wallet's default currency. */
  currency?: string
  /** Conditions gating the whole shop (evaluated by the runtime). */
  conditions?: readonly Condition[]
  /** Hint shown when the shop gate fails. */
  disabledHint?: string
  /** Require state.shops to include this id (unlocked via the existing openShop effect). */
  requireOpen?: boolean
  /** Default per-transaction quantity cap for offers without their own maxPerTrade. */
  maxPerTrade?: number
  offers: readonly ShopOfferDef[]
}

export interface ShopContent {
  currencies?: readonly CurrencyDef[]
  shops: readonly ShopDef[]
  $comment?: string
  $schema?: string
}

/** Minimal catalog shape used for reference checks + display-name fallback. */
export interface ShopItemInfo {
  id: string
  name?: string
  description?: string
}

export interface ShopQuestInfo {
  id: string
  stages?: readonly { objectives?: readonly { id: string }[] }[]
}

/** Optional reference catalog for static dangling-reference checks. GameplayContent fits it. */
export interface ShopValidationContext {
  items?: readonly ShopItemInfo[]
  stamps?: readonly { id: string }[]
  codex?: readonly { id: string }[]
  quests?: readonly ShopQuestInfo[]
}

/** Structural subset of GameplayRuntime used by ShopService. */
export interface ShopHost extends WalletHost {
  conditionsMet(conditions?: readonly Condition[]): boolean
  /** GameplayRuntime.content (used for reference checks + item names); optional for fakes. */
  readonly content?: ShopValidationContext | undefined
}

export interface ShopServiceOptions {
  /** Share a bus with the UI. A private EventBus<ShopEvents> is created by default. */
  events?: EventBus<ShopEvents>
  /** Reference catalog for validation + item names. Defaults to runtime.content. */
  context?: ShopValidationContext
  /** Default currency when a shop does not set one. Defaults to first declared currency / "coin". */
  defaultCurrency?: string
}

// ---------------------------------------------------------------------------
// Views + result types
// ---------------------------------------------------------------------------

export interface ShopOfferView {
  shopId: string
  id: string
  itemId: string
  name: string
  description?: string
  buyPrice: number | null
  sellPrice: number | null
  /** Remaining finite stock; null means unlimited. */
  stock: number | null
  /** Authored stock (null when unlimited); useful for "3 / 5 left" labels. */
  initialStock: number | null
  /** Units bought from this offer so far (persisted counter). */
  purchased: number
  buyLimit: number | null
  /** Units of itemId currently in the player's inventory. */
  owned: number
  maxPerTrade: number | null
  canBuy: boolean
  buyReason?: ShopReason
  buyHint?: string
  canSell: boolean
  sellReason?: ShopReason
  sellHint?: string
  /** Largest quantity allowed right now (null = no practical cap); 0 = blocked. */
  maxBuy: number | null
  maxSell: number | null
}

export interface ShopView {
  id: string
  name: string
  description?: string
  currency: string
  /** Shop-level gate: conditions + optional requireOpen (state.shops). */
  open: boolean
  reason?: ShopReason
  hint?: string
  offers: ShopOfferView[]
}

/** Result of checking one prospective trade without mutating anything. */
export interface TradeCheck {
  ok: boolean
  action: ShopSide
  shopId: string
  offerId: string
  itemId?: string
  qty: number
  unitPrice: number | null
  total: number | null
  currency: string
  balance: number
  /** Largest quantity that would pass every gate right now (0 = blocked, null = no cap). */
  maxQty: number | null
  reason?: ShopReason
  hint?: string
}

export interface TradeResult {
  ok: boolean
  action: ShopSide
  shopId: string
  offerId: string
  qty: number
  itemId?: string
  unitPrice?: number
  total?: number
  currency: string
  balance: number
  owned?: number
  /** Remaining finite stock after the call (null = unlimited; undefined = unknown offer). */
  stock?: number | null
  reason?: ShopReason
  hint?: string
  error?: string
  /** Present when effects were submitted (success or effect-failed rollback). */
  report?: EffectReport
}

export interface ShopTradeEvent {
  shopId: string
  offerId: string
  itemId: string
  qty: number
  unitPrice: number
  total: number
  currency: string
  balance: number
  owned: number
  stock: number | null
}

export interface ShopDeniedEvent {
  action: ShopSide
  shopId: string
  offerId: string
  qty: number
  reason: ShopReason
}

/** Shop-local event map (kept separate from GameplayEvents so core stays untouched). */
export interface ShopEvents {
  'shop.buy': ShopTradeEvent
  'shop.sell': ShopTradeEvent
  'shop.denied': ShopDeniedEvent
}

export class ShopContentError extends Error {
  readonly errors: string[]
  constructor(errors: string[]) {
    super('Invalid shop content (' + errors.length + ' errors):\n' + errors.join('\n'))
    this.name = 'ShopContentError'
    this.errors = errors
  }
}

// ---------------------------------------------------------------------------
// Static validation
// ---------------------------------------------------------------------------

const TOP_LEVEL_FIELDS = new Set(['shops', 'currencies', '$comment', '$schema'])
const SHOP_FIELDS = new Set([
  'id',
  'name',
  'description',
  'currency',
  'conditions',
  'disabledHint',
  'requireOpen',
  'maxPerTrade',
  'offers',
])
const OFFER_FIELDS = new Set([
  'id',
  'itemId',
  'name',
  'description',
  'buyPrice',
  'sellPrice',
  'stock',
  'maxPerTrade',
  'buyLimit',
  'conditions',
  'disabledHint',
  'onBuy',
  'onSell',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

/** A usable unit price is an integer >= 0; null/undefined/malformed -> not offered. */
function priceValue(raw: unknown): number | null {
  return isNonNegativeInt(raw) ? raw : null
}

function safeTotal(unitPrice: number, qty: number): number | null {
  if (!Number.isSafeInteger(qty) || qty < 1) return null
  const total = unitPrice * qty
  return Number.isSafeInteger(total) && total >= 0 ? total : null
}

/**
 * Validate a shop content table. Accepts untrusted JSON (unknown), never throws.
 * Structural checks always run; dangling item/quest/stamp/codex references are
 * checked when the matching catalog is supplied via context (GameplayContent
 * fits ShopValidationContext directly).
 */
export function validateShopContent(content: unknown, context: ShopValidationContext = {}): string[] {
  const errors: string[] = []
  if (!isRecord(content)) return ['shop content: must be an object']

  for (const key of Object.keys(content)) {
    if (!TOP_LEVEL_FIELDS.has(key)) errors.push('shop content: unknown top-level field ' + JSON.stringify(key))
  }

  errors.push(...validateCurrencies(content.currencies, 'currencies'))
  const currencyIds = new Set<string>()
  if (Array.isArray(content.currencies)) {
    for (const raw of content.currencies) {
      if (isRecord(raw) && isNonEmptyString(raw.id)) currencyIds.add(raw.id)
    }
  }

  const itemIds = context.items ? new Set(context.items.map((entry) => entry.id)) : null
  const stampIds = context.stamps ? new Set(context.stamps.map((entry) => entry.id)) : null
  const codexIds = context.codex ? new Set(context.codex.map((entry) => entry.id)) : null
  const questIds = context.quests ? new Set(context.quests.map((entry) => entry.id)) : null
  const questStageCounts = new Map<string, number>()
  const objectiveIds = new Map<string, Set<string>>()
  for (const quest of context.quests ?? []) {
    const stages = quest.stages ?? []
    questStageCounts.set(quest.id, stages.length)
    const ids = new Set<string>()
    for (const stage of stages) for (const objective of stage.objectives ?? []) ids.add(objective.id)
    objectiveIds.set(quest.id, ids)
  }

  const checkConditionRefs = (condition: unknown, path: string): void => {
    if (!isRecord(condition)) return
    const type = condition.type
    if (type === 'all' || type === 'any') {
      if (Array.isArray(condition.of)) {
        condition.of.forEach((entry, index) => checkConditionRefs(entry, path + '.of[' + index + ']'))
      }
      return
    }
    if (type === 'not') {
      checkConditionRefs(condition.of, path + '.of')
      return
    }
    if (type === 'item' && isNonEmptyString(condition.id) && itemIds !== null && !itemIds.has(condition.id)) {
      errors.push(path + ': condition references unknown item "' + condition.id + '"')
    }
    if (type === 'stamp' && isNonEmptyString(condition.id) && stampIds !== null && !stampIds.has(condition.id)) {
      errors.push(path + ': condition references unknown stamp "' + condition.id + '"')
    }
    if (type === 'codex' && isNonEmptyString(condition.id) && codexIds !== null && !codexIds.has(condition.id)) {
      errors.push(path + ': condition references unknown codex "' + condition.id + '"')
    }
    if (type === 'quest' && isNonEmptyString(condition.questId) && questIds !== null) {
      if (!questIds.has(condition.questId)) {
        errors.push(path + ': condition references unknown quest "' + condition.questId + '"')
      } else {
        const count = questStageCounts.get(condition.questId)
        if (count !== undefined) {
          for (const field of ['stage', 'minStage', 'maxStage'] as const) {
            const value = condition[field]
            if (isNonNegativeInt(value) && value >= count) {
              errors.push(
                path + '.' + field + ': stage ' + String(value) + ' is out of range for quest "' + condition.questId + '" (' + count + ' stages)',
              )
            }
          }
        }
      }
    }
    if (type === 'objective' && isNonEmptyString(condition.questId) && questIds !== null) {
      if (!questIds.has(condition.questId)) {
        errors.push(path + ': condition references unknown quest "' + condition.questId + '"')
      } else if (isNonEmptyString(condition.objectiveId) && !objectiveIds.get(condition.questId)?.has(condition.objectiveId)) {
        errors.push(path + ': condition references unknown objective "' + condition.questId + '/' + condition.objectiveId + '"')
      }
    }
  }

  const checkEffectRefs = (effect: unknown, path: string): void => {
    if (!isRecord(effect)) return
    const type = effect.type
    if ((type === 'giveItem' || type === 'takeItem') && isNonEmptyString(effect.id) && itemIds !== null && !itemIds.has(effect.id)) {
      errors.push(path + ': effect references unknown item "' + effect.id + '"')
    }
    if (type === 'unlockCodex' && isNonEmptyString(effect.id) && codexIds !== null && !codexIds.has(effect.id)) {
      errors.push(path + ': effect references unknown codex "' + effect.id + '"')
    }
    if (type === 'addStamp' && isNonEmptyString(effect.id) && stampIds !== null && !stampIds.has(effect.id)) {
      errors.push(path + ': effect references unknown stamp "' + effect.id + '"')
    }
    if (
      (type === 'startQuest' || type === 'advanceStage' || type === 'setObjective' || type === 'completeQuest') &&
      isNonEmptyString(effect.questId) &&
      questIds !== null
    ) {
      if (!questIds.has(effect.questId)) {
        errors.push(path + ': effect references unknown quest "' + effect.questId + '"')
      } else if (
        type === 'setObjective' &&
        isNonEmptyString(effect.objectiveId) &&
        !objectiveIds.get(effect.questId)?.has(effect.objectiveId)
      ) {
        errors.push(path + ': effect references unknown objective "' + effect.questId + '/' + effect.objectiveId + '"')
      }
    }
  }

  const checkConditions = (value: unknown, path: string): void => {
    if (value === undefined) return
    errors.push(...validateConditions(value, path))
    if (Array.isArray(value)) value.forEach((entry, index) => checkConditionRefs(entry, path + '[' + index + ']'))
  }

  const checkEffects = (value: unknown, path: string): void => {
    if (value === undefined) return
    errors.push(...validateEffects(value, path))
    if (Array.isArray(value)) value.forEach((entry, index) => checkEffectRefs(entry, path + '[' + index + ']'))
  }

  const shopList = content.shops
  if (!Array.isArray(shopList)) {
    errors.push('shops: must be an array')
    return errors
  }

  const shopIds = new Set<string>()
  shopList.forEach((rawShop, shopIndex) => {
    const path = 'shops[' + shopIndex + ']'
    if (!isRecord(rawShop)) {
      errors.push(path + ': shop must be an object')
      return
    }
    for (const key of Object.keys(rawShop)) {
      if (!SHOP_FIELDS.has(key)) errors.push(path + ': unknown field "' + key + '" for shop')
    }
    if (!isNonEmptyString(rawShop.id)) errors.push(path + '.id: must be a non-empty string')
    else if (shopIds.has(rawShop.id)) errors.push(path + ': duplicate shop id "' + rawShop.id + '"')
    else shopIds.add(rawShop.id)
    if (!isNonEmptyString(rawShop.name)) errors.push(path + '.name: must be a non-empty string')
    if (rawShop.description !== undefined && typeof rawShop.description !== 'string') {
      errors.push(path + '.description: must be a string')
    }
    if (rawShop.disabledHint !== undefined && typeof rawShop.disabledHint !== 'string') {
      errors.push(path + '.disabledHint: must be a string')
    }
    if (rawShop.requireOpen !== undefined && typeof rawShop.requireOpen !== 'boolean') {
      errors.push(path + '.requireOpen: must be a boolean')
    }
    if (rawShop.maxPerTrade !== undefined && !isPositiveInt(rawShop.maxPerTrade)) {
      errors.push(path + '.maxPerTrade: must be an integer >= 1')
    }
    if (rawShop.currency !== undefined) {
      if (!isNonEmptyString(rawShop.currency)) errors.push(path + '.currency: must be a non-empty string')
      else if (currencyIds.size > 0 && !currencyIds.has(rawShop.currency)) {
        errors.push(path + '.currency: unknown currency "' + rawShop.currency + '"')
      }
    }
    checkConditions(rawShop.conditions, path + '.conditions')

    const offers = rawShop.offers
    if (!Array.isArray(offers) || offers.length === 0) {
      errors.push(path + '.offers: must be a non-empty array')
      return
    }
    const offerIds = new Set<string>()
    offers.forEach((rawOffer, offerIndex) => {
      const at = path + '.offers[' + offerIndex + ']'
      if (!isRecord(rawOffer)) {
        errors.push(at + ': offer must be an object')
        return
      }
      for (const key of Object.keys(rawOffer)) {
        if (!OFFER_FIELDS.has(key)) errors.push(at + ': unknown field "' + key + '" for offer')
      }
      if (!isNonEmptyString(rawOffer.id)) errors.push(at + '.id: must be a non-empty string')
      else if (offerIds.has(rawOffer.id)) errors.push(at + ': duplicate offer id "' + rawOffer.id + '" in shop')
      else offerIds.add(rawOffer.id)
      if (!isNonEmptyString(rawOffer.itemId)) errors.push(at + '.itemId: must be a non-empty string')
      else if (itemIds !== null && !itemIds.has(rawOffer.itemId)) {
        errors.push(at + '.itemId: unknown item "' + rawOffer.itemId + '"')
      }
      if (rawOffer.name !== undefined && typeof rawOffer.name !== 'string') errors.push(at + '.name: must be a string')
      if (rawOffer.description !== undefined && typeof rawOffer.description !== 'string') {
        errors.push(at + '.description: must be a string')
      }
      if (rawOffer.disabledHint !== undefined && typeof rawOffer.disabledHint !== 'string') {
        errors.push(at + '.disabledHint: must be a string')
      }

      const buyPrice = rawOffer.buyPrice
      const sellPrice = rawOffer.sellPrice
      if (buyPrice !== undefined && buyPrice !== null && !isNonNegativeInt(buyPrice)) {
        errors.push(at + '.buyPrice: must be an integer >= 0 or null')
      }
      if (sellPrice !== undefined && sellPrice !== null && !isNonNegativeInt(sellPrice)) {
        errors.push(at + '.sellPrice: must be an integer >= 0 or null')
      }
      if ((buyPrice === undefined || buyPrice === null) && (sellPrice === undefined || sellPrice === null)) {
        errors.push(at + ': offer must define buyPrice and/or sellPrice')
      }
      if (rawOffer.stock !== undefined && rawOffer.stock !== null && !isNonNegativeInt(rawOffer.stock)) {
        errors.push(at + '.stock: must be an integer >= 0 or null')
      }
      if (rawOffer.maxPerTrade !== undefined && !isPositiveInt(rawOffer.maxPerTrade)) {
        errors.push(at + '.maxPerTrade: must be an integer >= 1')
      }
      if (rawOffer.buyLimit !== undefined && rawOffer.buyLimit !== null && !isPositiveInt(rawOffer.buyLimit)) {
        errors.push(at + '.buyLimit: must be an integer >= 1 or null')
      }
      checkConditions(rawOffer.conditions, at + '.conditions')
      checkEffects(rawOffer.onBuy, at + '.onBuy')
      checkEffects(rawOffer.onSell, at + '.onSell')
    })
  })

  return errors
}

// ---------------------------------------------------------------------------
// ShopService
// ---------------------------------------------------------------------------

interface ShopIndex {
  def: ShopDef
  offers: Map<string, ShopOfferDef>
}

interface ShopGate {
  ok: boolean
  reason?: ShopReason
  hint?: string
}

export class ShopService {
  readonly runtime: ShopHost
  readonly wallet: WalletService
  readonly events: EventBus<ShopEvents>
  /** The validated ShopContent this service was built from. */
  readonly content: ShopContent

  private readonly index = new Map<string, ShopIndex>()
  private readonly items = new Map<string, ShopItemInfo>()

  constructor(runtime: ShopHost, content: ShopContent, options: ShopServiceOptions = {}) {
    this.runtime = runtime
    const context = options.context ?? runtime.content ?? {}
    const errors = validateShopContent(content, context)
    if (errors.length > 0) throw new ShopContentError(errors)

    this.content = content
    for (const shop of content.shops) {
      const offers = new Map<string, ShopOfferDef>()
      for (const offer of shop.offers) offers.set(offer.id, offer)
      this.index.set(shop.id, { def: shop, offers })
    }
    for (const item of context.items ?? []) this.items.set(item.id, item)

    this.wallet = new WalletService(runtime, {
      currencies: content.currencies,
      ...(options.defaultCurrency !== undefined ? { defaultCurrency: options.defaultCurrency } : {}),
    })
    this.events = options.events ?? new EventBus<ShopEvents>()
  }

  /** Reserved counter id used for the per-offer purchase count (stock + buyLimit bookkeeping). */
  static purchaseCounterId(shopId: string, offerId: string): string {
    return 'shop.bought.' + shopId + '.' + offerId
  }

  // --- definitions + simple reads --------------------------------------------

  listDefs(): ShopDef[] {
    return [...this.index.values()].map((entry) => entry.def)
  }

  getShop(shopId: string): ShopDef | undefined {
    return this.index.get(shopId)?.def
  }

  getOffer(shopId: string, offerId: string): ShopOfferDef | undefined {
    return this.index.get(shopId)?.offers.get(offerId)
  }

  balance(currency?: string): number {
    return this.wallet.balance(currency)
  }

  /** Units of itemId currently in the player's inventory. */
  owned(itemId: string): number {
    const raw = this.runtime.state.inventory[itemId]
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0
  }

  /** Units bought from this offer so far (persisted counter; survives save/load). */
  purchased(shopId: string, offerId: string): number {
    const raw = this.runtime.state.counters[ShopService.purchaseCounterId(shopId, offerId)]
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0
  }

  /** Remaining finite stock (null = unlimited or unknown offer). */
  stockLeft(shopId: string, offerId: string): number | null {
    const offer = this.index.get(shopId)?.offers.get(offerId)
    if (!offer) return null
    return this.stockOf(shopId, offer)
  }

  // --- gates -----------------------------------------------------------------

  private stockOf(shopId: string, offer: ShopOfferDef, purchased = this.purchased(shopId, offer.id)): number | null {
    if (offer.stock === undefined || offer.stock === null) return null
    return Math.max(0, offer.stock - purchased)
  }

  private shopGate(shop: ShopDef): ShopGate {
    if (shop.requireOpen === true && !this.runtime.state.shops.includes(shop.id)) {
      return { ok: false, reason: 'shop-locked', hint: shop.disabledHint ?? '商店暂未开放' }
    }
    if (!this.runtime.conditionsMet(shop.conditions)) {
      return { ok: false, reason: 'shop-locked', hint: shop.disabledHint ?? '商店暂未开放' }
    }
    return { ok: true }
  }

  // --- checks ---------------------------------------------------------------

  /** Check a prospective trade without mutating anything. Never throws on domain failures. */
  check(action: ShopSide, shopId: string, offerId: string, qty = 1): TradeCheck {
    return this.evaluate(action, shopId, offerId, qty)
  }

  checkBuy(shopId: string, offerId: string, qty = 1): TradeCheck {
    return this.evaluate('buy', shopId, offerId, qty)
  }

  checkSell(shopId: string, offerId: string, qty = 1): TradeCheck {
    return this.evaluate('sell', shopId, offerId, qty)
  }

  private evaluate(action: ShopSide, shopId: string, offerId: string, qty: number): TradeCheck {
    const shop = this.index.get(shopId)?.def
    const currency = shop?.currency ?? this.wallet.defaultCurrency
    const balance = this.wallet.balance(currency)
    const base: TradeCheck = {
      ok: false,
      action,
      shopId,
      offerId,
      qty,
      unitPrice: null,
      total: null,
      currency,
      balance,
      maxQty: null,
    }
    if (!shop) return { ...base, reason: 'unknown-shop', hint: '未知商店', maxQty: 0 }
    const offer = this.index.get(shopId)?.offers.get(offerId)
    if (!offer) return { ...base, reason: 'unknown-offer', hint: '未知商品', maxQty: 0 }
    const itemId = offer.itemId
    const unitPrice = priceValue(action === 'buy' ? offer.buyPrice : offer.sellPrice)

    const gate = this.shopGate(shop)
    if (!gate.ok) return { ...base, itemId, unitPrice, reason: gate.reason, hint: gate.hint, maxQty: 0 }
    if (!this.runtime.conditionsMet(offer.conditions)) {
      return { ...base, itemId, unitPrice, reason: 'offer-locked', hint: offer.disabledHint ?? '此商品暂不可交易', maxQty: 0 }
    }
    if (unitPrice === null) {
      return action === 'buy'
        ? { ...base, itemId, reason: 'not-for-sale', hint: '此商品暂不出售', maxQty: 0 }
        : { ...base, itemId, reason: 'not-buying', hint: '此处不收此物', maxQty: 0 }
    }

    const perTrade = offer.maxPerTrade ?? shop.maxPerTrade ?? null
    const purchased = this.purchased(shopId, offerId)
    const stock = this.stockOf(shopId, offer, purchased)
    const buyLimit = offer.buyLimit ?? null
    const buyLimitLeft = action === 'buy' && buyLimit !== null ? Math.max(0, buyLimit - purchased) : null
    const owned = this.owned(itemId)
    const total = safeTotal(unitPrice, qty)

    const caps: number[] = []
    if (perTrade !== null) caps.push(perTrade)
    if (action === 'buy') {
      if (stock !== null) caps.push(stock)
      if (buyLimitLeft !== null) caps.push(buyLimitLeft)
      if (unitPrice > 0) caps.push(Math.floor(balance / unitPrice))
    } else {
      caps.push(owned)
    }
    const maxQty = caps.length === 0 ? null : Math.min(...caps)
    const check: TradeCheck = { ...base, itemId, unitPrice, total, maxQty }

    if (total === null) return { ...check, reason: 'bad-quantity', hint: '数量必须是正整数' }
    if (perTrade !== null && qty > perTrade) {
      return { ...check, reason: 'per-trade-limit', hint: '单次最多 ' + perTrade + ' 件' }
    }
    if (action === 'buy') {
      if (stock !== null && qty > stock) {
        return stock === 0
          ? { ...check, reason: 'sold-out', hint: '已售罄' }
          : { ...check, reason: 'insufficient-stock', hint: '库存不足，仅剩 ' + stock + ' 件' }
      }
      if (buyLimitLeft !== null && qty > buyLimitLeft) {
        return { ...check, reason: 'buy-limit', hint: '限购 ' + buyLimit + ' 件，已购 ' + purchased + ' 件' }
      }
      if (total > balance) {
        return {
          ...check,
          reason: 'insufficient-funds',
          hint: '余额不足，还差 ' + (total - balance) + ' ' + this.wallet.currencyLabel(currency),
        }
      }
    } else if (qty > owned) {
      return { ...check, reason: 'insufficient-items', hint: '持有不足（需要 ' + qty + '，只有 ' + owned + '）' }
    }
    return { ...check, ok: true }
  }

  // --- commands --------------------------------------------------------------

  /** Buy qty units of an offer. All-or-nothing via GameplayRuntime.applyEffects. */
  buy(shopId: string, offerId: string, qty = 1): TradeResult {
    const check = this.evaluate('buy', shopId, offerId, qty)
    if (!check.ok) return this.deny(check)
    const offer = this.index.get(shopId)?.offers.get(offerId) as ShopOfferDef
    const total = check.total as number
    const effects: Effect[] = []
    if (total > 0) effects.push(walletEffect(-total, check.currency))
    effects.push({ type: 'giveItem', id: offer.itemId, count: qty })
    effects.push({ type: 'addCounter', id: ShopService.purchaseCounterId(shopId, offerId), count: qty })
    for (const effect of offer.onBuy ?? []) effects.push(effect)
    return this.commit('buy', check, effects)
  }

  /** Sell qty units of an offer back to the shop. All-or-nothing via GameplayRuntime.applyEffects. */
  sell(shopId: string, offerId: string, qty = 1): TradeResult {
    const check = this.evaluate('sell', shopId, offerId, qty)
    if (!check.ok) return this.deny(check)
    const offer = this.index.get(shopId)?.offers.get(offerId) as ShopOfferDef
    const total = check.total as number
    const effects: Effect[] = [{ type: 'takeItem', id: offer.itemId, count: qty }]
    if (total > 0) effects.push(walletEffect(total, check.currency))
    for (const effect of offer.onSell ?? []) effects.push(effect)
    return this.commit('sell', check, effects)
  }

  private commit(action: ShopSide, check: TradeCheck, effects: Effect[]): TradeResult {
    const itemId = check.itemId as string
    const unitPrice = check.unitPrice as number
    const total = check.total as number
    const report = this.applyEffects(effects, 'shop:' + action + ':' + check.shopId + ':' + check.offerId + ':' + check.qty)
    if (!report.ok) {
      this.events.emit('shop.denied', {
        action,
        shopId: check.shopId,
        offerId: check.offerId,
        qty: check.qty,
        reason: 'effect-failed',
      })
      return {
        ok: false,
        action,
        shopId: check.shopId,
        offerId: check.offerId,
        qty: check.qty,
        itemId,
        unitPrice,
        total,
        currency: check.currency,
        balance: this.wallet.balance(check.currency),
        owned: this.owned(itemId),
        stock: this.stockLeft(check.shopId, check.offerId),
        reason: 'effect-failed',
        hint: report.error ?? '交易未能完成',
        ...(report.error !== undefined ? { error: report.error } : {}),
        report,
      }
    }
    const balance = this.wallet.balance(check.currency)
    const owned = this.owned(itemId)
    const stock = this.stockLeft(check.shopId, check.offerId)
    const payload: ShopTradeEvent = {
      shopId: check.shopId,
      offerId: check.offerId,
      itemId,
      qty: check.qty,
      unitPrice,
      total,
      currency: check.currency,
      balance,
      owned,
      stock,
    }
    this.events.emit(action === 'buy' ? 'shop.buy' : 'shop.sell', payload)
    return {
      ok: true,
      action,
      shopId: check.shopId,
      offerId: check.offerId,
      qty: check.qty,
      itemId,
      unitPrice,
      total,
      currency: check.currency,
      balance,
      owned,
      stock,
      report,
    }
  }

  private deny(check: TradeCheck): TradeResult {
    const reason = check.reason ?? 'unknown-offer'
    this.events.emit('shop.denied', {
      action: check.action,
      shopId: check.shopId,
      offerId: check.offerId,
      qty: check.qty,
      reason,
    })
    const result: TradeResult = {
      ok: false,
      action: check.action,
      shopId: check.shopId,
      offerId: check.offerId,
      qty: check.qty,
      currency: check.currency,
      balance: check.balance,
      ...(check.itemId !== undefined ? { itemId: check.itemId } : {}),
      ...(check.unitPrice !== null ? { unitPrice: check.unitPrice } : {}),
      ...(check.total !== null ? { total: check.total } : {}),
      reason,
      ...(check.hint !== undefined ? { hint: check.hint } : {}),
    }
    if (check.itemId !== undefined) {
      result.owned = this.owned(check.itemId)
      result.stock = this.stockLeft(check.shopId, check.offerId)
    }
    return result
  }

  private applyEffects(effects: readonly Effect[], source: string): EffectReport {
    try {
      return this.runtime.applyEffects(effects, source)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error), applied: [], questChanges: [] }
    }
  }

  // --- views -----------------------------------------------------------------

  /** UI model for one shop; null for an unknown id. Pure read - evaluates conditions but never mutates. */
  shopView(shopId: string): ShopView | null {
    const entry = this.index.get(shopId)
    if (!entry) return null
    const shop = entry.def
    const gate = this.shopGate(shop)
    return {
      id: shop.id,
      name: shop.name,
      ...(shop.description !== undefined ? { description: shop.description } : {}),
      currency: shop.currency ?? this.wallet.defaultCurrency,
      open: gate.ok,
      ...(gate.reason !== undefined ? { reason: gate.reason } : {}),
      ...(gate.hint !== undefined ? { hint: gate.hint } : {}),
      offers: shop.offers.map((offer) => this.offerView(shop, offer)),
    }
  }

  /** Every shop view in declaration order. */
  shopViews(): ShopView[] {
    return this.listDefs().map((shop) => this.shopView(shop.id) as ShopView)
  }

  private offerView(shop: ShopDef, offer: ShopOfferDef): ShopOfferView {
    const buy = this.evaluate('buy', shop.id, offer.id, 1)
    const sell = this.evaluate('sell', shop.id, offer.id, 1)
    const item = this.items.get(offer.itemId)
    const description = offer.description ?? item?.description
    return {
      shopId: shop.id,
      id: offer.id,
      itemId: offer.itemId,
      name: offer.name ?? item?.name ?? offer.itemId,
      ...(description !== undefined ? { description } : {}),
      buyPrice: buy.unitPrice,
      sellPrice: sell.unitPrice,
      stock: this.stockLeft(shop.id, offer.id),
      initialStock: offer.stock ?? null,
      purchased: this.purchased(shop.id, offer.id),
      buyLimit: offer.buyLimit ?? null,
      owned: this.owned(offer.itemId),
      maxPerTrade: offer.maxPerTrade ?? shop.maxPerTrade ?? null,
      canBuy: buy.ok,
      ...(buy.reason !== undefined ? { buyReason: buy.reason } : {}),
      ...(buy.hint !== undefined ? { buyHint: buy.hint } : {}),
      canSell: sell.ok,
      ...(sell.reason !== undefined ? { sellReason: sell.reason } : {}),
      ...(sell.hint !== undefined ? { sellHint: sell.hint } : {}),
      maxBuy: buy.maxQty,
      maxSell: sell.maxQty,
    }
  }
}