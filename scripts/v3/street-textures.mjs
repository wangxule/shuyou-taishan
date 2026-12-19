/**
 * M11-C1 street procedural texture synthesis (zero-dependency, pure Node).
 * Generates seamless-ish PNG albedo maps for paving / timber / plaster / roof tile / lattice paper.
 * The Chinese sign atlas is rasterized separately by street-sign-atlas.mjs (Playwright, dev-time).
 */
import zlib from 'node:zlib'

const CRC = new Uint32Array(256)
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0 }
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0)
  return Buffer.concat([len, td, crc])
}
export function encodePng(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4) }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0
  h = (h ^ (h >>> 13)) * 1274126177 | 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0 }
function make(w, h, fn) {
  const b = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y)
    const i = (y * w + x) * 4
    b[i] = clamp(c[0]); b[i + 1] = clamp(c[1]); b[i + 2] = clamp(c[2]); b[i + 3] = c.length > 3 ? clamp(c[3]) : 255
  }
  return encodePng(w, h, b)
}

/** @returns {Record<string, Buffer>} key -> PNG bytes */
export function buildProceduralTextures() {
  const out = {}

  // 1) stone paving: 4 x 8 running-bond slabs over 3m x 3m, worn joints + moss.
  out['paving.png'] = make(512, 512, (x, y) => {
    const row = Math.floor(y / 64), off = (row % 2) * 64
    const fx = (x + off) % 128, fy = y % 64
    const tx = Math.floor((x + off) / 128), ty = row
    const seed = 11 + tx * 7 + ty * 13
    let base = 166 + (hash2(tx, ty, 3) - 0.5) * 30
    const n = (hash2(x, y, 5) - 0.5) * 14 + (hash2(x >> 2, y >> 2, 9) - 0.5) * 10
    const joint = fx < 3 || fy < 3 ? 1 : 0
    let v = joint ? 80 + n * 0.6 : base + n
    // moss near joints
    const moss = (fx < 9 || fy < 9) ? hash2(x >> 3, y >> 3, 21) * 14 : 0
    let r = v + moss * 0.15, g = v + 3 + moss * 0.6, b = v - 8 - moss * 0.2
    if (hash2(x, y, seed) > 0.985) { r -= 30; g -= 30; b -= 30 }
    return [r, g, b]
  })

  // 2) timber: vertical planks with grain, ~1.4m tile.
  out['wood.png'] = make(256, 256, (x, y) => {
    const pw = 42.6667, pi = Math.floor(x / pw), fx = x - pi * pw
    const tint = 0.86 + hash2(pi, 3, 17) * 0.22
    const grain = Math.sin(x * 0.55 + Math.sin(y * 0.045 + pi) * 2.2 + pi * 3.1) * 9
      + Math.sin(x * 1.7 + y * 0.03) * 3
      + (hash2(x, y, 31) - 0.5) * 12
    const seam = fx < 2.5 || fx > pw - 2.5 ? -28 : 0
    const knot = hash2(Math.floor(x / 9), Math.floor(y / 13), 41) > 0.992 ? -18 : 0
    const v = 104 * tint + grain * 0.55 + seam + knot
    return [v * 1.0, v * 0.70, v * 0.47]
  })

  // 3) lime plaster: warm ivory, trowel blotches.
  out['plaster.png'] = make(256, 256, (x, y) => {
    const blotch = (hash2(x >> 5, y >> 5, 7) - 0.5) * 22 + (hash2(x >> 3, y >> 3, 23) - 0.5) * 8
    const n = (hash2(x, y, 37) - 0.5) * 7
    const v = 226 + blotch * 0.6 + n
    return [v, v - 8, v - 23]
  })

  // 4) grey-blue roof tiles: tube columns + course lap lines, ~1m tile.
  out['rooftile.png'] = make(256, 256, (x, y) => {
    const colW = 32, col = Math.floor(x / colW), fx = (x % colW) / colW
    const dx = fx * 2 - 1
    const tube = 0.50 + 0.62 * Math.sqrt(Math.max(0, 1 - dx * dx * 0.96))
    const course = (y % 32) / 32
    const lap = course < 0.12 ? 0.72 : course > 0.94 ? 0.86 : 1.0
    const n = (hash2(x, y, 43) - 0.5) * 14 + (hash2(col, Math.floor(y / 32), 29) - 0.5) * 12
    const v = (96 * tube * lap + n) * 1.02
    return [v * 0.90, v * 0.98, v * 1.08]
  })

  // 5) lattice window: warm back-lit paper behind timber mullions.
  out['window.png'] = make(256, 256, (x, y) => {
    const bx = x < 14 || x > 241 || (x > 80 && x < 96) || (x > 168 && x < 184)
    const by = y < 14 || y > 241 || (y > 60 && y < 74) || (y > 126 && y < 140) || (y > 192 && y < 206)
    const bar = bx || by
    if (bar) {
      const w = 58 + (hash2(x, y, 51) - 0.5) * 16
      return [w * 1.15, w * 0.72, w * 0.45]
    }
    const cx = (x - 128) / 128, cy = (y - 128) / 128
    const glow = 1 - 0.22 * (cx * cx + cy * cy)
    const n = (hash2(x >> 2, y >> 2, 55) - 0.5) * 10
    return [246 * glow + n, 208 * glow + n, 132 * glow + n]
  })

  return out
}
