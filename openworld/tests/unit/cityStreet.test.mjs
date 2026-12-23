/**
 * task-113 / W4 — 泰安老街（岱庙—岱宗坊）city street: data + collider + contract unit tests.
 * Run: node --experimental-strip-types --test tests/unit/cityStreet.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, readAccessorFloat } from '../../scripts/city-street-glb.mjs'
import { validateColliderProxyDocument, validateColliderProxyQa } from '../../src/world/colliderProxy.ts'
import {
  CITY_STREET_SCHEMA_VERSION,
  parseCityStreetManifest,
  cityStreetChunkWindow,
  cityStreetIsSInWindow,
} from '../../src/game/cityStreetContract.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = resolve(ROOT, 'public/data/city-street')
const EV = resolve(ROOT, 'evidence/pano-polish-street')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const manifest = readJson(resolve(OUT, 'manifest.json'))
const layout = readJson(resolve(OUT, 'layout.json'))
const research = readJson(resolve(EV, 'research-sources.json'))
const profile = readJson(resolve(ROOT, 'public/data/generated/full-profile.json'))
const PA = profile.arrays
const N = PA.s.length

function centerAt(s) {
  let lo = 0, hi = N - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (PA.s[m] <= s) lo = m; else hi = m }
  const t = (s - PA.s[lo]) / Math.max(1e-9, PA.s[hi] - PA.s[lo])
  const lerp = (a, b) => a + (b - a) * t
  const tx = lerp(PA.tx[lo], PA.tx[hi]), tz = lerp(PA.tz[lo], PA.tz[hi]); const l = Math.hypot(tx, tz) || 1
  return { x: lerp(PA.x[lo], PA.x[hi]), y: lerp(PA.y[lo], PA.y[hi]), z: lerp(PA.z[lo], PA.z[hi]), tx: tx / l, tz: tz / l }
}
function latPoint(s, lat) { const c = centerAt(s); return [c.x - c.tz * lat, c.z + c.tx * lat] }
function pointInBox(p, x, y, z) {
  const sh = p.shape || p
  const dx = x - sh.center[0], dy = y - sh.center[1], dz = z - sh.center[2]
  const cy = Math.cos(sh.yawRad), sy = Math.sin(sh.yawRad)
  const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy
  return Math.abs(lx) <= sh.halfExtents[0] + 1e-4 && Math.abs(dy) <= sh.halfExtents[1] + 1e-4 && Math.abs(lz) <= sh.halfExtents[2] + 1e-4
}
const chunkDocs = manifest.chunks.map((c) => readJson(resolve(OUT, c.collider)))
const groundDoc = readJson(resolve(OUT, manifest.groundCollider.url))
const allColliders = chunkDocs.flatMap((d) => d.proxies)

test('manifest: W4 contract — 250–450 m at s298–646, 3 contiguous chunks, streetRange for W2', () => {
  assert.equal(manifest.schemaVersion, CITY_STREET_SCHEMA_VERSION)
  assert.equal(manifest.id, 'taian-city-street')
  assert.equal(manifest.routeId, 'full')
  assert.equal(manifest.range.fromS, 298)
  assert.equal(manifest.range.toS, 646)
  assert.equal(manifest.range.lengthM, 348)
  assert.ok(manifest.range.lengthM >= 250 && manifest.range.lengthM <= 450, 'W4 250–450 m contract')
  const sr = manifest.streetRange
  assert.equal(sr.fromS, 298); assert.equal(sr.toS, 646)
  assert.equal(sr.groundFromS, 292); assert.equal(sr.groundToS, 650)
  assert.equal(sr.laneHalfM, 4.4); assert.equal(sr.groundHalfM, 7.25); assert.equal(sr.facadeLateralM, 7.2)
  assert.equal(sr.clearLaneM, 8.8); assert.equal(sr.groundWidthM, 14.5)
  assert.equal(manifest.chunks.length, 3)
  assert.deepEqual(manifest.chunks.map((c) => [c.fromS, c.toS]), [[298, 414], [414, 530], [530, 646]])
  assert.equal(manifest.streaming.lookBehindM, 30)
  assert.equal(manifest.streaming.lookAheadM, 90)
  assert.equal(manifest.groundCollider.fromS, 292)
  assert.equal(manifest.groundCollider.toS, 650)
  assert.equal(manifest.groundCollider.lats, 15)
  assert.equal(manifest.groundCollider.rows, 359)
  assert.equal(manifest.research.sources.length, 10)
  assert.ok(existsSync(resolve(ROOT, manifest.research.file)))
  assert.ok(manifest.verification.laneClear === true)
  assert.equal(manifest.verification.facadeCoverage, 1)
  assert.ok(manifest.verification.minColliderLatM >= 4.4, 'colliders start at or outside the clear lane edge')
  assert.ok(manifest.verification.minLaneClearanceM >= 0)
})

test('manifest parser: accepts the real manifest and rejects contract breaks', () => {
  const m = parseCityStreetManifest(JSON.parse(JSON.stringify(manifest)))
  assert.equal(m.id, 'taian-city-street')
  const clone = () => JSON.parse(JSON.stringify(manifest))
  const bad = (mutate, re) => { const x = clone(); mutate(x); assert.throws(() => parseCityStreetManifest(x), re) }
  bad((x) => { x.schemaVersion = 'nope' }, /schemaVersion/)
  bad((x) => { x.range.lengthM = 10 }, /lengthM/)
  bad((x) => { x.range.toS = x.range.fromS + 200; x.range.lengthM = 200 }, /250–450/)
  bad((x) => { x.chunks[1].fromS += 3 }, /contiguously/)
  bad((x) => { delete x.streetRange }, /streetRange/)
  bad((x) => { x.chunks[0].glb = '' }, /missing glb/)
  bad((x) => { x.groundCollider.toS = 500 }, /groundCollider/)
})

test('streaming window helper: s-window contract for the 3 chunks', () => {
  assert.deepEqual(cityStreetChunkWindow(manifest, 100), [])
  assert.deepEqual(cityStreetChunkWindow(manifest, 267.9), [])
  assert.deepEqual(cityStreetChunkWindow(manifest, 268), ['city-street-0'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 300), ['city-street-0'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 400), ['city-street-0', 'city-street-1'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 500), ['city-street-0', 'city-street-1', 'city-street-2'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 600), ['city-street-1', 'city-street-2'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 700), ['city-street-2'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 736), ['city-street-2'])
  assert.deepEqual(cityStreetChunkWindow(manifest, 736.1), [])
  assert.equal(cityStreetIsSInWindow(manifest, 420, 'city-street-1'), true)
  assert.equal(cityStreetIsSInWindow(manifest, 420, 'city-street-2'), false)
})

test("research: web sources ground the Tai'an street design (not invented scenery)", () => {
  assert.ok(Array.isArray(research.sources) && research.sources.length >= 8, 'at least 8 sources')
  const urls = new Set(), all = []
  for (const s of research.sources) {
    assert.ok(/^https?:\/\//.test(s.url), 'url: ' + s.url)
    assert.ok(!urls.has(s.url), 'duplicate source url ' + s.url); urls.add(s.url)
    assert.ok(s.title && s.title.length > 4)
    assert.ok(Array.isArray(s.facts) && s.facts.length >= 1)
    all.push(s.title, ...s.facts)
  }
  const corpus = [...all, JSON.stringify(research.designUse)].join('\n')
  for (const kw of ['通天街', '红门路', '岱宗坊', '岱庙', '老字号', '珍元居', '朱砂记', '灰顶', '香客', '灯笼', '女儿茶', '泰山石敢当']) {
    assert.ok(corpus.includes(kw), 'research must mention ' + kw)
  }
  assert.ok(research.sources.some((s) => /sdtaishan\.gov\.cn/.test(s.url)), '2024 protection plan cited')
  assert.ok(research.sources.some((s) => /tsgw\.taian\.gov\.cn/.test(s.url)), 'real Hongmen Road shop names cited')
  const labels = research.designUse.signLabels
  assert.deepEqual(labels.horizontal, manifest.signAtlas.horizontal)
  assert.deepEqual(labels.vertical, manifest.signAtlas.vertical)
  for (const label of ['泰山女儿茶', '东岳香烛', '岱宗客栈', '泰山煎饼', '泰山石敢当', '朱砂记', '岱宗好物']) assert.ok(labels.horizontal.includes(label), label)
  for (const label of ['女儿茶', '香烛', '客栈', '山货', '平安符', '桃木', '煎饼', '老味道']) assert.ok(labels.vertical.includes(label), label)
})

test("layout: 162 shopfronts (81/side), 8 Tai'an shop types, storeys, signs, street furniture", () => {
  assert.equal(layout.bays.length, 162)
  assert.equal(manifest.counts.bays, 162)
  assert.equal(manifest.counts.baysPerSide, 81)
  assert.equal(layout.counts.storeys.one + layout.counts.storeys.two, 162)
  assert.ok(layout.counts.storeys.two >= 35 && layout.counts.storeys.two <= 90, '1–2 storey mix')
  for (const t of ['tea', 'inn', 'jianbing', 'shanhuo', 'xianghuo', 'zhusha', 'shigandang', 'daizong']) {
    assert.ok((layout.counts.typeCounts[t] || 0) > 0, 'shop type missing: ' + t)
  }
  const st = Object.fromEntries(layout.shopTypes.map((t) => [t.id, t]))
  assert.equal(st.tea.signLabel, '泰山女儿茶'); assert.equal(st.tea.bannerLabel, '女儿茶')
  assert.equal(st.xianghuo.signLabel, '东岳香烛'); assert.equal(st.xianghuo.storeys, 1)
  assert.equal(st.inn.signLabel, '岱宗客栈'); assert.equal(st.inn.storeys, 2)
  assert.equal(st.jianbing.signLabel, '泰山煎饼')
  assert.equal(st.zhusha.signLabel, '朱砂记')
  assert.equal(st.shigandang.signLabel, '泰山石敢当')
  assert.equal(st.daizong.signLabel, '岱宗好物')
  // every chunk = 27 bays/side = 54 faces; every side is contiguous over its chunk s-range
  for (let ci = 0; ci < 3; ci++) {
    const ch = manifest.chunks[ci]
    const cb = layout.bays.filter((b) => b.chunkIndex === ci)
    assert.equal(cb.length, 54)
    assert.equal(cb.filter((b) => b.side === 'L').length, 27)
    assert.equal(cb.filter((b) => b.side === 'R').length, 27)
    for (const sideKey of ['L', 'R']) {
      const sb = cb.filter((b) => b.side === sideKey).sort((a, b) => a.s0 - b.s0)
      assert.ok(Math.abs(sb[0].s0 - ch.fromS) < 0.01)
      assert.ok(Math.abs(sb[sb.length - 1].s1 - ch.toS) < 0.01)
      for (let i = 1; i < sb.length; i++) assert.ok(Math.abs(sb[i].s0 - sb[i - 1].s1) < 0.01, 'bay gap at ' + sb[i].id)
    }
  }
  for (const b of layout.bays) {
    assert.ok(b.widthM > 3.6 && b.widthM < 5.2, b.id + ' bay width ' + b.widthM)
    assert.ok(b.depthM >= 6 && b.depthM <= 10.1, b.id + ' depth ' + b.depthM)
    assert.ok(b.storeys === 1 || b.storeys === 2)
    assert.ok(b.sign >= 0 && b.sign < 8 && b.banner >= 8 && b.banner < 16)
    assert.ok(b.chordDeviationM < 0.4, b.id + ' chord deviation ' + b.chordDeviationM)
  }
  assert.equal(layout.counts.treePits, 9)
  assert.equal(layout.counts.stoneLanterns, 10)
  assert.equal(layout.counts.shigandangStones, 2)
  assert.equal(layout.counts.lanternStrings, 13)
  assert.equal(layout.counts.perBayLanterns, 324)
  assert.ok(layout.counts.stalls >= 80 && layout.counts.awnings >= 60, 'stalls/awnings populated')
  assert.equal(layout.features.treePits.length, 9)
  assert.equal(layout.features.stoneLanterns.length, 10)
  for (const f of [...layout.features.treePits, ...layout.features.stoneLanterns, ...layout.features.shigandang]) {
    assert.ok(f.s >= 298 && f.s <= 646, 'feature inside street: ' + f.id)
    assert.equal(f.side, Math.sign(f.lat), 'lat sign matches side: ' + f.id)
    const bay = layout.bays.find((b) => b.id === f.bayId)
    assert.ok(bay && bay.feature, 'feature bay linked: ' + f.id)
    assert.equal(bay.noStall, true); assert.equal(bay.noAwning, true)
  }
  assert.ok(layout.features.lanternStrings.every((x) => x.s >= 298 && x.s <= 646))
  assert.ok(layout.cameras.length >= 4 && layout.cameras.every((c) => c.s >= 298 && c.s <= 646))
})

test('GLB chunks: readback triangles/verts, material/texture payloads, bounds, hashes, 1024² sign atlas', () => {
  let totalTris = 0, totalVerts = 0
  for (const [i, ch] of manifest.chunks.entries()) {
    const path = resolve(OUT, ch.glb)
    assert.ok(existsSync(path))
    const buf = readFileSync(path)
    assert.equal(buf.length, ch.glbBytes, ch.id + ' bytes')
    assert.equal(sha256(buf), ch.glbSha256, ch.id + ' sha256')
    assert.equal(sha256(readFileSync(resolve(OUT, ch.collider))), ch.colliderSha256, ch.id + ' collider sha')
    const { json, bin } = readGlb(path)
    assert.equal(json.asset.version, '2.0')
    assert.equal(json.meshes.length, 1)
    assert.equal(json.nodes.length, 1)
    assert.ok(!json.nodes[0].matrix && !json.nodes[0].translation, 'node transform must be identity (runtime resets glTF root mirror)')
    const prims = json.meshes[0].primitives
    assert.equal(prims.length, 9)
    assert.deepEqual(json.materials.map((m) => m.name).sort(), ['taian_street_cloth', 'taian_street_flat_vertex', 'taian_street_lantern_emissive', 'taian_street_lattice_window', 'taian_street_paving', 'taian_street_plaster', 'taian_street_roof_tile', 'taian_street_sign_atlas', 'taian_street_wood'])
    assert.equal(json.images.length, 6)
    assert.equal(json.textures.length, 6)
    assert.ok(json.materials.every((m) => m.doubleSided === true))
    const tris = prims.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0)
    const verts = prims.reduce((n, p) => n + json.accessors[p.attributes.POSITION].count, 0)
    assert.equal(tris, ch.triangles, ch.id + ' triangles')
    assert.equal(verts, ch.vertices, ch.id + ' vertices')
    totalTris += tris; totalVerts += verts
    // chunk bounds must sit around the route corridor: x within ±19 m of route x, z within the chunk s-range.
    const xs = [], zs = [], ys = []
    for (let s = ch.fromS; s <= ch.toS; s += 1) { const c = centerAt(s); xs.push(c.x); zs.push(c.z); ys.push(c.y) }
    const b = ch.bounds
    assert.ok(b.min[0] >= Math.min(...xs) - 19 && b.max[0] <= Math.max(...xs) + 19, ch.id + ' x bounds ' + JSON.stringify(b))
    assert.ok(b.min[2] >= Math.min(...zs) - 4 && b.max[2] <= Math.max(...zs) + 4, ch.id + ' z bounds')
    assert.ok(b.min[1] >= Math.min(...ys) - 2.5 && b.max[1] <= Math.max(...ys) + 9, ch.id + ' y bounds ' + JSON.stringify([b.min[1], b.max[1], Math.min(...ys), Math.max(...ys)]))
    // finite floats + UV in [0,1] + valid normals
    for (const p of prims) {
      const pos = readAccessorFloat(json, bin, p.attributes.POSITION)
      assert.ok(pos.length > 0 && pos.every(Number.isFinite))
      const uv = readAccessorFloat(json, bin, p.attributes.TEXCOORD_0)
      assert.ok(uv.every(Number.isFinite))
      // atlas-mapped materials must stay inside the 0..1 atlas; tiled textures may repeat.
      const mname = json.materials[p.material].name
      if (mname === 'taian_street_sign_atlas' || mname === 'taian_street_lattice_window') {
        assert.ok(uv.every((v) => v >= 0 && v <= 1.0001), 'atlas uv out of range in ' + ch.id + ' (' + mname + ')')
      }
    }
  }
  assert.equal(totalTris, manifest.chunks.reduce((n, c) => n + c.triangles, 0))
  assert.equal(totalVerts, manifest.chunks.reduce((n, c) => n + c.vertices, 0))
  assert.ok(totalTris > 120000, 'street is dense enough: ' + totalTris + ' tris')
  // sign atlas + texture hashes
  const atlas = readFileSync(resolve(OUT, manifest.signAtlas.file))
  assert.equal(sha256(atlas), manifest.signAtlas.sha256)
  assert.equal(atlas.readUInt32BE(16), 1024); assert.equal(atlas.readUInt32BE(20), 1024)
  assert.equal(manifest.signAtlas.horizontal.length, 8); assert.equal(manifest.signAtlas.vertical.length, 8)
  for (const t of manifest.textures) assert.equal(sha256(readFileSync(resolve(OUT, 'textures', t.name))), t.sha256, 'texture sha ' + t.name)
})

test('colliders: collider-proxy-v1 valid; solid boxes; unique ids; clear lane ±4.4; facade covered', () => {
  for (const [i, doc] of chunkDocs.entries()) {
    const v = validateColliderProxyDocument(doc)
    assert.equal(v.ok, true, 'chunk ' + i + ' doc invalid: ' + JSON.stringify(v.errors.slice(0, 3)))
    const q = validateColliderProxyQa(doc)
    assert.equal(q.ok, true, 'chunk ' + i + ' QA invalid: ' + JSON.stringify(q.errors.slice(0, 3)))
    assert.equal(doc.schemaVersion, 'collider-proxy-v1')
    assert.equal(doc.routeId, 'full')
    assert.equal(doc.cellId, manifest.chunks[i].id)
    assert.equal(doc.proxies.length, manifest.chunks[i].colliderProxies)
    assert.deepEqual(doc.s, [manifest.chunks[i].fromS, manifest.chunks[i].toS])
    assert.deepEqual(doc.portals, [])
    for (const p of doc.proxies) {
      assert.equal(p.semantic, 'solid'); assert.equal(p.layer, 0x0002); assert.equal(p.mask, 0x0f00)
      assert.equal(p.shape.type, 'box')
      assert.equal(p.shape.halfExtents.length, 3)
      assert.ok(p.shape.halfExtents.every((v) => v > 0))
      assert.ok(p.shape.center.every(Number.isFinite) && Number.isFinite(p.shape.yawRad))
      assert.equal(p.sourceRef.confidence, 'designed'); assert.ok(p.sourceRef.license)
    }
  }
  assert.equal(new Set(allColliders.map((p) => p.id)).size, allColliders.length, 'collider ids unique across chunks')
  const kinds = {}
  for (const p of allColliders) kinds[p.kind] = (kinds[p.kind] || 0) + 1
  assert.equal(kinds.bay, 162); assert.equal(kinds.planter, 9); assert.equal(kinds.lamp, 10); assert.equal(kinds.stele, 2)
  assert.ok(kinds.stall > 0 && kinds.post > 0, 'stalls + awning posts colliders')
  assert.equal(kinds.step, undefined, 'no tiny step colliders (avoid capsule snagging)')
  assert.equal(allColliders.length, 447)
  // independent clear-lane scan: 5 heights (0.15 m below centreline → 1.6 m above) × 7 lats × 0.5 m
  const hs = [-0.65, -0.25, 0.15, 0.9, 1.6]
  let laneSamples = 0, laneHits = 0
  for (let s = 298; s <= 646; s += 0.5) {
    const c = centerAt(s)
    for (const lat of [-4.4, -3, -1.5, 0, 1.5, 3, 4.4]) {
      const [x, z] = latPoint(s, lat)
      for (const h of hs) { laneSamples++; if (allColliders.some((p) => pointInBox(p, x, c.y + h, z))) laneHits++ }
    }
  }
  assert.equal(laneHits, 0, 'clear lane must be free: ' + laneHits + ' hits / ' + laneSamples)
  // facade coverage: three points along every bay at lateral 7.45 m are inside a solid collider
  let fs = 0, fm = 0
  for (const bay of layout.bays) for (const frac of [0.25, 0.5, 0.75]) {
    const s = bay.s0 + (bay.s1 - bay.s0) * frac
    const c = centerAt(s)
    const [x, z] = latPoint(s, bay.sideSign * 7.45)
    fs++; if (!allColliders.some((p) => pointInBox(p, x, c.y + 1.0, z))) fm++
  }
  assert.equal(fm, 0, 'facade coverage gap ' + fm + '/' + fs)
  // colliders start no closer than the clear lane edge
  for (const p of allColliders) {
    const r = Math.hypot(p.shape.center[0] - 0, 0) // finite guard only; actual lateral check is sampled below
    assert.ok(Number.isFinite(r))
  }
  // nearest collider lateral sampled from route: must be > 4.4 (clear) and <= 5.2 (street stays bounded)
  let minLat = null
  outer: for (let d = 4.4; d <= 6; d += 0.05) for (let s = 298; s <= 646; s += 0.5) {
    const c = centerAt(s)
    for (const side of [-1, 1]) {
      const [x, z] = latPoint(s, side * d)
      for (const h of hs) if (allColliders.some((p) => pointInBox(p, x, c.y + h, z))) { minLat = +d.toFixed(2); break outer }
    }
  }
  assert.ok(minLat >= 4.45 && minLat <= 5.25, 'nearest collider lateral ' + minLat)
  assert.equal(minLat, manifest.verification.minColliderLatM)
})

test('ground ramp: ±7.25 m wide, 15 lats, s292–650, matches full-profile cross-section, QA ok', () => {
  const v = validateColliderProxyDocument(groundDoc)
  assert.equal(v.ok, true, JSON.stringify(v.errors.slice(0, 3)))
  const q = validateColliderProxyQa(groundDoc)
  assert.equal(q.ok, true, JSON.stringify(q.errors.slice(0, 3)))
  assert.equal(groundDoc.proxies.length, 1)
  const p = groundDoc.proxies[0]
  assert.equal(p.semantic, 'ground'); assert.equal(p.shape.type, 'ramp')
  const ramp = p.shape
  assert.deepEqual(ramp.lats, [-7.25, -6.5, -5.5, -4.5, -3.2, -2.3, -1.6, 0, 1.6, 2.3, 3.2, 4.5, 5.5, 6.5, 7.25])
  assert.equal(ramp.lats.length, 15)
  assert.equal(ramp.rows.s.length, 359)
  assert.equal(ramp.rows.s[0], 292); assert.equal(ramp.rows.s[ramp.rows.s.length - 1], 650)
  for (let i = 1; i < ramp.rows.s.length; i++) assert.ok(ramp.rows.s[i] - ramp.rows.s[i - 1] <= 5, 'ramp row step')
  // lateral offsets come verbatim from the full-profile cross-section (15 lats by adding ±7.25 hold)
  assert.deepEqual(ramp.dys, [-0.807, ...profile.crossSectionDy, -0.807])
  for (let i = 0; i < ramp.rows.s.length; i += 41) {
    const s = ramp.rows.s[i], c = centerAt(s)
    assert.ok(Math.abs(ramp.rows.x[i] - c.x) < 0.01 && Math.abs(ramp.rows.z[i] - c.z) < 0.01)
    assert.ok(Math.abs(ramp.rows.tx[i] ** 2 + ramp.rows.tz[i] ** 2 - 1) < 0.01)
  }
  // the ramp covers the whole street + 6 m approach at both ends; width ±7.25 ≥ the paved 13 m corridor
  assert.ok(ramp.lats[0] === -7.25 && ramp.lats[ramp.lats.length - 1] === 7.25)
  assert.equal(ramp.dys[0], -0.807); assert.equal(ramp.dys[14], -0.807)
  assert.equal(ramp.dys[7], 0.035)
  // no ground ramp in world.v2 colliders is wider than ±2.3 (this is why our wide ramp exists)
  const full001 = readJson(resolve(ROOT, 'public/data/collision/full-001.collider-proxy.json'))
  const fullRamp = full001.proxies.find((x) => x.shape.type === 'ramp')
  assert.deepEqual(fullRamp.shape.lats, [-2.3, 0, 2.3])
})

test('vegetation exclusion: no grass/shrubs/rocks/stone lanterns inside the street corridor; far background retained', () => {
  const veg = readJson(resolve(ROOT, 'public/data/landscape/vegetation/manifest.json'))
  assert.deepEqual(veg.rules.cityStreetExclusion.fromS, 298)
  assert.deepEqual(veg.rules.cityStreetExclusion.toS, 646)
  assert.equal(veg.rules.cityStreetExclusion.clearLateralM, 24)
  assert.ok(veg.rules.cityStreetExclusion.removed >= 200, 'removed ' + veg.rules.cityStreetExclusion.removed)
  const zone0 = readJson(resolve(ROOT, 'public/data/landscape/vegetation/zone-00.json'))
  const inRange = zone0.items.filter((it) => it[1] >= 298 && it[1] <= 646)
  let minD = Infinity
  for (const it of inRange) {
    let bd = Infinity
    for (let i = 0; i < N; i += 2) { const dx = PA.x[i] - it[2], dz = PA.z[i] - it[4]; const d = dx * dx + dz * dz; if (d < bd) bd = d }
    const d = Math.sqrt(bd); if (d < minD) minD = d
  }
  assert.ok(inRange.length <= 20, 'few far items remain: ' + inRange.length)
  assert.ok(minD >= 23.8, 'nearest remaining vegetation distance ' + minD)
  assert.ok(veg.rules.cityStreetExclusion.removed > inRange.length * 10, 'most corridor vegetation removed')
  assert.ok(veg.totals.grass > 1000 && veg.totals.pine > 500 && veg.totals.lantern >= 30, 'landscape unit thresholds still hold')
})

test('build report + texture provenance: evidence files present and hash-bound', () => {
  const build = readJson(resolve(EV, 'city-street-build.json'))
  assert.equal(build.range.fromS, 298); assert.equal(build.range.toS, 646)
  assert.equal(build.chunks.length, 3)
  assert.equal(build.verification.laneClear, true)
  assert.equal(build.checks.length, 5)
  assert.equal(sha256(readFileSync(resolve(OUT, 'manifest.json'))), build.manifestSha256)
  assert.equal(sha256(readFileSync(resolve(OUT, 'layout.json'))), build.layoutSha256)
  assert.ok(existsSync(resolve(EV, 'research-sources.json')))
  for (const c of manifest.chunks) assert.ok(existsSync(resolve(OUT, c.glb)) && existsSync(resolve(OUT, c.collider)))
})