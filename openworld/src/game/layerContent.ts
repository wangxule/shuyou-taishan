/**
 * W42 (layer-completion follow-up) — runtime consumer for the loaded six-layer cell documents.
 *
 * W39 shipped the 80-cell gameplay/audio/hlod layer data and loaders, but the loaded gameplay doc
 * was only counted. This module turns those loaded documents into runtime state used by the app:
 *   - gameplay: the loaded cell-gameplay-v1 documents are the authority for which route interaction
 *     prompts are visible (GameplayController promptFilter → hasNode('int:' + id)); a prompt is
 *     therefore only surfaced after its cell's gameplay layer has actually been loaded.
 *   - audio: the loaded cell-audio-v1 document supplies the current music movement to
 *     AudioExperience.update({ layerPlan }) (getSection consumes it; musicSectionFor stays fallback).
 *   - hlod: the loaded cell-hlod-v1 cells are exposed so the app can use the massing GLB as the
 *     visual fallback for a cell whose visual layer is not ready (see app.tickLayerContent).
 *
 * Fed by onW39LayerEvent() from src/world/streamerLoaders.ts (WorldStreamer layer.ready/dispose).
 * Pure data + state (no DOM / no Babylon) so it is unit-testable in Node.
 */

export type LayerNodeCategory = 'see' | 'hear' | 'do' | 'keep'

export interface LayerGameplayNode {
  id: string
  category: LayerNodeCategory
  kind: string
  label: string
  s: number
  radiusM?: number
  contentRef?: { file?: string; collection?: string; id?: string } | null
  [key: string]: unknown
}

export interface LayerGameplayDoc {
  schemaVersion: string
  cellId: string
  routeId: string
  s: [number, number]
  nodes: LayerGameplayNode[]
  [key: string]: unknown
}

export interface LayerAudioDoc {
  schemaVersion: string
  cellId: string
  routeId: string
  s: [number, number]
  music?: { sectionId?: string; title?: string; track?: { id?: string; url?: string } }
  ambience?: { active?: string[]; mix?: Record<string, number> }
  guide?: { stations?: Array<{ id?: string }>; pois?: Array<{ id?: string }>; poems?: Array<{ id?: string }> }
  [key: string]: unknown
}

export interface LayerHlodInfo {
  triangles: number
  ribbonTriangles?: number
  landmarkTriangles?: number
  records?: number
  bytes?: number
  meshes?: number
  attractionIds?: string[]
}

export interface LayerAudioPlan {
  cellId: string
  sectionId: string
  sectionTitle: string | null
  activeAmbience: string[]
  guideStations: string[]
  guidePois: string[]
}

export interface LayerContentSnapshot {
  routeId: string | null
  loadedGameplayCells: string[]
  loadedAudioCells: string[]
  loadedHlodCells: string[]
  nodesLoaded: number
  byCategory: { see: number; hear: number; do: number; keep: number }
  audioDocCount: number
  hlod: Array<{ cellId: string; triangles: number; bytes: number }>
  audioPlan: LayerAudioPlan | null
  layerEvents: number
  gameplayIngests: number
  audioIngests: number
  hlodIngests: number
  dropped: number
}

const EMPTY_SNAPSHOT_BASE = { routeId: null as string | null, loadedGameplayCells: [] as string[], loadedAudioCells: [] as string[], loadedHlodCells: [] as string[], nodesLoaded: 0, byCategory: { see: 0, hear: 0, do: 0, keep: 0 }, audioDocCount: 0, hlod: [] as Array<{ cellId: string; triangles: number; bytes: number }>, audioPlan: null as LayerAudioPlan | null, layerEvents: 0, gameplayIngests: 0, audioIngests: 0, hlodIngests: 0, dropped: 0 }

function inRange(s: number, range: unknown): boolean {
  return Array.isArray(range) && range.length === 2 && s >= Number(range[0]) && s <= Number(range[1])
}

export class LayerContentConsumer {
  routeId: string | null = null
  private gameplay = new Map<string, LayerGameplayDoc>()
  private audio = new Map<string, LayerAudioDoc>()
  private hlod = new Map<string, LayerHlodInfo>()
  private nodeIds = new Set<string>()
  private layerEvents = 0
  private gameplayIngests = 0
  private audioIngests = 0
  private hlodIngests = 0
  private dropped = 0

  setRoute(routeId: string | null): void { this.routeId = routeId }

  /** Gameplay layer doc loaded by WorldStreamer. Returns false for an unusable doc. */
  ingestGameplay(cellId: string, doc: unknown): boolean {
    this.layerEvents++
    if (!doc || typeof doc !== 'object') return false
    const d = doc as LayerGameplayDoc
    if (d.schemaVersion !== 'cell-gameplay-v1' || d.cellId !== cellId || !Array.isArray(d.nodes)) return false
    this.gameplay.set(cellId, d)
    this.gameplayIngests++
    for (const n of d.nodes) if (n && typeof n.id === 'string') this.nodeIds.add(n.id)
    return true
  }

