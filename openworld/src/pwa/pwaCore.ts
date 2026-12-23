/**
 * F PWA core — pure helpers shared by the page controller, the service worker
 * contract and the node unit tests. No DOM / window / navigator access here, so
 * this file is safe to import under \`node --experimental-strip-types\`.
 */

export const PWA_NAMESPACE = 'shuyou-taishan'
export const PWA_SHELL_CACHE_PREFIX = PWA_NAMESPACE + ':shell:'
export const PWA_CHAPTER_CACHE_PREFIX = PWA_NAMESPACE + ':chapter:'
export const PWA_CATALOG_SCHEMA = 'pwa-chapters-v1'
export const PWA_CATALOG_URL = './pwa-chapters.json'
export const PWA_WORLD_URL = './data/world.v2.json'
export const PWA_ZONES = ['street', 'stairs', 'full'] as const
export type PwaZone = (typeof PWA_ZONES)[number]

/** Structured-clone message types between the page controller and public/sw.js. */
export const PWA_MESSAGE = {
  SKIP_WAITING: 'PWA_SKIP_WAITING',
  GET_VERSION: 'PWA_GET_VERSION',
  VERSION: 'PWA_VERSION',
  CACHE_CHAPTER: 'PWA_CACHE_CHAPTER',
  CHAPTER_PROGRESS: 'PWA_CHAPTER_PROGRESS',
  CHAPTER_DONE: 'PWA_CHAPTER_DONE',
} as const

export interface PwaChapter {
  id: string
  zone: PwaZone
  title: string
  subtitle: string
  routeTitle: string
  sMin: number
  sMax: number
  cells: number
  files: number
  bytes: number
  urls: string[]
}

export interface PwaChapterCatalog {
  schemaVersion: typeof PWA_CATALOG_SCHEMA
  generatedAt: string
  worldManifest: string
  worldContentHash: string
  chapterCount: number
  chapters: PwaChapter[]
}

export interface SwVersionMessage {
  type: typeof PWA_MESSAGE.VERSION
  requestId: string
  buildId: string
  worldHash: string
  shellCache: string
  chapterPrefix: string
}

export interface SwChapterProgressMessage {
  type: typeof PWA_MESSAGE.CHAPTER_PROGRESS
  requestId: string
  chapterId: string
  done: number
  total: number
  bytes: number
}

export interface SwChapterDoneMessage {
  type: typeof PWA_MESSAGE.CHAPTER_DONE
  requestId: string
  chapterId: string
  ok: boolean
  cached: number
  total: number
  bytes: number
  failed: Array<{ url: string; error: string }>
  error?: string
}

export type SwResponseMessage = SwVersionMessage | SwChapterProgressMessage | SwChapterDoneMessage

export type ChapterDownloadState = 'idle' | 'downloading' | 'cached' | 'error'

const CHAPTER_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/
const WORLD_HASH_RE = /^[0-9a-f]{8,64}$/

export function shellCacheName(buildId: string): string {
  return PWA_SHELL_CACHE_PREFIX + buildId
}

/** Chapter caches are versioned by the world data contentHash so an app-only deploy keeps them. */
export function chapterCacheName(worldHash: string, chapterId: string): string {
  return PWA_CHAPTER_CACHE_PREFIX + worldHash + ':' + chapterId
}

export function parseChapterCacheName(name: string): { worldHash: string; chapterId: string } | null {
  if (!name.startsWith(PWA_CHAPTER_CACHE_PREFIX)) return null
  const rest = name.slice(PWA_CHAPTER_CACHE_PREFIX.length)
  const i = rest.indexOf(':')
  if (i <= 0) return null
  const worldHash = rest.slice(0, i)
  const chapterId = rest.slice(i + 1)
  if (!WORLD_HASH_RE.test(worldHash) || !CHAPTER_ID_RE.test(chapterId)) return null
  return { worldHash, chapterId }
}

/**
 * Cache cleanup plan mirrored by public/sw.js activate():
 * keep the current shell cache + chapter caches of the current world contentHash;
 * delete every other cache in the shuyou-taishan namespace.
 */
export function staleCacheNames(existing: readonly string[], buildId: string, worldHash: string): string[] {
  const keepShell = shellCacheName(buildId)
  const keepChapter = PWA_CHAPTER_CACHE_PREFIX + worldHash + ':'
  return existing.filter((name) => {
    if (!name.startsWith(PWA_NAMESPACE)) return false
    if (name === keepShell) return false
    if (name.startsWith(keepChapter)) return false
    return true
  })
}

