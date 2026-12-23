/**
 * Pixel proof for the entry vista 3D route line (task-110).
 * Compares two e2e screenshots taken from the identical establishing camera:
 *   03-establishing-settled.png            (route line ON)
 *   05-establishing-route-line-off.png     (entryVistaRouteLine.setVisible(false))
 * Reports mean abs diff / changed pixel ratio / bbox of the changed region.
 *
 * Usage: node scripts/entry-vista-pixel-diff.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const S = resolve(ROOT, 'evidence/pano-entry-vista/shots')
const OUT = resolve(ROOT, 'evidence/pano-entry-vista/route-line-pixel-diff.json')

async function raw(name) {
  const { data, info } = await sharp(resolve(S, name)).raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}

const a = await raw('03-establishing-settled.png')
const b = await raw('05-establishing-route-line-off.png')
if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) throw new Error('screenshot size mismatch')
const n = a.width * a.height
let sum = 0, changed = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
for (let i = 0; i < n; i++) {
  const o = i * a.channels
  const dr = Math.abs(a.data[o] - b.data[o]), dg = Math.abs(a.data[o + 1] - b.data[o + 1]), db = Math.abs(a.data[o + 2] - b.data[o + 2])
  sum += (dr + dg + db) / 3
  const m = Math.max(dr, dg, db)
  if (m > 12) {
    changed++
    const x = i % a.width, y = Math.floor(i / a.width)
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
  }
}
const report = {
  schemaVersion: 'entry-vista-pixel-diff-1',
  generatedAt: new Date().toISOString(),
  method: 'sharp raw RGB diff; changed = max(|dR|,|dG|,|dB|) > 12 (0..255)',
  inputs: { on: 'evidence/pano-entry-vista/shots/03-establishing-settled.png', off: 'evidence/pano-entry-vista/shots/05-establishing-route-line-off.png' },
  width: a.width, height: a.height,
  meanAbsDiff: +(sum / n).toFixed(3),
  changedPixels: changed,
  changedRatio: +(changed / n).toFixed(4),
  changedBBox: changed ? [x0, y0, x1, y1] : null,
  verdict: changed / n > 0.002 ? 'PASS: 3D route line changes the rendered establishing frame' : 'FAIL: route line change too small',
}
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
