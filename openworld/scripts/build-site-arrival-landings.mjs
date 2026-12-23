#!/usr/bin/env node
/**
 * W24 (task-142) — build the "outside-gate" map-arrival landings for the 25 non-daimiao sites.
 *
 * User feedback: map click used to land 15 m before the station anchor, which is INSIDE the
 * model shell on the stations whose old route cuts through a gate/hall. Fix: pick a grounded
 * route spot BEFORE the station, at a comfortable viewing distance, with:
 *   - capsule clearance: no solid collision trimesh within 0.55 m of the capsule column,
 *   - view: unobstructed line of sight to the attraction (arrival.lookAt / hero.lookAt /
 *     bounds centre / bounds centre top / anchor top),
 *   - outside: approach-side route point, ~26 m from the anchor (closest good viewpoint; keeps most
 *     stations inside the standard preset's 30 m LOD0 threshold).
 *
 * Pure geometry (collision-proxy-v1 trimeshes + full-profile); no engine needed.
 * Output: world-src/panorama/site-arrival-landings.json
 * Report: evidence/pano-w24/site-arrival-landings-build.json
 *
 * Usage: node scripts/build-site-arrival-landings.mjs [--write] [--report path]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const argReport = (() => { const i = process.argv.indexOf('--report'); return i >= 0 ? process.argv[i + 1] : null })()
const OUT = resolve(ROOT, 'world-src/panorama/site-arrival-landings.json')
const REPORT = argReport ? resolve(ROOT, argReport) : resolve(ROOT, 'evidence/pano-w24/site-arrival-landings-build.json')
const CANDIDATES = resolve(ROOT, 'evidence/pano-w24/site-arrival-landing-candidates.json')

const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const profile = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const S_MIN = profile.s[0], S_MAX = profile.s[profile.s.length - 1]

const APPROACH_BACK_M = 130
const APPROACH_STOP_BEFORE_M = 5
const STEP_S = 3
const CLEAR_MIN = 0.55
const CLEAR_GRID_R = 3.5
const CLEAR_DYS = [0.35, 0.8, 1.3, 1.75]
const LOS_MIN = 0.18
const D_MIN = 14
const D_MAX = 70
const D_MAX_LONG = 260 // shibapan: the anchor is the middle of a 500 m stairway
const TARGET_BAND = 26
const TARGET_BAND_LONG = 45

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
function distPointTri(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a)
  const d1 = dot(ab, ap), d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return len(ap)
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return len(bp)
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return len(sub(p, [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]])) }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return len(cp)
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return len(sub(p, [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]])) }
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return len(sub(p, [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])])) }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den
  return len(sub(p, [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]))
}
function makeGrid(tris, cell = 4, pad = 1.5) {
  const map = new Map()
  const key = (i, j, k) => i + ',' + j + ',' + k
  tris.forEach((t, ti) => {
    const mn = [Math.min(t[0][0], t[1][0], t[2][0]) - pad, Math.min(t[0][1], t[1][1], t[2][1]) - pad, Math.min(t[0][2], t[1][2], t[2][2]) - pad]
    const mx = [Math.max(t[0][0], t[1][0], t[2][0]) + pad, Math.max(t[0][1], t[1][1], t[2][1]) + pad, Math.max(t[0][2], t[1][2], t[2][2]) + pad]
    for (let i = Math.floor(mn[0] / cell); i <= Math.floor(mx[0] / cell); i++)
      for (let j = Math.floor(mn[1] / cell); j <= Math.floor(mx[1] / cell); j++)
        for (let k = Math.floor(mn[2] / cell); k <= Math.floor(mx[2] / cell); k++) {
          const kk = key(i, j, k); let arr = map.get(kk); if (!arr) { arr = []; map.set(kk, arr) } arr.push(ti)
        }
  })
  return map
}
function nearTris(grid, cell, p, r) {
  const set = new Set()
  for (let i = Math.floor((p[0] - r) / cell); i <= Math.floor((p[0] + r) / cell); i++)
    for (let j = Math.floor((p[1] - r) / cell); j <= Math.floor((p[1] + r) / cell); j++)
      for (let k = Math.floor((p[2] - r) / cell); k <= Math.floor((p[2] + r) / cell); k++) {
        const arr = grid.get(i + ',' + j + ',' + k); if (arr) for (const t of arr) set.add(t)
      }
  return [...set]
}
function minDist(grid, cell, tris, p, r) {
  let best = Infinity
  for (const ti of nearTris(grid, cell, p, r)) {
    const d = distPointTri(p, tris[ti][0], tris[ti][1], tris[ti][2])
    if (d < best) best = d
    if (best < 0.05) break
  }
  return best
}
// W24: MUST match the app's guide.atS() = corridorAtS(profile, s) exactly: it returns the first
// ROW with a.s[i] >= s (no linear interpolation). Using interpolated xz left the landing up to
// 0.9 m away from where teleportAtS(s) actually puts the player (e.g. duisongshan dz −0.84).
function sampleRoute(s) {
  const ss = profile.s
  let lo = 0, hi = ss.length - 1
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ss[mid] < s) lo = mid + 1; else hi = mid }
  return { s: ss[lo], x: profile.x[lo], y: profile.y[lo], z: profile.z[lo] }
}
function losClear(grid, tris, eye, target) {
  const dir = sub(target, eye), dl = len(dir)
  const steps = Math.max(8, Math.ceil(dl / 1.5))
  let minLos = Infinity
  for (let i = 1; i < steps; i++) {
    const q = [eye[0] + dir[0] * i / steps, eye[1] + dir[1] * i / steps, eye[2] + dir[2] * i / steps]
    const d = minDist(grid, 4, tris, q, 3)
    if (d < minLos) minLos = d
    if (minLos < LOS_MIN) return { ok: false, min: +minLos.toFixed(2) }
  }
  return { ok: true, min: minLos === Infinity ? null : +minLos.toFixed(2) }
}

const landings = {}
const candidates = {}
const rows = []
const stationIds = world.attractions.map((a) => a.stationId)
for (const a of world.attractions) {
  if (a.stationId === 'daimiao') continue // daimiao keeps the 正阳门外 ENTRY_VISTA.spawn (48 m)
  const doc = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landmarks/' + a.stationId + '/collision.json'), 'utf8'))
  const tris = []
  for (const pr of doc.proxies) {
    if (pr.semantic !== 'solid' || pr.shape.type !== 'trimesh') continue
    const v = pr.shape.vertices
    for (const [i, j, k] of pr.shape.indices) tris.push([v[i], v[j], v[k]])
  }
  const grid = makeGrid(tris, 4, 1.5)
  const av = a.views.find((v) => v.id === 'arrival')
  const hv = a.views.find((v) => v.id === 'hero')
  const bc = a.bounds.center
  const targets = {
    al: av.lookAt,
    hl: hv.lookAt,
    bc,
    bt: [bc[0], a.bounds.max[1] - 3, bc[2]],
    at: [a.anchor.x, a.anchor.y + 10, a.anchor.z],
  }
  const dMax = a.stationId === 'shibapan' ? D_MAX_LONG : D_MAX
  const band = a.stationId === 'shibapan' ? TARGET_BAND_LONG : TARGET_BAND
  const s0 = Math.max(S_MIN, a.s - APPROACH_BACK_M), s1 = Math.max(S_MIN, a.s - APPROACH_STOP_BEFORE_M)
  const cands = []
  let lastRowS = null
  for (let s = s0; s <= s1 + 1e-9; s += STEP_S) {
    const p = sampleRoute(s)
    if (lastRowS !== null && p.s === lastRowS) continue
    lastRowS = p.s
    const feet = [p.x, p.y + 0.08, p.z]
    let clear = Infinity
    for (const dy of CLEAR_DYS) clear = Math.min(clear, minDist(grid, 4, tris, [feet[0], feet[1] + dy, feet[2]], CLEAR_GRID_R))
    const eye = [feet[0], feet[1] + 1.6, feet[2]]
    const los = {}
    for (const [tk, target] of Object.entries(targets)) los[tk] = losClear(grid, tris, eye, target)
    const dAnchor = Math.hypot(p.x - a.anchor.x, p.y - a.anchor.y, p.z - a.anchor.z)
    cands.push({ s: p.s, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), clear: clear === Infinity ? null : +clear.toFixed(2), los, dAnchor: +dAnchor.toFixed(1) })
  }
  const good = cands.filter((c) => (c.clear === null || c.clear > CLEAR_MIN) && c.dAnchor >= D_MIN && c.dAnchor <= dMax && (c.los.bc.ok || c.los.bt.ok || c.los.at.ok || c.los.al.ok || c.los.hl.ok))
  const scored = good.map((g) => {
    const viewScore = (g.los.bc.ok ? 2 : 0) + (g.los.bt.ok ? 2 : 0) + (g.los.at.ok ? 1 : 0) + (g.los.al.ok ? 1 : 0) + (g.los.hl.ok ? 1 : 0)
    const score = viewScore * 10 - Math.abs(g.dAnchor - band) * 0.12 + Math.min(g.clear === null ? 4 : g.clear, 4) * 0.4
    return { ...g, score, viewScore }
  }).sort((p, q) => q.score - p.score)
  const toLanding = (g) => {
    const order = ['al', 'hl', 'bt', 'bc', 'at']
    const targetKey = order.find((k) => g.los[k].ok) || 'bc'
    const lookAt = targets[targetKey].map((v) => Math.round(v * 100) / 100)
    const dx = lookAt[0] - g.x, dz = lookAt[2] - g.z
    const flat = Math.hypot(dx, dz) || 1
    const eyeY = g.y + 0.08 + 1.6
    const yawRad = Math.atan2(dx, dz)
    const pitchRad = Math.max(-0.6, Math.min(0.6, Math.atan2(lookAt[1] - eyeY, flat)))
    return {
      stationId: a.stationId, name: a.name, s: g.s, x: g.x, y: g.y, z: g.z,
      yawRad: Math.round(yawRad * 1e5) / 1e5, pitchRad: Math.round(pitchRad * 1e5) / 1e5,
      lookAt, viewTarget: targetKey, dAnchorM: g.dAnchor,
      clearanceM: g.clear, los: Object.fromEntries(Object.entries(g.los).map(([k, v]) => [k, v.ok])),
      approachKind: 'route-viewpoint-outside-gate', basis: 'route s<station.s; capsule clear >= ' + CLEAR_MIN + ' m; LOS to ' + targetKey + '; dAnchor ' + g.dAnchor + ' m (band ' + band + ')',
    }
  }
  if (!scored.length) { console.error('NO LANDING for ' + a.stationId + ' (good ' + good.length + ' / ' + cands.length + ')'); rows.push({ stationId: a.stationId, ok: false }); continue }
  const ranked = scored.slice(0, 12).map(toLanding)
  landings[a.stationId] = ranked[0]
  candidates[a.stationId] = ranked
  rows.push({ stationId: a.stationId, ok: true, s: ranked[0].s, dAnchor: ranked[0].dAnchorM, clearance: ranked[0].clearanceM, viewTarget: ranked[0].viewTarget, good: good.length, cands: cands.length })
  console.log(a.stationId.padEnd(13), 's', String(ranked[0].s).padStart(7), 'd', String(ranked[0].dAnchorM).padStart(5), 'clr', String(ranked[0].clearanceM).padStart(5), 'view', ranked[0].viewTarget, 'good ' + good.length + '/' + cands.length)
}

// W24: ranked fallback shortlist for the live walkability validation pass (scripts/validate-site-arrival-landings.mjs).
// A geometric clear+visible spot can still be a physics seam (capsule jitter at a collision edge);
// the validator walks forward from each candidate and picks the first one that actually walks.
const doc = {
  schemaVersion: 'site-arrival-landing-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-site-arrival-landings.mjs',
  method: 'route candidate BEFORE station.s, step ' + STEP_S + ' m, s-station.s in [-' + APPROACH_BACK_M + ', -' + APPROACH_STOP_BEFORE_M + ']; capsule clearance vs solid collision trimesh (>= ' + CLEAR_MIN + ' m at 4 heights); LOS (>= ' + LOS_MIN + ' m) to arrival/hero lookAt, bounds centre, centre top or anchor top; nearest good viewpoint to ~' + TARGET_BAND + ' m from anchor. daimiao keeps ENTRY_VISTA.spawn (48 m outside 正阳门).',
  daimiao: { use: 'entryVista.spawn', note: 'W1/entry-vista 正阳门外 48 m spawn (not duplicated here)' },
  thresholds: { CLEAR_MIN, LOS_MIN, D_MIN, D_MAX, D_MAX_LONG, TARGET_BAND, STEP_S },
  landings,
}
const report = {
  schemaVersion: 'site-arrival-landing-build-1', generatedAt: doc.generatedAt,
  ok: Object.keys(landings).length === 25,
  count: Object.keys(landings).length,
  rows,
  checks: {
    all25: Object.keys(landings).length === 25,
    allClear: Object.values(landings).every((l) => l.clearanceM === null || l.clearanceM > CLEAR_MIN),
    allVisible: Object.values(landings).every((l) => Object.values(l.los).some(Boolean)),
    allBeforeStation: Object.values(landings).every((l) => l.s < (world.attractions.find((a) => a.stationId === l.stationId).s - 4)),
    allInsideRoute: Object.values(landings).every((l) => l.s >= S_MIN && l.s <= S_MAX),
    uniqueStationIds: new Set(Object.keys(landings)).size === 25,
  },
}
writeFileSync(CANDIDATES, JSON.stringify({ schemaVersion: 'site-arrival-landing-candidates-1', generatedAt: doc.generatedAt, note: 'ranked fallback candidates for the live walkability validator; index 0 is the geometric pick stored in site-arrival-landings.json', candidates }, null, 2) + '\n')
if (WRITE) {
  writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n')
  console.log('wrote ' + OUT + ' (' + Object.keys(landings).length + ' landings)')
} else {
  console.log('dry-run: would write ' + OUT + ' (' + Object.keys(landings).length + ' landings)')
}
mkdirSync(dirname(REPORT), { recursive: true })
writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log('report: ' + REPORT, JSON.stringify(report.checks))