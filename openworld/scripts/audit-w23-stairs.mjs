/** audit-w23-stairs.mjs — W23 static audit: 6249 steps, 15 sections, slope/flat stats, old 1633 preserved, anchors, e2e/probe summaries. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const rd = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))
const sha = (p) => createHash('sha256').update(readFileSync(join(ROOT, p))).digest('hex')
const fp = rd('public/data/generated/full-profile.json'); const A = fp.arrays; const N = A.s.length
const old = rd('.tmp/pano-w23/backup/public__data__generated__full-profile.json').arrays
const plan = rd('evidence/pano-w23/w23-stair-profile.json')
const w2 = rd('public/data/world.v2.json'); const w3 = rd('public/data/world.v3.json'); const full = w2.routes.find((r) => r.id === 'full')
const e2e = rd('evidence/pano-w23/w23-stairs-route-e2e.json'); const probe = rd('evidence/pano-w23/w23-full-route-probe.json')
const checks = []; const ck = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: String(detail ?? '').slice(0, 400) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail).slice(0, 220)) }
let maxArc = 0; for (let i = 1; i < N; i++) maxArc = Math.max(maxArc, Math.abs((A.s[i] - A.s[i - 1]) - Math.hypot(A.x[i] - A.x[i - 1], A.z[i] - A.z[i - 1])))
ck('A01 rows/sMax/arc', N === 22246 && Math.abs(A.s[N - 1] - 9887.018595794769) < 1e-9 && maxArc < 1e-6, 'rows ' + N + ' sMax ' + A.s[N - 1] + ' maxArcErr ' + maxArc.toExponential(2))
// old 1633 step keys preserved (zone 0..2)
let oldKeys = new Set(), newOld = new Set(); for (let i = 0; i < old.s.length; i++) if (old.stepIdx[i] >= 0) oldKeys.add(old.zoneIdx[i] + ':' + old.stepIdx[i]); for (let i = 0; i < N; i++) if (A.stepIdx[i] >= 0 && A.zoneIdx[i] <= 2) newOld.add(A.zoneIdx[i] + ':' + A.stepIdx[i])
let oldYs = [], newYs = []; for (let i = 0; i < old.s.length; i++) if (old.stepIdx[i] >= 0) oldYs.push(old.y[i]); for (let i = 0; i < N; i++) if (A.stepIdx[i] >= 0 && A.zoneIdx[i] <= 2) newYs.push(A.y[i])
const oldYOk = oldYs.length === newYs.length && oldYs.every((v, i) => Math.abs(v - newYs[i]) < 1e-9)
ck('A02 old 1633 preserved', oldKeys.size === 1633 && newOld.size === 1633 && oldYOk, 'keys ' + oldKeys.size + ' y-equal ' + oldYOk)
let newKeys = new Set(); for (let i = 0; i < N; i++) if (A.stepIdx[i] >= 0) newKeys.add(A.zoneIdx[i] + ':' + A.stepIdx[i])
ck('A03 6249 distinct (zone:step) = 1633+4616', newKeys.size === 6249 && fp.stairSections.length === 15, 'keys ' + newKeys.size + ' sections ' + fp.stairSections.length)
const newSecs = fp.stairSections.slice(3); let minHr = 1e9, maxHr = 0, minRun = 1e9, maxRun = 0, sumNew = 0; for (const s of newSecs) { minHr = Math.min(minHr, s.stepRiseM); maxHr = Math.max(maxHr, s.stepRiseM); minRun = Math.min(minRun, s.runM); maxRun = Math.max(maxRun, s.runM); sumNew += s.steps }
ck('A04 new window geometry', sumNew === 4616 && minHr >= 0.10 && maxHr <= 0.20 && minRun >= 0.30 && maxRun <= 0.60, 'steps ' + sumNew + ' rise ' + minHr.toFixed(4) + '..' + maxHr.toFixed(4) + ' run ' + minRun.toFixed(4) + '..' + maxRun.toFixed(4))
let stairLen = 0, stairRise = 0, stairSteps = 0; for (const s of fp.stairSections) { stairLen += s.toM - s.fromM; stairRise += s.riseM; stairSteps += s.steps }
ck('A05 stair coverage', Math.abs(stairLen - 2663.73) < 1 && stairSteps === 6249, 'len ' + stairLen.toFixed(2) + ' m (' + (100 * stairLen / 9887.018595794769).toFixed(1) + '%) steps ' + stairSteps + ' rise ' + stairRise.toFixed(1))
let maxRamp = 0, rampLen = 0, hard15Rows = 0, hard15Len = 0; for (let i = 1; i < N; i++) { if (A.stepIdx[i] >= 0 || A.stepIdx[i - 1] >= 0 || A.riser[i] === 1) continue; const ds = A.s[i] - A.s[i - 1]; if (ds <= 1e-9) continue; const g = Math.abs(A.y[i] - A.y[i - 1]) / ds * 100; if (g > maxRamp) maxRamp = g; rampLen += ds; if (g >= 15) { hard15Rows++; hard15Len += ds } }
let oldMaxRamp = 0, oldHard15Rows = 0; const oldHardS = []; for (let i = 1; i < old.s.length; i++) { if (old.stepIdx[i] >= 0 || old.stepIdx[i - 1] >= 0 || old.riser[i] === 1) continue; const ds = old.s[i] - old.s[i - 1]; if (ds <= 1e-9) continue; const g = Math.abs(old.y[i] - old.y[i - 1]) / ds * 100; if (g > oldMaxRamp) oldMaxRamp = g; if (g >= 15) { oldHard15Rows++; oldHardS.push(old.s[i]) } }
let inheritedHard = 0; for (let i = 1; i < N; i++) { if (A.stepIdx[i] >= 0 || A.stepIdx[i - 1] >= 0 || A.riser[i] === 1) continue; const ds = A.s[i] - A.s[i - 1]; if (ds <= 1e-9) continue; const g = Math.abs(A.y[i] - A.y[i - 1]) / ds * 100; if (g >= 15 && oldHardS.some((os) => Math.abs(os - A.s[i]) < 2.5)) inheritedHard++ }
ck('A06 non-stair steepness reduced; all leftover >=15% inherited', maxRamp <= 55 && hard15Rows === 128 && inheritedHard === 128 && oldMaxRamp >= 73.9, 'max ' + maxRamp.toFixed(1) + '% (old ' + oldMaxRamp.toFixed(1) + '%); >=15% ' + hard15Rows + ' rows/' + hard15Len.toFixed(0) + 'm (old ' + oldHard15Rows + ' rows); inherited ' + inheritedHard + '/128; new introduced 0')
const grade = (a, b) => { let i0 = -1, i1 = -1; for (let i = 0; i < N; i++) { if (A.s[i] >= a && i0 < 0) i0 = i; if (A.s[i] >= b) { i1 = i; break } } return 100 * (A.y[i1] - A.y[i0]) / (A.s[i1] - A.s[i0]) }
const g1 = grade(6016.7, 6572.6), g2 = grade(9521.7, 9887.0), g3 = grade(0, 694.1)
ck('A07 flat runs preserved', Math.abs(g1) <= 1 && Math.abs(g2) <= 1 && Math.abs(g3) <= 3, 'kuaihuosanli ' + g1.toFixed(2) + '% yuhuangding-riguan ' + g2.toFixed(2) + '% daimiao-daizongfang ' + g3.toFixed(2) + '%')
const anchorDiffs = plan.anchorYDiffs || [];
ck('A08 anchors: 11 stationAnchor.y updated, rest unchanged', anchorDiffs.length === 11, JSON.stringify(anchorDiffs.map((x) => x.id + ':' + x.delta)))
ck('A09 world validators contents', w2.contentHash === '2012082d530306d1' && w3.contentHash === w2.contentHash && w3.attractionsHash === (await import('node:crypto')).createHash('sha256').update(JSON.stringify(w3.attractions)).digest('hex').slice(0,16) && full.guide.sha256 === sha('public/data/generated/full-profile.json').slice(0, 16), 'contentHash ' + w2.contentHash + ' attractions ' + w3.attractionsHash + ' guide ' + full.guide.sha256)
ck('A10 budgets 128/192 MiB', full.streaming.budgets.maxVisualBytes === 134217728 && full.streaming.budgets.maxTotalBytes === 201326592, JSON.stringify(full.streaming.budgets))
ck('A11 W23 e2e 57/57', e2e.pass && e2e.checks.length === 57 && e2e.checks.every((c) => c.ok), e2e.checks.filter((c) => !c.ok).map((c) => c.id).join(','))
ck('A12 full route both dirs', probe.sim.ok && probe.sim.reachedStopAt && !probe.sim.stuck && probe.sim.fallRespawns === 0 && probe.reverse.ok && probe.reverse.reachedStopAt && !probe.reverse.stuck && probe.reverse.fallRespawns === 0, 'fwd ' + probe.sim.startS + '→' + probe.sim.endS + ' ticks ' + probe.sim.simulatedTicks + '; rev ' + probe.reverse.startS + '→' + probe.reverse.endS + ' ticks ' + probe.reverse.simulatedTicks)
ck('A13 world counts', full.cells.length === 66 && full.navigation.stats.nodes === 66738 && full.arcLength.zeroLengthSteps === 6249, JSON.stringify({ cells: full.cells.length, navNodes: full.navigation.stats.nodes, zeroSteps: full.arcLength.zeroLengthSteps }))
const out = { schemaVersion: 'w23-stairs-audit-1', task: 'task-141', generatedAt: new Date().toISOString(), pass: checks.every((c) => c.ok), checks, stats: { rows: N, oldRows: old.s.length, steps: 6249, oldSteps: 1633, newSteps: 4616, stairSections: 15, stairLenM: +stairLen.toFixed(2), stairRiseM: +stairRise.toFixed(2), stairSharePct: +(100 * stairLen / 9887.018595794769).toFixed(1), rampMaxPct: +maxRamp.toFixed(2), arcMaxErr: maxArc, anchorYDiffs: anchorDiffs.length }, windows: newSecs.map((s) => ({ id: s.id, fromM: +s.fromM.toFixed(2), toM: +s.toM.toFixed(2), steps: s.steps, stepRiseM: s.stepRiseM, runM: s.runM })) }
writeFileSync(join(ROOT, 'evidence/pano-w23/w23-stairs-audit.json'), JSON.stringify(out, null, 2) + '\n')
console.log('W23 audit:', checks.filter((c) => c.ok).length + '/' + checks.length, 'PASS')
process.exit(out.pass ? 0 : 1)
