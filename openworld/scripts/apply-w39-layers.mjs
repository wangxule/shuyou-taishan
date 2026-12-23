/**
 * W39 (task-156) apply-w39-layers.mjs — merge the 80-cell gameplay/audio/hlod layer pack into
 * world.v4/v3/v2, then rebind every derived hash that embeds the old world contentHash / nav
 * projection / world manifest sha: nav manifests + route.navigation.manifest, route-stations,
 * attractions inputs, landmark-inventory stationSourceSha, world.panorama, pwa-chapters,
 * terrain-collision. Deterministic fixed point; run after build-w39-hlod + build-w39-layers.
 *
 * Usage: node scripts/apply-w39-layers.mjs [--skip-backup]
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { navSourceProjection } from './build-nav-graph.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const EVID = join(ROOT, 'evidence', 'pano-w39')
mkdirSync(EVID, { recursive: true })
const STAMP = new Date().toISOString()
const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const wj1 = (p, o) => writeFileSync(p, JSON.stringify(o, null, 1) + '\n')
const wj2 = (p, o) => writeFileSync(p, JSON.stringify(o, null, 2) + '\n')

const pack = readJson(join(ROOT, 'world-src', 'layers', 'w39-layers.by-cell.json'))
const packBuf = readFileSync(join(ROOT, 'world-src', 'layers', 'w39-layers.by-cell.json'))
const wPaths = ['world.v2.json', 'world.v3.json', 'world.v4.json'].map((f) => join(DATA, f))
const worlds = {}
for (const p of wPaths) worlds[p.slice(DATA.length + 1)] = readJson(p)

// ---- backup ---------------------------------------------------------------------------------
const backupDir = join(ROOT, '.tmp', 'w39-layers', 'backup-pre-apply-' + STAMP.replace(/[:.]/g, '-'))
const backupFiles = [
  ...wPaths,
  join(ROOT, 'world-src', 'route-stations.json'),
  join(ROOT, 'world-src', 'panorama', 'attractions.json'),
  join(ROOT, 'world-src', 'panorama', 'landmark-inventory.json'),
  join(ROOT, 'public', 'pwa-chapters.json'),
  join(DATA, 'landscape', 'terrain-collision.json'),
  join(DATA, 'generated', 'nav', 'manifest.json'),
  join(DATA, 'generated', 'nav', 'street', 'manifest.json'),
  join(DATA, 'generated', 'nav', 'stairs', 'manifest.json'),
]
if (!process.argv.includes('--skip-backup')) {
  for (const f of backupFiles) { if (!statSync(f, { throwIfNoEntry: false })) continue; const relp = relative(ROOT, f); const dst = join(backupDir, relp); mkdirSync(dirname(dst), { recursive: true }); copyFileSync(f, dst) }
  console.log('[w39-apply] backup →', relative(ROOT, backupDir))
}

// ---- 1. merge layers into each world copy (identical routes in all three) -------------------
function mergeLayers(world, label) {
  let changed = 0
  for (const r of world.routes) for (const c of r.cells) {
    const p = pack.cells[c.id]
    if (!p || !p.gameplay || !p.audio || !p.hlod) throw new Error('layer pack missing cell ' + c.id)
    const prev = c.layers ?? {}
    c.layers = { visual: prev.visual ?? null, collision: prev.collision ?? null, gameplay: p.gameplay, navigation: prev.navigation ?? null, audio: p.audio, hlod: p.hlod }
    c.contentHash = sha16(JSON.stringify(c.layers))
    c.stats = { ...(c.stats ?? {}), gameplayNodes: p.gameplay.nodes, gameplayBytes: p.gameplay.bytes, audioGuideStations: p.audio.guideStations, audioBytes: p.audio.bytes, hlodTriangles: p.hlod.triangles, hlodBytes: p.hlod.bytes }
    changed++
  }
  console.log('[w39-apply]', label, 'layers merged', changed, 'cells')
  return changed
}
for (const [name, w] of Object.entries(worlds)) mergeLayers(w, name)

// ---- 1b. W42: six-layer gate triad (requiredLayers includes gameplay) -------------------------
const GATE_TRIAD = process.argv.includes('--gate-triad')
if (GATE_TRIAD) {
  const want = ['gameplay', 'collision', 'navigation']
  for (const w of Object.values(worlds)) {
    for (const r of w.routes) {
      r.streaming = { ...(r.streaming ?? {}), requiredLayers: [...want] }
      delete r.streaming.legacyRequired
      if (r.navigation?.preNavStreaming && typeof r.navigation.preNavStreaming === 'object') {
        r.navigation.preNavStreaming = { ...r.navigation.preNavStreaming, requiredLayers: [...want] }
        delete r.navigation.preNavStreaming.legacyRequired
      }
    }
    if (w.interiors?.streaming) w.interiors.streaming.requiredLayers = [...want]
  }
  console.log('[w39-apply] --gate-triad: requiredLayers =', JSON.stringify(want), 'for 3 routes (preNavStreaming synced)')
}

// ---- 2. nav-source projection + nav manifest sources.world (fixed point) --------------------
function navProjectionObject(w) {
  const { attractions, attractionsHash, panorama, ...rest } = w
  return { ...rest, schemaVersion: 'world.v2' }
}

// all three world copies share the same updated route objects (incl. nav manifest sha)
worlds['world.v2.json'].routes = worlds['world.v4.json'].routes
worlds['world.v3.json'].routes = worlds['world.v4.json'].routes
for (const w of Object.values(worlds)) w.generatedAt = STAMP

// provenance sources (only additive; contentHash is over routes only). MUST be added before the
// nav-source projection is computed: navSourceProjection hashes the whole world JSON text.
function addSource(w, src) {
  const i = w.sources.findIndex((s) => s.id === src.id)
  if (i < 0) w.sources.push(src)
  else w.sources[i] = { ...w.sources[i], ...src }
}
const srcBufPack = readFileSync(join(ROOT, 'world-src', 'layers', 'w39-layers.by-cell.json'))
const srcBufHlod = readFileSync(join(ROOT, 'world-src', 'layers', 'w39-hlod.by-cell.json'))
const srcBufLedger = readFileSync(join(ROOT, 'world-src', 'content', 'w36-density-ledger.json'))
const srcBufGuide = readFileSync(join(ROOT, 'public', 'audio', 'guide.json'))
const srcBufAudioMan = readFileSync(join(ROOT, 'public', 'audio', 'manifest.json'))
for (const w of Object.values(worlds)) {
  addSource(w, { id: 'w39-layer-pack', path: 'world-src/layers/w39-layers.by-cell.json', role: 'W39 80-cell gameplay/audio/hlod layer pack', license: 'project-original', confidence: 'design', bytes: srcBufPack.length, sha256: sha16(srcBufPack) })
  addSource(w, { id: 'w39-hlod-by-cell', path: 'world-src/layers/w39-hlod.by-cell.json', role: 'W39 per-cell HLOD layer records (ribbon + landmark hlod)', license: 'project-original', confidence: 'estimated', bytes: srcBufHlod.length, sha256: sha16(srcBufHlod) })
  addSource(w, { id: 'w36-density-ledger', path: 'world-src/content/w36-density-ledger.json', role: 'W36 content density ledger — W39 gameplay node index', license: 'project-original', confidence: 'design', bytes: srcBufLedger.length, sha256: sha16(srcBufLedger) })
  addSource(w, { id: 'audio-guide-data', path: 'public/audio/guide.json', role: 'Taishan audio guide stations/POIs/poems (W39 audio layer)', license: 'project-original-generated', confidence: 'design', bytes: srcBufGuide.length, sha256: sha16(srcBufGuide) })
  addSource(w, { id: 'audio-asset-manifest', path: 'public/audio/manifest.json', role: 'Taishan audio asset manifest (music/ambience/guide hashes)', license: 'project-original-generated', confidence: 'design', bytes: srcBufAudioMan.length, sha256: sha16(srcBufAudioMan) })
}

// ---- 3. nav-source projection (computed AFTER timestamps + sources are final) ---------------
let proj = navSourceProjection(navProjectionObject(worlds['world.v4.json']))
const navChanged = []
for (const r of worlds['world.v4.json'].routes) {
  const sm = r.navigation?.manifest; if (!sm?.url) continue
  const mp = join(DATA, sm.url)
  const m = readJson(mp)
  const sw = m.sources?.world ?? {}
  m.sources.world = { ...sw, path: sw.path || 'public/data/world.v2.json', sha256: proj.sha256, bytes: proj.bytes, contentHash: proj.contentHash, sourceProjection: 'nav-source-v1' }
  const mb = Buffer.from(JSON.stringify(m, null, 2) + '\n')
  writeFileSync(mp, mb)
  sm.bytes = mb.length; sm.sha256 = sha16(mb)
  navChanged.push({ route: r.id, url: sm.url, bytes: mb.length, sha256: sm.sha256, projection: proj.contentHash })
}

for (const w of Object.values(worlds)) w.contentHash = sha16(JSON.stringify(w.routes))
const newHash = worlds['world.v4.json'].contentHash
if (worlds['world.v2.json'].contentHash !== newHash || worlds['world.v3.json'].contentHash !== newHash) throw new Error('contentHash mismatch across world copies')

// ---- 4. route-stations snapshot needs the final world.v2 bytes ------------------------------
const rsPath = join(ROOT, 'world-src', 'route-stations.json')
const rs = readJson(rsPath)
let worldV2Buf = Buffer.from(JSON.stringify(worlds['world.v2.json'], null, 1) + '\n')
let worldV4Buf = Buffer.from(JSON.stringify(worlds['world.v4.json'], null, 1) + '\n')
let worldV3Buf = null
rs.snapshot.worldV2 = { ...rs.snapshot.worldV2, sha256: sha256Full(worldV2Buf), contentHash: newHash, generatedAt: STAMP }
writeFileSync(rsPath, JSON.stringify(rs, null, 2) + '\n')
const rsBuf = readFileSync(rsPath)

// ---- 5. inventory canonical.stationSourceSha256 -> attractions.inputs -> world.panorama ----
const invPath = join(ROOT, 'world-src', 'panorama', 'landmark-inventory.json')
const inv = readJson(invPath)
const invChanged = inv.canonical.stationSourceSha256 !== sha256Full(rsBuf)
inv.canonical.stationSourceSha256 = sha256Full(rsBuf)
writeFileSync(invPath, JSON.stringify(inv, null, 2) + '\n')
const invBuf = readFileSync(invPath)

const attrPath = join(ROOT, 'world-src', 'panorama', 'attractions.json')
const attr = readJson(attrPath)
const abs = (rel) => join(ROOT, rel)
function setInput(key, absPath, extra = {}) { const b = readFileSync(absPath); attr.inputs[key] = { ...attr.inputs[key], ...extra, sha256: sha256Full(b), bytes: b.length } }
setInput('stationSource', rsPath)
setInput('fullProfile', join(DATA, 'generated', 'full-profile.json'))
setInput('world', join(DATA, 'world.v2.json'), { contentHash: newHash })
setInput('gameplay', join(ROOT, 'world-src', 'gameplay', 'd-mainline.content.json'))
setInput('navigationManifest', join(DATA, 'generated', 'nav', 'manifest.json'))
setInput('inventory', invPath)
writeFileSync(attrPath, JSON.stringify(attr, null, 2) + '\n')
const attrBuf = readFileSync(attrPath)

const pano = { ...worlds['world.v4.json'].panorama }
pano.sourceSha256 = sha256Full(attrBuf); pano.sourceBytes = attrBuf.length
pano.stationSourceSha256 = sha256Full(rsBuf); pano.stationSourceBytes = rsBuf.length
pano.inventorySha256 = sha256Full(invBuf)
worlds['world.v4.json'].panorama = pano
worlds['world.v3.json'].panorama = { ...pano }
worlds['world.v3.json'].attractions = worlds['world.v4.json'].attractions
worlds['world.v3.json'].attractionsHash = worlds['world.v4.json'].attractionsHash
worlds['world.v4.json'].attractions = attr.attractions ?? worlds['world.v4.json'].attractions
worlds['world.v4.json'].attractionsHash = attr.attractionsHash ?? worlds['world.v4.json'].attractionsHash

// ---- 6. pwa-chapters + terrain-collision world hash ----------------------------------------
const pwaPath = join(ROOT, 'public', 'pwa-chapters.json')
const pwa = readJson(pwaPath); pwa.worldContentHash = newHash; pwa.generatedAt = STAMP
writeFileSync(pwaPath, JSON.stringify(pwa, null, 2) + '\n')
const tcPath = join(DATA, 'landscape', 'terrain-collision.json')
const tc = readJson(tcPath); tc.sources.worldContentHash = newHash
writeFileSync(tcPath, JSON.stringify(tc, null, 1) + '\n')

// ---- 7. final writes -----------------------------------------------------------------------
worldV3Buf = Buffer.from(JSON.stringify(worlds['world.v3.json'], null, 1) + '\n')
worldV2Buf = Buffer.from(JSON.stringify(worlds['world.v2.json'], null, 1) + '\n')
worldV4Buf = Buffer.from(JSON.stringify(worlds['world.v4.json'], null, 1) + '\n')
writeFileSync(join(DATA, 'world.v2.json'), worldV2Buf)
writeFileSync(join(DATA, 'world.v3.json'), worldV3Buf)
writeFileSync(join(DATA, 'world.v4.json'), worldV4Buf)

// check fixed point: recompute projection after everything is written
const proj2 = navSourceProjection(navProjectionObject(worlds['world.v4.json']))
if (proj2.sha256 !== proj.sha256 || proj2.contentHash !== proj.contentHash) throw new Error('nav projection not a fixed point')

const report = {
  schemaVersion: 'w39-apply-1', generatedAt: STAMP, backupDir: relative(ROOT, backupDir).replaceAll('\\', '/'),
  oldWorldContentHash: pack.baseWorldContentHash, newWorldContentHash: newHash,
  worldV2: { bytes: worldV2Buf.length, sha256Full: sha256Full(worldV2Buf), sha256_16: sha16(worldV2Buf) },
  worldV3: { bytes: worldV3Buf.length, sha256Full: sha256Full(worldV3Buf), sha256_16: sha16(worldV3Buf) },
  worldV4: { bytes: worldV4Buf.length, sha256Full: sha256Full(worldV4Buf), sha256_16: sha16(worldV4Buf) },
  navProjection: { sha256: proj.sha256, contentHash: proj.contentHash, bytes: proj.bytes }, navChanged,
  routeStations: { bytes: rsBuf.length, sha256: sha256Full(rsBuf) }, inventory: { changed: invChanged, bytes: invBuf.length, sha256: sha256Full(invBuf) },
  attractions: { bytes: attrBuf.length, sha256: sha256Full(attrBuf) }, pwaChapters: { worldContentHash: newHash },
  worldV4Sha16: sha16(worldV4Buf), worldV2Sha16: sha16(worldV2Buf), worldV3Sha16: sha16(worldV3Buf),
}
writeFileSync(join(EVID, 'apply-report.json'), JSON.stringify(report, null, 2) + '\n')
console.log('[w39-apply] newContentHash', newHash, '| v2', report.worldV2.sha256_16, 'v3', report.worldV3.sha256_16, 'v4', report.worldV4.sha256_16)
console.log('[w39-apply] navProjection', proj.contentHash, 'nav manifests', navChanged.length, 'routeStations', report.routeStations.sha256.slice(0, 16), 'inventoryChanged', invChanged)
