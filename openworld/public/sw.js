/*
 * 数游泰山 · PWA service worker (F task-85).
 *
 * Template: public/sw.js. scripts/pwa-build.mjs injects BUILD_ID, WORLD_HASH and
 * PRECACHE_URLS when emitting dist/sw.js — do not register this file directly in dev.
 *
 * Strategy (cache-first app shell; explicit chapter packs):
 *   - install    precache the hashed shell (index.html, assets/*, icons, catalog) + world.v2.json
 *   - activate   drop old shell caches and chapter caches whose world hash is stale; claim clients
 *   - navigation cache-first from shell index.html (offline boot); never mixes builds
 *   - data/*     chapter cache hit → serve; miss → network only (never auto-cache 200 MB of data)
 *   - chapters   PWA_CACHE_CHAPTER downloads the exact URL closure into a world-hash-keyed cache
 *   - updates    do NOT auto-skipWaiting: page shows a toast, user clicks 立即更新 → PWA_SKIP_WAITING
 */
const BUILD_ID = '__PWA_BUILD_ID__'
const WORLD_HASH = '__PWA_WORLD_HASH__'
const PRECACHE_URLS = __PWA_PRECACHE__

const NAMESPACE = 'shuyou-taishan'
const SHELL_CACHE = NAMESPACE + ':shell:' + BUILD_ID
const CHAPTER_PREFIX = NAMESPACE + ':chapter:' + WORLD_HASH + ':'
const SCOPE = new URL('./', self.location.href).href
const SCOPE_PATH = new URL(SCOPE).pathname
const SW_PATH = new URL(self.location.href).pathname
const CHAPTER_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/
const WORLD_FILE = 'data/world.v2.json'

function absUrl(url) {
  return new URL(url, SCOPE).href
}

function errorText(error) {
  return error && error.message ? String(error.message) : String(error)
}

/* ------------------------------------------------------------------ install */

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE)
    // Any missing/undefined URL fails the install so an incomplete app shell is never
    // promoted. The build plugin only lists files that were just emitted by Vite.
    await cache.addAll(PRECACHE_URLS.map(absUrl))
  })())
})

/* ----------------------------------------------------------------- activate */

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key === SHELL_CACHE) continue
      if (!key.startsWith(NAMESPACE)) continue
      // Keep chapter packs only when they belong to the current world contentHash.
      // A new app build with the same world data keeps downloaded chapters.
      if (key.startsWith(CHAPTER_PREFIX)) continue
      await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

/* ------------------------------------------------------------------ messages */

self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || typeof data !== 'object') return
  const reply = (payload) => {
    try {
      if (event.source && typeof event.source.postMessage === 'function') event.source.postMessage(payload)
    } catch (_) { /* client went away */ }
  }
  if (data.type === 'PWA_SKIP_WAITING') {
    self.skipWaiting()
    return
  }
  if (data.type === 'PWA_GET_VERSION') {
    reply({
      type: 'PWA_VERSION',
      requestId: data.requestId,
      buildId: BUILD_ID,
      worldHash: WORLD_HASH,
      shellCache: SHELL_CACHE,
      chapterPrefix: CHAPTER_PREFIX,
    })
    return
  }
  if (data.type === 'PWA_CACHE_CHAPTER') {
    event.waitUntil(cacheChapter(data, reply))
  }
})

