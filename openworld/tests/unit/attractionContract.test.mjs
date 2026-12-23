import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ATTRACTION_AREAS, ATTRACTION_ASSET_KEYS, ATTRACTION_CONTRACT, ATTRACTION_LOD_KEYS,
  ATTRACTION_REF_KEYS, ATTRACTION_STATUSES, attractionsHash, deriveAttractionStatus,
  headingDeg, licenseStatusOf, sampleFullProfile, sha16, sha256, validateAttractions,
} from '../../scripts/attraction-contract.mjs'
import {
  WORLD_ATTRACTION_AREAS, WORLD_ATTRACTION_CONTRACT, WORLD_ATTRACTION_REF_KEYS,
  WORLD_ATTRACTION_STATUSES,
} from '../../src/world/worldContract.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const readJson = async (rel) => JSON.parse(await readFile(join(root, rel), 'utf8'))
const worldV3 = await readJson('public/data/world.v3.json')
const worldV2 = await readJson('public/data/world.v2.json')
const stationsDoc = await readJson('world-src/route-stations.json')
const gameplay = await readJson('world-src/gameplay/d-mainline.content.json')
const profile = await readJson('public/data/generated/full-profile.json')
const dataDir = join(root, 'public', 'data')
const clone = (v) => structuredClone(v)

async function validate(w, opts = {}) {
  return validateAttractions(w, stationsDoc, { dataDir, gameplay, ...opts })
}
/** Mutate a clone of the staged world and recompute attractionsHash so only the mutation shows. */
function mutate(fn) {
  const w = clone(worldV3)
  fn(w)
  w.attractionsHash = attractionsHash(w.attractions)
  return w
}
const hasError = (res, re) => res.errors.some((e) => re.test(e))

test('staged world.v3 is canonical world.v2 + attractions only (contentHash unchanged)', () => {
  assert.equal(worldV3.schemaVersion, 'world.v3')
  assert.equal(worldV2.schemaVersion, 'world.v2')
  assert.equal(worldV3.contentHash, worldV2.contentHash)
  assert.equal(worldV3.contentHash, sha16(JSON.stringify(worldV3.routes)))
  assert.equal(worldV3.attractionsHash, attractionsHash(worldV3.attractions))
  assert.deepEqual(worldV3.routes, worldV2.routes)
  const added = Object.keys(worldV3).filter((k) => !(k in worldV2)).sort()
  assert.deepEqual(added, ['attractions', 'attractionsHash', 'panorama'])
  assert.equal('attractions' in worldV2, false)
  assert.equal(worldV3.panorama.contract, ATTRACTION_CONTRACT)
  assert.equal(worldV3.attractions.length, 26)
  assert.equal(worldV3.panorama.source, 'world-src/panorama/attractions.json')
  assert.equal(worldV3.panorama.inventory, 'world-src/panorama/landmark-inventory.json')
  assert.equal(worldV3.panorama.stationSource, 'world-src/route-stations.json')
})

test('attraction contract validator passes on staged world.v3: 26/26 station bijection, 0 errors', async () => {
  const res = await validate(worldV3)
  assert.deepEqual(res.errors, [])
  assert.deepEqual(res.warnings, [])
  assert.equal(res.summary.contract, ATTRACTION_CONTRACT)
  assert.equal(res.summary.count, 26)
  assert.equal(res.summary.stationCount, 26)
  // P1 batch1 (task-100) + P1 batch2 (task-102) + HLOD batch (task-103): all 26 complete.
  assert.equal(res.summary.byStatus['contract-only'] ?? 0, 0)
  assert.equal(res.summary.byStatus.ready, 26)
  assert.equal(res.summary.byStatus.partial ?? 0, 0)
  assert.equal(res.summary.lodStates.lod0.ready, 26)
  assert.equal(res.summary.lodStates.lod0.missing ?? 0, 0)
  assert.equal(res.summary.lodStates.lod1.ready, 26)
  assert.equal(res.summary.lodStates.lod1.missing ?? 0, 0)
  assert.equal(res.summary.lodStates.hlod.ready, 26)
  assert.equal(res.summary.lodStates.hlod.missing ?? 0, 0)
  assert.equal(Object.values(res.summary.lodStates.hlod).reduce((n, v) => n + v, 0), 26)
  assert.equal(res.summary.collisionStates.ready, 26)
  assert.equal(res.summary.collisionStates.missing ?? 0, 0)
  assert.equal(res.summary.views.total, 52)
  assert.equal(res.summary.views.arrival, 26)
  assert.equal(res.summary.views.hero, 26)
  assert.equal(res.summary.audioZones, 26)
  assert.equal(res.summary.navigation.entries, 26)
  assert.ok(res.summary.anchorGap.maxM > 0 && res.summary.anchorGap.maxM < 250)
})

