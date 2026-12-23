#!/usr/bin/env node
/**
 * W8 (task-118) — 25-site guide Y reprofile: raise the full-profile route y to the real
 * floor of each attraction's lod0 structure (the guide currently runs 1.5–3 m BELOW the
 * floors: e.g. bixiaci floor 1478.5 vs route 1475.5).
 *
 * s is cumulative HORIZONTAL (x,z) distance (G2 arc-length contract) -> changing y does not
 * change s / station s / stationAnchor xz.  x/z are untouched.
 *
 * Per station window (station s +/- 60 m, clipped at midpoints to the neighbouring stations):
 *   1. at each full-profile row sample the up-facing (normalY >= 0.5) lod0 triangles covering
 *      (x,z) and take the lowest surface with y in [row.y + 0.2, row.y + 5.0] -> floor target;
 *   2. rows without a target are linearly interpolated between neighbouring targets (edges go
 *      back to the original guide y);
 *   3. slope-limited envelope (max extra slope 0.45 ~ 24 deg, never steeper than the old guide)
 *      from both ends so the new profile is walkable;
 *   4. rows unchanged outside the windows.
 *
 * Writes world-src/panorama/site25-yadjust.json (consumed by scripts/build-world.mjs).
 * Usage: node --experimental-strip-types scripts/site25-y-reprofile.mjs [--write]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WRITE = process.argv.includes('--write')
const OUT = resolve(ROOT, 'world-src/panorama/site25-yadjust.json')
const REPORT = resolve(ROOT, 'evidence/pano-w8/y-reprofile.json')
const WINDOW = 60
const MAX_SLOPE = 0.45
const VEG_RE = /(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)/i

const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const att = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/attractions.json'), 'utf8')).attractions
const stations = att.filter((a) => a.stationId !== 'daimiao').map((a) => ({ id: a.stationId, s: a.s })).sort((a, b) => a.s - b.s)
const io = new NodeIO()
try { io.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* ignore */ }

function toTri(p, wm, a, i) {
  return [
    wm[0] * a[i * 3] + wm[4] * a[i * 3 + 1] + wm[8] * a[i * 3 + 2] + wm[12],
    wm[1] * a[i * 3] + wm[5] * a[i * 3 + 1] + wm[9] * a[i * 3 + 2] + wm[13],
    wm[2] * a[i * 3] + wm[6] * a[i * 3 + 1] + wm[10] * a[i * 3 + 2] + wm[14],
  ]
}

function buildSiteFloorSampler(tris) {
  const cell = 2
  const grid = new Map()
  tris.forEach((t, i) => {
    for (let a = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell); a <= Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell); a++)
      for (let b = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / cell); b <= Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / cell); b++) {
        const k = a + ',' + b; let l = grid.get(k); if (!l) { l = []; grid.set(k, l) } l.push(i)
      }
  })
  function dseg(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) }
  function d2(px, pz, t) {
    const a = [t[0][0], t[0][2]], b = [t[1][0], t[1][2]], c = [t[2][0], t[2][2]]
    const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (pz - b[1])
    const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (pz - c[1])
    const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (pz - a[1])
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
    if (!(neg && pos)) return 0
    return Math.min(dseg(px, pz, a[0], a[1], b[0], b[1]), dseg(px, pz, b[0], b[1], c[0], c[1]), dseg(px, pz, c[0], c[1], a[0], a[1]))
  }
  return (x, z) => {
    const out = []
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const l = grid.get((Math.floor(x / cell) + dx) + ',' + (Math.floor(z / cell) + dz)); if (!l) continue
      for (const i of l) {
        const t = tris[i]
        if (d2(x, z, t) > 0) continue
        out.push((t[0][1] + t[1][1] + t[2][1]) / 3) // vertex-mean "floor plate" height (same metric as audit-ysnap-sim)
      }
    }
    return out
  }
}