async function cacheChapter(data, reply) {
  const requestId = typeof data.requestId === 'string' ? data.requestId : ''
  const chapterId = typeof data.chapterId === 'string' ? data.chapterId : ''
  const totalHint = Array.isArray(data.urls) ? data.urls.length : 0
  const finish = (extra) => reply(Object.assign({
    type: 'PWA_CHAPTER_DONE', requestId, chapterId, ok: false,
    cached: 0, total: 0, bytes: 0, failed: [],
  }, extra))

  if (!CHAPTER_ID_RE.test(chapterId)) { finish({ error: 'invalid chapterId' }); return }
  if (!Array.isArray(data.urls) || data.urls.length === 0) { finish({ error: 'empty chapter url list' }); return }

  const urls = []
  const seen = new Set()
  for (const raw of data.urls) {
    if (typeof raw !== 'string') { finish({ error: 'invalid chapter url' }); return }
    let parsed
    try { parsed = new URL(raw, SCOPE) } catch (_) { finish({ error: 'invalid chapter url: ' + raw }); return }
    if (parsed.origin !== self.location.origin || !parsed.pathname.startsWith(SCOPE_PATH)) {
      finish({ error: 'chapter url outside scope: ' + raw }); return
    }
    if (!seen.has(parsed.href)) { seen.add(parsed.href); urls.push(parsed.href) }
  }
  if (urls.length !== totalHint) { /* duplicates were removed; harmless */ }

  const cacheName = CHAPTER_PREFIX + chapterId
  try { await caches.delete(cacheName) } catch (_) { /* best-effort */ }
  let cache
  try { cache = await caches.open(cacheName) } catch (error) { finish({ error: 'cannot open cache: ' + errorText(error) }); return }

  const total = urls.length
  let doneCount = 0
  let bytes = 0
  const failed = []
  const queue = urls.slice()
  const workerCount = Math.min(4, total)
  const report = () => reply({ type: 'PWA_CHAPTER_PROGRESS', requestId, chapterId, done: doneCount, total, bytes })

  async function worker() {
    for (;;) {
      const href = queue.shift()
      if (!href) return
      try {
        const res = await fetch(href, { cache: 'no-store', credentials: 'same-origin' })
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const buf = await res.arrayBuffer()
        const headers = new Headers(res.headers)
        // fetch() decoded the body; strip transfer headers so the cached response is valid.
        headers.delete('content-encoding')
        headers.delete('content-length')
        await cache.put(href, new Response(buf, { status: res.status, statusText: res.statusText, headers }))
        bytes += buf.byteLength
        doneCount += 1
      } catch (error) {
        failed.push({ url: href, error: errorText(error) })
      }
      const settled = doneCount + failed.length
      if (settled % 4 === 0 || settled === total) report()
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  if (failed.length) {
    // Never leave a partial pack: the page treats presence of the cache as "已离线".
    try { await caches.delete(cacheName) } catch (_) { /* ignore */ }
    finish({ ok: false, cached: total - failed.length, total, bytes, failed, error: 'failed ' + failed.length + '/' + total + ' files' })
    return
  }
  reply({ type: 'PWA_CHAPTER_DONE', requestId, chapterId, ok: true, cached: total, total, bytes, failed: [] })
}

/* -------------------------------------------------------------------- fetch */

async function openShell() {
  return caches.open(SHELL_CACHE)
}

async function matchShell(path) {
  const cache = await openShell()
  return (await cache.match(absUrl(path))) || undefined
}

function offlineHtml() {
  const body = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>数游泰山 · 离线</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a161c;color:#f3ead6;font:16px/1.8 system-ui,sans-serif}' +
    'main{max-width:480px;padding:32px;text-align:center}h1{color:#e7bf73;font-weight:500;letter-spacing:.12em}p{color:#aab7b4}</style></head><body><main>' +
    '<h1>离线</h1><p>页面尚未缓存。请联网后重新打开本页，再在「离线章节」中下载需要的章节。</p>' +
    '<p><a href="./" style="color:#e7bf73">重新加载</a></p></main></body></html>'
  return new Response(body, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}

async function handleNavigation(request) {
  // Cache-first shell: the active SW build and its cached index always agree.
  const cached = (await matchShell('./index.html')) || (await matchShell('./'))
  if (cached) return cached
  try {
    return await fetch(request)
  } catch (_) {
    return offlineHtml()
  }
}

async function matchChapter(request) {
  const names = (await caches.keys()).filter((name) => name.startsWith(CHAPTER_PREFIX))
  for (const name of names) {
    const cache = await caches.open(name)
    const hit = await cache.match(request, { ignoreSearch: true })
    if (hit) return hit
  }
  return undefined
}

async function handleSubresource(request, rel) {
  if (rel === WORLD_FILE) {
    const cache = await openShell()
    const cached = await cache.match(absUrl('./data/world.v2.json'), { ignoreSearch: true })
    if (cached) return cached
    const res = await fetch(request)
    if (res && res.ok) await cache.put(absUrl('./data/world.v2.json'), res.clone()).catch(() => {})
    return res
  }
  if (rel.startsWith('data/')) {
    // Shared data assets (avatar GLB) are precached in the app shell; chapter data is only ever
    // served from an explicitly downloaded chapter pack.
    const shell = await openShell()
    const shared = await shell.match(request, { ignoreSearch: true })
    if (shared) return shared
    const hit = await matchChapter(request)
    if (hit) return hit
    return fetch(request)
  }
  const cache = await openShell()
  const cached = await cache.match(request, { ignoreSearch: true })
  if (cached) return cached
  const res = await fetch(request)
  if (res && res.ok && res.type === 'basic' && !res.redirected) {
    await cache.put(request, res.clone()).catch(() => {})
  }
  return res
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  let url
  try { url = new URL(request.url) } catch (_) { return }
  if (url.origin !== self.location.origin) return
  if (!url.pathname.startsWith(SCOPE_PATH)) return
  if (url.pathname === SW_PATH) return
  // Range requests are left to the network; cached chapter assets are complete responses.
  if (request.headers.has('range')) return
  if (request.mode === 'navigate') { event.respondWith(handleNavigation(request)); return }
  const rel = url.pathname.slice(SCOPE_PATH.length)
  if (rel === '' || rel === 'index.html') { event.respondWith(handleNavigation(request)); return }
  event.respondWith(handleSubresource(request, rel))
})
