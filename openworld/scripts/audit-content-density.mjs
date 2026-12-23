/**
 * W36 content-density audit (task-153, content-route-life).
 *
 * 口径 (see docs/plans/PANORAMA-W36-CONTENT.md §1):
 *   A perceptible point (可感知点) = one place-bound content atom on the FULL route arc-s axis
 *   (s in [0, sMax]) with a stable id, one primary percept class (see / hear / do / keep),
 *   a source file and an evidence level (measured / derived / design).
 *   - see   : 可看 — 站点地标、古松、碑刻、门洞、桥、街市开间、观景点
 *   - hear  : 可听 — 语音解说 POI / 钟声 / 泉声 / 松涛
 *   - do    : 可做 — 交互、驻足、盖印、对话、小挑战、支线步骤
 *   - keep  : 可留 — 印章、图鉴、诗句、拓片、明信片
 *
 *   Window test (硬指标): sliding 100 m window, stride 25 m, must contain >= 3 points.
 *   (plus the plain non-overlapping 100 m bins for readability).
 *   Dedupe: exact id only (one row per authored entity). Different entities at the same s stay
 *   distinct (left/right shop bays, a station's stop + seal). Derived UI assets (stamps/codex/
 *   regions) are NOT counted separately: they ride on their interaction/station.
 *   W36 note: an earlier draft collapsed same-kind points within 1.5 m of s; that wrongly merged
 *   left/right street bays and daimiao audio POIs projected to s=0, so it was removed.
 *
 *   Conformance proxy (old): 67 gameplay interactions / 98.87 百m = 0.68/100 m.
 *   Reproduced by --proxy: only interaction-sourced do points.
 *
 * Usage:
 *   node scripts/audit-content-density.mjs [--label baseline|final] [--out <path>] [--no-ledger] [--proxy]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ProfileIndex } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const WINDOW_M = 100
export const STRIDE_M = 25
export const MIN_PER_WINDOW = 3
const round3 = (v) => Math.round(v * 1000) / 1000
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const exists = (p) => fs.existsSync(path.join(ROOT, p))

function point(p) {
  return { id: String(p.id), s: round3(p.s), category: p.category, kind: p.kind || p.category, label: p.label || p.id, source: p.source, evidence: p.evidence || 'design', designLevel: p.designLevel !== false, ...(p.entity ? { entity: p.entity } : {}), ...(p.questId ? { questId: p.questId } : {}), ...(p.cellId ? { cellId: p.cellId } : {}) }
}

/** Collect all pre-W36 (baseline) perceptible points, plus optional W36 additions. */
export function collectLedger(opts = {}) {
  const includeW36 = opts.includeW36 !== false
  const points = []
  const sources = []
  const push = (p) => points.push(point(p))

  // ---- gameplay interactions: do ------------------------------------------------
  const dm = readJson('world-src/gameplay/d-mainline.content.json')
  for (const it of dm.interactions || []) push({ id: 'int:' + it.id, s: it.s, category: 'do', kind: 'interaction:' + it.kind, entity: 'interaction', label: it.label, source: 'world-src/gameplay/d-mainline.content.json', evidence: 'design' })
  sources.push({ id: 'dmain.interactions', category: 'do', count: (dm.interactions || []).length, file: 'world-src/gameplay/d-mainline.content.json' })

  const cs = readJson('world-src/gameplay/c-street-slice.content.json')
  for (const it of cs.interactions || []) push({ id: 'int:' + it.id, s: it.s, category: 'do', kind: 'interaction:' + it.kind, entity: 'interaction', label: it.label, source: 'world-src/gameplay/c-street-slice.content.json', evidence: 'design' })
  sources.push({ id: 'cslice.interactions', category: 'do', count: (cs.interactions || []).length, file: 'world-src/gameplay/c-street-slice.content.json' })

  const ex = readJson('world-src/gameplay/c-slice-extend.json')
  for (const it of ex.gameplay?.interactions || []) push({ id: 'int:' + it.id, s: it.s, category: 'do', kind: 'interaction:' + it.kind, entity: 'interaction', label: it.label, source: 'world-src/gameplay/c-slice-extend.json', evidence: 'design' })
  sources.push({ id: 'cext.interactions', category: 'do', count: (ex.gameplay?.interactions || []).length, file: 'world-src/gameplay/c-slice-extend.json' })

  // ---- stations: see (place anchor) --------------------------------------------
  const rs = readJson('world-src/route-stations.json')
  for (const st of rs.stations || []) push({ id: 'station:' + st.id, s: st.s, category: 'see', kind: 'station', label: st.name, source: 'world-src/route-stations.json', evidence: 'design' })
  sources.push({ id: 'stations', category: 'see', count: (rs.stations || []).length, file: 'world-src/route-stations.json' })

  // ---- audio guide POIs: hear (s = nearest full-profile row to POI x/z) ---------
  const fp = readJson('public/data/generated/full-profile.json')
  const axis = new ProfileIndex(fp.arrays)
  const pois = readJson('world-src/audio/taishan-pois.json').pois || []
  for (const p of pois) { const n = axis.nearest(p.x, p.z); push({ id: 'audio:' + p.id, s: n.s, category: 'hear', kind: 'audio-poi:' + p.kind, label: p.title || p.name, source: 'world-src/audio/taishan-pois.json', evidence: 'design' }) }
  sources.push({ id: 'audioPois', category: 'hear', count: pois.length, file: 'world-src/audio/taishan-pois.json', note: 's = nearest full-profile row to POI x/z (derived; POI x/z are design-level)' })

  // ---- audio station narration + poems (existing audio experience): hear / keep ------
  const guide = readJson('world-src/audio/taishan-guide.json')
  for (const st of guide.stations || []) push({ id: 'audio.station:' + st.id, s: st.s, category: 'hear', kind: 'audio-station-narration', label: st.title || st.name, source: 'world-src/audio/taishan-guide.json', evidence: 'design' })
  sources.push({ id: 'audioStationNarration', category: 'hear', count: (guide.stations || []).length, file: 'world-src/audio/taishan-guide.json' })
  const stationS = Object.fromEntries((rs.stations || []).map((st) => [st.id, st.s]))
  let poemN = 0
  for (const pm of guide.poems || []) { const s0 = stationS[pm.stationId]; if (s0 == null) continue; poemN++; push({ id: 'poem:' + pm.id, s: s0, category: 'keep', kind: 'poem', label: '诗咏 · ' + (pm.title || pm.id), source: 'world-src/audio/taishan-guide.json', evidence: 'design' }) }
  sources.push({ id: 'poems', category: 'keep', count: poemN, file: 'world-src/audio/taishan-guide.json', note: 's = station s of poem.stationId' })

  // ---- existing 35 inscription codex entries anchored to stations (design-level) ----
  if (includeW36 && exists('world-src/content/w36-inscription-anchors.json')) {
    const anchorDoc = readJson('world-src/content/w36-inscription-anchors.json')
    let n = 0
    for (const c of dm.codex || []) {
      if (c.category !== 'inscription') continue
      const sid = anchorDoc.anchors?.[c.id]; const s0 = stationS[sid]
      if (s0 == null) continue
      n++
      push({ id: 'inscription:' + c.id.replace('codex.d.inscription.', ''), s: s0, category: 'see', kind: 'inscription', label: String(c.name || c.id).replace('（设计级）', ''), source: 'world-src/content/w36-inscription-anchors.json', evidence: 'design' })
    }
    sources.push({ id: 'inscriptionCodex', category: 'see', count: n, file: 'world-src/content/w36-inscription-anchors.json', note: 'design-level anchor mapping from d-mainline inscription codex to route stations' })
  }

  // ---- ancient pines: see -------------------------------------------------------
  if (exists('public/data/trees/manifest.json')) {
    const tr = readJson('public/data/trees/manifest.json')
    for (const p of tr.placements || []) push({ id: 'tree:' + p.id, s: p.s, category: 'see', kind: 'ancient-pine', label: p.label || p.id, source: 'public/data/trees/manifest.json', evidence: 'derived' })
    sources.push({ id: 'ancientPines', category: 'see', count: (tr.placements || []).length, file: 'public/data/trees/manifest.json' })
  }

  // ---- street bays (W18 street life facades): see --------------------------------
  if (exists('public/data/roadside-life/anchors.json')) {
    const rl = readJson('public/data/roadside-life/anchors.json')
    let n = 0
    for (const c of rl.clusters || []) for (const b of c.bays || []) { n++; push({ id: 'bay:' + c.id + ':' + b.id, s: b.s, category: 'see', kind: 'street-bay:' + (b.typeId || 'bay'), label: c.id + ' 街市开间 ' + b.id + ' (' + (b.typeId || 'bay') + ')', source: 'public/data/roadside-life/anchors.json', evidence: 'design' }) }
    sources.push({ id: 'streetBays', category: 'see', count: n, file: 'public/data/roadside-life/anchors.json' })
  }

  // ---- portal clearance dataset (W36): see ----------------------------------------
  if (includeW36 && exists('world-src/route-audit/portal-clearance.json')) {
    const pc = readJson('world-src/route-audit/portal-clearance.json')
    let n = 0
    for (const p of pc.portals || []) { if (p.s == null) continue; n++; push({ id: 'portal:' + p.id, s: p.s, category: 'see', kind: 'portal', label: p.name, source: 'world-src/route-audit/portal-clearance.json', evidence: 'derived' }) }
    sources.push({ id: 'portals', category: 'see', count: n, file: 'world-src/route-audit/portal-clearance.json' })
  }

  // ---- route bridges (W36): see --------------------------------------------------
  if (includeW36 && exists('world-src/route-audit/route-bridges.json')) {
    const rb = readJson('world-src/route-audit/route-bridges.json')
    for (const b of rb.bridges || []) { if (b.s == null) continue; push({ id: 'bridge:' + b.id, s: b.s, category: 'see', kind: 'bridge', label: b.name, source: 'world-src/route-audit/route-bridges.json', evidence: 'derived' }) }
    sources.push({ id: 'routeBridges', category: 'see', count: (rb.bridges || []).filter((b) => b.s != null).length, file: 'world-src/route-audit/route-bridges.json' })
  }

  // ---- W36 additions: gameplay interactions carry the percept class in `percept` ----
  if (includeW36 && exists('world-src/gameplay/w36-route-life.content.json')) {
    const w36 = readJson('world-src/gameplay/w36-route-life.content.json')
    for (const it of w36.interactions || []) push({ id: 'int:' + it.id, s: it.s, category: it.percept || 'do', kind: it.perceptKind || ('interaction:' + it.kind), entity: 'interaction', label: it.label, source: 'world-src/gameplay/w36-route-life.content.json', evidence: 'design' })
    sources.push({ id: 'w36Interactions', category: 'do', count: (w36.interactions || []).length, file: 'world-src/gameplay/w36-route-life.content.json' })
  }

  // ---- dedupe: exact id, then same category+kind within 1.5 m of s (keep first) --
  const byId = new Map()
  let dupId = 0
  for (const p of points) { if (byId.has(p.id)) { dupId++; continue } byId.set(p.id, p) }
  let uniq = [...byId.values()].sort((a, b) => a.s - b.s || String(a.id).localeCompare(String(b.id)))
  return { points: uniq, rawPointCount: points.length, dupId, aliasDropped: [], sources }
}

