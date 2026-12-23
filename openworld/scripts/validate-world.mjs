/**
 * Offline validator for the world.v2 contract (and the world.v3 additive attraction block).
 * Pure read-only (writes only an optional report).
 * Usage: node scripts/validate-world.mjs [--world path] [--data-dir dir] [--stations path] [--report path]
 *
 * Defaults validate the canonical snapshot (public/data/world.v2.json). --world / --data-dir /
 * --stations let a staged or partially switched (S4) manifest be validated without touching
 * canonical. The route-stations snapshot binds world.contentHash, so a staged manifest needs a
 * --stations copy whose snapshot.worldV2.contentHash is the staged hash.
 */
import { createHash } from 'node:crypto'
import { stat, readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { navSourceProjection } from './build-nav-graph.mjs'
import { musicSectionFor } from '../src/audio/musicScore.ts'
import { computeSoundscape, SOUNDSCAPE_LAYER_IDS } from '../src/audio/soundscape.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const usage = [
  'Usage: node scripts/validate-world.mjs [options]',
  '',
  'Options:',
  '  --world <path>     world.v2 manifest to validate (default: public/data/world.v2.json)',
  '  --data-dir <dir>   base dir for record urls (default: dirname of the world manifest)',
  '  --stations <path>  route-stations snapshot to bind (default: world-src/route-stations.json)',
  '  --report <path>    write the machine-readable JSON report to this path',
  '  -h, --help         show this help',
].join('\n')
function argValue(flag) {
  const i = argv.indexOf(flag)
  if (i < 0) return null
  const v = argv[i + 1]
  if (v === undefined || v.startsWith('--')) { console.error('validate-world: missing value for ' + flag + '\n' + usage); process.exit(2) }
  return v
}
if (argv.includes('--help') || argv.includes('-h')) { console.log(usage); process.exit(0) }
const worldPath = resolve(argValue('--world') ?? join(root, 'public', 'data', 'world.v2.json'))
const dataDir = resolve(argValue('--data-dir') ?? dirname(worldPath))
const stationsPath = resolve(argValue('--stations') ?? join(root, 'world-src', 'route-stations.json'))
const reportArg = argValue('--report')
const errors = []
const warnings = []
const err = (m) => errors.push(m)
const warn = (m) => warnings.push(m)
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const sha256FullBuf = (b) => createHash('sha256').update(b).digest('hex')
const isStr = (v) => typeof v === 'string' && v.length > 0
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const world = JSON.parse(await readFile(worldPath, 'utf8'))
const isWorldV4 = world.schemaVersion === 'world.v4'
const isWorldV3 = world.schemaVersion === 'world.v3' || isWorldV4

if (world.schemaVersion !== 'world.v2' && world.schemaVersion !== 'world.v3' && !isWorldV4) err('schemaVersion must be world.v2, world.v3 or world.v4, got: ' + world.schemaVersion)
if (!isWorldV3 && ('attractions' in world || 'attractionsHash' in world || 'panorama' in world)) err('world.v2 must not carry attractions/attractionsHash/panorama (use schemaVersion world.v3)')
if (isWorldV3 && !Array.isArray(world.attractions)) err('world.v3: attractions[] missing')
if (isWorldV3 && !isStr(world.attractionsHash)) err('world.v3: attractionsHash missing')
if (isWorldV3 && !world.panorama) err('world.v3: panorama{} provenance block missing')
if (!isStr(world.worldId)) err('worldId missing')
if (!Array.isArray(world.routes) || !world.routes.length) err('routes[] empty')
if (!Array.isArray(world.sources) || !world.sources.length) err('sources[] empty')
if (!Array.isArray(world.decisions) || !world.decisions.length) err('decisions[] empty')
if (world.contentHash !== sha(JSON.stringify(world.routes ?? []))) err('world.contentHash mismatch (routes changed without rebuild or manifest edited)')
if (isWorldV4) {
  if (world.walkableUnion?.active !== true) err('world.v4: walkableUnion.active must be true (W31 union seam)')
  if (!isStr(world.walkableUnion?.contentHash)) err('world.v4: walkableUnion.contentHash missing')
  if (world.spatial?.unionContentHash !== world.walkableUnion?.contentHash) err('world.v4: spatial.unionContentHash != walkableUnion.contentHash')
}
// W39 six-layer mode: any world that delivers a gameplay/audio/hlod layer is validated as a
// complete six-layer world (all 80 cells); old pre-W39 snapshots (b3/b4) keep the legacy warning.
const sixLayerMode = isWorldV4 || (world.routes ?? []).some((r) => (r.cells ?? []).some((c) => c.layers?.gameplay || c.layers?.audio || c.layers?.hlod))

// world.v3 = world.v2 + additive attractions fields. The B4 nav manifests hash the nav-free
// world.v2 source. For v3 the projection must therefore drop the v3 additions and restore
// schemaVersion world.v2; stage-world-v3 appends the v3 keys after the canonical keys, so
// the projection text is byte-identical to the canonical world.v2 nav source (same sha256).
function navProjectionSource(w, v3) {
  // W37: the top-level `interiors` block (6 interior cells) is not part of the route nav source;
  // strip it so the existing B4 nav manifests (world projection without interiors) stay valid.
  const { interiors, ...base } = w
  if (!v3) return base
  const { attractions, attractionsHash, panorama, ...rest } = base
  return { ...rest, schemaVersion: 'world.v2' }
}

const fileCache = new Map()
async function readAsset(rec, label) {
  if (!isStr(rec?.url)) { err(label + ': missing url'); return null }
  const path = resolve(dataDir, rec.url)
  let st
  try { st = await stat(path) } catch { err(label + ': file missing ' + rec.url); return null }
  if (st.size !== rec.bytes) err(`${label}: bytes ${rec.bytes} != actual ${st.size} (${rec.url})`)
  let buf = fileCache.get(path)
  if (!buf) { buf = await readFile(path); fileCache.set(path, buf) }
  if (rec.sha256 !== sha(buf)) err(`${label}: sha256 mismatch (${rec.url})`)
  if (!isStr(rec.schemaVersion)) err(`${label}: schemaVersion missing`)
  return buf
}

// Source ledger: the source file must still hash to the recorded value.
for (const s of world.sources ?? []) {
  if (!isStr(s.id) || !isStr(s.path)) { err('source entry missing id/path'); continue }
  if (!isStr(s.license)) err('source ' + s.id + ': license missing')
  if (!isStr(s.confidence)) err('source ' + s.id + ': confidence missing')
  let buf
  try { buf = await readFile(resolve(root, s.path)) } catch { err('source ' + s.id + ': file missing ' + s.path); continue }
  if (s.bytes !== buf.length) err('source ' + s.id + ': bytes mismatch')
  if (s.sha256 !== sha(buf)) err('source ' + s.id + ': sha256 mismatch')
  if (s.license === 'unreviewed') warn('source ' + s.id + ': license is unseen/unreviewed')
}

// Decisions that currently exist must remain explicitly labelled design-level.
for (const need of ['hairpin-chord-candidate', 'stairs-riser-omit']) {
  const d = (world.decisions ?? []).find((x) => x.id === need)
  if (!d) err('required candidate decision missing: ' + need)
}
// Every applied candidate decision must carry id/status/confidence in the manifest.
for (const d of world.decisions ?? []) {
  if (!isStr(d.id) || !isStr(d.status) || !isStr(d.confidence)) err('decision needs id/status/confidence: ' + JSON.stringify(d).slice(0, 120))
}

const globalCellIds = new Set()
const summaries = []
let arcLengthReport = null
for (const r of world.routes ?? []) {
  const rl = 'route ' + r.id
  if (!isStr(r.id) || !isStr(r.title) || !isStr(r.kind)) err(rl + ': id/title/kind missing')
  if (!isNum(r.sMin) || !isNum(r.sMax) || r.sMax <= r.sMin) err(rl + ': invalid sMin/sMax')
  if (!isNum(r.spawn?.s) || r.spawn.s < r.sMin || r.spawn.s > r.sMax) err(rl + ': spawn.s out of range')
  if (!Array.isArray(r.cells) || !r.cells.length) { err(rl + ': no cells'); continue }
  const guideBuf = await readAsset(r.guide, rl + '.guide')
  if (guideBuf) {
    try { JSON.parse(guideBuf.toString('utf8')) } catch { err(rl + '.guide: not JSON') }
  }
  if (r.cells[0].s?.[0] !== r.sMin) err(rl + ': first cell s0 != route sMin')
  if (r.cells[r.cells.length - 1].s?.[1] !== r.sMax) err(rl + ': last cell s1 != route sMax')
  let prevEnd = r.sMin
  let sumTris = 0, sumVisual = 0
  for (let i = 0; i < r.cells.length; i++) {
    const c = r.cells[i]
    const cl = `${rl}.${c.id}`
    if (!isStr(c.id)) { err(rl + ': cell id missing'); continue }
    if (globalCellIds.has(c.id)) err('duplicate cell id: ' + c.id)
    globalCellIds.add(c.id)
    if (c.routeId !== r.id) err(cl + ': routeId mismatch')
    if (!Array.isArray(c.s) || c.s.length !== 2 || !(c.s[0] < c.s[1])) err(cl + ': invalid s range')
    if (Math.abs(c.s[0] - prevEnd) > 1e-6) err(cl + ': gap/overlap from previous cell')
    prevEnd = c.s[1]
    if (c.contentHash !== sha(JSON.stringify(c.layers ?? {}))) err(cl + ': contentHash mismatch')
    const courtyardCell = r.id === 'full' && typeof r.courtyardSMax === 'number' && c.s[1] <= r.courtyardSMax + 1e-9
    const needLayers = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']
    for (const k of needLayers) if (!(k in (c.layers ?? {}))) err(cl + ': missing layer key ' + k)
    // W39: full-000 (岱庙 courtyard cut) delegates its visual to the daimiao landmark attraction
    // runtime (lod0/lod1/hlod loaded by the site stream); the route visual layer is null by design.
    const courtyardVisualDelegated = courtyardCell && sixLayerMode && c.layers?.visual === null
    for (const k of ['visual', 'collision']) if (!courtyardCell && !c.layers?.[k]?.records?.length) err(cl + ': required layer empty: ' + k)
    if (sixLayerMode) for (const k of needLayers) {
      if (k === 'visual' && courtyardVisualDelegated) continue
      if (c.layers?.[k] === null || c.layers?.[k] === undefined) err(cl + ': six-layer mode: layer ' + k + ' is null')
    }
    for (const [k, layer] of Object.entries(c.layers ?? {})) {
      if (layer === null) { if (!sixLayerMode) warn(cl + ': layer ' + k + ' is explicitly null (not delivered yet)'); continue }
      if (!layer.records?.length) { err(cl + ': layer ' + k + ' has no records'); continue }
      let recBytes = 0
      for (let j = 0; j < layer.records.length; j++) {
        const rec = layer.records[j]
        await readAsset(rec, `${cl}.${k}[${j}]`)
        recBytes += rec.bytes ?? 0
      }
      if (layer.bytes !== recBytes) err(cl + '.' + k + ': layer.bytes != sum(records)')
    }
    if ((c.layers?.visual?.bytes ?? 0) !== (c.stats?.visualBytes ?? 0)) err(cl + ': stats.visualBytes mismatch')
    if ((c.layers?.visual?.triangles ?? 0) !== (c.stats?.triangles ?? 0)) err(cl + ': stats.triangles mismatch')
    if (sixLayerMode) {
      if (c.layers?.gameplay && c.stats?.gameplayNodes !== c.layers.gameplay.nodes) err(cl + ': stats.gameplayNodes mismatch')
      if (c.layers?.audio && c.stats?.audioGuideStations !== c.layers.audio.guideStations) err(cl + ': stats.audioGuideStations mismatch')
      if (c.layers?.hlod && c.stats?.hlodTriangles !== c.layers.hlod.triangles) err(cl + ': stats.hlodTriangles mismatch')
      if (c.layers?.hlod && c.stats?.hlodBytes !== c.layers.hlod.bytes) err(cl + ': stats.hlodBytes mismatch')
    }
    sumTris += c.stats?.triangles ?? 0
    sumVisual += c.layers?.visual?.bytes ?? 0
  }
  summaries.push({ route: r.id, cells: r.cells.length, visualBytes: sumVisual, triangles: sumTris, s: [r.sMin, r.sMax] })
  console.log(`route ${r.id}: ${r.cells.length} cells, ${sumVisual} visual bytes, ${sumTris} triangles, s ${r.sMin}..${r.sMax}`)
}

