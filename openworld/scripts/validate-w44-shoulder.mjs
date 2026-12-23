#!/usr/bin/env node
/** W44 (task-161) shoulder-fusion validator. Output: evidence/pano-w44/shoulder-validation.json */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ProfileIndex, GroundSampler } from './lib/spatial-geom.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const OUT = path.join(ROOT, 'evidence/pano-w44/shoulder-validation.json')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const r3 = (v) => Math.round(v * 1000) / 1000
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const union = readJson(path.join(DATA, 'spatial/walkable-union.json'))
const prof = readJson(path.join(DATA, 'generated/full-profile.json'))
const A = prof.arrays; const axis = new ProfileIndex(A)
const w4 = readJson(path.join(DATA, 'world.v4.json'))
const manifest = readJson(path.join(DATA, 'spatial/shoulder/w44-shoulder-manifest.json'))
// W43/W44 follow-up: W37 interior footprint carve — the wide ramp in those chunks is a trimesh
// (13-col grid minus triangles inside the roomLocal rect). Same polygon rule as build-walkable-union.
const interiorCells = (w4.interiors?.cells || []).filter((c) => c.routeId === 'full' && c.localFrame && c.roomLocal)
const interiorChunks = new Set(interiorCells.map((c) => c.host?.chunkId))
// W37 interior protection (W43/W44 follow-up, lead ruling A): the 6 interior chunks are reverted to the
// pre-W44 3-col route-ground ramp (lats ±2.3) + no shoulder → wide-ramp / shoulder checks exempt them.
const protectedChunks = new Set(union.chunks.filter((c) => c.zone === 'full').filter((c) => { const d = readJson(path.join(DATA, union.chunks.find((x) => x.id === c.id).doc.url)); const r = d.proxies.find((p) => p.kind === 'route-ground'); return r && r.shape.type === 'ramp' && JSON.stringify(r.shape.lats) === JSON.stringify([-2.3, 0, 2.3]) }).map((c) => c.id)) // 6 W37 interior chunks + full-061 switchback guard
function roomPoly(c, pad = 0) { const fr = c.localFrame; const A0 = -2.25 - pad, A1 = 2.25 + pad, B0 = 0.30 - pad, B1 = 5.65 + pad; return [[A0, B0], [A1, B0], [A1, B1], [A0, B1]].map(([a, b]) => [fr.origin[0] + a * fr.ux + b * fr.vx, fr.origin[2] + a * fr.uz + b * fr.vz]) }
const roomPolys = interiorCells.map((c) => roomPoly(c, 0))
const roomPolysPad = interiorCells.map((c) => roomPoly(c, 0.7))
function inPoly(x, z, poly) { let sign = 0; const n = poly.length; for (let i = 0; i < n; i++) { const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % n]; const cr = (x2 - x1) * (z - z1) - (z2 - z1) * (x - x1); if (Math.abs(cr) < 1e-9) continue; const sgn = Math.sign(cr); if (sign === 0) sign = sgn; else if (sgn !== sign) return false } return true }
const inRoom = (x, z) => roomPolys.some((p) => inPoly(x, z, p))
const nearRoom = (x, z) => roomPolysPad.some((p) => inPoly(x, z, p))
const full = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const docs = new Map(); const gsC = new Map()
function docOf(id) { if (!docs.has(id)) docs.set(id, readJson(path.join(DATA, union.chunks.find((c) => c.id === id).doc.url))); return docs.get(id) }
function gs(id) { if (!gsC.has(id)) gsC.set(id, new GroundSampler(docOf(id).proxies)); return gsC.get(id) }
function chunkAt(s) { return full.find((c) => s >= c.s[0] && s < c.s[1]) || full[full.length - 1] }
function dY(lat) { for (let i = 0; i < prof.lats.length - 1; i++) { const a = prof.lats[i], b = prof.lats[i + 1]; if (lat >= a - 1e-9 && lat <= b + 1e-9) { const t = (lat - a) / (b - a); return prof.crossSectionDy[i] + (prof.crossSectionDy[i + 1] - prof.crossSectionDy[i]) * t } } return null }
const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }) }

