// Greedy in-memory radius fillet campaign: each step picks the tightest non-stair cluster, scans
// wider geometric Hermite fillets in source-s, accepts the one with fewest global R<4 samples.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { ROOT, loadBase, applyFillet, resample, stepStats, deviation } from './lib-radius.mjs'

const STATE_FILE = ROOT+'.tmp/b1-g2-radius/greedy-state.json'
let start = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE,'utf8')) : { accepted: [], note: 'S3 baseline' }
const { state:Sbase } = loadBase()
let S = Sbase
for (const a of start.accepted) { const S2=applyFillet(S,a.fromS,a.toS,a.pull0,a.pull1); if(!S2) throw new Error('replay fail '+JSON.stringify(a)); S=S2 }
console.log('resumed', start.accepted.length, 'accepted')

const stairSrc = (()=>{ const f=JSON.parse(readFileSync(ROOT+'public/data/generated/full-profile.json','utf8')); let lo=Infinity, hi=-Infinity; for(let i=0;i<f.arrays.stepIdx.length;i++) if(f.arrays.stepIdx[i]>=0){ /* src from base state */ } return null })()

function srcAt(state, arc){ let lo=0,hi=state.s.length-1; while(lo<hi){ const m=(lo+hi)>>1; if(state.s[m]<arc) lo=m+1; else hi=m } return state.src[lo] }
function clustersOf(rs, state){
  const out=[]; for(const o of rs.off){ let c=out[out.length-1]; if(!c||o.s-c.s1>15){ c={s0:o.s,s1:o.s,n:0,minR:Infinity,minAt:null,off:[]}; out.push(c) } c.s1=o.s; c.n++; c.off.push(o); if(o.R<c.minR){c.minR=o.R;c.minAt=o.s} }
  for(const c of out){ c.src0=+srcAt(state,c.s0).toFixed(2); c.src1=+srcAt(state,c.s1).toFixed(2); }
  return out
}

const LIMIT = Number(process.argv[2] ?? 12)
for (let step=0; step<LIMIT; step++) {
  const rs0 = resample(S); const st0=stepStats(S)
  if (rs0.numOff===0) { console.log('ZERO offenders reached'); break }
  const cls = clustersOf(rs0,S)
  cls.sort((a,b)=>a.minR-b.minR)
  // choose first cluster not in stairs: stair = src range within stair rows source range (approx 8340..8700?)
  // use arc: stair sections in current state = base arc shifted by (S.s[S.src index?]) -- simpler: skip by src band captured from base: 8280..8500
  let target=null; for(const c of cls){ if (c.src0>=8251 && c.src0<=8890) continue; target=c; break }
  if(!target) { console.log('only stair clusters left'); break }
  const srcs=S.src; const nearby=srcs.filter(v=>v>=target.src0-25 && v<=target.src1+25)
  const fromC=nearby.filter(v=>v<=target.src0+0.3 && v>=target.src0-25)
  const toC=nearby.filter(v=>v>=target.src1-0.3 && v<=target.src1+25).filter(v=>v>=target.src1-30)
  const pulls=[2,3,4,5,6,8,10,12,15,18,22,26,30]
  let best=null, tried=0, ok=0
  for(const f of fromC) for(const t of toC){ if(t-f<3) continue; for(const p of pulls){ let S1; try{ S1=applyFillet(S,f,t,p,p) }catch(e){ continue } if(!S1) continue; tried++; const st=stepStats(S1); if(st.over>0) continue; const rs=resample(S1); if(rs.numOff>=rs0.numOff) continue; ok++;
    const sc = rs.numOff*100 + Math.min(rs.minR,9)*5 + p*0.01;
    if(!best || sc<best.sc){ best={sc, f,t,p, numOff:rs.numOff, minR:rs.minR, maxDeg:rs.maxDeg, maxStep:st.max, dev:deviation(S,S1,f,t).dev} }
  } }
  if(!best){ console.log('step',step,'cluster',target.s0,target.src0,'-> no improving candidate; tried',tried,'ok',ok); break }
  const S1=applyFillet(S,best.f,best.t,best.p,best.p)
  const dv=deviation(S,S1,best.f,best.t)
  const rec={id:'b1-g2-radius-r'+(start.accepted.length+1), fromS:best.f, toS:best.t, pull0:best.p, pull1:best.p, numOffBefore:rs0.numOff, numOffAfter:best.numOff, minR:best.minR, maxDeg:best.maxDeg, maxStep:best.maxStep, dev:dv.dev, targetS0:target.s0, targetMinR:target.minR}
  start.accepted.push(rec); writeFileSync(STATE_FILE, JSON.stringify(start,null,1))
  S=S1
  console.log('step',step,'ACCEPT',JSON.stringify(rec))
}
const rsf=resample(S); const stf=stepStats(S)
console.log('FINAL', JSON.stringify({accepted:start.accepted.length, numOff:rsf.numOff, minR:rsf.minR, minAt:rsf.minAt, maxDeg:rsf.maxDeg, rowOver:stf.over, maxStep:stf.max}))
writeFileSync(ROOT+'.tmp/b1-g2-radius/greedy-final.json', JSON.stringify({accepted:start.accepted, final:{numOff:rsf.numOff,minR:rsf.minR,minAt:rsf.minAt,maxDeg:rsf.maxDeg,rowOver:stf.over,maxStep:stf.max}},null,1))