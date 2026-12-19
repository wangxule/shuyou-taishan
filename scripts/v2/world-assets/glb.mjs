/**
 * Zero-dependency GLB subset + world-bake utilities for M8 world assets.
 *
 * - parse/write GLB 2.0 containers
 * - read accessors without external packages
 * - rebuild a GLB containing only selected top-level nodes, with all textures
 *   and materials they reference, and with the placement transform baked into
 *   POSITION / NORMAL / TANGENT so the result is in world coordinates.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

const COMP = {
  5120: { bytes: 1, get: 'getInt8', set: 'setInt8' },
  5121: { bytes: 1, get: 'getUint8', set: 'setUint8' },
  5122: { bytes: 2, get: 'getInt16', set: 'setInt16' },
  5123: { bytes: 2, get: 'getUint16', set: 'setUint16' },
  5125: { bytes: 4, get: 'getUint32', set: 'setUint32' },
  5126: { bytes: 4, get: 'getFloat32', set: 'setFloat32' },
}
const TYPE_N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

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

export function accessorInfo(json, index) {
  const acc = json.accessors[index]
  if (!acc) throw new Error('missing accessor ' + index)
  const n = TYPE_N[acc.type]
  const ci = COMP[acc.componentType]
  if (!n || !ci) throw new Error('bad accessor ' + index)
  return { acc, n, ci }
}

/** Read accessor values into a Float64Array (length count * itemSize). */
export function readAccessor(json, bin, index) {
  const { acc, n, ci } = accessorInfo(json, index)
  if (acc.sparse) throw new Error('sparse accessors not supported')
  if (acc.bufferView === undefined) return new Float64Array(acc.count * n)
  const bv = json.bufferViews[acc.bufferView]
  const elem = n * ci.bytes
  const stride = bv.byteStride || elem
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
  const out = new Float64Array(acc.count * n)
  for (let i = 0; i < acc.count; i++) {
    const row = base + i * stride
    for (let c = 0; c < n; c++) out[i * n + c] = dv[ci.get](row + c * ci.bytes, true)
  }
  if (acc.normalized) {
    const scale = acc.componentType === 5121 ? 255 : acc.componentType === 5123 ? 65535 : acc.componentType === 5120 ? 127 : 32767
    for (let i = 0; i < out.length; i++) out[i] /= scale
  }
  return out
}

/** Tightly packed raw element bytes for an accessor (preserves component type). */
export function accessorBytes(json, bin, index) {
  const { acc, n, ci } = accessorInfo(json, index)
  if (acc.sparse) throw new Error('sparse accessors not supported')
  if (acc.bufferView === undefined) return Buffer.alloc(acc.count * n * ci.bytes)
  const bv = json.bufferViews[acc.bufferView]
  const elem = n * ci.bytes
  const stride = bv.byteStride || elem
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
  if (stride === elem) return Buffer.from(bin.subarray(base, base + acc.count * elem))
  const out = Buffer.alloc(acc.count * elem)
  for (let i = 0; i < acc.count; i++) bin.copy(out, i * elem, base + i * stride, base + i * stride + elem)
  return out
}

// ---- 4x4 column-major matrix helpers (glTF / three.js convention) ----

export function matIdentity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
}

export function matMul(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
      o[c * 4 + r] = s
    }
  }
  return o
}

export function matTranslation(x, y, z) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
}

export function matRotationY(deg) {
  const t = (deg * Math.PI) / 180
  const c = Math.cos(t), s = Math.sin(t)
  // x' = x*c + z*s ; z' = -x*s + z*c  (three.js rotation.y = +deg)
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]
}

export function nodeLocalMatrix(node) {
  if (node.matrix) return node.matrix.slice()
  const t = node.translation || [0, 0, 0]
  const q = node.rotation || [0, 0, 0, 1]
  const s = node.scale || [1, 1, 1]
  const [x, y, z, w] = q
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2
  const yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  const m = [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ]
  return m
}

/** Rotation part only (upper 3x3), using inverse-transpose for normals. */
export function normalMatrix3(m) {
  const a00 = m[0], a01 = m[4], a02 = m[8]
  const a10 = m[1], a11 = m[5], a12 = m[9]
  const a20 = m[2], a21 = m[6], a22 = m[10]
  const b01 = a22 * a11 - a12 * a21
  const b11 = -a22 * a10 + a12 * a20
  const b21 = a21 * a10 - a11 * a20
  let det = a00 * b01 + a01 * b11 + a02 * b21
  if (Math.abs(det) < 1e-20) return [1, 0, 0, 0, 1, 0, 0, 0, 1]
  det = 1 / det
  return [
    b01 * det, (-a22 * a01 + a02 * a21) * det, (a12 * a01 - a02 * a11) * det,
    b11 * det, (a22 * a00 - a02 * a20) * det, (-a12 * a00 + a02 * a10) * det,
    b21 * det, (-a21 * a00 + a01 * a20) * det, (a11 * a00 - a01 * a10) * det,
  ]
}