export function validateChapterCatalog(value: unknown): PwaChapterCatalog {
  if (!value || typeof value !== 'object') throw new Error('pwa chapter catalog is not an object')
  const v = value as Partial<PwaChapterCatalog>
  if (v.schemaVersion !== PWA_CATALOG_SCHEMA) throw new Error('unsupported chapter catalog schemaVersion: ' + String(v.schemaVersion))
  if (typeof v.worldContentHash !== 'string' || !WORLD_HASH_RE.test(v.worldContentHash)) throw new Error('chapter catalog has invalid worldContentHash')
  if (!Array.isArray(v.chapters) || v.chapters.length === 0) throw new Error('chapter catalog has no chapters')
  if (v.chapterCount !== v.chapters.length) throw new Error('chapter catalog chapterCount mismatch')
  const seen = new Set<string>()
  const chapters = v.chapters.map((raw) => {
    if (!raw || typeof raw !== 'object') throw new Error('chapter entry is not an object')
    const c = raw as Partial<PwaChapter>
    if (typeof c.id !== 'string' || !CHAPTER_ID_RE.test(c.id)) throw new Error('chapter has invalid id: ' + String(c.id))
    if (seen.has(c.id)) throw new Error('duplicate chapter id: ' + c.id)
    seen.add(c.id)
    if (typeof c.zone !== 'string' || !(PWA_ZONES as readonly string[]).includes(c.zone)) throw new Error('chapter ' + c.id + ' has invalid zone')
    if (typeof c.title !== 'string' || !c.title) throw new Error('chapter ' + c.id + ' has no title')
    if (typeof c.subtitle !== 'string') throw new Error('chapter ' + c.id + ' has no subtitle')
    if (!Array.isArray(c.urls) || c.urls.length === 0) throw new Error('chapter ' + c.id + ' has no urls')
    if (typeof c.files !== 'number' || c.files !== c.urls.length) throw new Error('chapter ' + c.id + ' files != urls.length')
    if (typeof c.bytes !== 'number' || !(c.bytes >= 0)) throw new Error('chapter ' + c.id + ' has invalid bytes')
    if (new Set(c.urls).size !== c.urls.length) throw new Error('chapter ' + c.id + ' has duplicate urls')
    for (const u of c.urls) {
      if (typeof u !== 'string' || !u.startsWith('./data/')) throw new Error('chapter ' + c.id + ' url escapes ./data/: ' + String(u))
    }
    if (c.urls.includes(PWA_WORLD_URL) === false) throw new Error('chapter ' + c.id + ' must include ' + PWA_WORLD_URL)
    if (typeof c.cells !== 'number' || c.cells < 1) throw new Error('chapter ' + c.id + ' has invalid cell count')
    if (typeof c.sMin !== 'number' || typeof c.sMax !== 'number' || !(c.sMax > c.sMin)) throw new Error('chapter ' + c.id + ' has invalid s range')
    return c as PwaChapter
  })
  return { ...(v as PwaChapterCatalog), chapters }
}

/** Zone from the page URL — mirrors the app's own ?zone parsing (default street). */
export function classifyZone(search: string): PwaZone {
  const zone = new URLSearchParams(search).get('zone')
  return zone === 'stairs' || zone === 'full' ? zone : 'street'
}

export function chapterForZone(catalog: PwaChapterCatalog | null, zone: PwaZone): PwaChapter | undefined {
  return catalog?.chapters.find((c) => c.zone === zone || c.id === zone)
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return Math.round(bytes) + ' B'
  const kb = bytes / 1024
  if (kb < 1024) return kb.toFixed(1) + ' KB'
  const mb = kb / 1024
  if (mb < 1024) return mb.toFixed(1) + ' MB'
  return (mb / 1024).toFixed(2) + ' GB'
}

export function chapterProgressPercent(done: number, total: number): number {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.floor((done / total) * 100)))
}

export function chapterStatusLabel(state: ChapterDownloadState, done = 0, total = 0): string {
  switch (state) {
    case 'cached': return '已离线'
    case 'downloading': return '下载中 ' + chapterProgressPercent(done, total) + '%'
    case 'error': return '下载失败'
    default: return '未下载'
  }
}

export function offlineBannerText(input: { online: boolean; cached: boolean; chapterTitle?: string }): string {
  if (input.online) return ''
  if (input.cached) return '离线模式 · 本章「' + (input.chapterTitle ?? '当前章节') + '」已缓存，可继续游玩'
  return '离线模式 · 本章尚未缓存，请联网后打开「离线章节」下载'
}

export function downloadSummary(catalog: PwaChapterCatalog | null, cachedIds: readonly string[]): string {
  if (!catalog) return '离线章节目录不可用'
  const cached = catalog.chapters.filter((c) => cachedIds.includes(c.id))
  if (!cached.length) return '未下载离线章节（0/' + catalog.chapters.length + '）'
  const bytes = cached.reduce((sum, c) => sum + c.bytes, 0)
  return '已缓存 ' + cached.length + '/' + catalog.chapters.length + ' 章 · ' + formatBytes(bytes)
}

/** PWA UI / SW registration only runs for real production builds (never dev, never e2e builds). */
export function shouldEnablePwaUi(env: { prod: boolean; e2e: boolean }): boolean {
  return env.prod === true && env.e2e !== true
}
