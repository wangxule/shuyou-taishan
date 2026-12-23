#!/usr/bin/env node
/**
 * W43-b (task-160) — shift the whole 关帝庙 (guandimiao) complex to the LEFT side of the full route
 * and leave the road clear. User feedback: 关帝庙可移到路左侧; its shell currently spans lateral
 * -27.2..+6.78 m and the route cuts through the building (grey screenshot at s=1677.3).
 *
 * Move: all lod0/lod1/hlod GLB POSITION x/z, all collision proxies, attraction anchor/bounds/views,
 * landmark manifest, inventory record → delta = D * leftNormal(tangent at station.s), D = 10.5 m.
 * After shift: solid lateral max = 6.78 - 10.5 = -3.72 m (road edge -2.3 → 1.42 m clear); the old
 * ground terrace (lateral -22.5..20.7 → -33..10.2) stays flush with the road (old lat +8 → new
 * lat -2.5, y = route y ± 0.03) and becomes the flat pad (平垫) between road and temple.
 *
 * Usage: node scripts/build-w43-shift-guandimiao.mjs [--write]
 * Writes: evidence/pano-w43/guandimiao-shift.json (+ data when --write)
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { attractionsHash } from './attraction-contract.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const ID = 'guandimiao'
const D = 10.5
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const R = (v) => Math.round(v * 10000) / 10000

const prof = readJson(path.join(DATA, 'generated/full-profile.json'))
const A = prof.arrays
function atS(s) { let lo = 0, hi = A.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m } const t = (s - A.s[lo]) / (A.s[hi] - A.s[lo]); return { x: A.x[lo] + (A.x[hi] - A.x[lo]) * t, z: A.z[lo] + (A.z[hi] - A.z[lo]) * t, tx: A.tx[lo] + (A.tx[hi] - A.tx[lo]) * t, tz: A.tz[lo] + (A.tz[hi] - A.tz[lo]) * t } }

const attPath = path.join(ROOT, 'world-src/panorama/attractions.json')
const aDoc = readJson(attPath)
const a = aDoc.attractions.find((x) => x.stationId === ID)
const q = atS(a.s); const n = Math.hypot(q.tx, q.tz) || 1
const lx = q.tz / n, lz = -q.tx / n // left normal (left = (tz, -tx) for tangent (tx,tz))
const dx = R(D * lx), dz = R(D * lz)
console.log('[w43-shift] D', D, 'leftNormal', R(lx), R(lz), 'delta', dx, dz)

// ---- backup ------------------------------------------------------------------------------------
const BK = path.join(ROOT, '.tmp/pano-w43/backup-pre-guandimiao-shift')
if (WRITE) {
  fs.mkdirSync(path.join(BK, 'world-src/landmarks'), { recursive: true })
  fs.mkdirSync(path.join(BK, 'world-src/panorama'), { recursive: true })
  fs.mkdirSync(path.join(BK, 'public-data-landmarks'), { recursive: true })
  const copies = [
    ['world-src/panorama/attractions.json', 'world-src/panorama/attractions.json'],
    ['world-src/panorama/landmark-inventory.json', 'world-src/panorama/landmark-inventory.json'],
    ['world-src/landmarks/guandimiao/manifest.json', 'world-src/landmarks/manifest.json'],
    ['public/data/landmarks/guandimiao/collision.json', 'public-data-landmarks/collision.json'],
    ['public/data/world.v3.json', 'world.v3.json'],
  ]
  for (const [src, dst] of copies) { const d = path.join(BK, dst); fs.mkdirSync(path.dirname(d), { recursive: true }); if (!fs.existsSync(d)) fs.copyFileSync(path.join(ROOT, src), d) }
  for (const f of ['lod0.glb', 'lod1.glb', 'hlod.glb']) { const s = path.join(DATA, 'landmarks/guandimiao', f); const d = path.join(BK, 'public-data-landmarks', f); if (!fs.existsSync(d)) fs.copyFileSync(s, d) }
}

const IO = new NodeIO()
try { IO.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch { /* ignore */ }
const report = { schemaVersion: 'pano-w43-guandimiao-shift-1', task: 'task-160', generatedAt: new Date().toISOString(), write: WRITE, shift: { D, leftNormal: [R(lx), R(lz)], delta: [dx, dz] }, lods: {}, files: {} }

