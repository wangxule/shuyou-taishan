/**
 * audit-w10-stairs.mjs — W10 泰山台阶数据联网研究：current full-profile 的只读台阶/坡度审计 + W10 方案校验。
 *
 * 只读输入：public/data/generated/full-profile.json、world-src/route-stations.json、
 *           evidence/pano-w10/w10-stair-plan.json（可选；缺省用同目录默认路径）。
 * 唯一写入：--out 指定的审计 JSON（默认 evidence/pano-w10/w10-stairs-audit.json）。不改 world / 不改任何 gate 数据。
 *
 * 用法：
 *   node scripts/audit-w10-stairs.mjs
 *   node scripts/audit-w10-stairs.mjs --out evidence/pano-w10/w10-stairs-audit.json --quiet
 *   node scripts/audit-w10-stairs.mjs --plan evidence/pano-w10/w10-stair-plan.json --quiet
 *
 * 口径：
 *   - s = full-profile 的 arc s（累计水平 x/z 距离），与 route-stations 的 sNearestCurrent 同域。
 *   - step = distinct (zoneIdx, stepIdx)；riser 行 = riser===1 && stepIdx>=0（stepIdx<0 的边界 riser 不计）。
 *   - ramp quad = 相邻两行至少一端不是 stair 行、且 ds>1e-9 的区间；坡度 = |dy|/ds。
 *   - 25m 平滑坡度 = (y(s+12.5)-y(s-12.5))/25（仅用于陡坡簇的概览，不替代逐 quad 统计）。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def }
const OUT = resolve(ROOT, arg('--out', 'evidence/pano-w10/w10-stairs-audit.json'))
const PLAN_PATH = resolve(ROOT, arg('--plan', 'evidence/pano-w10/w10-stair-plan.json'))
const QUIET = argv.includes('--quiet')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const R = (v, d = 3) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d)
const pct = (a, b) => (b ? R((a / b) * 100, 1) : null)
const rel = (p) => p.replaceAll('\\', '/').replace(ROOT.replaceAll('\\', '/') + '/', '')

function loadJson(abs, label) {
  const buf = readFileSync(abs)
  return { abs, buf, json: JSON.parse(buf.toString('utf8')), sha256: sha256(buf), bytes: buf.length, label }
}
const fullL = loadJson(join(ROOT, 'public', 'data', 'generated', 'full-profile.json'), 'full-profile')
const stL = loadJson(join(ROOT, 'world-src', 'route-stations.json'), 'route-stations')
const full = fullL.json, rs = stL.json
const A = full.arrays, N = A.s.length, sMax = A.s[N - 1]

function yAt(s) {
  if (s <= A.s[0]) return A.y[0]
  if (s >= sMax) return A.y[N - 1]
  let lo = 0, hi = N - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (A.s[m] < s) lo = m + 1; else hi = m }
  const t = (s - A.s[lo - 1]) / (A.s[lo] - A.s[lo - 1] || 1)
  return A.y[lo - 1] + t * (A.y[lo] - A.y[lo - 1])
}

// ---------------------------------------------------------------------------
// 1. global elevation + stair invariants
// ---------------------------------------------------------------------------
let ascAll = 0, descAll = 0, zeroDsRise = 0
for (let i = 1; i < N; i++) { const dy = A.y[i] - A.y[i - 1]; if (dy >= 0) ascAll += dy; else descAll -= dy; if (A.s[i] - A.s[i - 1] < 1e-9 && dy > 0) zeroDsRise += dy }
const stepRows = [], riserStepRows = [], treadRows = []
for (let i = 0; i < N; i++) { if (A.stepIdx[i] >= 0) { stepRows.push(i); (A.riser[i] === 1 ? riserStepRows : treadRows).push(i) } }
const distinctStepKeys = new Set(stepRows.map((i) => A.zoneIdx[i] + ':' + A.stepIdx[i]))
const boundaryRisers = []
for (let i = 0; i < N; i++) if (A.riser[i] === 1 && A.stepIdx[i] < 0) boundaryRisers.push({ row: i, s: R(A.s[i]), y: R(A.y[i]) })
const zeroDsRows = []
for (let i = 1; i < N; i++) if (Math.abs(A.s[i] - A.s[i - 1]) < 1e-9) zeroDsRows.push(i)

const sections = []
for (let z = 0; z < (full.stairSections || []).length; z++) {
  const ss = full.stairSections[z]
  const idx = stepRows.filter((i) => A.zoneIdx[i] === z)
  const ris = idx.filter((i) => A.riser[i] === 1)
  const tr = idx.filter((i) => A.riser[i] === 0)
  const rises = ris.map((i) => A.y[i] - A.y[i - 1])
  const trS = tr.map((i) => A.s[i]).sort((a, b) => a - b)
  const runs = []; for (let k = 1; k < trS.length; k++) { const d = trS[k] - trS[k - 1]; if (d > 1e-9) runs.push(d) }
  const keys = new Set(idx.map((i) => A.stepIdx[i]))
  const sumRise = rises.reduce((a, b) => a + b, 0)
  const meanRise = rises.length ? sumRise / rises.length : 0
  const meanRun = runs.length ? runs.reduce((a, b) => a + b, 0) / runs.length : 0
  const sVals = idx.map((i) => A.s[i])
  sections.push({
    zone: z, id: ss.id, name: ss.name,
    declared: { fromM: R(ss.fromM), toM: R(ss.toM), steps: ss.steps, riseM: ss.riseM, stepRiseM: R(ss.stepRiseM, 4), runM: R(ss.runM, 4) },
    actual: {
      fromM: R(Math.min(...sVals)), toM: R(Math.max(...sVals)), lengthM: R(ss.toM - ss.fromM),
      distinctSteps: keys.size, stepRows: idx.length, riserRows: ris.length, treadRows: tr.length,
      riseM: R(sumRise), meanRiseM: R(meanRise, 4), minRiseM: R(Math.min(...rises), 3), maxRiseM: R(Math.max(...rises), 3),
      runMinM: R(Math.min(...runs), 3), runMaxM: R(Math.max(...runs), 3), meanRunM: R(meanRun, 4)
    },
    checks: {
      declaredStepsEqActual: keys.size === ss.steps,
      declaredRiseDelta: R(sumRise - ss.riseM, 2),
      meanRiseDelta: R(meanRise - ss.stepRiseM, 4),
      runMinGe030: R(Math.min(...runs), 3) >= 0.3,
      maxRiseLe020: R(Math.max(...rises), 3) <= 0.2
    }
  })
}
const stairTotals = {
  sections: sections.length, steps: distinctStepKeys.size, stepRows: stepRows.length, riserStepRows: riserStepRows.length, treadRows: treadRows.length,
  fromM: R(Math.min(...stepRows.map((i) => A.s[i]))), toM: R(Math.max(...stepRows.map((i) => A.s[i]))),
  lengthM: R(Math.max(...stepRows.map((i) => A.s[i])) - Math.min(...stepRows.map((i) => A.s[i]))),
  riseM: R(sections.reduce((a, s) => a + s.actual.riseM, 0)),
  boundaryRisers, zeroDsRows: zeroDsRows.length,
  lengthSharePct: R((Math.max(...stepRows.map((i) => A.s[i])) - Math.min(...stepRows.map((i) => A.s[i]))) / sMax * 100, 1),
  riseSharePct: R(sections.reduce((a, s) => a + s.actual.riseM, 0) / (A.y[N - 1] - A.y[0]) * 100, 1)
}

// ---------------------------------------------------------------------------
// 2. ramp quad statistics (all non-stair quads with ds>1e-9)
// ---------------------------------------------------------------------------
const quads = []
for (let i = 1; i < N; i++) {
  const ds = A.s[i] - A.s[i - 1]
  if (ds <= 1e-9) continue
  if (A.stepIdx[i] >= 0 && A.stepIdx[i - 1] >= 0) continue
  const dy = A.y[i] - A.y[i - 1]
  quads.push({ i, s0: A.s[i - 1], s1: A.s[i], ds, dy, g: (dy / ds) * 100 })
}
const rampLen = quads.reduce((a, q) => a + q.ds, 0)
const BAND_DEFS = [[0, 3], [3, 8], [8, 15], [15, 25], [25, 40], [40, Infinity]]
const bandLen = BAND_DEFS.map(() => 0)
for (const q of quads) { const g = Math.abs(q.g); let b = BAND_DEFS.findIndex(([lo, hi]) => g >= lo && g < hi); if (b < 0) b = BAND_DEFS.length - 1; bandLen[b] += q.ds }
const bands = BAND_DEFS.map(([lo, hi], i) => ({ rangePct: lo + '+' + (hi === Infinity ? '' : hi), lengthM: R(bandLen[i], 1), sharePct: R(bandLen[i] / rampLen * 100, 1) }))
let maxG = 0, maxAt = null
for (const q of quads) { const g = Math.abs(q.g); if (g > maxG) { maxG = g; maxAt = q } }
const thresholds = [3, 5, 8, 10, 15, 20, 25, 30, 40].map((th) => ({ thresholdPct: th, lengthM: R(quads.filter((q) => Math.abs(q.g) >= th).reduce((a, q) => a + q.ds, 0), 1) }))

function rangesFromQuads(filterFn, gapM = 30, minLenM = 0) {
  const raw = []; let cur = null
  for (const q of quads) {
    if (filterFn(q)) {
      if (!cur) cur = { s0: q.s0, s1: q.s1, len: q.ds, dy: q.dy, maxAbsG: Math.abs(q.g) }
      else { cur.s1 = q.s1; cur.len += q.ds; cur.dy += q.dy; cur.maxAbsG = Math.max(cur.maxAbsG, Math.abs(q.g)) }
    } else if (cur) { raw.push(cur); cur = null }
  }
  if (cur) raw.push(cur)
  const merged = []
  for (const r of raw) {
    if (merged.length && r.s0 - merged[merged.length - 1].s1 <= gapM) {
      const m = merged[merged.length - 1]; m.s1 = r.s1; m.len += r.len; m.dy += r.dy; m.maxAbsG = Math.max(m.maxAbsG, r.maxAbsG)
    } else merged.push({ ...r })
  }
  return merged.filter((m) => m.len >= minLenM).map((m) => ({ s0: R(m.s0, 1), s1: R(m.s1, 1), lengthM: R(m.len, 1), dyM: R(m.dy, 1), avgGradePct: R(m.dy / m.len * 100, 1), maxAbsGradePct: R(m.maxAbsG, 1) }))
}
const steepClusters25 = rangesFromQuads((q) => Math.abs(q.g) >= 25, 30, 3)
const steepClusters15 = rangesFromQuads((q) => Math.abs(q.g) >= 15, 30, 3)
const flatRuns = rangesFromQuads((q) => Math.abs(q.g) <= 3, 2, 30).map((r) => ({ ...r, flat: true }))
const descQuads = quads.filter((q) => q.dy < -0.001)
const descTotal = -descQuads.reduce((a, q) => a + q.dy, 0)
const descRunsAll = (() => { const raw = []; let cur = null; for (const q of descQuads) { if (cur && q.s0 - cur.s1 <= 1) { cur.s1 = q.s1; cur.dy += q.dy } else { if (cur) raw.push(cur); cur = { s0: q.s0, s1: q.s1, dy: q.dy } } } if (cur) raw.push(cur); return raw })()
const descRuns = descRunsAll.map((r) => ({ s0: R(r.s0, 1), s1: R(r.s1, 1), dyM: R(r.dy, 2), gradePct: R(r.dy / (r.s1 - r.s0) * 100, 2) })).sort((a, b) => a.dyM - b.dyM).slice(0, 12)

// 25m smoothed grade overview (for cross-check only)
const smooth = []
for (let s = 12.5; s <= sMax - 12.5; s += 5) { const g = (yAt(s + 12.5) - yAt(s - 12.5)) / 25 * 100; smooth.push({ s, g }) }
function smoothClusters(th) { const out = []; let cur = null; for (const { s, g } of smooth) { if (Math.abs(g) >= th) { if (!cur) cur = { s0: s - 12.5, s1: s + 12.5 }; else cur.s1 = s + 12.5 } else if (cur) { out.push(cur); cur = null } } if (cur) out.push(cur); return out.map((c) => ({ s0: R(c.s0, 1), s1: R(c.s1, 1), lengthM: R(c.s1 - c.s0, 1), dyM: R(yAt(c.s1) - yAt(c.s0), 1), avgGradePct: R((yAt(c.s1) - yAt(c.s0)) / (c.s1 - c.s0) * 100, 1) })) }
const smoothClusters15 = smoothClusters(15), smoothClusters25 = smoothClusters(25)

// ---------------------------------------------------------------------------
// 3. station table (26 stations, route-stations sNearestCurrent) + leg reconciliation
// ---------------------------------------------------------------------------
const stations = rs.stations.map((s) => ({ id: s.id, name: s.name, s: s.sNearestCurrent, y: R(yAt(s.sNearestCurrent), 2), confidence: s.confidence })).sort((a, b) => a.s - b.s)
const riserS = riserStepRows.map((i) => A.s[i])
function stepsBetween(a, b, includeEnd = false) { return riserS.filter((s) => s >= a - 1e-9 && (includeEnd ? s <= b + 1e-9 : s < b - 1e-9)).length }
const stationLegs = []
for (let k = 0; k < stations.length; k++) {
  const st = stations[k]
  if (k === 0) continue
  const pv = stations[k - 1]
  const length = st.s - pv.s, dy = st.y - pv.y
  stationLegs.push({ from: pv.name, to: st.name, s0: pv.s, s1: st.s, lengthM: R(length, 1), dyM: R(dy, 1), gradePct: R(dy / length * 100, 1), steps: stepsBetween(pv.s, st.s, k === stations.length - 1) })
}

const REF_LEGS = [
  { id: 'R0', name: '岱庙→中天门', s0: 0, s1: 6016.7, refSteps: 2399, refDistM: 5484.4, source: '学习强国 2021 / 里程表 第一段 小计' },
  { id: 'R1', name: '红门宫→中天门', s0: 1904, s1: 6016.7, refSteps: 2271, refDistM: 3799.6, source: '里程表 2399−128=2271；学习强国 2399（含关帝庙→红门宫 128）' },
  { id: 'R2', name: '中天门→十八盘顶', s0: 6016.7, s1: 8523.388048157478, refSteps: 3296, refDistM: 2630.5, source: '齐鲁晚报 2024 / 里程表：中天门→南天门 3296；边界取十八盘顶 8523.388（南天门站 8505.8 在阶内）' },
  { id: 'R3', name: '十八盘顶→玉皇顶', s0: 8523.388048157478, s1: 9521.7, refSteps: 671, refDistM: 870, source: '学习强国 324+96+251=671；知乎：南天门→玉皇顶 671阶/870m' },
  { id: 'R4', name: '岱庙→玉皇顶（总）', s0: 0, s1: 9521.7, refSteps: 6366, refDistM: 8938.7, source: '学习强国 6366；里程表 合计 6366 / 8938.7m' }
]
const referenceReconciliation = REF_LEGS.map((r) => {
  const length = r.s1 - r.s0, dy = yAt(r.s1) - yAt(r.s0), cur = stepsBetween(r.s0, r.s1, true)
  return { ...r, curSteps: cur, curLengthM: R(length, 1), curDyM: R(dy, 1), curGradePct: R(dy / length * 100, 1), stepGap: r.refSteps - cur, distDeltaPct: R((length - r.refDistM) / r.refDistM * 100, 1), sourceImpliedRisePerStep: R(dy / r.refSteps, 4) }
})

// ---------------------------------------------------------------------------
// 4. plan validation (proposal-level: the plan is NOT applied to the world)
// ---------------------------------------------------------------------------
function validatePlan(plan) {
  const checks = []
  const add = (id, pass, detail) => checks.push({ id, pass: !!pass, detail })
  const units = plan.units.slice().sort((a, b) => a.s0 - b.s0)
  let gaps = 0, overlaps = 0
  for (let i = 1; i < units.length; i++) { const d = units[i].s0 - units[i - 1].s1; if (d > 1e-6) gaps++; if (d < -1e-6) overlaps++ }
  add('PV-01', Math.abs(units[0].s0) < 1e-6 && Math.abs(units[units.length - 1].s1 - sMax) < 1e-6 && gaps === 0 && overlaps === 0, `units ${units.length} 覆盖 0→${R(sMax, 3)}；gaps ${gaps} / overlaps ${overlaps}`)
  let dyErr = 0, lenErr = 0
  for (const u of units) { dyErr = Math.max(dyErr, Math.abs(u.dyM - (yAt(u.s1) - yAt(u.s0)))); lenErr = Math.max(lenErr, Math.abs(u.lengthM - (u.s1 - u.s0))) }
  add('PV-02', dyErr < 0.01 && lenErr < 0.01, `unit dy/length 与 current yAt 的最大误差：dy ${R(dyErr, 4)} m / len ${R(lenErr, 4)} m`)
  const stairUnits = units.filter((u) => u.stair)
  const newStairAll = stairUnits.filter((u) => u.action !== 'existing-stairs')
  const newStair = newStairAll.filter((u) => !u.optional)
  const optionalStair = newStairAll.filter((u) => u.optional)
  const allSteps = stairUnits.filter((u) => !u.optional).reduce((a, u) => a + u.targetSteps, 0)
  add('PV-03', allSteps === plan.projected.stepsCore, `核心阶数合计 ${allSteps} vs plan.projected.stepsCore ${plan.projected.stepsCore}（含可选 ${allSteps + optionalStair.reduce((a, u) => a + u.targetSteps, 0)}）`)
  const badRise = newStairAll.filter((u) => u.stair.meanRiseM > 0.2 + 1e-9 || u.stair.meanRiseM < 0.1)
  add('PV-04', badRise.length === 0, `新阶梯窗 meanRise ∈ [0.10,0.20]（含可选）：${newStairAll.map((u) => u.id + ' ' + u.stair.meanRiseM).join(', ')}；越界 ${badRise.length}`)
  const badRun = newStairAll.filter((u) => u.stair.runM < 0.3 - 1e-9 || u.stair.runM > 0.6 + 1e-9)
  add('PV-05', badRun.length === 0, `新阶梯窗 run ∈ [0.30,0.60]：${[...new Set(newStairAll.map((u) => u.stair.runM))].join(', ')}；越界 ${badRun.length}`)
  const rampCandidates = []
  for (const u of units) { if (u.action === 'existing-stairs') continue; if (u.stair) { if (u.rest) rampCandidates.push({ id: u.id, grade: u.rest.gradePct, len: u.rest.lengthM }) } else { rampCandidates.push({ id: u.id, grade: u.currentGradePct, len: u.lengthM }) } }
  const maxRamp = Math.max(...rampCandidates.map((r) => r.grade))
  add('PV-06', maxRamp <= 12, `设计后非阶梯余段 max grade ${R(maxRamp, 2)}% (≤12%)；>15% 段数 ${rampCandidates.filter((r) => r.grade > 15).length}`)
  let sumDy = units.reduce((a, u) => a + u.dyM, 0)
  add('PV-07', Math.abs(sumDy - (A.y[N - 1] - A.y[0])) < 0.01, `Σunit.dy ${R(sumDy, 3)} vs yEnd−yStart ${R(A.y[N - 1] - A.y[0], 3)}`)
  const legById = Object.fromEntries(plan.legs.map((l) => [l.id, l]))
  const legChecks = []
  for (const l of plan.legs) { const inLeg = units.filter((u) => u.s0 >= l.s0 - 0.01 && u.s1 <= l.s1 + 0.01); const sumCore = inLeg.filter((u) => !u.optional).reduce((a, u) => a + (u.targetSteps || 0), 0); const sumAll = inLeg.reduce((a, u) => a + (u.targetSteps || 0), 0); const want = l.designStepsCore ?? l.designSteps; legChecks.push({ id: l.id, sumCore, sumAll, designCore: want, band: l.band || null, pass: (l.band ? sumCore >= l.band[0] && sumCore <= l.band[1] : sumCore === want) }) }
  add('PV-08', legChecks.every((c) => c.pass), 'leg totals(core): ' + legChecks.map((c) => c.id + '=' + c.sumCore + (c.band ? ` in [${c.band}]` : '')).join('; '))
  const u15 = units.find((u) => u.id === 'U15')
  add('PV-09', u15 && u15.targetSteps === 1633 && u15.action === 'existing-stairs', 'U15 十八盘 1633 阶保持（existing-stairs，不改 Z0/Z1/Z2）')
  add('PV-10', plan.projected.rampMaxGradePct === R(maxRamp, 2), `projected.rampMaxGradePct ${plan.projected.rampMaxGradePct} == recomputed ${R(maxRamp, 2)}`)
  return { checks, legChecks, maxRampPct: R(maxRamp, 2), stairWindows: newStair.map((u) => ({ id: u.id, name: u.name, s0: u.stair.s0, s1: u.stair.s1, steps: u.stair.steps, meanRiseM: u.stair.meanRiseM, runM: u.stair.runM })) }
}

let planCheck = null, planIn = null
if (existsSync(PLAN_PATH)) {
  const pl = loadJson(PLAN_PATH, 'w10-stair-plan')
  planIn = { path: rel(PLAN_PATH), sha256: pl.sha256, bytes: pl.bytes }
  planCheck = validatePlan(pl.json)
}

// ---------------------------------------------------------------------------
// 5. assemble + write
// ---------------------------------------------------------------------------
const summary = {
  sMax: R(sMax), rows: N, yStart: R(A.y[0], 2), yEnd: R(A.y[N - 1], 2), grossAscentM: R(ascAll, 2), grossDescentM: R(descAll, 2),
  stairSteps: stairTotals.steps, stairLengthM: stairTotals.lengthM, stairRiseM: stairTotals.riseM,
  stairLengthSharePct: stairTotals.lengthSharePct, stairRiseSharePct: stairTotals.riseSharePct,
  stairSections: sections.length, stairZones: sections.map((s) => s.id),
  rampLengthM: R(rampLen, 1), rampMaxGradePct: R(maxG, 2), rampMaxGradeAtS: R(maxAt.s1, 2), rampMaxGradeDeg: R(Math.atan(maxG / 100) * 180 / Math.PI, 2),
  rampGe25LengthM: thresholds.find((t) => t.thresholdPct === 25).lengthM, rampGe40LengthM: thresholds.find((t) => t.thresholdPct === 40).lengthM,
  flatLe3LengthM: R(quads.filter((q) => Math.abs(q.g) <= 3).reduce((a, q) => a + q.ds, 0), 1),
  flatRuns30: flatRuns.length, descTotalM: R(descTotal, 2), descRuns: descRunsAll.length,
  missingStepsVsRef6366: 6366 - stairTotals.steps,
  meanRiseAllExistingSteps: R(stairTotals.riseM / stairTotals.steps, 4),
  refImpliedRise6366: R((yAt(9521.7) - A.y[0]) / 6366, 4)
}

const findings = [
  { id: 'F1', text: '台阶只在十八盘：1633/1633 阶全部落在 s ' + sections[0].declared.fromM + '→' + sections[sections.length - 1].declared.toM + '（' + stairTotals.lengthM + ' m，占全程 ' + stairTotals.lengthSharePct + '%）；占净爬升 ' + stairTotals.riseSharePct + '%。其余 0 阶。' },
  { id: 'F2', text: '十八盘之外是平滑坡：ramp ' + R(rampLen, 1) + ' m 中，≥25% 有 ' + thresholds.find((t) => t.thresholdPct === 25).lengthM + ' m、≥40% 有 ' + thresholds.find((t) => t.thresholdPct === 40).lengthM + ' m，最大 ' + R(maxG, 2) + '% @ s ' + R(maxAt.s1, 1) + '（' + R(Math.atan(maxG / 100) * 180 / Math.PI, 1) + '°）。' },
  { id: 'F3', text: '逐腿对账：红门宫→中天门 0/' + referenceReconciliation[1].refSteps + ' 阶；中天门→十八盘顶 1633/' + referenceReconciliation[2].refSteps + ' 阶；十八盘顶→玉皇顶 0/' + referenceReconciliation[3].refSteps + ' 阶；合计 1633/' + referenceReconciliation[4].refSteps + '。缺 4733 阶（不含关帝庙→红门宫 128）。' },
  { id: 'F4', text: '十八盘与来源一致：393/767/473 = 1633；meanRise 0.1747/0.1298/0.1554；run 0.5504/0.3226/0.3079；runMin 0.300 / riseMax 0.180。arc 长 609.4 m 比方志/官微“约 0.8 km”短 24%（历史 fullStairBypasses 重排所致）。' },
  { id: 'F5', text: '现状平路：|grade|≤3% 的 ramp 共 ' + summary.flatLe3LengthM + ' m（占 ramp ' + R(summary.flatLe3LengthM / rampLen * 100, 1) + '%）；最长平路 快活三里 6039.2–6572.2（525.8 m，来源仅约 180 m → 被拉长）、玉皇顶→日观峰 9522.1–9817.6（295.5 m）。' },
  { id: 'F6', text: '现状非单调：总下降 ' + R(descTotal, 2) + ' m / ' + descQuads.length + ' 个下行 quad（主因 中天门→快活三里 −0.9…−1.2 m 量级），因此“全上坡”需先决定是否把这段摊平。' },
  { id: 'F7', text: '来源 6366 阶 / ' + R(yAt(9521.7) - A.y[0], 1) + ' m 净升 → 每阶平均 0.217 m，高于 Q-07 的 0.20 m rise 上限；来源阶数与几何约束不是同一口径（含平台/复算/带坡），必须用 ±5% 带而不是硬等式。' },
  { id: 'F8', text: '总距离对得上：current s 0→玉皇顶 9521.7 m = 9.52 km ≈ 官方红门游览路“9.5 公里”；官方“盘道7000余级 / 7863 级”为无分段总述，未采纳为硬目标。' },
  { id: 'F9', text: '十八盘边界细节：riser=1 且 stepIdx<0 的边界 riser 1 行 @s 8523.754（非 step，不计 1633）；南天门站 s=8505.8 位于紧十八盘内，离十八盘顶 8523.388 还有 17.6 m / 58 阶。' }
]

const report = {
  schemaVersion: 'w10-stairs-audit-1',
  task: 'task-120 · W10 泰山台阶数据联网研究',
  generatedAt: new Date().toISOString(),
  readOnly: true,
  note: '只读审计：输入 full-profile/route-stations/plan；未改 world。plan 是提案，本审计的 planValidation 只验证提案的数字可行性。',
  inputs: {
    fullProfile: { path: 'public/data/generated/full-profile.json', sha256: fullL.sha256, sha16: fullL.sha256.slice(0, 16), bytes: fullL.bytes, rows: N, sMax: R(sMax, 9), lengthM: full.lengthM, schemaVersion: full.schemaVersion },
    routeStations: { path: 'world-src/route-stations.json', sha256: stL.sha256, bytes: stL.bytes, generatedAt: rs.generatedAt },
    plan: planIn
  },
  summary, stairs: { totals: stairTotals, sections, boundaryRisers },
  ramp: { lengthM: R(rampLen, 1), bands, thresholds, maxGrade: { pct: R(maxG, 2), deg: R(Math.atan(maxG / 100) * 180 / Math.PI, 2), atS: R(maxAt.s1, 2), dyM: R(maxAt.dy, 3), dsM: R(maxAt.ds, 3) }, steepClusters25, steepClusters15, smoothClusters15, smoothClusters25 },
  flat: { runs: flatRuns, totalLe3LengthM: R(quads.filter((q) => Math.abs(q.g) <= 3).reduce((a, q) => a + q.ds, 0), 1) },
  descents: { totalM: R(descTotal, 2), quads: descQuads.length, worst: descRuns },
  stations, stationLegs, referenceReconciliation,
  planValidation: planCheck,
  findings
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
if (!QUIET) {
  console.log('W10 stairs audit ->', rel(OUT))
  console.log('full-profile sha256', fullL.sha256.slice(0, 16), 'rows', N, 'sMax', R(sMax, 3))
  console.log('stairs:', stairTotals.steps, 'steps /', stairTotals.lengthM, 'm /', stairTotals.riseM, 'm rise ->', stairTotals.lengthSharePct + '% length /', stairTotals.riseSharePct + '% ascent')
  for (const s of sections) console.log('  zone', s.zone, s.id, s.name, s.actual.distinctSteps, 'steps; rise', s.actual.riseM, 'meanRise', s.actual.meanRiseM, 'runMin', s.actual.runMinM, 'runMax', s.actual.runMaxM)
  console.log('ramp', R(rampLen, 1), 'm; max', R(maxG, 2), '% @', R(maxAt.s1, 2), '; bands', bands.map((b) => b.rangePct + ':' + b.lengthM).join(' | '))
  console.log('steep clusters >=25%:', steepClusters25.length, steepClusters25.map((c) => c.s0 + '–' + c.s1 + '(' + c.lengthM + 'm,' + c.avgGradePct + '%)').join(' '))
  console.log('flat runs>=30m:', flatRuns.length, 'total<=3%', summary.flatLe3LengthM, 'm; desc', R(descTotal, 2), 'm')
  for (const r of referenceReconciliation) console.log('  ref', r.id, r.name, 'cur', r.curSteps, '/ ref', r.refSteps, 'gap', r.stepGap, 'len', r.curLengthM, 'vs', r.refDistM, r.distDeltaPct + '%')
  if (planCheck) { console.log('plan checks:', planCheck.checks.filter((c) => c.pass).length + '/' + planCheck.checks.length, planCheck.checks.filter((c) => !c.pass).map((c) => c.id + ': ' + c.detail).join(' | ')); for (const c of planCheck.checks) console.log(' ', c.pass ? 'PASS' : 'FAIL', c.id, c.detail) }
}
process.exit(0)
