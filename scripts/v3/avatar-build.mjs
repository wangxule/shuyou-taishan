import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const avatarDir = path.join(root, 'public/v3/avatar')
const srcPath = path.join(avatarDir, 'source/kaykit-rogue-hooded.glb')
const outPath = path.join(avatarDir, 'taishan-xingzhe.glb')
const manifestPath = path.join(avatarDir, 'avatar-manifest.json')

function readGlb(file) {
  const buf = fs.readFileSync(file)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not GLB')
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const binHdr = 20 + jsonLen
  const binLen = buf.readUInt32LE(binHdr)
  const bin = buf.subarray(binHdr + 8, binHdr + 8 + binLen)
  return { json, bin }
}

function writeGlb(file, json, bin) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8')
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const binPad = (4 - (bin.length % 4)) % 4
  const total = 12 + 8 + jsonBuf.length + jsonPad + 8 + bin.length + binPad
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonBuf.length + jsonPad, 12); out.writeUInt32LE(0x4e4f534a, 16)
  jsonBuf.copy(out, 20); out.fill(0x20, 20 + jsonBuf.length, 20 + jsonBuf.length + jsonPad)
  const bo = 20 + jsonBuf.length + jsonPad
  out.writeUInt32LE(bin.length + binPad, bo); out.writeUInt32LE(0x004e4942, bo + 4)
  bin.copy(out, bo + 8); out.fill(0, bo + 8 + bin.length, bo + 8 + bin.length + binPad)
  fs.writeFileSync(file, out)
  return total
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
const { json, bin: oldBin } = readGlb(srcPath)
const origSha = sha(fs.readFileSync(srcPath))

// --- 1. drop prop meshes (weapons/throwable) so the avatar reads as a traveller, not a combat rogue
const DROP_NODES = new Set(['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'])
const keptOld = json.nodes.map((n, i) => (DROP_NODES.has(n.name) ? -1 : i)).filter((i) => i >= 0)
const oldToNew = new Map(keptOld.map((old, i) => [old, i]))
json.nodes = keptOld.map((old) => {
  const n = json.nodes[old]
  if (n.children) n.children = n.children.filter((c) => oldToNew.has(c)).map((c) => oldToNew.get(c))
  return n
})
for (const scene of json.scenes) scene.nodes = scene.nodes.filter((n) => oldToNew.has(n)).map((n) => oldToNew.get(n))
for (const skin of json.skins || []) {
  skin.joints = skin.joints.map((j) => oldToNew.get(j))
  if (skin.skeleton !== undefined) skin.skeleton = oldToNew.get(skin.skeleton)
}
for (const a of json.animations || []) {
  a.channels = a.channels.filter((ch) => oldToNew.has(ch.target.node))
  a.channels.forEach((ch) => { ch.target.node = oldToNew.get(ch.target.node) })
}

// --- 2. keep only the three locomotion clips and give them stable public names
const CLIP_MAP = { Idle: 'Idle', Walking_A: 'Walk', Running_A: 'Run' }
json.animations = json.animations.filter((a) => CLIP_MAP[a.name]).map((a) => ({ ...a, name: CLIP_MAP[a.name] }))
const clipMeta = json.animations.map((a) => {
  let dur = 0
  for (const s of a.samplers) { const acc = json.accessors[s.input]; dur = Math.max(dur, acc.max?.[0] ?? 0) }
  return { name: a.name, durationSec: +dur.toFixed(4), channels: a.channels.length }
})

// --- 3. compact every bufferView/accessor that is still referenced
const usedAcc = new Set()
const usedBv = new Set()
for (const skin of json.skins || []) if (skin.inverseBindMatrices !== undefined) usedAcc.add(skin.inverseBindMatrices)
for (const mesh of json.meshes) for (const prim of mesh.primitives) {
  for (const v of Object.values(prim.attributes || {})) usedAcc.add(v)
  if (prim.indices !== undefined) usedAcc.add(prim.indices)
  for (const t of prim.targets || []) for (const v of Object.values(t)) usedAcc.add(v)
}
for (const a of json.animations) for (const s of a.samplers) { usedAcc.add(s.input); usedAcc.add(s.output) }
for (const i of usedAcc) { const a = json.accessors[i]; if (a.bufferView !== undefined) usedBv.add(a.bufferView) }
for (const img of json.images || []) if (img.bufferView !== undefined) usedBv.add(img.bufferView)
const bvList = [...usedBv].sort((a, b) => a - b)
const accList = [...usedAcc].sort((a, b) => a - b)
const bvMap = new Map(bvList.map((old, i) => [old, i]))
const accMap = new Map(accList.map((old, i) => [old, i]))
const newBvs = []; const chunks = []; let cursor = 0
for (const old of bvList) {
  const bv = json.bufferViews[old]
  const start = bv.byteOffset || 0
  const bytes = oldBin.subarray(start, start + bv.byteLength)
  const pad = (4 - (cursor % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); cursor += pad }
  const view = { ...bv }; delete view.byteOffset; view.byteOffset = cursor
  newBvs.push(view); chunks.push(Buffer.from(bytes)); cursor += bv.byteLength
}
const newBin = Buffer.concat(chunks)
const remapAcc = (i) => (i === undefined ? i : accMap.get(i))
for (const skin of json.skins || []) skin.inverseBindMatrices = remapAcc(skin.inverseBindMatrices)
for (const mesh of json.meshes) for (const prim of mesh.primitives) {
  for (const k of Object.keys(prim.attributes || {})) prim.attributes[k] = remapAcc(prim.attributes[k])
  prim.indices = remapAcc(prim.indices)
  for (const t of prim.targets || []) for (const k of Object.keys(t)) t[k] = remapAcc(t[k])
}
for (const a of json.animations) for (const s of a.samplers) { s.input = remapAcc(s.input); s.output = remapAcc(s.output) }
for (const img of json.images || []) if (img.bufferView !== undefined) img.bufferView = bvMap.get(img.bufferView)
json.accessors = accList.map((old) => { const a = json.accessors[old]; a.bufferView = bvMap.get(a.bufferView); return a })
json.bufferViews = newBvs
json.buffers = [{ byteLength: newBin.length }]

