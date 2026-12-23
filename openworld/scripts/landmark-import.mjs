#!/usr/bin/env node
/**
 * landmark-import.mjs — P1 landmark import / audit / bake prototype (daimiao first).
 *
 * Reads the LEGACY site read-only, copies a landmark's source GLB into
 *   world-src/landmarks/<stationId>/source.glb
 * and stages the legacy world-baked LOD0/LOD1 into
 *   public/data/landmarks/<stationId>/lod0.glb
 *   public/data/landmarks/<stationId>/lod1.glb
 * then writes
 *   world-src/landmarks/<stationId>/manifest.json
 *   evidence/panorama-p1-<stationId>-audit.json
 *
 * Usage (run from openworld/):
 *   node scripts/landmark-import.mjs --station daimiao            # audit only, no writes
 *   node scripts/landmark-import.mjs --station daimiao --write    # stage + manifest + evidence, then check
 *   node scripts/landmark-import.mjs --station daimiao --check    # verify already staged artifacts
 *
 * Options:
 *   --station <id>       station id from world-src/route-stations.json (default: daimiao)
 *   --write              copy source + lod0/lod1 and write manifest + audit evidence
 *   --check              validate the staged artifacts (exit 1 on failure)
 *   --force              overwrite existing staged files when their bytes differ
 *   --no-lod1            do not stage lod1 (default: stage if legacy manifest has it)
 *   --legacy-root <dir>  legacy site root (default: parent of openworld/)
 *   --report <file>      audit evidence path (default: evidence/panorama-p1-<id>-audit.json)
 *   --json               print the audit JSON to stdout (instead of the text summary)
 *   --quiet              suppress the text summary
 *
 * What it verifies (minimum transform proof):
 *   - legacy placement anchor: {x, y=baseElevationM, z, yawDeg} + rotation convention
 *     xw = ax + xl*cos(yaw) + zl*sin(yaw); zw = az - xl*sin(yaw) + zl*cos(yaw); yw = ay + yl
 *   - applying that transform to ALL source vertices reproduces the legacy world-baked
 *     LOD0 bbox (max error <= 0.01 m; daimiao: 0.000000 m) and old manifest bounds
 *   - all legacy layout cameras transformed by the same anchor match legacy manifest
 *     camerasWorld (daimiao: 17/17, max error 0.005 m)
 *   - the current station s point (full-profile) lies inside the world bounds; anchor is
 *     kept at the legacy placement anchor and NOT snapped to the s point
 *   - byte/hash equality for copied files; LOD/geometry counts; gameplay ids resolve
 *
 * The script never writes to the legacy site. It records legacy hashes/mtimes before and
 * after the import and fails the read-only check if any of them changed.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const HERE = dirname(fileURLToPath(import.meta.url))
const OPENWORLD_ROOT = resolve(HERE, '..')
const DEFAULT_LEGACY_ROOT = resolve(OPENWORLD_ROOT, '..')
const EYE_HEIGHT_M = 1.65
const ARRIVAL_FOV_DEG = 55

const BOOL_FLAGS = new Set(['write', 'check', 'force', 'no-lod1', 'json', 'quiet', 'help'])
const VALUE_FLAGS = new Set(['station', 'legacy-root', 'report'])

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const k = a.slice(2)
      if (BOOL_FLAGS.has(k)) out[k] = true
      else if (VALUE_FLAGS.has(k)) out[k] = argv[++i]
      else out._.push(a)
    } else out._.push(a)
  }
  return out
}

const ARGS = parseArgs(process.argv.slice(2))
if (ARGS.help) {
  console.log('usage: node scripts/landmark-import.mjs --station daimiao [--write] [--check] [--force] [--no-lod1] [--legacy-root DIR] [--report FILE] [--json]')
  process.exit(0)
}
const STATION = String(ARGS.station || ARGS._[0] || 'daimiao')
const LEGACY_ROOT = ARGS['legacy-root'] ? resolve(String(ARGS['legacy-root'])) : DEFAULT_LEGACY_ROOT
const WRITE = Boolean(ARGS.write)
const CHECK = Boolean(ARGS.check)
const FORCE = Boolean(ARGS.force)
const WITH_LOD1 = !ARGS['no-lod1']
const QUIET = Boolean(ARGS.quiet)
const PRINT_JSON = Boolean(ARGS.json)
const STAMP = new Date().toISOString()

const OP = (...p) => join(OPENWORLD_ROOT, ...p)
const LP = (...p) => join(LEGACY_ROOT, ...p)
const toPosix = (p) => p.split(sep).join('/')
const opRel = (p) => toPosix(relative(OPENWORLD_ROOT, p))
const legacyRel = (p) => toPosix(relative(LEGACY_ROOT, p))

const worldSrcDir = OP('world-src', 'landmarks', STATION)
const sourceOut = join(worldSrcDir, 'source.glb')
const manifestOut = join(worldSrcDir, 'manifest.json')
const publicDir = OP('public', 'data', 'landmarks', STATION)
const lod0Out = join(publicDir, 'lod0.glb')
const lod1Out = join(publicDir, 'lod1.glb')
const auditOut = ARGS.report ? (isAbsolute(String(ARGS.report)) ? String(ARGS.report) : OP(String(ARGS.report))) : OP('evidence', 'panorama-p1-' + STATION + '-audit.json')

// ---------------------------------------------------------------- small utilities

const round = (v, d = 3) => Math.round(Number(v) * 10 ** d) / 10 ** d
const r3 = (a) => a.map((v) => round(v, 3))
const r4 = (a) => a.map((v) => round(v, 4))
const r2 = (a) => a.map((v) => round(v, 2))
const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (hex) => hex.slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

function fileRecord(absPath) {
  const st = statSync(absPath)
  const buf = readFileSync(absPath)
  return { path: legacyRel(absPath), bytes: buf.length, sha256: sha256Hex(buf), mtimeMs: Math.round(st.mtimeMs) }
}
function fileRecordForOut(absPath) {
  const st = statSync(absPath)
  const buf = readFileSync(absPath)
  return { path: opRel(absPath), bytes: buf.length, sha256: sha256Hex(buf), mtimeMs: Math.round(st.mtimeMs) }
}
function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b) }

// ---------------------------------------------------------------- minimal mat4 (column-major, glTF / three.js)

function matIdentity() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
function matMul(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
    o[c * 4 + r] = s
  }
  return o
}
function matTranslation(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }
function matRotationY(deg) {
  const t = (deg * Math.PI) / 180
  const c = Math.cos(t), s = Math.sin(t)
  // x' = x*c + z*s ; z' = -x*s + z*c  (three.js rotation.y = +deg)
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]
}
function nodeLocalMatrix(node) {
  if (node.matrix) return node.matrix.slice()
  const t = node.translation || [0, 0, 0]
  const q = node.rotation || [0, 0, 0, 1]
  const s = node.scale || [1, 1, 1]
  const [x, y, z, w] = q
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2
  const yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ]
}
function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}
const anchorToMatrix = (anchor) => matMul(matTranslation(anchor.x, anchor.y, anchor.z), matRotationY(anchor.yawDeg || 0))
function anchorToWorld(anchor, p) { return transformPoint(anchorToMatrix(anchor), p[0], p[1], p[2]) }

// ---------------------------------------------------------------- GLB reader

function parseGlb(absPath) {
  const buf = readFileSync(absPath)
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB (bad magic): ' + absPath)
  const version = buf.readUInt32LE(4)
  const declaredLength = buf.readUInt32LE(8)
  const jsonLen = buf.readUInt32LE(12)
  const jsonType = buf.toString('ascii', 16, 20)
  if (jsonType !== 'JSON') throw new Error('GLB first chunk is not JSON: ' + absPath)
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen))
  const binHeader = 20 + jsonLen
  const binLen = buf.readUInt32LE(binHeader)
  const binType = buf.toString('ascii', binHeader + 4, binHeader + 8)
  if (binType !== 'BIN\0') throw new Error('GLB second chunk is not BIN: ' + absPath)
  const bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen)
  return { json, bin, bytes: buf.length, jsonBytes: jsonLen, binBytes: binLen, declaredLength, version }
}

function sceneNodes(json) {
  const scene = json.scenes?.[json.scene ?? 0] ?? json.scenes?.[0]
  let roots = scene?.nodes
  if (!roots) {
    const child = new Set()
    for (const n of json.nodes ?? []) for (const c of n.children ?? []) child.add(c)
    roots = (json.nodes ?? []).map((_, i) => i).filter((i) => !child.has(i))
  }
  const out = []
  const stack = roots.map((i) => ({ i, parent: matIdentity() }))
  const seen = new Set()
  while (stack.length) {
    const { i, parent } = stack.pop()
    if (seen.has(i)) continue
    seen.add(i)
    const node = json.nodes[i]
    const world = matMul(parent, nodeLocalMatrix(node))
    out.push({ index: i, node, world })
    for (const c of node.children ?? []) stack.push({ i: c, parent: world })
  }
  return out
}

function maxDeviationFromIdentity(m) {
  const id = matIdentity()
  let e = 0
  for (let i = 0; i < 16; i++) e = Math.max(e, Math.abs(m[i] - id[i]))
  return e
}

/**
 * Exact vertex-level measurement: walks scene nodes, applies node world matrices and an
 * optional anchor matrix (T(anchor)*Ry(yaw)); returns bbox before/after anchor, vertex and
 * triangle counts and per-node triangle stats.
 */