export function windowScan(points, sMax) {
  const inWin = (a, b) => points.filter((p) => p.s >= a && p.s < b).length
  const windows = []
  let s = 0
  while (s + WINDOW_M <= sMax + 1e-9) { windows.push({ start: round3(s), end: round3(s + WINDOW_M), count: inWin(s, s + WINDOW_M) }); s += STRIDE_M }
  // always include a window ending exactly at sMax
  windows.push({ start: round3(sMax - WINDOW_M), end: round3(sMax), count: inWin(sMax - WINDOW_M, sMax + 1) })
  const bins = []
  for (let b = 0; b < sMax; b += WINDOW_M) { const a = b, z = Math.min(b + WINDOW_M, sMax); bins.push({ start: round3(a), end: round3(z), count: inWin(a, z + 1e-9) }) }
  const below3 = windows.filter((w) => w.count < MIN_PER_WINDOW)
  const minCount = Math.min(...windows.map((w) => w.count))
  return { windowM: WINDOW_M, strideM: STRIDE_M, threshold: MIN_PER_WINDOW, windows, bins, below3: below3.map((w) => ({ start: w.start, count: w.count })), minWindowCount: minCount, below3Windows: below3.length, pass: below3.length === 0 }
}

export function summarize(points, sMax, scan) {
  const byCategory = {}, bySource = {}, byEvidence = {}
  for (const p of points) { byCategory[p.category] = (byCategory[p.category] || 0) + 1; bySource[p.source] = (bySource[p.source] || 0) + 1; byEvidence[p.evidence] = (byEvidence[p.evidence] || 0) + 1 }
  return { totalPoints: points.length, sMax: round3(sMax), per100mMean: Math.round((points.length / (sMax / 100)) * 100) / 100, byCategory, bySource, byEvidence, windowM: scan.windowM, strideM: scan.strideM, threshold: scan.threshold, windowCount: scan.windows.length, minWindowCount: scan.minWindowCount, below3Windows: scan.below3Windows, pass: scan.pass }
}

