/**
 * M13: overlay the M12 v4 realistic art sets on world.v2 (after the base bake).
 *
 *   route full   (0–8902.465 m arc-length s) -> 66 allpaving chunks: v3 geometry with v4 paving PBR
 *                (cell s = mapped chunk boundaries; collision + guide arc s already set).
 *   route stairs (8251.5–8890.1 m) -> 11 man18 chunks (v4 stairs + v4 balustrade).
 *                Per-cell ramp collision is regenerated from the raw profile; v3
 *                props are filtered to non-balustrade props only (pines/cypress/
 *                rocks/steles) because man18 already carries the v4 balustrade.
 *
 * The caller must recompute worldV2.contentHash after this function returns.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cloneDocument, prune, weld } from '@gltf-transform/functions'

const BALUSTRADE_MAX_LAT = 3.2
const STAIRS_LATS = [-2.3, 0, 2.3]
const STAIRS_DYS = [-0.0, 0.018, 0.0]

function nearestProfileRow(a, x, z) {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < a.x.length; i += 8) {
    const dx = a.x[i] - x, dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = i }
  }
  const lo = Math.max(0, best - 8), hi = Math.min(a.x.length - 1, best + 8)
  for (let i = lo; i <= hi; i++) {
    const dx = a.x[i] - x, dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = i }
  }
  const lat = (x - a.x[best]) * -a.tz[best] + (z - a.z[best]) * a.tx[best]
  return { s: a.s[best], lat }
}

export async function applyV4Overlay(worldV2, ctx) {
  const { data, io, sha, layerRecord, profile, fullChunkBoundariesArc } = ctx
  const pavingManifest = JSON.parse(await readFile(join(data, 'v4', 'corridor', 'allpaving', 'allpaving-manifest.json'), 'utf8'))
  const man18Manifest = JSON.parse(await readFile(join(data, 'v4', 'corridor', 'man18-full-manifest.json'), 'utf8'))

  // --- 1) full route: v4 allpaving visual records (same geometry as v3) ---------
  const full = worldV2.routes.find((r) => r.id === 'full')
  if (!full) throw new Error('M13 v4 overlay: world.v2 has no full route')
  for (const cell of full.cells) {
    const m = /^full-(\d+)$/.exec(cell.id)
    if (!m) throw new Error('M13 v4 overlay: unexpected full cell id ' + cell.id)
    const chunk = pavingManifest.chunks.find((c) => c.index === Number(m[1]))
    if (!chunk) throw new Error('M13 v4 overlay: allpaving manifest missing chunk ' + m[1])
    // B1 G2: full cell s is arc length (mapped raw chunk boundary), not raw fromM/toM.
    const cb = fullChunkBoundariesArc?.[chunk.index]
    const expectFrom = cb ? cb.from : chunk.fromM
    const expectTo = cb ? cb.to : chunk.toM
    if (Math.abs(expectFrom - cell.s[0]) > 1e-6 || Math.abs(expectTo - cell.s[1]) > 1e-6) {
      throw new Error(`M13 v4 overlay: paving chunk ${chunk.index} range mismatch with ${cell.id}`)
    }
    const rec = await layerRecord(chunk.file, {
      schemaVersion: 'gltf2', triangles: chunk.tris, artSet: 'm12-v4-allpaving', material: 'v4_paving_slab_all',
    })
    cell.layers.visual = {
      format: 'glb', bytes: rec.bytes, records: [rec], triangles: chunk.tris,
      artSet: 'm12-v4-allpaving', material: 'v4_paving_slab_all',
    }
    cell.stats.visualBytes = rec.bytes
    cell.stats.triangles = chunk.tris
    cell.contentHash = sha(JSON.stringify(cell.layers))
  }
  full.sourceIds = [...new Set([...(full.sourceIds ?? []), 'v4-allpaving-manifest', 'v4-textures-manifest'])]
  full.artSet = 'm12-v4-allpaving'
  console.log('M13 v4: swapped full route visuals to', full.cells.length, 'allpaving chunks')

  // --- 2) stairs route: 11 man18 chunks + per-cell collision + filtered props ---
  const oldStairs = worldV2.routes.find((r) => r.id === 'stairs')
  if (!oldStairs) throw new Error('M13 v4 overlay: world.v2 has no stairs route')
  const chunks = [...man18Manifest.chunks].sort((a, b) => a.sFrom - b.sFrom)
  for (let i = 1; i < chunks.length; i++) {
    if (Math.abs(chunks[i].sFrom - chunks[i - 1].sTo) > 1e-6) throw new Error('M13 v4 overlay: man18 chunks are not contiguous')
  }
  const pa = profile.arrays

  // Classify v3 props triangles by lateral offset from the profile centreline.
  // v3 balustrade (|lat|≈2.8) is dropped: v4 man18 carries the v4 balustrade.
  const propsDoc = await io.read(join(data, 'corridor', 'props-shibapan.glb'))
  const propPrim = propsDoc.getRoot().listMeshes()[0].listPrimitives()[0]
  const propPos = propPrim.getAttribute('POSITION').getArray()
  const propIdx = propPrim.getIndices().getArray()
  const propBuckets = chunks.map(() => [])
  let propsKept = 0, propsDropped = 0
  for (let t = 0; t < propIdx.length; t += 3) {
    const a0 = propIdx[t] * 3, b0 = propIdx[t + 1] * 3, c0 = propIdx[t + 2] * 3
    const cx = (propPos[a0] + propPos[b0] + propPos[c0]) / 3
    const cz = (propPos[a0 + 2] + propPos[b0 + 2] + propPos[c0 + 2]) / 3
    const near = nearestProfileRow(pa, cx, cz)
    if (Math.abs(near.lat) < BALUSTRADE_MAX_LAT) { propsDropped++; continue }
    let ci = chunks.findIndex((c) => near.s >= c.sFrom && near.s < c.sTo)
    if (ci < 0) ci = near.s < chunks[0].sFrom ? 0 : chunks.length - 1
    propBuckets[ci].push(propIdx[t], propIdx[t + 1], propIdx[t + 2])
    propsKept++
  }
  console.log('M13 v4: props kept', propsKept, 'tris / dropped v3 balustrade', propsDropped, 'tris')

  const cells = []
  for (let ci = 0; ci < chunks.length; ci++) {
    const c = chunks[ci]
    const id = 'stairs-' + String(ci).padStart(2, '0')
    // Ramp collision: non-riser profile rows for this cell, 1.2 m overlap at both ends.
    const keep = []
    for (let i = 0; i < pa.s.length; i++) {
      if (pa.riser[i]) continue
      if (pa.s[i] >= c.sFrom - 1.2 && pa.s[i] <= c.sTo + 1.2) keep.push(i)
    }
    const collisionRel = `generated/${id}.collision.json`
    await writeFile(join(data, collisionRel), JSON.stringify({
      schemaVersion: 'p1-stairs-collision-cell-1', cell: id, sRange: [c.sFrom, c.sTo],
      lats: STAIRS_LATS, dys: STAIRS_DYS, rows: keep.length,
      data: {
        s: keep.map((i) => pa.s[i]), x: keep.map((i) => pa.x[i]), y: keep.map((i) => pa.y[i]),
        z: keep.map((i) => pa.z[i]), tx: keep.map((i) => pa.tx[i]), tz: keep.map((i) => pa.tz[i]),
      },
    }, null, 2) + '\n')
    const collisionRec = await layerRecord(collisionRel, { schemaVersion: 'p1-stairs-collision-cell-1' })

    const visRecs = [await layerRecord(c.file, { schemaVersion: 'gltf2', triangles: c.tris, steps: c.steps, artSet: 'm12-v4-man18' })]
    let tris = c.tris
    const bucket = propBuckets[ci]
    if (bucket.length) {
      const docP = cloneDocument(propsDoc)
      const primP = docP.getRoot().listMeshes()[0].listPrimitives()[0]
      const acc = docP.createAccessor('v4_props_cell_index_' + ci).setType('SCALAR').setArray(new Uint32Array(bucket)).setBuffer(docP.getRoot().listBuffers()[0])
      primP.setIndices(acc)
      await docP.transform(weld(), prune())
      const propGlb = await io.writeBinary(docP)
      const propRel = `corridor/cells/${id}.props.glb`
      await writeFile(join(data, propRel), propGlb)
      visRecs.push(await layerRecord(propRel, { schemaVersion: 'gltf2', artSet: 'm12-v3-props-nonbalustrade' }))
      tris += bucket.length / 3
    }
    const visualBytes = visRecs.reduce((a, r) => a + r.bytes, 0)
    const layers = {
      visual: { format: 'glb-set', bytes: visualBytes, records: visRecs, triangles: tris, artSet: 'm12-v4-man18' },
      collision: {
        format: 'stairs-ramp-rows-v1', bytes: collisionRec.bytes, records: [collisionRec], rows: keep.length,
        ground: { lats: STAIRS_LATS, dys: STAIRS_DYS, note: 'riser rows omitted at build time; hidden 3-column ramp' },
      },
      gameplay: null, navigation: null, audio: null, hlod: null,
    }
    cells.push({
      id, title: `十八盘 v4 ${ci + 1} · ${c.sFrom}–${c.sTo} m`, routeId: 'stairs', s: [c.sFrom, c.sTo],
      contentHash: sha(JSON.stringify(layers)), layers,
      stats: { visualBytes, triangles: tris, steps: c.steps, propsTriangles: bucket.length / 3 },
    })
    console.log('M13 v4 stairs cell', id, c.sFrom + '–' + c.sTo, 'tris', tris, 'collisionRows', keep.length)
  }

  const newStairs = {
    ...oldStairs,
    sMin: chunks[0].sFrom,
    sMax: chunks[chunks.length - 1].sTo,
    spawn: { ...oldStairs.spawn },
    streaming: { ...oldStairs.streaming, lookaheadM: 70, unloadBehindM: 20 },
    sourceIds: [...new Set([...(oldStairs.sourceIds ?? []), 'v4-man18-full-manifest', 'v4-textures-manifest'])],
    cells,
    artSet: 'm12-v4-man18',
    notes: [
      ...(oldStairs.notes ?? []),
      'M13 v4: 11 man18 chunks replace the v3 corridor-041/042 + v3 balustrade props for s 8251.5–8890.1; collision rows are regenerated from the raw profile (same 3-column ramp, riser rows omitted).',
      'M13 v4: remaining props are the v3 non-balustrade kit (pines/cypress/rocks/steles), filtered by lateral offset and split per cell.',
    ],
  }
  worldV2.routes[worldV2.routes.findIndex((r) => r.id === 'stairs')] = newStairs
  console.log('M13 v4: stairs route now', newStairs.sMin, '..', newStairs.sMax, 'with', cells.length, 'cells')

  return {
    version: 'm12-v4',
    full: { artSet: 'm12-v4-allpaving', cells: full.cells.length, manifest: 'v4/corridor/allpaving/allpaving-manifest.json' },
    stairs: {
      artSet: 'm12-v4-man18', cells: cells.length, s: [newStairs.sMin, newStairs.sMax],
      triangles: cells.reduce((a, c) => a + c.stats.triangles, 0),
      propsTrianglesKept: propsKept, propsTrianglesDroppedBalustrade: propsDropped,
      manifest: 'v4/corridor/man18-full-manifest.json',
    },
    textures: 'v4/textures/{stair_tread,stone_balustrade,granite_paving}',
  }
}