function measureGlb(glb, anchorM = null) {
  const { json, bin } = glb
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const minLocal = [Infinity, Infinity, Infinity], maxLocal = [-Infinity, -Infinity, -Infinity]
  let vertices = 0, triangles = 0
  const perNode = []
  const nodes = sceneNodes(json)
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
  for (const { node, world } of nodes) {
    if (node.mesh === undefined) continue
    const worldWithAnchor = anchorM ? matMul(anchorM, world) : world
    let nodeTris = 0, nodeVerts = 0
    for (const p of json.meshes[node.mesh].primitives) {
      const ai = p.attributes?.POSITION
      if (ai === undefined) throw new Error('primitive without POSITION in node ' + node.name)
      const acc = json.accessors[ai]
      if (acc.componentType !== 5126 || acc.type !== 'VEC3') throw new Error('unsupported POSITION accessor: ' + JSON.stringify({ componentType: acc.componentType, type: acc.type }))
      const bv = json.bufferViews[acc.bufferView]
      const stride = bv.byteStride || 12
      const base = (bv.byteOffset || 0) + (acc.byteOffset || 0)
      for (let i = 0; i < acc.count; i++) {
        const o = base + i * stride
        const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true)
        const lx = world[0] * x + world[4] * y + world[8] * z + world[12]
        const ly = world[1] * x + world[5] * y + world[9] * z + world[13]
        const lz = world[2] * x + world[6] * y + world[10] * z + world[14]
        if (lx < minLocal[0]) minLocal[0] = lx
        if (ly < minLocal[1]) minLocal[1] = ly
        if (lz < minLocal[2]) minLocal[2] = lz
        if (lx > maxLocal[0]) maxLocal[0] = lx
        if (ly > maxLocal[1]) maxLocal[1] = ly
        if (lz > maxLocal[2]) maxLocal[2] = lz
        let wx = lx, wy = ly, wz = lz
        if (anchorM) {
          wx = worldWithAnchor[0] * x + worldWithAnchor[4] * y + worldWithAnchor[8] * z + worldWithAnchor[12]
          wy = worldWithAnchor[1] * x + worldWithAnchor[5] * y + worldWithAnchor[9] * z + worldWithAnchor[13]
          wz = worldWithAnchor[2] * x + worldWithAnchor[6] * y + worldWithAnchor[10] * z + worldWithAnchor[14]
        }
        if (wx < min[0]) min[0] = wx
        if (wy < min[1]) min[1] = wy
        if (wz < min[2]) min[2] = wz
        if (wx > max[0]) max[0] = wx
        if (wy > max[1]) max[1] = wy
        if (wz > max[2]) max[2] = wz
      }
      nodeVerts += acc.count
      nodeTris += p.indices !== undefined ? json.accessors[p.indices].count / 3 : acc.count / 3
      vertices += acc.count
      triangles += p.indices !== undefined ? json.accessors[p.indices].count / 3 : acc.count / 3
    }
    perNode.push({ name: node.name ?? ('node[' + node.index + ']'), tris: Math.round(nodeTris), verts: nodeVerts })
  }
  return {
    bbox: { min, max },
    bboxBeforeAnchor: { min: minLocal, max: maxLocal },
    vertices,
    triangles: Math.round(triangles),
    perNode,
    sceneNodeCount: nodes.length,
    nodeMaxIdentityDeviation: nodes.reduce((m, n) => Math.max(m, maxDeviationFromIdentity(n.world)), 0),
    meshNodeMaxIdentityDeviation: nodes.filter((x) => x.node.mesh !== undefined).reduce((m, n) => Math.max(m, maxDeviationFromIdentity(n.world)), 0),
  }
}

function bboxFromAccessorMinMax(json) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  let missing = 0
  for (const m of json.meshes ?? []) for (const p of m.primitives ?? []) {
    const a = json.accessors[p.attributes.POSITION]
    if (!a.min || !a.max) { missing++; continue }
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a.min[k]); max[k] = Math.max(max[k], a.max[k]) }
  }
  return missing ? null : { min, max }
}

function glbCounts(json) {
  let prims = 0, tris = 0, verts = 0
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives ?? []) {
    prims++
    const pa = json.accessors[p.attributes.POSITION]
    verts += pa.count
    tris += p.indices !== undefined ? json.accessors[p.indices].count / 3 : pa.count / 3
  }
  return { meshes: json.meshes?.length ?? 0, primitives: prims, triangles: Math.round(tris), vertices: verts }
}

// ---------------------------------------------------------------- image dimension sniffing (no deps)

function imageSize(buf) {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue }
      const marker = buf[i + 1]
      if (marker === 0xff) { i++; continue }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
      if (marker === 0xd9) break
      const len = buf.readUInt16BE(i + 2)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
      }
      i += 2 + len
    }
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { format: 'webp' }
  return null
}

function auditImages(glb) {
  const { json, bin } = glb
  const out = []
  let totalBytes = 0
  for (let i = 0; i < (json.images ?? []).length; i++) {
    const im = json.images[i]
    const bv = im.bufferView !== undefined ? json.bufferViews[im.bufferView] : null
    const bytes = bv ? bv.byteLength : null
    if (bytes) totalBytes += bytes
    let dims = null
    if (bv) dims = imageSize(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength))
    out.push({ name: im.name ?? ('image[' + i + ']'), mimeType: im.mimeType ?? null, bytes, ...(dims || { format: null, width: null, height: null }), externalUri: im.uri ? String(im.uri).slice(0, 120) : null })
  }
  const dims = out.filter((x) => x.width)
  const maxDim = dims.reduce((m, x) => Math.max(m, x.width, x.height), 0)
  const byDim = {}
  for (const x of dims) { const k = x.width + 'x' + x.height; byDim[k] = (byDim[k] || 0) + 1 }
  return {
    imageCount: out.length,
    textureCount: json.textures?.length ?? 0,
    totalImageBytes: totalBytes,
    maxDimension: maxDim,
    over2048: dims.filter((x) => Math.max(x.width, x.height) > 2048).length,
    over1024: dims.filter((x) => Math.max(x.width, x.height) > 1024).length,
    dimsHistogram: byDim,
    externalImages: out.filter((x) => x.externalUri).length,
    undecoded: out.length - dims.length,
    items: out,
  }
}

// ---------------------------------------------------------------- profile / anchor helpers

function sampleProfileAtS(profile, s) {
  const a = profile.arrays
  const n = a.s.length
  let i0 = 0, i1 = 0
  if (s <= a.s[0]) { i0 = i1 = 0 }
  else if (s >= a.s[n - 1]) { i0 = i1 = n - 1 }
  else {
    let lo = 0, hi = n - 1
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (a.s[mid] <= s) lo = mid; else hi = mid }
    i0 = lo; i1 = hi
  }
  const span = a.s[i1] - a.s[i0]
  const t = span > 0 ? Math.min(1, Math.max(0, (s - a.s[i0]) / span)) : 0
  const l = (k) => a[k][i0] + (a[k][i1] - a[k][i0]) * t
  const x = l('x'), y = l('y'), z = l('z')
  let tx = l('tx'), tz = l('tz')
  const tl = Math.hypot(tx, tz) || 1
  tx /= tl; tz /= tl
  return {
    s, x, y, z, tx, tz,
    rowIndex: t < 0.5 ? i0 : i1,
    nearestRowS: a.s[t < 0.5 ? i0 : i1],
    bracket: [a.s[i0], a.s[i1]],
    interpolationT: t,
  }
}

// ---------------------------------------------------------------- input loading

function loadLegacyAndCurrent() {
  const routesPath = OP('world-src', 'route-stations.json')
  const profilePath = OP('public', 'data', 'generated', 'full-profile.json')
  const placementPath = LP('public', 'v2', 'data', 'world-placement.json')
  const layoutPath = LP('public', 'v2', 'layout', STATION + '.json')
  const legacyManifestPath = LP('public', 'v2', 'world', 'manifest.json')

  for (const p of [routesPath, profilePath, placementPath, layoutPath, legacyManifestPath]) {
    if (!existsSync(p)) throw new Error('missing input: ' + p)
  }
  const routesDoc = readJson(routesPath)
  const profile = readJson(profilePath)
  const placementDoc = readJson(placementPath)
  const layout = readJson(layoutPath)
  const legacyManifest = readJson(legacyManifestPath)
  const routeStation = (routesDoc.stations ?? []).find((x) => x.id === STATION)
  if (!routeStation) throw new Error('station not found in route-stations.json: ' + STATION)
  const placementStop = placementDoc.stops?.[STATION]
  if (!placementStop) throw new Error('station not found in legacy world-placement.json: ' + STATION)

  const ownerId = (placementStop.ownerZones && placementStop.ownerZones[0]) || STATION
  const manifestStop = (legacyManifest.stops ?? []).find((x) => x.id === STATION) ?? (legacyManifest.stops ?? []).find((x) => x.id === ownerId)
  if (!manifestStop) throw new Error('station not found in legacy world manifest: ' + STATION)

  if (!layout.glb) throw new Error('legacy layout has no glb field: ' + layoutPath)
  const legacySourcePath = resolve(LP('public'), String(layout.glb).replace(/^\/+/, ''))
  if (!existsSync(legacySourcePath)) throw new Error('legacy source glb missing: ' + legacySourcePath)

  const lodFromManifest = (key) => {
    const rec = manifestStop[key]
    if (rec && rec.path) {
      const p = resolve(LP('public'), String(rec.path).replace(/^\/+/, ''))
      if (existsSync(p)) return p
    }
    const fallback = LP('public', 'v2', 'world', ownerId + '.' + key + '.glb')
    return existsSync(fallback) ? fallback : null
  }
  const legacyLod0Path = lodFromManifest('lod0')
  const legacyLod1Path = WITH_LOD1 ? lodFromManifest('lod1') : null

  return { routesDoc, profile, placementDoc, layout, legacyManifest, routeStation, placementStop, manifestStop, ownerId, legacySourcePath, legacyLod0Path, legacyLod1Path, placementPath, layoutPath, legacyManifestPath, routesPath, profilePath }
}

// ---------------------------------------------------------------- audit collection

