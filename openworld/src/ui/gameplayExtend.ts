/**
 * C stage extension content (task-65) — composition helper.
 *
 * The task-62 slice content (world-src/gameplay/c-street-slice.content.json) is left
 * byte-identical. Everything that task-65 adds (timeWeather-aware shop gates, shop
 * interactions, wallet initial counters, one small collect quest) lives in
 * world-src/gameplay/c-slice-extend.json and is merged here at app init.
 *
 * No content ids are hardcoded in this module: it only concatenates named arrays.
 */

import type { GameplayContent } from '../gameplay/index.ts'
import type { ShopContent } from '../gameplay/shop.ts'

/** Shape of world-src/gameplay/c-slice-extend.json (design-level test content). */
export interface GameplayExtendFile {
  /** Initial wallet balances applied once per save (marker counter guards re-seeding). */
  walletInitial?: Readonly<Record<string, number>>
  /** Additions to the task-62 GameplayContent arrays. */
  gameplay?: Partial<GameplayContent>
  /** Independent ShopContent table (currencies + shops). */
  shops?: ShopContent
  $comment?: string
}

function both<T>(a: readonly T[] | undefined, b: readonly T[] | undefined): T[] {
  return [...(a ?? []), ...(b ?? [])]
}

/** Concatenate every content array (base first, so index-0 quest assumptions hold). */
export function mergeGameplayContent(base: GameplayContent, ext: Partial<GameplayContent> | undefined): GameplayContent {
  if (!ext) return base
  return {
    ...base,
    items: both(base.items, ext.items),
    stamps: both(base.stamps, ext.stamps),
    codex: both(base.codex, ext.codex),
    quests: both(base.quests, ext.quests),
    dialogues: both(base.dialogues, ext.dialogues),
    interactions: both(base.interactions, ext.interactions),
    regions: both(base.regions, ext.regions),
  }
}
