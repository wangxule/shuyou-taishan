/**
 * LOD1 far proxy builder: merges every kept world-baked triangle soup into one
 * vertex-coloured mesh and simplifes it with meshoptimizer's quadric simplifier.
 * A single material + COLOR_0 keeps all 23 proxy GLBs tiny (no textures).
 */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import {
  readAccessor, readGlb, sceneNodeIndices, nodeLocalMatrix,
  matMul, matTranslation, matRotationY, transformPoint,
} from './glb.mjs'

const BLEND_SKIP = /cloud|cloudsea|mist|glow|halo|aura|smoke|mote|flame|sun_glow|sun$/i

/**
 * Nodes that must NOT appear in a far LOD1 proxy.
 *
 * Rationale (M8 follow-up feedback): the single-mesh vertex-colour LOD1 has no
 * texture/alpha detail, so flat ground pads (grass/paving planes) and tree
 * cards read as bright-green squares / floating blobs from the walk camera.
 * LOD1 therefore keeps only structures, stairs, rocks, inscriptions, statues,
 * railings and water; ground paving and all vegetation are LOD0-only.
 * LOD0 is untouched (keeps Ground_* and Vegetation_*).
 */
export const LOD1_EXCLUDED_PATTERNS = [
  /(Vegetation|LeafCards|Foliage|Needles|Pines|Pine_|Shrubs|Autumn|Trunks|_Trees$|Cypress|Wisteria)/,
  /^Ground_/,
  /Ground$/,
  /^Site_.*(Ground|Platform|Courtyard|Paving|Path|Steps|Landing)/,
  /^Site_Courtyards$/,
  /^YHD_Courtyard$/,
  /^ZT_Plaza_Paving$/,
  /^KH_Path_(Ribbon|Curbs)$/,
  /^Duisongshan_Trail$/,
]

export function isLod1ExcludedNode(name) {
  return LOD1_EXCLUDED_PATTERNS.some((re) => re.test(name))
}

export function shouldSkipLod1Primitive(material, nodeName) {
  if (!material) return false
  if (material.alphaMode === 'BLEND') return true
  const name = (material.name || '') + ' ' + (nodeName || '')
  if (BLEND_SKIP.test(material.name || '')) return true
  if (/CloudSea|Mist|Sun$|Halo|Smoke|Glow/.test(nodeName || '')) return true
  return false
}

/**
 * @param {{src:{json:any,bin:Buffer}, id:string, anchor:any, keepNames:string[], colors:number[][],
 *          targetTris:number, maxError?:number}} opts
 */
