// W39 (task-156) unit tests: six-layer 80-cell coverage, gameplay/audio/hlod doc contracts and validator.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { musicSectionFor } from '../../src/audio/musicScore.ts'
import { computeSoundscape, SOUNDSCAPE_LAYER_IDS } from '../../src/audio/soundscape.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DATA = join(ROOT, 'public', 'data')
const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const world = readJson(join(DATA, 'world.v4.json'))
const cells = world.routes.flatMap((r) => r.cells.map((c) => ({ route: r, cell: c })))

test('W39: all 80 cells carry non-null gameplay/audio/hlod layers (visual 79 + daimiao-delegated 1)', () => {
  assert.equal(cells.length, 80)
  const counts = { visual: 0, collision: 0, navigation: 0, gameplay: 0, audio: 0, hlod: 0 }
  for (const { route, cell } of cells) for (const k of Object.keys(counts)) if (cell.layers[k] != null) counts[k]++
  assert.deepEqual(counts, { visual: 79, collision: 80, navigation: 80, gameplay: 80, audio: 80, hlod: 80 })
  const cv = cells.filter(({ route, cell }) => cell.layers.visual === null)
  assert.equal(cv.length, 1)
  assert.equal(cv[0].cell.id, 'full-000')
  assert.ok(cv[0].cell.s[1] <= cv[0].route.courtyardSMax + 1e-9)
  assert.ok(world.attractions.some((a) => a.id === 'daimiao' && a.lods?.lod0?.state === 'ready'), 'delegated daimiao visual ready')
})

test('W39: world v2/v3/v4 share contentHash; union untouched; every layer record exists with bytes/sha', () => {
  for (const f of ['world.v2.json', 'world.v3.json']) assert.equal(readJson(join(DATA, f)).contentHash, world.contentHash, f + ' contentHash')
  // Union/graph binding is checked against the files on disk (W43/W44/W26-boundary rebinds move it:
  // 790d038a -> ff9096d9 -> be8555b4 ... while the six-layer contract must stay intact).
  const unionDoc = readJson(join(DATA, 'spatial', 'walkable-union.json'))
  const unionBuf = readFileSync(join(DATA, 'spatial', 'walkable-union.json'))
  const graphBuf = readFileSync(join(ROOT, 'world-src', 'spatial', 'spatial-graph.json'))
  assert.equal(world.walkableUnion.contentHash, unionDoc.contentHash)
  assert.equal(world.spatial.unionContentHash, unionDoc.contentHash)
  assert.equal(world.walkableUnion.graphSha16, sha16(graphBuf))
  assert.equal(world.spatial.graphSha16, sha16(graphBuf))
  assert.equal(world.walkableUnion.manifestSha16, sha16(unionBuf))
  const unionIds = readJson(join(DATA, 'spatial', 'walkable-union.json')).chunks.map((c) => c.id).sort()
  assert.deepEqual(cells.map(({ cell }) => cell.id).sort(), unionIds)
  for (const { cell } of cells) {
    assert.equal(cell.contentHash, sha16(JSON.stringify(cell.layers)))
    for (const k of ['gameplay', 'audio', 'hlod']) {
      const layer = cell.layers[k]
      assert.ok(layer.records.length >= 1, cell.id + ' ' + k + ' records')
      let sum = 0
      for (const rec of layer.records) {
        const b = readFileSync(join(DATA, rec.url))
        assert.equal(b.length, rec.bytes, cell.id + ' ' + k + ' bytes ' + rec.url)
        assert.equal(sha256Full(b), rec.sha256Full, cell.id + ' ' + k + ' sha ' + rec.url)
        assert.ok(rec.schemaVersion, cell.id + ' ' + k + ' record schemaVersion')
        sum += rec.bytes
      }
      assert.equal(layer.bytes, sum, cell.id + ' ' + k + ' layer.bytes')
    }
    assert.equal(cell.stats.gameplayNodes, cell.layers.gameplay.nodes)
    assert.equal(cell.stats.hlodTriangles, cell.layers.hlod.triangles)
    assert.equal(cell.stats.audioGuideStations, cell.layers.audio.guideStations)
  }
  assert.equal(world.contentHash, sha16(JSON.stringify(world.routes)))
})