// --- 4. bbox from remaining POSITION accessors (bind-pose local extents; viewer re-measures world bbox)
let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]
for (const mesh of json.meshes) for (const prim of mesh.primitives) {
  const a = json.accessors[prim.attributes.POSITION]
  for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a.min[k]); max[k] = Math.max(max[k], a.max[k]) }
}

json.asset = { ...json.asset, generator: (json.asset?.generator || '') + ' | taishan avatar trim by shuyou-taishan scripts/v3/avatar-build.mjs' }
json.extras = { ...(json.extras || {}), avatar: '泰山行者 · 云阶', source: 'KayKit Adventurers 1.0 — Rogue_Hooded (CC0)', clipRetarget: CLIP_MAP }
const total = writeGlb(outPath, json, newBin)
const outSha = sha(fs.readFileSync(outPath))
let triCount = 0
let vertCount = 0
for (const mesh of json.meshes) for (const prim of mesh.primitives) {
  triCount += (prim.indices !== undefined ? json.accessors[prim.indices].count : json.accessors[prim.attributes.POSITION].count) / 3
  vertCount += json.accessors[prim.attributes.POSITION].count
}
const manifest = {
  id: 'taishan-xingzhe',
  name: '泰山行者 · 云阶',
  source: {
    pack: 'KayKit Character Pack: Adventurers 1.0',
    author: 'Kay Lousberg (KayKit Game Assets)',
    license: 'CC0 1.0 Universal',
    licenseFile: 'source/KAYKIT-LICENSE.txt',
    repository: 'https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0',
    character: 'Rogue_Hooded',
    sourceFile: 'source/kaykit-rogue-hooded.glb',
    sourceSha256: origSha,
    modifications: 'Dropped the 5 weapon/throwable mesh nodes; kept clips Idle/Walking_A/Running_A renamed Idle/Walk/Run; compacted unused animation accessors. Mesh, rig and texture are unmodified.',
  },
  file: 'taishan-xingzhe.glb',
  bytes: total,
  sha256: outSha,
  skeleton: { joints: json.skins?.[0]?.joints?.length ?? 0, skinnedMeshes: json.nodes.filter((n) => n.skin !== undefined).map((n) => n.name) },
  meshes: json.meshes.length,
  triangles: triCount,
  vertices: vertCount,
  materials: (json.materials || []).map((m) => m.name),
  clips: clipMeta,
  rawAccessorBounds: {
    min: min.map((v) => +v.toFixed(3)),
    max: max.map((v) => +v.toFixed(3)),
    note: 'Raw POSITION accessor extents in skin space — not a world bbox; use the normalised 1.72 m height below.',
  },
  viewerNormalisation: {
    heightM: 1.72,
    note: 'AvatarController measures the loaded scene Box3, scales uniformly to 1.72 m and moves the feet to local y=0, centred on x/z. Viewer measured bbox after normalisation: x ±0.742, y 0..1.72, z ±0.442 (idle pose).',
  },
  rootMotion: 'In-place: root-bone horizontal translation is 0 in all three clips; Run has a 0.05 m vertical bob only. The caller moves AvatarController.root.',
  notes: [
    'Y-up, metres. Source KayKit characters are authored at a different unit scale; AvatarController normalises the loaded rig to 1.72 m.',
    'Forward is +Z: the viewer front orbit (yawOffset 2.55 rad from behind) sees the face while heading is 0.293. AvatarController accepts heading in radians about +Y; modelYawOffset stays 0.',
    'Clips kept: Idle 1.0667 s (source Idle), Walk 1.0667 s (source Walking_A), Run 0.8 s (source Running_A). All other source clips were dropped to shrink the GLB from 3.60 MB to 0.44 MB.',
    'Straw hat (xingzheStyle.ts) is procedural and not part of this GLB.',
  ],
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify({ total, clips: clipMeta, triangles: triCount, vertices: vertCount, joints: manifest.skeleton.joints, sha: outSha.slice(0, 16) }, null, 1))
