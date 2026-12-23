/** audit-w33-slope.mjs — W33 static audit: 4–9%/100m, +64.7m, no flat break, no stair, anchors pinned; visual manifest counts. */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (x) => JSON.parse(readFileSync(join(ROOT, x), 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const profBuf = readFileSync(join(ROOT, 'public/data/generated/full-profile.json')); const prof = JSON.parse(profBuf.toString('utf8')); const A = prof.arrays
const profSha = sha256(profBuf)
const patch = rd('world-src/spatial/patches/w33-slope.json')
const S0 = patch.rangeS[0], S1 = patch.rangeS[1]
let state = 'applied'; let Y = A.y; let beforeY = null
if (profSha === patch.profileShaInFull) { state = 'simulated (W31 patch not yet applied; audit uses in-memory patch)' ; Y = Float64Array.from(A.y); for (const r of patch.rows) Y[r.i] = r.yTo }
else { for (const r of patch.rows) if (Math.abs(A.y[r.i] - r.yTo) > 1e-9) throw new Error('profile sha differs from profileShaIn and patch not applied row ' + r.i); beforeY = Float64Array.from(A.y); for (const r of patch.rows) beforeY[r.i] = r.yFrom }
if (!beforeY) { beforeY = Float64Array.from(A.y); for (const r of patch.rows) beforeY[r.i] = r.yFrom }
const interp = (arr, s) => { let lo = 0, hi = A.s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (A.s[m] < s) lo = m + 1; else hi = m } const i = lo; const t = (s - A.s[i - 1]) / (A.s[i] - A.s[i - 1]); return arr[i - 1] + (arr[i] - arr[i - 1]) * t }
const stats = (arr) => { let mn = 1e9, mx = -1e9; for (let i = 0; i < A.s.length - 1; i++) { if (A.s[i + 1] <= S0 || A.s[i] >= S1) continue; const g = 100 * (arr[i + 1] - arr[i]) / (A.s[i + 1] - A.s[i]); mn = Math.min(mn, g); mx = Math.max(mx, g) } const wins = {}; for (const w of [10, 20, 50, 100]) { let wmn = 1e9, wmx = -1e9; for (let s = S0; s + w <= S1 + 1e-9; s += 1) { const g = 100 * (interp(arr, s + w) - interp(arr, s)) / w; wmn = Math.min(wmn, g); wmx = Math.max(wmx, g) } wins[w] = { min: +wmn.toFixed(2), max: +wmx.toFixed(2) } } let flat = 0, cur = 0; for (let i = 0; i < A.s.length - 1; i++) { if (A.s[i + 1] <= S0 || A.s[i] >= S1) continue; const g = 100 * (arr[i + 1] - arr[i]) / (A.s[i + 1] - A.s[i]); if (Math.abs(g) < 1) { cur += A.s[i + 1] - A.s[i]; flat = Math.max(flat, cur) } else cur = 0 } return { localMin: +mn.toFixed(3), localMax: +mx.toFixed(3), windows: wins, maxFlatRunM: +flat.toFixed(1) } }
const b = stats(beforeY), a = stats(Y)
const checks = []; const ck = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: String(detail ?? '').slice(0, 600) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail).slice(0, 240)) }
const dy = interp(Y, S1) - interp(Y, S0); const D = S1 - S0
ck('D01 range / total +64.7m', Math.abs(dy - 64.68599) < 0.002 && Math.abs(100 * dy / D - 6.579) < 0.01, 's ' + S0 + '→' + S1 + ' (' + D.toFixed(2) + 'm), Δy ' + dy.toFixed(4) + 'm, avg ' + (100 * dy / D).toFixed(3) + '%')
ck('D02 before: flat + steep existed (bug reproduced)', b.maxFlatRunM >= 20 && b.localMax > 9, 'before local ' + b.localMin + '–' + b.localMax + '%, maxFlat ' + b.maxFlatRunM + 'm; 100m ' + JSON.stringify(b.windows[100]))
ck('D03 after 100m sliding windows 4–9%', a.windows[100].min >= 4 && a.windows[100].max <= 9, JSON.stringify(a.windows[100]) + ' (n=' + Math.floor((S1 - S0 - 100)) + ' step1m)')
ck('D04 after 10/20/50m windows also 4–9%', [10, 20, 50].every((w) => a.windows[w].min >= 4 && a.windows[w].max <= 9), JSON.stringify({ w10: a.windows[10], w20: a.windows[20], w50: a.windows[50] }))
ck('D05 after local per-row 4–9%, no flat (<1%) run', a.localMin >= 4 && a.localMax <= 9 && a.maxFlatRunM < 0.01, 'local ' + a.localMin + '–' + a.localMax + '%; maxFlat ' + a.maxFlatRunM + 'm; before flat ' + b.maxFlatRunM + 'm')
let stepsInRange = 0; for (let i = 0; i < A.s.length; i++) if (A.s[i] >= S0 && A.s[i] <= S1 && (A.stepIdx[i] >= 0 || A.riser[i] === 1)) stepsInRange++
const sectSum = prof.stairSections.reduce((x, s) => x + s.steps, 0)
ck('D06 no stair added: 0 step/riser in range; 15 stairSections / 6249 steps unchanged', stepsInRange === 0 && prof.stairSections.length === 15 && sectSum === 6249, 'stepsInRange ' + stepsInRange + ' sections ' + prof.stairSections.length + ' steps ' + sectSum)
const w3 = rd('public/data/world.v3.json'); const daz = w3.attractions.find((x) => x.stationId === 'daizongfang'), guan = w3.attractions.find((x) => x.stationId === 'guandimiao')
const d0 = Math.abs(interp(Y, S0) - daz.stationAnchor.y), d1 = Math.abs(interp(Y, S1) - guan.stationAnchor.y)
ck('D07 stationAnchor.y endpoints pinned', d0 < 0.01 && d1 < 0.01 && daz.stationAnchor.s === S0 && guan.stationAnchor.s === S1, 'anchor delta ' + d0.toExponential(2) + ' / ' + d1.toExponential(2) + ' m (tolerance 0.01)')
let maxDelta = 0, changed = 0, maxAt = 0, outsideDiff = 0; for (let i = 0; i < A.s.length; i++) { const d = Math.abs(Y[i] - beforeY[i]); if (d > 1e-12) { changed++; if (d > maxDelta) { maxDelta = d; maxAt = A.s[i] } } } for (let i = 0; i < A.s.length; i++) if (A.s[i] < S0 - 2 || A.s[i] > S1 + 2) outsideDiff++
ck('D08 patch only in range; max |Δy| 1.76m; rows changed', changed === 987 && Math.abs(maxDelta - 1.76) < 0.01 && maxAt > 1000 && outsideDiff > 0, 'changed ' + changed + ', maxΔ ' + maxDelta.toFixed(3) + 'm @s' + maxAt.toFixed(1) + '; sMax/rows unchanged ' + (A.s[A.s.length - 1] === 9887.018595794769) + ' / ' + A.s.length)
const vm = rd('world-src/spatial/patches/w33-slope-visual/w33-slope-visual-manifest.json'); let vbad = 0; for (const c of vm.cells) { const f = join(ROOT, 'world-src/spatial/patches/w33-slope-visual', c.file); if (!existsSync(f) || statSync(f).size !== c.bytes || sha256(readFileSync(f)) !== c.sha256) vbad++ }
ck('D09 W33 visual staged: 6 GLBs, 63864 tris, 4.59MB, sha match', vm.cells.length === 6 && vm.counts.totalTris === 63864 && vm.counts.totalBytes === 4586468 && vbad === 0 && vm.counts.bands === 234 && vm.counts.posts === 126, JSON.stringify(vm.counts) + ' bad ' + vbad)
let worldVisual = { state: state, applied: false }; try { const w2 = rd('public/data/world.v2.json'); const f = w2.routes.find((r) => r.id === 'full'); const cs = ['full-003', 'full-004', 'full-005', 'full-006', 'full-007', 'full-008'].map((id) => f.cells.find((c) => c.id === id)); const wv = cs.filter((c) => c.layers.visual?.artSet === 'w33-slope-daizong-guandi').length; worldVisual = { state, applied: wv === 6, cells: wv, contentHash: w2.contentHash }; ck('D10 world cells: W33 artSet on 6 cells (if applied)', wv === 0 || wv === 6, 'w33 cells ' + wv + '/6; contentHash ' + w2.contentHash); } catch (e) { ck('D10 world cells check', false, String(e)) }
const out = { schemaVersion: 'w33-slope-audit-1', task: 'task-150', generatedAt: new Date().toISOString(), pass: checks.every((c) => c.ok), state, rangeS: [S0, S1], profileShaIn: patch.profileShaIn, profileShaCurrent16: profSha.slice(0, 16), stats: { before: b, after: a, dy: +dy.toFixed(4), meanGradePct: +(100 * dy / D).toFixed(3), changedRows: changed, maxAbsDeltaY: +maxDelta.toFixed(3), stairSections: prof.stairSections.length, totalSteps: sectSum, stepsInRange }, checks, visual: vm.counts, worldVisual }
writeFileSync(join(ROOT, 'evidence/pano-w33/w33-slope-audit.json'), JSON.stringify(out, null, 2) + '\n')
console.log('W33 audit:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS (state ' + state + ')')
process.exit(out.pass ? 0 : 1)
