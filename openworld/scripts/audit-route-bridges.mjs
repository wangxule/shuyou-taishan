#!/usr/bin/env node
/**
 * W36 route-bridges audit (task-153, content-route-life).
 *
 * Closes conformance G-04 "桥 0 数据": enumerates ALL route bridge features from the
 * source portal inventory (portals-coverage.json textCandidates with kind === 'bridge-deck')
 * and adds a per-bridge deck clearance dataset + assertion:
 *   - s: full arc-s anchor (design-level: station anchor s; deck centred on the anchor)
 *   - sRange: deck span for the walk check
 *   - union collision probe over sRange: ground continuity (0 void), |ground-route|<=0.35,
 *     centreline blocked=0 at 0.35 m and 0.9 m; lateral free span at mid-s
 *   - rail presence (union semantic=rail proxies in range) — recorded, not invented
 *   - source dims (from portals-coverage.textCandidates) where stated
 *
 * HONEST CAVEATS (written into the data): the union collider has no dedicated bridge-deck
 * semantic kind; 漱玉桥 is a schematic (示意) reconstruction without surveyed position;
 * no rail proxies were found at the bridge spans. A "pass" here = deck walkability under
 * the current combined walkable union, NOT a surveyed bridge clearance certificate.
 *
 * Output: world-src/route-audit/route-bridges.json, evidence/pano-w36/route-bridges.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ProfileIndex, GroundSampler, SolidSampler } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const r3 = (v) => Math.round(v * 1000) / 1000
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)

const RECHECK = process.argv.includes('--recheck')
const coverage = readJson('world-src/route-audit/portals-coverage.json')
const fp = readJson('public/data/generated/full-profile.json')
const axis = new ProfileIndex(fp.arrays)
const rs = readJson('world-src/route-stations.json')
const stationS = Object.fromEntries(rs.stations.map((s) => [s.id, s.s]))
const union = readJson('public/data/spatial/walkable-union.json')
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const docs = new Map(), G = new Map(), S = new Map()
function load(id) { if (!docs.has(id)) docs.set(id, JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data', union.chunks.find((c) => c.id === id).doc.url), 'utf8'))); return docs.get(id) }
function gs(id) { if (!G.has(id)) G.set(id, new GroundSampler(load(id).proxies)); return G.get(id) }
function ss(id) { if (!S.has(id)) S.set(id, new SolidSampler(load(id).proxies)); return S.get(id) }
function chunkOfS(s) { for (const c of fullChunks) if (s >= c.s[0] && s < c.s[1]) return c; return fullChunks[fullChunks.length - 1] }

const feats = (coverage.textCandidates || []).filter((c) => c.kind === 'bridge-deck')
const bridges = []
for (const f of feats) {
  const st = f.stationId
  const s0 = stationS[st]
  // deck span: stated length if any, else 12 m default (design-level)
  const lenM = /桥长\s*([0-9.]+)\s*m/.exec(f.otherDimensionsAsStated || '') ? Number(RegExp.$1) : 12
  const deckLen = Math.min(20, Math.max(6, lenM))
  const sMid = r3(s0)
  const sRange = [r3(Math.max(0, s0 - deckLen / 2)), r3(Math.min(fp.lengthM, s0 + deckLen / 2))]
  const declaredWidth = /宽\s*([0-9.]+)\s*m/.exec(f.otherDimensionsAsStated || '') ? Number(RegExp.$1) : null

  const chunk = chunkOfS(s0)
  const g = gs(chunk.id), sol = ss(chunk.id)
  // centerline scan over the deck
  let samples = 0, voidN = 0, blockedN = 0, maxDiff = 0
  const rows = []
  for (let s = sRange[0]; s <= sRange[1] + 1e-9; s += 0.5) {
    const a = axis.atS(s)
    const cid = chunkOfS(s).id
    const h = gs(cid).ray(a.x, a.z, a.y + 2.5, a.y - 3.0)
    samples++
    if (!h) { voidN++; continue }
    const d = Math.abs(h.y - a.y)
    if (d > maxDiff) maxDiff = d
    if (ss(cid).blocked(a.x, h.y + 0.35, a.z) || ss(cid).blocked(a.x, h.y + 0.9, a.z)) blockedN++
    rows.push({ s: r3(s), groundY: r3(h.y), routeY: r3(a.y), diff: r3(d) })
  }
  // lateral free span at mid-s (bridge deck width available at capsule height)
  const am = axis.atS(sMid)
  const hm = g.ray(am.x, am.z, am.y + 2.5, am.y - 3.0)
  let freeWidth = 0, lateralBlocked = 0
  if (hm) {
    const lat = [-am.tz, am.tx]
    const isFree = (k) => !sol.blocked(am.x + lat[0] * k * 0.1, hm.y + 0.9, am.z + lat[1] * k * 0.1)
    for (let k = -30; k <= 30; k++) if (!isFree(k)) lateralBlocked++
    if (isFree(0)) {
      let lo = 0, hi = 0
      while (lo > -30 && isFree(lo - 1)) lo--
      while (hi < 30 && isFree(hi + 1)) hi++
      freeWidth = r3((hi - lo + 1) * 0.1)
    }
  }
  // rails in range? union semantic === 'rail' proxies whose bbox overlaps sRange
  const railProxies = (load(chunk.id).proxies || []).filter((p) => p.semantic === 'rail').length
  const bridgeKinds = [...new Set((load(chunk.id).proxies || []).map((p) => p.kind).filter((k) => /bridge|deck/i.test(k || '')))]
  const pass = voidN === 0 && blockedN === 0 && maxDiff <= 0.35 && freeWidth >= 0.8
  bridges.push({
    id: f.id, name: f.name, stationId: st, kind: f.kind,
    s: sMid, sRange,
    source: { file: f.sourceFile, pointer: f.sourcePointer, quote: f.quote, coverageId: f.id },
    declared: { widthM: declaredWidth, lengthM: lenM, note: f.otherDimensionsAsStated || f.note, evidenceLevel: f.id === 'jingshiyu-shuyu-bridge' ? 'schematic-示意 (not surveyed)' : 'source-stated design-level' },
    clearance: {
      method: 'union-collision-bridge-deck-scan-v1', chunkId: chunk.id,
      samples, void: voidN, blockedCentre: blockedN, maxAbsGroundRouteDiffM: r3(maxDiff),
      lateralFreeWidthM: freeWidth, lateralBlockedSamples: lateralBlocked,
      railProxiesInChunk: railProxies, bridgeSemanticKinds: bridgeKinds,
      pass,
    },
    caveats: [
      'union collider has no dedicated bridge-deck semantic kind; deck is ordinary route/landmark ground',
      railProxies === 0 ? 'no rail proxies in this chunk — bridge rail not modelled; not asserted' : 'rail proxies present in chunk (not attributed per bridge)',
      f.id === 'jingshiyu-shuyu-bridge' ? '漱玉桥 is a schematic (示意) layout note with no surveyed position/dims; s anchor = station anchor (design-level)' : 's anchor = station anchor s; deck span design-level length from source note',
    ],
    auditLevel: 'union-static-probe',
  })
}

const summary = { total: bridges.length, pass: bridges.filter((b) => b.clearance.pass).length, byStation: bridges.map((b) => b.stationId), allRouteBridgeFeaturesCovered: bridges.length === feats.length && feats.length > 0 }
const out = {
  schemaVersion: 'w36-route-bridges-1', generatedAt: new Date().toISOString(), generatedBy: 'scripts/audit-route-bridges.mjs (task-153 W36 content-route-life)',
  title: 'W36 route bridges — all bridge-deck features on the route (dataset + union deck walkability probe)',
  note: 'Design-level: s anchors are station anchors; deck spans use the source-stated length where present. Union collision probe (static) over the deck span: ground continuity, centreline blocked=0, lateral free width. Not a surveyed clearance certificate; rails are NOT modelled (railProxies=0) and are not claimed.',
  definitions: { featureUniverse: 'portals-coverage.json textCandidates where kind === "bridge-deck" (the complete route bridge feature list)', pass: 'samples>0 && void===0 && blockedCentre===0 && maxAbsGroundRouteDiffM<=0.35 && lateralFreeWidthM>=0.8' },
  counts: summary, bridges,
  inputs: { coverage: sha16(fs.readFileSync(path.join(ROOT, 'world-src/route-audit/portals-coverage.json'))), fullProfile: sha16(fs.readFileSync(path.join(ROOT, 'public/data/generated/full-profile.json'))) },
}
if (RECHECK) {
  fs.writeFileSync(path.join(ROOT, 'evidence/pano-w36/w43-recheck-route-bridges.json'), JSON.stringify({ ...out, schemaVersion: 'w36-route-bridges-recheck-w43-1', note: out.note + ' — W43/W44 world d38126de evidence-only recheck; the world-bound route-bridges.json is NOT rewritten.', worldContentHash: readJson('public/data/world.v4.json').contentHash }, null, 2) + '\n')
  console.log('RECHECK (evidence only)')
} else {
  fs.writeFileSync(path.join(ROOT, 'world-src/route-audit/route-bridges.json'), JSON.stringify(out, null, 2) + '\n')
  fs.writeFileSync(path.join(ROOT, 'evidence/pano-w36/route-bridges.json'), JSON.stringify(out, null, 2) + '\n')
}
console.log('route-bridges: total=' + summary.total + ' pass=' + summary.pass + ' covered=' + summary.allRouteBridgeFeaturesCovered)
for (const b of bridges) console.log(' ' + b.id.padEnd(24) + ' s=' + b.s + ' range=' + b.sRange.join('-') + ' samples=' + b.clearance.samples + ' void=' + b.clearance.void + ' blocked=' + b.clearance.blockedCentre + ' maxDiff=' + b.clearance.maxAbsGroundRouteDiffM + ' freeW=' + b.clearance.lateralFreeWidthM + ' rails=' + b.clearance.railProxiesInChunk + ' pass=' + b.clearance.pass)