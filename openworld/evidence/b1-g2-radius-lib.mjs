// In-memory radius-prescreen library for B1 G2 minTurnRadius (task-25).
// Mirrors build-world fullCurves (geometric Hermite fillet), validate-b1-gate computeResampled(), and the source-s replay used by audit-g2-corners.
import { readFileSync } from 'node:fs'
export const ROOT = 'D:/project/opensource/shuyou-taishan/openworld/'
export function readJson(p){ return JSON.parse(readFileSync(p,'utf8')) }

export function loadBase(){
  const full = readJson(ROOT+'public/data/generated/full-profile.json')
  const dec = readJson(ROOT+'world-src/decisions/data-repairs.json')
  const raw = readJson(ROOT+'public/data/corridor/profile.json')
  const sm = readJson(ROOT+'.tmp/b1-arc-reparam/baseline/public/data/generated/full-profile.json')
  const A = full.arrays, N = A.s.length
  const sbs = (dec.fullStairBypasses ?? []).filter(x=>x.status==='candidate-pending-field-validation')
  // stair-redrape source-s reconstruction (same as audit-g2-corners)
  let arr = sm.arrays.s.slice()
  for (const sb of [...sbs].sort((a,b)=>a.fromS-b.fromS)) {
    let a0=-1,a1=-1; for(let i=0;i<arr.length;i++) if(arr[i]>=sb.fromS-1e-6 && arr[i]<=sb.toS+1e-6){ if(a0<0)a0=i; a1=i }
    let r0=-1,r1=-1; for(let i=0;i<raw.arrays.s.length;i++) if(raw.arrays.s[i]>=sb.fromS-1e-6 && raw.arrays.s[i]<=sb.toS+1e-6){ if(r0<0)r0=i; r1=i }
    arr.splice(a0, a1-a0+1, ...raw.arrays.s.slice(r0, r1+1))
  }
  // fillet replay: all active fullCurves with prescreenFix, in array order
  const fl = (dec.fullCurves ?? []).filter(x=>x.status==='candidate-pending-field-validation' && x.prescreenFix)
  for (const f of fl) {
    let a0=-1; for(let i=0;i<arr.length;i++) if(arr[i]>=f.fromS-1e-6){a0=i;break}
    let a1=-1; for(let i=arr.length-1;i>=0;i--) if(arr[i]<=f.toS+1e-6){a1=i;break}
    const n=Math.max(1,Math.round(f.toS-f.fromS))
    const rep=Array.from({length:n+1},(_,i)=>f.fromS+(f.toS-f.fromS)*(i/n))
    arr.splice(a0,a1-a0+1,...rep)
  }
  if (arr.length !== N) throw new Error('sourceS replay length mismatch '+arr.length+' vs '+N)
  const state = { x:Array.from(A.x), y:Array.from(A.y), z:Array.from(A.z), s:Array.from(A.s), src:arr }
  return { state, dec, full, raw }
}

export function cloneState(S){ return { x:S.x.slice(), y:S.y.slice(), z:S.z.slice(), s:S.s.slice(), src:S.src.slice() } }
export function recomputeArc(S){ let acc=0; S.s=new Array(S.x.length); S.s[0]=0; for(let i=1;i<S.x.length;i++){ acc+=Math.hypot(S.x[i]-S.x[i-1], S.z[i]-S.z[i-1]); S.s[i]=acc } return S.s[S.x.length-1] }

// apply one geometric Hermite fillet in source-s window [fromS,toS] (same as build-world fullCurves loop steps)
export function applyFillet(S0, fromS, toS, pull0, pull1){
  const S = cloneState(S0)
  const N = S.src.length
  let i0=-1,i1=-1
  for(let i=0;i<N;i++) if(Math.abs(S.src[i]-fromS)<1e-3) i0=i
  for(let i=0;i<N;i++) if(Math.abs(S.src[i]-toS)<1e-3) i1=i
  if(i0<0||i1<0||i1<=i0) return null
  const p0={x:S.x[i0],y:S.y[i0],z:S.z[i0]}, p3={x:S.x[i1],y:S.y[i1],z:S.z[i1]}
  // geomTangent(dir=+1 at fromS): first row with src > fromS+1e-6 (min distance)
  let j0=-1, d0=Infinity; for(let i=0;i<N;i++) if(S.src[i]>fromS+1e-6){ const d=S.src[i]-fromS; if(d<d0){d0=d;j0=i} }
  let j3=-1, d3=Infinity; for(let i=0;i<N;i++) if(S.src[i]<toS-1e-6){ const d=toS-S.src[i]; if(d<d3){d3=d;j3=i} }
  if(j0<0||j3<0) return null
  let t0x=S.x[j0]-p0.x, t0z=S.z[j0]-p0.z; let l0=Math.hypot(t0x,t0z)||1; t0x/=l0; t0z/=l0
  let t3x=p3.x-S.x[j3], t3z=p3.z-S.z[j3]; let l3=Math.hypot(t3x,t3z)||1; t3x/=l3; t3z/=l3
  const p1={x:p0.x+t0x*pull0, z:p0.z+t0z*pull0}
  const p2={x:p3.x-t3x*pull1, z:p3.z-t3z*pull1}
  const n=Math.round(toS-fromS)
  const xs=[],ys=[],zs=[],ss=[]
  for(let i=0;i<N;i++){ if(S.src[i]>=fromS-1e-6 && S.src[i]<=toS+1e-6) continue; xs.push(S.x[i]); ys.push(S.y[i]); zs.push(S.z[i]); ss.push(S.src[i]) }
  for(let i=0;i<=n;i++){ const t=i/n,u=1-t; xs.push(u*u*u*p0.x+3*u*u*t*p1.x+3*u*t*t*p2.x+t*t*t*p3.x); zs.push(u*u*u*p0.z+3*u*u*t*p1.z+3*u*t*t*p2.z+t*t*t*p3.z); ys.push(p0.y+(p3.y-p0.y)*t); ss.push(fromS+(toS-fromS)*t) }
  // sort by src (build sorts fpRows by s before arc reparam)
  const ord=ss.map((_,i)=>i).sort((a,b)=>ss[a]-ss[b])
  S.x=ord.map(i=>xs[i]); S.y=ord.map(i=>ys[i]); S.z=ord.map(i=>zs[i]); S.src=ord.map(i=>ss[i])
  recomputeArc(S)
  return S
}

