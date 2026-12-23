#!/usr/bin/env node
/**
 * W43 (task-160) portal alignment — relocate the 4 legacy street-domain portals onto the current
 * full-profile arc axis and classify the 26 stations (on-route portal vs side).
 *
 * Diagnosed problem: the street-audited portal records kept source-s (1827 / 1844 / 1861 / 1898)
 * from the legacy street alignment. On the current full route the same 3D centres project to full
 * arc s 1847.63 / 1864.62 / 1881.60 / 1903.69; their y is 0.44 / 1.14 / 1.88 / 0.90 m below the
 * current ground and hongmen-arch's centre is 6.77 m off the centreline.
 *
 * Output: world-src/spatial/portal-alignment.json + evidence/pano-w43/portal-alignment.json
 *   - streetPortals[4]: source s vs relocated full arc s, sRange, center, baseY, yawRad
 *   - gateMasks[10]: W27 gate corridor masks verified against station anchors
 *   - stationClassification[26]: on-route-portal (11) / courtyard (1) / side (14)
 *
 * Usage: node scripts/build-w43-portal-alignment.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const OUT = path.join(ROOT, 'world-src/spatial/portal-alignment.json')
const EV = path.join(ROOT, 'evidence/pano-w43/portal-alignment.json')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const R4 = (v) => Math.round(v * 10000) / 10000

const A = readJson(path.join(DATA, 'generated/full-profile.json')).arrays
const union = readJson(path.join(DATA, 'spatial/walkable-union.json'))
const world = readJson(path.join(DATA, 'world.v3.json'))
const profBuf = fs.readFileSync(path.join(DATA, 'generated/full-profile.json'))

/** closest point on the full-profile polyline (exact segment projection) */
function closestOnProfile(x, z) {
  let best = { d: Infinity }
  for (let i = 0; i < A.s.length - 1; i++) {
    const ax = A.x[i], az = A.z[i], bx = A.x[i + 1], bz = A.z[i + 1]
    const dx = bx - ax, dz = bz - az; const L2 = dx * dx + dz * dz
    let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0
    t = Math.max(0, Math.min(1, t))
    const px = ax + dx * t, pz = az + dz * t; const d = Math.hypot(px - x, pz - z)
    if (d < best.d) best = { d, i, t, px, pz, s: A.s[i] + t * (A.s[i + 1] - A.s[i]), y: A.y[i] + t * (A.y[i + 1] - A.y[i]), tx: A.tx[i] + t * (A.tx[i + 1] - A.tx[i]), tz: A.tz[i] + t * (A.tz[i + 1] - A.tz[i]) }
  }
  return best
}
function rowAtS(s) { let lo = 0, hi = A.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m } return lo }
const CROSS_DY0 = 0.035 // full-profile crossSectionDy at lateral 0 (route ramp centre)

// ---- 4 street portals: source-s -> full arc s ------------------------------------------------
const streetMasks = union.portalMasks.filter((m) => m.kind === 'street-portal')
const streetPortals = []
for (const m of streetMasks) {
  const c = closestOnProfile(m.center[0], m.center[2])
  const span = m.sRange[1] - m.sRange[0]
  const s = c.s
  const baseY = c.y + CROSS_DY0
  streetPortals.push({
    id: m.portalId, name: m.name, sourceS: m.s, sourceSRange: m.sRange, sourceCenter: m.center, sourceYawRad: m.yawRad,
    s: R4(s), sRange: [R4(s - span / 2), R4(s + span / 2)], center: [R4(c.px), R4(baseY), R4(c.pz)], baseY: R4(baseY),
    yawRad: R4(Math.atan2(c.tx, c.tz)), clearWidthM: m.clearWidthM, clearHeightM: m.clearHeightM, passable: true,
    deltaS: R4(s - m.s), dxzM: R4(c.d), dyM: R4(baseY - m.center[1]),
    sourceRef: m.sourceRef,
    relocation: { from: 'street source-s', to: 'full-profile arc s (closest point on polyline)', ledger: 'world-src/spatial/portal-alignment.json' },
  })
}

