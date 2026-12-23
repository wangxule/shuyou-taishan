/**
 * W23 — 山路全线阶梯化：按 PANORAMA-W10-STAIRS 的 12 个阶梯窗（4616 阶）重排 full-profile y/step 行。
 * 当前输入：W16 世界（full-profile 2d09eb06…，W8 y），既有十八盘 1633 阶逐值保留。
 * 输出：public/data/generated/full-profile.json（新）+ evidence/pano-w23/w23-stair-profile.json
 * 只用：node scripts/build-w23-stair-profile.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PROF = join(ROOT, 'public', 'data', 'generated', 'full-profile.json')
const PLAN = join(ROOT, 'evidence', 'pano-w10', 'w10-stair-plan.json')
const OUT = join(ROOT, 'evidence', 'pano-w23', 'w23-stair-profile.json')
const DRY = process.argv.includes('--dry-run')
const VERTEX_GAP = Number(process.env.W23_VERTEX_GAP || 0.05)
const oldBuf = readFileSync(PROF); const old = JSON.parse(oldBuf.toString('utf8')); const A = old.arrays; const N0 = A.s.length
const oldSha = createHash('sha256').update(oldBuf).digest('hex')
const plan = JSON.parse(readFileSync(PLAN, 'utf8')); const units = plan.units
if (oldSha !== '2d09eb0687e58b2852094e019bc75d2ceb8249b6efb78133c71b9dc5a497c143') throw new Error('W23: full-profile is not the W16 baseline: ' + oldSha)
if (old.stairSections.length !== 3 || old.stairSections.reduce((a,s)=>a+s.steps,0) !== 1633) throw new Error('W23: expected 3 existing stairSections / 1633 steps')
if (units.filter(u=>u.action==='stair'||u.action==='stair-full').length !== 12) throw new Error('W23: expected 12 stair units')

const lb = (arr, v) => { let lo=0, hi=arr.length; while (lo<hi) { const m=(lo+hi)>>1; if (arr[m] < v) lo=m+1; else hi=m } return lo }
function nearestIdx(arr, v, lo, hi) { let bi=lo, bd=1e9; for (let i=lo;i<hi;i++){ const d=Math.abs(arr[i]-v); if (d<bd){bd=d;bi=i} } return bi }
const r2 = (v) => Math.round(v*100)/100, r3 = (v) => Math.round(v*1000)/1000, r4 = (v) => Math.round(v*10000)/10000, r6 = (v) => Math.round(v*1e6)/1e6
const H_BY_ID = { U04: 0.18, U05: 0.17, U06: 0.17, U07: 0.17 } // 余段缓坡设计（W10 gold ≈11.19%），U09/U11–U19 由 D/N 吸收全部 Δy（rest = 0）

// -- 把 units 按 s 顺序切成 old 行范围；阶梯窗 start 若正落在既有 step 行（十八盘末）则从下一行开始 --
const out = { s: [], x: [], y: [], z: [], tx: [], tz: [], stepIdx: [], zoneIdx: [], riser: [] }
let i = 0, zidx = 3
const newSections = []; const winStats = []; const diag = []
for (const u of units) {
  let i1 = lb(A.s, u.s1); if (u === units[units.length-1]) i1 = N0
  if (i1 <= i) throw new Error('empty unit ' + u.id + ' at i ' + i)
  const isStair = u.action === 'stair' || u.action === 'stair-full'
  if (!isStair) { for (let j=i;j<i1;j++) pushOld(j, A.y[j]); i = i1; continue }
  // existing-stair boundary: if the first row is still a step row of the previous (十八盘) zone, keep it and start after it
  while (i < i1 && A.stepIdx[i] >= 0) { pushOld(i, A.y[i]); i++ }
  const i0 = i; const a = A.s[i0]
  const jb = nearestIdx(A.s, u.stair.s1, i0, i1); const b = A.s[jb]
  const W = b - a; const N = u.targetSteps; const run = W / N
  if (run < 0.30 || run > 0.60) throw new Error(u.id + ' run out of band: ' + run)
  const y0 = (i0 > 0 && A.stepIdx[i0-1] >= 0) ? A.y[i0-1] : A.y[i0]; const yBound = i1 < N0 ? A.y[i1] : A.y[N0-1]; const D = yBound - y0
  let h = H_BY_ID[u.id] ?? D / N
  if (h > 0.2) throw new Error(u.id + ' meanRise > 0.2: ' + h)
  const yTop = y0 + N * h
  if (yTop > yBound + 0.02) throw new Error(u.id + ' yTop > yBound: ' + (yTop-yBound))
  // 1) foot row (non-step, y=y0) at s=a — the segment from the previous row to here ends at the stair base
  pushPoint(a, y0, -1, -1, 0)
  // 2) N steps: riser row at a+k*run (y = y0+(k+1)h) + tread end at a+(k+1)*run (same y)
  for (let k=0;k<N;k++) {
    const sR = a + k*run, sT = a + (k+1)*run, yK = y0 + (k+1)*h
    pushStep(sR, yK, k, zidx, 1)
    // insert old polyline vertices strictly inside the tread so the new row chain follows the old centreline exactly (G2 |ds-horizontal|<=1e-6)
    let jj = lb(A.s, sR + 1e-9), lastS = sR; while (jj < N0 && A.s[jj] < sT - 1e-9) { if (A.s[jj] - lastS > VERTEX_GAP && sT - A.s[jj] > VERTEX_GAP) { pushPoint(A.s[jj], yK, k, zidx, 0); lastS = A.s[jj] } jj++ }
    pushStep(sT, yK, k, zidx, 0)
  }
  // 3) rest: old rows (jb, i1) with y linearly from yTop to yBound (0 slope when yTop==yBound)
  const sB = i1 < N0 ? A.s[i1] : A.s[N0-1]
  for (let j=jb+1; j<i1; j++) {
    const t = (A.s[j]-b)/(sB-b || 1)
    pushOld(j, yTop + (yBound - yTop)*t)
  }
  const sec = { id: 'w23-' + u.id.toLowerCase(), name: u.name, fromM: a, toM: b, steps: N, riseM: N*h, elevStartM: y0, elevEndM: yTop, stepRiseM: h, runM: run }
  newSections.push(sec)
  winStats.push({ id: u.id, unitId: u.id, name: u.name, oldUnitS: [u.s0, u.s1], windowS: [r3(a), r3(b)], lengthM: r3(W), steps: N, stepFrom: 0, stepTo: N-1, zoneIdx: zidx, meanRiseM: r4(h), runM: r4(run), y0: r2(y0), yTop: r2(yTop), riseM: r2(N*h), restLengthM: r3(Math.max(0, sB-b)), restSlopePct: r2(sB>b ? (yBound-yTop)/(sB-b)*100 : 0), restDeltasM: r2(yBound-yTop) })
  zidx++; i = i1
}
while (i < N0) { pushOld(i, A.y[i]); i++ }

function interpAt(s) { // old x/z/tx/tz linear by arc s
  let lo=0, hi=N0-1; while (hi-lo>1) { const m=(lo+hi)>>1; if (A.s[m] <= s) lo=m; else hi=m }
  const t = (s-A.s[lo])/(A.s[hi]-A.s[lo] || 1)
  return { x: A.x[lo]+(A.x[hi]-A.x[lo])*t, z: A.z[lo]+(A.z[hi]-A.z[lo])*t, tx: A.tx[lo]+(A.tx[hi]-A.tx[lo])*t, tz: A.tz[lo]+(A.tz[hi]-A.tz[lo])*t }
}
function pushPoint(s, y, stepIdx, zoneIdx, riser) {
  const p = interpAt(s); let tx=p.tx, tz=p.tz; const hh=Math.hypot(tx,tz)||1; tx/=hh; tz/=hh
  out.s.push(s); out.x.push(p.x); out.y.push(y); out.z.push(p.z); out.tx.push(tx); out.tz.push(tz); out.stepIdx.push(stepIdx); out.zoneIdx.push(zoneIdx); out.riser.push(riser)
}
function pushStep(s, y, stepIdx, zoneIdx, riser) { pushPoint(s, y, stepIdx, zoneIdx, riser) }
function pushOld(j, y) { out.s.push(A.s[j]); out.x.push(A.x[j]); out.y.push(y); out.z.push(A.z[j]); out.tx.push(A.tx[j]); out.tz.push(A.tz[j]); out.stepIdx.push(A.stepIdx[j]); out.zoneIdx.push(A.zoneIdx[j]); out.riser.push(A.riser[j]) }

const NN = out.s.length
// Final G2 micro-fix: after filtering near-duplicate old vertices, a few sub-mm chords can fall short of their s delta; rescale that chord (<=4e-5 m) so |ds - horizontal| <= 1e-9.
{ let fixed=0, detour=0
  for (let i=1;i<NN;i++) {
    if (out.riser[i]===1) { out.x[i]=out.x[i-1]; out.z[i]=out.z[i-1]; continue }
    const ds=out.s[i]-out.s[i-1]; if (ds<=1e-9) continue
    let h=Math.hypot(out.x[i]-out.x[i-1], out.z[i]-out.z[i-1])
    if (Math.abs(h-ds)>1e-9) { const f=ds/h; out.x[i]=out.x[i-1]+(out.x[i]-out.x[i-1])*f; out.z[i]=out.z[i-1]+(out.z[i]-out.z[i-1])*f; detour=Math.max(detour,Math.abs(f-1)*h); fixed++ }
  }
  console.log('G2 micro-fix chords', fixed, 'max shift', detour.toExponential(2))
}
// ---- checks ----
let dup=0, badS=0; for(let k=0;k<NN;k++){ if(k>0 && out.s[k]<out.s[k-1]-1e-12) badS++; if(k>0 && Math.abs(out.s[k]-out.s[k-1])<1e-12) dup++ }
if (badS) throw new Error('s not non-decreasing: '+badS)
if (dup !== 6249) throw new Error('zeroLengthSteps ' + dup + ' != 6249')
if (Math.abs(out.s[NN-1]-A.s[N0-1])>1e-9) throw new Error('sMax changed ' + out.s[NN-1])
const stepKeys = new Set(); let stepRows=0, riserRows=0; for(let k=0;k<NN;k++) if(out.stepIdx[k]>=0){ stepRows++; stepKeys.add(out.zoneIdx[k]+':'+out.stepIdx[k]); if(out.riser[k]===1) riserRows++ }
if (riserRows !== 6249 || stepKeys.size !== 6249) throw new Error('step rows/keys ' + stepRows + '/' + riserRows + '/' + stepKeys.size)
let stepRowCountByZone = {}; for (let k=0;k<NN;k++) if (out.stepIdx[k]>=0) stepRowCountByZone[out.zoneIdx[k]] = (stepRowCountByZone[out.zoneIdx[k]]||0)+1; if (Object.values(stepRowCountByZone).some(v=>v<2)) throw new Error('some step zone has <2 rows')
// per-zone local stepIdx 0..N-1 distinct (see stepKeys + section stats)
// old 十八盘 rows must be identical where stepIdx 0..1632 (by signature) — compare: riser count & y list from old
const oldY = []; for(let k=0;k<N0;k++) if(A.stepIdx[k]>=0) oldY.push(A.y[k])
const newY = []; for(let k=0;k<NN;k++) if(out.stepIdx[k]>=0 && out.zoneIdx[k]<=2) newY.push(out.y[k])
if (oldY.length !== newY.length || oldY.some((v,k)=>Math.abs(v-newY[k])>1e-9)) throw new Error('old 十八盘 step y changed')
// 26 station anchors y diff report
const rs = JSON.parse(readFileSync(join(ROOT,'world-src/route-stations.json'),'utf8')).stations
function yNewAt(s){ let lo=0,hi=NN-1; while(hi-lo>1){const m=(lo+hi)>>1; if(out.s[m]<=s) lo=m; else hi=m} const t=(s-out.s[lo])/(out.s[hi]-out.s[lo]||1); return out.y[lo]+(out.y[hi]-out.y[lo])*t }
function yOldAt(s){ let lo=0,hi=N0-1; while(hi-lo>1){const m=(lo+hi)>>1; if(A.s[m]<=s) lo=m; else hi=m} const t=(s-A.s[lo])/(A.s[hi]-A.s[lo]||1); return A.y[lo]+(A.y[hi]-A.y[lo])*t }
const anchorDiffs = rs.map(s=>({id:s.id,s:s.s,oldY:r2(yOldAt(s.s)),newY:r2(yNewAt(s.s)),delta:r2(yNewAt(s.s)-yOldAt(s.s))})).filter(x=>Math.abs(x.delta)>0.01)
console.log('rows', NN, 'steps', stepKeys.size, 'dupS', dup); console.log('anchor y changes:', anchorDiffs.length, JSON.stringify(anchorDiffs.map(x=>x.id+':'+x.delta)).slice(0,1000));
console.log(winStats.map(w=>w.id+' '+w.windowS[0]+'-'+w.windowS[1]+' N='+w.steps+' h='+w.meanRiseM+' run='+w.runM+' rest%='+w.restSlopePct).join('\n'));

// ---- build full profile ----
const newSectionsAll = [...old.stairSections, ...newSections]
const newProf = structuredClone(old)
newProf.rows = NN; newProf.lengthM = old.lengthM
newProf.samplingNote = 'W23: 15 stair windows, 2 rows per step (riser + tread end) inside all stair sections; 1 m rows elsewhere. Existing 十八盘 3 段 1633 阶 rows preserved (stepIdx 0..1632 / zoneIdx 0..2); 12 new windows = stepIdx 1633..6248 / zoneIdx 3..14.'
newProf.arrays = out
newProf.stairSections = newSectionsAll
newProf.arcLength = { ...old.arcLength, rows: NN, zeroLengthSteps: 6249, sMax: old.arcLength.sMax, note: old.arcLength.note + ' W23: added 4616 stair steps (12 windows); zeroLengthSteps 1633→6249; sMax unchanged.' }
newProf.notes = [...old.notes, 'W23 (task-141): 12 new stair windows / 4616 steps per W10 core plan; y redistributed inside the 12 windows (stairs absorb Δy; rest flat or ≤11.2% ramp); existing 十八盘 1633 steps unchanged; s/x/z/tx/tz unchanged except new rows sample the same polyline; 26 station anchors y changed where a staircase now passes them (anchors refreshed in world.v3).']
if (!DRY) { writeFileSync(PROF, JSON.stringify(newProf, null, 2) + '\n'); mkdirSync(dirname(OUT), {recursive:true}); writeFileSync(OUT, JSON.stringify({ schemaVersion:'w23-stair-profile-1', task:'task-141', generatedAt:new Date().toISOString(), baseline:{fullProfileSha256:oldSha,rows:N0}, after:{rows:NN,zeroLengthSteps:6249,steps:6249,newSteps:4616}, windows:winStats, anchorYDiffs:anchorDiffs }, null, 2)) }
console.log(DRY ? 'DRY ok' : 'WROTE '+PROF)
