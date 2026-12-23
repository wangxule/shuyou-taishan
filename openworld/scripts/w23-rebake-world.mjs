/**
 * W23 world rebake (after build-w23-stair-profile + w23-stairs-visual):
 *  1) full.guide / arcLength -> new W23 full-profile (19999 rows, zeroLengthSteps 6249)
 *  2) full collision: adoptColliderProxyV1(routes:['full']) + courtyard cut (65 ramps from new profile)
 *  3) nav: strip old navigation -> attachNavigationToWorld (fresh nav graphs all 3 routes; full 66 cells)
 *  4) write world.v2 + world.v3 routes/contentHash
 * Usage: node scripts/w23-rebake-world.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadBakeContext, adoptColliderProxyV1, applyFullCourtyardCut } from './collision-proxy-bake.mjs'
import { attachNavigationToWorld } from './b4-nav-layer.mjs'
import { navSourceProjection } from './build-nav-graph.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha(b).slice(0, 16)
const profBuf = readFileSync(join(DATA, 'generated', 'full-profile.json')); const prof = JSON.parse(profBuf.toString('utf8'))
const w = JSON.parse(readFileSync(join(DATA, 'world.v2.json'), 'utf8')); const w3 = JSON.parse(readFileSync(join(DATA, 'world.v3.json'), 'utf8'))
const full = w.routes.find((r) => r.id === 'full')

// 1. guide + arcLength
full.guide = { ...full.guide, bytes: profBuf.length, sha256: sha16(profBuf) }
full.arcLength = { ...full.arcLength, rows: prof.rows, zeroLengthSteps: prof.arcLength.zeroLengthSteps, sMax: prof.arcLength.sMax, note: prof.arcLength.note }
full.notes = (full.notes || []).filter((x) => !x.startsWith('W23 (task-141)'))
full.notes.push('W23 (task-141): 12 new stair windows / 4616 steps added per W10 core plan -> 15 stair sections / 6249 steps; full-profile y re-graded inside windows; full collision/nav/visual re-baked; 26 station anchors refreshed; full route only (stairs route unchanged).')

// 2. collision (clear old mixed layers first: full-000 is null from courtyard cut)
for (const c of full.cells) c.layers.collision = null
const ctx = loadBakeContext(ROOT, w)
// W23: collision ramp = one row per tread (tread end) + non-stair rows; skip the intermediate old-polyline vertex rows we inserted inside treads for G2 arc length (they would create tiny steep triangles from the foot row).
{
  const A = prof.arrays; const keep = []
  for (let i = 0; i < A.s.length; i++) { const internalVertex = A.stepIdx[i] >= 0 && i + 1 < A.s.length && A.stepIdx[i + 1] === A.stepIdx[i] && A.zoneIdx[i + 1] === A.zoneIdx[i]; if (!internalVertex) keep.push(i) }
  const fa = {}; for (const k of ['s', 'x', 'y', 'z', 'tx', 'tz', 'stepIdx', 'zoneIdx', 'riser']) fa[k] = keep.map((i) => A[k][i])
  ctx.fullProfile = { ...prof, rows: keep.length, arrays: fa }
  console.log('W23 collision profile: rows', keep.length, 'from', A.s.length)
}
const coll = await adoptColliderProxyV1(w, ctx, { routes: ['full'] })
const cut = applyFullCourtyardCut(w)
console.log('W23 collision:', JSON.stringify(coll.routeSummaries[0]), 'courtyardCut', JSON.stringify(cut.cells))

// 3. navigation: strip old nav, attach fresh graphs for all 3 routes
const preNav = structuredClone(w)
for (const r of preNav.routes) { delete r.navigation; for (const c of r.cells) { c.layers.navigation = null; c.contentHash = sha16(Buffer.from(JSON.stringify(c.layers))) } }
preNav.contentHash = sha16(Buffer.from(JSON.stringify(preNav.routes)))
const att = await attachNavigationToWorld(preNav, { dataDir: DATA, navOutDir: join(DATA, 'generated', 'nav'), worldPath: join(DATA, 'world.v2.json'), requireNavigation: true, writeFiles: true })
const proj = navSourceProjection(preNav)
for (const rid of ['full', 'street', 'stairs']) {
  const ms = att.navManifestSources[rid].world
  if (ms.contentHash !== proj.contentHash || ms.sha256 !== proj.sha256 || ms.bytes !== proj.bytes) throw new Error('W23: nav manifest sources.world != navSourceProjection for ' + rid + ': ' + JSON.stringify(ms.contentHash) + ' vs ' + proj.contentHash)
}
console.log('W23 nav: full nodes', att.routes.find(r=>r.routeId==='full').nodes, 'edges', att.routes.find(r=>r.routeId==='full').edges, 'manifests', att.routes.map(r=>r.routeId+':'+r.manifest.sha256).join(' '))

// 4. write world v2/v3
preNav.contentHash = sha16(Buffer.from(JSON.stringify(preNav.routes)))
w3.routes = preNav.routes; w3.contentHash = preNav.contentHash
writeFileSync(join(DATA, 'world.v2.json'), JSON.stringify(preNav, null, 2) + '\n')
writeFileSync(join(DATA, 'world.v3.json'), JSON.stringify(w3, null, 2) + '\n')
console.log('W23 world written: contentHash', preNav.contentHash, 'w16StairsVisual?', !!preNav.w16StairsVisual, 'w23?', !!preNav.w23StairsVisual)
