import { writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4181'
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto(`${BASE}/?zone=street&quality=standard`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => !document.getElementById('start-layer')?.classList.contains('is-hidden'), null, { timeout: 60000 }).catch(() => {})
await page.waitForTimeout(500)
const before = await page.locator('#hud-s').innerText().catch(() => '')
const apiPresent = await page.evaluate(() => typeof window.__openworld !== 'undefined')
const windowKeys = await page.evaluate(() => Object.keys(window).filter(k => k.includes('openworld') || k.includes('hike') || k.startsWith('__')))
await page.click('#start-btn')
await page.waitForTimeout(700)
const locked = await page.evaluate(() => document.pointerLockElement?.id ?? null)
await page.keyboard.down('KeyW'); await page.waitForTimeout(800); await page.keyboard.up('KeyW'); await page.waitForTimeout(200)
const after = await page.locator('#hud-s').innerText().catch(() => '')
const result = { url: BASE, apiPresent, windowKeys, before, after, locked, errors }
console.log(JSON.stringify(result, null, 2))
await writeFile(resolve(ROOT, 'test-results', 'a-prod-surface.json'), JSON.stringify(result, null, 2) + '\n')
await browser.close()