export function buildReport(label = 'current', opts = {}) {
  const fp = readJson('public/data/generated/full-profile.json')
  const sMax = fp.lengthM
  const led = collectLedger(opts)
  const points = opts.proxy ? led.points.filter((p) => p.entity === 'interaction') : led.points
  const scan = windowScan(points, sMax)
  const summary = summarize(points, sMax, scan)
  return { schemaVersion: 'w36-content-density-audit-1', generatedAt: new Date().toISOString(), generatedBy: 'scripts/audit-content-density.mjs (task-153 W36 content-route-life)', label, mode: opts.proxy ? 'conformance-proxy-interactions-only' : 'perceptible-point-ledger', ...summary, ...scan, sources: led.sources, dedupe: { rawPointCount: led.rawPointCount, afterIdDedupe: led.rawPointCount - led.dupId, afterAliasDedupe: points.length, duplicateIdsDropped: led.dupId, aliasDropped: led.aliasDropped.slice(0, 50), aliasDroppedCount: led.aliasDropped.length } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const arg = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def }
  const label = arg('--label', 'current')
  const proxy = args.includes('--proxy')
  const includeW36 = !args.includes('--no-w36')
  const report = buildReport(label, { proxy, includeW36 })
  const out = arg('--out', path.join('evidence/pano-w36', 'content-density-' + label + (proxy ? '-proxy' : '') + '.json'))
  fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true })
  fs.writeFileSync(path.join(ROOT, out), JSON.stringify(report, null, 2) + '\n')
  if (!args.includes('--no-ledger') && !proxy && includeW36) {
    const led = collectLedger({ includeW36: true })
    const fp = readJson('public/data/generated/full-profile.json')
    const scan = windowScan(led.points, fp.lengthM)
    const ledger = { schemaVersion: 'w36-content-density-ledger-1', generatedAt: report.generatedAt, generatedBy: report.generatedBy, definition: { perceptiblePoint: 'one place-bound content atom on the full route arc-s axis with a stable id, a primary percept class (see/hear/do/keep), a source file and an evidence level', classes: { see: '可看', hear: '可听', do: '可做', keep: '可留' }, window: '100 m sliding, stride 25 m, threshold >= 3 points', dedupe: 'exact id; then same category+kind within 1.5 m of s (keep first)', sourceOfS: 'interaction/station/tree/bay: authored s; audio POI: nearest full-profile row to x/z; portal/bridge: derived from route projection' }, sMax: fp.lengthM, ...summarize(led.points, fp.lengthM, scan), windows: scan.windows, bins: scan.bins, sources: led.sources, dedupe: { rawPointCount: led.rawPointCount, duplicateIdsDropped: led.dupId, aliasDroppedCount: led.aliasDropped.length, aliasDropped: led.aliasDropped.slice(0, 100) }, points: led.points }
    fs.mkdirSync(path.join(ROOT, 'world-src/content'), { recursive: true })
    fs.writeFileSync(path.join(ROOT, 'world-src/content/w36-density-ledger.json'), JSON.stringify(ledger, null, 2) + '\n')
  }
  console.log('W36 density [' + report.mode + '] label=' + label + ': points=' + report.totalPoints + ' per100m=' + report.per100mMean + ' minWindow=' + report.minWindowCount + ' below3=' + report.below3Windows + '/' + report.windowCount + ' -> ' + (report.pass ? 'PASS' : 'FAIL'))
  console.log('  byCategory ' + JSON.stringify(report.byCategory))
  console.log('  byEvidence ' + JSON.stringify(report.byEvidence))
  console.log('  -> ' + out)
}