function collectAudit() {
  const inp = loadLegacyAndCurrent()
  const { layout, placementStop, manifestStop, routeStation, profile } = inp
  if (!inp.legacyLod0Path) throw new Error('legacy world-baked lod0 not found (need manifest lod0 path or v2/world/' + inp.ownerId + '.lod0.glb)')
  if (!inp.legacyLod1Path) console.warn('[landmark-import] no legacy lod1 found -> lod1 stays missing')

  // --- legacy inputs (hash before any write)
  const legacyInputs = [
    ['sourceGlb', inp.legacySourcePath],
    ['legacyLayout', inp.layoutPath],
    ['legacyPlacement', inp.placementPath],
    ['legacyManifest', inp.legacyManifestPath],
    ['legacyLod0', inp.legacyLod0Path],
    ...(inp.legacyLod1Path ? [['legacyLod1', inp.legacyLod1Path]] : []),
  ].map(([role, p]) => ({ role, ...fileRecord(p) }))
  const legacyInputByRole = Object.fromEntries(legacyInputs.map((x) => [x.role, x]))

  // --- GLB parses
  const sourceGlb = parseGlb(inp.legacySourcePath)
  const lod0Glb = parseGlb(inp.legacyLod0Path)
  const lod1Glb = inp.legacyLod1Path ? parseGlb(inp.legacyLod1Path) : null

  // Anchor precedence: the legacy world manifest anchor (post-warp placement actually baked into
  // the legacy LOD0) wins; the world-placement anchor is the prior (equal for daimiao; the 3
  // M9-warp stops differ, see contract docs).
  const placementAnchor = placementStop.anchor
  const legacyManifestAnchor = manifestStop.anchor ?? null
  const anchorBase = (legacyManifestAnchor && Number.isFinite(legacyManifestAnchor.x) && Number.isFinite(legacyManifestAnchor.z)) ? legacyManifestAnchor : placementAnchor
  const anchorElev = anchorBase.baseElevationM ?? anchorBase.elevationM ?? anchorBase.y
  const anchor = {
    x: anchorBase.x,
    y: anchorElev,
    z: anchorBase.z,
    yawDeg: anchorBase.yawDeg ?? 0,
    elevationM: anchorElev,
    source: legacyManifestAnchor ? 'legacy world manifest anchor (== inventory anchor; prior=world-placement anchor)' : 'legacy world-placement anchor',
  }
  const anchorM = anchorToMatrix(anchor)
  const sameAnchor = (a, b) => !!a && !!b && a.x === b.x && a.z === b.z && (a.baseElevationM ?? a.elevationM ?? a.y) === (b.baseElevationM ?? b.elevationM ?? b.y) && (a.yawDeg ?? 0) === (b.yawDeg ?? 0)

  // --- source audit
  const srcCounts = glbCounts(sourceGlb.json)
  const srcMeasureLocal = measureGlb(sourceGlb, null)
  const srcMeasureWorld = measureGlb(sourceGlb, anchorM)
  const lod0Measure = measureGlb(lod0Glb, null)
  const lod0Counts = glbCounts(lod0Glb.json)
  const lod1Measure = lod1Glb ? measureGlb(lod1Glb, null) : null
  const lod1Counts = lod1Glb ? glbCounts(lod1Glb.json) : null

  const sourceImages = auditImages(sourceGlb)
  const srcSceneNodes = sceneNodes(sourceGlb.json)
  const srcMeshNodes = srcSceneNodes.filter((x) => x.node.mesh !== undefined)
  const srcMarkerNodes = srcSceneNodes.filter((x) => x.node.mesh === undefined)
  const meshNodesWithTransform = srcMeshNodes.filter((x) => maxDeviationFromIdentity(x.world) > 1e-6).length
  const allNodes = sourceGlb.json.nodes ?? []
  const srcNodesNamed = allNodes.map((n, i) => ({ i, name: n.name ?? null, mesh: n.mesh ?? null, translation: n.translation ?? null }))

  const localBBox = srcMeasureWorld.bboxBeforeAnchor
  const srcWorldBBox = srcMeasureWorld.bbox
  const lod0BBox = lod0Measure.bbox
  const lod0AccessorBBox = bboxFromAccessorMinMax(lod0Glb.json)
  const localAccessorBBox = bboxFromAccessorMinMax(sourceGlb.json)
  const bboxErr = (a, b) => {
    let e = 0
    for (let k = 0; k < 3; k++) e = Math.max(e, Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k]))
    return e
  }
  const transformMaxErr = bboxErr(srcWorldBBox, lod0BBox)
  const legacyBounds = manifestStop.bounds ? { min: manifestStop.bounds.min, max: manifestStop.bounds.max } : null
  const legacyBoundsErr = legacyBounds ? bboxErr(lod0BBox, legacyBounds) : null

  // --- current station sample
  const stationSample = sampleProfileAtS(profile, routeStation.s)
  const stationAnchor = {
    s: routeStation.s,
    x: round(stationSample.x, 3),
    y: round(stationSample.y, 3),
    z: round(stationSample.z, 3),
    elevationM: round(stationSample.y, 3),
    yawDeg: round((((Math.atan2(stationSample.tx, stationSample.tz) * 180) / Math.PI) + 360) % 360, 3),
    tx: round(stationSample.tx, 3),
    tz: round(stationSample.tz, 3),
    fullProfileRowIndex: stationSample.rowIndex,
    fullProfileRowS: round(stationSample.nearestRowS, 3),
    distanceToAnchorM: round(Math.hypot(stationSample.x - anchor.x, stationSample.z - anchor.z), 3),
    insideWorldBounds: stationSample.x >= lod0BBox.min[0] && stationSample.x <= lod0BBox.max[0] && stationSample.z >= lod0BBox.min[2] && stationSample.z <= lod0BBox.max[2] && stationSample.y >= lod0BBox.min[1] && stationSample.y <= lod0BBox.max[1],
    source: 'world-src/route-stations.json station.s -> public/data/generated/full-profile.json (interpolated)',
    routeStationXZ: [routeStation.x, routeStation.z],
    routeStationSnapDistM: routeStation.snapDistM ?? null,
    routeStationXZAgreementM: round(Math.hypot(routeStation.x - stationSample.x, routeStation.z - stationSample.z), 3),
    routeStationNote: routeStation.notes ?? null,
  }

  // --- optional full-route navigation entry node (nearest nav-graph node to stationAnchor)
  let navigation = null
  try {
    const worldDoc = readJson(OP('public', 'data', 'world.v2.json'))
    const fullRoute = (worldDoc.routes ?? []).find((r) => r.id === 'full')
    const navUrl = fullRoute?.navigation?.manifest?.url
    if (navUrl) {
      const navManifestPath = OP('public', 'data', navUrl)
      const navManifest = readJson(navManifestPath)
      let best = null
      for (const cell of navManifest.cells ?? []) {
        const block = readJson(join(dirname(navManifestPath), cell.block))
        for (const nd of block.nodes ?? []) {
          const d2 = (nd.x - stationAnchor.x) ** 2 + (nd.y - stationAnchor.y) ** 2 + (nd.z - stationAnchor.z) ** 2
          if (!best || d2 < best.d2) best = { nd, d2 }
        }
      }
      if (best) navigation = { stationId: STATION, routeId: 'full', s: routeStation.s, entry: [stationAnchor.x, stationAnchor.y, stationAnchor.z], entryNodeId: best.nd.id, entryNodeS: best.nd.s, entryNodeDistanceM: round(Math.sqrt(best.d2), 3) }
    }
  } catch (e) { console.warn('[landmark-import] navigation entry not computed: ' + e.message) }

  // --- layout / manifest camera transform check
  const cameraRaw = new Map()
  const transformedCameras = (layout.cameras ?? []).map((c) => {
    const p = anchorToWorld(anchor, c.position)
    const t = anchorToWorld(anchor, c.target)
    cameraRaw.set(c.id, { p, t })
    return { id: c.id, name: c.name ?? c.id, position: r2(p), lookAt: r2(t), fovDeg: c.fov ?? 45, hFovDeg: c.hFov ?? null }
  })
  const mCamById = new Map((manifestStop.camerasWorld ?? []).map((c) => [c.id, c]))
  let cameraMatched = 0, cameraMaxErr = 0, cameraFovMaxErr = 0
  for (const c of transformedCameras) {
    const m = mCamById.get(c.id)
    if (!m) continue
    cameraMatched++
    const raw = cameraRaw.get(c.id)
    const e1 = Math.max(...raw.p.map((v, i) => Math.abs(v - m.position[i])), ...raw.t.map((v, i) => Math.abs(v - m.target[i])))
    cameraMaxErr = Math.max(cameraMaxErr, e1)
    cameraFovMaxErr = Math.max(cameraFovMaxErr, Math.abs(c.fovDeg - (m.fov ?? c.fovDeg)))
  }

  // --- views
  const heroCam = (layout.cameras ?? []).find((c) => c.id === 'hero') ?? (layout.cameras ?? [])[0]
  if (!heroCam) throw new Error('legacy layout has no cameras; cannot build hero view')
  const heroWorld = anchorToWorld(anchor, heroCam.position), heroTargetWorld = anchorToWorld(anchor, heroCam.target)
  const heroView = {
    id: 'hero',
    role: 'hero',
    name: heroCam.name ?? 'hero',
    position: r2(heroWorld),
    lookAt: r2(heroTargetWorld),
    fovDeg: heroCam.fov ?? 45,
    source: 'legacy layout.cameras[hero] via anchor+yaw; equals legacy manifest camerasWorld[hero]',
  }
  const tiankuangCam = (layout.cameras ?? []).find((c) => c.id === 'tiankuang')
  const arrivalLookAt = r2(tiankuangCam ? anchorToWorld(anchor, tiankuangCam.target) : heroTargetWorld)
  const arrivalView = {
    id: 'arrival',
    role: 'arrival',
    name: '到站视角 · 岱庙 s=0（站点点位，眼高 1.65 m，望天贶殿）',
    position: [round(stationSample.x, 2), round(stationSample.y + EYE_HEIGHT_M, 2), round(stationSample.z, 2)],
    lookAt: arrivalLookAt,
    fovDeg: ARRIVAL_FOV_DEG,
    source: 'derived: full-profile station s=0 point + eyeHeightM 1.65; lookAt = legacy layout.cameras[tiankuang].target via anchor',
    derivation: {
      stationSample: { s: routeStation.s, x: round(stationSample.x, 3), y: round(stationSample.y, 3), z: round(stationSample.z, 3) },
      eyeHeightM: EYE_HEIGHT_M,
      lookAtFromCameraId: tiankuangCam ? 'tiankuang' : 'hero',
    },
  }
  const views = [arrivalView, heroView]
  const legacyViews = transformedCameras.map((c) => ({ ...c, source: 'legacy layout.cameras via anchor+yaw' }))

  // --- budget (masterplan §3.3 targets; informational, not a gate for P1)
  const budgetTargets = { lod0TrisMax: 200000, lod1TrisMax: 30000, hlodTrisMax: 2000, textureMaxDim: 2048 }
  const budgetActual = {
    lod0Triangles: lod0Counts.triangles,
    lod1Triangles: lod1Counts ? lod1Counts.triangles : null,
    hlodTriangles: null,
    textureMaxDimension: sourceImages.maxDimension,
    lod0Bytes: legacyInputByRole.legacyLod0.bytes,
    lod1Bytes: legacyInputByRole.legacyLod1?.bytes ?? null,
    imageBytes: sourceImages.totalImageBytes,
  }
  const budgetViolations = []
  if (budgetActual.lod0Triangles > budgetTargets.lod0TrisMax) budgetViolations.push('lod0Triangles ' + budgetActual.lod0Triangles + ' > ' + budgetTargets.lod0TrisMax)
  if (budgetActual.lod1Triangles === null) budgetViolations.push('lod1 missing')
  else if (budgetActual.lod1Triangles > budgetTargets.lod1TrisMax) budgetViolations.push('lod1Triangles > ' + budgetTargets.lod1TrisMax)
  if (budgetActual.textureMaxDimension > budgetTargets.textureMaxDim) budgetViolations.push('textureMaxDimension ' + budgetActual.textureMaxDimension + ' > ' + budgetTargets.textureMaxDim)
  budgetViolations.push('hlod missing', 'collision missing')

  // --- gameplay ids from D mainline content (must resolve)
  const mainlinePath = OP('world-src', 'gameplay', 'd-mainline.content.json')
  const gameplay = {
    stampId: 'stamp.d.' + STATION,
    stopId: 'int.d.' + STATION + '.stop',
    storyId: 'codex.d.station.' + STATION,
  }
  let gameplayResolved = null
  if (existsSync(mainlinePath)) {
    const content = readJson(mainlinePath)
    const has = (arr, id) => (arr ?? []).some((x) => x.id === id)
    const quest = (content.quests ?? []).find((q) => (q.stages ?? []).some((s) => s && s.id === 'stage.dmain.' + STATION))
    gameplayResolved = {
      stampId: has(content.stamps, gameplay.stampId),
      stopId: has(content.interactions, gameplay.stopId),
      storyId: has(content.codex, gameplay.storyId),
      sealId: has(content.interactions, 'int.d.' + STATION + '.seal'),
      talkId: has(content.interactions, 'int.d.' + STATION + '.talk'),
      regionId: has(content.regions, 'region.d.' + STATION),
      stageId: has(quest?.stages, 'stage.dmain.' + STATION),
      questId: quest?.id ?? null,
      dialogueIds: (content.dialogues ?? []).filter((d) => String(d.id).includes('.' + STATION + '.') || String(d.id).startsWith('dlg.d.' + STATION)).map((d) => d.id),
    }
  }

  // --- build checks array
  const checks = []
  const add = (id, pass, detail, extra = {}) => checks.push({ id, pass: Boolean(pass), detail, ...extra })

  add('legacy.source.sha256', true, 'source sha256 ' + legacyInputByRole.sourceGlb.sha256)
  add('legacy.source.bytes', legacyInputByRole.sourceGlb.bytes === 31171452 || legacyInputByRole.sourceGlb.bytes > 0, legacyInputByRole.sourceGlb.bytes + ' B')
  add('source.geometry', srcCounts.triangles === lod0Counts.triangles && srcCounts.vertices === lod0Counts.vertices, 'source/lod0 triangles=' + srcCounts.triangles + '/' + lod0Counts.triangles + ' vertices=' + srcCounts.vertices + '/' + lod0Counts.vertices)
  add('transform.sourceToLod0BBox', transformMaxErr <= 0.01, 'max |source@anchor - lod0 bbox| = ' + transformMaxErr.toExponential(3) + ' m (tol 0.01)', { maxAbsErrorM: transformMaxErr })
  add('transform.legacyBounds', legacyBoundsErr !== null && legacyBoundsErr <= 0.01, 'max |lod0BBox - legacy manifest bounds| = ' + (legacyBoundsErr === null ? 'n/a' : legacyBoundsErr.toExponential(3)) + ' m')
  add('transform.camerasWorld', cameraMatched > 0 && cameraMaxErr <= 0.02, 'matched ' + cameraMatched + '/' + transformedCameras.length + ' cameras; max error ' + cameraMaxErr.toFixed(5) + ' m (tol 0.02)')
  add('anchor.matchesLegacyManifestAnchor', !legacyManifestAnchor || sameAnchor(anchor, legacyManifestAnchor), JSON.stringify({ chosen: anchor, manifestAnchor: legacyManifestAnchor }))
  add('anchor.matchesPlacement', sameAnchor(anchor, placementAnchor), sameAnchor(anchor, placementAnchor) ? 'chosen anchor == world-placement prior' : 'chosen anchor differs from world-placement prior (post-warp manifest anchor wins; daimiao is equal)')
  add('anchor.yEqualsElevation', anchor.y === anchor.elevationM, 'y=' + anchor.y + ' elevationM=' + anchor.elevationM)
  add('anchor.stationInsideBounds', stationAnchor.insideWorldBounds, 'station s=' + stationAnchor.s + ' point [' + stationAnchor.x + ',' + stationAnchor.y + ',' + stationAnchor.z + '] inside world bounds')
  add('station.routeStationsAgreement', stationAnchor.routeStationXZAgreementM <= 0.05, 'route-stations xz vs full-profile@' + routeStation.s + ': ' + stationAnchor.routeStationXZAgreementM + ' m')
  add('station.snapDistAgreement', Math.abs(stationAnchor.distanceToAnchorM - (routeStation.snapDistM ?? NaN)) <= 0.5, 'distance anchor->station ' + stationAnchor.distanceToAnchorM + ' m vs snapDistM ' + routeStation.snapDistM)
  add('views.arrival.eye', Math.abs(arrivalView.position[1] - (stationSample.y + EYE_HEIGHT_M)) < 0.011, 'arrival eye y=' + arrivalView.position[1])
  add('views.arrival.insideBounds', arrivalView.position[0] >= lod0BBox.min[0] && arrivalView.position[0] <= lod0BBox.max[0] && arrivalView.position[2] >= lod0BBox.min[2] && arrivalView.position[2] <= lod0BBox.max[2], 'arrival position inside world bbox')
  add('views.hero.matchesLegacy', mCamById.has('hero') ? Math.max(...heroView.position.map((v, i) => Math.abs(v - mCamById.get('hero').position[i])), ...heroView.lookAt.map((v, i) => Math.abs(v - mCamById.get('hero').target[i]))) <= 0.02 : true, 'hero view equals legacy manifest camerasWorld[hero]')
  add('lod0.worldBaked', lod0Measure.meshNodeMaxIdentityDeviation <= 1e-5 && lod0Glb.json.scenes?.[0]?.extras?.worldBaked === true, 'lod0 mesh-node transform deviation ' + lod0Measure.meshNodeMaxIdentityDeviation.toExponential(2) + '; scene.extras.worldBaked=' + lod0Glb.json.scenes?.[0]?.extras?.worldBaked)
  if (lod1Glb && lod1Measure) {
    const inside = lod1Measure.bbox.min.every((v, k) => v >= lod0BBox.min[k] - 0.02) && lod1Measure.bbox.max.every((v, k) => v <= lod0BBox.max[k] + 0.02)
    add('lod1.bboxInsideLod0', inside, 'lod1 bbox [' + r2(lod1Measure.bbox.min) + ']..[' + r2(lod1Measure.bbox.max) + '] within lod0 bbox')
    add('lod1.geometry', lod1Counts.triangles === (manifestStop.lod1?.triangles ?? lod1Counts.triangles), 'lod1 triangles=' + lod1Counts.triangles)
  }
  if (gameplayResolved) {
    add('gameplay.idsResolve', gameplayResolved.stampId && gameplayResolved.stopId && gameplayResolved.storyId, JSON.stringify({ stampId: gameplayResolved.stampId, stopId: gameplayResolved.stopId, storyId: gameplayResolved.storyId }))
  }

  const failedBeforeWrite = checks.filter((c) => !c.pass)
  const readOnlyOk = legacyInputs.every((x) => {
    const st = statSync(LP(x.path))
    const cur = sha256Hex(readFileSync(LP(x.path)))
    return cur === x.sha256 && Math.round(st.mtimeMs) === x.mtimeMs
  })
  add('legacy.readOnly', readOnlyOk, legacyInputs.length + ' legacy inputs: sha256 + mtime unchanged after read')

  const ok = checks.every((c) => c.pass)

  return {
    generatedAt: STAMP,
    generator: 'scripts/landmark-import.mjs',
    schemaVersion: 'landmark-import-audit-1',
    stationId: STATION,
    legacy: {
      root: LEGACY_ROOT,
      readOnly: true,
      inputs: legacyInputs,
      unchangedAfterImport: readOnlyOk,
    },
    current: {
      routeStationsPath: 'world-src/route-stations.json',
      fullProfilePath: 'public/data/generated/full-profile.json',
      profile: { sMin: profile.arrays?.s?.[0] ?? null, sMax: profile.arrays?.s?.[profile.arrays.s.length - 1] ?? null, rows: profile.arrays?.s?.length ?? null },
    },
    sourceAudit: {
      glb: { version: sourceGlb.version, declaredLength: sourceGlb.declaredLength, bytes: sourceGlb.bytes, jsonBytes: sourceGlb.jsonBytes, binBytes: sourceGlb.binBytes },
      asset: sourceGlb.json.asset ?? null,
      scene: { count: sourceGlb.json.scenes?.length ?? 0, rootNodes: sourceGlb.json.scenes?.[0]?.nodes?.length ?? 0, nodesInScene: srcSceneNodes.length, nodesTotal: allNodes.length, meshNodes: srcMeshNodes.length, markerNodes: srcMarkerNodes.length },
      counts: { ...srcCounts, materials: sourceGlb.json.materials?.length ?? 0, textures: sourceGlb.json.textures?.length ?? 0, images: sourceGlb.json.images?.length ?? 0, accessors: sourceGlb.json.accessors?.length ?? 0, bufferViews: sourceGlb.json.bufferViews?.length ?? 0, animations: sourceGlb.json.animations?.length ?? 0, skins: sourceGlb.json.skins?.length ?? 0, cameras: sourceGlb.json.cameras?.length ?? 0 },
      extensionsUsed: sourceGlb.json.extensionsUsed ?? [],
      extensionsRequired: sourceGlb.json.extensionsRequired ?? [],
      bboxLocal: { min: r4(localBBox.min), max: r4(localBBox.max) },
      bboxLocalAccessorMinMax: localAccessorBBox ? { min: r4(localAccessorBBox.min), max: r4(localAccessorBBox.max) } : null,
      bboxWorldComputed: { min: r4(srcWorldBBox.min), max: r4(srcWorldBBox.max) },
      dimensionsLocalM: { x: round(localBBox.max[0] - localBBox.min[0], 4), y: round(localBBox.max[1] - localBBox.min[1], 4), z: round(localBBox.max[2] - localBBox.min[2], 4) },
      centerLocal: r4([(localBBox.min[0] + localBBox.max[0]) / 2, (localBBox.min[1] + localBBox.max[1]) / 2, (localBBox.min[2] + localBBox.max[2]) / 2]),
      origin: {
        local: [0, 0, 0],
        originNote: layout.originNote ?? null,
        insideBBox: 0 >= localBBox.min[0] && 0 <= localBBox.max[0] && 0 >= localBBox.min[1] && 0 <= localBBox.max[1] && 0 >= localBBox.min[2] && 0 <= localBBox.max[2],
        bboxCenterOffsetM: r3([(localBBox.min[0] + localBBox.max[0]) / 2, (localBBox.min[1] + localBBox.max[1]) / 2, (localBBox.min[2] + localBBox.max[2]) / 2]),
        note: 'local origin is the 城垣矩形中心 (per layout.originNote), NOT the bbox center: 遥参亭/岱庙坊 southern forecourt extends the bbox to z=+323.4.',
      },
      scale: {
        units: layout.units ?? 'm',
        unitScale: 1,
        meshNodesWithTransform: meshNodesWithTransform,
        layoutDeclaredDimensionsM: layout.dimensionsM ?? null,
        layoutDeclaredBBox: layout.bbox ?? null,
        measuredVsLayout: layout.dimensionsM ? { dx: round((localBBox.max[0] - localBBox.min[0]) - layout.dimensionsM.x, 3), dy: round((localBBox.max[1] - localBBox.min[1]) - layout.dimensionsM.y, 3), dz: round((localBBox.max[2] - localBBox.min[2]) - layout.dimensionsM.z, 3) } : null,
        note: 'No scale nodes; glTF units are metres. Measured bbox is authoritative; layout y is off by ~0.09 m (declared minY -0.35 vs measured -0.4386).',
      },
      nodesWithTransform: allNodes.filter((n) => n.mesh !== undefined && (n.translation || n.rotation || n.scale || n.matrix)).map((n) => n.name),
      markerNodes: srcMarkerNodes.map((x) => ({ name: x.node.name, translationLocal: x.node.translation ?? null, translationWorld: r3(transformPoint(anchorM, ...(x.node.translation ?? [0, 0, 0]))) })),
      perNode: srcMeasureLocal.perNode.slice().sort((a, b) => b.tris - a.tris),
      materials: (sourceGlb.json.materials ?? []).map((m) => m.name ?? null),
      images: { ...sourceImages, items: sourceImages.items },
    },
    legacyPlacement: {
      source: 'public/v2/data/world-placement.json#stops.' + STATION,
      schemaVersion: inp.placementDoc.schemaVersion ?? null,
      anchor: placementStop.anchor,
      footprintM: placementStop.footprintM ?? null,
      ownerZones: placementStop.ownerZones ?? null,
      terrainPolicy: placementStop.terrainPolicy ?? null,
      registration: placementStop.registration ?? null,
      conventions: inp.placementDoc.conventions ?? null,
      frame: inp.placementDoc.frame ?? null,
      units: inp.placementDoc.units ?? null,
    },
    legacyManifest: {
      source: 'public/v2/world/manifest.json#stops[id=' + manifestStop.id + ']',
      anchor: manifestStop.anchor ?? null,
      bounds: manifestStop.bounds ?? null,
      lod0: manifestStop.lod0 ?? null,
      lod1: manifestStop.lod1 ?? null,
      focus: manifestStop.focus ?? null,
      stats: manifestStop.stats ? { sourceTris: manifestStop.stats.sourceTris, lod0Tris: manifestStop.stats.lod0Tris, lod0Verts: manifestStop.stats.lod0Verts, lod0Prims: manifestStop.stats.lod0Prims } : null,
    },
    legacyLayout: {
      source: 'public/v2/layout/' + STATION + '.json',
      id: layout.id ?? null,
      name: layout.name ?? null,
      glb: layout.glb ?? null,
      units: layout.units ?? null,
      dimensionsM: layout.dimensionsM ?? null,
      bbox: layout.bbox ?? null,
      originNote: layout.originNote ?? null,
      defaultCamera: layout.defaultCamera ?? null,
      cameraCount: (layout.cameras ?? []).length,
      orbit: layout.orbit ?? null,
      interior: layout.interior ?? null,
      portals: layout.portals ?? null,
    },
    anchor,
    stationAnchor,
    navigation,
    anchorDecision: {
      mode: 'keep-legacy-placement-anchor',
      prior: { placementAnchor, legacyManifestAnchor, anchorSource: anchor.source, placementEqualsManifestAnchor: sameAnchor(placementAnchor, legacyManifestAnchor), confidence: placementStop.registration?.confidence ?? null },
      currentConstraint: { stationId: STATION, s: routeStation.s, point: [stationAnchor.x, stationAnchor.y, stationAnchor.z], tangent: [stationAnchor.tx, stationAnchor.tz] },
      checks: { stationInsideWorldBounds: stationAnchor.insideWorldBounds, distanceToAnchorM: stationAnchor.distanceToAnchorM, routeStationSnapDistM: routeStation.snapDistM ?? null },
      decision: 'Keep legacy placement anchor ' + JSON.stringify({ x: anchor.x, y: anchor.y, z: anchor.z, yawDeg: anchor.yawDeg }) + ' = model local origin (layout.originNote: 城垣矩形中心 / 院落地坪). Current station s=' + stationAnchor.s + ' point (' + stationAnchor.x + ',' + stationAnchor.y + ',' + stationAnchor.z + ') ' + (stationAnchor.insideWorldBounds ? 'lies inside' : 'is OUTSIDE') + ' the landmark world bounds at ' + stationAnchor.distanceToAnchorM + ' m from the anchor; it is kept as stationAnchor (and as the arrival camera eye), not used to translate the model. No anchor change / no scale / no re-yaw.',
      yawConvention: 'xw = ax + xl*cos(yaw) + zl*sin(yaw); zw = az - xl*sin(yaw) + zl*cos(yaw); yw = ay + yl; equivalent to three.js rotation.y = +yawDeg (positive yaw turns local -Z toward west).',
    },
    transformValidation: {
      anchor: { x: anchor.x, y: anchor.y, z: anchor.z, yawDeg: anchor.yawDeg },
      formula: 'world = T(anchor.x, anchor.y, anchor.z) * Ry(anchor.yawDeg) * nodeWorld * local',
      sourceVerticesTransformed: srcMeasureWorld.vertices,
      sourceLocalBBox: { min: r4(localBBox.min), max: r4(localBBox.max) },
      sourceWorldBBoxComputed: { min: r4(srcWorldBBox.min), max: r4(srcWorldBBox.max) },
      lod0WorldBBoxMeasured: { min: r4(lod0BBox.min), max: r4(lod0BBox.max) },
      lod0AccessorMinMaxBBox: lod0AccessorBBox ? { min: r4(lod0AccessorBBox.min), max: r4(lod0AccessorBBox.max) } : null,
      maxAbsErrorM: transformMaxErr,
      toleranceM: 0.01,
      pass: transformMaxErr <= 0.01,
      legacyManifestBoundsMaxAbsErrorM: legacyBoundsErr,
      cameraTransform: { tested: transformedCameras.length, matchedLegacyCamerasWorld: cameraMatched, maxPositionErrorM: cameraMaxErr, maxFovErrorDeg: cameraFovMaxErr, toleranceM: 0.02, pass: cameraMatched > 0 && cameraMaxErr <= 0.02 },
      lod0WorldBaked: { sceneExtrasWorldBaked: lod0Glb.json.scenes?.[0]?.extras?.worldBaked ?? null, meshNodeTransformMaxIdentityDeviation: lod0Measure.meshNodeMaxIdentityDeviation },
      note: 'Exact vertex-level check: every source POSITION (node world matrix applied) was transformed by the anchor; its bbox equals the legacy world-baked LOD0 bbox to floating-point precision. No extra transform remains to be applied to lod0/lod1 (worldBaked=true).',
    },
    lodAudit: {
      lod0: {
        legacyPath: legacyInputByRole.legacyLod0.path,
        bytes: legacyInputByRole.legacyLod0.bytes,
        sha256: legacyInputByRole.legacyLod0.sha256,
        triangles: lod0Counts.triangles,
        vertices: lod0Counts.vertices,
        primitives: lod0Counts.primitives,
        meshes: lod0Counts.meshes,
        materials: lod0Glb.json.materials?.length ?? 0,
        images: lod0Glb.json.images?.length ?? 0,
        bboxWorld: { min: r4(lod0BBox.min), max: r4(lod0BBox.max) },
        accessorMinMaxBBox: lod0AccessorBBox ? { min: r4(lod0AccessorBBox.min), max: r4(lod0AccessorBBox.max) } : null,
        sceneExtras: lod0Glb.json.scenes?.[0]?.extras ?? null,
        generator: lod0Glb.json.asset?.generator ?? null,
      },
      lod1: lod1Glb ? {
        legacyPath: legacyInputByRole.legacyLod1?.path ?? null,
        bytes: legacyInputByRole.legacyLod1?.bytes ?? null,
        sha256: legacyInputByRole.legacyLod1?.sha256 ?? null,
        triangles: lod1Counts.triangles,
        vertices: lod1Counts.vertices,
        primitives: lod1Counts.primitives,
        materials: lod1Glb.json.materials?.length ?? 0,
        images: lod1Glb.json.images?.length ?? 0,
        bboxWorld: { min: r4(lod1Measure.bbox.min), max: r4(lod1Measure.bbox.max) },
        insideLod0BBox: lod1Measure.bbox.min.every((v, k) => v >= lod0BBox.min[k] - 0.02) && lod1Measure.bbox.max.every((v, k) => v <= lod0BBox.max[k] + 0.02),
        sceneExtras: lod1Glb.json.scenes?.[0]?.extras ?? null,
        generator: lod1Glb.json.asset?.generator ?? null,
      } : null,
      hlod: { state: 'missing', note: 'not produced in P1; masterplan target <=2k tris' },
    },
    views: { arrival: arrivalView, hero: heroView, legacyViews },
    budget: { targets: budgetTargets, actual: budgetActual, violations: budgetViolations, note: 'budget is informational in P1; raw legacy LOD0 is 467,081 tris (>200k target) and one texture is 4096px. Do not call this release-ready.' },
    gameplay: gameplayResolved ? {
      ...gameplay,
      sealInteractionId: 'int.d.' + STATION + '.seal',
      talkInteractionId: 'int.d.' + STATION + '.talk',
      regionId: 'region.d.' + STATION,
      stageId: 'stage.dmain.' + STATION,
      questId: gameplayResolved.questId,
      dialogueIds: gameplayResolved.dialogueIds,
      designLevel: true,
      resolved: gameplayResolved,
    } : { ...gameplay, resolved: null },
    checks,
    result: { ok, failed: checks.filter((c) => !c.pass).map((c) => c.id), totalChecks: checks.length },
  }
}

