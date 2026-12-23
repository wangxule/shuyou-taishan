/**
 * 泰安老街 (岱庙—岱宗坊) sign atlas generator (task-113, W4; adapted from scripts/v3/street-sign-atlas.mjs).
 * Rasterizes 16 Tai'an shop signs / vertical banners into a 1024x1024 PNG
 * (4x4 grid): cells 0-7 horizontal shop plaques, cells 8-15 vertical banners.
 * Uses the dev environment's Playwright Chromium; the checked-in PNG makes
 * build-city-street.mjs independent of Playwright.
 * Labels: 通天街老字号 / 泰山煎饼 / 泰山女儿茶 / 东岳香烛 / 岱宗客栈 / 朱砂记 /
 * 泰山石敢当 / 岱宗好物 + 女儿茶 / 煎饼 / 香烛 / 客栈 / 山货 / 平安符 / 桃木 / 老味道.
 *
 *   node scripts/city-street-sign-atlas.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'data', 'city-street', 'textures', 'signs-atlas.png')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const H_SIGNS = ['通天街老字号', '泰山煎饼', '泰山女儿茶', '东岳香烛', '岱宗客栈', '朱砂记', '泰山石敢当', '岱宗好物']
const V_SIGNS = ['女儿茶', '煎饼', '香烛', '客栈', '山货', '平安符', '桃木', '老味道']
const V_BG = ['#7d2a20', '#233f53', '#7a5718', '#31513a', '#5c2d26', '#6b1f1f', '#4a3520', '#2e4d50']

const draw = [
  "const H = " + JSON.stringify(H_SIGNS) + ", V = " + JSON.stringify(V_SIGNS) + ", VB = " + JSON.stringify(V_BG) + ";",
  "const c = document.getElementById('c'), g = c.getContext('2d');",
  "const FONT = '\"KaiTi\",\"STKaiti\",\"FangSong\",\"SimSun\",serif';",
  "function grain(x, y, w, h, n, alpha) {",
  "  for (let i = 0; i < n; i++) {",
  "    g.strokeStyle = 'rgba(' + (i % 2 ? '255,225,180' : '0,0,0') + ',' + alpha + ')';",
  "    g.lineWidth = 0.6 + Math.random() * 1.2;",
  "    const yy = y + Math.random() * h;",
  "    g.beginPath(); g.moveTo(x + Math.random() * 20, yy); g.bezierCurveTo(x + w * 0.3, yy + (Math.random() - 0.5) * 7, x + w * 0.7, yy + (Math.random() - 0.5) * 7, x + w - Math.random() * 20, yy); g.stroke();",
  "  }",
  "}",
  "function fit(text, maxW, start, weight) {",
  "  let size = start;",
  "  do { g.font = weight + ' ' + size + 'px ' + FONT; if (g.measureText(text).width <= maxW) break; size -= 2; } while (size > 16);",
  "  return size;",
  "}",
  "function seal(x, y, s, ch) {",
  "  g.fillStyle = '#a5261c'; g.fillRect(x, y, s, s);",
  "  g.strokeStyle = '#e8c98a'; g.lineWidth = 2; g.strokeRect(x + 3, y + 3, s - 6, s - 6);",
  "  g.fillStyle = '#f3dfb4'; g.textAlign = 'center'; g.textBaseline = 'middle';",
  "  g.font = 'bold ' + Math.round(s * 0.66) + 'px ' + FONT; g.fillText(ch, x + s / 2, y + s / 2 + 2);",
  "}",
  "for (let i = 0; i < 16; i++) {",
  "  const cx = (i % 4) * 256, cy = Math.floor(i / 4) * 256;",
  "  g.save(); g.beginPath(); g.rect(cx, cy, 256, 256); g.clip();",
  "  if (i < 8) {",
  "    const bg = g.createLinearGradient(cx, cy, cx, cy + 256);",
  "    bg.addColorStop(0, '#4b2a1b'); bg.addColorStop(0.5, '#382016'); bg.addColorStop(1, '#2a1710');",
  "    g.fillStyle = bg; g.fillRect(cx, cy, 256, 256);",
  "    grain(cx + 4, cy + 4, 248, 248, 46, 0.10);",
  "    g.strokeStyle = '#c9a05a'; g.lineWidth = 7; g.strokeRect(cx + 9, cy + 9, 238, 238);",
  "    g.strokeStyle = '#7c5a2a'; g.lineWidth = 2; g.strokeRect(cx + 19, cy + 19, 218, 218);",
  "    const text = H[i];",
  "    g.fillStyle = '#f0d08a'; g.textAlign = 'center'; g.textBaseline = 'middle';",
  "    fit(text, 204, 54, 'bold');",
  "    g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 4; g.shadowOffsetY = 2;",
  "    g.fillText(text, cx + 128, cy + 131);",
  "    g.shadowColor = 'transparent';",
  "    seal(cx + 206, cy + 194, 30, '泰');",
  "  } else {",
  "    const k = i - 8;",
  "    g.fillStyle = VB[k]; g.fillRect(cx, cy, 256, 256);",
  "    const grad = g.createLinearGradient(cx, cy, cx + 256, cy);",
  "    grad.addColorStop(0, 'rgba(0,0,0,.25)'); grad.addColorStop(0.22, 'rgba(255,255,255,.06)'); grad.addColorStop(0.5, 'rgba(255,255,255,.13)'); grad.addColorStop(0.8, 'rgba(0,0,0,.18)'); grad.addColorStop(1, 'rgba(0,0,0,.3)');",
  "    g.fillStyle = grad; g.fillRect(cx, cy, 256, 256);",
  "    g.strokeStyle = '#e8cf94'; g.lineWidth = 5; g.strokeRect(cx + 12, cy + 12, 232, 232);",
  "    g.strokeStyle = 'rgba(232,207,148,.55)'; g.lineWidth = 2; g.setLineDash([6, 7]); g.strokeRect(cx + 23, cy + 23, 210, 210); g.setLineDash([]);",
  "    const text = V[k];",
  "    g.fillStyle = '#f7e6bd'; g.textAlign = 'center'; g.textBaseline = 'middle';",
  "    const chars = Array.from(text);",
  "    const step = Math.min(58, 196 / chars.length);",
  "    const size = fit(chars[0], 150, 58, 'bold');",
  "    g.font = 'bold ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';",
  "    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 3; g.shadowOffsetY = 2;",
  "    for (let n = 0; n < chars.length; n++) { g.fillStyle = '#f7e6bd'; g.fillText(chars[n], cx + 128, cy + 128 + (n - (chars.length - 1) / 2) * step); }",
  "    g.shadowColor = 'transparent';",
  "    g.strokeStyle = '#d7b46c'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + 128, cy + 8); g.lineTo(cx + 128, cy + 26); g.stroke();",
  "    g.fillStyle = '#d7b46c'; g.fillRect(cx + 108, cy + 24, 40, 6);",
  "  }",
  "  g.restore();",
  "}",
  "window.__atlasReady = true;",
].join('\n')

const html = ['<!doctype html><meta charset="utf-8"><canvas id="c" width="1024" height="1024"></canvas>', '<script>', draw, '</' + 'script>'].join('\n')
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1100, height: 1100 }, deviceScaleFactor: 1 })
await page.setContent(html, { waitUntil: 'load' })
await page.evaluate(() => document.fonts.ready)
const dataUrl = await page.evaluate(() => document.getElementById('c').toDataURL('image/png'))
await browser.close()
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, Buffer.from(dataUrl.split(',')[1], 'base64'))
console.log('WROTE', OUT)