// gate-identical 1 m arc-length resample (+ row-level step stats)
export function resample(S){
  const s=S.s, x=S.x, z=S.z, n=s.length, sMax=s[n-1], pts=[]; let j=0
  for(let d=0; d<=sMax+1e-9; d+=1){ while(j<n-2 && s[j+1]<d) j++; const s0=s[j], s1=s[j+1]; const t=s1>s0?Math.max(0,Math.min(1,(d-s0)/(s1-s0))):0; pts.push({x:x[j]+(x[j+1]-x[j])*t, z:z[j]+(z[j+1]-z[j])*t, s:d, j}) }
  let minR=Infinity, minAt=null, minDeg=null, over30=0, maxDeg=0, maxDegAt=null; const off=[]; let countR10=0
  for(let i=1;i<pts.length-1;i++){ const a=pts[i-1],b=pts[i],c=pts[i+1]; const v1x=b.x-a.x,v1z=b.z-a.z,v2x=c.x-b.x,v2z=c.z-b.z; const h1=Math.hypot(v1x,v1z), h2=Math.hypot(v2x,v2z); if(h1<1e-9||h2<1e-9) continue; const ang=Math.acos(Math.max(-1,Math.min(1,(v1x*v2x+v1z*v2z)/(h1*h2))))*180/Math.PI; if(ang>maxDeg){maxDeg=ang;maxDegAt=b.s} if(ang>30)over30++; const ab=Math.hypot(b.x-a.x,b.z-a.z),bc=Math.hypot(c.x-b.x,c.z-b.z),ca=Math.hypot(c.x-a.x,c.z-a.z); const area2=Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)); const R=area2>1e-12?(ab*bc*ca)/(2*area2):Infinity; if(R<minR){minR=R;minAt=b.s;minDeg=ang} if(R<4)off.push({s:b.s,R:+R.toFixed(2),ang:+ang.toFixed(1)}); if(R<10)countR10++ }
  return { samples:pts.length, sMax, minR:+minR.toFixed(3), minAt, minDeg:minDeg===null?null:+minDeg.toFixed(1), maxDeg:+maxDeg.toFixed(2), maxDegAt, over30, numOff:off.length, countR10, off }
}

export function stepStats(S){
  const n=S.s.length; let over=0, max=0, maxAt=-1
  for(let i=1;i<n-1;i++){ const h1=Math.hypot(S.x[i]-S.x[i-1], S.z[i]-S.z[i-1]); const h2=Math.hypot(S.x[i+1]-S.x[i], S.z[i+1]-S.z[i]); if(h1<0.05||h2<0.05) continue; const a=Math.acos(Math.max(-1,Math.min(1,((S.x[i]-S.x[i-1])*(S.x[i+1]-S.x[i])+(S.z[i]-S.z[i-1])*(S.z[i+1]-S.z[i]))/(h1*h2))))*180/Math.PI; if(a>30)over++; if(a>max){max=a;maxAt=i} }
  return { over, max:+max.toFixed(2), maxAt }
}

export function deviation(S0, S1, fromS, toS){
  // max distance of new window points to old polyline (window range old rows)
  let lo=0; while(lo<S0.src.length && S0.src[lo]<fromS-5) lo++; let hi=S0.src.length-1; while(hi>0 && S0.src[hi]>toS+5) hi--;
  let md=0, at=0
  for(let k=0;k<S1.x.length;k++){ if(S1.src[k]<fromS-1e-6||S1.src[k]>toS+1e-6) continue; let best=Infinity; for(let i=lo;i<hi;i++){ const ax=S0.x[i],az=S0.z[i],bx=S0.x[i+1],bz=S0.z[i+1]; const dx=bx-ax,dz=bz-az; const L2=dx*dx+dz*dz; let t=L2>0?((S1.x[k]-ax)*dx+(S1.z[k]-az)*dz)/L2:0; t=Math.max(0,Math.min(1,t)); const dd=Math.hypot(S1.x[k]-(ax+dx*t), S1.z[k]-(az+dz*t)); if(dd<best)best=dd } if(best>md){md=best;at=S1.src[k]} }
  return { dev:+md.toFixed(2), at:+at.toFixed(1) }
}