test('W39 gameplay: every cell has real content refs; all node refs resolve; quest stages resolve', () => {
  let nodes = 0, refs = 0, stages = 0
  const docs = new Map()
  const contentCache = new Map()
  function doc(rel) { if (!contentCache.has(rel)) { let ok = true; let v; try { v = readJson(join(ROOT, rel)) } catch { ok = false } contentCache.set(rel, ok ? v : null) } return contentCache.get(rel) }
  for (const { cell, route } of cells) {
    const g = readJson(join(DATA, cell.layers.gameplay.records[0].url)); docs.set(cell.id, g)
    assert.equal(g.schemaVersion, 'cell-gameplay-v1')
    assert.equal(g.cellId, cell.id)
    assert.equal(g.routeId, route.id)
    assert.deepEqual(g.s, cell.s)
    assert.ok(g.nodes.length > 0, cell.id + ' gameplay nodes empty')
    assert.equal(g.summary.nodes, g.nodes.length)
    const ids = new Set()
    const cats = { see: 0, hear: 0, do: 0, keep: 0 }
    for (const n of g.nodes) {
      assert.ok(!ids.has(n.id), cell.id + ' duplicate node ' + n.id)
      ids.add(n.id)
      assert.ok(['see', 'hear', 'do', 'keep'].includes(n.category), n.id + ' category')
      cats[n.category]++
      assert.ok(n.s >= cell.s[0] - 1e-6 && n.s <= cell.s[1] + 1e-6, n.id + ' s in cell')
      assert.ok(n.label && n.kind && n.source, n.id + ' label/kind/source')
      if (n.contentRef) {
        const d = doc(n.contentRef.file); assert.ok(d, n.id + ' contentRef file ' + n.contentRef.file)
        let cur = d; for (const part of String(n.contentRef.collection).split('.')) cur = cur?.[part]
        if (!Array.isArray(cur) && d.gameplay) { let c2 = d.gameplay; for (const part of String(n.contentRef.collection).split('.')) c2 = c2?.[part]; if (Array.isArray(c2)) cur = c2 }
        assert.ok(Array.isArray(cur) && cur.some((x) => x.id === n.contentRef.id), n.id + ' contentRef resolves')
        refs++
      }
    }
    for (const k of Object.keys(cats)) assert.equal(g.summary.byCategory[k], cats[k], cell.id + ' byCategory ' + k)
    for (const st of g.questStages) { stages++; assert.ok(st.questId && st.stageId) }
    nodes += g.nodes.length
  }
  assert.ok(nodes >= 1000, 'nodes ' + nodes)
  assert.ok(refs >= 700, 'resolved contentRefs ' + refs)
  assert.ok(stages >= 50, 'questStages ' + stages)
  assert.ok([...docs.values()].some((g) => g.nodes.some((n) => n.id === 'int:int.w36.side.bell.morning')), 'W36 side node present')
  assert.ok([...docs.values()].some((g) => g.nodes.some((n) => n.id === 'int:int.d.jingshiyu.seal')), 'd-mainline interaction present')
  assert.ok([...docs.values()].some((g) => g.nodes.some((n) => n.id === 'view:jingshiyu:hero')), 'spatial view node present')
  assert.ok([...docs.values()].some((g) => g.nodes.some((n) => n.id === 'portal:gate:yuhuangding')), 'portal node present')
})

test('W39 audio: music section + ambience mix are the real musicScore/soundscape answers; all mp3 refs hash', () => {
  const seen = new Set()
  let assetRefs = 0
  for (const { cell, route } of cells) {
    const a = readJson(join(DATA, cell.layers.audio.records[0].url))
    assert.equal(a.schemaVersion, 'cell-audio-v1')
    assert.equal(a.cellId, cell.id)
    const mid = (cell.s[0] + cell.s[1]) / 2
    const sec = musicSectionFor(route.id, mid)
    assert.equal(a.music.sectionId, sec.id, cell.id + ' music section')
    assert.equal(a.music.track.id, sec.id)
    assert.equal(a.ambience.layers.length, SOUNDSCAPE_LAYER_IDS.length)
    const mix = computeSoundscape(a.ambience.context)
    assert.deepEqual(a.ambience.active, mix.active, cell.id + ' ambience active')
    for (const id of SOUNDSCAPE_LAYER_IDS) assert.ok(Math.abs(a.ambience.mix[id] - mix.layers[id]) < 1e-12, cell.id + ' mix ' + id)
    const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (typeof v.url === 'string' && typeof v.bytes === 'number' && typeof v.sha256 === 'string') { assetRefs++; const key = v.url + '|' + v.bytes; if (!seen.has(key)) { seen.add(key); const b = readFileSync(resolve(DATA, v.url)); assert.equal(b.length, v.bytes, v.url + ' bytes'); assert.ok(sha256Full(b).startsWith(v.sha256), v.url + ' sha') } } for (const x of Object.values(v)) walk(x) } }
    walk(a)
    assert.ok(Array.isArray(a.guide.stations) && Array.isArray(a.guide.pois) && Array.isArray(a.guide.poems))
  }
  assert.ok(assetRefs >= 750, 'asset refs ' + assetRefs + ' (music+8 ambience per cell + guide/POI refs)')
  const docs = cells.map(({ cell }) => readJson(join(DATA, cell.layers.audio.records[0].url)))
  const stations = docs.flatMap((a) => a.guide.stations.map((x) => x.id))
  for (const id of ['daimiao', 'jingshiyu', 'nantianmen', 'riguanfeng']) assert.ok(stations.includes(id), 'guide station ' + id)
  assert.ok(docs.some((a) => a.guide.pois.some((p) => p.id === 'poi.daimiao.tiankuangdian')))
  assert.ok(docs.some((a) => a.guide.poems.some((p) => p.id === 'poem.daimiao.migong')))
})

