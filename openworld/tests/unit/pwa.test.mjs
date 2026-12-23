/**
 * F PWA unit tests (task-85) — no browser, no DOM.
 *
 * Covers: manifest & icons (local-only, installable shape), chapter catalog
 * freshness/closure against public/data/world.v2.json, cache naming/cleanup
 * helpers, offline/update copy, SW template contract + build-time injection.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PWA_MESSAGE,
  PWA_NAMESPACE,
  PWA_CATALOG_SCHEMA,
  chapterCacheName,
  chapterForZone,
  chapterProgressPercent,
  chapterStatusLabel,
  classifyZone,
  downloadSummary,
  formatBytes,
  offlineBannerText,
  parseChapterCacheName,
  shellCacheName,
  shouldEnablePwaUi,
  staleCacheNames,
  validateChapterCatalog,
} from '../../src/pwa/pwaCore.ts'
import { buildChapterCatalog, readCommittedCatalog, CATALOG_SCHEMA } from '../../scripts/pwa-chapters.mjs'
import {
  applySwTemplate,
  assertCatalogFresh,
  computeBuildId,
  computePrecacheUrls,
  SW_PLACEHOLDERS,
} from '../../scripts/pwa-build.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const PUBLIC = join(ROOT, 'public')
const WORLD = JSON.parse(readFileSync(join(PUBLIC, 'data', 'world.v2.json'), 'utf8'))
const CATALOG = readCommittedCatalog()
const MANIFEST = JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8'))

function pngSize(file) {
  const b = readFileSync(file)
  assert.equal(b.toString('hex', 0, 8), '89504e470d0a1a0a', file + ' is a PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

/* ------------------------------------------------------------------ manifest */

