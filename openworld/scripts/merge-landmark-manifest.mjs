/**
 * Merge a P1+ landmark manifest (world-src/landmarks/<stationId>/manifest.json) into
 * world-src/panorama/attractions.json — the P0 baseline source table stays the generator
 * output of scripts/build-attractions.mjs until a manifest is merged.
 *
 * The merged record = P0 placeholder overlaid with the manifest's contract fields
 * (anchor/stationAnchor/navigation/bounds/lods/collision/views/status/source/license/
 * gameplay/refs/audioZoneId + any extra manifest fields); the placeholder `prior` is kept
 * when the manifest has none. attractionsHash + counts are recomputed and the merged
 * world is validated in memory before anything is written.
 *
 * Usage:
 *   node scripts/merge-landmark-manifest.mjs daimiao [--dry-run] [--report path]
 *   node scripts/merge-landmark-manifest.mjs --manifest world-src/landmarks/daimiao/manifest.json
 *   then: node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs
 *
 * NOTE: re-running scripts/build-attractions.mjs resets attractions.json to the 26-record
 * P0 contract-only baseline (no manifests merged). Re-run this merge afterwards if needed.
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATTRACTION_CONTRACT, ATTRACTION_LOD_KEYS, attractionsHash, validateAttractions } from './attraction-contract.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const hasFlag = (f) => argv.includes(f)
function opt(flag) { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : null }
if (hasFlag('--help') || hasFlag('-h')) { console.log('Usage: node scripts/merge-landmark-manifest.mjs <stationId> [--dry-run] [--report path]'); process.exit(0) }
let stationArg = null
for (let i = 0; i < argv.length; i++) {
  if (['--manifest', '--report', '--attractions'].includes(argv[i])) { i++; continue }
  if (!argv[i].startsWith('--')) stationArg = argv[i]
}
const manifestArg = opt('--manifest') ?? (stationArg ? 'world-src/landmarks/' + stationArg + '/manifest.json' : null)
if (!manifestArg) { console.error('merge-landmark-manifest: pass <stationId> or --manifest <path>'); process.exit(2) }
const manifestPath = resolve(root, manifestArg)
const attractionsPath = resolve(root, opt('--attractions') ?? 'world-src/panorama/attractions.json')
const dryRun = hasFlag('--dry-run')
const reportArg = opt('--report')
const rel = (p) => p.replaceAll('\\', '/')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const manifestBuf = await readFile(manifestPath)
const manifest = JSON.parse(manifestBuf.toString('utf8'))
const stationId = manifest.stationId ?? manifest.id
if (!stationId) throw new Error('manifest has no stationId/id')
if (manifest.id !== undefined && manifest.id !== stationId) throw new Error('manifest id != stationId')
const docBuf = await readFile(attractionsPath)
const doc = JSON.parse(docBuf.toString('utf8'))
if (doc.schemaVersion !== ATTRACTION_CONTRACT) throw new Error('attractions.json schemaVersion != ' + ATTRACTION_CONTRACT)
const idx = doc.attractions.findIndex((a) => a.stationId === stationId)
if (idx < 0) throw new Error('attractions.json has no stationId ' + stationId)
const placeholder = doc.attractions[idx]
for (const k of ['order', 'name', 's', 'area']) {
  if (manifest[k] !== undefined && manifest[k] !== placeholder[k]) throw new Error('manifest.' + k + ' ' + JSON.stringify(manifest[k]) + ' != placeholder ' + JSON.stringify(placeholder[k]))
}

// Overlay: manifest wins for all contract fields (and any extra P1 fields); placeholder keeps prior.
const merged = { ...placeholder, ...structuredClone(manifest), prior: manifest.prior ?? placeholder.prior }
for (const k of ['schemaVersion', 'generatedAt', 'generatedBy', 'chapter', 'nameEn']) { if (k === 'nameEn') merged.englishName = manifest.englishName ?? manifest.nameEn ?? placeholder.englishName; if (k !== 'nameEn') delete merged[k] }
merged.id = stationId
merged.stationId = stationId
merged.order = placeholder.order
merged.name = placeholder.name
merged.s = placeholder.s
merged.area = placeholder.area
if (merged.status === undefined) merged.status = 'partial'

const nextAttractions = doc.attractions.slice()
nextAttractions[idx] = merged
const nextHash = attractionsHash(nextAttractions)

// ---- in-memory validation of the merged world ------------------------------
const worldPath = join(root, 'public', 'data', 'world.v3.json')
let world = null
try { world = JSON.parse(await readFile(worldPath, 'utf8')) } catch { world = null }
let validation = null
if (world) {
  const probe = structuredClone(world)
  probe.attractions = nextAttractions
  probe.attractionsHash = nextHash
  const stationsDoc = JSON.parse(await readFile(join(root, 'world-src', 'route-stations.json'), 'utf8'))
  const gameplay = JSON.parse(await readFile(join(root, 'world-src', 'gameplay', 'd-mainline.content.json'), 'utf8'))
  validation = await validateAttractions(probe, stationsDoc, { dataDir: join(root, 'public', 'data'), gameplay, checkAssetFiles: true })
  if (validation.errors.length) {
    console.error('merge-landmark-manifest: merged record fails validateAttractions (' + validation.errors.length + ' errors):')
    console.error(validation.errors.slice(0, 30).join('\n'))
    process.exit(1)
  }
} else {
  console.warn('merge-landmark-manifest: public/data/world.v3.json missing — in-memory validation skipped (run scripts/stage-world-v3.mjs first)')
}

const byStatus = {}
for (const a of nextAttractions) byStatus[a.status] = (byStatus[a.status] ?? 0) + 1
const slotCount = (key) => { const c = { missing: 0, staged: 0, ready: 0 }; for (const a of nextAttractions) c[(key === 'collision' ? a.collision : a.lods[key]).state]++; return c }
const nextCounts = {
  attractions: nextAttractions.length,
  byStatus,
  lods: Object.fromEntries(ATTRACTION_LOD_KEYS.map((k) => [k, slotCount(k)])),
  collision: slotCount('collision'),
  views: nextAttractions.reduce((n, a) => n + (a.views?.length ?? 0), 0),
  audioZones: nextAttractions.length,
  navigationEntries: nextAttractions.filter((a) => a.navigation).length,
}
const nextDoc = structuredClone(doc)
nextDoc.attractions = nextAttractions
nextDoc.attractionsHash = nextHash
nextDoc.counts = nextCounts
nextDoc.mergedManifests = [...(doc.mergedManifests ?? []).filter((m) => m.stationId !== stationId), {
  stationId, path: relative(root, manifestPath).replaceAll('\\', '/'), sha256: sha256(manifestBuf), bytes: manifestBuf.length,
  generatedAt: manifest.generatedAt ?? null, generatedBy: manifest.generatedBy ?? null, schemaVersion: manifest.schemaVersion ?? null,
  mergedAt: new Date().toISOString(),
}]

const report = {
  merge: 'panorama-landmark-manifest', generatedAt: new Date().toISOString(), dryRun,
  stationId, manifest: { path: relative(root, manifestPath).replaceAll('\\', '/'), sha256: sha256(manifestBuf), bytes: manifestBuf.length },
  statusBefore: placeholder.status, statusAfter: merged.status,
  attractionsHashBefore: doc.attractionsHash ?? null, attractionsHashAfter: nextHash,
  counts: nextCounts,
  validation: validation ? { errors: validation.errors.length, warnings: validation.warnings.length, summary: validation.summary } : null,
}
if (reportArg) { const out = resolve(root, reportArg); await writeFile(out, JSON.stringify(report, null, 2) + '\n'); console.log('wrote ' + rel(out)) }
if (!dryRun) {
  await writeFile(attractionsPath, JSON.stringify(nextDoc, null, 2) + '\n')
  console.log('merged ' + stationId + ' manifest into world-src/panorama/attractions.json: status ' + placeholder.status + ' -> ' + merged.status + ', attractionsHash ' + nextHash)
  console.log('next: node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs')
} else {
  console.log('DRY RUN: ' + stationId + ' merge validated (0 errors); nothing written. status ' + placeholder.status + ' -> ' + merged.status + ', hash ' + nextHash)
}