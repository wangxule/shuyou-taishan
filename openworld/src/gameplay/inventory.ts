/**
 * Inventory / stamps / codex / talked / shop-unlock state helpers.
 *
 * The service is a thin, synchronous layer over GameplayState so it can be used
 * standalone (unit tests, tools) or via GameplayRuntime (event-buffered). All
 * mutations are idempotent where the domain is set-like (stamps, codex, talked,
 * shops) and count-based where it is numeric (items). Counts are always
 * non-negative integers; invalid programmer calls throw RangeError.
 */

import type { GameplayState } from './state.ts'
import type { GameplayEmit } from './events.ts'

export interface ItemDef {
  id: string
  name: string
  description?: string
  /** Free-form content category, e.g. consumable | quest | souvenir. */
  category?: string
  /** Optional shop price in the project's currency unit (shop system is a later task). */
  price?: number
  /** Optional display-only stack cap. The C core does not enforce stack limits. */
  stackLimit?: number
}

export interface StampDef {
  id: string
  name: string
  description?: string
  stationId?: string
  /** Route arc-length of the station; informational for map/UI. */
  s?: number
  /** Optional codex entry unlocked together with the stamp (data authors list an unlockCodex effect when wanted). */
  codexId?: string
}

export interface CodexEntryDef {
  id: string
  name: string
  description?: string
  category?: string
}

export interface InventorySnapshot {
  inventory: Record<string, number>
  stamps: string[]
  codex: string[]
  talked: string[]
  shops: string[]
}

function assertCount(count: number): void {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('inventory count must be an integer >= 1')
}

export class InventoryService {
  private readonly state: GameplayState
  private readonly emit: GameplayEmit

  constructor(state: GameplayState, emit: GameplayEmit = () => {}) {
    this.state = state
    this.emit = emit
  }

  /** Current count of an item (0 when the key is absent). */
  count(id: string): number {
    return this.state.inventory[id] ?? 0
  }

  has(id: string, min = 1): boolean {
    return this.count(id) >= min
  }

  /**
   * Add count items. Returns the new total. Emits item.changed. This low-level
   * method does NOT trigger collect objectives; use GameplayRuntime.applyEffects
   * with giveItem (or runtime.addItem) when quest progress matters.
   */
  add(id: string, count = 1): number {
    if (typeof id !== 'string' || id.length === 0) throw new RangeError('inventory item id must be a non-empty string')
    assertCount(count)
    const total = this.count(id) + count
    this.state.inventory[id] = total
    this.emit('item.changed', { id, count: total, delta: count })
    return total
  }

  /** Remove count items. Returns false and changes nothing when there are not enough. */
  remove(id: string, count = 1): boolean {
    assertCount(count)
    const before = this.count(id)
    if (before < count) return false
    const after = before - count
    if (after === 0) delete this.state.inventory[id]
    else this.state.inventory[id] = after
    this.emit('item.changed', { id, count: after, delta: -count })
    return true
  }

  /** Non-zero item counts, in insertion order. */
  entries(): Array<{ id: string; count: number }> {
    return Object.entries(this.state.inventory)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => ({ id, count }))
  }

  // --- set-like collections -------------------------------------------------

  addStamp(id: string): boolean {
    if (this.state.stamps.includes(id)) return false
    this.state.stamps.push(id)
    this.emit('stamp.collected', { id })
    return true
  }

  hasStamp(id: string): boolean {
    return this.state.stamps.includes(id)
  }

  unlockCodex(id: string): boolean {
    if (this.state.codex.includes(id)) return false
    this.state.codex.push(id)
    this.emit('codex.unlocked', { id })
    return true
  }

  hasCodex(id: string): boolean {
    return this.state.codex.includes(id)
  }

  markTalked(id: string): boolean {
    if (this.state.talked.includes(id)) return false
    this.state.talked.push(id)
    this.emit('talked', { id })
    return true
  }

  hasTalked(id: string): boolean {
    return this.state.talked.includes(id)
  }

  openShop(id: string): boolean {
    if (this.state.shops.includes(id)) return false
    this.state.shops.push(id)
    this.emit('shop.opened', { id })
    return true
  }

  hasShop(id: string): boolean {
    return this.state.shops.includes(id)
  }

  snapshot(): InventorySnapshot {
    return {
      inventory: { ...this.state.inventory },
      stamps: [...this.state.stamps],
      codex: [...this.state.codex],
      talked: [...this.state.talked],
      shops: [...this.state.shops],
    }
  }
}