// ---------------------------------------------------------------------------
// W39 six-layer contract (gameplay / audio / hlod): every cell must carry real, hash-bound
// layer documents, plus layer-specific checks (content refs resolve, audio mix is the real
// musicScore/soundscape answer, HLOD GLBs parse and their triangle counts are true).
// ---------------------------------------------------------------------------
let layerCoverageReport = null
if (sixLayerMode) {
  const GAMEPLAY_CATEGORIES = ['see', 'hear', 'do', 'keep']
  const jsonCache2 = new Map()
  async function jsonRel(relPath) {
    if (jsonCache2.has(relPath)) return jsonCache2.get(relPath)
    let v = null
    for (const base of [root, dataDir]) { try { v = JSON.parse(await readFile(resolve(base, relPath), 'utf8')); break } catch { /* try next base */ } }
    jsonCache2.set(relPath, v); return v
  }
  function sha256FullBuf(b) { return createHash('sha256').update(b).digest('hex') }
  const layerCounts = { visual: { nonNull: 0, delegated: 0 }, collision: { nonNull: 0 }, navigation: { nonNull: 0 }, gameplay: { nonNull: 0 }, audio: { nonNull: 0 }, hlod: { nonNull: 0 } }
  const cov = { nodes: 0, byCategory: { see: 0, hear: 0, do: 0, keep: 0 }, questStages: 0, contentRefs: 0, audioDocs: 0, guideStations: 0, guidePois: 0, poems: 0, hlodCells: 0, hlodRecords: 0, hlodTriangles: 0, hlodBytes: 0, assetRefs: 0 }
  const assetRefSeen = new Set()
  async function checkAssetRef(ref, label) {
    if (!ref || !isStr(ref.url) || !isNum(ref.bytes) || !isStr(ref.sha256)) { err(label + ': asset ref needs url/bytes/sha256'); return }
    const key = ref.url + '|' + ref.bytes + '|' + ref.sha256
    if (assetRefSeen.has(key)) return
    assetRefSeen.add(key)
    cov.assetRefs++
    let buf = null
    try { buf = await readFile(resolve(dataDir, ref.url)) } catch { err(label + ': asset missing ' + ref.url); return }
    if (buf.length !== ref.bytes) err(label + ': asset bytes ' + ref.bytes + ' != actual ' + buf.length + ' (' + ref.url + ')')
    const h = sha256FullBuf(buf)
    if (!h.startsWith(String(ref.sha256))) err(label + ': asset sha256 mismatch (' + ref.url + ')')
  }
  function collectAssetRefs(v, out) {
    if (Array.isArray(v)) { for (const x of v) collectAssetRefs(x, out) }
    else if (v && typeof v === 'object') { if (typeof v.url === 'string' && typeof v.bytes === 'number' && typeof v.sha256 === 'string') out.push(v); for (const x of Object.values(v)) collectAssetRefs(x, out) }
  }
  function glbTriangles(buf) {
    if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) return { error: 'not a GLB (bad magic)' }
    if (buf.readUInt32LE(4) !== 2) return { error: 'GLB container version != 2' }
    const jlen = buf.readUInt32LE(12)
    if (buf.readUInt32LE(16) !== 0x4e4f534a) return { error: 'first GLB chunk is not JSON' }
    let j = null
    try { j = JSON.parse(buf.slice(20, 20 + jlen).toString('utf8')) } catch (e) { return { error: 'GLB JSON parse failed: ' + e.message } }
    if (j?.asset?.version !== '2.0') return { error: 'GLB asset.version != 2.0' }
    let tris = 0, prims = 0
    for (const m of j.meshes ?? []) for (const p of m.primitives ?? []) {
      prims++
      const acc = p.indices !== undefined ? j.accessors?.[p.indices] : j.accessors?.[p.attributes?.POSITION]
      if (!acc || !isNum(acc.count)) return { error: 'GLB primitive has no readable count' }
      const mode = p.mode ?? 4
      if (mode === 4) tris += acc.count / 3
      else return { error: 'GLB primitive mode ' + mode + ' is not TRIANGLES' }
    }
    return { triangles: tris, prims, meshes: (j.meshes ?? []).length, json: j }
  }
  const refCache = new Map()
  async function resolveContentRef(ref, label) {
    if (!ref || !isStr(ref.file) || !isStr(ref.collection) || !isStr(ref.id)) { err(label + ': contentRef needs file/collection/id'); return false }
    let doc = refCache.get(ref.file)
    if (doc === undefined) { doc = await jsonRel(ref.file); refCache.set(ref.file, doc) }
    if (!doc) { err(label + ': contentRef file unreadable ' + ref.file); return false }
    let cur = doc
    for (const part of String(ref.collection).split('.')) cur = cur?.[part]
    if (!Array.isArray(cur) && doc?.gameplay) { let g2 = doc.gameplay; for (const part of String(ref.collection).split('.')) g2 = g2?.[part]; if (Array.isArray(g2)) cur = g2 }
    if (!Array.isArray(cur)) { err(label + ': contentRef collection ' + ref.collection + ' not an array in ' + ref.file); return false }
    const hit = cur.find((x) => x && x.id === ref.id)
    if (!hit) { err(label + ': contentRef target not found ' + ref.file + '#' + ref.collection + '/' + ref.id); return false }
    return true
  }
  for (const r of world.routes ?? []) for (const c of r.cells ?? []) {
    const cl = 'route ' + r.id + '.' + c.id
    for (const k of ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']) if (c.layers?.[k] != null) layerCounts[k].nonNull++
    if (c.layers?.visual === null && r.id === 'full' && typeof r.courtyardSMax === 'number' && c.s[1] <= r.courtyardSMax + 1e-9) layerCounts.visual.delegated++
    // ---- gameplay ----
    if (c.layers?.gameplay) {
      const gl = c.layers.gameplay
      if (gl.format !== 'cell-gameplay-v1') err(cl + '.gameplay: format must be cell-gameplay-v1')
      const g = await jsonRel(gl.records?.[0]?.url ?? '')
      if (!g) { err(cl + '.gameplay: layer doc unreadable') } else {
        if (g.schemaVersion !== 'cell-gameplay-v1') err(cl + '.gameplay: doc schemaVersion != cell-gameplay-v1')
        if (g.cellId !== c.id || g.routeId !== r.id) err(cl + '.gameplay: doc cellId/routeId mismatch')
        if (JSON.stringify(g.s) !== JSON.stringify(c.s)) err(cl + '.gameplay: doc s != cell s')
        if (!Array.isArray(g.nodes) || !g.nodes.length) err(cl + '.gameplay: nodes[] empty')
        if (g.summary?.nodes !== (g.nodes ?? []).length) err(cl + '.gameplay: summary.nodes != nodes.length')
        if (gl.nodes !== (g.nodes ?? []).length) err(cl + '.gameplay: layer.nodes != doc.nodes.length')
        const csPaths = new Set()
        for (const s of [...(g.contentSources ?? []), ...(g.indexSources ?? [])]) {
          if (!isStr(s?.path)) { err(cl + '.gameplay: contentSource needs path'); continue }
          csPaths.add(s.path)
          if (s.volatile === true) { try { await stat(resolve(root, s.path)) } catch { err(cl + '.gameplay: volatile contentSource missing ' + s.path) } ; continue }
          if (!isNum(s?.bytes) || !isStr(s?.sha256)) { err(cl + '.gameplay: contentSource needs path/bytes/sha256'); continue }
          let buf = null
          try { buf = await readFile(resolve(root, s.path)) } catch { err(cl + '.gameplay: contentSource missing ' + s.path); continue }
          if (buf.length !== s.bytes) err(cl + '.gameplay: contentSource bytes mismatch ' + s.path)
          if (sha256FullBuf(buf) !== s.sha256) err(cl + '.gameplay: contentSource sha256 mismatch ' + s.path)
        }
        const ids = new Set(); const cats = { see: 0, hear: 0, do: 0, keep: 0 }
        for (const n of g.nodes ?? []) {
          const nl = cl + '.gameplay node ' + JSON.stringify(n?.id)
          if (!isStr(n?.id) || !isStr(n?.label) || !isStr(n?.kind) || !isStr(n?.source)) { err(nl + ': needs id/label/kind/source'); continue }
          if (ids.has(n.id)) err(nl + ': duplicate node id')
          ids.add(n.id)
          if (!GAMEPLAY_CATEGORIES.includes(n.category)) err(nl + ': bad category ' + n.category)
          else cats[n.category]++
          if (!isNum(n.s) || n.s < c.s[0] - 1e-6 || n.s > c.s[1] + 1e-6) err(nl + ': s ' + n.s + ' outside cell s ' + JSON.stringify(c.s))
          if (!csPaths.has(n.source)) err(nl + ': source not declared in contentSources: ' + n.source)
          if (n.contentRef) { const ok = await resolveContentRef(n.contentRef, nl); if (ok) cov.contentRefs++ }
        }
        for (const k of GAMEPLAY_CATEGORIES) if ((g.summary?.byCategory?.[k] ?? 0) !== cats[k]) err(cl + '.gameplay: summary.byCategory.' + k + ' != counted ' + cats[k])
        for (const st of g.questStages ?? []) {
          if (!isStr(st?.questId) || !isStr(st?.stageId)) { err(cl + '.gameplay: questStage needs questId/stageId'); continue }
          cov.questStages++
          const qd = await jsonRel(st.questSource ?? st.source ?? 'world-src/gameplay/d-mainline.content.json')
          const qs = qd?.quests ?? qd?.gameplay?.quests
          const q = Array.isArray(qs) ? qs.find((x) => x.id === st.questId) : null
          if (!q) err(cl + '.gameplay: questStage quest not found ' + st.questId)
          else if (!(q.stages ?? []).some((x) => x.id === st.stageId)) err(cl + '.gameplay: questStage stage not found ' + st.questId + '/' + st.stageId)
          for (const oid of st.objectiveIds ?? []) { const stg = (q?.stages ?? []).find((x) => x.id === st.stageId); if (stg && !(stg.objectives ?? []).some((o) => o.id === oid)) err(cl + '.gameplay: questStage objective not found ' + oid) }
        }
        cov.nodes += (g.nodes ?? []).length
        for (const k of GAMEPLAY_CATEGORIES) cov.byCategory[k] += cats[k]
      }
    }
    // ---- audio ----
    if (c.layers?.audio) {
      const al = c.layers.audio
      if (al.format !== 'cell-audio-v1') err(cl + '.audio: format must be cell-audio-v1')
      const aDoc = await jsonRel(al.records?.[0]?.url ?? '')
      if (!aDoc) { err(cl + '.audio: layer doc unreadable') } else {
        cov.audioDocs++
        if (aDoc.schemaVersion !== 'cell-audio-v1') err(cl + '.audio: doc schemaVersion != cell-audio-v1')
        if (aDoc.cellId !== c.id || aDoc.routeId !== r.id) err(cl + '.audio: doc cellId/routeId mismatch')
        if (JSON.stringify(aDoc.s) !== JSON.stringify(c.s)) err(cl + '.audio: doc s != cell s')
        const midS = (c.s[0] + c.s[1]) / 2
        const sec = musicSectionFor(r.id, midS)
        if (aDoc.music?.sectionId !== sec.id) err(cl + '.audio: music.sectionId ' + aDoc.music?.sectionId + ' != musicSectionFor(' + r.id + ',' + midS + ') ' + sec.id)
        if (aDoc.music?.track?.id !== sec.id) err(cl + '.audio: music.track.id != section ' + sec.id)
        if (al.musicSection !== sec.id) err(cl + '.audio: layer.musicSection != ' + sec.id)
        const ctx = aDoc.ambience?.context
        if (!ctx || ctx.routeId !== r.id || Math.abs((ctx.s ?? NaN) - midS) > 1e-6) err(cl + '.audio: ambience.context routeId/s mismatch')
        else {
          const mix = computeSoundscape(ctx)
          if ((aDoc.ambience?.active ?? []).join(',') !== (mix.active ?? []).join(',')) err(cl + '.audio: ambience.active != computeSoundscape active')
          for (const lid of SOUNDSCAPE_LAYER_IDS) if (Math.abs(Number(aDoc.ambience?.mix?.[lid] ?? NaN) - mix.layers[lid]) > 1e-9) err(cl + '.audio: ambience.mix.' + lid + ' != computeSoundscape at stated context')
          for (const ly of aDoc.ambience?.layers ?? []) { if (Math.abs((ly.gain ?? NaN) - mix.layers[ly.id]) > 0.0011) err(cl + '.audio: ambience layer ' + ly.id + ' gain != mix') }
        }
        if (!Array.isArray(aDoc.ambience?.layers) || aDoc.ambience.layers.length !== SOUNDSCAPE_LAYER_IDS.length) err(cl + '.audio: ambience.layers must list all ' + SOUNDSCAPE_LAYER_IDS.length + ' layers')
        const refs = []; collectAssetRefs(aDoc, refs)
        for (const ref of refs) await checkAssetRef(ref, cl + '.audio')
        cov.guideStations += aDoc.guide?.stations?.length ?? 0
        cov.guidePois += aDoc.guide?.pois?.length ?? 0
        cov.poems += aDoc.guide?.poems?.length ?? 0
        if (al.guideStations !== (aDoc.guide?.stations?.length ?? 0)) err(cl + '.audio: layer.guideStations mismatch')
        if (al.guidePois !== (aDoc.guide?.pois?.length ?? 0)) err(cl + '.audio: layer.guidePois mismatch')
        if (al.poems !== (aDoc.guide?.poems?.length ?? 0)) err(cl + '.audio: layer.poems mismatch')
      }
    }
    // ---- hlod ----
    if (c.layers?.hlod) {
      const hl = c.layers.hlod
      if (hl.format !== 'hlod-glb-set-v1') err(cl + '.hlod: format must be hlod-glb-set-v1')
      if (hl.schemaVersion !== 'cell-hlod-v1') err(cl + '.hlod: schemaVersion must be cell-hlod-v1')
      if (!Array.isArray(hl.records) || !hl.records.length) err(cl + '.hlod: records[] empty')
      else {
        let triSum = 0; let hasRibbon = false
        for (let i = 0; i < hl.records.length; i++) {
          const rec = hl.records[i]
          if (!isNum(rec.triangles)) { err(cl + '.hlod[' + i + ']: triangles missing'); continue }
          triSum += rec.triangles
          if (rec.role === 'cell-massing') hasRibbon = true
          if (rec.role === 'cell-massing' && rec.url !== 'hlod/cells/' + c.id + '.hlod.glb') err(cl + '.hlod: cell-massing url must be hlod/cells/' + c.id + '.hlod.glb')
          let buf = null
          try { buf = await readFile(resolve(dataDir, rec.url)) } catch { err(cl + '.hlod: glb missing ' + rec.url); continue }
          const g = glbTriangles(buf)
          if (g.error) err(cl + '.hlod: ' + rec.url + ': ' + g.error)
          else if (Math.abs(g.triangles - rec.triangles) > 1e-6) err(cl + '.hlod: ' + rec.url + ' triangle count ' + rec.triangles + ' != glb ' + g.triangles)
        }
        if (!hasRibbon) err(cl + '.hlod: no cell-massing record')
        if (hl.triangles !== triSum) err(cl + '.hlod: layer.triangles ' + hl.triangles + ' != sum(records) ' + triSum)
        cov.hlodCells++; cov.hlodRecords += hl.records.length; cov.hlodTriangles += triSum; cov.hlodBytes += hl.bytes ?? 0
      }
    }
  }
  const nullSlots = (() => { let n = 0; for (const r of world.routes ?? []) for (const c of r.cells ?? []) for (const k of ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']) if (c.layers?.[k] == null) n++; return n })()
  layerCoverageReport = { contract: 'six-layer-v1', sixLayerMode, cells: globalCellIds.size, layerCounts, nullSlots, delegatedVisual: layerCounts.visual.delegated, coverage: cov, allDelivered: nullSlots === layerCounts.visual.delegated }
  console.log('W39 six-layer contract: cells ' + globalCellIds.size + ' | non-null ' + ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].map((k) => k + ' ' + layerCounts[k].nonNull).join(', ') + ' | delegatedVisual ' + layerCounts.visual.delegated + ' | nullSlots ' + nullSlots)
  console.log('W39 six-layer content: gameplay nodes ' + cov.nodes + ' ' + JSON.stringify(cov.byCategory) + ', questStages ' + cov.questStages + ', contentRefs ' + cov.contentRefs + ' | audio docs ' + cov.audioDocs + ' guideStations ' + cov.guideStations + ' pois ' + cov.guidePois + ' poems ' + cov.poems + ' assetRefs ' + cov.assetRefs + ' | hlod cells ' + cov.hlodCells + ' records ' + cov.hlodRecords + ' tris ' + cov.hlodTriangles + ' bytes ' + cov.hlodBytes)
}

// ---------------------------------------------------------------------------
// B3 additive streaming contract (docs/plans/B3-streamer-v2.md section 4.4, V1-V3).
// Validates only fields that are present: the frozen pre-B3 canonical snapshot has no
// streaming additions and must stay loadable; the staged world.v2.b3.json carries them.
// ---------------------------------------------------------------------------
const B3_STREAM_LAYERS = ['gameplay', 'collision', 'navigation', 'visual', 'audio', 'hlod']
const B3_CELL_KINDS = ['route', 'plaza', 'interior', 'hlod']
for (const r of world.routes ?? []) {
  const st = r.streaming
  if (!st || typeof st !== 'object') continue
  const rl = 'route ' + r.id + ' streaming'
  if (isNum(st.lookaheadM) && st.lookaheadM < 0) err(rl + ': lookaheadM must be >= 0')
  if (st.keepBehindM !== undefined) {
    if (!isNum(st.keepBehindM) || st.keepBehindM < 0) err(rl + ': keepBehindM must be >= 0')
    if (isNum(st.unloadBehindM) && st.unloadBehindM !== st.keepBehindM) err(rl + ': keepBehindM ' + st.keepBehindM + ' != legacy unloadBehindM ' + st.unloadBehindM)
  }
  if (st.maxConcurrent !== undefined && (!Number.isInteger(st.maxConcurrent) || st.maxConcurrent < 1 || st.maxConcurrent > 3)) err(rl + ': maxConcurrent must be an integer in 1..3')
  for (const k of ['visualLookaheadM', 'layerTimeoutMs', 'stallAfterMs', 'evictGraceMs', 'teleportHoldMs']) {
    if (st[k] !== undefined && (!isNum(st[k]) || st[k] < 0)) err(rl + ': ' + k + ' must be >= 0')
  }
  if (st.retry !== undefined) {
    if (!st.retry || typeof st.retry !== 'object') err(rl + ': retry must be an object')
    else {
      if (st.retry.maxAttempts !== undefined && (!Number.isInteger(st.retry.maxAttempts) || st.retry.maxAttempts < 1 || st.retry.maxAttempts > 5)) err(rl + ': retry.maxAttempts must be an integer in 1..5')
      for (const k of ['baseMs', 'maxMs', 'jitter']) if (st.retry[k] !== undefined && (!isNum(st.retry[k]) || st.retry[k] < 0)) err(rl + ': retry.' + k + ' must be >= 0')
    }
  }
  if (st.budgets !== undefined) {
    if (!st.budgets || typeof st.budgets !== 'object') err(rl + ': budgets must be an object')
    else for (const k of ['maxVisualBytes', 'maxTotalBytes']) if (st.budgets[k] !== undefined && (!isNum(st.budgets[k]) || st.budgets[k] < 0)) err(rl + ': budgets.' + k + ' must be >= 0')
  }
  if (st.requiredLayers !== undefined) {
    if (!Array.isArray(st.requiredLayers) || !st.requiredLayers.length) err(rl + ': requiredLayers must be a non-empty array')
    else {
      const seen = new Set()
      for (const layer of st.requiredLayers) {
        if (!B3_STREAM_LAYERS.includes(layer)) err(rl + ': requiredLayers has unknown layer ' + JSON.stringify(layer))
        if (seen.has(layer)) err(rl + ': requiredLayers has duplicate ' + layer)
        seen.add(layer)
      }
      if (!seen.has('collision')) err(rl + ': requiredLayers must include collision')
      for (const c of r.cells ?? []) for (const layer of seen) {
        if (r.id === 'full' && layer === 'collision' && typeof r.courtyardSMax === 'number' && c.s[1] <= r.courtyardSMax + 1e-9) continue // P2 B courtyard cell: no route collision layer
        if (B3_STREAM_LAYERS.includes(layer) && !c.layers?.[layer]) err('missing-required-layer: ' + r.id + '.' + c.id + ' required layer ' + layer + ' is null')
      }
      if (seen.size === 1 && seen.has('collision')) {
        warn('legacy-steps-missing: route ' + r.id + ' declares requiredLayers ["collision"] only; gameplay/navigation gate layers are not delivered yet' + (st.legacyRequired === true ? ' (legacyRequired=true)' : ''))
      }
    }
  }
  const cellIds = new Set((r.cells ?? []).map((c) => c.id))
  for (const c of r.cells ?? []) {
    const cl = 'route ' + r.id + '.' + c.id
    if (c.kind !== undefined && !B3_CELL_KINDS.includes(c.kind)) err(cl + ': invalid kind ' + JSON.stringify(c.kind))
    if ((c.kind ?? 'route') !== 'route' && !c.bounds) err(cl + ': non-route cell needs bounds')
    if (c.bounds !== undefined) {
      const b = c.bounds
      if (!Array.isArray(b?.min) || !Array.isArray(b?.max) || b.min.length !== 3 || b.max.length !== 3 || !b.min.every(isNum) || !b.max.every(isNum)) err(cl + ': bounds must have numeric min/max[3]')
      else for (let k = 0; k < 3; k++) if (!(b.min[k] < b.max[k])) err(cl + ': bounds min must be < max on axis ' + k)
    }
    if (c.deps !== undefined) {
      if (!Array.isArray(c.deps)) err(cl + ': deps must be an array')
      else for (const d of c.deps) {
        if (d === c.id) err(cl + ': deps cannot reference itself')
        else if (!cellIds.has(d)) err(cl + ': deps references unknown cell ' + d)
      }
    }
    if (c.prefetch !== undefined) {
      for (const k of ['aheadM', 'keepBehindM']) if (c.prefetch?.[k] !== undefined && (!isNum(c.prefetch[k]) || c.prefetch[k] < 0)) err(cl + ': prefetch.' + k + ' must be >= 0')
    }
    if (c.budgets !== undefined) {
      for (const k of ['maxVisualBytes', 'maxTotalBytes']) if (c.budgets?.[k] !== undefined && (!isNum(c.budgets[k]) || c.budgets[k] < 0)) err(cl + ': budgets.' + k + ' must be >= 0')
    }
  }
  // deps cycle check (same-route only, DFS colours)
  const color = new Map()
  const visit = (id) => {
    const state = color.get(id) ?? 0
    if (state === 1) return true
    if (state === 2) return false
    color.set(id, 1)
    const cell = r.cells.find((c) => c.id === id)
    for (const d of cell?.deps ?? []) if (cellIds.has(d) && visit(d)) return true
    color.set(id, 2)
    return false
  }
  for (const c of r.cells ?? []) if (visit(c.id)) { err('route ' + r.id + ': deps cycle includes ' + c.id); break }
}

// ---------------------------------------------------------------------------
// B4 navigation contract (nav-graph-v1 route manifest + nav-cell-v1 cell layers).
// Only worlds that actually deliver navigation are validated here: the canonical
// pre-B4 snapshot has layers.navigation=null everywhere + no route.navigation
// and therefore skips this block (its validation report stays byte-identical).
// ---------------------------------------------------------------------------
let navigationReport = null
{
  const navRoutes = (world.routes ?? []).filter((r) => r.navigation || (r.cells ?? []).some((c) => c.layers?.navigation))
  const navRouteIds = new Set(navRoutes.map((r) => r.id))
  const missingNav = (world.routes ?? []).filter((r) => !navRouteIds.has(r.id)).map((r) => r.id)
  // B4 all-routes contract: once a world delivers navigation, EVERY route must deliver it
  // (full 66 + street 3 + stairs 11 = 80 cells; no route may stay on legacy collision-only).
  if (navRoutes.length > 0 && missingNav.length > 0) err('B4 all-routes navigation: route(s) missing navigation layers/metadata: ' + missingNav.join(', '))
  const reportRoutes = []
  for (const r of navRoutes) {
    const rl = 'route ' + r.id + ' navigation'
    const navCells = (r.cells ?? []).filter((c) => c.layers?.navigation)
    if (!r.navigation) { err(rl + ': route.navigation metadata missing while cells carry navigation layers'); continue }
    if (navCells.length !== (r.cells ?? []).length) {
      const missing = (r.cells ?? []).filter((c) => !c.layers?.navigation).map((c) => c.id)
      err(rl + ': navigation layer missing on ' + missing.length + ' cell(s): ' + missing.slice(0, 5).join(', '))
    }
    const nv = r.navigation
    if (nv.format !== 'nav-graph-v1') err(rl + ': route.navigation.format must be nav-graph-v1, got ' + JSON.stringify(nv.format))
    if (nv.routeId !== r.id) err(rl + ': route.navigation.routeId ' + JSON.stringify(nv.routeId) + ' != route ' + r.id)
    let man = null
    if (!nv.manifest || typeof nv.manifest !== 'object') err(rl + ': route.navigation.manifest missing')
    else {
      const manBuf = await readAsset(nv.manifest, rl + '.manifest')
      if (manBuf) {
        try { man = JSON.parse(manBuf.toString('utf8')) } catch (e) { err(rl + ': manifest is not JSON: ' + e.message) }
      }
    }
    if (man) {
      if (man.schemaVersion !== 'nav-graph-v1') err(rl + ': manifest.schemaVersion must be nav-graph-v1, got ' + JSON.stringify(man.schemaVersion))
      if (man.routeId !== r.id) err(rl + ': manifest.routeId ' + JSON.stringify(man.routeId) + ' != route ' + r.id)
      if (!Array.isArray(man.cells)) err(rl + ': manifest.cells[] missing')
      else if (man.cells.length !== r.cells.length) err(rl + ': manifest.cells length ' + man.cells.length + ' != route cell count ' + r.cells.length)
      if (!Array.isArray(man.portals)) err(rl + ': manifest.portals[] missing')
      if (!man.stats || typeof man.stats !== 'object') err(rl + ': manifest.stats missing')
      if (!Array.isArray(man.lanes) || !man.lanes.every(isNum)) err(rl + ': manifest.lanes missing/invalid')
      if (man.checks && man.checks.allPassed !== true) err(rl + ': manifest.checks.allPassed is not true')
      if (man.checks && (man.checks.connectedComponents !== 1 || man.checks.largestComponentNodes !== man.stats?.nodes)) err(rl + ': manifest.checks does not prove one fully connected component (connectedComponents=' + man.checks.connectedComponents + ', largest=' + man.checks.largestComponentNodes + ')')
      if (man.stats && Array.isArray(man.cells)) {
        const stationSum = man.cells.reduce((sum, c) => sum + (Number(c.stationCount) || 0), 0)
        if (man.stats.stations !== stationSum) err(rl + ': stats.stations ' + man.stats.stations + ' != sum(cell.stationCount) ' + stationSum)
      }
      if (nv.stats && JSON.stringify(nv.stats) !== JSON.stringify(man.stats)) err(rl + ': route.navigation.stats != manifest.stats')
      if (nv.portals !== man.stats?.portals) err(rl + ': route.navigation.portals ' + nv.portals + ' != manifest.stats.portals ' + man.stats?.portals)
      if (nv.portalEdges !== man.stats?.portalEdges) err(rl + ': route.navigation.portalEdges ' + nv.portalEdges + ' != manifest.stats.portalEdges ' + man.stats?.portalEdges)
      if (JSON.stringify(nv.lanes) !== JSON.stringify(man.lanes)) err(rl + ': route.navigation.lanes != manifest.lanes')
      // B4 nav-source projection binding: manifest.sources.world hashes the nav-free world.
      const nsrc = man.sources
      if (!nsrc || typeof nsrc !== 'object') err(rl + ': manifest.sources missing')
      else {
        let proj = null
        try { proj = navSourceProjection(navProjectionSource(world, isWorldV3)) } catch (e) { err(rl + ': nav-source projection failed: ' + e.message) }
        const sw = nsrc.world
        if (!sw || sw.sourceProjection !== 'nav-source-v1') err(rl + ': manifest.sources.world.sourceProjection must be nav-source-v1')
        else if (proj) {
          if (sw.sha256 !== proj.sha256) err(rl + ': manifest.sources.world.sha256 != nav-source projection sha256 (stale nav manifest?)')
          if (sw.bytes !== proj.bytes) err(rl + ': manifest.sources.world.bytes != nav-source projection bytes')
          if (sw.contentHash !== proj.contentHash) err(rl + ': manifest.sources.world.contentHash != nav-source projection contentHash')
        }
        if (sw && sw.routeId !== r.id) err(rl + ': manifest.sources.world.routeId != ' + r.id)
        const guideSrc = nsrc.profile ?? nsrc.lane
        if (!guideSrc || !isStr(guideSrc.sha256)) err(rl + ': manifest.sources has no profile/lane guide source sha256')
        else if (r.guide?.sha256 && !String(guideSrc.sha256).startsWith(String(r.guide.sha256))) err(rl + ': manifest.sources guide sha256 does not match route.guide.sha256')
      }
    }
    if (!man || !Array.isArray(man.cells) || man.cells.length !== r.cells.length) continue

    const navBase = isStr(nv.manifest?.url) ? String(nv.manifest.url).replace(/\/[^/]+$/, '') : null
    let blocks = 0
    let nodes = 0
    let edges = 0
    let portals = 0
    let portalEdges = 0
    const kindCounts = { along: 0, lateral: 0, diagonal: 0, portal: 0 }
    for (let i = 0; i < r.cells.length; i++) {
      const c = r.cells[i]
      const ms = man.cells[i]
      const cl = rl + '.' + c.id
      if (!ms || ms.id !== c.id) { err(cl + ': manifest cell id ' + JSON.stringify(ms?.id) + ' != ' + c.id); continue }
      if (!Array.isArray(ms.s) || ms.s[0] !== c.s[0] || ms.s[1] !== c.s[1]) { err(cl + ': manifest cell s != cell.s'); continue }
      const nl = c.layers?.navigation
      if (!nl) continue
      if (nl.format !== 'nav-cell-v1') err(cl + ': layer.format must be nav-cell-v1, got ' + JSON.stringify(nl.format))
      if (!Array.isArray(nl.records) || nl.records.length !== 1) { err(cl + ': navigation layer must carry exactly 1 record'); continue }
      const rec = nl.records[0]
      if (rec.schemaVersion !== 'nav-cell-v1') err(cl + ': record.schemaVersion must be nav-cell-v1, got ' + JSON.stringify(rec.schemaVersion))
      if (navBase && rec.url !== navBase + '/' + ms.block) err(cl + ': record.url ' + JSON.stringify(rec.url) + ' != ' + JSON.stringify(navBase + '/' + ms.block))
      if (rec.bytes !== ms.bytes || nl.bytes !== ms.bytes) err(cl + ': navigation bytes != manifest cell bytes ' + ms.bytes)
      if (rec.sha256 !== String(ms.sha256).slice(0, 16)) err(cl + ': record.sha256 != manifest cell sha256 (16-hex prefix)')
      if (rec.sha256Full !== undefined && rec.sha256Full !== ms.sha256) err(cl + ': record.sha256Full != manifest cell sha256')
      const blockPath = resolve(dataDir, rec.url)
      const blockBuf = fileCache.get(blockPath)
      let block = null
      if (blockBuf) { try { block = JSON.parse(blockBuf.toString('utf8')) } catch (e) { err(cl + ': nav block is not JSON: ' + e.message) } }
      else err(cl + ': nav block bytes were not read (record ' + rec.url + ')')
      if (!block) continue
      if (block.schemaVersion !== 'nav-cell-v1') err(cl + ': block.schemaVersion must be nav-cell-v1')
      if (block.routeId !== r.id) err(cl + ': block.routeId ' + JSON.stringify(block.routeId) + ' != ' + r.id)
      if (block.cellId !== c.id) err(cl + ': block.cellId ' + JSON.stringify(block.cellId) + ' != ' + c.id)
      if (!Array.isArray(block.s) || block.s[0] !== c.s[0] || block.s[1] !== c.s[1]) err(cl + ': block.s != cell.s')
      if (!Array.isArray(block.lanes) || !Array.isArray(man.lanes) || block.lanes.length !== man.lanes.length || block.lanes.some((v, j) => v !== man.lanes[j])) err(cl + ': block.lanes != manifest.lanes')
      if (nl.lanes !== undefined && (!Array.isArray(nl.lanes) || nl.lanes.length !== block.lanes.length || nl.lanes.some((v, j) => v !== block.lanes[j]))) err(cl + ': layer.lanes != block.lanes')
      const bnodes = Array.isArray(block.nodes) ? block.nodes : []
      const bedges = Array.isArray(block.edges) ? block.edges : []
      if (!bnodes.length) err(cl + ': nav block has no nodes')
      if (block.firstNodeId !== ms.firstNodeId || nl.firstNodeId !== ms.firstNodeId) err(cl + ': firstNodeId mismatch (block/layer/manifest)')
      if (ms.lastNodeId !== ms.firstNodeId + bnodes.length - 1) err(cl + ': manifest lastNodeId != firstNodeId + nodeCount - 1')
      if (nl.lastNodeId !== ms.lastNodeId) err(cl + ': layer.lastNodeId != manifest lastNodeId')
      if (bnodes.length !== ms.nodeCount || nl.nodes !== ms.nodeCount) err(cl + ': node count mismatch (block ' + bnodes.length + ', layer ' + nl.nodes + ', manifest ' + ms.nodeCount + ')')
      if (bedges.length !== ms.edgeCount || nl.edges !== ms.edgeCount) err(cl + ': edge count mismatch (block ' + bedges.length + ', layer ' + nl.edges + ', manifest ' + ms.edgeCount + ')')
      let badNodes = 0
      for (let j = 0; j < bnodes.length; j++) {
        const nd = bnodes[j]
        if (!nd || nd.id !== block.firstNodeId + j || !isNum(nd.x) || !isNum(nd.y) || !isNum(nd.z) || !isNum(nd.s) || !Number.isInteger(nd.lane) || nd.lane < 0 || nd.lane >= block.lanes.length) badNodes++
      }
      if (badNodes) err(cl + ': ' + badNodes + ' nav node(s) with non-contiguous id / non-finite xyzs / bad lane')
      let badEdges = 0
      const lo = block.firstNodeId
      const hi = block.firstNodeId + bnodes.length - 1
      for (const e of bedges) {
        if (!Array.isArray(e) || e.length !== 4) { badEdges++; continue }
        const [from, to, cost, kind] = e
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < lo || to > hi || from >= to) { badEdges++; continue }
        if (!isNum(cost) || !(cost > 0)) { badEdges++; continue }
        if (kind !== 'along' && kind !== 'lateral' && kind !== 'diagonal') { badEdges++; continue }
        kindCounts[kind] += 1
      }
      if (badEdges) err(cl + ': ' + badEdges + ' invalid nav edge(s) (from<to, endpoint range, positive cost, intra-cell kind)')
      blocks += 1
      nodes += bnodes.length
      edges += bedges.length
    }

    portalEdges = 0
    if (Array.isArray(man.portals)) {
      portals = man.portals.length
      if (portals !== r.cells.length - 1) err(rl + ': portal count ' + portals + ' != cell count - 1 ' + (r.cells.length - 1))
      for (let k = 0; k < man.portals.length; k++) {
        const p = man.portals[k]
        const pl = rl + '.portal[' + k + ']'
        if (!p || p.fromCell !== r.cells[k].id || p.toCell !== r.cells[k + 1].id) { err(pl + ': fromCell/toCell must be consecutive cells ' + r.cells[k].id + ' -> ' + r.cells[k + 1].id); continue }
        if (p.s !== r.cells[k].s[1]) err(pl + ': s ' + p.s + ' != boundary ' + r.cells[k].s[1])
        if (!Array.isArray(p.fromNodeIds) || p.fromNodeIds.length !== 3 || !Array.isArray(p.toNodeIds) || p.toNodeIds.length !== 3) { err(pl + ': boundary rings must be 3 node ids'); continue }
        if (!Array.isArray(p.edges) || p.edges.length !== 7) { err(pl + ': expected 7 portal edges, got ' + (p.edges?.length ?? 'none')); continue }
        const fromSet = new Set(p.fromNodeIds)
        const toSet = new Set(p.toNodeIds)
        for (const e of p.edges) {
          if (!Array.isArray(e) || e.length !== 3) { err(pl + ': malformed portal edge'); continue }
          if (!fromSet.has(e[0]) || !toSet.has(e[1]) || !isNum(e[2]) || !(e[2] > 0)) err(pl + ': portal edge endpoints/cost invalid: ' + JSON.stringify(e))
          portalEdges += 1
        }
      }
      kindCounts.portal = portalEdges
    }

    if (man.stats) {
      const st = man.stats
      if (st.cells !== r.cells.length) err(rl + ': stats.cells ' + st.cells + ' != ' + r.cells.length)
      if (st.nodes !== nodes) err(rl + ': stats.nodes ' + st.nodes + ' != ' + nodes)
      if (st.edges !== edges + portalEdges) err(rl + ': stats.edges ' + st.edges + ' != ' + (edges + portalEdges))
      if (st.portals !== portals) err(rl + ': stats.portals ' + st.portals + ' != ' + portals)
      if (st.portalEdges !== portalEdges) err(rl + ': stats.portalEdges ' + st.portalEdges + ' != ' + portalEdges)
      if (st.edgesByKind) {
        for (const k of Object.keys(kindCounts)) if (st.edgesByKind[k] !== kindCounts[k]) err(rl + ': stats.edgesByKind.' + k + ' ' + st.edgesByKind[k] + ' != ' + kindCounts[k])
      }
    }
    const rr = { route: r.id, blocks, nodes, edges, portals, portalEdges, edgesByKind: kindCounts, manifest: nv.manifest }
    reportRoutes.push(rr)
    console.log('B4 navigation contract: ' + r.id + ' PASS - ' + blocks + ' nav-cell-v1 blocks, ' + nodes + ' nodes, ' + edges + ' intra-cell edges, ' + portals + ' portals (' + portalEdges + ' portal edges); manifest ' + nv.manifest?.sha256)
  }
  if (reportRoutes.length) navigationReport = { contract: 'nav-graph-v1', routes: reportRoutes }
}

// G2 arc-length contract for the full guide (B1, 2026-12-19).
// `full` is the only route whose s is arc length: s[i] must equal the cumulative
// horizontal (x,z) distance along the candidate centreline, and every collision
// cell must carry its s rows in that same s domain. Two collision formats are
// accepted, decided per cell so an S4 partial cutover (some routes v1, some
// legacy) validates without switching canonical:
//   * collider-proxy-v1: the arc-length rows are the ground ramp's shape.rows.s;
//     doc.s must equal cell s and the ramp must span the cell ± overlapM (clipped
//     to the route ends), staying inside the ±1.25 m boundary window.
//   * legacy: col.data.s with sRange == cell s (the pre-B2 contract).
// Street/stairs keep their raw-s slices.
// ---------------------------------------------------------------------------
{
  const full = (world.routes ?? []).find((r) => r.id === 'full')
  if (!full?.guide?.url) err('G2 arc-length: full route guide missing')
  else {
    let g = null
    try { g = JSON.parse(await readFile(resolve(dataDir, full.guide.url), 'utf8')) } catch (e) { err('G2 arc-length: cannot read full guide: ' + e.message) }
    if (g) {
      const A = g.arrays ?? {}
      const N = Array.isArray(A.s) ? A.s.length : 0
      if (N < 2 || A.x?.length !== N || A.z?.length !== N) err('G2 arc-length: full guide arrays missing/mismatched')
      else {
        if (A.s[0] !== full.sMin) err(`G2 arc-length: guide s[0]=${A.s[0]} != route sMin ${full.sMin}`)
        if (A.s[N - 1] !== full.sMax) err(`G2 arc-length: guide sMax=${A.s[N - 1]} != route sMax ${full.sMax}`)
        if (g.lengthM !== full.sMax) err(`G2 arc-length: guide lengthM ${g.lengthM} != route sMax ${full.sMax}`)
        let horiz = 0, maxGap = 0, gapViol = 0, nonMono = 0, zeroLen = 0
        for (let i = 1; i < N; i++) {
          const h = Math.hypot(A.x[i] - A.x[i - 1], A.z[i] - A.z[i - 1])
          horiz += h
          const d = Math.abs((A.s[i] - A.s[i - 1]) - h)
          if (d > maxGap) maxGap = d
          if (d > 1e-6) gapViol++
          if (A.s[i] < A.s[i - 1]) nonMono++
          if (h < 1e-6) zeroLen++
        }
        if (gapViol) err(`G2 arc-length: ${gapViol} steps with |ds - horizontal| > 1e-6 (max ${maxGap})`)
        if (nonMono) err(`G2 arc-length: ${nonMono} non-monotonic s steps`)
        if (Math.abs(horiz - (full.sMax - full.sMin)) > 1e-4) err(`G2 arc-length: horizontal length ${horiz} != s span ${full.sMax - full.sMin}`)
        let cellCount = 0, collRows = 0, collViol = 0
        const collisionFormats = {}
        for (const c of full.cells ?? []) {
          if (typeof full.courtyardSMax === 'number' && c.s[1] <= full.courtyardSMax + 1e-9) continue // P2 B 岱庙去主路化: courtyard cell has no route collision
          const layer = c.layers?.collision
          const rec = layer?.records?.[0]
          if (!rec?.url) { err(`G2 arc-length: ${c.id} collision record missing`); continue }
          let col = null
          try { col = JSON.parse(await readFile(resolve(dataDir, rec.url), 'utf8')) } catch (e) { err(`G2 arc-length: ${c.id} collision unreadable: ${e.message}`); continue }
          const isV1 = layer?.format === 'collider-proxy-v1'
          const fmt = String(layer?.format ?? '(missing)')
          collisionFormats[fmt] = (collisionFormats[fmt] ?? 0) + 1
          const sLists = []
          if (isV1) {
            const docS = col.s
            if (!Array.isArray(docS) || docS.length !== 2 || Math.abs(docS[0] - c.s[0]) > 1e-9 || Math.abs(docS[1] - c.s[1]) > 1e-9) {
              err(`G2 arc-length: ${c.id} collider-proxy-v1 doc.s ${JSON.stringify(docS)} != cell s ${JSON.stringify(c.s)}`); collViol++
            }
            // W31 union: a combined walkable collider has MANY ground ramps (route ramp + landmark exit
            // connector + city-street/street-C ground + terrain trimesh). The boundary-overlap domain only
            // applies to the route's own ramp kind; the others are additive world surfaces, not the route ramp.
            const unionLayer = layer?.union !== undefined || (layer?.generator || '').includes('walkable-union')
            const routeRampKinds = new Set(['route-ground', 'street-ground', 'stair-ramp'])
            const ramps = (col.proxies ?? []).filter((p) => p?.semantic === 'ground' && p?.shape?.type === 'ramp' && (!unionLayer || routeRampKinds.has(p.kind)))
            if (!ramps.length) { if (unionLayer) continue; err(`G2 arc-length: ${c.id} collider-proxy-v1 has no ground ramp rows.s`); continue }
            for (const p of ramps) {
              const rs = p?.shape?.rows?.s
              if (!Array.isArray(rs) || !rs.length) { err(`G2 arc-length: ${c.id} ground ramp ${p.id ?? '(no id)'} has no rows.s`); continue }
              sLists.push(rs)
            }
            if (!sLists.length) continue
            // v1 rows carry the boundary overlap: expected span = cell ± overlapM, clipped to the route.
            const overlapM = isNum(layer.overlapM) ? layer.overlapM : full.streaming?.groundOverlapM
            if (isNum(overlapM)) {
              let lo = Infinity, hi = -Infinity
              for (const rs of sLists) { lo = Math.min(lo, rs[0]); hi = Math.max(hi, rs[rs.length - 1]) }
              const wantLo = Math.max(full.sMin, c.s[0] - overlapM, typeof full.courtyardSMax === 'number' ? full.courtyardSMax : -Infinity)
              const wantHi = Math.min(full.sMax, c.s[1] + overlapM)
              if (Math.abs(lo - wantLo) > 1e-6 || Math.abs(hi - wantHi) > 1e-6) {
                err(`G2 arc-length: ${c.id} ground ramp rows.s ${lo}..${hi} != boundary-overlap domain ${wantLo}..${wantHi} (overlapM ${overlapM})`); collViol++
              }
            } else warn(`G2 arc-length: ${c.id} collider-proxy-v1 layer.overlapM missing; boundary-overlap domain not checked`)
          } else {
            const cs = col?.data?.s
            if (!Array.isArray(cs) || !cs.length) { err(`G2 arc-length: ${c.id} collision has no s`); continue }
            const sr = col.sRange ?? []
            if (Math.abs(sr[0] - c.s[0]) > 1e-9 || Math.abs(sr[1] - c.s[1]) > 1e-9) { err(`G2 arc-length: ${c.id} collision sRange ${JSON.stringify(sr)} != cell s ${JSON.stringify(c.s)}`); collViol++ }
            sLists.push(cs)
          }
          for (const cs of sLists) {
            if (cs[0] < c.s[0] - 1.25 || cs[cs.length - 1] > c.s[1] + 1.25) { err(`G2 arc-length: ${c.id} collision s out of cell range ±1.25: ${cs[0]}..${cs[cs.length - 1]} vs ${c.s[0]}..${c.s[1]}`); collViol++ }
            for (let i = 1; i < cs.length; i++) if (cs[i] < cs[i - 1]) { err(`G2 arc-length: ${c.id} collision s is not monotonic`); collViol++; break }
            collRows += cs.length
          }
          cellCount++
        }
        arcLengthReport = { contract: 'g2-arc-length-1', route: 'full', sMin: full.sMin, sMax: full.sMax, rows: N, horizontalLengthM: +horiz.toFixed(3), maxAbsDeltaSMinusHorizontalM: maxGap, gapViolations: gapViol, nonMonotonicSteps: nonMono, zeroLengthSteps: zeroLen, cellsChecked: cellCount, collisionRowsChecked: collRows, collisionViolations: collViol, collisionFormats }
        if (!gapViol && !nonMono) console.log(`G2 arc-length contract: PASS - sMax ${full.sMax} == horizontal length ${horiz.toFixed(3)} m; rows ${N}; max|ds-horizontal| ${maxGap.toExponential(2)}; zero-length steps ${zeroLen}; ${cellCount} collision cells checked (${Object.entries(collisionFormats).map(([f, n]) => f + '=' + n).join(', ')}; ${collRows} s rows)`)
      }
    }
  }
}

// G5 station mapping is a first-class checked input (reads route-stations.json).
let stationDoc = null
try {
  stationDoc = JSON.parse(await readFile(stationsPath, 'utf8'))
  if (!Array.isArray(stationDoc.stations) || stationDoc.stations.length !== 26) err('route-stations: expected 26 stations')
  else if (stationDoc.snapshot?.worldV2?.contentHash !== world.contentHash) err('route-stations snapshot contentHash mismatch: ' + (stationDoc.snapshot?.worldV2?.contentHash ?? 'none') + ' vs ' + world.contentHash)
  else console.log('G5 station mapping: 26 stations bound to world contentHash ' + world.contentHash)
} catch (e) { err('route-stations: cannot read or parse ' + stationsPath + ' (' + e.message + ')') }

// Spot-check collision records carry the expected structural data (not deep semantic validation yet).
for (const r of world.routes ?? []) for (const c of r.cells ?? []) for (const [k, layer] of Object.entries(c.layers ?? {})) {
  if (!layer) continue
  for (const rec of layer.records ?? []) if (rec.url.endsWith('.json')) {
    try { JSON.parse(fileCache.get(resolve(dataDir, rec.url)).toString('utf8')) } catch { err(`${c.id}.${k}: record JSON parse failed: ${rec.url}`) }
  }
}

// ---------------------------------------------------------------------------
// world.v3 additive panorama attractions contract (PANORAMA-MASTERPLAN §2.2).
// Only worlds that declare schemaVersion world.v3 are validated here: the canonical
// world.v2 snapshot has no attractions and stays byte-identical in its report.
// Cross-field rules live in scripts/attraction-contract.mjs (shared with the P0 gate).
// ---------------------------------------------------------------------------
let attractionsReport = null
if (isWorldV3) {
  if (world.panorama?.contract !== 'panorama-attractions-1') err('world.v3: panorama.contract must be panorama-attractions-1, got ' + JSON.stringify(world.panorama?.contract))
  let gameplay = null
  try { gameplay = JSON.parse(await readFile(resolve(root, 'world-src', 'gameplay', 'd-mainline.content.json'), 'utf8')) } catch (e) { warn('world.v3: d-mainline gameplay content unreadable (' + e.message + '); gameplay id resolution skipped') }
  const { validateAttractions } = await import('./attraction-contract.mjs')
  const res = await validateAttractions(world, stationDoc, { dataDir, gameplay, checkAssetFiles: true })
  for (const e of res.errors) err(e)
  for (const w of res.warnings) warn(w)
  attractionsReport = res.summary
  console.log('world.v3 attractions contract: ' + res.summary.count + '/' + res.summary.stationCount + ' station bijection; status ' + JSON.stringify(res.summary.byStatus) + '; lod0 ' + JSON.stringify(res.summary.lodStates.lod0) + '; errors ' + res.errors.length)
  if (world.attractionsHash !== undefined && world.attractionsHash !== (await import('./attraction-contract.mjs')).attractionsHash(world.attractions ?? [])) err('world.v3: attractionsHash mismatch')
}


// ---------------------------------------------------------------------------
// W37 interior cells contract (world.interiors — schema w37-interiors-1).
// 6 stand-alone hero interior cells sit BESIDE the 80 route cells (not in route.cells):
// each has kind:'interior', host route/s, bounds, localFrame/roomLocal, door/entry/exit anchors,
// a portal record and six real layers (visual GLB / collider-proxy-v1 / nav-cell-v1 /
// cell-gameplay-v1 / cell-audio-v1 / hlod GLB). W37 geometry is validated here; deep static
// collision probing lives in scripts/audit-w37-interiors.mjs.
// ---------------------------------------------------------------------------
let interiorReport = null
if (world.interiors !== undefined) {
  const ib = world.interiors
  const iberr = (m) => err('world.interiors: ' + m)
  if (!ib || typeof ib !== 'object') iberr('must be an object')
  else {
    if (ib.schemaVersion !== 'w37-interiors-1') iberr('schemaVersion must be w37-interiors-1')
    const ibCells = Array.isArray(ib.cells) ? ib.cells : []
    if (!ibCells.length) iberr('cells[] empty')
    if (ib.contentHash !== sha(JSON.stringify(ibCells))) iberr('contentHash != sha16(JSON.stringify(cells))')
    if (Array.isArray(ib.counts)) iberr('counts must be an object')
    else if (ib.counts && (ib.counts.interiors !== ibCells.length || ib.counts.portals !== (ib.portals ?? []).length || ib.counts.anchors !== (ib.anchors ?? []).length)) iberr('counts mismatch')
    const intIds = new Set()
    const portalById = new Map((ib.portals ?? []).map((p) => [p.id, p]))
    const anchorIds = new Set((ib.anchors ?? []).map((a) => a.id))
    let intNodes = 0, intProxies = 0, intLayers = 0, intAnchors = 0
    for (const c of ibCells) {
      const cl = 'world.interiors.' + (c.id ?? '?')
      if (!isStr(c.id)) { iberr('cell id missing'); continue }
      if (intIds.has(c.id) || globalCellIds.has(c.id)) iberr(cl + ': duplicate cell id')
      intIds.add(c.id)
      if (c.kind !== 'interior') iberr(cl + ': kind must be interior')
      const route = (world.routes ?? []).find((r) => r.id === c.routeId)
      if (!route) iberr(cl + ': unknown host routeId ' + JSON.stringify(c.routeId))
      if (!Array.isArray(c.s) || c.s.length !== 2 || !(c.s[0] < c.s[1])) iberr(cl + ': invalid s')
      else if (route && (c.s[0] < route.sMin || c.s[1] > route.sMax)) iberr(cl + ': s outside host route range')
      const b = c.bounds
      if (!b || !Array.isArray(b.min) || !Array.isArray(b.max) || b.min.length !== 3 || b.max.length !== 3 || !b.min.every(isNum) || !b.max.every(isNum)) iberr(cl + ': invalid bounds')
      else for (let k = 0; k < 3; k++) if (!(b.min[k] < b.max[k])) iberr(cl + ': bounds min >= max on axis ' + k)
      const lf = c.localFrame, rl = c.roomLocal
      if (!lf || !lf.origin || lf.origin.length !== 3 || !['ux', 'uz', 'vx', 'vz', 'yawRad'].every((k) => isNum(lf[k]))) iberr(cl + ': localFrame missing/invalid')
      if (!rl || !isNum(rl.aMin) || !isNum(rl.aMax) || !isNum(rl.bMin) || !isNum(rl.bMax) || !(rl.aMin < rl.aMax) || !(rl.bMin < rl.bMax)) iberr(cl + ': roomLocal invalid')
      // anchors (door / entry / exit / center) inside bounds + in the aggregate anchors list
      const an = c.anchors
      for (const role of ['door', 'entry', 'exit', 'center']) {
        const a = an?.[role]
        if (!a || !Array.isArray(a.position) || a.position.length !== 3 || !a.position.every(isNum)) { iberr(cl + ': anchor ' + role + ' missing/invalid'); continue }
        if (b && (a.position[0] < b.min[0] || a.position[0] > b.max[0] || a.position[1] < b.min[1] || a.position[1] > b.max[1] || a.position[2] < b.min[2] || a.position[2] > b.max[2])) iberr(cl + ': anchor ' + role + ' outside bounds')
        if (a.role !== role) iberr(cl + ': anchor ' + role + ' role mismatch')
        if (!anchorIds.has(a.id)) iberr(cl + ': anchor ' + role + ' not in world.interiors.anchors')
        intAnchors++
      }
      // portal + door dimensions
      const portal = c.portal
      if (!portal || !isStr(portal.id)) iberr(cl + ': portal missing')
      else {
        const p2 = portalById.get(portal.id)
        if (!p2 || p2.cellId !== c.id) iberr(cl + ': portal not registered in world.interiors.portals')
        if (portal.passable !== true) iberr(cl + ': portal must be passable')
        if (!(portal.clearWidthM >= 1.2) || !(portal.clearHeightM >= 2.0)) iberr(cl + ': door clear size too small (' + portal.clearWidthM + ' x ' + portal.clearHeightM + ')')
        if (c.portalId !== portal.id) iberr(cl + ': portalId != portal.id')
      }
      if (!c.streaming || c.streaming.mode !== 'portal-lease') iberr(cl + ': streaming.mode must be portal-lease')
      // six layers — every one present and non-null (W39 six-layer contract for interior cells too)
      const need = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']
      for (const k of need) if (!c.layers?.[k] || !c.layers[k].records?.length) iberr(cl + ': missing/non-delivered layer ' + k)
      if (c.contentHash !== sha(JSON.stringify(c.layers ?? {}))) iberr(cl + ': contentHash != sha16(layers)')
      for (const k of need) {
        const layer = c.layers?.[k]
        if (!layer) continue
        intLayers++
        let recBytes = 0
        for (let j = 0; j < layer.records.length; j++) { await readAsset(layer.records[j], cl + '.' + k + '[' + j + ']'); recBytes += layer.records[j].bytes ?? 0 }
        if (layer.bytes !== recBytes) iberr(cl + '.' + k + ': layer.bytes != sum(records)')
      }
      if ((c.layers?.visual?.bytes ?? 0) !== (c.stats?.visualBytes ?? 0)) iberr(cl + ': stats.visualBytes mismatch')
      if ((c.layers?.visual?.triangles ?? 0) !== (c.stats?.triangles ?? 0)) iberr(cl + ': stats.triangles mismatch')
      if (c.stats?.gameplayNodes !== c.layers?.gameplay?.nodes) iberr(cl + ': stats.gameplayNodes mismatch')
      if (c.stats?.hlodTriangles !== c.layers?.hlod?.triangles || c.stats?.hlodBytes !== c.layers?.hlod?.bytes) iberr(cl + ': stats hlod mismatch')
      // ---- collision doc ----
      try {
        const cbuf = fileCache.get(resolve(dataDir, c.layers.collision.records[0].url))
        const cd = JSON.parse(cbuf.toString('utf8'))
        if (cd.schemaVersion !== 'collider-proxy-v1') iberr(cl + ': collision schemaVersion')
        if (cd.cellId !== c.id || cd.routeId !== c.routeId) iberr(cl + ': collision cellId/routeId mismatch')
        if (JSON.stringify(cd.s) !== JSON.stringify(c.s)) iberr(cl + ': collision s != cell s')
        if (cd.units !== 'm') iberr(cl + ': collision units != m')
        if (route && cd.overlapM !== route.streaming.groundOverlapM) iberr(cl + ': collision overlapM != host route groundOverlapM')
        if (!Array.isArray(cd.proxies) || !cd.proxies.length) iberr(cl + ': collision proxies empty')
        else {
          intProxies += cd.proxies.length
          if (cd.proxies.length !== c.layers.collision.proxies) iberr(cl + ': collision layer.proxies != doc.proxies.length')
          const sc = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
          for (const p of cd.proxies) { if (p.semantic in sc) sc[p.semantic]++; else iberr(cl + ': unknown collision semantic ' + p.semantic) }
          if (JSON.stringify(sc) !== JSON.stringify(c.layers.collision.semanticCounts)) iberr(cl + ': collision semanticCounts mismatch ' + JSON.stringify(sc))
          if (sc.ground < 1 || sc.solid < 10) iberr(cl + ': collision must have ground >= 1 and solid walls/furniture >= 10')
        }
        if (!Array.isArray(cd.portals) || cd.portals.length !== 1) iberr(cl + ': collision doc must carry exactly 1 portal')
        else if (cd.portals[0].id !== c.portal?.id) iberr(cl + ': collision portal id mismatch')
      } catch (e) { iberr(cl + ': collision doc unreadable (' + e.message + ')') }
      // ---- navigation block ----
      try {
        const nbuf = fileCache.get(resolve(dataDir, c.layers.navigation.records[0].url))
        const nd = JSON.parse(nbuf.toString('utf8'))
        if (nd.schemaVersion !== 'nav-cell-v1' || nd.cellId !== c.id || nd.routeId !== c.routeId) iberr(cl + ': nav block header mismatch')
        if (JSON.stringify(nd.s) !== JSON.stringify(c.s)) iberr(cl + ': nav block s != cell s')
        if (!Array.isArray(nd.nodes) || nd.nodes.length < 4) iberr(cl + ': nav block needs >=4 nodes')
        else if (nd.firstNodeId !== 0 || nd.nodes.some((n, i) => !n || n.id !== i || !isNum(n.x) || !isNum(n.y) || !isNum(n.z) || !isNum(n.s) || !Number.isInteger(n.lane))) iberr(cl + ': nav nodes invalid/non-contiguous')
        if (!Array.isArray(nd.edges) || nd.edges.length < 4) iberr(cl + ': nav block needs >=4 edges')
        else for (const e of nd.edges) if (!Array.isArray(e) || e.length !== 4 || !(e[0] < e[1]) || !(e[2] > 0) || !['along', 'lateral', 'diagonal'].includes(e[3])) iberr(cl + ': nav edge invalid ' + JSON.stringify(e))
        if (c.layers.navigation.nodes !== nd.nodes.length || c.layers.navigation.edges !== nd.edges.length) iberr(cl + ': nav layer counts != block')
      } catch (e) { iberr(cl + ': nav block unreadable (' + e.message + ')') }
      // ---- gameplay doc ----
      try {
        const gbuf = fileCache.get(resolve(dataDir, c.layers.gameplay.records[0].url))
        const g = JSON.parse(gbuf.toString('utf8'))
        if (g.schemaVersion !== 'cell-gameplay-v1' || g.cellId !== c.id || g.routeId !== c.routeId) iberr(cl + ': gameplay doc header mismatch')
        if (JSON.stringify(g.s) !== JSON.stringify(c.s)) iberr(cl + ': gameplay doc s != cell s')
        if (!Array.isArray(g.nodes) || g.nodes.length < 4) iberr(cl + ': gameplay nodes need >=4 (see/hear/do/keep)')
        else {
          intNodes += g.nodes.length
          if (g.summary?.nodes !== g.nodes.length || c.layers.gameplay.nodes !== g.nodes.length) iberr(cl + ': gameplay node counts mismatch')
          const cats = { see: 0, hear: 0, do: 0, keep: 0 }
          const csPaths = new Set((g.contentSources ?? []).map((s) => s.path))
          for (const src of g.contentSources ?? []) {
            if (!isStr(src?.path)) { iberr(cl + ': gameplay contentSource path missing'); continue }
            let sb = null; try { sb = await readFile(resolve(root, src.path)) } catch { iberr(cl + ': gameplay contentSource missing ' + src.path); continue }
            if (sb.length !== src.bytes) iberr(cl + ': gameplay contentSource bytes mismatch ' + src.path)
            if (sha256FullBuf(sb) !== src.sha256) iberr(cl + ': gameplay contentSource sha256 mismatch ' + src.path)
          }
          for (const n of g.nodes) {
            if (!isStr(n?.id) || !isStr(n?.label) || !isStr(n?.kind) || !isStr(n?.source)) { iberr(cl + ': gameplay node missing id/label/kind/source'); continue }
            if (!['see', 'hear', 'do', 'keep'].includes(n.category)) iberr(cl + ': gameplay node bad category ' + n.category)
            else cats[n.category]++
            if (!isNum(n.s) || n.s < c.s[0] - 1e-6 || n.s > c.s[1] + 1e-6) iberr(cl + ': gameplay node s outside cell s')
            if (!csPaths.has(n.source)) iberr(cl + ': gameplay node source not declared: ' + n.source)
            if (n.contentRef) {
              const rf = n.contentRef
              let rdoc = null; try { rdoc = JSON.parse(await readFile(resolve(root, rf.file), 'utf8')) } catch { /* */ }
              if (!rdoc) iberr(cl + ': gameplay contentRef file unreadable ' + rf.file)
              else { let cur = rdoc; for (const part of String(rf.collection).split('.')) cur = cur?.[part]; if (!Array.isArray(cur) || !cur.some((x) => x && x.id === rf.id)) iberr(cl + ': gameplay contentRef unresolved ' + rf.id) }
            }
          }
          for (const k of ['see', 'hear', 'do', 'keep']) if ((g.summary?.byCategory?.[k] ?? 0) !== cats[k] || (c.layers.gameplay.byCategory?.[k] ?? 0) !== cats[k]) iberr(cl + ': gameplay byCategory.' + k + ' mismatch')
        }
        for (const st of g.questStages ?? []) {
          const qd = JSON.parse(await readFile(resolve(root, st.questSource ?? st.source ?? ''), 'utf8'))
          const q = (qd.quests ?? []).find((x) => x.id === st.questId)
          if (!q) iberr(cl + ': gameplay questStage quest not found ' + st.questId)
          else if (!(q.stages ?? []).some((x) => x.id === st.stageId)) iberr(cl + ': gameplay questStage stage not found ' + st.stageId)
        }
      } catch (e) { iberr(cl + ': gameplay doc unreadable (' + e.message + ')') }
      // ---- audio doc ----
      try {
        const abuf = fileCache.get(resolve(dataDir, c.layers.audio.records[0].url))
        const ad = JSON.parse(abuf.toString('utf8'))
        if (ad.schemaVersion !== 'cell-audio-v1' || ad.cellId !== c.id || ad.routeId !== c.routeId) iberr(cl + ': audio doc header mismatch')
        if (JSON.stringify(ad.s) !== JSON.stringify(c.s)) iberr(cl + ': audio doc s != cell s')
        const midS = (c.s[0] + c.s[1]) / 2
        const sec = musicSectionFor(c.routeId, midS)
        if (ad.music?.sectionId !== sec.id || ad.music?.track?.id !== sec.id || c.layers.audio.musicSection !== sec.id) iberr(cl + ': audio music section mismatch (want ' + sec.id + ')')
        const ctx = ad.ambience?.context
        if (!ctx || ctx.routeId !== c.routeId || Math.abs((ctx.s ?? NaN) - midS) > 1e-6) iberr(cl + ': audio ambience context mismatch')
        else {
          const mix = computeSoundscape(ctx)
          if ((ad.ambience?.active ?? []).join(',') !== (mix.active ?? []).join(',')) iberr(cl + ': audio ambience.active != computeSoundscape')
          for (const lid of SOUNDSCAPE_LAYER_IDS) if (Math.abs(Number(ad.ambience?.mix?.[lid] ?? NaN) - mix.layers[lid]) > 1e-9) iberr(cl + ': audio ambience.mix.' + lid + ' mismatch')
        }
        if (!Array.isArray(ad.ambience?.layers) || ad.ambience.layers.length !== SOUNDSCAPE_LAYER_IDS.length) iberr(cl + ': audio ambience.layers must list all ' + SOUNDSCAPE_LAYER_IDS.length)
        const refs = []
        const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (typeof v.url === 'string' && typeof v.bytes === 'number' && typeof v.sha256 === 'string') refs.push(v); for (const x of Object.values(v)) walk(x) } }
        walk(ad)
        for (const rf of refs) {
          let rb = null; try { rb = await readFile(resolve(dataDir, rf.url)) } catch { iberr(cl + ': audio asset missing ' + rf.url); continue }
          if (rb.length !== rf.bytes) iberr(cl + ': audio asset bytes mismatch ' + rf.url)
          if (!createHash('sha256').update(rb).digest('hex').startsWith(String(rf.sha256))) iberr(cl + ': audio asset sha256 mismatch ' + rf.url)
        }
      } catch (e) { iberr(cl + ': audio doc unreadable (' + e.message + ')') }
      // ---- hlod glb ----
      try {
        const hrec = c.layers.hlod.records.find((r) => r.role === 'cell-massing')
        if (!hrec) iberr(cl + ': hlod has no cell-massing record')
        else {
          const hbuf = fileCache.get(resolve(dataDir, hrec.url))
          const jlen = hbuf.readUInt32LE(12)
          const hj = JSON.parse(hbuf.slice(20, 20 + jlen).toString('utf8'))
          let tris = 0
          for (const m of hj.meshes ?? []) for (const p of m.primitives ?? []) { const acc = p.indices !== undefined ? hj.accessors?.[p.indices] : hj.accessors?.[p.attributes?.POSITION]; if (acc && (p.mode ?? 4) === 4) tris += acc.count / 3 }
          if (Math.abs(tris - hrec.triangles) > 1e-6 || c.layers.hlod.triangles !== tris) iberr(cl + ': hlod GLB triangle count mismatch')
        }
      } catch (e) { iberr(cl + ': hlod GLB unreadable (' + e.message + ')') }
    }
    interiorReport = { contract: 'w37-interiors-1', cells: ibCells.length, portals: (ib.portals ?? []).length, anchors: intAnchors, layers: intLayers, contentHash: ib.contentHash, gameplayNodes: intNodes, collisionProxies: intProxies }
    console.log('W37 interiors contract: ' + ibCells.length + ' interior cells; ' + interiorReport.portals + ' portals; ' + interiorReport.anchors + ' anchors; ' + intLayers + ' layers; ' + intNodes + ' gameplay nodes; ' + intProxies + ' collision proxies; contentHash ' + ib.contentHash)
  }
}