// ---- 10 W27 gate corridor masks: verify centre == station anchor -----------------------------
const gateMasks = []
for (const m of union.portalMasks.filter((m) => m.kind === 'gate-corridor-mask')) {
  const a = world.attractions.find((x) => x.stationId === m.stationId)
  const sa = a.stationAnchor
  gateMasks.push({ id: m.id, stationId: m.stationId, s: R4(a.s), centerAnchorDeltaM: R4(Math.hypot(m.center[0] - sa.x, m.center[2] - sa.z)), sRange: m.sRange, clearWidthM: m.clearWidthM, clearHeightM: m.clearHeightM, passable: true })
}

// ---- 26 station classification ---------------------------------------------------------------
const GATE_IDS = new Set(gateMasks.map((g) => g.stationId))
const portalStationIds = new Set([...GATE_IDS, 'yitianmen']) // yitianmen = 一天门坊/孔子登临处坊/天阶坊 (3 relocated portals)
const sideActions = { guandimiao: 'W43-b: whole-complex left shift ~10-12 m + flat pad', riguanfeng: 'W32 climb (already walkable)' }
const stationClassification = []
for (const a of world.attractions.slice().sort((x, y) => x.s - y.s)) {
  const id = a.stationId
  let cls, basis, action = null
  if (id === 'daimiao') { cls = 'courtyard'; basis = '岱庙 courtyard cut (courtyardSMax=284): landmark slab is the walkable floor; not a road portal' }
  else if (portalStationIds.has(id)) { cls = 'on-route-portal'; basis = GATE_IDS.has(id) ? 'W27 gate-corridor mask (20/20 bidirectional walk) + station anchor on route' : '3 relocated street portals on full route (一天门坊 1847.63 / 孔子登临处 1864.62 / 天阶坊 1881.60)'; action = 'keep route through portal; clearance verified by spatialAssembly portal masks' }
  else { cls = 'side'; basis = 'no on-route gate/portal; route must not cut through the model — move beside road + flat pad (平垫)'; action = sideActions[id] || 'side-pad follow-up (W43-c)' }
  const pids = streetPortals.filter((p) => p.s >= a.s - 30 && p.s <= a.s + 30).map((p) => p.id).concat(GATE_IDS.has(id) ? ['gate:' + id] : [])
  stationClassification.push({ stationId: id, name: a.name, s: R4(a.s), class: cls, basis, action, portalIds: pids })
}
const counts = { onRoutePortal: stationClassification.filter((x) => x.class === 'on-route-portal').length, courtyard: stationClassification.filter((x) => x.class === 'courtyard').length, side: stationClassification.filter((x) => x.class === 'side').length }

const out = {
  schemaVersion: 'pano-w43-portal-alignment-1',
  task: 'task-160',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-w43-portal-alignment.mjs',
  route: 'full',
  fullProfileSha16: sha16(profBuf),
  note: 'street portal source-s is a legacy street.normalized domain and MUST NOT be compared with full arc s. Relocated s = closest point on the full-profile polyline to the portal center; baseY = full-profile y + crossSectionDy(0) = route ramp centre height.',
  streetPortals,
  gateMasks,
  stationClassification,
  counts,
  rules: {
    onRoutePortal: 'route passes under a gate/arch (portal mask on full axis) — keep; portal clearance checked by validator',
    courtyard: 'daimiao: landmark courtyard slab is the floor (s<284)',
    side: 'landmark without an on-route gate — move beside road + flat pad (平垫); route must not cut through the model',
  },
}
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
fs.mkdirSync(path.dirname(EV), { recursive: true }); fs.writeFileSync(EV, JSON.stringify(out, null, 2) + '\n')
console.log('[w43-portal] streetPortals', JSON.stringify(streetPortals.map((p) => ({ id: p.id, sourceS: p.sourceS, s: p.s, dxz: p.dxzM, dy: p.dyM }))))
console.log('[w43-portal] classification', JSON.stringify(counts), 'sha16', sha16(fs.readFileSync(OUT)))
