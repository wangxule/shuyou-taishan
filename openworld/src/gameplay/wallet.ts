/**
 * Wallet / currency core for the C-stage shop (task-64).
 *
 * Persistence contract (no GameplayState schema change):
 *   one integer counter per currency under the reserved prefix "wallet."
 *   e.g. GameplayState.counters["wallet.coin"] = 12.
 *
 * GameplayState.counters is already part of the full gameplay snapshot that
 * the C slice stores in SaveStateV1.gameplay (src/core/saveService.ts), so
 * balances survive save/load with zero plumbing. Content counters must not
 * use the "wallet." prefix.
 *
 * All balance changes are plain `addCounter` Effect objects, so they run
 * inside GameplayRuntime.applyEffects' transaction (atomic rollback + normal
 * `counter.changed` events). WalletService is a read view + effect builder:
 * construct it with a GameplayRuntime (a WalletHost) to get atomic
 * credit()/debit() convenience calls, or with a GameplayState for pure reads.
 */

import type { Effect, EffectReport } from './conditions.ts'
import type { GameplayState } from './state.ts'

/** Reserved GameplayState.counters namespace for wallet balances. */
export const WALLET_COUNTER_PREFIX = 'wallet.'

/** Currency used when a caller/shop does not name one. */
export const DEFAULT_CURRENCY = 'coin'

export interface CurrencyDef {
  id: string
  name?: string
  /** Short display unit, e.g. "文". Optional; UI falls back to name, then id. */
  symbol?: string
  description?: string
}

/** The structural subset of GameplayRuntime that WalletService needs. */
export interface WalletHost {
  readonly state: GameplayState
  applyEffects(effects: readonly Effect[], source?: string): EffectReport
}

export interface WalletOptions {
  currencies?: readonly CurrencyDef[]
  /** Default currency; defaults to the first declared currency, else "coin". */
  defaultCurrency?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWalletHost(source: WalletHost | GameplayState): source is WalletHost {
  return (
    isRecord(source) &&
    isRecord((source as { state?: unknown }).state) &&
    typeof (source as { applyEffects?: unknown }).applyEffects === 'function'
  )
}

function failedReport(error: string): EffectReport {
  return { ok: false, error, applied: [], questChanges: [] }
}

// ---------------------------------------------------------------------------
// Counter naming + pure read helpers
// ---------------------------------------------------------------------------

/** Validate a currency id and return its reserved counter id ("wallet.<id>"). */
export function walletCounterId(currency: string = DEFAULT_CURRENCY): string {
  if (typeof currency !== 'string' || currency.length === 0) {
    throw new RangeError('wallet currency must be a non-empty string')
  }
  return WALLET_COUNTER_PREFIX + currency
}

/** True for counters that belong to the wallet namespace (non-empty currency). */
export function isWalletCounterId(counterId: string): boolean {
  return (
    typeof counterId === 'string' &&
    counterId.startsWith(WALLET_COUNTER_PREFIX) &&
    counterId.length > WALLET_COUNTER_PREFIX.length
  )
}

/** "wallet.coin" -> "coin"; null when the counter is not a wallet counter. */
export function walletCurrencyOfCounter(counterId: string): string | null {
  if (!isWalletCounterId(counterId)) return null
  return counterId.slice(WALLET_COUNTER_PREFIX.length)
}

/** Current balance. Missing, non-finite or negative counters read as 0. */
export function walletBalance(state: GameplayState, currency: string = DEFAULT_CURRENCY): number {
  const raw = state.counters[walletCounterId(currency)]
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0
  return Math.trunc(raw)
}

/** Every wallet-namespace counter as { currency: balance }. Non-finite entries are skipped. */
export function walletBalances(state: GameplayState): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [counterId, raw] of Object.entries(state.counters)) {
    const currency = walletCurrencyOfCounter(counterId)
    if (currency === null) continue
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
    out[currency] = raw <= 0 ? 0 : Math.trunc(raw)
  }
  return out
}

/**
 * Build the addCounter effect for a balance change: positive delta credits,
 * negative delta debits. Feeding this to runtime.applyEffects keeps the
 * change transactional and emits the normal counter.changed event.
 */
export function walletEffect(delta: number, currency: string = DEFAULT_CURRENCY): Effect {
  if (typeof delta !== 'number' || !Number.isInteger(delta)) {
    throw new RangeError('wallet effect delta must be an integer')
  }
  return { type: 'addCounter', id: walletCounterId(currency), count: delta }
}

// ---------------------------------------------------------------------------
// Currency definition validation
// ---------------------------------------------------------------------------

const CURRENCY_FIELDS = new Set(['id', 'name', 'symbol', 'description'])

