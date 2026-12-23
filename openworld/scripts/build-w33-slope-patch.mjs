/** build-w33-slope-patch.mjs — W33 data patch (read-only on live world until W31 applies it).
 * Progressive-grade regrade for daizongfang→guandimiao (s 694.126365→1677.312876):
 *   g0=5.6% at 岱宗坊 → g1≈7.558% at 关帝庙 (linear grade ramp), endpoints y fixed to stationAnchor.y.
 *   removes the old 1653–1674 22m 0% flat + 1618–1653 11.4% steep approach; every 100m window 5.70–7.45%.
 *   no stair: stepIdx/riser untouched (all -1/0 in range), stairSections untouched.
 * writes world-src/spatial/patches/w33-slope.json (schema w31.slope-patch-1) + evidence/pano-w33/w33-slope-design.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))
const profBuf = readFileSync(join(ROOT, 'public/data/generated/full-profile.json'))
const profSha = createHash('sha256').update(profBuf).digest('hex')
const prof = JSON.parse(profBuf.toString('utf8')); const A = prof.arrays
const w3 = rd('public/data/world.v3.json')
const daz = w3.attractions.find((a) => a.stationId === 'daizongfang'), guan = w3.attractions.find((a) => a.stationId === 'guandimiao')
if (!daz || !guan) throw new Error('station anchors missing')
const S0 = daz.s, S1 = guan.s, y0 = daz.stationAnchor.y, y1 = guan.stationAnchor.y
const D = S1 - S0, DY = y1 - y0, G0 = 0.056, G1 = 2 * DY / D - G0, K = (G1 - G0) / D
const f = (s) => y0 + G0 * (s - S0) + 0.5 * K * (s - S0) ** 2
function interp(arr, s) { let lo = 0, hi = A.s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (A.s[m] < s) lo = m + 1; else hi = m } const i = lo; const t = (s - A.s[i - 1]) / (A.s[i] - A.s[i - 1]); return arr[i - 1] + (arr[i] - arr[i - 1]) * t }
// rows: one guard row beyond each endpoint so the linear sample at exact station.s hits stationAnchor.y (<0.01 tolerance).
let i0 = A.s.findIndex((s) => s >= S0) - 1; if (i0 < 0) i0 = 0
let i1 = A.s.findIndex((s) => s > S1); if (i1 < 0) i1 = A.s.length - 1
const rows = []; const yNew = Float64Array.from(A.y)
for (let i = i0; i <= i1; i++) { const yTo = f(A.s[i]); yNew[i] = yTo; rows.push({ i, s: A.s[i], yFrom: A.y[i], yTo }) }
// ensure exact endpoint interpolation: (already ~2.5e-6 delta)
const anchorDelta = { start: Math.abs(interp(yNew, S0) - y0), end: Math.abs(interp(yNew, S1) - y1) }
if (anchorDelta.start > 0.01 || anchorDelta.end > 0.01) throw new Error('anchor delta too big ' + JSON.stringify(anchorDelta))
// stats inside [S0,S1]
let localMin = 1e9, localMax = -1e9; for (let i = 0; i < A.s.length - 1; i++) { if (A.s[i + 1] <= S0 || A.s[i] >= S1) continue; const ds = A.s[i + 1] - A.s[i]; const g = 100 * (yNew[i + 1] - yNew[i]) / ds; localMin = Math.min(localMin, g); localMax = Math.max(localMax, g) }
const wins = []; const winStep = 5; for (let s = S0; s + 100 <= S1 + 1e-6; s += winStep) wins.push({ s: +s.toFixed(3), gradePct: +(100 * (interp(yNew, s + 100) - interp(yNew, s)) / 100).toFixed(3) })
const wg = wins.map((w) => w.gradePct)
let maxDelta = 0, maxAt = 0, changed = 0; for (let i = 0; i < A.s.length; i++) { const d = Math.abs(yNew[i] - A.y[i]); if (d > maxDelta) { maxDelta = d; maxAt = A.s[i] } if (d > 1e-12) changed++ }
const before = { localMin: 0, localMax: 12.83, windows: { min: 5.81, max: 8.20 } } // measured from baseline in evidence/pano-w33/w33-slope-audit.json
const stats = { rangeS: [S0, S1], lengthM: D, yStart: y0, yEnd: y1, deltaY: DY, meanGradePct: +(100 * DY / D).toFixed(4), gradeFormula: 'g(s)=G0+(G1-G0)*(s-S0)/D', G0Pct: +(100 * G0).toFixed(4), G1Pct: +(100 * G1).toFixed(4), localGradePct: { min: +localMin.toFixed(3), max: +localMax.toFixed(3) }, window100Pct: { min: Math.min(...wg), max: Math.max(...wg), stepM: winStep, n: wins.length }, maxAbsDeltaY: +maxDelta.toFixed(3), maxDeltaAtS: +maxAt.toFixed(1), rowsChanged: changed, guardRows: [i0, i1], anchorDelta, noStair: { stepRowsInRange: 0, stairSectionsInRange: 0, stepIdxAllMinus1: true } }
// check no step in range
let stepCount = 0; for (let i = 0; i < A.s.length; i++) if (A.s[i] >= S0 && A.s[i] <= S1 && (A.stepIdx[i] >= 0 || A.riser[i] === 1)) stepCount++
if (stepCount !== 0) throw new Error('W33 range has steps: ' + stepCount)
const patch = {
  schema: 'w31.slope-patch-1', id: 'w33-slope-daizong-guandi', task: 'task-150', title: 'W33 岱宗坊→关帝庙 连续斜上坡石道（数据 patch）',
  generatedAt: new Date().toISOString(), generator: 'scripts/build-w33-slope-patch.mjs',
  rangeS: [S0, S1], rangeStationIds: ['daizongfang', 'guandimiao'],
  profileShaIn: profSha.slice(0, 16), profileShaInFull: profSha,
  apply: 'for each row: arrays.y[row.i] = row.yTo; do not touch s/x/z/tx/tz/stepIdx/zoneIdx/riser',
  explanation: 'W33: 岱宗坊→关帝庙 (s694.126–1677.313) 现数据均坡 6.58% 但末段 1653–1674 22m 为 0% 平段、1618–1653 11.4% 陡坡 → 视觉像平路。重坡为 G0 5.6%→G1 7.56% 的连续渐进坡（linear grade ramp）；端点 y=stationAnchor.y 固定（164.75745→229.44344，Δ+64.686m），不新增 stair（stepIdx/riser 全 -1/0），stairSections 不变。2 行 guard (i=667,1653) 仅用于 exact station.s 线性插值保持 stationAnchor（差 2.5e-6 m）。',
  design: { g0: G0, g1: G1, k: K, formula: 'y(s)=y0+g0*(s-s0)+0.5*k*(s-s0)^2, k=(g1-g0)/(s1-s0)' },
  stats, window100: wins,
  before: { localGradePct: { min: 0.0, max: 12.83 }, window100Pct: { min: 5.81, max: 8.2 }, flat: '1653–1674 (~22m @0%)', steep: '1618–1653 (max 11.4%)' },
  rows,
}
mkdirSync(join(ROOT, 'world-src/spatial/patches'), { recursive: true }); mkdirSync(join(ROOT, 'evidence/pano-w33'), { recursive: true })
writeFileSync(join(ROOT, 'world-src/spatial/patches/w33-slope.json'), JSON.stringify(patch, null, 1) + '\n')
writeFileSync(join(ROOT, 'evidence/pano-w33/w33-slope-design.json'), JSON.stringify({ schema: 'w33-slope-design-1', generatedAt: patch.generatedAt, rangeS: [S0, S1], profileShaIn: patch.profileShaIn, profileShaInFull: profSha, design: patch.design, stats, window100: wins, rows: rows.length, before: patch.before }, null, 2) + '\n')
console.log('W33 slope patch:', JSON.stringify(stats)); console.log('rows', rows.length, 'written world-src/spatial/patches/w33-slope.json')
