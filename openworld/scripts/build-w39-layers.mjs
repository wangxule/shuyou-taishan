/**
 * W39 (task-156) build-w39-layers.mjs — build real gameplay/audio per-cell layer docs for all 80 cells
 * and merge them + hlod into world.v4/v3/v2 (only with --apply).
 *
 * Gameplay: cell-gameplay-v1 docs from (a) W36 density-ledger points (full arc-s), (b) the gameplay
 * content documents (interactions / regions / stamps, incl. W36 route-life content), (c) derived
 * view / portal / landmark nodes from the spatial graph + attraction contract, and (d) quest stage
 * references derived from content objectives. Every node carries a source file + contentRef where
 * resolvable; contentSources[] carries sha256/bytes of each referenced file.
 * Audio: cell-audio-v1 docs resolving the active music movement (musicScore.ts), the deterministic
 * ambience mix (soundscape.ts) and the guide stations/POIs/poems assigned to the cell, each with
 * the real mp3 url + bytes + sha256 from public/audio/* manifests.
 * HLOD: world-src/layers/w39-hlod.by-cell.json (scripts/build-w39-hlod.mjs) — 80 real GLBs.
 *
 * Usage: node scripts/build-w39-layers.mjs [--apply]
 *   (without --apply: writes public/data/gameplay/cells/*, public/data/audio/cells/*,
 *    world-src/layers/w39-layers.by-cell.json, evidence/pano-w39/layers-build.json only)
 *   --apply also patches world.v4/v3/v2 and runs scripts/w39-rebind-derived.mjs.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const GP_DIR = join(DATA, 'gameplay', 'cells')
const AU_DIR = join(DATA, 'audio', 'cells')
const LAYERS = join(ROOT, 'world-src', 'layers')
const EVID = join(ROOT, 'evidence', 'pano-w39')
const APPLY = process.argv.includes('--apply')
for (const d of [GP_DIR, AU_DIR, LAYERS, EVID]) mkdirSync(d, { recursive: true })

const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const rel = (p) => p.replaceAll('\\', '/')
const r3 = (n) => Math.round(n * 1000) / 1000
const nowIso = () => new Date().toISOString()
const fileMeta = (relPath) => { const b = readFileSync(join(ROOT, relPath)); return { path: relPath, sha256: sha256Full(b), sha256_16: sha16(b), bytes: b.length } }

const world = readJson(join(DATA, 'world.v4.json'))
const spatial = readJson(join(ROOT, 'world-src', 'spatial', 'spatial-graph.json'))
const stationsDoc = readJson(join(ROOT, 'world-src', 'route-stations.json'))
const ledgerRel = 'world-src/content/w36-density-ledger.json'
const ledger = readJson(join(ROOT, ledgerRel))
const guideData = readJson(join(ROOT, 'public', 'audio', 'guide.json'))
const guideManifest = readJson(join(ROOT, 'public', 'audio', 'guide', 'manifest.json'))
const musicManifest = readJson(join(ROOT, 'public', 'audio', 'music', 'manifest.json'))
const ambManifest = readJson(join(ROOT, 'public', 'audio', 'ambience', 'manifest.json'))
const musicScore = await import('../src/audio/musicScore.ts')
const soundscape = await import('../src/audio/soundscape.ts')
const MUSIC_SECTIONS = musicScore.MUSIC_SECTIONS
const musicSectionFor = musicScore.musicSectionFor
const computeSoundscape = soundscape.computeSoundscape
const SOUNDSCAPE_LAYER_IDS = soundscape.SOUNDSCAPE_LAYER_IDS

const routesById = new Map(world.routes.map((r) => [r.id, r]))
const allCells = world.routes.flatMap((r) => r.cells.map((c) => ({ routeId: r.id, cell: c })))
const cellById = new Map(allCells.map((x) => [x.cell.id, x.cell]))

// ---------------------------------------------------------------------------
// guide geometry: s/x/y/z/tx/tz for full, stairs, street
// ---------------------------------------------------------------------------
const seriesCache = new Map()
function seriesOf(routeId) {
  if (seriesCache.has(routeId)) return seriesCache.get(routeId)
  const route = routesById.get(routeId)
  const g = readJson(join(DATA, route.guide.url))
  let out
  if (Array.isArray(g.lane?.points)) {
    const p = g.lane.points
    out = { s: p.map((x) => x[0]), x: p.map((x) => x[1]), y: p.map((x) => x[2]), z: p.map((x) => x[3]), tx: p.map((x) => x[4]), tz: p.map((x) => x[5]) }
  } else {
    out = { s: g.arrays.s, x: g.arrays.x, y: g.arrays.y, z: g.arrays.z, tx: g.arrays.tx, tz: g.arrays.tz }
  }
  seriesCache.set(routeId, out)
  return out
}
function lowerBound(a, v) { let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m } return lo }
function idxAtS(series, s) { return lowerBound(series.s, s) }
function nearestOnRoute(routeId, x, z) {
  const a = seriesOf(routeId); let bi = 0, bd = Infinity
  for (let i = 0; i < a.x.length; i++) { const dx = a.x[i] - x, dz = a.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i } }
  return { s: a.s[bi], d: Math.sqrt(bd) }
}
function cellAtS(routeId, s) {
  const r = routesById.get(routeId); const cs = r.cells
  if (s <= cs[0].s[0]) return cs[0]
  for (const c of cs) if (s >= c.s[0] && s < c.s[1]) return c
  return cs[cs.length - 1]
}
const PROJ_MAX_D = { street: 35, stairs: 30 }
function projectFullS(routeId, fullS) {
  if (routeId === 'full') return { s: fullS, cellId: cellAtS('full', fullS).id, d: 0 }
  const fg = seriesOf('full'); const i = idxAtS(fg, fullS)
  const q = nearestOnRoute(routeId, fg.x[i], fg.z[i])
  const rd = routesById.get(routeId)
  if (q.d > PROJ_MAX_D[routeId]) return null
  if (q.s < rd.sMin - 0.6 || q.s > rd.sMax + 0.6) return null
  const s = Math.max(rd.sMin, Math.min(rd.sMax - 1e-6, q.s))
  return { s, cellId: cellAtS(routeId, s).id, d: q.d }
}

// ---------------------------------------------------------------------------
// station -> cell mapping per route (full: station.s; street/stairs: nearest guide point)
// ---------------------------------------------------------------------------
const stationMapByRoute = { full: new Map(), street: new Map(), stairs: new Map() }
for (const st of stationsDoc.stations) {
  stationMapByRoute.full.set(st.id, { cellId: cellAtS('full', st.s).id, s: st.s })
  for (const rid of ['street', 'stairs']) {
    const q = nearestOnRoute(rid, st.x, st.z); const rd = routesById.get(rid)
    if (q.d <= 80 && q.s >= rd.sMin - 0.6 && q.s <= rd.sMax + 0.6) {
      const s = Math.max(rd.sMin, Math.min(rd.sMax - 1e-6, q.s))
      stationMapByRoute[rid].set(st.id, { cellId: cellAtS(rid, s).id, s, d: r3(q.d) })
    }
  }
}

// ---------------------------------------------------------------------------
// gameplay content documents (existing + W36 additions) — discrete entities with s
// ---------------------------------------------------------------------------
const contentDocs = []
const seenDoc = new Set()
function addContentDoc(relPath, doc, routeHint) {
  const g = (doc && doc.gameplay && typeof doc.gameplay === 'object' && !Array.isArray(doc.gameplay)) ? doc.gameplay : doc
  if (!g || typeof g !== 'object') return
  const hasEntities = ['interactions', 'regions', 'stamps', 'quests'].some((k) => Array.isArray(g[k]))
  if (!hasEntities) return
  if (seenDoc.has(relPath)) return
  seenDoc.add(relPath)
  const meta = fileMeta(relPath)
  contentDocs.push({ path: relPath, doc: g, raw: doc, meta, routeHint })
}
for (const f of readdirSync(join(ROOT, 'world-src', 'gameplay')).filter((x) => x.endsWith('.json')).sort()) {
  const rp = 'world-src/gameplay/' + f
  let j; try { j = readJson(join(ROOT, rp)) } catch { continue }
  addContentDoc(rp, j, f.includes('street') ? 'street' : 'full')
}
for (const f of readdirSync(join(ROOT, 'world-src', 'content')).filter((x) => x.endsWith('.json')).sort()) {
  const rp = 'world-src/content/' + f
  if (rp === ledgerRel) continue
  let j; try { j = readJson(join(ROOT, rp)) } catch { continue }
  if (Array.isArray(j.interactions) || Array.isArray(j.quests) || Array.isArray(j.stamps)) addContentDoc(rp, j, f.includes('street') ? 'street' : 'full')
}
const interactionIndex = new Map(); const regionIndex = new Map(); const stampIndex = new Map()
for (const cd of contentDocs) {
  for (const e of cd.doc.interactions ?? []) if (e && e.id) interactionIndex.set(e.id, { entity: e, file: cd.path })
  for (const e of cd.doc.regions ?? []) if (e && e.id) regionIndex.set(e.id, { entity: e, file: cd.path })
  for (const e of cd.doc.stamps ?? []) if (e && e.id) stampIndex.set(e.id, { entity: e, file: cd.path })
}

// ---------------------------------------------------------------------------
// node builders
// ---------------------------------------------------------------------------
const nodesByCell = new Map(allCells.map(({ cell }) => [cell.id, new Map()]))
function inCell(cell, s) { return typeof s === 'number' && Number.isFinite(s) && s >= cell.s[0] - 1e-6 && s <= cell.s[1] + 1e-6 }
// Boundary quantisation: authored anchors at the final station use s=9887.019 while the full arc sMax is
// 9887.018595794769 (and W36 ledger points echo that rounding). Clamp anchors within 2 cm of a cell
// edge onto the edge so the 26th-station content (riguanfeng 3 d-mainline interactions + 7 ledger
// nodes) is not dropped by the strict [s0, s1] cell bound.
const ANCHOR_EDGE_EPS = 0.02
function addNode(cell, node) {
  if (!node || !node.id) return false
  if (typeof node.s !== 'number' || !Number.isFinite(node.s)) return false
  let s = node.s
  if (s > cell.s[1] && s <= cell.s[1] + ANCHOR_EDGE_EPS) s = cell.s[1]
  else if (s < cell.s[0] && s >= cell.s[0] - ANCHOR_EDGE_EPS) s = cell.s[0]
  if (!inCell(cell, s)) return false
  const m = nodesByCell.get(cell.id)
  if (m.has(node.id)) return false
  m.set(node.id, s === node.s ? node : { ...node, s }); return true
}

// (1) W36 density-ledger points (full arc-s axis) -> full cells directly, street/stairs by geometry projection
const projectionStats = { street: { tried: 0, kept: 0, maxD: 0 }, stairs: { tried: 0, kept: 0, maxD: 0 } }
for (const p of ledger.points ?? []) {
  if (typeof p.s !== 'number' || !p.id) continue
  addNode(cellAtS('full', p.s), { ...p, s: p.s })
  for (const rid of ['street', 'stairs']) {
    projectionStats[rid].tried++
    const q = projectFullS(rid, p.s); if (!q) continue
    projectionStats[rid].kept++; projectionStats[rid].maxD = Math.max(projectionStats[rid].maxD, q.d)
    const c = cellById.get(q.cellId)
    addNode(c, { ...p, id: p.id, s: r3(q.s), sFull: p.s })
  }
}

// (2) interactions / regions / stamps from content docs (fill ids the ledger did not include)
for (const cd of contentDocs) {
  const isStreetDoc = cd.routeHint === 'street'
  for (const e of cd.doc.interactions ?? []) {
    if (!e?.id || typeof e.s !== 'number') continue
    const node = {
      id: 'int:' + e.id, category: 'do', kind: 'interaction:' + (e.kind ?? 'interact'), label: e.label ?? e.id,
      s: e.s, source: cd.path, evidence: 'design', designLevel: e.designLevel !== false,
      contentRef: { file: cd.path, collection: 'interactions', id: e.id },
      prompt: e.prompt ?? null, radiusM: e.radiusM ?? null, once: e.once === true,
      ...(e.dialogue ? { dialogue: e.dialogue } : {}),
    }
    if (!interactionIndex.has(e.id)) interactionIndex.set(e.id, { entity: e, file: cd.path })
    addNode(cellAtS(isStreetDoc ? 'street' : 'full', e.s), node)
    if (!isStreetDoc) for (const rid of ['street', 'stairs']) { const q = projectFullS(rid, e.s); if (q) addNode(cellById.get(q.cellId), node) }
  }
  for (const e of cd.doc.regions ?? []) {
    if (!e?.id || typeof e.s !== 'number') continue
    const node = { id: 'region:' + e.id, category: 'do', kind: 'region', label: e.label ?? e.id, s: e.s, source: cd.path, evidence: 'design', designLevel: e.designLevel !== false, contentRef: { file: cd.path, collection: 'regions', id: e.id }, radiusM: e.radiusM ?? null }
    addNode(cellAtS(isStreetDoc ? 'street' : 'full', e.s), node)
    if (!isStreetDoc) for (const rid of ['street', 'stairs']) { const q = projectFullS(rid, e.s); if (q) addNode(cellById.get(q.cellId), node) }
  }
  for (const e of cd.doc.stamps ?? []) {
    if (!e?.id || typeof e.s !== 'number') continue
    const node = { id: 'stamp:' + e.id, category: 'keep', kind: 'stamp', label: e.name ?? e.id, s: e.s, source: cd.path, evidence: 'design', designLevel: e.designLevel !== false, contentRef: { file: cd.path, collection: 'stamps', id: e.id }, ...(e.stationId ? { stationId: e.stationId } : {}) }
    addNode(cellAtS(isStreetDoc ? 'street' : 'full', e.s), node)
    if (!isStreetDoc) for (const rid of ['street', 'stairs']) { const q = projectFullS(rid, e.s); if (q) addNode(cellById.get(q.cellId), node) }
  }
}

// (3) derived view / landmark / portal nodes (real spatial / attraction records)
const viewNodes = []
for (const v of spatial.views?.list ?? []) {
  const st = v.stationId; if (!st) continue
  for (const rid of ['full', 'street', 'stairs']) {
    const m = stationMapByRoute[rid].get(st); if (!m) continue
    const node = { id: 'view:' + v.id, category: 'see', kind: 'viewpoint', label: v.name, s: r3(m.s), source: 'world-src/spatial/spatial-graph.json', evidence: 'derived', designLevel: true, contentRef: { file: 'world-src/spatial/spatial-graph.json', collection: 'views.list', id: v.id }, role: v.role, stationId: st }
    addNode(cellById.get(m.cellId), node)
  }
}
for (const a of world.attractions ?? []) {
  const st = a.stationId ?? a.id; if (!st) continue
  for (const rid of ['full', 'street', 'stairs']) {
    const m = stationMapByRoute[rid].get(st); if (!m) continue
    addNode(cellById.get(m.cellId), { id: 'landmark:' + a.id, category: 'see', kind: 'landmark', label: a.name, s: r3(m.s), source: 'world-src/panorama/attractions.json', evidence: 'derived', designLevel: true, contentRef: { file: 'world-src/panorama/attractions.json', collection: 'attractions', id: a.id }, stationId: st, area: a.area })
  }
}
for (const p of spatial.portals ?? []) {
  for (const cid of p.chunkIds ?? []) {
    const c = cellById.get(cid); if (!c || !inCell(c, p.s)) continue
    addNode(c, { id: 'portal:' + p.id, category: 'do', kind: 'portal:' + (p.kind ?? 'portal'), label: p.name ?? p.id, s: p.s, source: 'world-src/spatial/spatial-graph.json', evidence: 'derived', designLevel: true, contentRef: { file: 'world-src/spatial/spatial-graph.json', collection: 'portals', id: p.id }, passable: p.passable !== false })
  }
}

// (4) resolve contentRef for ledger-derived nodes when the source entity is indexed
for (const { cell } of allCells) {
  for (const node of nodesByCell.get(cell.id).values()) {
    if (node.contentRef) continue
    const id = String(node.id)
    if (id.startsWith('int:')) { const k = id.slice(4); const e = interactionIndex.get(k); if (e) node.contentRef = { file: e.file, collection: 'interactions', id: k } }
    else if (id.startsWith('station:')) { const k = id.slice(8); if (stationsDoc.stations.some((x) => x.id === k)) node.contentRef = { file: 'world-src/route-stations.json', collection: 'stations', id: k } }
    else if (id.startsWith('audio:poi.')) { const k = id.slice(6); if (guideData.pois.some((x) => x.id === k)) node.contentRef = { file: 'world-src/audio/taishan-guide.json', collection: 'pois', id: k } }
    else if (id.startsWith('audio.station:')) { const k = id.slice(14); if (guideData.stations.some((x) => x.id === k)) node.contentRef = { file: 'world-src/audio/taishan-guide.json', collection: 'stations', id: k } }
    else if (id.startsWith('poem:')) { const k = id.slice(5); if (guideData.poems.some((x) => x.id === k)) node.contentRef = { file: 'world-src/audio/taishan-guide.json', collection: 'poems', id: k } }
    else if (id.startsWith('inscription:')) { const k = id.slice(12); const hit = (contentDocs.flatMap((d) => d.doc.codex ?? [])).find((c) => c.id === 'codex.d.inscription.' + k || c.id.endsWith('.' + k)); if (hit) node.contentRef = { file: 'world-src/gameplay/d-mainline.content.json', collection: 'codex', id: hit.id } }
  }
}

// (5) quest-stage refs: a stage belongs to a cell if any objective target is a node in that cell
const targetToCells = new Map()
for (const [cid, m] of nodesByCell) {
  for (const node of m.values()) {
    const ref = node.contentRef; if (!ref) continue
    if (ref.collection === 'interactions' || ref.collection === 'regions') {
      if (!targetToCells.has(ref.id)) targetToCells.set(ref.id, new Set())
      targetToCells.get(ref.id).add(cid)
    }
  }
}
const stageRefsByCell = new Map(allCells.map(({ cell }) => [cell.id, new Map()]))
for (const cd of contentDocs) {
  for (const q of cd.doc.quests ?? []) {
    if (!q || !Array.isArray(q.stages)) continue
    for (const st of q.stages) {
      const targetIds = new Set()
      for (const o of st.objectives ?? []) if (o?.target) targetIds.add(o.target)
      const hits = new Map()
      for (const t of targetIds) { const cs = targetToCells.get(t); if (!cs) continue; for (const cid of cs) { if (!hits.has(cid)) hits.set(cid, []); hits.get(cid).push(t) } }
      for (const [cid, matched] of hits) {
        const m = stageRefsByCell.get(cid); if (!m) continue
        if (!m.has(st.id)) m.set(st.id, { questId: q.id, questTitle: q.title ?? q.id, chapter: q.chapter ?? null, stageId: st.id, stageTitle: st.title ?? st.id, objectiveIds: (st.objectives ?? []).map((o) => o.id).filter(Boolean), matchedTargets: matched, source: cd.path, questSource: cd.path })
      }
    }
  }
}

// ---------------------------------------------------------------------------
// assemble gameplay docs
// ---------------------------------------------------------------------------
const gameDocByCell = new Map()
const gameLayerByCell = {}
const CATS = ['see', 'hear', 'do', 'keep']
const sourceMetaCache = new Map()
function sourceMeta(rp) { if (!sourceMetaCache.has(rp)) sourceMetaCache.set(rp, fileMeta(rp)); return sourceMetaCache.get(rp) }
// Derived binding files change during the W39 rebind itself (route-stations snapshot sha / attractions
// inputs sha). Hashing them inside the gameplay cell docs would create a hash cycle: rebind changes
// them -> cell doc changes -> world contentHash changes -> rebind changes them again. They stay
// referenced and existence-checked; their authoritative hashes live in world.panorama / snapshot.
const VOLATILE_CONTENT_SOURCES = new Set(['world-src/route-stations.json', 'world-src/panorama/attractions.json'])
const missingSourceFiles = new Set()
for (const { routeId, cell } of allCells) {
  const nodes = [...nodesByCell.get(cell.id).values()].sort((a, b) => (a.s - b.s) || String(a.id).localeCompare(String(b.id)))
  const byCategory = { see: 0, hear: 0, do: 0, keep: 0 }
  const byKind = {}
  for (const n of nodes) { byCategory[n.category] = (byCategory[n.category] ?? 0) + 1; byKind[n.kind] = (byKind[n.kind] ?? 0) + 1 }
  const usedSources = new Set()
  for (const n of nodes) {
    if (!n.source) continue
    const p = join(ROOT, n.source)
    if (existsSync(p)) { usedSources.add(n.source); sourceMeta(n.source) } else missingSourceFiles.add(n.source)
  }
  const contentSources = [...usedSources].sort().map((p) => VOLATILE_CONTENT_SOURCES.has(p) ? { path: p, volatile: true, note: 'derived binding file: existence-checked here; sha256/bytes are bound by world.panorama / route-stations snapshot (avoids a hash cycle with the W39 rebind)' } : sourceMeta(p))
  const stageRefs = [...stageRefsByCell.get(cell.id).values()]
  const doc = {
    schemaVersion: 'cell-gameplay-v1',
    cellId: cell.id, routeId, s: cell.s, title: cell.title,
    generatedAt: nowIso(), generator: 'scripts/build-w39-layers.mjs (W39 task-156)',
    designLevel: true,
    note: 'Cell gameplay content index: nodes are real references into the gameplay content documents, W36 density ledger, audio guide, spatial graph and attraction contract. Design-level copy; not surveyed anchors.',
    indexSources: [{ path: ledgerRel, ...fileMeta(ledgerRel) }],
    summary: { nodes: nodes.length, byCategory, byKind, questStages: stageRefs.length, contentRefNodes: nodes.filter((n) => n.contentRef).length, contentSources: contentSources.length },
    nodes,
    questStages: stageRefs,
    contentSources,
  }
  const buf = Buffer.from(JSON.stringify(doc, null, 1) + '\n')
  writeFileSync(join(GP_DIR, cell.id + '.gameplay.json'), buf)
  gameDocByCell.set(cell.id, doc)
  gameLayerByCell[cell.id] = {
    format: 'cell-gameplay-v1', schemaVersion: 'cell-gameplay-v1',
    bytes: buf.length,
    records: [{ schemaVersion: 'cell-gameplay-v1', url: 'gameplay/cells/' + cell.id + '.gameplay.json', bytes: buf.length, sha256: sha16(buf), sha256Full: sha256Full(buf) }],
    nodes: nodes.length, byCategory, questStages: stageRefs.length,
    contentRefNodes: doc.summary.contentRefNodes,
    note: 'Per-cell gameplay content index (cell-gameplay-v1) built from the W36 density ledger + gameplay content + spatial root; every node references a real source record.',
  }
}

// ---------------------------------------------------------------------------
// audio docs: music movement + ambience mix + guide stations/POIs/poems
// ---------------------------------------------------------------------------
const musicById = new Map(musicManifest.tracks.map((t) => [t.id, t]))
const ambById = new Map(ambManifest.layers.map((l) => [l.id, l]))
const guideStationManifest = new Map(guideManifest.stations.map((s) => [s.id, s]))
const guidePoiManifest = new Map(guideManifest.pois.map((p) => [p.id, p]))
const poemsByStation = new Map()
for (const p of guideData.poems ?? []) { if (!poemsByStation.has(p.stationId)) poemsByStation.set(p.stationId, []); poemsByStation.get(p.stationId).push(p) }
const audioAssetUrl = (manifestPath) => '../' + manifestPath
function audioRef(schemaVersion, manifestPath, bytes, sha256, extra = {}) { return { schemaVersion, url: audioAssetUrl(manifestPath), bytes, sha256, ...extra } }
const audioDocByCell = new Map()
const audioLayerByCell = {}
for (const { routeId, cell } of allCells) {
  const midS = (cell.s[0] + cell.s[1]) / 2
  const sec = musicSectionFor(routeId, midS)
  const track = musicById.get(sec.id)
  if (!track) throw new Error('no music track for ' + sec.id)
  const boundariesInCell = MUSIC_SECTIONS.filter((x) => x.id !== sec.id && x.fromS > cell.s[0] && x.fromS < cell.s[1]).map((x) => x.fromS)
  const music = {
    sectionId: sec.id, chapter: sec.chapter, title: sec.title, titleEn: sec.titleEn, mood: sec.mood,
    fromS: sec.fromS, toS: sec.toS, bpm: sec.bpm, key: sec.key, loopSec: sec.loopSec, palette: sec.palette,
    crossfadeMs: musicScore.MUSIC_CROSSFADE_MS,
    crossesBoundary: boundariesInCell.length > 0, boundariesInCell,
    track: audioRef('audio-music-1', track.file, track.bytes, track.sha256, { id: track.id, title: track.title, loopSec: track.loopSec, bpm: track.bpm, key: track.key }),
  }
  const ctx = { routeId, s: midS, hour: 10, wind: 0.35, weather: 'clear', season: 'spring' }
  const mix = computeSoundscape(ctx)
  const ambience = {
    context: ctx, mix: mix.layers, active: mix.active, summary: mix.summary,
    layers: SOUNDSCAPE_LAYER_IDS.map((id) => { const l = ambById.get(id); if (!l) throw new Error('missing ambience ' + id); return audioRef('audio-ambience-1', l.file, l.bytes, l.sha256, { id, title: l.title, loopSec: l.loopSec, gain: r3(mix.layers[id] ?? 0) }) }),
  }
  // guide stations mapped to this cell on this route
  const stationIdsHere = [...stationMapByRoute[routeId].entries()].filter(([, m]) => m.cellId === cell.id).map(([id]) => id)
  const guideStations = []; const guidePois = []; const guidePoems = []
  for (const sid of stationIdsHere) {
    const sm = guideStationManifest.get(sid); if (sm) {
      guideStations.push({ id: sid, name: sm.name, title: sm.title, stationS: r3(stationMapByRoute[routeId].get(sid).s), radiusM: sm.radiusM, durationSec: sm.durationSec, cueCount: sm.cues?.length ?? 0, poemIds: guideData.stations.find((x) => x.id === sid)?.poemIds ?? [], audio: audioRef('audio-guide-1', sm.audio, sm.bytes, sm.sha256) })
    }
    for (const pm of guideManifest.pois ?? []) if (pm.stationId === sid) {
      guidePois.push({ id: pm.id, name: pm.name, kind: pm.kind, title: pm.title, stationId: sid, radiusM: pm.radiusM, durationSec: pm.durationSec, cueCount: pm.cues?.length ?? 0, audio: audioRef('audio-guide-1', pm.audio, pm.bytes, pm.sha256) })
    }
    for (const po of poemsByStation.get(sid) ?? []) guidePoems.push({ id: po.id, stationId: sid, title: po.title, author: po.author, dynasty: po.dynasty, text: po.text, note: po.note ?? null, sourceRefs: po.sourceRefs ?? [] })
  }
  const doc = {
    schemaVersion: 'cell-audio-v1', cellId: cell.id, routeId, s: cell.s, title: cell.title,
    generatedAt: nowIso(), generator: 'scripts/build-w39-layers.mjs (W39 task-156)', designLevel: true,
    note: 'Cell audio plan: music movement from src/audio/musicScore.ts (arc-s), deterministic ambience mix from src/audio/soundscape.ts at the stated representative context, and the guide stations/POIs/poems assigned to this cell. All mp3 refs carry real url/bytes/sha256 from public/audio manifests.',
    music, ambience,
    guide: { stations: guideStations, pois: guidePois, poems: guidePoems, autoGuide: guideData.autoGuide ?? null },
    summary: { guideStations: guideStations.length, guidePois: guidePois.length, poems: guidePoems.length, activeAmbience: ambience.active.length, musicSection: sec.id },
  }
  const buf = Buffer.from(JSON.stringify(doc, null, 1) + '\n')
  writeFileSync(join(AU_DIR, cell.id + '.audio.json'), buf)
  audioDocByCell.set(cell.id, doc)
  audioLayerByCell[cell.id] = {
    format: 'cell-audio-v1', schemaVersion: 'cell-audio-v1',
    bytes: buf.length,
    records: [{ schemaVersion: 'cell-audio-v1', url: 'audio/cells/' + cell.id + '.audio.json', bytes: buf.length, sha256: sha16(buf), sha256Full: sha256Full(buf) }],
    musicSection: sec.id, musicTitle: sec.title,
    guideStations: guideStations.length, guidePois: guidePois.length, poems: guidePoems.length,
    activeAmbience: ambience.active,
    note: 'Per-cell audio plan (cell-audio-v1): music movement + ambience mix + guide/poems with real mp3 asset refs (url/bytes/sha256).',
  }
}

// ---------------------------------------------------------------------------
// hlod layer from build-w39-hlod output
// ---------------------------------------------------------------------------
const hlodDoc = readJson(join(LAYERS, 'w39-hlod.by-cell.json'))
if (hlodDoc.cellCount !== allCells.length || Object.keys(hlodDoc.cells).length !== allCells.length) throw new Error('hlod by-cell count mismatch')
const hlodLayerByCell = hlodDoc.cells

// ---------------------------------------------------------------------------
// report + by-cell layer pack
// ---------------------------------------------------------------------------
let emptyCells = []; let minNodes = Infinity; let maxNodes = 0; const catTotals = { see: 0, hear: 0, do: 0, keep: 0 }; let totalNodes = 0; let questStages = 0; let contentRefNodes = 0
for (const { cell } of allCells) { const d = gameDocByCell.get(cell.id); if (!d.nodes.length) emptyCells.push(cell.id); minNodes = Math.min(minNodes, d.nodes.length); maxNodes = Math.max(maxNodes, d.nodes.length); totalNodes += d.nodes.length; questStages += d.questStages.length; contentRefNodes += d.summary.contentRefNodes; for (const k of CATS) catTotals[k] += d.summary.byCategory[k] ?? 0 }
const pack = { schemaVersion: 'w39-layers-by-cell-1', generatedAt: nowIso(), generator: 'scripts/build-w39-layers.mjs', baseWorldContentHash: world.contentHash, ledgerPath: ledgerRel, ledgerSha256: fileMeta(ledgerRel).sha256, cells: {} }
for (const { cell } of allCells) pack.cells[cell.id] = { gameplay: gameLayerByCell[cell.id], audio: audioLayerByCell[cell.id], hlod: hlodLayerByCell[cell.id] }
writeFileSync(join(LAYERS, 'w39-layers.by-cell.json'), JSON.stringify(pack, null, 1) + '\n')
const buildReport = {
  schemaVersion: 'w39-layers-build-1', generatedAt: nowIso(), baseWorldContentHash: world.contentHash, applied: APPLY,
  cells: allCells.length, gameplay: { nodes: totalNodes, minNodes, maxNodes, byCategory: catTotals, questStages, contentRefNodes, emptyCells, missingSourceFiles: [...missingSourceFiles] },
  audio: { docs: audioDocByCell.size, guideStations: [...audioDocByCell.values()].reduce((n, d) => n + d.guide.stations.length, 0), guidePois: [...audioDocByCell.values()].reduce((n, d) => n + d.guide.pois.length, 0), poems: [...audioDocByCell.values()].reduce((n, d) => n + d.guide.poems.length, 0) },
  hlod: { cells: Object.keys(hlodLayerByCell).length, byCellSha16: sha16(readFileSync(join(LAYERS, 'w39-hlod.by-cell.json'))) },
  projectionStats,
  sources: { ledger: fileMeta(ledgerRel), contentDocs: contentDocs.map((d) => ({ path: d.path, sha256: d.meta.sha256, bytes: d.meta.bytes })) },
  layerPackSha16: sha16(readFileSync(join(LAYERS, 'w39-layers.by-cell.json'))),
}
writeFileSync(join(EVID, 'layers-build.json'), JSON.stringify(buildReport, null, 2) + '\n')
console.log('[w39-layers] cells', allCells.length, 'gameplay nodes', totalNodes, 'min/max', minNodes, maxNodes, 'empty', emptyCells.length, JSON.stringify(emptyCells.slice(0, 20)))
console.log('[w39-layers] byCategory', JSON.stringify(catTotals), 'questStages', questStages, 'contentRefNodes', contentRefNodes, 'missingSources', missingSourceFiles.size)
console.log('[w39-layers] audio guide stations/pois/poems', buildReport.audio.guideStations, buildReport.audio.guidePois, buildReport.audio.poems, 'projection', JSON.stringify(projectionStats))
if (emptyCells.length) console.warn('[w39-layers] WARNING: ' + emptyCells.length + ' cells have zero gameplay nodes:', emptyCells.join(','))

if (APPLY) {
  const { execFileSync } = await import('node:child_process')
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'apply-w39-layers.mjs')], { stdio: 'inherit', cwd: ROOT })
}
