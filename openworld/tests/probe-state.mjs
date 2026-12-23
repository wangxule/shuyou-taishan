import { writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const STREAMER_QS = process.env.STREAMER === 'v2' ? '&streamer=v2' : ''
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }); const page = await ctx.newPage()
await page.goto(`${BASE}/?zone=street&quality=standard${STREAMER_QS}`, { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__openworld?.state().ready)) break; await page.waitForTimeout(150) }
const s = {}; const snap = async (label) => { s[label] = await page.evaluate(() => { const w = window.__openworld.state(); return { screen: w.screen, context: w.inputContext, started: w.started, locked: w.locked, s: w.s, fall: w.fallRespawns } }) }
await snap('title'); await page.click('#start-btn'); await page.waitForTimeout(400); await snap('locked')
await page.evaluate(() => document.exitPointerLock()); await page.waitForTimeout(300); await snap('unlocked')
// task-66: pointer-lock loss opens the pause menu; resume goes through its button.
await page.click('#pause-resume-btn'); await page.waitForTimeout(400); await snap('resumed')
await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW'); await snap('walked')
const saved = await page.evaluate(() => localStorage.getItem('shuyou-ts.save.v1'));
console.log(JSON.stringify({ states: s, savePresent: !!saved, savedSample: saved?.slice(0, 280) }, null, 2))
await writeFile(resolve(ROOT, 'test-results', 'a-state-probe.json'), JSON.stringify({ states: s, savePresent: !!saved }, null, 2) + '\n')
await browser.close()
