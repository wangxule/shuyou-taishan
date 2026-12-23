/** F PWA icon rasterizer (task-85): renders public/icons/icon.svg → PNG sizes via local Chrome. */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ICONS = join(ROOT, 'public', 'icons')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(ICONS, { recursive: true })
const browser = await chromium.launch({ executablePath: EXE, headless: true })
try {
  for (const job of [
    { svg: 'icon.svg', png: 'icon-192.png', size: 192, round: true },
    { svg: 'icon.svg', png: 'icon-512.png', size: 512, round: true },
    { svg: 'icon-maskable.svg', png: 'icon-512-maskable.png', size: 512, round: false },
    { svg: 'icon.svg', png: 'apple-touch-icon.png', size: 180, round: false, bg: '#0b1b22' },
  ]) {
    const page = await browser.newPage({ viewport: { width: job.size, height: job.size }, deviceScaleFactor: 1 })
    const svg = readFileSync(join(ICONS, job.svg), 'utf8')
    const html = '<!doctype html><html><head><style>html,body{margin:0;background:' + (job.bg || 'transparent') + '}svg{display:block;width:' + job.size + 'px;height:' + job.size + 'px}</style></head><body>' + svg + '</body></html>'
    await page.setContent(html, { waitUntil: 'load' })
    await page.screenshot({ path: join(ICONS, job.png), omitBackground: !job.bg, type: 'png' })
    await page.close()
    console.log('wrote', job.png, job.size + 'x' + job.size)
  }
} finally {
  await browser.close()
}
