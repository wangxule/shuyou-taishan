
/**
 * audit-stairs-qa.mjs — B1 台阶 QA 独立核查（只读）
 *
 * 对比 public/data/corridor/profile.json（raw，source-s 域）与
 * public/data/generated/full-profile.json（B1 candidate，当前为 arc-length s 域），
 * 量化 candidate fullBypasses 删掉的十八盘 stair rows / distinct steps，并逐个归因到 bypass。
 *
 * 用法：
 *   node scripts/audit-stairs-qa.mjs                 # 人读报告（stdout）
 *   node scripts/audit-stairs-qa.mjs --json <path>   # 同时写机器可读 JSON
 *   node scripts/audit-stairs-qa.mjs --check         # stair QA 有 FAIL 时 exit 1（可接 CI）
 *
 * 定义（canonical）：
 *   step       = distinct (zoneIdx, stepIdx) 对，stepIdx >= 0；stepIdx=0 是该 zone 的第 1 阶，
 *                与 stairSections[].steps 的口径一致（raw: 393+767+473=1633）。
 *   stair row  = 属于某个 raw step 的行；
 *   real step  = 在 full 中仍有至少 1 行、且 (zoneIdx,stepIdx,riser,y) 与 raw 同签名匹配的 step。
 *   Bypass/curve 生成的行被 build-world 写成 stepIdx:0, zoneIdx:0, riser:0；它们
 *   *不是* 台阶行（按 y 签名与 raw 的 (0,0) 两行区分），计入 contamination。
 *
 * 只读 input 数据；唯一可选写入是 --json 指定的报告。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const argVal = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] ?? null : null }
const JSON_OUT = argVal('--json')
const CHECK = argv.includes('--check')
const QUIET = argv.includes('--quiet')
const EPS = 1e-6

const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(1)))
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(2)))
const r3 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(3)))
const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(4)))
const pct = (a, b) => (b ? Number(((a / b) * 100).toFixed(1)) : null)

function load(relPath) {
  const abs = join(ROOT, relPath)
  const buf = readFileSync(abs)
  return {
    rel: relPath, bytes: buf.length,
    sha256: createHash('sha256').update(buf).digest('hex'),
    json: JSON.parse(buf.toString('utf8')),
  }
}
function maybeLoad(relPath) {
  return existsSync(join(ROOT, relPath)) ? load(relPath) : null
}

const rawL = load('public/data/corridor/profile.json')
const fullL = load('public/data/generated/full-profile.json')
const decL = load('world-src/decisions/data-repairs.json')
const worldL = maybeLoad('public/data/world.v2.json')
const afterL = maybeLoad('world-src/route-audit/after-bypass-audit.json')
const topL = maybeLoad('world-src/route-audit/topmost-rows.json')
const buildBuf = existsSync(join(ROOT, 'scripts/build-world.mjs')) ? readFileSync(join(ROOT, 'scripts/build-world.mjs')) : null
const buildL = buildBuf ? { rel: 'scripts/build-world.mjs', bytes: buildBuf.length, sha256: createHash('sha256').update(buildBuf).digest('hex') } : null
const raw = rawL.json, full = fullL.json, dec = decL.json
const RA = raw.arrays, FA = full.arrays
const RAW_N = RA.s.length, FULL_N = FA.s.length

const keyOf = (a, i) => a.zoneIdx[i] + ':' + a.stepIdx[i]

// ---------------------------------------------------------------------------
// 1. raw step bookkeeping (source-s domain) + raw invariants
// ---------------------------------------------------------------------------
const rawByKey = new Map()
for (let i = 0; i < RAW_N; i++) {
  if (RA.stepIdx[i] < 0) continue
  const k = keyOf(RA, i)
  if (!rawByKey.has(k)) rawByKey.set(k, [])
  rawByKey.get(k).push(i)
}
const rawKeys = [...rawByKey.keys()]
const rawStepSignature = new Map()
for (const k of rawKeys) rawStepSignature.set(k, rawByKey.get(k).map((i) => ({ y: RA.y[i], riser: RA.riser[i] })))

function anomaliesOf(a, byKey) {
  const out = []
  for (const [k, idx] of byKey) {
    const risers = idx.filter((i) => a.riser[i] === 1).length
    const treads = idx.filter((i) => a.riser[i] === 0).length
    if (idx.length !== 2 || risers !== 1 || treads !== 1) out.push({ key: k, rows: idx.length, risers, treads })
  }
  return out
}
const rawAnomalies = anomaliesOf(RA, rawByKey)

// ---------------------------------------------------------------------------
// 2. full-side: match surviving rows to raw by (zone,step,riser,y) signature
//    (bypass rows also use stepIdx 0/zoneIdx 0, so a key-set check alone could
//     hide loss of the real (0,0) step; signature matching separates them.)
// ---------------------------------------------------------------------------
const matchedRow = new Uint8Array(FULL_N) // 1 = real surviving stair row
const matchedByKey = new Map()
for (let i = 0; i < FULL_N; i++) {
  if (FA.stepIdx[i] < 0) continue
  const k = keyOf(FA, i)
  const sig = rawStepSignature.get(k)
  if (!sig) continue
  if (sig.some((r) => Math.abs(r.y - FA.y[i]) < 1e-6 && r.riser === FA.riser[i])) {
    matchedRow[i] = 1
    if (!matchedByKey.has(k)) matchedByKey.set(k, [])
    matchedByKey.get(k).push(i)
  }
}
const matchedKeys = [...matchedByKey.keys()]
const lostKeys = rawKeys.filter((k) => !matchedByKey.has(k))
const matchedSet = new Set(matchedKeys)
const lostSet = new Set(lostKeys)
const partialSteps = matchedKeys.filter((k) => matchedByKey.get(k).length !== 2).map((k) => {
  const idx = matchedByKey.get(k)
  const rawIdx = rawByKey.get(k)
  return {
    key: k, zone: Number(k.split(':')[0]), stepIdx: Number(k.split(':')[1]),
    remainingRows: idx.length,
    remaining: idx.map((i) => ({ row: i, arcS: r2(FA.s[i]), y: r2(FA.y[i]), riser: FA.riser[i] })),
    missingRows: rawIdx.length - idx.length,
  }
})
// W23 (task-141): full-profile gained 12 new stair windows (zones 3..14, 4,616 steps) -> 6,249 distinct steps.
// Rows not matched to the raw corridor profile (3 zones / 1,633 steps) are legitimate W23 steps when zoneIdx >= 3;
// only genuinely "contaminated" rows (stepIdx>=0, not matched to raw, not a W23 extension) remain.
const w23ExtRows = []
const contaminated = []
for (let i = 0; i < FULL_N; i++) if (FA.stepIdx[i] >= 0 && !matchedRow[i]) { if (FA.zoneIdx[i] >= 3) w23ExtRows.push(i); else contaminated.push(i) }
const fullAllKeys = new Set()
for (let i = 0; i < FULL_N; i++) if (FA.stepIdx[i] >= 0) fullAllKeys.add(keyOf(FA, i))

// classify every full row for stair-region segmentation
const stepBlocks = (() => { // contiguous runs of stepIdx>=0 (incl. contaminated bypass rows)
  const out = []; let cur = null
  for (let i = 0; i < FULL_N; i++) {
    if (FA.stepIdx[i] >= 0) { if (!cur) cur = { i0: i, i1: i }; cur.i1 = i }
    else if (cur) { out.push(cur); cur = null }
  }
  if (cur) out.push(cur)
  return out
})()
const fsSec = full.stairSections ?? []
const stairLoArc = fsSec.length ? Math.min(...fsSec.map((s) => s.fromM)) : 0
const stairHiArc = fsSec.length ? Math.max(...fsSec.map((s) => s.toM)) : 0
let stairBlock = null
for (const b of stepBlocks) {
  const a0 = FA.s[b.i0], a1 = FA.s[b.i1]
  if (a1 >= stairLoArc - 1 && a0 <= stairHiArc + 1) { stairBlock = b; break }
}
if (!stairBlock) throw new Error('could not locate the stair stepIdx>=0 block in full-profile')
const stairNeighbourhood = { rowStart: stairBlock.i0, rowEnd: stairBlock.i1, rows: stairBlock.i1 - stairBlock.i0 + 1, arcS0: r2(FA.s[stairBlock.i0]), arcS1: r2(FA.s[stairBlock.i1]) }
const rampBlocks = (() => { // contiguous contaminated stepIdx>=0 runs inside the stair block
  const out = []; let cur = null
  for (let i = stairBlock.i0; i <= stairBlock.i1; i++) {
    const isRamp = FA.stepIdx[i] >= 0 && !matchedRow[i]
    if (isRamp) { if (!cur) cur = { i0: i, i1: i }; cur.i1 = i }
    else if (cur) { out.push(cur); cur = null }
  }
  if (cur) out.push(cur)
  return out.map((b) => ({ rowStart: b.i0, rowEnd: b.i1, rows: b.i1 - b.i0 + 1, arcS0: r2(FA.s[b.i0]), arcS1: r2(FA.s[b.i1]) }))
})()

// stair islands = contiguous runs of real surviving step rows
const stairIslands = (() => {
  const out = []; let cur = null
  for (let i = stairBlock.i0; i <= stairBlock.i1; i++) {
    const isStep = matchedRow[i] === 1
    if (isStep) { if (!cur) cur = { i0: i }; cur.i1 = i }
    else if (cur) { out.push(cur); cur = null }
  }
  if (cur) out.push(cur)
  return out.map((b) => {
    const keys = new Set(); let risers = 0
    for (let i = b.i0; i <= b.i1; i++) { keys.add(keyOf(FA, i)); if (FA.riser[i] === 1) risers++ }
    const zones = [...new Set(Array.from({ length: b.i1 - b.i0 + 1 }, (_, k) => FA.zoneIdx[b.i0 + k]))]
    const idxs = [...keys].map((k) => Number(k.split(':')[1]))
    return {
      rowStart: b.i0, rowEnd: b.i1, rows: b.i1 - b.i0 + 1,
      arcS0: r2(FA.s[b.i0]), arcS1: r2(FA.s[b.i1]),
      zoneIdx: zones, stepIdxFrom: Math.min(...idxs), stepIdxTo: Math.max(...idxs),
      distinctSteps: keys.size, riserRows: risers,
    }
  })
})()

// ---------------------------------------------------------------------------
// 3. per stairSections/zone stats (zone i <-> stairSections[i]; verified in raw)
// ---------------------------------------------------------------------------
const zoneS = (a, z) => { const out = []; for (let i = 0; i < a.s.length; i++) if (a.stepIdx[i] >= 0 && a.zoneIdx[i] === z) out.push(a.s[i]); return { lo: Math.min(...out), hi: Math.max(...out) } }
const rawSections = raw.stairSections ?? []
const secByZone = []
for (let z = 0; z < rawSections.length; z++) {
  const ss = rawSections[z]
  const zs = zoneS(RA, z)
  const zRawKeys = rawKeys.filter((k) => Number(k.split(':')[0]) === z)
  const zFullKeys = zRawKeys.filter((k) => matchedSet.has(k))
  const zLost = zRawKeys.filter((k) => lostSet.has(k))
  const runs = (nums) => { const a = [...new Set(nums)].sort((x, y) => x - y); const out = []; let lo = a[0], hi = a[0]; for (let j = 1; j < a.length; j++) { if (a[j] === hi + 1) hi = a[j]; else { out.push([lo, hi]); lo = a[j]; hi = a[j] } } if (a.length) out.push([lo, hi]); return out }
  const fss = fsSec[z] ?? null
  const fullZoneS = (() => { const ss2 = []; for (let i = 0; i < FULL_N; i++) if (FA.stepIdx[i] >= 0 && FA.zoneIdx[i] === z && matchedRow[i]) ss2.push(FA.s[i]); return ss2.length ? { lo: Math.min(...ss2), hi: Math.max(...ss2) } : null })()
  secByZone.push({
    zone: z, id: ss.id, name: ss.name,
    fromSourceM: ss.fromM, toSourceM: ss.toM,
    rawZoneS: { lo: r2(zs.lo), hi: r2(zs.hi) },
    fromArcM: fss ? r2(fss.fromM) : null, toArcM: fss ? r2(fss.toM) : null,
    fullZoneArcS: fullZoneS ? { lo: r2(fullZoneS.lo), hi: r2(fullZoneS.hi) } : null,
    declaredSteps: ss.steps, rawSteps: zRawKeys.length, fullSteps: zFullKeys.length, lostSteps: zLost.length,
    lostPct: pct(zLost.length, zRawKeys.length),
    rawStepIdxRuns: runs(zRawKeys.map((k) => Number(k.split(':')[1]))),
    fullStepIdxRuns: runs(zFullKeys.map((k) => Number(k.split(':')[1]))),
    lostStepIdxRuns: runs(zLost.map((k) => Number(k.split(':')[1]))),
  })
}

// ---------------------------------------------------------------------------
// 4. per-bypass attribution (active fullBypasses overlapping raw stair source-s span)
// ---------------------------------------------------------------------------
const rawStairLo = rawSections[0].fromM, rawStairHi = rawSections[rawSections.length - 1].toM
const activeBypasses = (dec.fullBypasses ?? []).filter((b) => b.status === 'candidate-pending-field-validation')
const stairBypasses = activeBypasses.filter((b) => b.fromS <= rawStairHi + EPS && b.toS >= rawStairLo - EPS).sort((a, b) => a.fromS - b.fromS)
const activeCurves = (dec.fullCurves ?? []).filter((c) => c.status === 'candidate-pending-field-validation')
const stairCurves = activeCurves.filter((c) => c.fromS <= rawStairHi + EPS && c.toS >= rawStairLo - EPS)
const activeSmooths = (dec.fullStairSmooths ?? []).filter((s) => s.status === 'candidate-pending-field-validation')
const stairSmooths = activeSmooths.filter((s) => s.fromS <= rawStairHi + EPS && s.toS >= rawStairLo - EPS)

function rangeRunsFromKeys(keys) {
  const byZone = new Map()
  for (const k of keys) { const [z, s] = k.split(':').map(Number); if (!byZone.has(z)) byZone.set(z, []); byZone.get(z).push(s) }
  const out = []
  for (const [z, nums] of [...byZone].sort((a, b) => a[0] - b[0])) {
    nums.sort((a, b) => a - b)
    let lo = nums[0], hi = nums[0]
    for (let j = 1; j < nums.length; j++) { if (nums[j] === hi + 1) hi = nums[j]; else { out.push({ zone: z, from: lo, to: hi, count: hi - lo + 1 }); lo = nums[j]; hi = nums[j] } }
    out.push({ zone: z, from: lo, to: hi, count: hi - lo + 1 })
  }
  return out
}

const byBypass = stairBypasses.map((b, bi) => {
  const winIdx = []
  for (let i = 0; i < RAW_N; i++) if (RA.s[i] >= b.fromS - EPS && RA.s[i] <= b.toS + EPS) winIdx.push(i)
  const winStepIdx = winIdx.filter((i) => RA.stepIdx[i] >= 0)
  const touchedKeys = [...new Set(winStepIdx.map((i) => keyOf(RA, i)))]
  const lost = touchedKeys.filter((k) => lostSet.has(k))
  const partial = touchedKeys.filter((k) => matchedSet.has(k))
  const rb = rampBlocks[bi] ?? null
  const lostRawRows = winStepIdx.filter((i) => lostSet.has(keyOf(RA, i)))
  const lostS = lostRawRows.map((i) => RA.s[i])
  const topRows = topL ? (topL.json.rows ?? []).filter((r) => r.s >= b.fromS - EPS && r.s <= b.toS + EPS) : null
  return {
    id: b.id, fromS: b.fromS, toS: b.toS, sourceSpanM: r2(b.toS - b.fromS),
    status: b.status, confidence: b.confidence ?? null,
    decision: b.decision ?? null, basis: b.basis ?? null,
    sections: [...new Set(lost.map((k) => secByZone[Number(k.split(':')[0])]?.id).filter(Boolean))],
    rawRowsInWindow: winIdx.length,
    rawStepRowsInWindow: winStepIdx.length,
    rawRiserRowsInWindow: winIdx.filter((i) => RA.riser[i] === 1).length,
    touchedDistinctSteps: touchedKeys.length,
    fullyLostSteps: lost.length,
    partiallyDamagedSteps: partial,
    lostStepIdxRuns: rangeRunsFromKeys(lost),
    lostSourceS: lostS.length ? { lo: r2(Math.min(...lostS)), hi: r2(Math.max(...lostS)) } : null,
    rampBlock: rb,
    netRowsRemoved: rb ? winIdx.length - rb.rows : winIdx.length,
    rowsBefore: winIdx.length, rowsAfter: rb ? rb.rows : null,
    arcWindow: rb ? { lo: rb.arcS0, hi: rb.arcS1 } : null,
    topmostBaselineRows: topRows ? topRows.length : null,
    topmostBaselineMaxExcessM: topRows && topRows.length ? r2(Math.max(...topRows.map((x) => x.excessM))) : null,
    topmostBaselineMinExcessM: topRows && topRows.length ? r2(Math.min(...topRows.map((x) => x.excessM))) : null,
  }
})

// ---------------------------------------------------------------------------
// 5. other stair-region edits: stair smooths (preserve rows) & active curves (none)
// ---------------------------------------------------------------------------
const smoothChecks = stairSmooths.map((s) => {
  const idx = []; for (let i = 0; i < RAW_N; i++) if (RA.s[i] >= s.fromS - EPS && RA.s[i] <= s.toS + EPS && RA.stepIdx[i] >= 0) idx.push(i)
  const keys = new Set(idx.map((i) => keyOf(RA, i)))
  let missing = 0, changed = 0, maxShift = 0
  for (const i of idx) {
    const k = keyOf(RA, i)
    const cand = (matchedByKey.get(k) ?? []).filter((j) => FA.riser[j] === RA.riser[i] && Math.abs(FA.y[j] - RA.y[i]) < 1e-6)
    if (!cand.length) { missing++; continue }
    const j = cand[0]
    const d = Math.hypot(FA.x[j] - RA.x[i], FA.z[j] - RA.z[i])
    if (d > 1e-9) changed++
    if (d > maxShift) maxShift = d
  }
  return {
    id: s.id, type: s.type, fromS: s.fromS, toS: s.toS, status: s.status,
    rawStairRows: idx.length, distinctSteps: keys.size,
    missingRows: missing, changedXZRows: changed, maxXZShiftM: r3(maxShift),
    stepPreserving: missing === 0,
  }
})

// ---------------------------------------------------------------------------
// 6. metadata consistency (stairSections.steps vs arrays)
// ---------------------------------------------------------------------------
const declaredSteps = rawSections.reduce((a, s) => a + (s.steps ?? 0), 0)
const fullDeclaredSteps = fsSec.reduce((a, s) => a + (s.steps ?? 0), 0)
const metadata = {
  rawDeclaredSteps: declaredSteps,
  rawActualSteps: rawKeys.length,
  rawConsistent: declaredSteps === rawKeys.length,
  fullDeclaredSteps,
  fullActualSteps: matchedKeys.length,
  fullConsistent: fullDeclaredSteps === matchedKeys.length,
  staleSteps: fullDeclaredSteps - matchedKeys.length,
  perZone: secByZone.map((s) => ({ zone: s.zone, id: s.id, declared: s.declaredSteps, actual: s.fullSteps })),
  stairSectionsFull: fsSec.map((s) => ({ id: s.id, fromM: r2(s.fromM), toM: r2(s.toM), steps: s.steps, riseM: s.riseM, stepRiseM: r4(s.stepRiseM), runM: r4(s.runM) })),
  note: 'full.stairSections.fromM/toM are arc-length (mapped by build-world) while steps/riseM/runM remain the raw declarations; fromM/toM also still span the removed stair part.',
}

// ---------------------------------------------------------------------------
// 7. rise/run sanity on surviving complete steps (Q-07 reference: rise<=0.20, run>=0.30)
// ---------------------------------------------------------------------------
function geometryOf(a, byKey, name) {
  const rises = [], runs = []
  let anomalies = 0
  for (const [k, idx] of byKey) {
    if (idx.length !== 2) { anomalies++; continue }
    const rIdx = idx.find((i) => a.riser[i] === 1), tIdx = idx.find((i) => a.riser[i] === 0)
    if (rIdx == null || tIdx == null || tIdx < rIdx) { anomalies++; continue }
    rises.push(a.y[rIdx] - a.y[rIdx - 1])
    runs.push(a.s[tIdx] - a.s[rIdx])
  }
  const st = (v) => (v.length ? { min: r3(v.reduce((x, y) => Math.min(x, y), Infinity)), max: r3(v.reduce((x, y) => Math.max(x, y), -Infinity)), mean: r4(v.reduce((x, y) => x + y, 0) / v.length) } : null)
  return { name, completeSteps: rises.length, anomalies, rise: st(rises), run: st(runs), riseOver020: rises.filter((v) => v > 0.20).length, runUnder030: runs.filter((v) => v < 0.30).length }
}
const rawGeo = geometryOf(RA, rawByKey, 'raw')
const fullMatchedByKey = new Map([...matchedByKey].filter(([, idx]) => idx.length === 2))
const fullGeo = geometryOf(FA, fullMatchedByKey, 'full-surviving-complete')

// ---------------------------------------------------------------------------
// 8. repair feasibility arithmetic (design estimate only; NO build change here)
//    re-drape = keep every raw stair row (s,y,stepIdx,zoneIdx,riser) and only
//    re-project x/z onto the bypass chord; predicted run from chord length x
//    (source-s fraction). Q-07b reference: tread run (Δs) >= 0.30 m.
// ---------------------------------------------------------------------------
function rawAtRaw(s) {
  let hi = 0; while (hi < RA.s.length - 1 && RA.s[hi + 1] < s) hi++
  const lo = hi, hi2 = Math.min(RA.s.length - 1, hi + 1)
  const t = Math.max(0, Math.min(1, (s - RA.s[lo]) / Math.max(1e-9, RA.s[hi2] - RA.s[lo])))
  return { x: RA.x[lo] + (RA.x[hi2] - RA.x[lo]) * t, y: RA.y[lo] + (RA.y[hi2] - RA.y[lo]) * t, z: RA.z[lo] + (RA.z[hi2] - RA.z[lo]) * t }
}
const repairFeasibility = stairBypasses.map((b) => {
  const p0 = rawAtRaw(b.fromS), p1 = rawAtRaw(b.toS)
  const chordM = Math.hypot(p1.x - p0.x, p1.z - p0.z)
  const winStep = []; for (let i = 0; i < RAW_N; i++) if (RA.s[i] >= b.fromS - EPS && RA.s[i] <= b.toS + EPS && RA.stepIdx[i] >= 0) winStep.push(i)
  const treadEnds = winStep.filter((i) => RA.riser[i] === 0).sort((x, y) => RA.s[x] - RA.s[y])
  const runs = []
  for (let j = 1; j < treadEnds.length; j++) { const ds = RA.s[treadEnds[j]] - RA.s[treadEnds[j - 1]]; runs.push(chordM * (ds / (b.toS - b.fromS))) }
  const under = runs.filter((v) => v < 0.30).length
  const stairPart = Math.max(0, Math.min(b.toS, rawStairHi) - Math.max(b.fromS, rawStairLo))
  const chordStairM = chordM * (stairPart / (b.toS - b.fromS))
  const lostCount = byBypass.find((x) => x.id === b.id)?.fullyLostSteps ?? null
  return {
    id: b.id, chordM: r2(chordM), sourceSpanM: r2(b.toS - b.fromS), stairPartSourceM: r2(stairPart), chordStairM: r2(chordStairM),
    redrape: { treadIntervals: runs.length, minRunM: runs.length ? r3(Math.min(...runs)) : null, maxRunM: runs.length ? r3(Math.max(...runs)) : null, below030: under, passQ07b: under === 0 },
    requantizeMaxStepsAt030: Math.floor(chordStairM / 0.30),
    lostSteps: lostCount,
    note: '只做算术；未改 build/decisions，未重建、未 after-bypass、未走测。requantize 还需重排 stepIdx/s 并重算 stairSections。',
  }
})

// ---------------------------------------------------------------------------
// 9. checks + verdict
// ---------------------------------------------------------------------------
const after = afterL ? afterL.json : null
const checks = []
const addCheck = (id, pass, detail) => checks.push({ id, pass: !!pass, detail })
addCheck('raw-stair-metadata-consistent', rawAnomalies.length === 0 && declaredSteps === rawKeys.length, 'raw distinct steps ' + rawKeys.length + ' == stairSections.steps ' + declaredSteps + '; raw anomalies ' + rawAnomalies.length)
addCheck('full-stair-metadata-consistent', fullDeclaredSteps === fullAllKeys.size && matchedKeys.length === rawKeys.length, 'full declared ' + fullDeclaredSteps + ' == actual distinct ' + fullAllKeys.size + '; raw-matched ' + matchedKeys.length + '/' + rawKeys.length + '; W23 extension rows ' + w23ExtRows.length)
addCheck('no-steps-lost', lostKeys.length === 0, 'lost distinct steps ' + lostKeys.length + '/' + rawKeys.length + ' (' + pct(lostKeys.length, rawKeys.length) + '%)')
addCheck('no-partial-steps', partialSteps.length === 0, partialSteps.length + ' steps have only 1 row left: ' + partialSteps.map((p) => p.key).join(', '))
addCheck('step-tags-clean', contaminated.length === 0, contaminated.length + ' non-stair rows carry stepIdx>=0 (all tagged zone 0 / step 0); stepIdx>=0 rows ' + FA.stepIdx.filter((x) => x >= 0).length + ', real ' + matchedRow.reduce((a, b) => a + b, 0))
addCheck('step-index-contiguous-per-zone', secByZone.every((s) => s.fullStepIdxRuns.length === 1), secByZone.map((s) => s.id + ': ' + JSON.stringify(s.fullStepIdxRuns)).join('; '))
addCheck('after-bypass-zero', after ? after.flaggedPoints === 0 : true, after ? 'after-bypass flaggedPoints=' + after.flaggedPoints + ' zones=' + (after.zones ?? []).length : 'after-bypass audit not found (skipped)')
const failures = checks.filter((c) => !c.pass)
const verdict = failures.length ? 'FAIL' : 'PASS'

// ---------------------------------------------------------------------------
// 10. json + human report
// ---------------------------------------------------------------------------
const summary = {
  verdict,
  lostSteps: lostKeys.length,
  rawSteps: rawKeys.length,
  fullSteps: matchedKeys.length,
  lostPct: pct(lostKeys.length, rawKeys.length),
  stepIdxPositiveRows: { raw: RA.stepIdx.filter((x) => x > 0).length, full: FA.stepIdx.filter((x) => x > 0).length },
  riserRows: { raw: RA.riser.filter((x) => x === 1).length, full: FA.riser.filter((x) => x === 1).length },
  partialSteps: partialSteps.length,
  contaminatedStepRows: contaminated.length,
  activeStairBypasses: stairBypasses.map((b) => b.id),
  otherActiveStairEdits: [...stairSmooths.map((s) => s.id), ...stairCurves.map((c) => c.id)],
  afterBypassFlagged: after ? after.flaggedPoints : null,
}

const report = {
  schemaVersion: 'b1-stairs-qa-audit-1',
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/audit-stairs-qa.mjs',
  snapshot: {
    rawProfile: { path: rawL.rel, sha256: rawL.sha256, bytes: rawL.bytes, rows: RAW_N, sMax: r3(RA.s[RAW_N - 1]), sDomain: 'source-s' },
    fullProfile: { path: fullL.rel, sha256: fullL.sha256, bytes: fullL.bytes, rows: FULL_N, sMax: r3(FA.s[FULL_N - 1]), sDomain: full.arcLength ? 'arc-length' : 'source-s', arcLength: full.arcLength ?? null },
    decisions: { path: decL.rel, sha256: decL.sha256, generatedAt: dec.generatedAt },
    buildWorld: buildL ? { path: buildL.rel, sha256: buildL.sha256, bytes: buildL.bytes } : null,
    worldV2: worldL ? { path: worldL.rel, sha256: worldL.sha256, contentHash: worldL.json.contentHash, generatedAt: worldL.json.generatedAt } : null,
    afterBypassAudit: afterL ? { path: afterL.rel, sha256: afterL.sha256, flaggedPoints: afterL.json.flaggedPoints, zones: (afterL.json.zones ?? []).length } : null,
  },
  definitions: {
    step: 'distinct (zoneIdx, stepIdx) pair with stepIdx>=0 (step 0 is a real first step; same convention as stairSections.steps)',
    realStep: 'full row matching a raw stair row by (zoneIdx, stepIdx, riser, y) signature (bypass rows also use 0:0)',
    lost: 'raw step key with no signature-matched surviving full row',
    sDomain: full.arcLength ? 'full arrays.s is arc-length (arcLength.schemaVersion=' + (full.arcLength?.schemaVersion ?? '') + '); decisions fromS/toS and raw arrays.s remain source-s' : 'both raw and full arrays.s are source-s',
  },
  summary,
  checks,
  failures: failures.map((c) => c.id),
  stageCounts: {
    raw: { rows: RAW_N, stepRows: RA.stepIdx.filter((x) => x >= 0).length, stepIdxPositiveRows: RA.stepIdx.filter((x) => x > 0).length, riserRows: RA.riser.filter((x) => x === 1).length, inStepRiserRows: RA.riser.filter((v, i) => v === 1 && RA.stepIdx[i] >= 0).length, distinctSteps: rawKeys.length, byZone: Object.fromEntries(secByZone.map((s) => [s.id, s.rawSteps])) },
    full: { rows: FULL_N, stepRows: FA.stepIdx.filter((x) => x >= 0).length, realStepRows: matchedRow.reduce((a, b) => a + b, 0), contaminatedStepRows: contaminated.length, stepIdxPositiveRows: FA.stepIdx.filter((x) => x > 0).length, riserRows: FA.riser.filter((x) => x === 1).length, distinctSteps: matchedKeys.length, byZone: Object.fromEntries(secByZone.map((s) => [s.id, s.fullSteps])) },
  },
  bySection: secByZone,
  byBypass,
  partialSteps,
  stairIslands,
  rampBlocks,
  stairNeighbourhood,
  contamination: { stepIdxGe0Rows: FA.stepIdx.filter((x) => x >= 0).length, realStepRows: matchedRow.reduce((a, b) => a + b, 0), contaminatedStepRows: contaminated.length, stepIdxZeroRows: FA.stepIdx.filter((x) => x === 0).length, example: contaminated.slice(0, 5).map((i) => ({ row: i, arcS: r2(FA.s[i]), stepIdx: FA.stepIdx[i], zoneIdx: FA.zoneIdx[i], riser: FA.riser[i] })) },
  metadata,
  geometry: { raw: rawGeo, fullSurvivingComplete: fullGeo },
  stairSmooths: smoothChecks,
  activeStairCurves: stairCurves.map((c) => c.id),
  repairFeasibility,
  methodology: [
    'read raw profile + generated full-profile + decisions; no writes to inputs',
    'step = distinct (zoneIdx, stepIdx) with stepIdx>=0; raw invariants: every step 2 rows / 1 riser',
    'surviving full stair rows matched to raw by (zone, stepIdx, riser, y); un-matched stepIdx>=0 rows are contamination',
    'bypass attribution: raw rows in [fromS,toS] (source-s, decision domain) whose step keys vanish from full',
    'ramp blocks: contiguous contaminated stepIdx>=0 runs inside the full stair neighbourhood; zip with windows by order',
    'repair feasibility: chord length from rawAt(fromS)/rawAt(toS) x source-s fraction; Q-07b run>=0.30 reference; design arithmetic only',
  ],
}

if (JSON_OUT) {
  const abs = resolve(ROOT, JSON_OUT)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify(report, null, 2) + '\n')
}

if (!QUIET) {
  const L = []
  L.push('B1 stairs QA audit — raw corridor/profile.json vs generated/full-profile.json')
  L.push('snapshot: raw sha ' + rawL.sha256.slice(0, 16) + ' · full sha ' + fullL.sha256.slice(0, 16) + ' · decisions ' + decL.sha256.slice(0, 16) + ' · build ' + (buildL ? buildL.sha256.slice(0, 16) : 'n/a'))
  L.push('full sDomain: ' + report.snapshot.fullProfile.sDomain + (full.arcLength ? ' (sMax ' + r3(FA.s[FULL_N - 1]) + ' vs source ' + full.arcLength.sourceSMax + ')' : ''))
  L.push('')
  L.push('VERDICT: ' + verdict)
  L.push('  distinct steps: raw ' + rawKeys.length + ' → full ' + matchedKeys.length + '  (lost ' + lostKeys.length + ', ' + pct(lostKeys.length, rawKeys.length) + '%)')
  L.push('  stepIdx>0 rows: ' + summary.stepIdxPositiveRows.raw + ' → ' + summary.stepIdxPositiveRows.full + ';  riser rows: ' + summary.riserRows.raw + ' → ' + summary.riserRows.full)
  L.push('  partial steps: ' + partialSteps.length + ' id=' + partialSteps.map((p) => p.key).join(', ') + ';  contamination rows: ' + contaminated.length)
  L.push('  after-bypass: ' + (after ? 'flagged ' + after.flaggedPoints + ' / zones ' + after.zones.length : 'n/a'))
  L.push('')
  L.push('by stairSection (zoneIdx = section order):')
  for (const s of secByZone) L.push('  ' + s.id.padEnd(22) + ' raw ' + String(s.rawSteps).padStart(4) + ' → full ' + String(s.fullSteps).padStart(4) + '  lost ' + String(s.lostSteps).padStart(4) + ' (' + s.lostPct + '%)  lostRuns ' + JSON.stringify(s.lostStepIdxRuns) + '  fullRuns ' + JSON.stringify(s.fullStepIdxRuns))
  L.push('')
  L.push('by affected active bypass:')
  for (const b of byBypass) L.push('  ' + b.id + '  [' + b.fromS + ', ' + b.toS + ']  rows ' + b.rowsBefore + '→' + b.rowsAfter + ' (net ' + b.netRowsRemoved + ')  touched ' + b.touchedDistinctSteps + '  lost ' + b.fullyLostSteps + '  partial ' + JSON.stringify(b.partiallyDamagedSteps) + '  lostRuns ' + JSON.stringify(b.lostStepIdxRuns) + '  arcWindow ' + (b.arcWindow ? b.arcWindow.lo + '–' + b.arcWindow.hi : 'n/a'))
  L.push('')
  L.push('stair islands (real surviving step rows):')
  for (const s of stairIslands) L.push('  rows ' + s.rowStart + '–' + s.rowEnd + ' (' + s.rows + ') arcS ' + s.arcS0 + '–' + s.arcS1 + ' zone ' + s.zoneIdx.join(',') + ' stepIdx ' + s.stepIdxFrom + '–' + s.stepIdxTo + ' distinct ' + s.distinctSteps + ' risers ' + s.riserRows)
  L.push('')
  L.push('checks:')
  for (const c of checks) L.push('  [' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.id + ': ' + c.detail)
  L.push('')
  L.push('repair feasibility (arithmetic only):')
  for (const f of repairFeasibility) L.push('  ' + f.id + ': chord ' + f.chordM + 'm, stair-chord ' + f.chordStairM + 'm; redrape minRun ' + f.redrape.minRunM + ' below0.30 ' + f.redrape.below030 + '/' + f.redrape.treadIntervals + '; requantizeMax@0.30 ' + f.requantizeMaxStepsAt030 + '; lost ' + f.lostSteps)
  L.push('')
  L.push('checks failed: ' + failures.length + '/' + checks.length + (failures.length ? ' — ' + failures.map((c) => c.id).join(', ') : ''))
  console.log(L.join('\n'))
}

if (CHECK && verdict !== 'PASS') process.exitCode = 1
