
import fs from 'node:fs'
import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT='world-src/panorama/site25-entries.json'
const OLD=JSON.parse(fs.readFileSync(OUT,'utf8'))
const ORDER_ALL=[...Object.keys(OLD.sites).filter(x=>x!=='daimiao'),'daimiao']
const order=process.env.W22_ONLY ? ORDER_ALL.filter(x=>process.env.W22_ONLY.split(',').includes(x)) : ORDER_ALL
const browser=await chromium.launch({executablePath:EXE,headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--enable-webgl','--use-angle=d3d11']})
const result={}
for (const id of order) {
  const page=await browser.newPage({viewport:{width:1000,height:640}})
try { await page.routeWebSocket('**', ws => ws.close()) } catch { /* W25: block Vite HMR reloads mid-run */ }
  try {
    await page.goto(BASE+'/?quality=standard&w22build='+Date.now(),{waitUntil:'domcontentloaded'})
    for(let i=0;i<1800;i++){ if(await page.evaluate(()=>!!window.__openworld?.state().ready)) break; await page.waitForTimeout(100) }
    await page.evaluate(()=>window.__openworld.startForTest()); await page.waitForTimeout(300)
    await page.evaluate(async (id)=>{ await window.__openworld.enterStation(id); await new Promise(r=>setTimeout(r,400)); window.__openworld.tour.exit(); await new Promise(r=>setTimeout(r,200)) }, id)
    // W44: site streaming no longer guarantees the landing chunk is covered right after enterStation/exit ->
    // ensureCoverage(state.s) before scanning, otherwise every raycast is null (no walkable cell near anchor).
    await page.evaluate(async ()=>{ const a=window.__openworldApp; await a.zone.ensureCoverage?.(a.state().s); await new Promise(r=>setTimeout(r,600)) })
    const st=await page.evaluate(()=>window.__openworld.state())
    const built=await page.evaluate(async ()=>{
      const app=window.__openworldApp, pe=app.scene.getPhysicsEngine()
      const V=(x,y,z)=>app.player.feet.clone().set(x,y,z)
      const q={membership:0x800,collideWith:0x000f,shouldHitTriggers:false}
      const st=app.state(); const sx=st.x, sy=st.y, sz=st.z
      const HALF=20, STEP=0.5, nx=Math.round(2*HALF/STEP)+1, nz=nx, NC=nx*nz, X0=sx-HALF, Z0=sz-HALF
      const idx=(ix,iz)=>iz*nx+ix
      const walk=new Uint8Array(NC), fy=new Float32Array(NC).fill(NaN)
      const dirs=[]; for(let k=0;k<8;k++){const a=k*Math.PI/4; dirs.push([Math.sin(a),Math.cos(a)])}
      for(let iz=0;iz<nz;iz++) for(let ix=0;ix<nx;ix++){
        const x=X0+ix*STEP, z=Z0+iz*STEP
        const r=pe.raycast(V(x,sy+1.4,z),V(x,sy-3.2,z),q); if(!r.hasHit) continue
        const y=r.hitPointWorld.y
        if(y<sy-3.2||y>sy+1.4) continue
        let ok=true
        outer: for(const hy of [0.3,0.75,1.2]) for(const [dx,dz] of dirs){ const rr=pe.raycast(V(x,y+hy,z),V(x+dx*0.7,y+hy,z+dz*0.7),q); if(rr.hasHit&&rr.hitDistance<0.7){ok=false;break outer} }
        if(ok){ walk[idx(ix,iz)]=1; fy[idx(ix,iz)]=y }
      }
      const toCell=(x,z)=>[Math.round((x-X0)/STEP),Math.round((z-Z0)/STEP)]
      const [six,siz]=toCell(sx,sz); let si=-1
      for(let rad=0; rad<=30 && si<0; rad++) for(let dx=-rad; dx<=rad && si<0; dx++) for(let dz=-rad; dz<=rad && si<0; dz++){
        const ix=six+dx, iz=siz+dz; if(ix<0||iz<0||ix>=nx||iz>=nz) continue
        if(walk[idx(ix,iz)]) si=idx(ix,iz)
      }
      if(si<0) return {error:'no walkable cell near anchor'}
      const prev=new Int32Array(NC).fill(-2), queue=new Int32Array(NC); let h=0,t=0; queue[t++]=si; prev[si]=-1
      const dist=new Int32Array(NC).fill(-1); dist[si]=0
      while(h<t){
        const c=queue[h++]; const cx=c%nx, cz=(c/nx)|0
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const x1=cx+dx, z1=cz+dz; if(x1<0||z1<0||x1>=nx||z1>=nz) continue
          const n=idx(x1,z1); if(prev[n]!==-2||!walk[n]) continue
          const dy=fy[n]-fy[c]
          if(dy>0.25||dy<-1.45) continue
          // guard-aware probe from c toward n (same as edgeProbeAhead 0.46m ahead, feet+0.45 -> feet-1.65, landmark step 1.5)
          const gx=fy[c]+0.45, gy=fy[c]-1.65
          const rr=pe.raycast(V(X0+cx*STEP+dx*0.46, gx, Z0+cz*STEP+dz*0.46), V(X0+cx*STEP+dx*0.46, gy, Z0+cz*STEP+dz*0.46), q)
          if(!rr.hasHit || rr.hitPointWorld.y < fy[c]-1.45) continue
          prev[n]=c; dist[n]=dist[c]+1; queue[t++]=n
        }
      }
      let reachable=0; for(let i=0;i<NC;i++) if(prev[i]!==-2) reachable++
      function openness(ix,iz){ let n=0; for(let dx=-3;dx<=3;dx++) for(let dz=-3;dz<=3;dz++){const x1=ix+dx,z1=iz+dz; if(x1>=0&&z1>=0&&x1<nx&&z1<nz&&walk[idx(x1,z1)]) n++} return n }
      let best=-1, bestScore=-1
      for(let i=0;i<NC;i++){ if(prev[i]===-2) continue; const ix=i%nx, iz=(i/nx)|0; const op=openness(ix,iz); const sc=dist[i]+0.3*op; if(sc>bestScore){bestScore=sc;best=i} }
      const path=[]; for(let c=best;c>=0;c=prev[c]) path.push([+(X0+(c%nx)*STEP).toFixed(2), +(Z0+((c/nx)|0)*STEP).toFixed(2)]); path.reverse()
      const cx=X0+(best%nx)*STEP, cz=Z0+((best/nx)|0)*STEP
      if(path.length<2) path.push([+cx.toFixed(2),+cz.toFixed(2)])
      // walk it exactly like the e2e (brisk, fixedTick, wp tol .28, stall .003) before returning
      window.__openworld.setSpeedTier('brisk')
      let wi=0,ticks=0,grounded=0,stall=0,maxStall=0,lastD=null; const fall0=st.fallRespawns
      for(let i=0;i<6000&&wi<path.length;i++){
        const f=app.player.feet
        if(wi<path.length-1 && Math.hypot(path[wi][0]-f.x,path[wi][1]-f.z)<0.28) wi++
        const tg=path[Math.min(wi,path.length-1)]; const yaw=Math.atan2(tg[0]-f.x,tg[1]-f.z)
        app.fixedTick({forward:1,strafe:0,run:false,jump:false}, yaw, -0.02); ticks++
        const st2=app.state(); if(st2.grounded) grounded++
        const d=Math.hypot(tg[0]-f.x,tg[1]-f.z)
        if(lastD!=null && lastD-d<0.003) stall++; else stall=0
        lastD=d; maxStall=Math.max(maxStall,stall)
        if(st2.fallRespawns>fall0) break
        if(stall>140) break
        if(wi>=path.length-1 && d<0.4){ wi=path.length; break }
      }
      const end=app.state(); const reached=Math.hypot(cx-end.x,cz-end.z)<=0.9
      let usePath=path, ucx=cx, ucz=cz, truncated=false
      if(!reached){
        // W22 fallback ("缩小目标"): walk stalled approaching wp[wi]; cut the route to the last PASSED
        // waypoint (indices 0..wi-1) and use it as the courtyard. Record truncated=true.
        const cut=Math.max(1, Math.min(wi, path.length))
        usePath=path.slice(0,cut); ucx=usePath[cut-1][0]; ucz=usePath[cut-1][1]; truncated=true
        // reset to end state (already there); continue to wall probe from the actual reached point
      }
      // live wall probe: teleport back to end spot, push 16 directions
      let wall=null
      for(let k=0;k<16&&!wall;k++){
        const yaw=k*Math.PI/8
        app.teleportAtPoint(end.x,end.z,end.y)
        for(let j=0;j<5;j++) app.fixedTick({forward:0,strafe:0,run:false,jump:false}, yaw, -0.02)
        const a=app.state(); const f0=a.fallRespawns
        for(let j=0;j<90;j++) app.fixedTick({forward:1,strafe:0,run:false,jump:false}, yaw, -0.02)
        const b=app.state(); const moved=Math.hypot(b.x-a.x,b.z-a.z)
        for(let j=0;j<40;j++) app.fixedTick({forward:1,strafe:0,run:false,jump:false}, yaw+Math.PI, -0.02)
        const c=app.state(); const back=Math.hypot(c.x-b.x,c.z-b.z)
        if(moved>=0.2 && moved<=4.0 && back>0.4 && c.fallRespawns===f0 && b.grounded) wall={yaw:+yaw.toFixed(4),dist:+moved.toFixed(2),source:'w22-live-push',backMoved:+back.toFixed(2)}
      }
      return {waypoints:usePath, courtyard:[+ucx.toFixed(2),+ucz.toFixed(2)], wall, truncated, walk:{ticks,wi,pathLen:path.length,reachable,openness:openness(best%nx,(best/nx)|0),groundRatio:+(grounded/Math.max(1,ticks)).toFixed(3),maxStall,fallDelta:end.fallRespawns-fall0}}
    })
    result[id]={s:+st.s.toFixed(4),anchor:[+st.x.toFixed(2),+st.y.toFixed(2),+st.z.toFixed(2)],...built}
    console.log(id.padEnd(13), built.error? ('ERR '+built.error+' '+JSON.stringify(built).slice(0,200)) : ('wp '+(built.waypoints.length)+' courtyard '+JSON.stringify(built.courtyard)+' wall '+(built.wall?JSON.stringify(built.wall):'null')+' walk '+JSON.stringify(built.walk)))
  } catch(e) { console.log(id,'EXC',String(e).slice(0,200)); result[id]={error:String(e).slice(0,300)} }
  await page.close()
}
await browser.close()
// merge: write new sites (replace old), keep meta
const out={schemaVersion:'w22-site25-entries-1', generatedAt:new Date().toISOString(), generator:'scripts/build-site25-entries-w22.mjs', note:'W22: real-app-physics per-station BFS from post-tour-exit state; guard-aware step rule; live-push wall probe', method:{gridStepM:0.5,clearanceM:0.7,clearanceDirs:8,floorStepUpM:0.25,floorStepDownM:1.45,guardProbe:true,source:'post-tour-exit state'}, sites:{...OLD.sites, ...result}}
fs.writeFileSync('world-src/panorama/site25-entries-w22.json', JSON.stringify(out,null,1)+'\n')
fs.mkdirSync('evidence/pano-w22', {recursive:true}); fs.writeFileSync('evidence/pano-w22/site25-entries-w22-build.json', JSON.stringify(out,null,1)+'\n')
console.log('wrote site25-entries-w22.json sites',Object.keys(result).length,'ok',Object.values(result).filter(x=>!x.error).length)