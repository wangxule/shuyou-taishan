/**
 * W37 (task-154) unit tests — content-interiors.
 *
 * Covers: world.interiors registration + hash chain; interior anchors/bounds; collision door
 * gap (3D trimesh probe) + wall blocks; gameplay content validity; the "五内景·山门访帖" quest
 * walkthrough through the existing GameplayController (inside-only gating + promptFilter);
 * density ledger / sliding windows; nav + hlod readback.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { validateGameplayContent } from '../../src/gameplay/validate.ts'
import { GameplayController } from '../../src/ui/gameplayController.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readJson = (rel) => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8'))
const sha16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)

const worldV4 = readJson('public/data/world.v4.json')
const worldV2 = readJson('public/data/world.v2.json')
const worldV3 = readJson('public/data/world.v3.json')
const ib = worldV4.interiors
const cells = ib.cells
const content = readJson('world-src/gameplay/w37-interiors.content.json')
const design = readJson('world-src/interiors/w37-interiors.design.json')

// --- 3D point-to-triangle probe (mirrors audit-w37-interiors.mjs blockedStrict) ---
function nearTri3D(t, p, thr = 0.04) {
  const [a, b, c] = t
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
  const nx = ab[1] * ac[2] - ab[2] * ac[1], ny = ab[2] * ac[0] - ab[0] * ac[2], nz = ab[0] * ac[1] - ab[1] * ac[0]
  const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9) return false
  const d = (ap[0] * nx + ap[1] * ny + ap[2] * nz) / nl; if (Math.abs(d) > thr) return false
  const d00 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2], d01 = ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2], d11 = ac[0] * ac[0] + ac[1] * ac[1] + ac[2] * ac[2]
  const d20 = ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2], d21 = ap[0] * ac[0] + ap[1] * ac[1] + ap[2] * ac[2]
  const den = d00 * d11 - d01 * d01; if (Math.abs(den) < 1e-12) return false
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den, u = 1 - v - w
  return u >= -0.02 && v >= -0.02 && w >= -0.02
}
function blockedBySolid(doc, p, thr = 0.04) {
  for (const proxy of doc.proxies) {
    if (!['solid', 'rail', 'door'].includes(proxy.semantic)) continue
    if (proxy.shape.type !== 'trimesh') continue
    const vs = proxy.shape.vertices
    for (const t of proxy.shape.indices) if (nearTri3D([vs[t[0]], vs[t[1]], vs[t[2]]], p, thr)) return proxy.id
  }
  return null
}

test('W37 interiors: 5..8 interior cells registered in v2/v3/v4 with a consistent hash chain', () => {
  assert.ok(cells.length >= 5 && cells.length <= 8, 'expected 5..8 interiors, got ' + cells.length)
  assert.equal(cells.length, 6)
  assert.equal(ib.schemaVersion, 'w37-interiors-1')
  assert.equal(ib.contentHash, sha16(JSON.stringify(cells)))
  assert.deepEqual(worldV2.interiors, ib)
  assert.deepEqual(worldV3.interiors, ib)
  assert.equal(ib.portals.length, 6)
  assert.equal(ib.anchors.length, 24)
  // world route contentHash and W31 union are untouched by the W37 interiors block
  assert.equal(worldV4.contentHash, '4997064cd74b8e0d')
  assert.equal(worldV4.walkableUnion.contentHash, '0a86a610cf984450')
  assert.equal(worldV4.contentHash, sha16(JSON.stringify(worldV4.routes)))
  for (const c of cells) {
    assert.equal(c.kind, 'interior')
    assert.equal(c.routeId, 'full')
    assert.ok(c.s[0] < c.s[1] && c.s[0] >= 0 && c.s[1] <= 9887.0186)
    assert.equal(c.contentHash, sha16(JSON.stringify(c.layers)))
    for (const l of ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']) {
      assert.ok(c.layers[l] && c.layers[l].records.length > 0, c.id + ' layer ' + l)
      assert.equal(c.layers[l].bytes, c.layers[l].records.reduce((n, r) => n + r.bytes, 0))
    }
    assert.equal(c.layers.collision.format, 'collider-proxy-v1')
    assert.equal(c.layers.gameplay.format, 'cell-gameplay-v1')
    assert.equal(c.layers.audio.format, 'cell-audio-v1')
    assert.equal(c.layers.navigation.format, 'nav-cell-v1')
    assert.equal(c.layers.hlod.format, 'hlod-glb-set-v1')
  }
})

test('W37 interiors: anchors inside bounds, portal passable with a >=1.2 x 2.0 m clear opening, local frame sane', () => {
  for (const c of cells) {
    const b = c.bounds
    for (const role of ['door', 'entry', 'exit', 'center']) {
      const a = c.anchors[role]
      assert.ok(a && a.role === role, c.id + ' anchor ' + role)
      for (let k = 0; k < 3; k++) assert.ok(a.position[k] >= b.min[k] && a.position[k] <= b.max[k], c.id + ' anchor outside bounds ' + role)
      assert.ok(ib.anchors.some((x) => x.id === a.id))
    }
    assert.equal(c.portal.passable, true)
    assert.ok(c.portal.clearWidthM >= 1.2 && c.portal.clearHeightM >= 2.0)
    assert.equal(c.portal.id, c.portalId)
    const lf = c.localFrame
    assert.ok(Math.abs(Math.hypot(lf.ux, lf.uz) - 1) < 0.01 && Math.abs(Math.hypot(lf.vx, lf.vz) - 1) < 0.01)
    assert.ok(Math.abs(lf.ux * lf.vx + lf.uz * lf.vz) < 0.01, 'u ⟂ v')
    assert.ok(c.roomLocal.aMin < c.roomLocal.aMax && c.roomLocal.bMin > 0 && c.roomLocal.bMax < 5.6)
    assert.equal(c.streaming.mode, 'portal-lease')
    assert.ok(c.host.chunkId && c.host.s >= 0)
  }
})

test('W37 interiors: collider has a real open doorway (clear path), solid walls, ceiling and furniture', () => {
  for (const c of cells) {
    const doc = readJson('public/data/' + c.layers.collision.records[0].url)
    assert.equal(doc.cellId, c.id)
    assert.equal(doc.routeId, 'full')
    assert.deepEqual(doc.s, c.s)
    assert.equal(doc.overlapM, 1.2)
    assert.equal(doc.proxies.length, c.layers.collision.proxies)
    assert.equal(doc.portals.length, 1)
    assert.equal(doc.portals[0].id, c.portal.id)
    const sc = c.layers.collision.semanticCounts
    assert.ok(sc.ground >= 1 && sc.solid >= 10, c.id + ' semantic counts ' + JSON.stringify(sc))
    const lf = c.localFrame, fy = c.roomLocal.floorY
    const P = (a, b, y) => [lf.origin[0] + lf.ux * a + lf.vx * b, y, lf.origin[2] + lf.uz * a + lf.vz * b]
    // doorway clear: centre line from 2 m outside to 1.5 m inside at 3 body heights
    for (let b = -2.0; b <= 1.5; b += 0.25) for (const v of [0.4, 0.9, 1.6]) assert.equal(blockedBySolid(doc, P(0, b, fy + v)), null, c.id + ' door path blocked at b=' + b + ' v=' + v)
    // door opening width: samples at a +-0.6 clear; wall at a +-1.3 blocked (inner face b=0.33)
    for (const a of [-0.6, 0, 0.6]) assert.equal(blockedBySolid(doc, P(a, 0.17, fy + 1.0)), null, c.id + ' door width clear at a=' + a)
    assert.ok(blockedBySolid(doc, P(-1.3, 0.33, fy + 1.0)), c.id + ' front-left wall should block')
    assert.ok(blockedBySolid(doc, P(1.3, 0.33, fy + 1.0)), c.id + ' front-right wall should block')
    assert.ok(blockedBySolid(doc, P(0, 0.33, fy + 2.7)), c.id + ' lintel should block')
    assert.ok(blockedBySolid(doc, P(-1.85, 2.5, fy + 1.0)), c.id + ' left side wall should block')
    assert.ok(blockedBySolid(doc, P(1.85, 2.5, fy + 1.0)), c.id + ' right side wall should block')
    assert.ok(blockedBySolid(doc, P(0, 5.27, fy + 1.0)), c.id + ' back wall should block')
    assert.ok(blockedBySolid(doc, P(0, 2.8, fy + 3.19)), c.id + ' ceiling should block')
    // every designed furniture item has a solid at a face probe
    const entry = design.interiors.find((e) => e.id === c.id)
    for (const f of entry.furniture) {
      const hit = blockedBySolid(doc, P(f.a[0] + 0.01, (f.b[0] + f.b[1]) / 2, fy + 0.2)) || blockedBySolid(doc, P((f.a[0] + f.a[1]) / 2, f.b[0] + 0.01, fy + 0.2))
      assert.ok(hit, c.id + ' furniture solid missing: ' + f.id)
    }
  }
})

test('W37 content: valid GameplayContent, 25 interactions, 18 codex, 7 items, 1 side quest, inside-only flag conditions', () => {
  assert.deepEqual(validateGameplayContent(content), [])
  assert.equal(content.interactions.length, 25)
  assert.equal(content.codex.length, 18)
  assert.equal(content.items.length, 7)
  assert.equal(content.quests.length, 1)
  const q = content.quests[0]
  assert.equal(q.id, 'w37.side.inners')
  assert.equal(q.stages.length, 3)
  const ids = new Set(content.interactions.map((i) => i.id))
  for (const k of ['hongmen', 'hutian', 'yunbu', 'tianjie', 'yuhuang']) assert.ok(ids.has('int.w37.' + k + '.visit'), 'visit ' + k)
  assert.ok(ids.has('int.w37.quest.take') && ids.has('int.w37.quest.turnin'))
  // every W37 interaction that belongs to an interior requires that interior's inside flag
  for (const it of content.interactions) {
    if (it.id.startsWith('int.w37.quest.')) continue
    const k = it.id.split('.')[2]
    const cell = cells.find((c) => c.id.startsWith('w37-' + k + '-'))
    assert.ok(cell, 'interaction key maps to cell: ' + it.id)
    assert.ok((it.conditions ?? []).some((c) => c.type === 'flag' && c.id === 'w37.inside.' + cell.id), it.id + ' missing inside flag condition')
  }
  // every total s anchor lives on the host s (full arc s)
  for (const it of content.interactions) {
    const k = it.id.startsWith('int.w37.quest.') ? null : it.id.split('.')[2]
    if (k) { const cell = cells.find((c) => c.id.startsWith('w37-' + k + '-')); assert.ok(Math.abs(it.s - cell.host.s) <= 1.0, it.id + ' s anchor within 1 m of host.s (design hostS vs quantised row s)') }
  }
})

test('W37 quest walkthrough through GameplayController: inside gating → take → 5 visits → turn-in → rewards', () => {
  const inside = new Set()
  const ctrl = new GameplayController({ content, initialS: 0, promptFilter: (p) => !p.id.startsWith('int.w37.') || inside.size > 0 })
  const runtime = ctrl.runtime
  const order = ['w37-hongmen-tea', 'w37-hutian-tea', 'w37-yunbu-tea', 'w37-tianjie-inn', 'w37-yuhuang-hall', 'w37-tangmoya-study']
  // outside: no W37 prompt visible through the promptFilter
  ctrl.setS(cells[0].host.s)
  assert.equal(ctrl.snapshot().prompt, null, 'no W37 prompt outside (promptFilter)')
  const used = []
  for (const id of order) {
    const c = cells.find((x) => x.id === id)
    // enter: set the inside flag the app sets on inside-change
    inside.add(id)
    runtime.applyEffects([{ type: 'setFlag', id: 'w37.inside.' + id, value: true }])
    ctrl.setS(c.host.s)
    for (let k = 0; k < 8; k++) {
      const p = ctrl.snapshot().prompt
      if (!p) break
      assert.ok(p.id.startsWith('int.w37.'), 'prompt should be a W37 interaction, got ' + p.id)
      assert.equal(p.available, true, p.id + ' should be available inside (flag set)')
      const r = ctrl.interact()
      assert.equal(r.ok, true, 'interact failed: ' + p.id + ' ' + JSON.stringify(r))
      used.push(p.id)
    }
    runtime.applyEffects([{ type: 'setFlag', id: 'w37.inside.' + id, value: false }])
    inside.delete(id)
  }
  const st = ctrl.runtime.state
  assert.equal(st.quests['w37.side.inners']?.status, 'completed')
  assert.ok(st.codex.includes('codex.w37.quest'))
  assert.equal(st.codex.filter((c) => c.startsWith('codex.w37.')).length, 18)
  assert.ok((st.inventory['item.w37.visit_rubbing'] ?? 0) >= 1)
  assert.equal(st.flags['w37.side.inners.done'], true)
  assert.equal(st.counters['w37.side.completions'], 1)
  for (const id of ['int.w37.quest.take', 'int.w37.quest.turnin', ...['hongmen', 'hutian', 'yunbu', 'tianjie', 'yuhuang'].map((k) => 'int.w37.' + k + '.visit')]) assert.ok(used.includes(id), 'used ' + id)
  // after leaving, the promptFilter hides W37 prompts again
  ctrl.setS(cells[0].host.s)
  assert.equal(ctrl.snapshot().prompt, null)
})

test('W37 density: 49 new perceptible points integrate with W36 (818 total, 0/393 windows below 3, >=3 per interior)', () => {
  const ledger = readJson('world-src/content/w37-interior-density.json')
  const dens = readJson('evidence/pano-w37/content-density.json')
  assert.equal(ledger.points.length, 49)
  assert.equal(dens.after.points, 818)
  assert.equal(dens.after.below3Windows, 0)
  assert.equal(dens.before.below3Windows, 0)
  assert.ok(dens.after.minWindowCount >= 3)
  assert.equal(dens.pass, true)
  assert.equal(Object.keys(dens.after.addedByInterior).length, 6)
  for (const n of Object.values(dens.after.addedByInterior)) assert.ok(n >= 3)
  assert.equal(dens.windows.length, 393)
})

test('W37 cell gameplay docs: 49 nodes, contentRefs resolve, questStages reference the real quest', () => {
  let nodes = 0, refs = 0
  for (const c of cells) {
    const g = readJson('public/data/' + c.layers.gameplay.records[0].url)
    assert.equal(g.cellId, c.id)
    assert.equal(g.schemaVersion, 'cell-gameplay-v1')
    assert.deepEqual(g.s, c.s)
    assert.equal(g.nodes.length, c.layers.gameplay.nodes)
    assert.equal(g.summary.nodes, g.nodes.length)
    nodes += g.nodes.length
    for (const n of g.nodes) {
      if (n.category && !['see', 'hear', 'do', 'keep'].includes(n.category)) assert.fail('bad category')
      if (n.contentRef) {
        refs++
        const doc = readJson(n.contentRef.file)
        assert.ok(doc[n.contentRef.collection].some((x) => x.id === n.contentRef.id), 'contentRef ' + n.contentRef.id)
      }
    }
    for (const st of g.questStages) {
      const q = content.quests.find((x) => x.id === st.questId)
      assert.ok(q && q.stages.some((s) => s.id === st.stageId))
    }
  }
  assert.equal(nodes, 49)
  assert.equal(refs, 31)
})

test('W37 nav blocks + HLOD GLBs read back consistently', () => {
  for (const c of cells) {
    const nav = readJson('public/data/' + c.layers.navigation.records[0].url)
    assert.equal(nav.schemaVersion, 'nav-cell-v1')
    assert.equal(nav.cellId, c.id)
    assert.deepEqual(nav.s, c.s)
    assert.equal(nav.nodes.length, c.layers.navigation.nodes)
    assert.equal(nav.edges.length, c.layers.navigation.edges)
    nav.nodes.forEach((n, i) => assert.equal(n.id, i))
    for (const e of nav.edges) assert.ok(e[0] < e[1] && e[2] > 0 && ['along', 'lateral', 'diagonal'].includes(e[3]))
    const hrec = c.layers.hlod.records[0]
    const buf = readFileSync(resolve(ROOT, 'public/data', hrec.url))
    assert.equal(buf.readUInt32LE(0), 0x46546c67)
    const jlen = buf.readUInt32LE(12)
    const j = JSON.parse(buf.slice(20, 20 + jlen).toString('utf8'))
    let tris = 0
    for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3
    assert.equal(tris, hrec.triangles)
    assert.equal(tris, c.layers.hlod.triangles)
    assert.equal(tris, c.stats.hlodTriangles)
  }
})

test('W37 static audit report is complete (182/182 PASS)', () => {
  const a = readJson('evidence/pano-w37/static-audit.json')
  assert.equal(a.failed, 0)
  assert.equal(a.passed, a.checks.length)
  assert.ok(a.passed >= 180)
  assert.equal(a.summary.world.interiorsContentHash, ib.contentHash)
})