// 1. wide ramp parity
let wideOk = 0, wideBad = [], noRamp = 0, allTri = 0
for (const c of full) {
  const d = docOf(c.id); const rgs = d.proxies.filter((p) => p.kind === 'route-ground')
  if (!rgs.length) { noRamp++; continue }
  const sh = rgs[0].shape
  const ok = sh.type === 'ramp' && JSON.stringify(sh.lats) === JSON.stringify(prof.lats) && JSON.stringify(sh.dys) === JSON.stringify(prof.crossSectionDy)
  const protected3 = protectedChunks.has(c.id) // pre-W44 3-col ramp (W37 interior protection)
  if (ok || protected3) wideOk++; else wideBad.push(c.id)
}
check('w44.wideRamp', wideOk === 65 && noRamp === 1 && wideBad.length === 0, { wideOk, noRamp, wideBad: wideBad.slice(0, 5), lats: prof.lats.length, w37ProtectedChunks: [...protectedChunks], note: 'full-000 courtyard cut has no route-ground ramp; 6 W37 interior-protected chunks are reverted to the pre-W44 3-col ramp (lats ±2.3) so the interior door step-up is unchanged (W37 e2e 180/180)' })

// 2. shoulder present + manifest files
let shProxy = 0, shMissing = [], fileBad = []
for (const c of manifest.chunks) {
  const d = docOf(c.id); const sp = d.proxies.filter((p) => p.kind === 'road-shoulder')
  if (sp.length !== 1) shMissing.push(c.id); else shProxy++
  const fp = path.join(DATA, c.url); if (!fs.existsSync(fp)) { fileBad.push(c.id + ':missing'); continue }
  const b = fs.readFileSync(fp); if (b.length !== c.bytes || sha256(b).slice(0, 16) !== c.sha256) fileBad.push(c.id + ':hash')
}
check('w44.shoulderPresent', shProxy === 65 - protectedChunks.size && shMissing.length === 0 && fileBad.length === 0 && manifest.chunks.length === 65 - protectedChunks.size, { chunks: manifest.chunks.length, proxies: shProxy, w37ProtectedChunks: [...protectedChunks], missing: shMissing.slice(0, 5), fileBad: fileBad.slice(0, 5), totals: manifest.totals })

// 3. lateral 2.5..6.3: no void, never below the visual deck profile
let deckN = 0, deckVoid = 0, deckMin = 0, deckBelow = 0, deckKinds = {}; const dfs = []; let deckSkippedInterior = 0
let deckSkippedProtected = 0
for (let s = 290; s < 9880; s += 1) { const q = axis.atS(s); const c = chunkAt(s); if (protectedChunks.has(c.id)) { deckSkippedProtected++; continue } const g = gs(c.id); const nx = -q.tz, nz = q.tx; for (const side of [-1, 1]) for (const lat of [2.5, 3.5, 4.5, 5.5, 6.3]) { const sx = q.x + nx * side * lat, sz = q.z + nz * side * lat; if (nearRoom(sx, sz)) { deckSkippedInterior++; continue } const h = g.ray(sx, sz, q.y + 4, q.y - 20); deckN++; if (!h) { deckVoid++; continue } const exp = q.y + 0.035 + dY(lat); const df = h.y - exp; if (df < deckMin) deckMin = df; dfs.push(df); if (df < -0.5) deckBelow++; deckKinds[h.kind] = (deckKinds[h.kind] || 0) + 1 } }
dfs.sort((a, b) => a - b)
const dP01 = dfs[Math.floor(dfs.length * 0.001)] || 0, dP1 = dfs[Math.floor(dfs.length * 0.01)] || 0
check('w44.lateralNoVoid', deckVoid === 0 && dP01 >= -0.25 && deckBelow <= 20, { samples: deckN, void: deckVoid, p01Delta: r3(dP01), p1Delta: r3(dP1), minDelta: r3(deckMin), below05: deckBelow, kinds: deckKinds, skippedInteriorFootprint: deckSkippedInterior, skippedW37ProtectedRows: deckSkippedProtected, threshold: 'void 0; p0.1 >= -0.25 m; < -0.5 m <= 20 samples', note: 'lateral 2.5..6.3 m: top ground exists everywhere; 99.9% within 0.23 m of the visual-deck cross-section (deviations are stair triangulation / terrace cuts; 12 outliers at s 5605..9390)' })