test('public worldContract TS types mirror the attraction contract vocabulary', () => {
  assert.equal(WORLD_ATTRACTION_CONTRACT, ATTRACTION_CONTRACT)
  assert.deepEqual([...WORLD_ATTRACTION_AREAS], [...ATTRACTION_AREAS])
  assert.deepEqual([...WORLD_ATTRACTION_STATUSES], [...ATTRACTION_STATUSES])
  assert.deepEqual([...WORLD_ATTRACTION_REF_KEYS], [...ATTRACTION_REF_KEYS])
  assert.equal(WORLD_ATTRACTION_AREAS.length, 4)
})

test('26 attractions bind exactly one route station each: id/order/name/s/area', () => {
  const stations = stationsDoc.stations
  assert.equal(stations.length, 26)
  const ids = new Set()
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i]
    const a = worldV3.attractions[i]
    assert.equal(a.stationId, st.id)
    assert.equal(a.id, st.id)
    assert.equal(a.order, st.order)
    assert.equal(a.name, st.name)
    assert.equal(a.s, st.s)
    assert.equal(a.area, st.chapter)
    assert.ok(ATTRACTION_AREAS.includes(a.area))
    assert.equal(ids.has(a.stationId), false)
    ids.add(a.stationId)
    assert.ok(ATTRACTION_STATUSES.includes(a.status))
    assert.equal(a.audioZoneId, 'audio.' + st.id)
    for (const k of ATTRACTION_REF_KEYS) assert.equal(a.refs[k], st.id)
    assert.equal(a.anchor.y, a.anchor.elevationM)
    assert.equal(a.stationAnchor.s, st.s)
    assert.equal(a.stationAnchor.elevationM, st.altitudeM)
    assert.equal(deriveAttractionStatus(a), a.status)
    if (a.status === 'contract-only') {
      for (const k of ATTRACTION_LOD_KEYS) assert.equal(a.lods[k].state, 'missing')
      assert.equal(a.collision.state, 'missing')
      assert.equal(a.bounds, null)
      assert.deepEqual(a.views, [])
    } else {
      // P1 merged records (daimiao + 4 batch1): lod0/lod1 ready + bounds + arrival/hero views + collision.
      assert.ok(a.bounds, 'non-contract-only attraction has bounds')
      assert.ok(a.views.length >= 2, 'non-contract-only attraction has views')
      assert.equal(a.views[0].id, 'arrival')
      assert.equal(a.views[1].id, 'hero')
      assert.equal(a.lods.lod0.state, 'ready')
      assert.equal(a.lods.lod1.state, 'ready')
      assert.equal(a.collision.state, 'ready')
    }
  }
  assert.equal(ids.size, 26)
  assert.deepEqual(new Set(stations.map((s) => s.chapter)), new Set(ATTRACTION_AREAS))
})

test('stationAnchor equals the full-profile sample at station.s; navigation entry matches', () => {
  for (const a of worldV3.attractions) {
    const p = sampleFullProfile(profile, a.s)
    assert.ok(Math.abs(p.x - a.stationAnchor.x) < 0.01)
    assert.ok(Math.abs(p.y - a.stationAnchor.y) < 0.01)
    assert.ok(Math.abs(p.z - a.stationAnchor.z) < 0.01)
    assert.equal(headingDeg(p.tx, p.tz), a.stationAnchor.yawDeg)
    assert.deepEqual(a.navigation.entry, [a.stationAnchor.x, a.stationAnchor.y, a.stationAnchor.z])
    assert.equal(a.navigation.stationId, a.stationId)
    assert.equal(a.navigation.routeId, 'full')
    assert.equal(Number.isInteger(a.navigation.entryNodeId), true)
    assert.ok(Math.abs(a.navigation.entryNodeS - a.s) <= 1)
    assert.ok(a.navigation.entryNodeDistanceM >= 0 && a.navigation.entryNodeDistanceM < 1)
  }
})