const outDoc = { schemaVersion: 'w8-site25-yadjust-1', generatedAt: new Date().toISOString(), generator: 'scripts/site25-y-reprofile.mjs', windowM: WINDOW, maxSlope: MAX_SLOPE, note: 'full-profile y raised to the lod0 floor within each non-daimiao station window (x/z/s unchanged; s is horizontal arc length).', windows: [] }
const report = { schemaVersion: 'w8-y-reprofile-report-1', generatedAt: new Date().toISOString(), stations: {} }
for (const st of stations) {
  const { id, s } = st
  const i = stations.findIndex((x) => x.id === id)
  const prevS = i > 0 ? stations[i - 1].s : 0
  const nextS = i < stations.length - 1 ? stations[i + 1].s : prof.s[prof.s.length - 1]
  const sA = Math.max(prevS + (s - prevS) / 2, s - WINDOW, prof.s[0])
  const sB = Math.min(nextS - (nextS - s) / 2, s + WINDOW, prof.s[prof.s.length - 1])
  const idx = []
  for (let k = 0; k < prof.s.length; k++) if (prof.s[k] > sA && prof.s[k] < sB) idx.push(k)
  if (idx.length < 3) { report.stations[id] = { skipped: 'too few rows', sA, sB }; continue }
  const m = JSON.parse(readFileSync(resolve(ROOT, 'world-src/landmarks', id, 'manifest.json'), 'utf8'))
  const doc = await io.read(resolve(ROOT, 'public/data', m.lods.lod0.url))
  const tris = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    if (VEG_RE.test(node.getName() || '')) continue
    const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idxA = prim.getIndices(); if (!pos || !idxA) continue
      const a = pos.getArray(); const ia = idxA.getArray()
      for (let t = 0; t < ia.length; t += 3) {
        const p = [toTri(null, wm, a, ia[t]), toTri(null, wm, a, ia[t + 1]), toTri(null, wm, a, ia[t + 2])]
        const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2]
        const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2]
        const ny = uz * vx - ux * vz
        const nn = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1
        if (ny / nn < 0.5) continue
        tris.push(p)
      }
    }
  }
  const sample = buildSiteFloorSampler(tris)
  const oldY = idx.map((k) => prof.y[k])
  const ss = idx.map((k) => prof.s[k])
  const tgt = idx.map((k) => {
    const ys = sample(prof.x[k], prof.z[k]).filter((v) => v >= prof.y[k] + 0.2 && v <= prof.y[k] + 5.0).sort((a, b) => a - b)
    return ys.length ? ys[0] : null
  })
  const nT = tgt.filter((v) => v !== null).length
  if (process.argv.includes('--debug')) { const dbg = []; for (let a = 0; a < idx.length; a++) if (tgt[a] !== null) dbg.push(prof.s[idx[a]].toFixed(1) + ':' + prof.y[idx[a]].toFixed(1) + '→' + tgt[a].toFixed(2)); console.log('DEBUG ' + id + ' ' + dbg.join(' | ')) }
  if (nT === 0) { report.stations[id] = { rows: idx.length, targets: 0, note: 'no floor target above guide -> unchanged' }; continue }
  // fill gaps: first/last blend to old y, inner linear interpolation to the nearest targets
  const newY = oldY.slice()
  for (let a = 0; a < idx.length; a++) if (tgt[a] !== null) newY[a] = tgt[a]
  // anchors: old y at the window ends + every floor target. Linear interpolation between anchors.
  {
    const anchors = [{ a: -1, v: oldY[0] }, { a: idx.length, v: oldY[oldY.length - 1] }]
    for (let a = 0; a < idx.length; a++) if (tgt[a] !== null) anchors.push({ a, v: tgt[a] })
    anchors.sort((p, q) => p.a - q.a)
    for (let k = 0; k < anchors.length - 1; k++) {
      const A = anchors[k], B = anchors[k + 1]
      const sA0 = A.a < 0 ? ss[0] : ss[A.a], sB0 = B.a >= idx.length ? ss[ss.length - 1] : ss[B.a]
      for (let a = A.a + 1; a < B.a; a++) newY[a] = A.v + (B.v - A.v) * ((ss[a] - sA0) / Math.max(1e-9, sB0 - sA0))
      if (B.a < idx.length) newY[B.a] = B.v
    }
  }
  // slope-limited envelope: forward from old start, backward from old end (never steeper than max slope or the old guide slope)
  const sl = (a) => { const d = Math.abs(oldY[a] - oldY[a - 1]) / Math.max(1e-6, ss[a] - ss[a - 1]); return Math.max(MAX_SLOPE, Math.min(1.2, d + 0.15)) }
  newY[0] = oldY[0]
  const allow = (a) => { const ds = ss[a] - ss[a - 1]; return ds < 1e-6 ? Math.abs(oldY[a] - oldY[a - 1]) + 0.2 : sl(a) * ds }
  for (let a = 1; a < newY.length; a++) newY[a] = Math.min(newY[a], newY[a - 1] + allow(a))
  newY[newY.length - 1] = oldY[oldY.length - 1]
  for (let a = newY.length - 2; a >= 0; a--) newY[a] = Math.min(newY[a], newY[a + 1] + allow(a + 1))
  for (let a = 0; a < newY.length; a++) newY[a] = Math.max(newY[a], oldY[a] - 0.01) // only raise (never below old)
  // W8 non-riser-row slope clamp: collision-proxy-bake builds full ramps from NON-RISER rows only and
  // enforces |dy|/ds <= tan(50 deg) there. Clamp the raise on that subsequence as well (limit 44 deg).
  {
    const nrLoc = []; for (let a = 0; a < idx.length; a++) if (!prof.riser[idx[a]]) nrLoc.push(a)
    for (let t = 1; t < nrLoc.length; t++) { const a = nrLoc[t], b = nrLoc[t - 1]; const ds = ss[a] - ss[b]; if (ds > 1e-9) newY[a] = Math.min(newY[a], newY[b] + 0.965 * ds) }
    for (let t = nrLoc.length - 2; t >= 0; t--) { const a = nrLoc[t], b = nrLoc[t + 1]; const ds = ss[b] - ss[a]; if (ds > 1e-9) newY[a] = Math.min(newY[a], newY[b] + 0.965 * ds) }
  }
  // W8 riser restoration: full-profile stair rows are pairs at the same s (tread riser=0, riser riser=1),
  // and the riser row carries the NEXT tread height (old profile: oldY[riser_i] == oldY[tread_{i+1}]).
  // The s-based interpolation gives both rows the same y -> zero-length steps get cost 0 in the nav graph.
  // Restore the ladder: riser row = next tread value (same stepIdx).
  for (let a = 0; a < idx.length; a++) {
    if (prof.riser[idx[a]] !== 1) continue
    const next = a + 1 < idx.length && prof.riser[idx[a + 1]] === 0 ? newY[a + 1] : newY[a]
    newY[a] = next
  }
  // W8: stair rows (stepIdx >= 0) keep their original stair ladder: the floor-target heuristic samples
  // the vertex-mean of stair triangles (the top terrace plate) and would flatten 0.15 m risers into
  // zero-length steps (nav edge cost 0). The guide's stair ladder is already collision-authored; leave it.
  let stairKept = 0
  for (let a = 0; a < idx.length; a++) if (prof.stepIdx[idx[a]] >= 0) { if (newY[a] !== oldY[a]) stairKept++; newY[a] = oldY[a] }
  const delta = newY.map((v, a) => +(v - oldY[a]).toFixed(3))
  const changed = delta.filter((v) => Math.abs(v) > 1e-4).length
  outDoc.windows.push({ stationId: id, sFrom: +sA.toFixed(3), sTo: +sB.toFixed(3), rows: idx.map((k, a) => ({ i: k, s: prof.s[k], yOld: +oldY[a].toFixed(4), yNew: +newY[a].toFixed(4) })) })
  report.stations[id] = { rows: idx.length, targets: nT, changed, sFrom: +sA.toFixed(2), sTo: +sB.toFixed(2), deltaMax: Math.max(...delta), deltaMean: +(delta.reduce((a, b) => a + b, 0) / delta.length).toFixed(2) }
  console.log(id.padEnd(13), 'rows', String(idx.length).padStart(3), 'targets', String(nT).padStart(3), 'changed', String(changed).padStart(3), 'deltaMax', Math.max(...delta).toFixed(2), 'deltaMean', (delta.reduce((a, b) => a + b, 0) / delta.length).toFixed(2), 'window', sA.toFixed(0) + '..' + sB.toFixed(0))
}
if (WRITE) {
  writeFileSync(OUT, JSON.stringify(outDoc, null, 0) + '\n')
  mkdirSync(dirname(REPORT), { recursive: true })
  writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
  console.log('wrote', OUT, createHash('sha256').update(readFileSync(OUT)).digest('hex').slice(0, 16))
}