export function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

export function transformNormal(n3, x, y, z) {
  let nx = n3[0] * x + n3[1] * y + n3[2] * z
  let ny = n3[3] * x + n3[4] * y + n3[5] * z
  let nz = n3[6] * x + n3[7] * y + n3[8] * z
  const l = Math.hypot(nx, ny, nz) || 1
  return [nx / l, ny / l, nz / l]
}

export function sceneNodeIndices(json) {
  const scene = json.scenes?.[json.scene ?? 0] ?? json.scenes?.[0]
  if (scene?.nodes) return scene.nodes.slice()
  const child = new Set()
  for (const n of json.nodes ?? []) for (const c of n.children ?? []) child.add(c)
  return (json.nodes ?? []).map((_, i) => i).filter((i) => !child.has(i))
}

export function nodeBBox(json, bin, node) {
  if (node.mesh === undefined) return null
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const p of json.meshes[node.mesh].primitives) {
    const a = p.attributes?.POSITION
    if (a === undefined) continue
    const acc = json.accessors[a]
    if (!acc.min || !acc.max) continue
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], acc.min[k]); mx[k] = Math.max(mx[k], acc.max[k])
    }
  }
  return Number.isFinite(mn[0]) ? { min: mn, max: mx } : null
}

export function triCountOfNode(json, node) {
  if (node.mesh === undefined) return 0
  let tris = 0, verts = 0
  for (const p of json.meshes[node.mesh].primitives) {
    tris += p.indices !== undefined ? json.accessors[p.indices].count / 3 : json.accessors[p.attributes.POSITION].count / 3
    verts += json.accessors[p.attributes.POSITION].count
  }
  return { tris: Math.round(tris), verts }
}

/**
 * Build a world-baked GLB containing the selected nodes.
 *
 * @param {{json:any, bin:Buffer}} src
 * @param {{id:string, anchor:{x:number,z:number,baseElevationM:number,yawDeg:number},
 *          includedNodes:string[], sourceLabel?:string, srs?:object}} opts
 * @returns {{json:any, bin:Buffer, stats:any, bboxWorld:any}}
 */
