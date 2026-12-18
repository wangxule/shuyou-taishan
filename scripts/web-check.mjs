#!/usr/bin/env node
/**
 * Run the vendored open-3d-skills `site-check` against the production build.
 * It serves dist/ with the vendored Range-capable server and checks 3D pages
 * (home / route / two route deep links) plus the subpages.
 *
 * Prerequisites: `npm run build`; Python 3.9+ with playwright + pillow;
 * `python -m playwright install chromium webkit`.
 * Usage: npm run check:web [-- --quick] [-- --out <dir>] [-- --port 4177]
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const option = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null }
const quick = argv.includes('--quick')
const port = Number(option('--port') || process.env.WEB_CHECK_PORT || 4177)
const outDir = path.resolve(option('--out') || path.join(root, '.tmp', 'site-check', 'latest'))
const widths = quick ? '1440' : (process.env.WEB_CHECK_WIDTHS || '1440,768,390')
const browsers = quick ? 'chromium' : (process.env.WEB_CHECK_BROWSERS || 'both')
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const dist = path.join(root, 'dist')
const checkPy = path.join(root, '.agents', 'skills', 'site-check', 'scripts', 'check.py')
const servePy = path.join(root, '.agents', 'skills', 'site-check', 'scripts', 'serve.py')

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.')
  process.exit(1)
}
const prereq = spawnSync(python, ['-c', 'import playwright, PIL'], { encoding: 'utf8' })
if (prereq.status !== 0) {
  console.error(`Python playwright/Pillow is unavailable (${python}). Install: python -m pip install playwright pillow && python -m playwright install chromium webkit`)
  process.exit(1)
}

function findChromiumExecutable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright') : null,
    process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright') : path.join(os.homedir(), '.cache', 'ms-playwright'),
  ].filter(Boolean)
  for (const rootDir of roots) {
    if (!existsSync(rootDir)) continue
    const dirs = readdirSync(rootDir).filter((name) => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    for (const dir of dirs) {
      for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const candidate = path.join(rootDir, dir, ...rel.split('/'))
        if (existsSync(candidate)) return candidate
      }
    }
  }
  return null
}
const chromiumPath = findChromiumExecutable()
if (chromiumPath) console.log(`[check:web] Chromium via CHROME_PATH=${chromiumPath}`)
const checkEnv = { ...process.env, ...(chromiumPath ? { CHROME_PATH: chromiumPath } : {}) }

const baseUrl = `http://127.0.0.1:${port}/`
const server = spawn(python, [servePy, dist, '--port', String(port)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
let serverErr = ''
server.stderr.on('data', (chunk) => { serverErr += chunk })
process.on('exit', () => { try { server.kill() } catch { /* already gone */ } })
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    if (server.exitCode !== null) throw new Error(`site-check server exited early: ${serverErr.trim()}`)
    try { if ((await fetch(baseUrl)).ok) return } catch { /* not ready yet */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('site-check server did not answer within 15s. Is the port busy? Try --port 4178.')
}

function runCheck(name, query) {
  const out = path.join(outDir, name)
  const args = [checkPy, baseUrl, '--out', out, '--widths', widths, '--browser', browsers, '--wait', '1.0']
  if (name === '3d') args.push('--ready', 'window.__ready === true')
  args.push('--query', ...query)
  console.log(`\n== site-check: ${name} -> ${out} ==`)
  const result = spawnSync(python, args, { cwd: root, stdio: 'inherit', env: checkEnv })
  const reportPath = path.join(out, 'report.json')
  if (existsSync(reportPath)) {
    const rows = JSON.parse(readFileSync(reportPath, 'utf8'))
    const bad = rows.filter((row) => row.errors.length || row.blank_canvases || row.overflow).length
    console.log(`${name}: ${rows.length} shots, ${bad} with problems; report ${reportPath}`)
  }
  return result.status ?? 1
}

try {
  await waitForServer()
  let failed = 0
  if (quick) {
    failed += runCheck('3d', ['', '#/route'])
  } else {
    failed += runCheck('3d', ['', '#/route', '#/route?stop=nantianmen', '#/route?stop=yuhuangding'])
    failed += runCheck('other', ['#/atlas', '#/media', '#/making'])
  }
  process.exitCode = failed ? 1 : 0
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally {
  server.kill()
}
