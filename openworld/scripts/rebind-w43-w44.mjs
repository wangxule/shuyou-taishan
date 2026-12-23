#!/usr/bin/env node
/**
 * W43/W44 derived rebind: after the union/world rebuild + guandimiao shift + shoulder visuals,
 * re-bind the derived data that references changed source files:
 *   - world.sources (dedupe W44 source entries; refresh bytes/sha from disk)
 *   - guandimiao HLOD records (hlod.glb bytes change after the left shift)
 *   - gameplay cell docs contentSources (spatial-graph sha changed after W43/W44 union rebuild) →
 *     per-cell gameplay layer record sha/bytes → stats.gameplayBytes → cell.contentHash → contentHash
 * Then (separate commands): rebind-nav-loop → rebind-min → w23-sync-panorama → pwa-chapters.
 *
 * Usage: node scripts/rebind-w43-w44.mjs [--write]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha(b).slice(0, 16)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const report = { schemaVersion: 'pano-w43-w44-rebind-1', generatedAt: new Date().toISOString(), write: WRITE }
const w2 = readJson(path.join(DATA, 'world.v2.json'))
const w3 = readJson(path.join(DATA, 'world.v3.json'))
const w4 = readJson(path.join(DATA, 'world.v4.json'))
const routes = w4.routes

// ---- 1. world.sources: dedupe by id, refresh bytes/sha from disk ------------------------------
const srcMap = new Map()
for (const s of w4.sources || []) srcMap.set(s.id, s)
let srcFixed = 0
for (const s of srcMap.values()) {
  if (!s.path) continue
  const p = path.join(ROOT, s.path); if (!fs.existsSync(p)) continue
  const b = fs.readFileSync(p)
  if (s.bytes !== b.length || s.sha256 !== sha16(b)) { s.bytes = b.length; s.sha256 = sha16(b); srcFixed++ }
}
const sources = [...srcMap.values()]
report.sources = { count: sources.length, fixed: srcFixed, ids: sources.slice(-5).map((s) => s.id) }

// ---- 2. guandimiao HLOD record after left shift ----------------------------------------------
const gm = w4.attractions.find((a) => a.stationId === 'guandimiao')
const hlod = gm.lods.hlod
let hlodFixed = 0
for (const r of routes) for (const cell of r.cells) {
  const hl = cell.layers?.hlod; if (!hl?.records) continue
  for (const rec of hl.records) {
    if (rec.url !== 'landmarks/guandimiao/hlod.glb') continue
    const d = hlod.bytes - rec.bytes
    rec.bytes = hlod.bytes; rec.sha256 = hlod.sha256; rec.sha256Full = hlod.sha256Full
    hl.bytes = (hl.bytes || 0) + d
    cell.stats = { ...(cell.stats || {}), hlodBytes: (cell.stats?.hlodBytes || 0) + d }
    hlodFixed++
  }
}
report.guandimiaoHlod = { fixed: hlodFixed, bytes: hlod.bytes, sha16: hlod.sha256 }

// ---- 3. gameplay contentSources → layer record → cell stats → contentHash --------------------
let gpDocs = 0, gsFields = 0
for (const r of routes) for (const cell of r.cells) {
  const gl = cell.layers?.gameplay; if (!gl?.records?.length) continue
  const rec = gl.records[0]; const p = path.join(DATA, rec.url)
  const doc = readJson(p); let changed = false
  for (const cs of doc.contentSources || []) {
    if (!cs.path) continue
    const fp = path.join(ROOT, cs.path); if (!fs.existsSync(fp)) continue
    const b = fs.readFileSync(fp); const h = sha(b)
    if (cs.bytes !== b.length || cs.sha256 !== h) { cs.bytes = b.length; cs.sha256 = h; if ('sha256_16' in cs) cs.sha256_16 = h.slice(0, 16); changed = true; gsFields++ }
  }
  if (!changed) continue
  const buf = Buffer.from(JSON.stringify(doc))
  if (WRITE) fs.writeFileSync(p, buf)
  const h = sha(buf)
  const db = buf.length - rec.bytes
  rec.bytes = buf.length; rec.sha256 = h.slice(0, 16); rec.sha256Full = h
  gl.bytes = (gl.bytes || 0) + db
  cell.stats = { ...(cell.stats || {}), gameplayBytes: (cell.stats?.gameplayBytes || 0) + db }
  gpDocs++
}
report.gameplay = { docs: gpDocs, fields: gsFields }

// ---- 4. contentHash: cell.contentHash for all cells + world contentHash ---------------------
for (const r of routes) for (const cell of r.cells) cell.contentHash = sha16(Buffer.from(JSON.stringify(cell.layers)))
const contentHash = sha16(Buffer.from(JSON.stringify(routes)))
report.contentHash = contentHash
if (WRITE) {
  w4.routes = routes; w4.contentHash = contentHash; w3.routes = JSON.parse(JSON.stringify(routes)); w3.contentHash = contentHash; w2.routes = JSON.parse(JSON.stringify(routes)); w2.contentHash = contentHash
  for (const w of [w4, w3, w2]) w.sources = JSON.parse(JSON.stringify(sources))
  if (w4.w44Shoulder) { w2.w44Shoulder = JSON.parse(JSON.stringify(w4.w44Shoulder)); w3.w44Shoulder = JSON.parse(JSON.stringify(w4.w44Shoulder)) }
  fs.writeFileSync(path.join(DATA, 'world.v4.json'), JSON.stringify(w4, null, 1) + '\n')
  fs.writeFileSync(path.join(DATA, 'world.v3.json'), JSON.stringify(w3, null, 1) + '\n')
  fs.writeFileSync(path.join(DATA, 'world.v2.json'), JSON.stringify(w2, null, 1) + '\n')
  fs.writeFileSync(path.join(ROOT, 'evidence/pano-w43/rebind.json'), JSON.stringify(report, null, 2) + '\n')
}
console.log('[rebind-w43-w44]', JSON.stringify(report))