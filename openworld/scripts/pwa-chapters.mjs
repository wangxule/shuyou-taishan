/**
 * F PWA — offline chapter catalog builder (task-85).
 *
 * Reads the canonical world manifest (public/data/world.v2.json) and derives, per
 * offline chapter, the exact set of same-origin data URLs needed to boot that route
 * with no network: guide, nav manifest, every cell layer record, and the transitive
 * GLB external references (textures etc. via ../textures/...).
 *
 *   node scripts/pwa-chapters.mjs            # write public/pwa-chapters.json
 *   node scripts/pwa-chapters.mjs --check    # exit 1 when the committed catalog is stale
 *
 * This script is read-only against world data. It never edits world files.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(HERE, '..')
export const WORLD_PATH = join(ROOT, 'public', 'data', 'world.v2.json')
export const CATALOG_PATH = join(ROOT, 'public', 'pwa-chapters.json')
export const CATALOG_SCHEMA = 'pwa-chapters-v1'

/**
 * Offline chapters are the three playable entry points the app already exposes
 * through ?zone=: the two P0 validation zones plus the full D-mainline route.
 * Titles avoid claiming D chapter numbering where a zone is only a slice of one.
 */
export const CHAPTER_DEFS = [
  { id: 'street', zone: 'street', title: '红门街 · 山麓', blurb: '关帝庙—红门宫古街 · 山麓晨钟段' },
  { id: 'stairs', zone: 'stairs', title: '十八盘 · 云梯天险', blurb: '十八盘 — 南天门 · 中天云梯段' },
  { id: 'full', zone: 'full', title: '一日登顶 · 全线', blurb: '泰山御道全路线 · 四章 26 站' },
]

function toPosix(p) { return p.split(sep).join('/') }

/** Public-root-relative URL for an absolute file path, e.g. ./data/street/cells/street-a.glb */
function publicUrl(filePath) {
  const rel = toPosix(relative(join(ROOT, 'public'), filePath))
  if (rel.startsWith('..')) throw new Error('PWA chapter asset escapes public/: ' + filePath)
  return './' + rel
}

function hashFile(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

/** Extract external (non-data:) image/buffer URIs from a GLB JSON chunk. */
export function glbExternalUris(filePath) {
  const buf = readFileSync(filePath)
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') return []
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen).replace(/\u0000+$/, ''))
  const uris = []
  for (const img of json.images || []) if (typeof img.uri === 'string' && !img.uri.startsWith('data:')) uris.push(img.uri)
  for (const b of json.buffers || []) if (typeof b.uri === 'string' && !b.uri.startsWith('data:')) uris.push(b.uri)
  return uris
}

