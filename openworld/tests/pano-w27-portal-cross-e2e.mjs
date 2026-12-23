
/**
 * W27 (task-144) portal crossing e2e.
 * Named gate/arch/cave stations: walk the guide centreline through the station anchor from
 * 8 m before -> 8 m after (forward) and back (reverse) with real fixedTick autopilot.
 * PASS = crosses within maxTicks, 0 fallRespawns, and no hard stall (maxStall < 60 ticks).
 * Writes evidence/pano-w27/portal-cross-e2e.json.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence/pano-w27/portal-cross-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const ids = process.env.W27_IDS ? process.env.W27_IDS.split(',') : ['daizongfang', 'hongmengong', 'wanxianlou', 'hutian', 'zhongtianmen', 'chaoyangdong', 'shengxianfang', 'nantianmen', 'bixiaci', 'yuhuangding']
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
try { await page.routeWebSocket('**', ws => ws.close()) } catch {}
const checks = []; const samples = []
const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + String(detail).slice(0, 200)) }
async function fresh() {
  await page.goto(BASE + '/?quality=standard&w27portal=' + Date.now(), { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) break; await page.waitForTimeout(100) }
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(300)
}
for (const id of ids) {
  const a = world.attractions.find(x => x.stationId === id)
  await fresh()
  for (const dir of [1, -1]) {
    const startS = dir === 1 ? a.s - 8 : a.s + 8
    const goalS = dir === 1 ? a.s + 8 : a.s - 8
    const startLat = 0
    const r = await page.evaluate(async ({ startS, goalS, dir, startLat }) => {
      const app = window.__openworldApp; const g = app.zone.guide
      window.__openworld.setSpeedTier('brisk')
      window.__openworld.teleportAtS(Math.max(g.sMin, Math.min(g.sMax, startS)), startLat)
      await app.zone.ensureCoverage?.(startS); await new Promise(x => setTimeout(x, 1200))  // W29: 300ms was not enough for far teleports (shengxianfang F stalled at stair lip 8382.26); 1200ms passes
      let last = app.state().s; let progress = last; let ticks = 0, stall = 0, maxStall = 0, lastS = last, fall0 = app.state().fallRespawns
      for (let i = 0; i < 1200; i++) {
        const f = app.player.feet
        // W29: state.s (app.lastS) uses a hint window [lastS-0.5, lastS+2]; W23 stair plateaus >0.5 m make reverse
        // fixedTick state.s stick (not blocked: x/z keep moving). Track progress with the same -2 m hint window the
        // app.simulate(direction=-1) uses, and test reached on this guide projection instead.
        const near = g.nearest(f.x, f.z, dir === 1 ? last : last - 2); last = near.s; progress = near.s
        // W29: use the same lookAhead=4 + scaled centring as app.simulate (default) — 1.5 m lookahead stalled at shengxianfang 8382.3
        const lookAhead = 4; const steerScale = lookAhead / 1.5
        const ahead = g.atS(Math.max(0, Math.min(g.sMax, near.s + lookAhead * dir)))
        const ty = Math.atan2(ahead.x - f.x, ahead.z - f.z)
        const sc = Math.max(-0.32 * steerScale, Math.min(0.32 * steerScale, near.lateral * 0.24 * steerScale * dir))
        app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, ty + sc, -0.02); ticks++
        const st = app.state(); if (st.fallRespawns > fall0) break
        if (Math.abs(progress - lastS) < 0.003) stall++; else stall = 0
        maxStall = Math.max(maxStall, stall); lastS = progress
        if (dir === 1 ? progress >= goalS : progress <= goalS) break
      }
      const st = app.state()
      return { ticks, endS: +progress.toFixed(1), stateS: +st.s.toFixed(1), fall: st.fallRespawns - fall0, maxStall, grounded: st.grounded, reached: dir === 1 ? progress >= goalS : progress <= goalS }
    }, { startS, goalS, dir, startLat })
    samples.push({ id, dir, ...r })
    check('portal.' + id + '.' + (dir === 1 ? 'F' : 'R'), r.reached && r.fall === 0 && r.maxStall < 60, JSON.stringify(r))
  }
}
const passed = checks.filter(c => c.ok).length
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify({ schemaVersion: 'pano-w27-portal-cross-e2e-1', generatedAt: new Date().toISOString(), base: BASE, stations: ids, passed, failed: checks.length - passed, checks, samples }, null, 2) + '\n')
console.log('\nW27-PORTAL-CROSS: ' + (passed === checks.length ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length)
await browser.close()