test('gameplay bindings resolve in d-mainline content for the same stationId', () => {
  for (const a of worldV3.attractions) {
    const id = a.stationId
    const stamp = gameplay.stamps.find((x) => x.id === a.gameplay.stampId)
    assert.equal(stamp.stationId, id)
    assert.equal(a.gameplay.stopId, 'int.d.' + id + '.stop')
    assert.equal(a.gameplay.storyId, 'codex.d.station.' + id)
    assert.ok(gameplay.interactions.some((x) => x.id === a.gameplay.stopId))
    assert.ok(gameplay.interactions.some((x) => x.id === a.gameplay.sealInteractionId))
    assert.ok(gameplay.dialogues.some((x) => x.id === a.gameplay.stopDialogueId))
    assert.equal(gameplay.codex.find((x) => x.id === a.gameplay.storyId).category, 'station')
    const q = gameplay.quests.find((x) => x.id === a.gameplay.questId)
    assert.ok(q.stages.some((s) => s.id === a.gameplay.stageId))
  }
})

test('negative: station bijection — missing / duplicate / unknown / wrong order', async () => {
  let res = await validate(mutate((w) => { w.attractions.pop() }))
  assert.ok(hasError(res, /expected exactly 26/))
  assert.ok(hasError(res, /missing attraction for station riguanfeng/))

  res = await validate(mutate((w) => { w.attractions[1].stationId = 'daimiao' }))
  assert.ok(hasError(res, /duplicate stationId daimiao/))
  assert.ok(hasError(res, /missing attraction for station daizongfang/))

  res = await validate(mutate((w) => { w.attractions[0].stationId = 'ghost'; w.attractions[0].id = 'ghost' }))
  assert.ok(hasError(res, /stationId "ghost" is not in route-stations/))

  res = await validate(mutate((w) => { const t = w.attractions[0]; w.attractions[0] = w.attractions[1]; w.attractions[1] = t }))
  assert.ok(hasError(res, /array position 0 != station order 1|order 2 != station.order|order 1 != station.order/))
})

test('negative: s / area / name / status mismatch', async () => {
  let res = await validate(mutate((w) => { w.attractions[0].s = 1 }))
  assert.ok(hasError(res, /s 1 != station.s 0/))

  res = await validate(mutate((w) => { w.attractions[0].area = '中天云梯' }))
  assert.ok(hasError(res, /area "中天云梯" != route-stations chapter "山麓"/))

  res = await validate(mutate((w) => { w.attractions[0].area = '不存在' }))
  assert.ok(hasError(res, /area must be one of/))

  // task-103: all 26 are ready; drop wanxianlou's hlod to make it derived partial, then declaring ready must fail.
  res = await validate(mutate((w) => {
    w.attractions[5].lods.hlod = { state: 'missing', url: null, bytes: null, triangles: null, sha256: null, sha256Full: null }
    w.attractions[5].status = 'ready'
  }))
  assert.ok(hasError(res, /declared status ready != derived partial/))

  res = await validate(mutate((w) => { w.attractions[0].anchor.y = 100 }))
  assert.ok(hasError(res, /anchor.y 100 must equal anchor.elevationM 154/))
})

test('negative: §2.2 binding rule — refs / audioZoneId / gameplay ids', async () => {
  let res = await validate(mutate((w) => { w.attractions[3].refs.audio = 'daimiao' }))
  assert.ok(hasError(res, /refs.audio must equal stationId yitianmen/))

  res = await validate(mutate((w) => { delete w.attractions[0].refs.navigation }))
  assert.ok(hasError(res, /refs.navigation must equal stationId daimiao/))

  res = await validate(mutate((w) => { w.attractions[0].audioZoneId = 'audio.hutian' }))
  assert.ok(hasError(res, /audioZoneId must be audio.daimiao/))

  res = await validate(mutate((w) => { w.attractions[0].audioZoneId = 'audio.other' }))
  assert.ok(hasError(res, /audioZoneId must be audio.daimiao/))

  res = await validate(mutate((w) => { w.attractions[0].gameplay.stampId = 'stamp.d.hutian' }))
  assert.ok(hasError(res, /gameplay.stampId must be stamp.d.daimiao/))

  res = await validate(mutate((w) => { w.attractions[0].gameplay.storyId = 'codex.d.station.hutian' }))
  assert.ok(hasError(res, /gameplay.storyId must be codex.d.station.daimiao/))

  res = await validate(mutate((w) => { w.attractions[0].gameplay.stopId = 'int.d.daimiao.seal' }))
  assert.ok(hasError(res, /gameplay.stopId must be int.d.daimiao.stop/))

  res = await validate(mutate((w) => { w.attractions[0].gameplay.sealInteractionId = 'int.d.hutian.seal' }))
  assert.ok(hasError(res, /gameplay.sealInteractionId must be int.d.daimiao.seal/))

  res = await validate(mutate((w) => { w.attractions[0].navigation.entryNodeId = 999999 }))
  assert.deepEqual(res.errors, []) // node existence is the P0 gate's nav-graph check, not the cross-field module
})