export function buildWorldSubset(src, opts) {
  const { json, bin } = src
  const { id, anchor, includedNodes } = opts
  const yawDeg = anchor.yawDeg ?? 0
  const rootM = matMul(matTranslation(anchor.x, anchor.baseElevationM, anchor.z), matRotationY(yawDeg))

  const byName = new Map()
  for (const i of sceneNodeIndices(json)) {
    const n = json.nodes[i]
    if (n && n.name !== undefined) {
      if (byName.has(n.name)) throw new Error(id + ': duplicate node name ' + n.name)
      byName.set(n.name, i)
    }
  }
  const included = []
  for (const name of includedNodes) {
    const i = byName.get(name)
    if (i === undefined) throw new Error(id + ': keep name not found in GLB: ' + name)
    included.push(i)
  }

  // output buffers
  const chunks = []
  let binLen = 0
  const bufferViews = []
  function addBufferView(buf, target) {
    const pad = (4 - (binLen % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); binLen += pad }
    const bv = { buffer: 0, byteOffset: binLen, byteLength: buf.length }
    if (target !== undefined) bv.target = target
    const idx = bufferViews.length
    bufferViews.push(bv)
    chunks.push(buf); binLen += buf.length
    return idx
  }
  const accessors = []
  const newMeshes = []
  const newNodes = []
  const newMaterials = []
  const newTextures = []
  const newImages = []
  const newSamplers = []
  const matMap = new Map(), texMap = new Map(), imgMap = new Map(), samplerMap = new Map()

  function mapSampler(old) {
    if (samplerMap.has(old)) return samplerMap.get(old)
    const s = structuredClone(json.samplers[old])
    newSamplers.push(s); const idx = newSamplers.length - 1; samplerMap.set(old, idx); return idx
  }
  function mapImage(old) {
    if (imgMap.has(old)) return imgMap.get(old)
    const im = json.images[old]
    const o = { ...im }
    if (im.bufferView !== undefined) {
      const bv = json.bufferViews[im.bufferView]
      const bytes = Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength))
      o.bufferView = addBufferView(bytes, undefined)
    }
    const idx = newImages.push(o) - 1; imgMap.set(old, idx); return idx
  }
  function mapTexture(old) {
    if (texMap.has(old)) return texMap.get(old)
    const t = structuredClone(json.textures[old])
    if (t.source !== undefined) t.source = mapImage(t.source)
    if (t.sampler !== undefined) t.sampler = mapSampler(t.sampler)
    const idx = newTextures.push(t) - 1; texMap.set(old, idx); return idx
  }
  function remapTextureRefs(obj) {
    if (Array.isArray(obj)) { for (const v of obj) remapTextureRefs(v); return }
    if (!obj || typeof obj !== 'object') return
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && typeof v.index === 'number' && /texture/i.test(k)) {
        v.index = mapTexture(v.index)
      } else if (v && typeof v === 'object') remapTextureRefs(v)
    }
  }
  function mapMaterial(old) {
    if (old === undefined) return undefined
    if (matMap.has(old)) return matMap.get(old)
    const m = structuredClone(json.materials[old])
    remapTextureRefs(m)
    const idx = newMaterials.push(m) - 1; matMap.set(old, idx); return idx
  }

  function addCopiedAccessor(accIdx) {
    const acc = json.accessors[accIdx]
    const bytes = accessorBytes(json, bin, accIdx)
    const bvSrc = acc.bufferView !== undefined ? json.bufferViews[acc.bufferView] : null
    const bv = addBufferView(bytes, bvSrc?.target)
    const na = { bufferView: bv, componentType: acc.componentType, count: acc.count, type: acc.type }
    if (acc.normalized) na.normalized = true
    if (acc.name) na.name = acc.name
    if (acc.min) na.min = acc.min.slice()
    if (acc.max) na.max = acc.max.slice()
    return accessors.push(na) - 1
  }

  let totalTris = 0, totalVerts = 0, totalPrims = 0
  const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  const perNode = []

  for (const ni of included) {
    const node = json.nodes[ni]
    const nodeM = matMul(rootM, nodeLocalMatrix(node))
    const n3 = normalMatrix3(nodeM)
    const outNode = { name: node.name }
    if (node.extras !== undefined) outNode.extras = structuredClone(node.extras)
    if (node.mesh === undefined) {
      // marker node: keep as a point at its world position
      const p = transformPoint(nodeM, 0, 0, 0)
      outNode.translation = p.map((v) => +v.toFixed(4))
      newNodes.push(outNode)
      perNode.push({ name: node.name, tris: 0, verts: 0, marker: true })
      continue
    }
    const srcMesh = json.meshes[node.mesh]
    const prims = []
    let nodeTris = 0, nodeVerts = 0
    for (const p of srcMesh.primitives) {
      const attrs = {}
      let primVerts = 0
      for (const [sem, ai] of Object.entries(p.attributes)) {
        if (sem === 'POSITION' || sem === 'NORMAL' || sem === 'TANGENT') {
          const vals = readAccessor(json, bin, ai)
          const acc = json.accessors[ai]
          const ncomp = TYPE_N[acc.type]
          if (sem === 'POSITION') {
            let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
            for (let i = 0; i < acc.count; i++) {
              const [x, y, z] = transformPoint(nodeM, vals[i * 3], vals[i * 3 + 1], vals[i * 3 + 2])
              vals[i * 3] = x; vals[i * 3 + 1] = y; vals[i * 3 + 2] = z
              if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z
              if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z
            }
            for (let k = 0; k < 3; k++) {
              bbox.min[k] = Math.min(bbox.min[k], mn[k]); bbox.max[k] = Math.max(bbox.max[k], mx[k])
            }
            const f = new Float32Array(vals)
            const bv = addBufferView(Buffer.from(f.buffer), 34962)
            attrs[sem] = accessors.push({ bufferView: bv, componentType: 5126, count: acc.count, type: 'VEC3', min: mn, max: mx }) - 1
            primVerts = acc.count
          } else if (sem === 'NORMAL') {
            for (let i = 0; i < acc.count; i++) {
              const [x, y, z] = transformNormal(n3, vals[i * 3], vals[i * 3 + 1], vals[i * 3 + 2])
              vals[i * 3] = x; vals[i * 3 + 1] = y; vals[i * 3 + 2] = z
            }
            const f = new Float32Array(vals)
            const bv = addBufferView(Buffer.from(f.buffer), 34962)
            attrs[sem] = accessors.push({ bufferView: bv, componentType: 5126, count: acc.count, type: 'VEC3' }) - 1
          } else {
            // TANGENT (VEC4): rotate xyz, keep w
            for (let i = 0; i < acc.count; i++) {
              const [x, y, z] = transformNormal(n3, vals[i * 4], vals[i * 4 + 1], vals[i * 4 + 2])
              vals[i * 4] = x; vals[i * 4 + 1] = y; vals[i * 4 + 2] = z
            }
            const f = new Float32Array(vals)
            const bv = addBufferView(Buffer.from(f.buffer), 34962)
            attrs[sem] = accessors.push({ bufferView: bv, componentType: 5126, count: acc.count, type: 'VEC4' }) - 1
          }
        } else {
          attrs[sem] = addCopiedAccessor(ai)
          if (sem === 'POSITION') primVerts = json.accessors[ai].count
        }
      }
      let indices
      let tris
      if (p.indices !== undefined) {
        indices = addCopiedAccessor(p.indices)
        tris = json.accessors[p.indices].count / 3
      } else {
        tris = primVerts / 3
      }
      const np = { attributes: attrs }
      if (indices !== undefined) np.indices = indices
      if (p.material !== undefined) np.material = mapMaterial(p.material)
      if (p.mode !== undefined) np.mode = p.mode
      if (p.extras !== undefined) np.extras = structuredClone(p.extras)
      prims.push(np)
      nodeTris += tris; nodeVerts += primVerts; totalPrims++
    }
    const meshIdx = newMeshes.push({ name: srcMesh.name ?? node.name, primitives: prims }) - 1
    outNode.mesh = meshIdx
    newNodes.push(outNode)
    totalTris += nodeTris; totalVerts += nodeVerts
    perNode.push({ name: node.name, tris: Math.round(nodeTris), verts: nodeVerts })
  }

  const outJson = {
    asset: {
      version: '2.0',
      generator: 'shuyou-taishan world-builder (clean subset, world coords baked)',
      extras: { source: opts.sourceLabel ?? null, worldAsset: true, id },
    },
    scene: 0,
    scenes: [{
      name: 'World ' + id,
      nodes: newNodes.map((_, i) => i),
      extras: {
        id,
        coordinateSystem: 'world: x=east, y=elevation above sea level (m), z=south; root identity; placement baked',
        anchor: { x: anchor.x, z: anchor.z, baseElevationM: anchor.baseElevationM, yawDeg },
        worldBaked: true,
      },
    }],
    nodes: newNodes,
    meshes: newMeshes,
  }
  if (newMaterials.length) outJson.materials = newMaterials
  if (newTextures.length) outJson.textures = newTextures
  if (newImages.length) outJson.images = newImages
  if (newSamplers.length) outJson.samplers = newSamplers
  outJson.accessors = accessors
  outJson.bufferViews = bufferViews
  outJson.buffers = [{ byteLength: binLen }]
  if (json.extensionsUsed?.length) outJson.extensionsUsed = json.extensionsUsed.slice()
  if (json.extensionsRequired?.length) outJson.extensionsRequired = json.extensionsRequired.slice()

  const outBin = Buffer.concat(chunks, binLen)
  return {
    json: outJson,
    bin: outBin,
    stats: { tris: Math.round(totalTris), verts: totalVerts, prims: totalPrims, nodes: newNodes.length, materials: newMaterials.length, images: newImages.length, perNode },
    bboxWorld: { min: bbox.min.map((v) => +v.toFixed(3)), max: bbox.max.map((v) => +v.toFixed(3)) },
  }
}

/** Read all triangles of one node with the placement transform applied. Used for clip/seam analysis. */
export function nodeWorldTriangles(json, bin, node, anchor) {
  const rootM = matMul(matTranslation(anchor.x, anchor.baseElevationM, anchor.z), matRotationY(anchor.yawDeg ?? 0))
  const nodeM = matMul(rootM, nodeLocalMatrix(node))
  const out = { positions: [], indices: [], tris: 0 }
  if (node.mesh === undefined) return out
  for (const p of json.meshes[node.mesh].primitives) {
    const pos = readAccessor(json, bin, p.attributes.POSITION)
    const off = out.positions.length / 3
    for (let i = 0; i < pos.length; i += 3) {
      const [x, y, z] = transformPoint(nodeM, pos[i], pos[i + 1], pos[i + 2])
      out.positions.push(x, y, z)
    }
    let idx
    if (p.indices !== undefined) idx = readAccessor(json, bin, p.indices)
    else idx = Array.from({ length: pos.length / 3 }, (_, i) => i)
    for (let i = 0; i < idx.length; i++) out.indices.push(idx[i] + off)
    out.tris += idx.length / 3
  }
  return out
}