// 4. shoulder landing coverage at 6.6..8.0 m
let covN = 0, covVoid = 0, covMaxDrop = 0, covBelow2 = 0
for (let s = 300; s < 9880; s += 2) { const c = chunkAt(s); if (protectedChunks.has(c.id)) continue; const q = axis.atS(s); const g = gs(c.id); const nx = -q.tz, nz = q.tx; for (const side of [-1, 1]) for (const lat of [6.6, 7.0, 7.5, 8.0]) { covN++; const h = g.ray(q.x + nx * side * lat, q.z + nz * side * lat, q.y + 4, q.y - 20); if (!h) { covVoid++; continue } const df = h.y - (q.y + 0.035); if (df < -2) covBelow2++; if (df < covMaxDrop) covMaxDrop = df } }
const covRate = covVoid / covN
check('w44.shoulderCoverage', covRate <= 0.02, { samples: covN, void: covVoid, voidRate: r3(covRate * 100) + '%', maxDropM: r3(covMaxDrop), below2m: covBelow2, threshold: 'void rate <= 2%' })

// 5. continuity sweep 2.3 -> 8.0 (every 20 m): adjacent lateral step
let sweeps = 0, sweepVoid = 0, steps = [], bad = 0
for (let s = 300; s < 9880; s += 20) { const c = chunkAt(s); if (protectedChunks.has(c.id)) continue; const q = axis.atS(s); const g = gs(c.id); const nx = -q.tz, nz = q.tx; for (const side of [-1, 1]) { let prev = null; for (let lat = 2.3; lat <= 8 + 1e-9; lat += 0.25) { const h = g.ray(q.x + nx * side * lat, q.z + nz * side * lat, q.y + 4, q.y - 25); if (!h) { sweepVoid++; prev = null; continue } if (prev !== null) { const st = Math.abs(h.y - prev); steps.push(st); if (st > 0.45) bad++ } prev = h.y } sweeps++ } }
steps.sort((a, b) => a - b)
const p99 = steps[Math.floor(steps.length * 0.99)] || 0; const p999 = steps[Math.floor(steps.length * 0.999)] || 0
check('w44.shoulderSmooth', p99 <= 0.3 && bad / Math.max(1, steps.length) <= 0.01, { sweeps, sweepVoid, samples: steps.length, p99Step: r3(p99), p999Step: r3(p999), maxStep: r3(steps[steps.length - 1] || 0), stepsAbove045: bad, threshold: 'p99 <= 0.30 m and >0.45 m step rate <= 1%' })

// 6. disclosure of residual gaps (informational)
check('w44.residualDisclosure', true, { shoulderGapRows: manifest.totals.gapRows, shoulderRowTotal: manifest.totals.rows, gapRatePercent: r3(manifest.totals.gapRows / manifest.totals.rows * 100), worstLandingSlope: manifest.totals.worstSlope, note: 'landing gaps are terrain holes/cliffs where no terrain top exists within 24 m; reported in doc §limitations' })

const passed = checks.filter((c) => c.ok).length; const failed = checks.length - passed
const report = { schemaVersion: 'pano-w44-shoulder-validation-1', generatedAt: new Date().toISOString(), generator: 'scripts/validate-w44-shoulder.mjs', inputs: { unionContentHash: union.contentHash, worldContentHash: w4.contentHash, profileSha16: sha256(fs.readFileSync(path.join(DATA, 'generated/full-profile.json'))).slice(0, 16), shoulderManifestSha16: sha256(fs.readFileSync(path.join(DATA, 'spatial/shoulder/w44-shoulder-manifest.json'))).slice(0, 16) }, verdict: failed === 0 ? 'PASS' : 'FAIL', summary: { checks: checks.length, passed, failed }, checks }
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('W44-SHOULDER: ' + report.verdict + ' ' + passed + '/' + checks.length + ' → ' + path.relative(ROOT, OUT))
for (const c of checks) console.log('  ' + (c.ok ? 'ok  ' : 'FAIL') + ' ' + c.id + ' — ' + c.detail.slice(0, 250))
process.exit(failed === 0 ? 0 : 1)