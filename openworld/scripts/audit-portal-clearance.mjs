#!/usr/bin/env node
/**
 * W36 portal-clearance audit (task-153, content-route-life).
 *
 * Closes the conformance G-04 gap "portal 4/20 audited": builds a single 20-row
 * portal-clearance dataset by combining
 *   - world-src/route-audit/portals-coverage.json       (20 source portal objects)
 *   - world-src/route-audit/portals-street.json          (4 street portals, previously audited)
 *   - world-src/route-audit/portals-web-research.json    (16 source portals: dims / derived s)
 * with a NEW static union-collision probe at each portal's current world position:
 *   - ground height from the union GroundSampler
 *   - a lateral x height blocked-sample grid from the union SolidSampler
 *   - clearWidthM / clearHeightM measured from the free span
 *   - depth path (approach) 0.9 m centre line samples along the portal outward axis
 *
 * Level of proof (stated per row, not overclaimed):
 *   street-audited       : previously audited street portals (s/width/height/clearanceS),
 *                          plus this probe on current union collision.
 *   union-static-probe   : new probe only — no physical walked traversal; reachability from
 *                          the route is not claimed unless sNearestDistanceM <= 3.0.
 * The probe proves "current combined walkable collider has a free opening of measured size
 * at this portal's world position"; it is NOT a measured survey and NOT a walked e2e.
 *
 * Output: world-src/route-audit/portal-clearance.json, evidence/pano-w36/portal-clearance.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ProfileIndex, GroundSampler, SolidSampler } from './lib/spatial-geom.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const sha16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
const r3 = (v) => Math.round(v * 1000) / 1000
const r2 = (v) => Math.round(v * 100) / 100

const coverage = readJson('world-src/route-audit/portals-coverage.json')
const streetAudit = readJson('world-src/route-audit/portals-street.json')
const web = readJson('world-src/route-audit/portals-web-research.json')
const fp = readJson('public/data/generated/full-profile.json')
const axis = new ProfileIndex(fp.arrays)
const union = readJson('public/data/spatial/walkable-union.json')
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
// W43 (task-160): the 4 street portals were relocated to full arc s. --recheck replays the probe at the
// W43 alignment centre/s and writes ONLY an evidence file (never touches the world-bound portal-clearance.json).
const RECHECK = process.argv.includes('--recheck')
const alignment = fs.existsSync(path.join(ROOT, 'world-src/spatial/portal-alignment.json')) ? readJson('world-src/spatial/portal-alignment.json') : null
const alignByName = new Map((alignment?.streetPortals || []).map((a) => [a.name, a]))

const docs = new Map(), G = new Map(), S = new Map()
function load(id) { if (!docs.has(id)) docs.set(id, JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data', union.chunks.find((c) => c.id === id).doc.url), 'utf8'))); return docs.get(id) }
function gs(id) { if (!G.has(id)) G.set(id, new GroundSampler(load(id).proxies)); return G.get(id) }
function ss(id) { if (!S.has(id)) S.set(id, new SolidSampler(load(id).proxies)); return S.get(id) }
function chunkOfS(s) { for (const c of fullChunks) if (s >= c.s[0] && s < c.s[1]) return c; return fullChunks[fullChunks.length - 1] }
function neighborChunks(c) { const i = fullChunks.indexOf(c); return [c, fullChunks[i - 1], fullChunks[i + 1]].filter(Boolean) }

const AXIS = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] }

const streetById = new Map(streetAudit.portals.map((p) => [p.id, p]))
const webById = new Map(web.portals.map((p) => [p.id, p]))
// portals-coverage uses full ids; street audit uses short auditIds. Map via station/name:
const streetByPortal = new Map()
for (const p of coverage.portals) {
  if (p.coverage !== 'audited-street') continue
  for (const s of streetAudit.portals) {
    if (s.s === p.s || (p.name && s.name && p.name.includes(s.name))) streetByPortal.set(p.id, s)
  }
}
const webByPortal = new Map()
for (const p of coverage.portals) {
  if (p.coverage === 'audited-street') continue
  if (webById.has(p.id)) webByPortal.set(p.id, webById.get(p.id))
}

const rows = []
for (const p of coverage.portals) {
  const xz = p.layoutWorldXZ
  const al = RECHECK ? (alignByName.get(p.name) || null) : null
  const useAl = !!(al && streetByPortal.has(p.id))
  // street portals: the audited clearance is on the centerline walkway; probe the centerline point
  // (layout XZ of the old street layout can sit on the re-lofted arch wall).
  const probeXZ = useAl ? [al.center[0], al.center[2]] : (streetByPortal.has(p.id) && p.centerlineWorld) ? [p.centerlineWorld[0], p.centerlineWorld[2]] : xz
  const near = axis.nearest((useAl ? probeXZ : xz)[0], (useAl ? probeXZ : xz)[1])
  const chunk = chunkOfS(near.s)
  const st = streetByPortal.get(p.id) || null
  const wr = webByPortal.get(p.id) || null

  // ground height at the portal centre: try own chunk then neighbours
  let gy = null, gyChunk = null
  for (const c of neighborChunks(chunk)) {
    const h = gs(c.id).ray(probeXZ[0], probeXZ[1], fp.arrays.y[near.i] + 30, fp.arrays.y[near.i] - 40)
    if (h) { gy = h.y; gyChunk = c.id; break }
  }
  let gyFallback = false
  if (gy === null) { gy = fp.arrays.y[near.i]; gyChunk = 'full-profile-y@nearest-s'; gyFallback = true }

  const rec = {
    id: p.id,
    name: p.name,
    stationId: p.stationId,
    stationName: (readJson('world-src/route-stations.json').stations.find((s) => s.id === p.stationId) || {}).name || p.stationId,
    source: { coverageFile: 'world-src/route-audit/portals-coverage.json', sourceFile: p.sourceFile, sourcePointer: p.sourcePointer, sourceKind: p.sourceKind },
    coverageBefore: p.coverage,
    legacyS: p.s ?? null,
    legacySDomain: p.sDomain ?? null,
    s: useAl ? r3(al.s) : r3(near.s),
    sNearestDistanceM: r3(near.d),
    sMethod: useAl ? 'W43 portal-alignment.json relocated full arc s (authoritative; replaces W36 derived street s)' : 'nearest full-profile row to layoutWorldXZ (derived; W36 full-arc-s normalization)',
    ...(useAl ? { w43Alignment: { s: al.s, sRange: al.sRange, center: al.center, sourceS: al.sourceS, id: al.id } } : {}),
    sNearestOnRoute: near.d <= 3.0,
    dims: {
      widthM: st?.widthM ?? p.widthM ?? wr?.clearWidthM ?? wr?.layoutWidthM ?? null,
      heightM: st?.heightM ?? p.heightM ?? wr?.clearHeightM ?? wr?.layoutHeightM ?? null,
      source: st ? 'portals-street.json (previously audited street portal)' : (wr ? 'portals-web-research.json (source-defined portal; explicit clear opening or layout dims)' : 'portals-coverage.json'),
      confidence: st ? 'audited-street' : (wr?.clearDimsConfidence && wr.clearDimsConfidence !== 'none' ? 'web-' + wr.clearDimsConfidence : 'layout-or-proxy'),
      basis: st ? 'audited-street' : (wr?.clearWidthM != null ? 'explicit-clear-opening' : (wr?.layoutWidthM != null ? 'layout-dimension' : (wr?.bayWidthProxyM != null ? 'bay-width-proxy' : 'none'))),
      webResearch: wr ? { clearWidthM: wr.clearWidthM ?? null, clearHeightM: wr.clearHeightM ?? null, clearDimsConfidence: wr.clearDimsConfidence ?? null, bayWidthProxyM: wr.bayWidthProxyM ?? null, layoutWidthM: wr.layoutWidthM ?? null, layoutHeightM: wr.layoutHeightM ?? null, sDerived: wr.sDerived ?? null, sDerivedConfidence: wr.sDerivedConfidence ?? null } : null,
    },
    clearanceS: st?.clearanceS ?? null,
    auditLevel: st ? 'street-audited+union-static-probe' : 'union-static-probe',
    priorStreetAudit: st ? { clearanceS: st.clearanceS, widthM: st.widthM, heightM: st.heightM, s: st.s, note: 'street-domain s; previously audited street portal (portals-street.json)' } : null,
    crossingEvidence: (near.d <= 0.5) ? 'W31 full-route e2e walks the full-profile centreline through this s (chunk-level walk, 0 fall/stuck) — portal lies on the walked centreline' : (st ? 'prior street-portal audit (clearanceS) + W27 gate-cross walks the nearby station corridor (street-domain)' : 'no walked traversal; static union-collision probe only'),
  }

  // ---- static union-collision clearance probe --------------------------------
  if (gy === null) {
    rec.probe = { ok: false, reason: 'no-ground-at-portal-xz' }
  } else {
    const out = p.outward && AXIS[p.outward] ? AXIS[p.outward] : null
    const tangent = { x: fp.arrays.tx[near.i], z: fp.arrays.tz[near.i] }
    // local frame: forward = portal outward (or route tangent); lateral = perpendicular
    const fw = out || [tangent.x, tangent.z]
    const lat = [-fw[1], fw[0]]
    const halfW = Math.max(1.5, Math.min(2.5, ((rec.dims.widthM ?? 2.4) / 2) + 0.45))
    const vMax = 2.6, vStep = 0.1, uStep = 0.1
    const solid = ss(chunk.id)
    const blockedAt = (u, v) => solid.blocked(probeXZ[0] + lat[0] * u, gy + v, probeXZ[1] + lat[1] * u)

    let total = 0, blocked = 0
    const colFree = new Map()
    const K = Math.round(halfW / uStep)
    for (let k = -K; k <= K; k++) {
      const u = k * uStep
      let colBlocked = 0
      for (let v = 0.15; v <= vMax + 1e-9; v += vStep) { total++; if (blockedAt(u, v)) { blocked++; colBlocked++ } }
      // body band free: 0.4..1.7 m all free
      let bodyFree = true
      for (let v = 0.4; v <= 1.7 + 1e-9; v += vStep) if (blockedAt(u, v)) { bodyFree = false; break }
      colFree.set(k, bodyFree)
    }
    // contiguous free span around centre (columns * 0.1 m)
    let clearW = 0
    if (colFree.get(0) === true) {
      let lo = 0, hi = 0
      while (colFree.get(lo - 1) === true) lo--
      while (colFree.get(hi + 1) === true) hi++
      clearW = r3((hi - lo + 1) * uStep)
    }
    // clear height at centre: contiguous from 0.15 up to first blocked sample
    let clearH = 0
    let vv = 0.15
    for (; vv <= vMax + 1e-9; vv += vStep) { if (blockedAt(0, vv)) break; clearH = r3(vv + vStep - 0.15) }
    // depth path: approach along outward axis at 0.9 m centre (0.3..1.5 m) - both sides
    let depthClear = true
    const depthSamples = []
    for (let d = -1.5; d <= 1.5 + 1e-9; d += 0.5) {
      const px = probeXZ[0] + fw[0] * d, pz = probeXZ[1] + fw[1] * d
      const hit = solid.blocked(px, gy + 0.9, pz) || solid.blocked(px, gy + 0.35, pz)
      depthSamples.push({ d: r3(d), blocked: !!hit })
      if (hit) depthClear = false
    }
    const centreFree = blockedAt(0, 0.9) === null
    const pass = centreFree && clearW >= 0.8 && clearH >= 2.0 && depthClear
    rec.probe = {
      ok: true, method: 'union-collision-grid-v1', chunkId: chunk.id, probeXZ: [r3(probeXZ[0]), r3(probeXZ[1])], probeXZSource: probeXZ === xz ? 'layoutWorldXZ' : 'centerlineWorld', groundY: r3(gy), groundFrom: gyChunk, groundFallback: gyFallback,
      grid: { lateralHalfM: r3(halfW), vMin: 0.15, vMax, vStep, uStep, samples: total, blockedSamples: blocked, blockedRatio: r3(blocked / total) },
      clearWidthM: clearW, clearHeightM: clearH, centreFree, depthClear, depthSamples,
      meetsDeclaredWidth: rec.dims.widthM == null ? null : clearW + 0.05 >= rec.dims.widthM,
      meetsDeclaredHeight: rec.dims.heightM == null ? null : clearH + 0.05 >= rec.dims.heightM,
      pass,
    }
  }
  rows.push(rec)
}

const summary = {
  total: rows.length,
  pass: rows.filter((r) => r.probe?.pass === true).length,
  fail: rows.filter((r) => r.probe?.ok === true && r.probe.pass !== true).length,
  probeIncomplete: rows.filter((r) => r.probe?.ok === false).length,
  streetAudited: rows.filter((r) => r.auditLevel.startsWith('street-audited')).length,
  unionStaticProbe: rows.filter((r) => r.auditLevel === 'union-static-probe').length,
  nearestOnRoute: rows.filter((r) => r.sNearestOnRoute).length,
  byLevel: rows.reduce((a, r) => { a[r.auditLevel] = (a[r.auditLevel] || 0) + 1; return a }, {}),
  coverageComplete: rows.length === 20 && rows.every((r) => r.s != null && r.probe?.ok !== false),
}
const out = {
  schemaVersion: 'w36-portal-clearance-1',
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/audit-portal-clearance.mjs (task-153 W36 content-route-life)',
  title: 'W36 portal clearance — 20/20 source portal objects (dataset + union static probe)',
  note: 'DESIGN-LEVEL / derived: s is the nearest full-profile row to the source layout XZ (full-arc-s normalization); dims come from prior street audit or web research; the new clearance probe is a static union-collision sample (no physical walked traversal). auditLevel is stated per row. Not a survey.',
  definitions: {
    s: 'full arc-s = nearest full-profile row s to layoutWorldXZ (derived, W36)',
    clearanceProbe: 'lateral x height blocked-sample grid via union SolidSampler at portal centre (step 0.1 m); clearWidthM = contiguous body-height-free span around centre (0.4-1.7 m); clearHeightM = contiguous free height at centre from 0.15 m; depthClear = 0.9 m/0.35 m centre samples along outward axis -1.5..+1.5 m; pass = centreFree && clearWidthM>=0.8 && clearHeightM>=2.0 && depthClear',
    auditLevel: 'street-audited+union-static-probe = previously audited street portal; union-static-probe = new probe only (no walked e2e, reachability only if sNearestOnRoute)',
  },
  counts: summary,
  portals: rows,
  inputs: { portalsCoverage: sha16(fs.readFileSync(path.join(ROOT, 'world-src/route-audit/portals-coverage.json'))), portalsStreet: sha16(fs.readFileSync(path.join(ROOT, 'world-src/route-audit/portals-street.json'))), webResearch: sha16(fs.readFileSync(path.join(ROOT, 'world-src/route-audit/portals-web-research.json'))), fullProfile: sha16(fs.readFileSync(path.join(ROOT, 'public/data/generated/full-profile.json'))) },
  rows,
}
if (RECHECK) {
  const old = fs.existsSync(path.join(ROOT, 'world-src/route-audit/portal-clearance.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'world-src/route-audit/portal-clearance.json'), 'utf8')) : null
  const cmp = rows.filter((r) => r.w43Alignment).map((r) => { const o = old?.portals?.find((x) => x.id === r.id); return { id: r.id, name: r.name, oldS: o?.s ?? null, newS: r.s, oldPass: o?.probe?.pass ?? null, newPass: r.probe?.pass ?? null, oldClearWidthM: o?.probe?.clearWidthM ?? null, newClearWidthM: r.probe?.clearWidthM ?? null, oldClearHeightM: o?.probe?.clearHeightM ?? null, newClearHeightM: r.probe?.clearHeightM ?? null } })
  const out2 = { schemaVersion: 'w36-portal-clearance-recheck-w43-1', generatedAt: new Date().toISOString(), generatedBy: 'scripts/audit-portal-clearance.mjs --recheck', note: 'W43/W44 world d38126de recheck: the 4 street portals use the W43 portal-alignment relocated full-arc s/centre; the other 16 are unchanged W36 derived anchors. Evidence only — the world-bound world-src/route-audit/portal-clearance.json is NOT rewritten (its sha is bound by W39 cell gameplay contentSources).', worldContentHash: readJson('public/data/world.v4.json').contentHash, portalAlignmentSha16: alignment ? sha16(fs.readFileSync(path.join(ROOT, 'world-src/spatial/portal-alignment.json'))) : null, counts: summary, streetPortalCompare: cmp, rows: rows.map((r) => ({ id: r.id, name: r.name, stationId: r.stationId, s: r.s, sNearestDistanceM: r.sNearestDistanceM, sMethod: r.sMethod, dims: { widthM: r.dims.widthM, heightM: r.dims.heightM, basis: r.dims.basis }, pass: r.probe?.pass ?? null, clearWidthM: r.probe?.clearWidthM ?? null, clearHeightM: r.probe?.clearHeightM ?? null, blockedSamples: r.probe?.grid?.blockedSamples ?? null, samples: r.probe?.grid?.samples ?? null, depthClear: r.probe?.depthClear ?? null, w43Alignment: r.w43Alignment || null })) }
  fs.writeFileSync(path.join(ROOT, 'evidence/pano-w36/w43-recheck-portal-clearance.json'), JSON.stringify(out2, null, 2) + '\n')
  console.log('RECHECK (evidence only): total=' + summary.total + ' pass=' + summary.pass + ' fail=' + summary.fail + ' incomplete=' + summary.probeIncomplete)
  for (const c of cmp) console.log(' street', c.id, 'oldS', c.oldS, '-> newS', c.newS, 'oldPass', c.oldPass, '-> newPass', c.newPass, 'w', c.oldClearWidthM, '->', c.newClearWidthM, 'h', c.oldClearHeightM, '->', c.newClearHeightM)
  const fails = rows.filter((r) => r.probe?.ok === true && r.probe.pass !== true)
  for (const r of fails) console.log(' FAIL', r.id, r.name, 's', r.s, 'w', r.probe?.clearWidthM, 'h', r.probe?.clearHeightM, 'blk', r.probe?.grid?.blockedSamples + '/' + r.probe?.grid?.samples, 'depth', r.probe?.depthClear)
} else {
fs.writeFileSync(path.join(ROOT, 'world-src/route-audit/portal-clearance.json'), JSON.stringify(out, null, 2) + '\n')
fs.mkdirSync(path.join(ROOT, 'evidence/pano-w36'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'evidence/pano-w36/portal-clearance.json'), JSON.stringify({ schemaVersion: out.schemaVersion, generatedAt: out.generatedAt, counts: summary, passIds: rows.filter((r) => r.probe?.pass).map((r) => r.id), failIds: rows.filter((r) => r.probe?.ok === true && !r.probe.pass).map((r) => r.id), incompleteIds: rows.filter((r) => r.probe?.ok === false).map((r) => r.id), perPortal: rows.map((r) => ({ id: r.id, name: r.name, stationId: r.stationId, s: r.s, sNearestDistanceM: r.sNearestDistanceM, dims: r.dims, auditLevel: r.auditLevel, pass: r.probe?.pass ?? null, clearWidthM: r.probe?.clearWidthM ?? null, clearHeightM: r.probe?.clearHeightM ?? null, blockedSamples: r.probe?.grid?.blockedSamples ?? null, samples: r.probe?.grid?.samples ?? null, depthClear: r.probe?.depthClear ?? null })) }, null, 2) + '\n')
}

console.log('portal-clearance: total=' + summary.total + ' pass=' + summary.pass + ' fail=' + summary.fail + ' incomplete=' + summary.probeIncomplete + ' street=' + summary.streetAudited + ' static=' + summary.unionStaticProbe + ' onRoute=' + summary.nearestOnRoute)
for (const r of rows) console.log(' ' + r.id.slice(0, 26).padEnd(27) + (r.name || '').slice(0, 14).padEnd(16) + ' s=' + String(r.s).padStart(7) + ' d=' + String(r.sNearestDistanceM).padStart(5) + ' pass=' + r.probe?.pass + ' w=' + r.probe?.clearWidthM + ' h=' + r.probe?.clearHeightM + ' blk=' + (r.probe?.grid?.blockedSamples ?? '-') + '/' + (r.probe?.grid?.samples ?? '-') + ' depth=' + r.probe?.depthClear + ' declared=' + r.dims.widthM + 'x' + r.dims.heightM)