  ingestAudio(cellId: string, doc: unknown): boolean {
    this.layerEvents++
    if (!doc || typeof doc !== 'object') return false
    const d = doc as LayerAudioDoc
    if (d.schemaVersion !== 'cell-audio-v1' || d.cellId !== cellId) return false
    this.audio.set(cellId, d)
    this.audioIngests++
    return true
  }

  ingestHlod(cellId: string, info: LayerHlodInfo | null | undefined): boolean {
    this.layerEvents++
    if (!info || !Number.isFinite(info.triangles)) return false
    this.hlod.set(cellId, info)
    this.hlodIngests++
    return true
  }

  /** Layer/eviction disposal: drop the loaded document (node ids are recomputed from the rest).
   *  Pass `layer` to drop only that layer's document (gameplay/audio/hlod are evicted independently). */
  drop(cellId: string, layer?: 'gameplay' | 'audio' | 'hlod'): void {
    this.dropped++
    let hadG = false
    if (!layer || layer === 'gameplay') hadG = this.gameplay.delete(cellId)
    if (!layer || layer === 'audio') this.audio.delete(cellId)
    if (!layer || layer === 'hlod') this.hlod.delete(cellId)
    if (hadG) {
      this.nodeIds = new Set<string>()
      for (const d of this.gameplay.values()) for (const n of d.nodes ?? []) if (n && typeof n.id === 'string') this.nodeIds.add(n.id)
    }
  }

  /** True when the loaded gameplay layer for some cell contains this node id. */
  hasNode(nodeId: string): boolean { return this.nodeIds.has(nodeId) }

  /** Gameplay layer node count loaded so far (sum across loaded cells). */
  get nodesLoaded(): number { let n = 0; for (const d of this.gameplay.values()) n += d.nodes.length; return n }

  /** True once any gameplay layer document has been consumed (used as gating health check). */
  get hasGameplay(): boolean { return this.gameplay.size > 0 }

  loadedGameplayCells(): string[] { return [...this.gameplay.keys()] }
  loadedAudioCells(): string[] { return [...this.audio.keys()] }
  loadedHlodCells(): string[] { return [...this.hlod.keys()] }
  hlodInfo(cellId: string): LayerHlodInfo | undefined { return this.hlod.get(cellId) }

  /** The loaded audio plan whose cell s-range contains s (null until that cell's audio layer is loaded;
   *  the caller then falls back to musicSectionFor(routeId, s)). */
  audioPlanForS(s: number): LayerAudioPlan | null {
    let pick: LayerAudioDoc | null = null
    for (const d of this.audio.values()) if (inRange(s, d.s)) { pick = d; break }
    if (!pick) return null
    const sectionId = pick.music?.sectionId
    if (!sectionId) return null
    return {
      cellId: pick.cellId, sectionId, sectionTitle: pick.music?.title ?? null,
      activeAmbience: Array.isArray(pick.ambience?.active) ? [...pick.ambience!.active!] : [],
      guideStations: (pick.guide?.stations ?? []).map((x) => String(x.id ?? '')).filter(Boolean),
      guidePois: (pick.guide?.pois ?? []).map((x) => String(x.id ?? '')).filter(Boolean),
    }
  }

  snapshot(s?: number): LayerContentSnapshot {
    const byCategory = { see: 0, hear: 0, do: 0, keep: 0 }
    for (const d of this.gameplay.values()) for (const n of d.nodes ?? []) if (n && n.category in byCategory) byCategory[n.category]++
    return {
      routeId: this.routeId,
      loadedGameplayCells: [...this.gameplay.keys()],
      loadedAudioCells: [...this.audio.keys()],
      loadedHlodCells: [...this.hlod.keys()],
      nodesLoaded: this.nodesLoaded,
      byCategory,
      audioDocCount: this.audio.size,
      hlod: [...this.hlod.entries()].map(([cellId, h]) => ({ cellId, triangles: h.triangles, bytes: h.bytes ?? 0 })),
      audioPlan: typeof s === 'number' ? this.audioPlanForS(s) : null,
      layerEvents: this.layerEvents,
      gameplayIngests: this.gameplayIngests,
      audioIngests: this.audioIngests,
      hlodIngests: this.hlodIngests,
      dropped: this.dropped,
    }
  }

  reset(): void {
    this.gameplay.clear(); this.audio.clear(); this.hlod.clear(); this.nodeIds.clear()
    this.layerEvents = 0; this.gameplayIngests = 0; this.audioIngests = 0; this.hlodIngests = 0; this.dropped = 0
  }
}

export function emptyLayerContentSnapshot(): LayerContentSnapshot { return { ...EMPTY_SNAPSHOT_BASE } }
