import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const aDocPath = path.join(ROOT, 'world-src/panorama/attractions.json')
const aDoc = JSON.parse(fs.readFileSync(aDocPath, 'utf8'))
const prof = JSON.parse(fs.readFileSync(path.join(DATA, 'generated/full-profile.json'), 'utf8')).arrays
const IO = new NodeIO(); try { IO.setLogger({ warn() {}, info() {}, debug() {}, error: console.error }) } catch {}
const sha = (b) => createHash('sha256').update(b).digest('hex')
const R = 2.4
const dseg = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)) }
const dTri = (px, pz, t) => { const ax = t[0][0], az = t[0][2], bx = t[1][0], bz = t[1][2], cx = t[2][0], cz = t[2][2]; const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az); const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0; if (!(neg && pos)) return 0; return Math.min(dseg(px, pz, ax, az, bx, bz), dseg(px, pz, bx, bz, cx, cz), dseg(px, pz, cx, cz, ax, az)) }
const report = { schemaVersion: 'pano-w47-lod1-hlod-carve-1', generatedAt: new Date().toISOString(), predicate: 'corridor dTri<=2.4 & vertical [ry-0.05,ry+2.2] & station±110 (no shell filter: merged LODs; all non-veg approximated by cutting all corridor tris)', landmarks: {} }
const BK = path.join(ROOT, '.tmp/pano-w47/backup-lod1-hlod'); if (WRITE) fs.mkdirSync(BK, { recursive: true })
for (const a of aDoc.attractions) {
  if (a.stationId === 'daimiao') continue
  const samples = []; for (let q = 0; q < prof.s.length; q++) if (prof.s[q] >= a.s - 110 && prof.s[q] <= a.s + 110) samples.push([prof.x[q], prof.y[q], prof.z[q]])
  for (const tier of ['lod1', 'hlod']) {
    const lod = a.lods?.[tier]; if (!lod?.url) continue
    const p = path.join(DATA, lod.url); if (!fs.existsSync(p)) continue
    const doc = await IO.read(p); let total = 0, cut = 0
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue; const wm = node.getWorldMatrix()
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION'); const idx = prim.getIndices(); if (!pos || !idx) continue
        const arr = pos.getArray(); const ia = idx.getArray(); const keep = []
        for (let t = 0; t < ia.length; t += 3) {
          total++
          const P = []
          for (let k = 0; k < 3; k++) { const i = ia[t + k]; P.push([wm[0] * arr[i * 3] + wm[4] * arr[i * 3 + 1] + wm[8] * arr[i * 3 + 2] + wm[12], wm[1] * arr[i * 3] + wm[5] * arr[i * 3 + 1] + wm[9] * arr[i * 3 + 2] + wm[13], wm[2] * arr[i * 3] + wm[6] * arr[i * 3 + 1] + wm[10] * arr[i * 3 + 2] + wm[14]]) }
          const mnY = Math.min(P[0][1], P[1][1], P[2][1]), mxY = Math.max(P[0][1], P[1][1], P[2][1])
          const bx0 = Math.min(P[0][0], P[1][0], P[2][0]) - R, bx1 = Math.max(P[0][0], P[1][0], P[2][0]) + R, bz0 = Math.min(P[0][2], P[1][2], P[2][2]) - R, bz1 = Math.max(P[0][2], P[1][2], P[2][2]) + R
          let carve = false
          for (const [rx, ry, rz] of samples) { if (rx < bx0 || rx > bx1 || rz < bz0 || rz > bz1) continue; if (mxY < ry - 0.05 || mnY > ry + 2.2) continue; if (dTri(rx, rz, P) <= R) { carve = true; break } }
          if (carve) cut++; else keep.push(ia[t], ia[t + 1], ia[t + 2])
        }
        if (keep.length === ia.length) continue
        if (keep.length === 0) continue
        prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(pos.getBuffer()))
      }
    }
    if (cut === 0) continue
    if (WRITE) { const bkp = path.join(BK, a.stationId + '.' + tier + '.glb'); if (!fs.existsSync(bkp)) fs.copyFileSync(p, bkp); const tmp = p + '.w47tmp.glb'; await IO.write(tmp, doc); fs.writeFileSync(p, fs.readFileSync(tmp)); fs.unlinkSync(tmp) }
    const buf = fs.readFileSync(p); const h = sha(buf); let nt = 0; { const d2 = WRITE ? await IO.read(p) : doc; for (const m of d2.getRoot().listMeshes()) for (const pr of m.listPrimitives()) if (pr.getIndices()) nt += pr.getIndices().getCount() / 3 }
    for (const rec of [a, aDoc.attractions.find((x) => x.stationId === a.stationId)]) { rec.lods[tier].bytes = buf.length; rec.lods[tier].sha256 = h.slice(0, 16); rec.lods[tier].sha256Full = h; rec.lods[tier].triangles = Math.round(nt) }
    report.landmarks[a.stationId + '.' + tier] = { cut, total, bytes: buf.length }
    console.log('[w47-lh]', a.stationId, tier, 'cut', cut, 'of', total, 'tris', Math.round(nt))
  }
}
if (WRITE) {
  const { attractionsHash } = await import('./attraction-contract.mjs')
  const h = attractionsHash(aDoc.attractions); aDoc.attractionsHash = h; fs.writeFileSync(aDocPath, JSON.stringify(aDoc, null, 2) + '\n')
  for (const f of ['world.v3.json', 'world.v4.json']) { const wp = path.join(DATA, f); const w = JSON.parse(fs.readFileSync(wp, 'utf8')); w.attractions = aDoc.attractions; w.attractionsHash = h; fs.writeFileSync(wp, JSON.stringify(w, null, 1) + '\n') }
  report.attractionsHash = h; fs.writeFileSync(path.join(ROOT, 'evidence/pano-w47/lod1-hlod-carve.json'), JSON.stringify(report, null, 2) + '\n')
}
console.log('[w47-lh] done', Object.keys(report.landmarks).length)
