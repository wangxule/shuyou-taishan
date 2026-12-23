/**
 * Minimal GLB 2.0 read/write helpers for the 泰安老街 build (task-113, W4).
 * Vendored/trimmed from shuyou-taishan/scripts/v2/world-assets/glb.mjs (same project, original).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

export function readGlb(path) {
  const buf = readFileSync(path)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + path)
  const version = buf.readUInt32LE(4)
  const total = buf.readUInt32LE(8)
  if (version !== 2) throw new Error('unsupported GLB version ' + version + ': ' + path)
  let json = null
  let bin = Buffer.alloc(0)
  let off = 12
  while (off < total) {
    const len = buf.readUInt32LE(off)
    const type = buf.readUInt32LE(off + 4)
    const data = buf.subarray(off + 8, off + 8 + len)
    if (type === JSON_CHUNK) json = JSON.parse(data.toString('utf8'))
    else if (type === BIN_CHUNK) bin = Buffer.from(data)
    off += 8 + len
  }
  if (!json) throw new Error('GLB has no JSON chunk: ' + path)
  return { json, bin }
}

export function writeGlb(path, json, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const jsonLen = jsonBuf.length + jsonPad
  const binPad = (4 - (bin.length % 4)) % 4
  const binLen = bin.length + binPad
  const total = 12 + 8 + jsonLen + (binLen > 0 ? 8 + binLen : 0)
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0)
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonLen, 12)
  out.writeUInt32LE(JSON_CHUNK, 16)
  jsonBuf.copy(out, 20)
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20
  if (binLen > 0) {
    const b0 = 20 + jsonLen
    out.writeUInt32LE(binLen, b0)
    out.writeUInt32LE(BIN_CHUNK, b0 + 4)
    bin.copy(out, b0 + 8)
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, out)
  return out.length
}

export function readAccessorFloat(json, bin, index) {
  const acc = json.accessors[index]
  const bv = json.bufferViews[acc.bufferView]
  const off = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  const n = acc.count * ({ SCALAR: 1, VEC2: 2, VEC3: 3 }[acc.type] || 1)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = bin.readFloatLE(off + i * 4)
  return out
}