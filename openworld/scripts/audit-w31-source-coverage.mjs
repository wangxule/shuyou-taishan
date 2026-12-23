/**
 * W31 audit: source coverage before/after the walkable union.
 *
 * Counts canonical collision sources, what the union includes/excludes, and per-zone/byte coverage.
 * Reads public/data/spatial/walkable-union.json + walkable-union manifest sources + union docs.
 * Writes evidence/pano-w31/source-audit.json (read-only otherwise).
 *
 * Usage: node scripts/audit-w31-source-coverage.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public', 'data')
const OUT = path.join(ROOT, 'evidence/pano-w31/source-audit.json')
const union = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'), 'utf8'))
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const raw = (p) => fs.statSync(p).size

// ---- canonical source inventory (files the legacy app loaded separately) ----------------------
const legacy = { routeCollision: [], terrain: [], landmark: [], cityStreet: [], streetCMainline: [], boundaryWallProxies: 0 }
for (const rel of ['collision', 'landscape/terrain-collision']) {
  const dir = path.join(DATA, rel)
  for (const f of fs.readdirSync(dir)) { if (!f.endsWith('.json')) continue; if (f === 'terrain-collision.json') continue; const p = path.join(dir, f); const d = readJson(p)
    if (rel === 'collision') legacy.routeCollision.push({ file: rel + '/' + f, bytes: raw(p), proxies: d.proxies?.length ?? 0 })
    else legacy.terrain.push({ file: rel + '/' + f, bytes: raw(p), proxies: d.proxies?.length ?? 0 })
  }
}
for (const id of fs.readdirSync(path.join(DATA, 'landmarks'))) { const p = path.join(DATA, 'landmarks', id, 'collision.json'); if (!fs.existsSync(p)) continue; const d = readJson(p); legacy.landmark.push({ file: 'landmarks/' + id + '/collision.json', bytes: raw(p), proxies: d.proxies.length }); legacy.boundaryWallProxies += d.proxies.filter((x) => x.kind === 'landmark-boundary-wall').length }
for (const f of fs.readdirSync(path.join(DATA, 'city-street/colliders'))) { const p = path.join(DATA, 'city-street/colliders', f); const d = readJson(p); legacy.cityStreet.push({ file: 'city-street/colliders/' + f, bytes: raw(p), proxies: d.proxies.length }) }
for (const f of fs.readdirSync(path.join(DATA, 'street-c-mainline/colliders'))) { const p = path.join(DATA, 'street-c-mainline/colliders', f); const d = readJson(p); legacy.streetCMainline.push({ file: 'street-c-mainline/colliders/' + f, bytes: raw(p), proxies: d.proxies.length }) }

const sum = (arr, k) => arr.reduce((n, x) => n + x[k], 0)
const legacySummary = Object.fromEntries(Object.entries(legacy).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, { docs: v.length, proxies: sum(v, 'proxies'), bytes: sum(v, 'bytes') }]))
legacySummary.boundaryWallProxies = legacy.boundaryWallProxies

// ---- union breakdown --------------------------------------------------------------------------
const zones = {}
const kinds = {}
for (const c of union.chunks) {
  zones[c.zone] = zones[c.zone] || { chunks: 0, proxies: 0, triangles: 0, bytes: 0 }
  zones[c.zone].chunks++; zones[c.zone].proxies += c.proxies; zones[c.zone].triangles += c.triangles; zones[c.zone].bytes += c.doc.bytes
  const d = readJson(path.join(DATA, c.doc.url))
  for (const p of d.proxies) kinds[p.kind] = (kinds[p.kind] || 0) + 1
}
const sourcesByFamily = {}
for (const s of union.sources) { const f = s.family.split(':')[0]; sourcesByFamily[f] = sourcesByFamily[f] || { docs: 0, bytes: 0 }; sourcesByFamily[f].docs++; sourcesByFamily[f].bytes += s.bytes }

const audit = {
  schemaVersion: 'pano-w31-source-audit-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/audit-w31-source-coverage.mjs',
  unionContentHash: union.contentHash,
  legacySources: legacySummary,
  union: { chunks: union.chunks.length, zones, proxies: union.totals.proxies, triangles: union.totals.triangles, bytes: union.totals.bytes, byFamily: union.totals.byFamily, bySemantic: union.totals.bySemantic },
  unionSources: sourcesByFamily,
  kinds,
  exclusions: union.exclusion,
  patches: union.patches,
  portalMasks: { total: union.portalMasks.length, street: union.portalMasks.filter((m) => m.kind === 'street-portal').length, gates: union.portalMasks.filter((m) => m.kind === 'gate-corridor-mask').length },
  portalMaskCuts: union.portalMaskCuts,
  coverage: { fullChunks: union.chunks.filter((c) => c.zone === 'full').length, streetChunks: union.chunks.filter((c) => c.zone === 'street').length, stairsChunks: union.chunks.filter((c) => c.zone === 'stairs').length },
  notes: [
    'Canonical collision sources replaced by union: route collision docs (80 incl. street/stairs), W9 terrain corridor, 26 landmark collisions, W4 city-street, W18 street-C mainline.',
    'landmark-boundary-wall (1378 proxies, W25 retired invisible walls) is excluded from the union.',
    'collision-candidate/ is design candidate data, not read.',
    'Legacy street zone union = street route docs + street-C mainline only (full-alignment terrain/landmark excluded: they lift the old street guide 0.65-1.12 m and stalled autopilot).',
  ],
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(audit, null, 2) + '\n')
console.log('source-audit →', path.relative(ROOT, OUT))
console.log('legacy:', JSON.stringify(legacySummary))
console.log('zones:', JSON.stringify(zones))
console.log('kinds:', JSON.stringify(kinds).slice(0, 800))
