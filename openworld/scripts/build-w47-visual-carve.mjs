#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const aDocPath = path.join(ROOT, 'world-src/panorama/attractions.json')
const aDoc = readJson(aDocPath)
const prof = readJson(path.join(DATA, 'generated/full-profile.json')).arrays
const IO = new NodeIO(); try { IO.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch {}
const VEG_RE = /(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)/i
const MIN_TRI_AREA = 0.02, BAND_DOWN = 1.0, BAND_UP = 4.5, R = 2.4
function buildGroundSampler(collision) {
  const tris = []
  for (const p of collision.proxies ?? []) {
    if (p.semantic !== 'ground' || p.shape?.type !== 'trimesh') continue
    const vs = p.shape.vertices, ix = p.shape.indices
    for (const t of ix) tris.push(t.map((k) => vs[k]))
  }
  const cell = 4, grid = new Map()
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i]
    const x0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell), x1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell)
    const z0 = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / cell), z1 = Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / cell)
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = a + ',' + b; let l = grid.get(k); if (!l) { l = []; grid.set(k, l) } l.push(i) }
  }
  const inTri = (t, x, z) => {
    const [a, b, c] = t
    const d1 = (x - b[0]) * (a[2] - b[2]) - (a[0] - b[0]) * (z - b[2])
    const d2 = (x - c[0]) * (b[2] - c[2]) - (b[0] - c[0]) * (z - c[2])
    const d3 = (x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
    return !(neg && pos)
  }
  return (x, z) => {
    const l = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)); if (!l) return null
    let best = -1e9
    for (const i of l) { const t = tris[i]; if (!inTri(t, x, z)) continue; const y = (t[0][1] + t[1][1] + t[2][1]) / 3; if (y > best) best = y }
    return best > -1e8 ? best : null
  }
}
const dseg = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) }
const dTri = (px, pz, t) => {
  const ax = t[0][0], az = t[0][2], bx = t[1][0], bz = t[1][2], cx = t[2][0], cz = t[2][2]
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az)
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
  if (!(neg && pos)) return 0
  return Math.min(dseg(px, pz, ax, az, bx, bz), dseg(px, pz, bx, bz, cx, cz), dseg(px, pz, cx, cz, ax, az))
}
const report = { schemaVersion: 'pano-w47-visual-carve-1', generatedAt: new Date().toISOString(), write: WRITE, predicate: { corridorRadiusM: R, verticalBand: '[ry-0.05, ry+2.2]', routeSamples: 'station s ±110', shellFilter: { VEG_RE: String(VEG_RE), MIN_TRI_AREA, BAND_DOWN, BAND_UP } }, landmarks: {}, totals: { cut: 0, files: 0 } }
const BK = path.join(ROOT, '.tmp/pano-w47/backup-lod0'); if (WRITE) fs.mkdirSync(BK, { recursive: true })
for (const a of aDoc.attractions) {
  const id = a.stationId; if (id === 'daimiao') continue
  const lod = a.lods?.lod0; if (!lod?.url) continue
  const p = path.join(DATA, lod.url); const col = readJson(path.join(DATA, 'landmarks', id, 'collision.json'))
  const rect = col.ground?.rect || a.collision?.ground?.rect; if (!Array.isArray(rect)) throw new Error(id + ': no ground rect')
  const groundAt = buildGroundSampler(col)
  const samples = []; for (let q = 0; q < prof.s.length; q++) if (prof.s[q] >= a.s - 110 && prof.s[q] <= a.s + 110) samples.push([prof.x[q], prof.y[q], prof.z[q]])
  const doc = await IO.read(p); let total = 0, cut = 0; const byNode = {}
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const nm = node.getName() || ''; const isVeg = VEG_RE.test(nm); const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices(); if (!pos || !idx) continue
      const arr = pos.getArray(); const ia = idx.getArray(); const keep = []
      for (let t = 0; t < ia.length; t += 3) {
        total++
        let carve = false
        if (!isVeg) {
          const P = []
          for (let k = 0; k < 3; k++) { const i = ia[t + k]; P.push([wm[0] * arr[i * 3] + wm[4] * arr[i * 3 + 1] + wm[8] * arr[i * 3 + 2] + wm[12], wm[1] * arr[i * 3] + wm[5] * arr[i * 3 + 1] + wm[9] * arr[i * 3 + 2] + wm[13], wm[2] * arr[i * 3] + wm[6] * arr[i * 3 + 1] + wm[10] * arr[i * 3 + 2] + wm[14]]) }
          const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2]
          const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
          if (area < MIN_TRI_AREA) { keep.push(ia[t], ia[t + 1], ia[t + 2]); continue }
          const cx = (P[0][0] + P[1][0] + P[2][0]) / 3, cy = (P[0][1] + P[1][1] + P[2][1]) / 3, cz = (P[0][2] + P[1][2] + P[2][2]) / 3
          if (cx < rect[0] || cx > rect[1] || cz < rect[2] || cz > rect[3]) { keep.push(ia[t], ia[t + 1], ia[t + 2]); continue }
          const h = groundAt(cx, cz)
          if (h === null || cy < h - BAND_DOWN || cy > h + BAND_UP) { keep.push(ia[t], ia[t + 1], ia[t + 2]); continue }
          const mnY = Math.min(P[0][1], P[1][1], P[2][1]), mxY = Math.max(P[0][1], P[1][1], P[2][1])
          const bx0 = Math.min(P[0][0], P[1][0], P[2][0]) - R, bx1 = Math.max(P[0][0], P[1][0], P[2][0]) + R
          const bz0 = Math.min(P[0][2], P[1][2], P[2][2]) - R, bz1 = Math.max(P[0][2], P[1][2], P[2][2]) + R
          for (const [rx, ry, rz] of samples) {
            if (rx < bx0 || rx > bx1 || rz < bz0 || rz > bz1) continue
            if (mxY < ry - 0.05 || mnY > ry + 2.2) continue
            if (dTri(rx, rz, P) <= R) { carve = true; break }
          }
        }
        if (carve) { cut++; byNode[nm] = (byNode[nm] || 0) + 1 } else keep.push(ia[t], ia[t + 1], ia[t + 2])
      }
      if (keep.length === ia.length) continue
      if (keep.length === 0) continue
      const buf = pos.getBuffer()
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(buf))
    }
  }
  if (cut === 0) continue
  if (WRITE) {
    if (!fs.existsSync(path.join(BK, id + '.glb'))) fs.copyFileSync(p, path.join(BK, id + '.glb'))
    const tmp = p + '.w47tmp.glb'; await IO.write(tmp, doc); fs.writeFileSync(p, fs.readFileSync(tmp)); fs.unlinkSync(tmp)
  }
  const buf = fs.readFileSync(p); const h = sha(buf); let newTris = 0
  { const d2 = WRITE ? await IO.read(p) : doc; for (const mesh of d2.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) if (prim.getIndices()) newTris += prim.getIndices().getCount() / 3 }
  for (const rec of [a, aDoc.attractions.find((x) => x.stationId === id)]) if (rec?.lods?.lod0) { rec.lods.lod0.bytes = buf.length; rec.lods.lod0.sha256 = h.slice(0, 16); rec.lods.lod0.sha256Full = h; rec.lods.lod0.triangles = Math.round(newTris) }
  report.landmarks[id] = { totalTris: total, cut, byNode, lod0Bytes: buf.length, lod0Sha16: h.slice(0, 16) }; report.totals.cut += cut; report.totals.files++
  console.log('[w47-carve]', id, 'cut', cut, 'tris', Math.round(newTris), JSON.stringify(Object.entries(byNode).sort((x, y) => y[1] - x[1]).slice(0, 6)))
}
if (WRITE) {
  const { attractionsHash } = await import('./attraction-contract.mjs')
  const h = attractionsHash(aDoc.attractions); aDoc.attractionsHash = h; fs.writeFileSync(aDocPath, JSON.stringify(aDoc, null, 2) + '\n')
  for (const f of ['world.v3.json', 'world.v4.json']) { const wp = path.join(DATA, f); const w = readJson(wp); w.attractions = aDoc.attractions; w.attractionsHash = h; fs.writeFileSync(wp, JSON.stringify(w, null, 1) + '\n') }
  report.attractionsHash = h
  fs.writeFileSync(path.join(ROOT, 'evidence/pano-w47/visual-carve.json'), JSON.stringify(report, null, 2) + '\n')
}
console.log('[w47-carve] total cut', report.totals.cut, 'files', report.totals.files)