/** Validate an optional CurrencyDef[] table. Empty/undefined means "no declared currencies". */
export function validateCurrencies(currencies: unknown, path = 'currencies'): string[] {
  if (currencies === undefined || currencies === null) return []
  if (!Array.isArray(currencies)) return [path + ': currencies must be an array']
  const errors: string[] = []
  const seen = new Set<string>()
  currencies.forEach((raw, index) => {
    const at = path + '[' + index + ']'
    if (!isRecord(raw)) {
      errors.push(at + ': currency must be an object')
      return
    }
    for (const key of Object.keys(raw)) {
      if (!CURRENCY_FIELDS.has(key)) errors.push(at + ': unknown field "' + key + '" for currency')
    }
    const id = raw.id
    if (typeof id !== 'string' || id.length === 0) {
      errors.push(at + '.id: must be a non-empty string')
    } else if (seen.has(id)) {
      errors.push(at + ': duplicate currency id "' + id + '"')
    } else {
      seen.add(id)
    }
    for (const field of ['name', 'symbol', 'description'] as const) {
      if (raw[field] !== undefined && typeof raw[field] !== 'string') {
        errors.push(at + '.' + field + ': must be a string')
      }
    }
  })
  return errors
}

// ---------------------------------------------------------------------------
// WalletService
// ---------------------------------------------------------------------------

export class WalletService {
  readonly state: GameplayState
  readonly defaultCurrency: string
  readonly currencies: readonly CurrencyDef[]
  private readonly host: WalletHost | undefined

  constructor(source: WalletHost | GameplayState, options: WalletOptions = {}) {
    if (isWalletHost(source)) {
      this.host = source
      this.state = source.state
    } else {
      this.host = undefined
      this.state = source
    }

    const currencies = options.currencies ?? []
    const errors = validateCurrencies(currencies)
    if (errors.length > 0) throw new RangeError('WalletService: ' + errors.join('; '))
    this.currencies = [...currencies]

    const fallback = this.currencies.length > 0 ? this.currencies[0].id : DEFAULT_CURRENCY
    const defaultCurrency = options.defaultCurrency ?? fallback
    if (this.currencies.length > 0 && !this.currencies.some((c) => c.id === defaultCurrency)) {
      throw new RangeError('WalletService: defaultCurrency "' + defaultCurrency + '" is not a declared currency')
    }
    // Also validates the id (non-empty string).
    walletCounterId(defaultCurrency)
    this.defaultCurrency = defaultCurrency
  }

  /** True when this instance was built with a host and can credit()/debit() transactionally. */
  get canMutate(): boolean {
    return this.host !== undefined
  }

  currencyDef(id: string = this.defaultCurrency): CurrencyDef | undefined {
    return this.currencies.find((c) => c.id === id)
  }

  /** Display unit: currency symbol, then name, then the raw id. */
  currencyLabel(id: string = this.defaultCurrency): string {
    const def = this.currencyDef(id)
    return def?.symbol ?? def?.name ?? id
  }

  balance(currency: string = this.defaultCurrency): number {
    return walletBalance(this.state, currency)
  }

  canAfford(amount: number, currency: string = this.defaultCurrency): boolean {
    return typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 && this.balance(currency) >= amount
  }

  /** Declared currencies (in declaration order) plus any discovered wallet counters. */
  snapshot(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const def of this.currencies) out[def.id] = this.balance(def.id)
    for (const [id, value] of Object.entries(walletBalances(this.state))) {
      if (!(id in out)) out[id] = value
    }
    return out
  }

  // --- effect builders ------------------------------------------------------

  /** Effect list that adds a positive integer amount of a currency. */
  creditEffects(amount: number, currency: string = this.defaultCurrency): Effect[] {
    assertAmount(amount, 'credit amount')
    return [walletEffect(amount, currency)]
  }

  /** Effect list that removes a positive integer amount of a currency. */
  debitEffects(amount: number, currency: string = this.defaultCurrency): Effect[] {
    assertAmount(amount, 'debit amount')
    return [walletEffect(-amount, currency)]
  }

  // --- atomic convenience mutations (require a host) -------------------------

  /** Add funds inside runtime.applyEffects. Returns the runtime's EffectReport. */
  credit(amount: number, currency: string = this.defaultCurrency, source = 'wallet:credit'): EffectReport {
    const host = this.requireHost('credit')
    return host.applyEffects(this.creditEffects(amount, currency), source)
  }

  /** Remove funds inside runtime.applyEffects. Insufficient balance is a normal ok:false result. */
  debit(amount: number, currency: string = this.defaultCurrency, source = 'wallet:debit'): EffectReport {
    const host = this.requireHost('debit')
    assertAmount(amount, 'debit amount')
    if (!this.canAfford(amount, currency)) {
      return failedReport(
        'wallet: insufficient ' + currency + ' (balance ' + this.balance(currency) + ', need ' + amount + ')',
      )
    }
    return host.applyEffects(this.debitEffects(amount, currency), source)
  }

  private requireHost(method: string): WalletHost {
    if (!this.host) {
      throw new Error(
        'WalletService.' + method + '() needs a host: construct WalletService with a GameplayRuntime (or use ' + method + 'Effects() with state-only wallets)',
      )
    }
    return this.host
  }
}

function assertAmount(amount: number, label: string): void {
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) {
    throw new RangeError('wallet ' + label + ' must be an integer >= 1')
  }
}
