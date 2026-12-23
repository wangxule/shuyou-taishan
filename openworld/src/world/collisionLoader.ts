/**
 * B2 collision loader — fetch + top-level binding for `collider-proxy-v1` cells.
 *
 * Transitional design (adoption plan §5.2 / §6): the *data format* is the dispatch:
 *   layer.format === 'collider-proxy-v1'  -> this loader (v1, fail closed)
 *   layer.format ∈ legacy formats         -> the legacy builders left in
 *                                            streetWorld / stairsWorld (removed at cutover)
 *   anything else                          -> collision_format_unsupported
 *
 * There is NO runtime fallback from a declared v1 layer to legacy / guide / GLB data:
 * any failure throws CollisionDocumentError and the cell stays gated (cell.failed).
 */

import type { Scene } from '@babylonjs/core/scene.js'
import { COLLIDER_PROXY_SCHEMA_VERSION } from './colliderProxy.ts'
import type { ColliderProxyDocument } from './colliderProxy.ts'
import type { WorldCell, WorldLayer, WorldLayerRecord, WorldRoute } from './worldContract.ts'
import {
  CollisionDocumentError,
  assertCollisionDocumentBinding,
  instantiateCollisionDocument,
  type CollisionCellInstance,
} from './physicsWorld.ts'

/** Collision formats produced before B2 (kept only for the transition window). */
export const LEGACY_COLLISION_FORMATS: readonly string[] = [
  'street-obbs-v1',
  'stairs-ramp-rows-v1',
  'corridor-ramp-strip-probe-v1',
]

export type CollisionLayerMode = 'v1' | 'legacy' | 'missing' | 'unsupported'

/** Classify a cell's collision layer without throwing (zone modules pick the path). */
export function collisionLayerMode(layer: WorldLayer | null | undefined): CollisionLayerMode {
  if (!layer) return 'missing'
  if (layer.format === COLLIDER_PROXY_SCHEMA_VERSION) return 'v1'
  if (typeof layer.format === 'string' && LEGACY_COLLISION_FORMATS.includes(layer.format)) return 'legacy'
  return 'unsupported'
}

export interface CollisionLoadOptions {
  /** Fetch implementation; defaults to the global fetch. Unit tests inject a stub. */
  fetchImpl?: typeof fetch
  /** Prefix prepended to record.url; defaults to './data/'. */
  baseUrl?: string
  /** B3: propagate the WorldStreamer attempt AbortSignal into the fetch. */
  signal?: AbortSignal
  /** B3: compare fetched bytes + sha256 (first 16 hex) with the manifest record. */
  verifyRecord?: boolean
}

export interface LoadedCollisionDocument {
  doc: ColliderProxyDocument
  text: string
  /** UTF-8 byte length of the fetched document (what stats.colliderBytes reports). */
  bytes: number
  record: WorldLayerRecord
}

/** URL used to fetch a collision record, relative to the page (or a test base URL). */
export function collisionRecordUrl(record: Pick<WorldLayerRecord, 'url'>, baseUrl = './data/'): string {
  return baseUrl + record.url
}

/**
 * Fetch the single collider-proxy-v1 record of a cell and assert its top-level binding
 * to the manifest cell/route. Throws CollisionDocumentError with the contract codes.
 */
export async function loadCollisionDocument(
  cell: WorldCell,
  route: WorldRoute,
  options: CollisionLoadOptions = {},
): Promise<LoadedCollisionDocument> {
  const abortError = () => {
    const err = new Error('collision load aborted')
    err.name = 'AbortError'
    return err
  }
  if (options.signal?.aborted) throw abortError()
  const layer = cell.layers.collision
  if (!layer) {
    throw new CollisionDocumentError('collision_layer_missing', cell.id, `cell ${cell.id} has no collision layer`)
  }
  if (layer.format !== COLLIDER_PROXY_SCHEMA_VERSION) {
    throw new CollisionDocumentError(
      'collision_format_unsupported',
      cell.id,
      `cell ${cell.id} collision layer format ${JSON.stringify(layer.format)} is not ${COLLIDER_PROXY_SCHEMA_VERSION}`,
    )
  }
  const records = layer.records
  if (!Array.isArray(records) || records.length !== 1) {
    throw new CollisionDocumentError(
      'collision_record_count',
      cell.id,
      `cell ${cell.id} collision layer must have exactly 1 record, got ${Array.isArray(records) ? records.length : String(records)}`,
    )
  }
  const record = records[0]
  if (!record || record.schemaVersion !== COLLIDER_PROXY_SCHEMA_VERSION) {
    throw new CollisionDocumentError(
      'collision_record_schema_mismatch',
      cell.id,
      `cell ${cell.id} collision record schemaVersion ${JSON.stringify(record?.schemaVersion)} is not ${COLLIDER_PROXY_SCHEMA_VERSION}`,
    )
  }
  const url = collisionRecordUrl(record, options.baseUrl)
  const doFetch = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await doFetch(url, options.signal ? { signal: options.signal } : undefined)
  } catch (error) {
    if (options.signal?.aborted || (error as { name?: string })?.name === 'AbortError') throw abortError()
    throw new CollisionDocumentError(
      'collision_fetch_failed',
      cell.id,
      `failed to fetch collision document ${url}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!response.ok) {
    throw new CollisionDocumentError(
      'collision_fetch_failed',
      cell.id,
      `HTTP ${response.status} fetching collision document ${url}`,
    )
  }
  let text: string
  try {
    text = await response.text()
  } catch (error) {
    if (options.signal?.aborted) throw abortError()
    throw new CollisionDocumentError(
      'collision_fetch_failed',
      cell.id,
      `failed to read collision document ${url}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new CollisionDocumentError(
      'collision_json_invalid',
      cell.id,
      `collision document ${url} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  assertCollisionDocumentBinding(parsed, cell, route)
  const bytes = new TextEncoder().encode(text).length
  if (options.verifyRecord) {
    if (record.bytes !== bytes) {
      const err = Object.assign(new Error(`collision record bytes mismatch for ${cell.id}: manifest ${record.bytes}, fetched ${bytes}`), { code: 'hash-mismatch', retryable: true, status: undefined })
      throw err
    }
    if (record.sha256) {
      if (!globalThis.crypto?.subtle) throw new Error('collision sha256 verification needs crypto.subtle (use localhost/https)')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      const actual = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
      if (actual !== record.sha256) {
        throw Object.assign(new Error(`collision record sha256 mismatch for ${cell.id}: manifest ${record.sha256}, fetched ${actual}`), { code: 'hash-mismatch', retryable: true })
      }
    }
  }
  if (options.signal?.aborted) throw abortError()
  return { doc: parsed, text, bytes, record }
}

/** Fetch + bind + instantiate one cell's collider-proxy-v1 collision. */
export async function loadCollisionCell(
  scene: Scene,
  cell: WorldCell,
  route: WorldRoute,
  options: CollisionLoadOptions = {},
): Promise<CollisionCellInstance> {
  const loaded = await loadCollisionDocument(cell, route, options)
  return instantiateCollisionDocument(scene, loaded.doc, loaded.bytes)
}