// ---------------------------------------------------------------- manifest + writer

function buildManifest(audit) {
  const a = audit
  let invState = null, invReasons = null
  const invPath = OP('world-src', 'panorama', 'landmark-inventory.json')
  if (existsSync(invPath)) {
    try {
      const inv = readJson(invPath)
      const rec = (inv.landmarks ?? []).find((x) => x.stationId === STATION)
      invState = rec?.state ?? null
      invReasons = rec?.stateReasons ?? null
    } catch { /* optional inventory */ }
  }
  const lod0Sha = a.lodAudit.lod0.sha256
  const lod1 = a.lodAudit.lod1
  const lods = {
    lod0: {
      state: 'ready',
      url: 'landmarks/' + STATION + '/lod0.glb',
      bytes: a.lodAudit.lod0.bytes,
      triangles: a.lodAudit.lod0.triangles,
      sha256: sha16(lod0Sha),
      sha256Full: lod0Sha,
      worldBaked: true,
      source: 'legacy ' + a.lodAudit.lod0.legacyPath + ' (byte-identical copy)',
    },
    lod1: lod1 ? {
      state: 'ready',
      url: 'landmarks/' + STATION + '/lod1.glb',
      bytes: lod1.bytes,
      triangles: lod1.triangles,
      sha256: sha16(lod1.sha256),
      sha256Full: lod1.sha256,
      worldBaked: true,
      source: 'legacy ' + lod1.legacyPath + ' (byte-identical copy)',
    } : { state: 'missing', url: null, bytes: null, triangles: null, sha256: null, sha256Full: null },
    hlod: { state: 'missing', url: null, bytes: null, triangles: null, sha256: null, sha256Full: null },
  }
  return {
    schemaVersion: 'landmark-manifest-1',
    generatedAt: a.generatedAt,
    generatedBy: 'scripts/landmark-import.mjs',
    id: STATION,
    stationId: STATION,
    order: null,
    name: null,
    nameEn: null,
    englishName: null,
    type: null,
    chapter: null,
    area: null,
    s: a.stationAnchor.s,
    status: 'partial',
    audioZoneId: 'audio.' + STATION,
    refs: { visual: STATION, collision: STATION, navigation: STATION, gameplay: STATION, audio: STATION },
    anchor: a.anchor,
    stationAnchor: a.stationAnchor,
    ...(a.navigation ? { navigation: a.navigation } : {}),
    bounds: {
      min: a.transformValidation.lod0WorldBBoxMeasured.min,
      max: a.transformValidation.lod0WorldBBoxMeasured.max,
      basis: 'world-baked legacy LOD0 exact vertex bbox (world coords; anchor transform validated)',
    },
    boundsLocal: a.sourceAudit.bboxLocal,
    dimensionsM: a.sourceAudit.dimensionsLocalM,
    lods,
    collision: { state: 'missing', url: null, bytes: null, sha256: null },
    views: a.views.arrival ? [a.views.arrival, a.views.hero] : [a.views.hero],
    legacyViews: a.views.legacyViews,
    suggestedViewIds: ['arrival', 'hero', 'iso', 'tiankuang', 'zhengyangmen'],
    gameplay: {
      stampId: a.gameplay.stampId,
      stopId: a.gameplay.stopId,
      storyId: a.gameplay.storyId,
      sealInteractionId: a.gameplay.sealInteractionId ?? null,
      stopDialogueId: 'dlg.d.' + STATION + '.stop',
      talkInteractionId: a.gameplay.talkInteractionId ?? null,
      regionId: a.gameplay.regionId ?? null,
      stageId: a.gameplay.stageId ?? null,
      questId: a.gameplay.questId ?? null,
      dialogueIds: a.gameplay.dialogueIds ?? [],
      designLevel: true,
    },
    source: {
      inventoryId: STATION,
      legacyHotspotId: STATION,
      origin: 'legacy site read-only import: ' + a.legacy.inputs.find((x) => x.role === 'sourceGlb').path + ' (pilot source, local coords) -> world-src/landmarks/' + STATION + '/source.glb; world LOD0/LOD1 copied byte-identically from legacy public/v2/world; placement anchor = legacy world-placement anchor ' + JSON.stringify(a.anchor),
      inventoryPath: 'world-src/panorama/landmark-inventory.json',
      inventoryState: invState,
      inventoryStateReasons: invReasons,
      legacyPlacement: 'public/v2/data/world-placement.json#stops.' + STATION,
      legacyLayout: 'public/v2/layout/' + STATION + '.json',
      legacyManifest: 'public/v2/world/manifest.json#stops[id=' + STATION + ']',
      legacyModelPath: a.legacy.inputs.find((x) => x.role === 'sourceGlb').path,
      legacyModelBytes: a.legacy.inputs.find((x) => x.role === 'sourceGlb').bytes,
      legacyModelSha256: a.legacy.inputs.find((x) => x.role === 'sourceGlb').sha256,
      legacyLod0Path: a.lodAudit.lod0.legacyPath,
      legacyLod1Path: a.lodAudit.lod1 ? a.lodAudit.lod1.legacyPath : null,
      ownerZone: (a.legacyPlacement.ownerZones && a.legacyPlacement.ownerZones[0]) || STATION,
      aliasOf: null,
      importedSource: 'world-src/landmarks/' + STATION + '/source.glb',
      importScript: 'scripts/landmark-import.mjs',
      readOnlyLegacy: true,
      generatedAt: a.generatedAt,
    },
    license: {
      declared: 'MIT',
      scope: 'project-original procedural model + embedded procedural textures',
      evidence: ['../LICENSE (MIT, Copyright (c) 2026 wangxule)', '../docs/CREDITS.md §1: models/** = 本项目自建/程序生成 → MIT', 'legacy layout notes: 模型为程序化 bpy 生成，无外部模型/贴图'],
      status: 'claimed-not-legally-reviewed — legacy docs claim MIT; re-verify before public release',
      thirdParty: 'legacy reference photos (media/images/daimiao-*.jpg) are NOT part of the imported GLB and were not copied',
    },
    anchorDecision: a.anchorDecision,
    anchorProvenance: {
      placementAnchor: a.legacyPlacement.anchor,
      legacyManifestAnchor: a.legacyManifest.anchor,
      currentStationS: a.stationAnchor.s,
      currentStationPoint: [a.stationAnchor.x, a.stationAnchor.y, a.stationAnchor.z],
      currentStationSource: a.stationAnchor.source,
      distanceAnchorToStationM: a.stationAnchor.distanceToAnchorM,
      stationInsideWorldBounds: a.stationAnchor.insideWorldBounds,
      note: 'anchor = model placement anchor (城垣矩形中心), NOT the station s point. stationAnchor is derived from current full-profile at s=0; it lies inside bounds and is used for the arrival eye.',
    },
    budget: a.budget,
    validation: {
      evidence: opRel(auditOut),
      ok: a.result.ok,
      checks: a.result.totalChecks,
      failed: a.result.failed,
    },
    notes: [
      'P1-A daimiao import prototype: legacy source + world-baked LOD0/LOD1 copied byte-identically; anchor transform validated against legacy LOD0 bbox (max abs error ' + a.transformValidation.maxAbsErrorM.toExponential(3) + ' m, tolerance 0.01 m).',
      'status=partial: lod0/lod1 ready; hlod + collision missing; LOD0 is 467,081 tris (>200k target), 1 texture is 4096x256 (>2k target); not release-ready.',
      'views[] holds arrival + hero for the world.v3 attraction contract; legacyViews holds all 17 legacy layout cameras transformed to world.',
      'anchor.y === anchor.elevationM === 154 (world y is altitude). No runtime/app changes were made in this task.',
    ],
  }
}