function resolveGlbRef(glbFile, uri) {
  if (/^(?:[a-z]+:)?\/\//i.test(uri) || uri.startsWith('data:')) return null
  const abs = resolve(dirname(glbFile), decodeURIComponent(uri.split(/[?#]/)[0]))
  if (!existsSync(abs)) throw new Error('GLB external reference missing: ' + uri + ' (from ' + glbFile + ')')
  return abs
}

/** @returns {{catalog: object, bytesByChapter: Record<string, number>}} */
export function buildChapterCatalog({ generatedAt } = {}) {
  const manifest = JSON.parse(readFileSync(WORLD_PATH, 'utf8'))
  if (manifest.schemaVersion !== 'world.v2') throw new Error('unexpected world manifest schema: ' + manifest.schemaVersion)
  const worldHash = manifest.contentHash
  if (!worldHash) throw new Error('world.v2.json has no contentHash')
  const chapters = []
  const seenIds = new Set()
  for (const def of CHAPTER_DEFS) {
    if (seenIds.has(def.id)) throw new Error('duplicate chapter id ' + def.id)
    seenIds.add(def.id)
    const route = manifest.routes.find((r) => r.id === def.zone)
    if (!route) throw new Error('chapter ' + def.id + ' has no route ' + def.zone)
    const urls = new Set()
    const add = (u) => urls.add(u)
    add('./data/world.v2.json')
    // W41: W40 living-taishan anchors are fetched at runtime on EVERY zone (app init) -> must be in every offline chapter.
    add('./data/living/living-taishan.anchors.json')
    // route-level bootstrap files: guide + nav-graph manifest
    if (route.guide?.url) add('./data/' + String(route.guide.url).replace(/^\.\//, ''))
    if (route.navigation?.manifest?.url) add('./data/' + String(route.navigation.manifest.url).replace(/^\.\//, ''))
    for (const cell of route.cells) {
      for (const layer of Object.values(cell.layers || {})) {
        for (const rec of layer?.records || []) if (rec?.url) add('./data/' + String(rec.url).replace(/^\.\//, ''))
      }
    }
    // nav manifest cell blocks (must already be layer records; add defensively)
    const navManifestFile = route.navigation?.manifest?.url
      ? join(ROOT, 'public', 'data', String(route.navigation.manifest.url))
      : null
    if (navManifestFile && existsSync(navManifestFile)) {
      const nm = JSON.parse(readFileSync(navManifestFile, 'utf8'))
      const navDir = dirname(String(route.navigation.manifest.url)).replaceAll('\\', '/')
      for (const c of nm.cells || []) {
        if (!c.block) continue
        const rel = navDir + '/' + String(c.block).replace(/^\.\//, '')
        add('./data/' + rel)
      }
    }
    // transitive GLB references (textures / bin buffers) resolved relative to the GLB.
    const queue = [...urls].map((u) => join(ROOT, 'public', u.replace(/^\.\//, '')))
    const visited = new Set(queue)
    while (queue.length) {
      const file = queue.pop()
      if (!existsSync(file)) throw new Error('chapter ' + def.id + ' references missing file: ' + file)
      if (!file.toLowerCase().endsWith('.glb')) continue
      for (const uri of glbExternalUris(file)) {
        const abs = resolveGlbRef(file, uri)
        if (!abs) continue
        if (!visited.has(abs)) { visited.add(abs); queue.push(abs) }
        add(publicUrl(abs))
      }
    }
    let bytes = 0
    for (const u of urls) {
      const f = join(ROOT, 'public', u.replace(/^\.\//, ''))
      if (!existsSync(f)) throw new Error('chapter ' + def.id + ' file missing: ' + u)
      bytes += statSync(f).size
    }
    const sortedUrls = [...urls].sort((a, b) => a.localeCompare(b, 'en'))
    chapters.push({
      id: def.id,
      zone: def.zone,
      title: def.title,
      subtitle: def.blurb,
      routeTitle: String(route.title || def.title),
      sMin: route.sMin,
      sMax: route.sMax,
      cells: route.cells.length,
      files: sortedUrls.length,
      bytes,
      urls: sortedUrls,
    })
  }
  const catalog = {
    schemaVersion: CATALOG_SCHEMA,
    generatedAt: generatedAt || new Date().toISOString(),
    worldManifest: './data/world.v2.json',
    worldContentHash: worldHash,
    chapterCount: chapters.length,
    chapters,
  }
  return catalog
}

/** JSON string with a stable, readable layout (2 spaces; arrays kept inline when short). */
export function serializeCatalog(catalog) {
  // Keep urls arrays one-per-line for reviewable diffs instead of minifying a 200-entry array.
  const clone = JSON.parse(JSON.stringify(catalog))
  const lines = ['{']
  const topKeys = Object.keys(clone)
  for (let i = 0; i < topKeys.length; i++) {
    const k = topKeys[i]
    const comma = i < topKeys.length - 1 ? ',' : ''
    if (k !== 'chapters') { lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(clone[k]) + comma); continue }
    lines.push('  "chapters": [')
    for (let c = 0; c < clone.chapters.length; c++) {
      const ch = clone.chapters[c]
      const { urls, ...rest } = ch
      lines.push('    {')
      const keys = Object.keys(rest)
      for (let j = 0; j < keys.length; j++) lines.push('      ' + JSON.stringify(keys[j]) + ': ' + JSON.stringify(rest[keys[j]]) + (j < keys.length - 1 ? ',' : ','))
      lines.push('      "urls": [')
      for (let u = 0; u < urls.length; u++) lines.push('        ' + JSON.stringify(urls[u]) + (u < urls.length - 1 ? ',' : ''))
      lines.push('      ]')
      lines.push('    }' + (c < clone.chapters.length - 1 ? ',' : ''))
    }
    lines.push('  ]' + comma)
  }
  lines.push('}')
  return lines.join('\n') + '\n'
}

export function readCommittedCatalog() {
  return JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
}

function main() {
  const check = process.argv.includes('--check')
  const next = buildChapterCatalog()
  const nextText = serializeCatalog(next)
  if (check) {
    if (!existsSync(CATALOG_PATH)) { console.error('pwa-chapters.json missing — run: node scripts/pwa-chapters.mjs'); process.exit(1) }
    const cur = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
    const comparable = { ...cur, generatedAt: next.generatedAt }
    if (JSON.stringify(comparable) !== JSON.stringify(next)) {
      console.error('PWA chapter catalog is stale (does not match public/data/world.v2.json + GLB refs). Run: node scripts/pwa-chapters.mjs')
      process.exit(1)
    }
    console.log('pwa-chapters.json OK — worldHash ' + next.worldContentHash + ', ' + next.chapters.map((c) => c.id + ' ' + c.files + 'f/' + (c.bytes / 1048576).toFixed(1) + 'MB').join(', '))
    return
  }
  // keep generatedAt stable when only whitespace differs? regenerate timestamp always on write.
  writeFileSync(CATALOG_PATH, nextText, 'utf8')
  console.log('wrote ' + relative(ROOT, CATALOG_PATH) + ' — worldHash ' + next.worldContentHash + ', ' + next.chapters.map((c) => c.id + ' ' + c.files + 'f/' + (c.bytes / 1048576).toFixed(1) + 'MB').join(', '))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
