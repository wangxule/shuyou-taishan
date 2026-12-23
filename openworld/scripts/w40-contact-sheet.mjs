/** W40 (task-157) — compose the six hero screenshots into one labelled 2×3 contact sheet. */
import { readFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SHOTS = resolve(ROOT, 'evidence/pano-w40/shots')
const anchors = JSON.parse(readFileSync(resolve(ROOT, 'public/data/living/living-taishan.anchors.json'), 'utf8'))
const W = 680, H = 425, CAP = 38, GAP = 18, PAD = 24
const sheetW = PAD * 2 + W * 2 + GAP
const sheetH = PAD * 2 + (H + CAP) * 3 + GAP * 2
const hero = anchors.heroShots.slice().sort((a, b) => a.order - b.order)
const tiles = []
for (let i = 0; i < hero.length; i++) {
  const h = hero[i]
  const col = i % 2, row = Math.floor(i / 2)
  const x = PAD + col * (W + GAP), y = PAD + row * (H + CAP + GAP)
  const img = await sharp(resolve(SHOTS, h.id + '.png')).resize(W, H, { fit: 'cover' }).toBuffer()
  tiles.push({ input: img, left: x, top: y })
  const hh = String(h.time.hour).padStart(2, '0'), mm = String(h.time.minute).padStart(2, '0')
  const weatherLabel = { clear: '晴', cloud: '阴', fog: '雾', rain: '雨', afterrain: '雨后', snow: '雪' }[h.weather] || h.weather
  const label = String(h.order).padStart(2, '0') + '  ' + h.title + ' · ' + h.chapter + '  ·  ' + hh + ':' + mm + ' ' + weatherLabel
  const svg = Buffer.from('<svg width="' + W + '" height="' + CAP + '" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="100%" height="100%" fill="#0b141b"/>' +
    '<text x="4" y="26" font-size="19" font-weight="600" fill="#f3ead6" font-family="Microsoft YaHei, Noto Sans SC, sans-serif">' + label + '</text>' +
    '<text x="' + (W - 4) + '" y="26" font-size="13" text-anchor="end" fill="#c9a86a" font-family="ui-monospace, Consolas, monospace">W40 · 山事</text>' +
    '</svg>')
  tiles.push({ input: svg, left: x, top: y + H })
}
mkdirSync(SHOTS, { recursive: true })
const base = sharp({ create: { width: sheetW, height: sheetH, channels: 3, background: { r: 11, g: 20, b: 27 } } })
await base.composite(tiles).jpeg({ quality: 90 }).toFile(resolve(SHOTS, 'w40-hero-contact-sheet.jpg'))
console.log('[w40] contact sheet', sheetW + 'x' + sheetH, '-> evidence/pano-w40/shots/w40-hero-contact-sheet.jpg')