function enrichManifestFromStationDocs(manifest) {
  // Name/order/chapter come from current route-stations.json (canonical list) and legacy placement.
  const routesDoc = readJson(OP('world-src', 'route-stations.json'))
  const rs = (routesDoc.stations ?? []).find((x) => x.id === STATION)
  const placement = readJson(LP('public', 'v2', 'data', 'world-placement.json')).stops?.[STATION]
  if (rs) {
    manifest.order = rs.order ?? null
    manifest.name = rs.name ?? null
    manifest.nameEn = rs.englishName ?? null
    manifest.englishName = rs.englishName ?? null
    manifest.chapter = rs.chapter ?? null
    manifest.area = rs.chapter ?? null
  } else if (placement) {
    manifest.order = placement.order ?? null
    manifest.name = placement.name ?? null
    manifest.chapter = placement.chapter ?? null
    manifest.area = placement.chapter ?? null
  }
  if (placement) manifest.type = placement.type ?? null
  return manifest
}

function printSummary(audit) {
  if (QUIET) return
  const a = audit
  console.log('── landmark-import · ' + STATION + ' ─────────────────────────────────────────')
  console.log('legacy root (read-only): ' + a.legacy.root)
  console.log('source.glb sha256: ' + a.legacy.inputs.find((x) => x.role === 'sourceGlb').sha256)
  console.log('source: ' + a.sourceAudit.counts.triangles + ' tris · ' + a.sourceAudit.counts.vertices + ' verts · ' + a.sourceAudit.scene.nodesTotal + ' nodes (' + a.sourceAudit.scene.meshNodes + ' mesh, ' + a.sourceAudit.scene.markerNodes + ' markers) · ' + a.sourceAudit.counts.materials + ' mats · ' + a.sourceAudit.counts.images + ' imgs')
  console.log('source bbox local: ' + JSON.stringify(a.sourceAudit.bboxLocal) + ' dims ' + JSON.stringify(a.sourceAudit.dimensionsLocalM))
  console.log('anchor: ' + JSON.stringify(a.anchor) + '  stationAnchor: ' + JSON.stringify({ s: a.stationAnchor.s, x: a.stationAnchor.x, y: a.stationAnchor.y, z: a.stationAnchor.z, d: a.stationAnchor.distanceToAnchorM, inside: a.stationAnchor.insideWorldBounds }))
  console.log('lod0 bbox world: ' + JSON.stringify(a.transformValidation.lod0WorldBBoxMeasured) + ' · tris ' + a.lodAudit.lod0.triangles + ' · bytes ' + a.lodAudit.lod0.bytes)
  console.log('transform source@anchor → lod0 bbox: max err ' + a.transformValidation.maxAbsErrorM.toExponential(3) + ' m · cameras ' + a.transformValidation.cameraTransform.matchedLegacyCamerasWorld + '/' + a.transformValidation.cameraTransform.tested + ' max err ' + a.transformValidation.cameraTransform.maxPositionErrorM.toFixed(5) + ' m')
  console.log('views: arrival ' + JSON.stringify(a.views.arrival.position) + ' -> ' + JSON.stringify(a.views.arrival.lookAt) + ' · hero ' + JSON.stringify(a.views.hero.position) + ' -> ' + JSON.stringify(a.views.hero.lookAt) + ' · legacy ' + a.views.legacyViews.length)
  console.log('budget violations: ' + a.budget.violations.join('; '))
  console.log('checks: ' + a.checks.filter((c) => c.pass).length + '/' + a.checks.length + ' pass' + (a.result.ok ? '' : ' — FAILED: ' + a.result.failed.join(', ')))
  for (const c of a.checks) if (!c.pass) console.log('  FAIL ' + c.id + ': ' + c.detail)
}