test('W39 hlod: 80 real GLBs parse, triangle counts match, 26 landmark HLOD records in 23 cells', () => {
  let glbs = 0, landmarkRecords = 0, landmarkCells = 0, tris = 0
  for (const { cell } of cells) {
    const h = cell.layers.hlod
    assert.equal(h.format, 'hlod-glb-set-v1')
    assert.equal(h.schemaVersion, 'cell-hlod-v1')
    const rib = h.records.find((r) => r.role === 'cell-massing')
    assert.ok(rib && rib.url === 'hlod/cells/' + cell.id + '.hlod.glb')
    assert.ok(rib.triangles >= 12, cell.id + ' ribbon tris')
    let sum = 0
    for (const rec of h.records) {
      glbs++; sum += rec.triangles
      if (rec.role === 'landmark-hlod') { landmarkRecords++ }
      const b = readFileSync(join(DATA, rec.url))
      assert.equal(b.readUInt32LE(0), 0x46546c67, rec.url + ' GLB magic')
      const jl = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + jl).toString('utf8'))
      let t = 0; for (const m of j.meshes) for (const p of m.primitives) t += j.accessors[p.indices].count / 3
      assert.equal(t, rec.triangles, rec.url + ' triangle count')
    }
    assert.equal(h.triangles, sum)
    if (h.attractionIds.length) landmarkCells++
    tris += h.triangles
  }
  assert.equal(glbs, 80 + 26)
  assert.equal(landmarkRecords, 26)
  assert.equal(landmarkCells, 23)
  // W49 P1 FINAL: site-first rebuild of P0+P1 stations (lod1/hlod widen sync) -> landmark-hlod 43,636 tris,
  // total 50,920 (ribbon 7,284 unchanged), bytes 9,939,272; before P1 it was 42,152 / 49,436.
  assert.equal(tris, 50920)
  assert.ok(cells.some(({ cell }) => cell.id === 'full-000' && cell.layers.hlod.attractionIds.includes('daimiao')))
})

test('W39 validator: world v4 passes with 0 errors / 0 warnings and layerCoverage.allDelivered', () => {
  const report = join(ROOT, '.tmp', 'w39-unit-validation.json')
  mkdirSync(dirname(report), { recursive: true })
  execFileSync(process.execPath, ['scripts/validate-world.mjs', '--world', 'public/data/world.v4.json', '--report', report], { cwd: ROOT, stdio: 'pipe' })
  const vr = readJson(report)
  assert.equal(vr.schemaVersion, 'world.v4')
  assert.deepEqual(vr.errors, [])
  assert.deepEqual(vr.warnings, [])
  assert.ok(vr.layerCoverage && vr.layerCoverage.allDelivered === true)
  assert.equal(vr.layerCoverage.delegatedVisual, 1)
  assert.equal(vr.layerCoverage.layerCounts.gameplay.nonNull, 80)
  assert.equal(vr.layerCoverage.layerCounts.audio.nonNull, 80)
  assert.equal(vr.layerCoverage.layerCounts.hlod.nonNull, 80)
  assert.equal(vr.layerCoverage.nullSlots, 1) // the one delegated full-000 visual
})

test('W39 validator negative: a null gameplay layer is rejected in six-layer mode', () => {
  const w = readJson(join(DATA, 'world.v2.json'))
  w.routes[0].cells[0].layers.gameplay = null
  w.routes[0].cells[0].contentHash = sha16(JSON.stringify(w.routes[0].cells[0].layers))
  w.contentHash = sha16(JSON.stringify(w.routes))
  const tmp = join(ROOT, '.tmp', 'w39-neg-world.json')
  writeFileSync(tmp, JSON.stringify(w))
  let out = ''
  try { execFileSync(process.execPath, ['scripts/validate-world.mjs', '--world', tmp, '--data-dir', join(DATA), '--report', join(ROOT, '.tmp', 'w39-neg-report.json')], { cwd: ROOT, stdio: 'pipe' }) } catch (e) { out = String(e.stderr ?? '') + String(e.stdout ?? '') }
  assert.match(out, /six-layer mode: layer gameplay is null/)
  try { unlinkSync(tmp) } catch {}
})