export async function buildLod1(opts) {
  await MeshoptSimplifier.ready
  const { src, id, anchor, keepNames, colors } = opts
  const { json, bin } = src
  const rootM = matMul(matTranslation(anchor.x, anchor.baseElevationM, anchor.z), matRotationY(anchor.yawDeg ?? 0))
  const byName = new Map()
  for (const i of sceneNodeIndices(json)) byName.set(json.nodes[i].name, i)

  const positions = []
  const vertexColors = []
  const indices = []
  let sourceTris = 0
  let skippedPrims = 0

  for (const name of keepNames) {
    const ni = byName.get(name)
    if (ni === undefined) throw new Error(id + ': lod1 keep name not found: ' + name)
    const node = json.nodes[ni]
    if (node.mesh === undefined) continue
    const nodeM = matMul(rootM, nodeLocalMatrix(node))
    for (const p of json.meshes[node.mesh].primitives) {
      const mat = p.material !== undefined ? json.materials[p.material] : null
      if (shouldSkipLod1Primitive(mat, name)) { skippedPrims++; continue }
      const pos = readAccessor(json, bin, p.attributes.POSITION)
      const base = positions.length / 3
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = transformPoint(nodeM, pos[i], pos[i + 1], pos[i + 2])
        positions.push(x, y, z)
        const c = (p.material !== undefined && colors[p.material]) || [0.62, 0.6, 0.56]
        vertexColors.push(c[0], c[1], c[2])
      }
      const nVerts = pos.length / 3
      if (p.indices !== undefined) {
        const ind = readAccessor(json, bin, p.indices)
        for (let i = 0; i < ind.length; i++) indices.push(ind[i] + base)
      } else {
        for (let i = 0; i < nVerts; i++) indices.push(base + i)
      }
      sourceTris += (p.indices !== undefined ? json.accessors[p.indices].count : nVerts) / 3
    }
  }

  if (indices.length < 3) throw new Error(id + ': lod1 has no triangles')

  const srcMin=[1e9,1e9,1e9], srcMax=[-1e9,-1e9,-1e9]; for(let i=0;i<positions.length;i+=3){for(let k=0;k<3;k++){const v=positions[i+k]; if(v<srcMin[k])srcMin[k]=v; if(v>srcMax[k])srcMax[k]=v}}
  const posF = new Float32Array(positions)
  const idxU = new Uint32Array(indices)
  const targetIndexCount = Math.max(3, Math.round(opts.targetTris) * 3)
  const maxError = opts.maxError ?? 0.04

  let simpIdx, simpError
  try {
    ;[simpIdx, simpError] = MeshoptSimplifier.simplify(idxU, posF, 3, targetIndexCount, maxError, opts.flags ?? ['LockBorder', 'Prune'])
  } catch (err) {
    simpIdx = null
  }
  if (!simpIdx || simpIdx.length < 9) {
    // fallback: sloppy simplification (never throws on non-manifold soups)
    ;[simpIdx, simpError] = MeshoptSimplifier.simplifySloppy(idxU, posF, 3, null, targetIndexCount, 1.0)
  }
  if (!simpIdx || simpIdx.length < 9) {
    simpIdx = idxU
    simpError = 0
  }

  // compact vertices
  const remap = new Int32Array(posF.length / 3).fill(-1)
  const outPos = []
  const outCol = []
  const outIdx = new Uint32Array(simpIdx.length)
  for (let i = 0; i < simpIdx.length; i++) {
    const v = simpIdx[i]
    if (remap[v] === -1) {
      remap[v] = outPos.length / 3
      outPos.push(posF[v * 3], posF[v * 3 + 1], posF[v * 3 + 2])
      outCol.push(vertexColors[v * 3], vertexColors[v * 3 + 1], vertexColors[v * 3 + 2])
    }
    outIdx[i] = remap[v]
  }
  const nV = outPos.length / 3
  const outPosF = new Float32Array(outPos)
  const outColF = new Float32Array(outCol)

  // area-weighted vertex normals
  const normals = new Float32Array(nV * 3)
  for (let i = 0; i < outIdx.length; i += 3) {
    const a = outIdx[i], b = outIdx[i + 1], c = outIdx[i + 2]
    const ax = outPosF[a * 3], ay = outPosF[a * 3 + 1], az = outPosF[a * 3 + 2]
    const bx = outPosF[b * 3], by = outPosF[b * 3 + 1], bz = outPosF[b * 3 + 2]
    const cx = outPosF[c * 3], cy = outPosF[c * 3 + 1], cz = outPosF[c * 3 + 2]
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    for (const v of [a, b, c]) {
      normals[v * 3] += nx; normals[v * 3 + 1] += ny; normals[v * 3 + 2] += nz
    }
  }
  for (let i = 0; i < nV; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1
    normals[i * 3] /= l; normals[i * 3 + 1] /= l; normals[i * 3 + 2] /= l
  }

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < nV; i++) {
    for (let k = 0; k < 3; k++) {
      const v = outPosF[i * 3 + k]
      if (v < min[k]) min[k] = v
      if (v > max[k]) max[k] = v
    }
  }

  // pack buffers
  const chunks = []
  let off = 0
  const bufferViews = []
  const accessors = []
  function push(buf, target) {
    const pad = (4 - (off % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); off += pad }
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) })
    chunks.push(buf); off += buf.length
    return bufferViews.length - 1
  }
  const bPos = Buffer.from(outPosF.buffer)
  const bNor = Buffer.from(normals.buffer)
  const bCol = Buffer.from(outColF.buffer)
  const bIdx = Buffer.from(outIdx.buffer)
  accessors.push({ bufferView: push(bPos, 34962), componentType: 5126, count: nV, type: 'VEC3', min, max })
  accessors.push({ bufferView: push(bNor, 34962), componentType: 5126, count: nV, type: 'VEC3' })
  accessors.push({ bufferView: push(bCol, 34962), componentType: 5126, count: nV, type: 'VEC3' })
  accessors.push({ bufferView: push(bIdx, 34963), componentType: 5125, count: outIdx.length, type: 'SCALAR' })

  const outJson = {
    asset: {
      version: '2.0',
      generator: 'shuyou-taishan world-builder (LOD1 proxy: meshoptimizer + vertex colours)',
      extras: { worldAsset: true, id, lod: 1 },
    },
    scene: 0,
    scenes: [{
      name: 'World ' + id + ' LOD1',
      nodes: [0],
      extras: {
        id, lod: 1, worldBaked: true,
        anchor: { x: anchor.x, z: anchor.z, baseElevationM: anchor.baseElevationM, yawDeg: anchor.yawDeg ?? 0 },
        sourceTris: Math.round(sourceTris), lod1Tris: outIdx.length / 3,
        simplificationError: +Number(simpError || 0).toFixed(4),
      },
    }],
    nodes: [{ name: id + '_LOD1', mesh: 0 }],
    meshes: [{ name: id + '_LOD1', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{
      name: 'lod1_vertex_color',
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.92 },
      doubleSided: true,
    }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: off }],
  }
  const outBin = Buffer.concat(chunks, off)
  return {
    json: outJson, bin: outBin,
    stats: {
      sourceTris: Math.round(sourceTris), tris: outIdx.length / 3, verts: nV,
      sourceBbox:{min:srcMin.map(v=>+v.toFixed(1)),max:srcMax.map(v=>+v.toFixed(1))}, skippedPrims, simplificationError: +Number(simpError || 0).toFixed(4),
      bboxWorld: { min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)) },
    },
  }
}