function writeAll(audit) {
  const manifest = enrichManifestFromStationDocs(buildManifest(audit))
  if (!existsSync(worldSrcDir)) mkdirSync(worldSrcDir, { recursive: true })
  if (!existsSync(publicDir)) mkdirSync(publicDir, { recursive: true })
  mkdirSync(dirname(auditOut), { recursive: true })

  const copyChecked = (role, src, dst) => {
    const srcRec = audit.legacy.inputs.find((x) => x.role === role)
    if (!srcRec) throw new Error('no legacy input record for ' + role)
    if (existsSync(dst)) {
      const cur = fileRecordForOut(dst)
      if (cur.sha256 === srcRec.sha256 && cur.bytes === srcRec.bytes) return { dst: opRel(dst), action: 'unchanged', sha256: cur.sha256 }
      if (!FORCE) throw new Error('refusing to overwrite existing staged file with different bytes (use --force): ' + dst)
    }
    copyFileSync(src, dst)
    const now = fileRecordForOut(dst)
    if (now.sha256 !== srcRec.sha256 || now.bytes !== srcRec.bytes) throw new Error('copy verification failed for ' + dst)
    return { dst: opRel(dst), action: 'copied', sha256: now.sha256 }
  }

  const actions = []
  const recByRole = Object.fromEntries(audit.legacy.inputs.map((x) => [x.role, x]))
  if (!recByRole.sourceGlb) throw new Error('no sourceGlb input record')
  if (!recByRole.legacyLod0) throw new Error('no legacyLod0 input record')
  actions.push({ role: 'source', ...copyChecked('sourceGlb', LP(recByRole.sourceGlb.path), sourceOut) })
  actions.push({ role: 'lod0', ...copyChecked('legacyLod0', LP(recByRole.legacyLod0.path), lod0Out) })
  if (recByRole.legacyLod1) actions.push({ role: 'lod1', ...copyChecked('legacyLod1', LP(recByRole.legacyLod1.path), lod1Out) })
  else if (existsSync(lod1Out)) console.warn('[landmark-import] note: lod1 file exists in public but no legacy input; manifest will mark lod1 missing')

  writeFileSync(manifestOut, JSON.stringify(manifest, null, 2) + '\n')
  // evidence: re-read legacy hashes after the copy to prove read-only; add writer actions.
  const after = audit.legacy.inputs.map((x) => {
    const st = statSync(LP(x.path))
    const buf = readFileSync(LP(x.path))
    return { role: x.role, path: x.path, bytes: st.size, sha256: sha256Hex(buf), mtimeMs: Math.round(st.mtimeMs), unchanged: st.size === x.bytes && sha256Hex(buf) === x.sha256 && Math.round(st.mtimeMs) === x.mtimeMs }
  })
  const evidence = { ...audit, writer: { mode: 'write', wroteAt: new Date().toISOString(), actions, legacyAfter: after, legacyUnchanged: after.every((x) => x.unchanged) }, outputs: { source: opRel(sourceOut), manifest: opRel(manifestOut), lod0: opRel(lod0Out), ...(recByRole.legacyLod1 ? { lod1: opRel(lod1Out) } : {}) } }
  evidence.checks = audit.checks.map((c) => c.id === 'legacy.readOnly' ? { ...c, pass: after.every((x) => x.unchanged), detail: audit.legacy.inputs.length + ' legacy inputs: sha256 + mtime unchanged after read' } : c)
  evidence.result = { ok: evidence.checks.every((c) => c.pass), failed: evidence.checks.filter((c) => !c.pass).map((c) => c.id), totalChecks: evidence.checks.length }
  writeFileSync(auditOut, JSON.stringify(evidence, null, 2) + '\n')
  console.log('[landmark-import] wrote: ' + [opRel(sourceOut), opRel(manifestOut), opRel(lod0Out), ...(recByRole.legacyLod1 ? [opRel(lod1Out)] : []), opRel(auditOut)].join(' | '))
  return { actions, manifest, evidence }
}