// ---- 1. shift LOD GLBs -----------------------------------------------------------------------
const mPath = path.join(ROOT, 'world-src/landmarks', ID, 'manifest.json')
const m = readJson(mPath)
for (const k of ['lod0', 'lod1', 'hlod']) {
  const rec = a.lods[k]; if (!rec?.url) continue
  const p = path.join(DATA, rec.url); if (!fs.existsSync(p)) continue
  const doc = await IO.read(p)
  let nprim = 0; let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) { const pos = prim.getAttribute('POSITION'); if (!pos) continue; const arr = pos.getArray(); const out = new Float32Array(arr); for (let i = 0; i < out.length; i += 3) { out[i] += dx; out[i + 2] += dz; if (out[i] < minx) minx = out[i]; if (out[i] > maxx) maxx = out[i]; if (out[i + 2] < minz) minz = out[i + 2]; if (out[i + 2] > maxz) maxz = out[i + 2] } pos.setArray(out); nprim++ }
  const tmp = p + '.w43tmp.glb'; await IO.write(tmp, doc); const buf = fs.readFileSync(tmp)
  if (WRITE) { fs.writeFileSync(p, buf); try { fs.unlinkSync(tmp) } catch {} }
  const h = sha256(buf); const h16 = h.slice(0, 16)
  for (const rr of [m, a]) if (rr.lods?.[k]) { rr.lods[k].bytes = buf.length; rr.lods[k].sha256 = h16; rr.lods[k].sha256Full = h; rr.lods[k].source = String(rr.lods[k].source || '') + ' | W43 left-shift dx=' + dx + ' dz=' + dz }
  if (a.budget?.actual) { if (k === 'lod0') a.budget.actual.lod0Bytes = buf.length; if (k === 'lod1') a.budget.actual.lod1Bytes = buf.length; if (k === 'hlod') a.budget.actual.hlodBytes = buf.length }
  report.lods[k] = { bytes: buf.length, sha16: h16, prims: nprim, bboxXZ: [R(minx), R(maxx), R(minz), R(maxz)] }
}

// ---- 2. shift collision doc proxies ---------------------------------------------------------
const colPath = path.join(DATA, 'landmarks', ID, 'collision.json')
const col = readJson(colPath)
let cprox = 0
for (const p of col.proxies) {
  const sh = p.shape; cprox++
  if (sh.type === 'trimesh') for (const v of sh.vertices) { v[0] = R(v[0] + dx); v[2] = R(v[2] + dz) }
  else if (sh.type === 'box' || sh.type === 'cylinder') { sh.center[0] = R(sh.center[0] + dx); sh.center[2] = R(sh.center[2] + dz) }
  else if (sh.type === 'convex') for (const v of sh.points) { v[0] = R(v[0] + dx); v[2] = R(v[2] + dz) }
  else if (sh.type === 'ramp') { for (const k of ['x', 'z']) for (let i = 0; i < sh.rows[k].length; i++) sh.rows[k][i] = R(sh.rows[k][i] + (k === 'x' ? dx : dz)) }
}
col.notes = [...(col.notes || []), 'W43 (task-160): whole 关帝庙 complex shifted LEFT by D=' + D + ' m (dx=' + dx + ', dz=' + dz + ') to clear the full route; terrace follows as flat pad.']
const colBuf = Buffer.from(JSON.stringify(col))
if (WRITE) fs.writeFileSync(colPath, colBuf)
const ch = sha256(colBuf)
a.collision = { ...a.collision, bytes: colBuf.length, sha256: ch.slice(0, 16), sha256Full: ch, note: String(a.collision.note || '') + ' | W43 left-shift ' + D + ' m' }
if (m.collision) m.collision = { ...m.collision, bytes: colBuf.length, sha256: ch.slice(0, 16), sha256Full: ch }
report.collision = { proxyCount: cprox, bytes: colBuf.length, sha16: ch.slice(0, 16) }

