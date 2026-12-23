/**
 * F PWA build integration (task-85).
 *
 * A tiny Vite build plugin reads the emitted dist/, computes a content-addressed
 * BUILD_ID, injects the generated values into public/sw.js (the template) and
 * writes dist/sw.js + dist/pwa-build.json.
 *
 *   npm run build   →  vite build  →  dist/sw.js has no __PWA_* placeholders
 *
 * Also imported by tests/unit/pwa.test.mjs for pure-function coverage.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(HERE, '..')
export const SW_TEMPLATE_PATH = join(ROOT, 'public', 'sw.js')
export const WORLD_PATH = join(ROOT, 'public', 'data', 'world.v2.json')
export const CATALOG_PATH = join(ROOT, 'public', 'pwa-chapters.json')
export const BUILD_INFO_NAME = 'pwa-build.json'

export const SW_PLACEHOLDERS = ['__PWA_BUILD_ID__', '__PWA_WORLD_HASH__', '__PWA_PRECACHE__']

function posix(p) { return p.split(sep).join('/') }

/**
 * Fill the service worker template. Throws when a placeholder is left over so a
 * broken dev-template can never ship.
 */
export function applySwTemplate(template, { buildId, worldHash, precache }) {
  let out = template
  out = out.replace('__PWA_BUILD_ID__', buildId)
  out = out.replace('__PWA_WORLD_HASH__', worldHash)
  out = out.replace('__PWA_PRECACHE__', JSON.stringify(precache))
  const leftover = out.match(/__PWA_[A-Z_]+__/g)
  if (leftover) throw new Error('sw template still has placeholders: ' + leftover.join(', '))
  if (!out.includes("const BUILD_ID = '" + buildId + "'")) throw new Error('BUILD_ID injection failed')
  if (!out.includes("const WORLD_HASH = '" + worldHash + "'")) throw new Error('WORLD_HASH injection failed')
  if (!out.includes('const PRECACHE_URLS = [')) throw new Error('PRECACHE_URLS injection failed')
  return out
}

/** All files (relative posix paths) under dir, sorted. */
function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name)
    const st = statSync(abs)
    if (st.isDirectory()) walk(abs, base, out)
    else out.push(posix(relative(base, abs)))
  }
  return out
}

/**
 * Precached app shell = everything Vite emitted except data/ (226 MB of world
 * assets are opt-in chapter packs) and the SW build artifacts themselves.
 * data/world.v2.json is small (~450 KB) and must be present for offline boot.
 */
// Shared, chapter-independent data assets that must be in the app-shell precache.
// The player avatar GLB is loaded in every chapter (and on the title screen); the offline
// street-chapter e2e showed it being requested with no chapter cache entry, so it is shared here
// instead of duplicating 10.6 MB into all three chapter packs.
export const SHARED_DATA_PRECACHE = ['data/world.v2.json', 'data/avatar/taishan-xingzhe.glb']

export function computePrecacheUrls(outDir) {
  if (!existsSync(join(outDir, 'index.html'))) throw new Error('dist/index.html missing — run a Vite build first')
  const files = walk(outDir)
  const urls = []
  for (const rel of files) {
    if (rel === 'sw.js' || rel === BUILD_INFO_NAME) continue
    if (rel.startsWith('data/') && !SHARED_DATA_PRECACHE.includes(rel)) continue
    if (rel.split('/').some((seg) => seg.startsWith('.'))) continue
    urls.push('./' + rel)
  }
  const required = ['./index.html', './manifest.webmanifest', './pwa-chapters.json', './data/world.v2.json']
  for (const req of required) if (!urls.includes(req)) throw new Error('precache list is missing ' + req + ' — build is incomplete')
  if (!urls.some((u) => u.startsWith('./assets/'))) throw new Error('precache list has no assets/ entries')
  urls.sort()
  return ['./', ...urls]
}

/** Content-addressed build id: sha256 over the precached shell (paths + bytes), short hex. */
export function computeBuildId(outDir, precacheUrls) {
  const hash = createHash('sha256')
  for (const u of [...precacheUrls].sort()) {
    if (u === './') continue
    const rel = u.replace(/^\.\//, '')
    const buf = readFileSync(join(outDir, rel))
    hash.update(rel)
    hash.update('\0')
    hash.update(String(buf.length))
    hash.update('\0')
    hash.update(buf)
  }
  return 'b-' + hash.digest('hex').slice(0, 12)
}

export function assertCatalogFresh() {
  const world = JSON.parse(readFileSync(WORLD_PATH, 'utf8'))
  if (!existsSync(CATALOG_PATH)) throw new Error('public/pwa-chapters.json missing — run: node scripts/pwa-chapters.mjs')
  const catalog = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
  if (catalog.worldContentHash !== world.contentHash) {
    throw new Error('public/pwa-chapters.json is stale (worldHash ' + catalog.worldContentHash + ' != ' + world.contentHash + ') — run: node scripts/pwa-chapters.mjs')
  }
  return { worldHash: world.contentHash, catalog }
}

/** Vite plugin: emits dist/sw.js with build id, world hash and precache manifest. */
export function pwaServiceWorkerPlugin() {
  let outDir = join(ROOT, 'dist')
  let root = ROOT
  return {
    name: 'shuyou-pwa-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const { worldHash, catalog } = assertCatalogFresh()
      const precache = computePrecacheUrls(outDir)
      const buildId = computeBuildId(outDir, precache)
      const template = readFileSync(SW_TEMPLATE_PATH, 'utf8')
      const sw = applySwTemplate(template, { buildId, worldHash, precache })
      writeFileSync(join(outDir, 'sw.js'), sw, 'utf8')
      const info = {
        schemaVersion: 'pwa-build-v1',
        buildId,
        worldHash,
        precacheCount: precache.length,
        chapterIds: catalog.chapters.map((c) => c.id),
        nodeEnv: process.env.NODE_ENV || null,
        generatedAt: new Date().toISOString(),
      }
      writeFileSync(join(outDir, BUILD_INFO_NAME), JSON.stringify(info, null, 2) + '\n', 'utf8')
      console.log('[pwa] ' + BUILD_INFO_NAME + ': build ' + buildId + ' · world ' + worldHash + ' · precache ' + precache.length + ' urls')
    },
  }
}