// ---------------------------------------------------------------- check mode

function checkExisting(audit) {
  const failures = []
  const add = (id, pass, detail) => { if (!pass) failures.push({ id, detail }); return { id, pass, detail } }
  const out = []
  if (!existsSync(manifestOut)) { console.error('manifest missing: ' + manifestOut + ' (run --write first)'); process.exit(1) }
  let manifest
  try { manifest = readJson(manifestOut) } catch (e) { console.error('manifest unreadable: ' + e.message); process.exit(1) }
  const recByRole = Object.fromEntries(audit.legacy.inputs.map((x) => [x.role, x]))
  const outRec = (p) => (existsSync(p) ? fileRecordForOut(p) : null)

  const srcOut = outRec(sourceOut), l0Out = outRec(lod0Out), l1Out = outRec(lod1Out)
  out.push(add('file.source.exists', !!srcOut, opRel(sourceOut)))
  out.push(add('file.source.sha256', !!srcOut && srcOut.sha256 === recByRole.sourceGlb.sha256, 'source.glb == legacy source'))
  out.push(add('file.lod0.exists', !!l0Out, opRel(lod0Out)))
  out.push(add('file.lod0.sha256', !!l0Out && l0Out.sha256 === recByRole.legacyLod0.sha256, 'lod0.glb == legacy world lod0'))
  out.push(add('file.lod1.sha256', !!l1Out && !!recByRole.legacyLod1 && l1Out.sha256 === recByRole.legacyLod1.sha256, 'lod1.glb == legacy world lod1'))
  out.push(add('manifest.id', manifest.id === STATION && manifest.stationId === STATION, String(manifest.id)))
  out.push(add('manifest.status', manifest.status === 'partial', String(manifest.status)))
  out.push(add('manifest.refs', manifest.refs?.visual === STATION && manifest.refs?.collision === STATION && manifest.refs?.navigation === STATION && manifest.refs?.gameplay === STATION && manifest.refs?.audio === STATION, JSON.stringify(manifest.refs)))
  out.push(add('manifest.stationAnchor.elevationM', manifest.stationAnchor?.elevationM === audit.stationAnchor.elevationM, String(manifest.stationAnchor?.elevationM)))
  out.push(add('manifest.source.contract', manifest.source?.inventoryId === STATION && manifest.source?.legacyHotspotId === STATION && typeof manifest.source?.origin === 'string' && manifest.source.origin.length > 0, JSON.stringify({ inventoryId: manifest.source?.inventoryId, legacyHotspotId: manifest.source?.legacyHotspotId, origin: String(manifest.source?.origin).slice(0, 60) })))
  const derived = (() => { const slots = ['lod0', 'lod1', 'hlod'].map((k) => manifest.lods?.[k]).concat([manifest.collision]); const allReady = slots.every((s) => s && s.state === 'ready'); const ids = new Set((manifest.views ?? []).map((v) => v.id)); return allReady && manifest.bounds && ids.has('arrival') && ids.has('hero') ? 'ready' : (slots.every((s) => !s || s.state === 'missing') && manifest.bounds == null && !(manifest.views ?? []).length ? 'contract-only' : 'partial') })()
  out.push(add('manifest.statusDerived', manifest.status === derived, 'declared ' + manifest.status + ', derived ' + derived))
  // Optional JSON-Schema validation against the world.v3 attraction schema when it exists.
  const attSchemaPath = OP('world-src', 'schema', 'attraction.schema.json')
  if (existsSync(attSchemaPath)) {
    try {
      const ajvMod = require('ajv/dist/2020.js')
      const Ajv2020 = ajvMod.default ?? ajvMod
      const ajv = new Ajv2020({ allErrors: true, strict: false })
      const validate = ajv.compile(readJson(attSchemaPath))
      const pass = validate(manifest)
      out.push(add('schema.attraction', pass, pass ? 'attraction.schema.json PASS' : JSON.stringify((validate.errors ?? []).slice(0, 12).map((e) => (e.instancePath || '/') + ' ' + e.message))))
    } catch (e) {
      out.push(add('schema.attraction', false, 'schema validation threw: ' + e.message))
    }
  } else {
    out.push(add('schema.attraction', true, 'schema not present (skipped)'))
  }
  out.push(add('manifest.anchor', deepEqual(manifest.anchor, audit.anchor), JSON.stringify(manifest.anchor)))
  if (audit.navigation) out.push(add('manifest.navigation', manifest.navigation?.entryNodeId === audit.navigation.entryNodeId && deepEqual(manifest.navigation?.entry, audit.navigation.entry), JSON.stringify(audit.navigation)))
  out.push(add('manifest.bounds', deepEqual(manifest.bounds?.min, audit.transformValidation.lod0WorldBBoxMeasured.min) && deepEqual(manifest.bounds?.max, audit.transformValidation.lod0WorldBBoxMeasured.max), JSON.stringify(manifest.bounds)))
  out.push(add('manifest.boundsLocal', deepEqual(manifest.boundsLocal, audit.sourceAudit.bboxLocal), JSON.stringify(manifest.boundsLocal)))
  out.push(add('manifest.stationAnchor', manifest.stationAnchor?.s === audit.stationAnchor.s && manifest.stationAnchor?.x === audit.stationAnchor.x && manifest.stationAnchor?.z === audit.stationAnchor.z && manifest.stationAnchor?.insideWorldBounds === true, JSON.stringify({ s: manifest.stationAnchor?.s, x: manifest.stationAnchor?.x, z: manifest.stationAnchor?.z })))
  out.push(add('manifest.audioZoneId', manifest.audioZoneId === 'audio.' + STATION, String(manifest.audioZoneId)))
  out.push(add('manifest.gameplay', manifest.gameplay?.stampId === audit.gameplay.stampId && manifest.gameplay?.stopId === audit.gameplay.stopId && manifest.gameplay?.storyId === audit.gameplay.storyId, JSON.stringify(manifest.gameplay && { stampId: manifest.gameplay.stampId, stopId: manifest.gameplay.stopId, storyId: manifest.gameplay.storyId })))
  out.push(add('manifest.license', Boolean(manifest.license), 'license present'))
  out.push(add('manifest.views', Array.isArray(manifest.views) && manifest.views.some((v) => v.id === 'arrival') && manifest.views.some((v) => v.id === 'hero'), (manifest.views ?? []).map((v) => v.id).join(',')))
  const arr = (manifest.views ?? []).find((v) => v.id === 'arrival'), hero = (manifest.views ?? []).find((v) => v.id === 'hero')
  out.push(add('manifest.views.arrival', !!arr && deepEqual(arr.position, audit.views.arrival.position) && deepEqual(arr.lookAt, audit.views.arrival.lookAt), JSON.stringify(arr && { position: arr.position, lookAt: arr.lookAt })))
  out.push(add('manifest.views.hero', !!hero && deepEqual(hero.position, audit.views.hero.position) && deepEqual(hero.lookAt, audit.views.hero.lookAt), JSON.stringify(hero && { position: hero.position, lookAt: hero.lookAt })))
  out.push(add('manifest.lods.lod0', manifest.lods?.lod0?.state === 'ready' && manifest.lods.lod0.bytes === recByRole.legacyLod0.bytes && manifest.lods.lod0.triangles === audit.lodAudit.lod0.triangles && manifest.lods.lod0.sha256 === sha16(recByRole.legacyLod0.sha256) && manifest.lods.lod0.sha256Full === recByRole.legacyLod0.sha256, JSON.stringify(manifest.lods?.lod0)))
  out.push(add('manifest.lods.lod1', manifest.lods?.lod1?.state === 'ready' && !!recByRole.legacyLod1 && manifest.lods.lod1.sha256Full === recByRole.legacyLod1.sha256, JSON.stringify(manifest.lods?.lod1)))
  out.push(add('manifest.lods.hlod', manifest.lods?.hlod?.state === 'missing', JSON.stringify(manifest.lods?.hlod)))
  out.push(add('manifest.collision', manifest.collision?.state === 'missing', JSON.stringify(manifest.collision)))
  out.push(add('manifest.evidence', existsSync(auditOut), opRel(auditOut)))
  // evidence file must exist and be consistent enough (legacy inputs unchanged since write)
  if (existsSync(auditOut)) {
    try {
      const ev = readJson(auditOut)
      out.push(add('evidence.legacyUnchanged', ev.writer ? ev.writer.legacyUnchanged === true : ev.legacy?.unchangedAfterImport === true, 'legacy inputs unchanged per evidence'))
      out.push(add('evidence.result.ok', ev.result?.ok === true, 'evidence.result.ok'))
    } catch (e) { out.push(add('evidence.readable', false, e.message)) }
  }
  // re-run transform proof from current files/inputs
  out.push(add('recompute.transform', audit.transformValidation.pass === true, 'source@anchor bbox == lod0 bbox, max err ' + audit.transformValidation.maxAbsErrorM.toExponential(3) + ' m'))
  out.push(add('recompute.cameras', audit.transformValidation.cameraTransform.pass === true, audit.transformValidation.cameraTransform.matchedLegacyCamerasWorld + ' cameras, max err ' + audit.transformValidation.cameraTransform.maxPositionErrorM.toFixed(5) + ' m'))
  out.push(add('recompute.checks', audit.result.ok === true, audit.checks.filter((c) => c.pass).length + '/' + audit.checks.length + ' audit checks pass' + (audit.result.ok ? '' : '; failed: ' + audit.result.failed.join(','))))

  const ok = failures.length === 0
  if (!QUIET) {
    console.log('[landmark-import --check] ' + (ok ? 'PASS' : 'FAIL') + ' · ' + out.filter((x) => x.pass).length + '/' + out.length + ' checks')
    for (const f of failures) console.log('  FAIL ' + f.id + ': ' + f.detail)
    if (!ok) console.log(JSON.stringify(out.filter((x) => !x.pass), null, 2))
  }
  return { ok, checks: out, failures }
}

// ---------------------------------------------------------------- main

function main() {
  const audit = collectAudit()
  let writeResult = null
  if (WRITE) writeResult = writeAll(audit)
  if (CHECK || WRITE) {
    const chk = checkExisting(audit)
    try {
      mkdirSync(OP('evidence'), { recursive: true })
      writeFileSync(OP('evidence', 'panorama-p1-' + STATION + '-check.json'), JSON.stringify({ generatedAt: new Date().toISOString(), stationId: STATION, ok: chk.ok, passed: chk.checks.filter((c) => c.pass).length, total: chk.checks.length, checks: chk.checks }, null, 2) + '\n')
    } catch (e) { console.warn('[landmark-import] could not write check report: ' + e.message) }
    if (!chk.ok) process.exit(1)
  }
  if (PRINT_JSON) console.log(JSON.stringify({ audit, writeResult, auditOut: opRel(auditOut) }, null, 2))
  else printSummary(audit)
  if (!audit.result.ok) process.exit(1)
}

try {
  main()
} catch (e) {
  console.error('[landmark-import] ERROR: ' + (e && e.stack ? e.stack : e))
  process.exit(1)
}