const report = { generatedAt: world.generatedAt ?? null, validator: 'scripts/validate-world.mjs', schemaVersion: world.schemaVersion, contentHash: world.contentHash, errors, warnings, summaries, arcLength: arcLengthReport, ...(navigationReport ? { navigation: navigationReport } : {}), ...(attractionsReport ? { attractions: attractionsReport } : {}), ...(layerCoverageReport ? { layerCoverage: layerCoverageReport } : {}), ...(interiorReport ? { interiors: interiorReport } : {}) }
if (reportArg) {
  const out = resolve(root, reportArg); await mkdir(dirname(out), { recursive: true }); await writeFile(out, JSON.stringify(report, null, 2) + '\n')
}
if (warnings.length) console.log('warnings:', warnings.length, sixLayerMode ? '' : '(explicit null layers in the A-stage contract)')
if (errors.length) { console.error('WORLD V2 VALIDATION FAILED\n' + errors.slice(0, 80).join('\n')); process.exitCode = 1 }
else console.log((isWorldV4 ? 'world.v4' : isWorldV3 ? 'world.v3' : 'world.v2') + ' validation passed:', summaries.length, 'routes,', globalCellIds.size, 'cells' + (isWorldV3 ? ', ' + (attractionsReport?.count ?? 0) + ' attractions' : '') + (layerCoverageReport ? ', six-layer ' + layerCoverageReport.layerCounts.gameplay.nonNull + '/' + globalCellIds.size + ' gameplay, ' + layerCoverageReport.layerCounts.audio.nonNull + '/' + globalCellIds.size + ' audio, ' + layerCoverageReport.layerCounts.hlod.nonNull + '/' + globalCellIds.size + ' hlod (delegated visual ' + layerCoverageReport.delegatedVisual + ')' : ''))