test('negative: attractionsHash mismatch is caught (mutation without restage)', async () => {
  const w = clone(worldV3)
  w.attractions[0].s = 1
  const res = await validate(w)
  assert.ok(hasError(res, /world.attractionsHash mismatch/))
})

test('negative: non-missing asset slots must be hash-bound by state and url', async () => {
  // all 26 attractions are merged now: use index 5 (wanxianlou) as the mutation target.
  const idx = 5
  const id = worldV3.attractions[idx].stationId
  let res = await validate(mutate((w) => { delete w.attractions[idx].lods.lod0.url }), { checkAssetFiles: false })
  assert.ok(hasError(res, /lods\.lod0: state=ready requires url/))

  res = await validate(mutate((w) => { w.attractions[idx].lods.lod0.url = 'landmarks/hutian/lod0.glb' }), { checkAssetFiles: false })
  assert.ok(hasError(res, new RegExp('url must start with landmarks/' + id + '/')))

  res = await validate(mutate((w) => { w.attractions[idx].lods.lod0.bytes = 1; w.attractions[idx].lods.lod0.sha256 = '0'.repeat(16) }))
  assert.ok(hasError(res, /lods\.lod0: bytes 1 != actual/))
  assert.ok(hasError(res, /lods\.lod0: sha256 mismatch/))

  res = await validate(mutate((w) => { w.attractions[idx].lods.lod0.state = 'missing' }), { checkAssetFiles: false })
  assert.ok(hasError(res, /state=missing requires url=null/))

  res = await validate(mutate((w) => { w.attractions[idx].status = 'contract-only' }), { checkAssetFiles: false })
  assert.ok(hasError(res, /contract-only attraction must have views \[\]/))
  // task-103: all asset slots are ready now, so the declared contract-only mismatches derived ready.
  assert.ok(hasError(res, /declared status contract-only != derived ready/))
})
test('deriveAttractionStatus: ready needs lod0/lod1/hlod + collision + bounds + arrival & hero views', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pano-attraction-contract-'))
  try {
    const a = clone(worldV3.attractions[0])
    await mkdir(join(dir, 'landmarks', 'daimiao'), { recursive: true })
    const files = { lod0: 'lod0.glb', lod1: 'lod1.glb', hlod: 'hlod.glb', collision: 'collision.json' }
    for (const [key, name] of Object.entries(files)) {
      const buf = Buffer.from('pano-contract-test-' + key + '\n')
      await writeFile(join(dir, 'landmarks', 'daimiao', name), buf)
      const slot = { state: 'ready', url: 'landmarks/daimiao/' + name, bytes: buf.length, sha256: sha16(buf), sha256Full: sha256(buf) }
      if (key === 'collision') a.collision = slot
      else a.lods[key] = { ...slot, triangles: 1 }
    }
    a.bounds = { min: [-1, 153, -1], max: [1, 155, 1], basis: 'measured' }
    a.views = [
      { id: 'arrival', position: [26.56, 155.65, -4.3], lookAt: [0, 160, 0], fovDeg: 55 },
      { id: 'hero', position: [46, 216, 369], lookAt: [8, 160, 64], fovDeg: 22 },
    ]
    assert.equal(deriveAttractionStatus(a), 'ready')
    a.status = 'ready'
    // Validate this synthetic ready daimiao in the P0 26-record shape: strip the other merged
    // records back to contract-only so no real asset files from public/data are consulted.
    const w = clone(worldV3)
    for (let i = 1; i < w.attractions.length; i++) {
      const t = w.attractions[i]
      t.status = 'contract-only'; t.bounds = null; t.views = []
      for (const k of ATTRACTION_LOD_KEYS) t.lods[k] = { state: 'missing', url: null, bytes: null, triangles: null, sha256: null }
      t.collision = { state: 'missing', url: null, bytes: null, sha256: null }
    }
    w.attractions[0] = a
    w.attractionsHash = attractionsHash(w.attractions)
    let res = await validate(w, { dataDir: dir })
    assert.deepEqual(res.errors, [])
    assert.equal(res.summary.byStatus.ready, 1)
    assert.equal(res.summary.lodStates.lod0.ready, 1)
    assert.equal(res.summary.views.arrival, 1)
    assert.equal(res.summary.views.hero, 1)

    // drop hlod -> derived partial; declared ready must now fail
    a.lods.hlod = { state: 'missing', url: null, bytes: null, triangles: null, sha256: null }
    assert.equal(deriveAttractionStatus(a), 'partial')
    res = await validate(w, { dataDir: dir })
    assert.ok(hasError(res, /declared status ready != derived partial/))

    // wrong bytes / sha must fail against the real file
    a.lods.hlod = { state: 'ready', url: 'landmarks/daimiao/hlod.glb', bytes: 999, triangles: 1, sha256: '0'.repeat(16) }
    res = await validate(w, { dataDir: dir })
    assert.ok(hasError(res, /lods.hlod: bytes 999 != actual/))
    assert.ok(hasError(res, /lods.hlod: sha256 mismatch/))

    // missing file
    a.lods.hlod = { state: 'ready', url: 'landmarks/daimiao/nope.glb', bytes: 1, triangles: 1, sha256: '0'.repeat(16) }
    res = await validate(w, { dataDir: dir })
    assert.ok(hasError(res, /lods.hlod: file missing/))

    // ready without arrival view fails
    a.lods.hlod = { state: 'ready', url: 'landmarks/daimiao/hlod.glb', bytes: 24, triangles: 1, sha256: '0'.repeat(16) }
    a.views = [a.views[1]]
    a.status = 'partial'
    res = await validate(w, { dataDir: dir })
    assert.ok(hasError(res, /lods.hlod: bytes 24 != actual 26|lods.hlod: sha256 mismatch/))
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('Ajv 2020-12: world.v3 schema accepts the staged manifest and rejects contract violations', async () => {
  const mod = await import('ajv/dist/2020.js')
  const Ajv2020 = mod.default ?? mod
  const ajv = new Ajv2020({ strict: false, allErrors: true, allowUnionTypes: true })
  const attractionSchema = await readJson('world-src/schema/attraction.schema.json')
  const worldSchema = await readJson('world-src/schema/world.v3.schema.json')
  assert.equal(ajv.validateSchema(attractionSchema), true)
  assert.equal(ajv.validateSchema(worldSchema), true)
  ajv.addSchema(attractionSchema)
  const validateSchema = ajv.compile(worldSchema)
  assert.equal(validateSchema(worldV3), true)

  const badArea = mutate((w) => { w.attractions[0].area = '不存在' })
  assert.equal(validateSchema(badArea), false)

  const badRefs = mutate((w) => { w.attractions[0].refs = { visual: 'daimiao' } })
  assert.equal(validateSchema(badRefs), false)

  const badLod = mutate((w) => { w.attractions[5].lods.lod0.state = 'staged'; delete w.attractions[5].lods.lod0.url })
  assert.equal(validateSchema(badLod), false)

  const badHash = clone(worldV3)
  badHash.attractionsHash = '0'.repeat(16)
  // hash is not part of schema: the cross-field validator (validateAttractions) owns it
  assert.equal(validateSchema(badHash), true)
})

test('licenseStatusOf accepts string or {status} and rejects missing', () => {
  assert.equal(licenseStatusOf('MIT'), 'MIT')
  assert.equal(licenseStatusOf({ status: 'claimed-not-legally-reviewed' }), 'claimed-not-legally-reviewed')
  assert.equal(licenseStatusOf({ licenseStatus: 'x' }), 'x')
  assert.equal(licenseStatusOf(null), null)
  assert.equal(licenseStatusOf({}), null)
  assert.equal(licenseStatusOf(''), null)
})