// ---- 3. shift anchor / bounds / views in attraction + manifest -------------------------------
function shiftAnchorLike(o) { if (!o || typeof o !== 'object') return; if (typeof o.x === 'number') o.x = R(o.x + dx); if (typeof o.z === 'number') o.z = R(o.z + dz) }
function shiftBounds(b) { if (!b) return; for (const k of ['min', 'max', 'center']) if (Array.isArray(b[k])) { b[k][0] = R(b[k][0] + dx); b[k][2] = R(b[k][2] + dz) } }
function shiftViews(vs) { for (const v of vs || []) { if (Array.isArray(v.position)) { v.position[0] = R(v.position[0] + dx); v.position[2] = R(v.position[2] + dz) } if (Array.isArray(v.lookAt)) { v.lookAt[0] = R(v.lookAt[0] + dx); v.lookAt[2] = R(v.lookAt[2] + dz) } } }
for (const rec of [a, m]) {
  shiftAnchorLike(rec.anchor)
  if (rec.anchorDecision) { shiftAnchorLike(rec.anchorDecision.anchor); shiftAnchorLike(rec.anchorDecision.placementAnchor) }
  if (rec.anchorProvenance) shiftAnchorLike(rec.anchorProvenance.placementAnchor)
  shiftBounds(rec.bounds); shiftViews(rec.views); shiftViews(rec.legacyViews)
}
if (a.collision?.ground?.rect) { const r = a.collision.ground.rect; r[0] = R(r[0] + dx); r[1] = R(r[1] + dx); r[2] = R(r[2] + dz); r[3] = R(r[3] + dz) }
if (m.collision?.ground?.rect) { const r = m.collision.ground.rect; r[0] = R(r[0] + dx); r[1] = R(r[1] + dx); r[2] = R(r[2] + dz); r[3] = R(r[3] + dz) }
a.w43Shift = { task: 'task-160', D, delta: [dx, dz], reason: '关帝庙 whole-complex left shift: clear the full route, old terrace = flat pad', from: 'station s ' + a.s }

// ---- 4. inventory ---------------------------------------------------------------------------
const invPath = path.join(ROOT, 'world-src/panorama/landmark-inventory.json')
const inv = readJson(invPath)
const invL = (inv.landmarks || []).find((x) => x.stationId === ID)
if (invL) {
  shiftAnchorLike(invL.anchor); shiftAnchorLike(invL.placementAnchor)
  for (const k of ['lod0', 'lod1', 'hlod']) { const bw = invL.lods?.[k]?.bboxWorld; if (bw) { for (const kk of ['min', 'max']) if (Array.isArray(bw[kk])) { bw[kk][0] = R(bw[kk][0] + dx); bw[kk][2] = R(bw[kk][2] + dz) } } }
  invL.w43Shift = { D, delta: [dx, dz] }
}

// ---- 5. write + hashes ----------------------------------------------------------------------
if (WRITE) {
  fs.writeFileSync(mPath, JSON.stringify(m, null, 2) + '\n')
  fs.writeFileSync(attPath, JSON.stringify(aDoc, null, 2) + '\n')
  fs.writeFileSync(invPath, JSON.stringify(inv, null, 2) + '\n')
  const w3Path = path.join(DATA, 'world.v3.json')
  const w3 = readJson(w3Path)
  w3.attractions = aDoc.attractions
  w3.attractionsHash = attractionsHash(aDoc.attractions)
  fs.writeFileSync(w3Path, JSON.stringify(w3, null, 2) + '\n')
  report.attractionsHash = w3.attractionsHash
  report.attractionsSha16 = sha256(fs.readFileSync(attPath)).slice(0, 16)
}

fs.mkdirSync(path.join(ROOT, 'evidence/pano-w43'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'evidence/pano-w43/guandimiao-shift.json'), JSON.stringify(report, null, 2) + '\n')
console.log('[w43-shift]', JSON.stringify(report).slice(0, 800))