test('manifest: installable, local-only, zh-CN', () => {
  assert.equal(MANIFEST.lang, 'zh-CN')
  assert.ok(MANIFEST.name && MANIFEST.name.length >= 2)
  assert.ok(MANIFEST.short_name && MANIFEST.short_name.length >= 2)
  assert.ok(MANIFEST.description && MANIFEST.description.length > 10)
  assert.equal(MANIFEST.display, 'standalone')
  assert.equal(MANIFEST.start_url, './?source=pwa')
  assert.equal(MANIFEST.scope, './')
  assert.match(MANIFEST.theme_color, /^#[0-9a-f]{6}$/i)
  assert.match(MANIFEST.background_color, /^#[0-9a-f]{6}$/i)
  assert.ok(MANIFEST.id === './' || MANIFEST.id === '.')
  assert.equal(MANIFEST.prefer_related_applications, false)
  assert.ok(Array.isArray(MANIFEST.shortcuts) && MANIFEST.shortcuts.length >= 2)
  for (const s of MANIFEST.shortcuts) assert.ok(s.url.startsWith('./?zone='), 'shortcut url stays in scope: ' + s.url)
  // no external resources anywhere in the manifest
  assert.equal(JSON.stringify(MANIFEST).match(/https?:\/\//g), null)
})

test('manifest icons: files exist, PNG sizes match declared sizes, 192 + 512 + maskable', () => {
  assert.ok(Array.isArray(MANIFEST.icons) && MANIFEST.icons.length >= 3)
  const png = []
  for (const icon of MANIFEST.icons) {
    assert.match(icon.src, /^\.\/icons\//)
    const file = join(PUBLIC, icon.src.replace(/^\.\//, ''))
    assert.ok(existsSync(file), 'icon missing: ' + icon.src)
    if (icon.type === 'image/png') {
      const { width, height } = pngSize(file)
      assert.equal(icon.sizes, width + 'x' + height, icon.src + ' declared size matches PNG header')
      png.push({ src: icon.src, width, height, purpose: icon.purpose })
    }
  }
  assert.ok(png.some((i) => i.width === 192 && i.height === 192))
  assert.ok(png.some((i) => i.width === 512 && i.height === 512 && i.purpose === 'any'))
  assert.ok(png.some((i) => i.width === 512 && i.height === 512 && i.purpose === 'maskable'))
  assert.ok(existsSync(join(PUBLIC, 'icons', 'apple-touch-icon.png')))
  assert.deepEqual(pngSize(join(PUBLIC, 'icons', 'apple-touch-icon.png')), { width: 180, height: 180 })
})

test('index.html links the manifest / theme-color without dropping existing setup', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8')
  assert.ok(html.includes('<link rel="manifest" href="./manifest.webmanifest" />'))
  assert.ok(html.includes('<meta name="theme-color" content="#0a161c" />'))
  assert.ok(html.includes('href="./favicon.svg"'))
  assert.ok(html.includes('<script type="module" src="/src/main.ts"></script>'))
  const main = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf8')
  assert.ok(main.includes("from './pwa/register'") && main.includes('initPwa()'))
  const vite = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')
  assert.ok(vite.includes('pwaServiceWorkerPlugin'))
})

/* ------------------------------------------------------------------- catalog */

test('chapter catalog: schema, world hash and per-route closure', () => {
  assert.equal(CATALOG_SCHEMA, PWA_CATALOG_SCHEMA)
  assert.equal(CATALOG.schemaVersion, PWA_CATALOG_SCHEMA)
  assert.equal(CATALOG.worldContentHash, WORLD.contentHash)
  assert.equal(CATALOG.chapterCount, 3)
  assert.deepEqual(CATALOG.chapters.map((c) => c.id), ['street', 'stairs', 'full'])
  const validated = validateChapterCatalog(CATALOG)
  assert.equal(validated.chapters.length, 3)

  for (const ch of CATALOG.chapters) {
    const route = WORLD.routes.find((r) => r.id === ch.zone)
    assert.ok(route, 'route exists for ' + ch.id)
    assert.equal(ch.cells, route.cells.length)
    assert.equal(ch.sMin, route.sMin)
    assert.equal(ch.sMax, route.sMax)
    assert.equal(ch.files, ch.urls.length)
    assert.equal(new Set(ch.urls).size, ch.urls.length, 'unique urls')
    assert.ok(ch.urls.includes('./data/world.v2.json'))
    assert.ok(ch.urls.includes('./data/' + route.guide.url), 'guide ' + route.guide.url)
    assert.ok(ch.urls.includes('./data/' + route.navigation.manifest.url), 'nav manifest ' + route.navigation.manifest.url)
    let bytes = 0
    for (const u of ch.urls) {
      assert.ok(u.startsWith('./data/'), 'chapter url stays in ./data/: ' + u)
      const file = join(PUBLIC, u.slice(2))
      assert.ok(existsSync(file), 'missing file ' + u)
      bytes += statSync(file).size
    }
    assert.equal(bytes, ch.bytes, ch.id + ' bytes total')
    // every layer record of the route is present
    for (const cell of route.cells) for (const layer of Object.values(cell.layers || {})) for (const rec of layer?.records || []) {
      assert.ok(ch.urls.includes('./data/' + rec.url), ch.id + ' missing layer record ' + rec.url)
    }
    // transitive GLB references (textures) are covered
    const glbs = ch.urls.filter((u) => u.endsWith('.glb'))
    assert.ok(glbs.length > 0, ch.id + ' has glb files')
    let refCount = 0
    for (const u of glbs) {
      const buf = readFileSync(join(PUBLIC, u.slice(2)))
      const jsonLen = buf.readUInt32LE(12)
      const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen).replace(/\u0000+$/, ''))
      for (const im of gltf.images || []) {
        if (!im.uri || im.uri.startsWith('data:')) continue
        const abs = resolve(dirname(join(PUBLIC, u.slice(2))), decodeURIComponent(im.uri))
        const rel = './' + abs.slice(PUBLIC.length + 1).split('\\').join('/')
        assert.ok(ch.urls.includes(rel), ch.id + ' missing texture ' + rel + ' (from ' + u + ')')
        refCount++
      }
    }
    if (ch.id !== 'street') assert.ok(refCount > 0, ch.id + ' glb refs counted')
  }
  assert.ok(CATALOG.chapters.find((c) => c.id === 'street').bytes < 20 * 1024 * 1024, 'street chapter is small enough for offline download')
  assert.ok(CATALOG.chapters.find((c) => c.id === 'stairs').files > 30, 'stairs chapter includes shared textures')
})

test('chapter catalog is fresh vs world.v2.json (matches the generator; world hash pinned)', () => {
  const fresh = buildChapterCatalog()
  const committed = readCommittedCatalog()
  assert.equal(fresh.worldContentHash, committed.worldContentHash)
  assert.deepEqual({ ...fresh, generatedAt: '' }, { ...committed, generatedAt: '' })
  assert.doesNotThrow(() => assertCatalogFresh())
  assert.equal(CATALOG.worldContentHash, '4997064cd74b8e0d')
})

/* ----------------------------------------------------------------- pwaCore */

test('cache names are namespaced and versioned (shell=build, chapter=world hash)', () => {
  assert.equal(PWA_NAMESPACE, 'shuyou-taishan')
  assert.equal(shellCacheName('b-abc123'), 'shuyou-taishan:shell:b-abc123')
  assert.equal(chapterCacheName('deb17775e7544583', 'street'), 'shuyou-taishan:chapter:deb17775e7544583:street')
  assert.deepEqual(parseChapterCacheName('shuyou-taishan:chapter:deb17775e7544583:stairs'), { worldHash: 'deb17775e7544583', chapterId: 'stairs' })
  assert.equal(parseChapterCacheName('shuyou-taishan:shell:b-abc123'), null)
  assert.equal(parseChapterCacheName('shuyou-taishan:chapter:nothex:street'), null)
  assert.equal(parseChapterCacheName('other:chapter:deb17775e7544583:street'), null)
})

test('cache cleanup: old shell + old-world chapter caches are stale; same-world chapters survive', () => {
  const existing = [
    'shuyou-taishan:shell:b-old',
    'shuyou-taishan:shell:b-new',
    'shuyou-taishan:chapter:oldhash00:street',
    'shuyou-taishan:chapter:newhash00:street',
    'shuyou-taishan:chapter:newhash00:stairs',
    'shuyou-taishan:chapter:newhash00:full',
    'unrelated-cache',
    'shuyou-ts.settings.v1',
  ]
  assert.deepEqual(staleCacheNames(existing, 'b-new', 'newhash00'), [
    'shuyou-taishan:shell:b-old',
    'shuyou-taishan:chapter:oldhash00:street',
  ])
  assert.deepEqual(staleCacheNames(existing, 'b-old', 'oldhash00'), [
    'shuyou-taishan:shell:b-new',
    'shuyou-taishan:chapter:newhash00:street',
    'shuyou-taishan:chapter:newhash00:stairs',
    'shuyou-taishan:chapter:newhash00:full',
  ])
})

test('validateChapterCatalog rejects malformed catalogs', () => {
  assert.throws(() => validateChapterCatalog(null), /not an object/)
  assert.throws(() => validateChapterCatalog({ ...CATALOG, schemaVersion: 'x' }), /schemaVersion/)
  assert.throws(() => validateChapterCatalog({ ...CATALOG, chapters: [] }), /no chapters/)
  assert.throws(() => validateChapterCatalog({ ...CATALOG, chapterCount: 99 }), /chapterCount/)
  const badFiles = JSON.parse(JSON.stringify(CATALOG)); badFiles.chapters[0].files = 1
  assert.throws(() => validateChapterCatalog(badFiles), /files != urls.length/)
  const dup = JSON.parse(JSON.stringify(CATALOG)); dup.chapters[1].id = dup.chapters[0].id
  assert.throws(() => validateChapterCatalog(dup), /duplicate chapter id/)
  const escape = JSON.parse(JSON.stringify(CATALOG)); escape.chapters[0].urls.push('https://evil.example/x.js')
  assert.throws(() => validateChapterCatalog(escape), /escapes|duplicate|files/)
  const missingWorld = JSON.parse(JSON.stringify(CATALOG)); missingWorld.chapters[0].urls = missingWorld.chapters[0].urls.filter((u) => u !== './data/world.v2.json'); missingWorld.chapters[0].files = missingWorld.chapters[0].urls.length
  assert.throws(() => validateChapterCatalog(missingWorld), /must include/)
})

test('zone / labels / bytes / offline copy helpers', () => {
  assert.equal(classifyZone(''), 'street')
  assert.equal(classifyZone('?zone=stairs'), 'stairs')
  assert.equal(classifyZone('?zone=full&mainline=1'), 'full')
  assert.equal(classifyZone('?zone=nope'), 'street')
  assert.equal(chapterForZone(CATALOG, 'stairs').id, 'stairs')

  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(1023), '1023 B')
  assert.equal(formatBytes(1024), '1.0 KB')
  assert.equal(formatBytes(14909844), '14.2 MB')
  assert.equal(formatBytes(1024 ** 3), '1.00 GB')
  assert.equal(formatBytes(NaN), '—')

  assert.equal(chapterProgressPercent(0, 10), 0)
  assert.equal(chapterProgressPercent(5, 10), 50)
  assert.equal(chapterProgressPercent(99, 10), 100)
  assert.equal(chapterProgressPercent(1, 0), 0)

  assert.equal(chapterStatusLabel('idle'), '未下载')
  assert.equal(chapterStatusLabel('downloading', 2, 4), '下载中 50%')
  assert.equal(chapterStatusLabel('cached'), '已离线')
  assert.equal(chapterStatusLabel('error'), '下载失败')

  assert.equal(offlineBannerText({ online: true, cached: true }), '')
  const cached = offlineBannerText({ online: false, cached: true, chapterTitle: '红门街 · 山麓' })
  assert.ok(cached.includes('离线模式') && cached.includes('已缓存') && cached.includes('红门街 · 山麓'))
  const missing = offlineBannerText({ online: false, cached: false })
  assert.ok(missing.includes('离线模式') && missing.includes('未缓存') && missing.includes('离线章节'))

  assert.ok(downloadSummary(CATALOG, []).includes('0/3'))
  const one = downloadSummary(CATALOG, ['street'])
  assert.ok(one.includes('1/3') && one.includes(formatBytes(CATALOG.chapters[0].bytes)))
  assert.ok(downloadSummary(null, []).includes('不可用'))

  assert.equal(shouldEnablePwaUi({ prod: true, e2e: false }), true)
  assert.equal(shouldEnablePwaUi({ prod: true, e2e: true }), false)
  assert.equal(shouldEnablePwaUi({ prod: false, e2e: false }), false)
})

/* ------------------------------------------------------- SW template + plugin */

test('public/sw.js template: placeholders, message contract, cache/update lifecycle', () => {
  const tpl = readFileSync(join(PUBLIC, 'sw.js'), 'utf8')
  for (const ph of SW_PLACEHOLDERS) assert.equal(tpl.split(ph).length - 1, 1, 'placeholder exactly once: ' + ph)
  for (const v of Object.values(PWA_MESSAGE)) assert.ok(tpl.includes("'" + v + "'"), 'SW knows message ' + v)
  for (const ev of ["addEventListener('install'", "addEventListener('activate'", "addEventListener('message'", "addEventListener('fetch'"]) {
    assert.ok(tpl.includes(ev), 'SW registers ' + ev)
  }
  assert.ok(tpl.includes('caches.delete(') && tpl.includes('await self.clients.claim()'))
  assert.ok(tpl.includes('cache.addAll('), 'install precaches shell')
  assert.ok(tpl.includes('self.skipWaiting()'), 'user-approved skipWaiting exists')
  // skipWaiting must only be called from the message handler, never install
  const installBlock = tpl.slice(tpl.indexOf("addEventListener('install'"), tpl.indexOf("addEventListener('activate'"))
  assert.ok(!installBlock.includes('skipWaiting'), 'install must not auto-skipWaiting')
  assert.ok(tpl.includes('ignoreSearch: true'), 'chapter match tolerates query strings')
  assert.ok(tpl.includes("request.mode === 'navigate'"), 'navigation requests handled')
  assert.ok(tpl.includes("request.headers.has('range')"), 'range requests pass through')
})

test('build injection: placeholders filled, no leftover, no auto version prefix mismatch', () => {
  const tpl = readFileSync(join(PUBLIC, 'sw.js'), 'utf8')
  const out = applySwTemplate(tpl, { buildId: 'b-test123', worldHash: 'deb17775e7544583', precache: ['./', './index.html', './assets/x.js'] })
  assert.ok(!out.includes('__PWA_'))
  assert.ok(out.includes("const BUILD_ID = 'b-test123'"))
  assert.ok(out.includes("const WORLD_HASH = 'deb17775e7544583'"))
  assert.ok(out.includes('const PRECACHE_URLS = ["./","./index.html","./assets/x.js"]'))
  assert.throws(() => applySwTemplate('const x = 1', { buildId: 'b', worldHash: 'w', precache: [] }), /BUILD_ID injection failed/)
  assert.throws(() => applySwTemplate(tpl + ' ' + SW_PLACEHOLDERS[0], { buildId: 'x', worldHash: 'y', precache: [] }), /placeholders/)
})

test('build helpers: precache includes shell + world manifest, excludes huge data and sw artifacts', () => {
  // Only verifies the pure helper against a synthetic build, independent of dist/.
  const dir = mkdtempSync(join(tmpdir(), 'pwa-build-'))
  try {
    mkdirSync(join(dir, 'assets')); mkdirSync(join(dir, 'data')); mkdirSync(join(dir, 'icons'))
    writeFileSync(join(dir, 'index.html'), '<html></html>')
    writeFileSync(join(dir, 'manifest.webmanifest'), '{}')
    writeFileSync(join(dir, 'pwa-chapters.json'), '{}')
    writeFileSync(join(dir, 'sw.js'), 'sw')
    writeFileSync(join(dir, 'pwa-build.json'), '{}')
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)')
    writeFileSync(join(dir, 'icons', 'icon-192.png'), 'png')
    writeFileSync(join(dir, 'data', 'world.v2.json'), '{}')
    writeFileSync(join(dir, 'data', 'street.glb'), 'big')
    const urls = computePrecacheUrls(dir)
    assert.equal(urls[0], './')
    assert.ok(urls.includes('./index.html') && urls.includes('./manifest.webmanifest') && urls.includes('./pwa-chapters.json'))
    assert.ok(urls.includes('./assets/index-abc.js') && urls.includes('./icons/icon-192.png') && urls.includes('./data/world.v2.json'))
    assert.ok(!urls.includes('./sw.js') && !urls.includes('./pwa-build.json') && !urls.includes('./data/street.glb'))
    const id1 = computeBuildId(dir, urls)
    assert.match(id1, /^b-[0-9a-f]{12}$/)
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(2)')
    const id2 = computeBuildId(dir, urls)
    assert.notEqual(id1, id2, 'content change ⇒ new build id')
    assert.equal(computeBuildId(dir, urls), id2, 'build id is content-addressed & stable')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
