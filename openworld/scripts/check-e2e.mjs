/** One-command local regression: reuses a running dev server, or starts an e2e preview.
 * Usage: node scripts/check-e2e.mjs [--full]
 * Includes the B6 full-route camera-collision e2e, the B4 NPC runtime e2e and the full
 * C vertical-slice e2e after the smoke + probe-state checks. It does not touch Git. */
import { spawn, spawnSync } from 'node:child_process'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.CHECK_PORT || 4190)
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
async function reachable(base) { try { return (await fetch(base + '/')).ok } catch { return false } }
let base = process.env.OPENWORLD_URL || null
let server = null
if (!base) {
  const existing = 'http://127.0.0.1:4180'
  if (await reachable(existing)) base = existing
  else {
    const build = spawnSync(process.execPath, [viteBin, 'build', '--mode', 'e2e'], { cwd: root, stdio: 'inherit', env: { ...process.env } })
    if (build.status !== 0) { console.error('build:e2e failed'); process.exit(1) }
    server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env } })
    base = `http://127.0.0.1:${port}`
    let ok = false; for (let i = 0; i < 80; i++) { if (await reachable(base)) { ok = true; break } await new Promise((r) => setTimeout(r, 250)) }
    if (!ok) { console.error('preview server did not start'); server.kill(); process.exit(1) }
  }
}
let code = 0
try {
  if (!(await reachable(base))) throw new Error('server not reachable: ' + base)
  const env = { ...process.env, OPENWORLD_URL: base, RESULT_LABEL: process.env.RESULT_LABEL || 'a-check' }
  const smoke = spawnSync(process.execPath, ['tests/smoke.mjs'], { cwd: root, stdio: 'inherit', env }); if (smoke.status !== 0) code = 1
  if (code === 0) { const probe = spawnSync(process.execPath, ['tests/probe-state.mjs'], { cwd: root, stdio: 'inherit', env }); if (probe.status !== 0) code = 1 }
  // B6: full-route camera-collision e2e (real app + CameraRig + Havok spring arm, 24 same-track samples).
  if (code === 0) { const cam = spawnSync(process.execPath, ['tests/b6-camera-e2e.mjs'], { cwd: root, stdio: 'inherit', env }); if (cam.status !== 0) code = 1 }
  // B4 task-60: app-driven NpcWalker on a NavWorld path crosses street cells on the fixed tick.
  if (code === 0) { const npc = spawnSync(process.execPath, ['tests/b4-npc-e2e.mjs'], { cwd: root, stdio: 'inherit', env }); if (npc.status !== 0) code = 1 }
  // C stage: full C vertical-slice e2e (gameplay, dialogue, quests, shop, time-weather, photo, settings, save-reload, NPC schedule).
  if (code === 0) { const cslice = spawnSync(process.execPath, ['tests/c-slice-e2e.mjs'], { cwd: root, stdio: 'inherit', env }); if (cslice.status !== 0) code = 1 }
  if (code === 0 && process.argv.includes('--full')) for (const script of ['tests/cross-browser.mjs', 'tests/throttle-cpu.mjs']) { const r = spawnSync(process.execPath, [script], { cwd: root, stdio: 'inherit', env }); if (r.status !== 0) code = 1 }
} catch (e) { console.error(String(e)); code = 1 } finally { if (server) { server.kill(); await new Promise((r) => setTimeout(r, 500)) } }
console.log(code === 0 ? 'CHECK-E2E: PASS' : 'CHECK-E2E: FAIL')
process.exit(code)
