#!/usr/bin/env node
/**
 * panorama-inventory.mjs — 全景 P0 · 26 景点旧站资产只读审计 / landmark inventory builder
 *
 * 只读输入（旧站只读，不修改）:
 *   <old-site>/public/models/panorama-layout.json           26 hotspots
 *   <old-site>/public/v2/world/manifest.json                26 stops / 23 lod0 + 23 lod1 / alias
 *   <old-site>/public/v2/data/world-placement.json          26 anchors / keep-drop-clip
 *   <old-site>/public/v2/layout/<id>.json                   26 layouts / sourceProject / references
 *   <old-site>/public/v2/models/{landmarks,pilots}/<id>.glb 26 source GLBs
 *   <old-site>/public/v2/world/<id>.lod{0,1}.glb            23 + 23 world-baked LOD GLBs
 *   openworld/world-src/route-stations.json                 26 canonical stationIds
 *
 * 写出（只新文件）:
 *   openworld/world-src/panorama/landmark-inventory.json
 *   openworld/evidence/p0-panorama-inventory/audit.json
 *   openworld/evidence/p0-panorama-inventory/audit-summary.md
 *
 * 用法:
 *   node scripts/panorama-inventory.mjs                 # 实测并写 inventory + evidence
 *   node scripts/panorama-inventory.mjs --check         # 只读复测，与已落盘 inventory 比对（不写）
 *   node scripts/panorama-inventory.mjs --old-site <dir> --out <file> --evidence-dir <dir>
 *
 * 每一个 tri / bytes / bbox / 材质 / 贴图 数字都由本脚本从 GLB 二进制现算。
 * layout.stats / world manifest 的数字只作为 cross-check 列（layoutReported / manifestReported）。
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OPENWORLD = resolve(HERE, '..');

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

// PANORAMA-MASTERPLAN.md §3.3 建议门槛（真机后锁参，当前仅 建议 口径）
const BUDGETS = { lod0Triangles: 200000, lod1Triangles: 30000, textureMaxDim: 2048 };

const FIX_FLAGS = ['alias-no-own-lod', 'lod0-over-200k-budget', 'lod1-over-30k-budget', 'texture-over-2k-budget', 'no-reference-photos'];
const REBUILD_FLAGS = ['partial-scope'];

function parseCli(argv) {
  const cli = { check: false, oldSite: null, out: null, evidenceDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') cli.check = true;
    else if (a === '--old-site') cli.oldSite = argv[++i];
    else if (a === '--out') cli.out = argv[++i];
    else if (a === '--evidence-dir') cli.evidenceDir = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('node scripts/panorama-inventory.mjs [--check] [--old-site <dir>] [--out <file>] [--evidence-dir <dir>]');
      process.exit(0);
    } else {
      throw new Error('unknown option: ' + a);
    }
  }
  return cli;
}

const CLI = parseCli(process.argv.slice(2));
const OLD_SITE = CLI.oldSite ? resolve(process.cwd(), CLI.oldSite) : resolve(OPENWORLD, '..');
const OUT_PATH = CLI.out ? resolve(process.cwd(), CLI.out) : join(OPENWORLD, 'world-src/panorama/landmark-inventory.json');
const EVIDENCE_DIR = CLI.evidenceDir ? resolve(process.cwd(), CLI.evidenceDir) : join(OPENWORLD, 'evidence/p0-panorama-inventory');
const SCRIPT_PATH = fileURLToPath(import.meta.url);

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function repoRel(absPath) {
  return relative(OLD_SITE, absPath).split(sep).join('/');
}

function listDirSuffix(dir, suffix) {
  try {
    return readdirSync(dir).filter((f) => f.endsWith(suffix)).sort();
  } catch (err) {
    return [];
  }
}

function fmtInt(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function bboxDelta(a, b) {
  let d = 0;
  for (let i = 0; i < 3; i += 1) {
    d = Math.max(d, Math.abs(a.min[i] - b.min[i]), Math.abs(a.max[i] - b.max[i]));
  }
  return d;
}

// ---------------------------------------------------------------------------
// GLB binary reader: triangles, bbox, materials, embedded image dimensions
// ---------------------------------------------------------------------------

function readImageDims(buf) {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2;
    while (o + 9 < buf.length) {
      if (buf[o] !== 0xff) { o += 1; continue; }
      const marker = buf[o + 1];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker >= 0xd0 && marker <= 0xd7) { o += 2; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mime: 'image/jpeg', width: buf.readUInt16BE(o + 7), height: buf.readUInt16BE(o + 5) };
      }
      if (marker >= 0xc0 && marker <= 0xfe) { o += 2 + buf.readUInt16BE(o + 2); continue; }
      o += 2;
    }
    return { mime: 'image/jpeg', width: null, height: null };
  }
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { mime: 'image/webp', width: null, height: null };
  }
  return { mime: 'unknown', width: null, height: null };
}

function localMatrix(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.slice();
  const t = n.translation || [0, 0, 0];
  const q = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function mulMat(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function analyzeGlb(absPath) {
  const buf = readFileSync(absPath);
  const bytes = buf.length;
  if (bytes < 20 || buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB (bad magic): ' + absPath);
  const version = buf.readUInt32LE(4);
  const declaredLength = buf.readUInt32LE(8);
  let offset = 12;
  let json = null;
  let bin = null;
  const chunks = [];
  while (offset + 8 <= bytes) {
    const length = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    if (offset + 8 + length > bytes) throw new Error('truncated GLB chunk: ' + absPath);
    if (type === JSON_CHUNK) json = JSON.parse(buf.subarray(offset + 8, offset + 8 + length).toString('utf8'));
    else if (type === BIN_CHUNK) bin = buf.subarray(offset + 8, offset + 8 + length);
    chunks.push({ type: type === JSON_CHUNK ? 'JSON' : type === BIN_CHUNK ? 'BIN' : '0x' + type.toString(16), length });
    offset += 8 + length;
  }
  if (!json) throw new Error('missing JSON chunk: ' + absPath);

  const nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const parent = new Array(nodes.length).fill(-1);
  const visited = new Array(nodes.length).fill(false);
  function walk(root, p) {
    const stack = [[root, p]];
    while (stack.length) {
      const [ni, pi] = stack.pop();
      if (ni === null || ni === undefined || ni < 0 || ni >= nodes.length || visited[ni]) continue;
      visited[ni] = true;
      parent[ni] = pi;
      for (const c of nodes[ni].children || []) stack.push([c, ni]);
    }
  }
  for (const sc of json.scenes || []) for (const r of sc.nodes || []) walk(r, -1);
  let unattachedNodes = 0;
  for (let i = 0; i < nodes.length; i += 1) {
    if (!visited[i]) { unattachedNodes += 1; walk(i, -1); }
  }
  const matMemo = new Array(nodes.length).fill(null);
  function worldMatrix(i) {
    if (matMemo[i]) return matMemo[i];
    const local = localMatrix(nodes[i]);
    const p = parent[i];
    matMemo[i] = p === -1 ? local : mulMat(worldMatrix(p), local);
    return matMemo[i];
  }

  let nodesWithTransform = 0;
  let meshNodesWithTransform = 0;
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    const has = Array.isArray(n.matrix) || n.translation !== undefined || n.rotation !== undefined || n.scale !== undefined;
    if (has) {
      nodesWithTransform += 1;
      if (n.mesh !== undefined) meshNodesWithTransform += 1;
    }
  }

  const accessors = json.accessors || [];
  let triangles = 0;
  let primitiveCount = 0;
  let positionRefs = 0;
  let indexCount = 0;
  let nonTrianglePrimitives = 0;
  let uvPrimitives = 0;
  let vertexColorPrimitives = 0;
  let meshCount = 0;
  let meshNodeCount = 0;
  const nodeTriangleByName = {};
  let mn = [Infinity, Infinity, Infinity];
  let mx = [-Infinity, -Infinity, -Infinity];
  let hasBbox = false;

  for (let ni = 0; ni < nodes.length; ni += 1) {
    const n = nodes[ni];
    if (n.mesh === undefined) continue;
    const mesh = (json.meshes || [])[n.mesh];
    if (!mesh) continue;
    meshNodeCount += 1;
    meshCount += 1;
    const m = worldMatrix(ni);
    let nodeTris = 0;
    for (const prim of mesh.primitives || []) {
      primitiveCount += 1;
      const posIdx = prim.attributes && prim.attributes.POSITION !== undefined ? prim.attributes.POSITION : null;
      const pos = posIdx !== null ? accessors[posIdx] : null;
      const idx = prim.indices !== undefined && prim.indices !== null ? accessors[prim.indices] : null;
      const count = idx ? idx.count : pos ? pos.count : 0;
      const mode = prim.mode === undefined ? 4 : prim.mode;
      let tri = 0;
      if (mode === 4) tri = Math.floor(count / 3);
      else if (mode === 5 || mode === 6) tri = Math.max(0, count - 2);
      else nonTrianglePrimitives += 1;
      triangles += tri;
      nodeTris += tri;
      if (pos) positionRefs += pos.count;
      if (idx) indexCount += idx.count;
      if (prim.attributes && prim.attributes.TEXCOORD_0 !== undefined) uvPrimitives += 1;
      if (prim.attributes && prim.attributes.COLOR_0 !== undefined) vertexColorPrimitives += 1;
      if (pos && Array.isArray(pos.min) && Array.isArray(pos.max)) {
        hasBbox = true;
        for (let c = 0; c < 8; c += 1) {
          const x = c & 1 ? pos.max[0] : pos.min[0];
          const y = c & 2 ? pos.max[1] : pos.min[1];
          const z = c & 4 ? pos.max[2] : pos.min[2];
          const X = m[0] * x + m[4] * y + m[8] * z + m[12];
          const Y = m[1] * x + m[5] * y + m[9] * z + m[13];
          const Z = m[2] * x + m[6] * y + m[10] * z + m[14];
          mn[0] = Math.min(mn[0], X); mn[1] = Math.min(mn[1], Y); mn[2] = Math.min(mn[2], Z);
          mx[0] = Math.max(mx[0], X); mx[1] = Math.max(mx[1], Y); mx[2] = Math.max(mx[2], Z);
        }
      }
    }
    const nm = n.name === undefined ? ('node#' + ni) : n.name;
    nodeTriangleByName[nm] = (nodeTriangleByName[nm] || 0) + nodeTris;
  }

  const bbox = hasBbox ? { min: mn, max: mx, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] } : null;

  const materials = json.materials || [];
  const materialStats = { baseColorTexture: 0, metallicRoughnessTexture: 0, normalTexture: 0, occlusionTexture: 0, emissiveTexture: 0, emissiveFactor: 0, alphaMask: 0, alphaBlend: 0, doubleSided: 0 };
  let invalidMaterialTextureRefs = 0;
  const textures = json.textures || [];
  const images = json.images || [];
  function checkTexIndex(t) {
    if (!t) return;
    const i = t.index;
    if (typeof i !== 'number' || i < 0 || i >= textures.length) invalidMaterialTextureRefs += 1;
  }
  for (const mat of materials) {
    const pbr = mat.pbrMetallicRoughness || {};
    if (pbr.baseColorTexture) { materialStats.baseColorTexture += 1; checkTexIndex(pbr.baseColorTexture); }
    if (pbr.metallicRoughnessTexture) { materialStats.metallicRoughnessTexture += 1; checkTexIndex(pbr.metallicRoughnessTexture); }
    if (mat.normalTexture) { materialStats.normalTexture += 1; checkTexIndex(mat.normalTexture); }
    if (mat.occlusionTexture) { materialStats.occlusionTexture += 1; checkTexIndex(mat.occlusionTexture); }
    if (mat.emissiveTexture) { materialStats.emissiveTexture += 1; checkTexIndex(mat.emissiveTexture); }
    if ((mat.emissiveFactor || []).some((v) => v > 0)) materialStats.emissiveFactor += 1;
    if (mat.alphaMode === 'MASK') materialStats.alphaMask += 1;
    if (mat.alphaMode === 'BLEND') materialStats.alphaBlend += 1;
    if (mat.doubleSided) materialStats.doubleSided += 1;
  }

  let invalidTextureSources = 0;
  const referencedImageSet = new Set();
  for (const t of textures) {
    if (t.source !== undefined && t.source !== null) {
      if (t.source >= 0 && t.source < images.length) referencedImageSet.add(t.source);
      else invalidTextureSources += 1;
    }
  }
  let unreferencedImages = 0;
  for (let i = 0; i < images.length; i += 1) if (!referencedImageSet.has(i)) unreferencedImages += 1;

  let imageBytes = 0;
  let externalImageUris = 0;
  let imageDecodeFailures = 0;
  let maxImageDim = 0;
  const imagesOver2048 = [];
  for (const im of images) {
    let data = null;
    if (im.uri !== undefined) { externalImageUris += 1; continue; }
    if (im.bufferView === undefined || im.bufferView === null) { imageDecodeFailures += 1; continue; }
    const bv = (json.bufferViews || [])[im.bufferView];
    if (!bv || !bin) { imageDecodeFailures += 1; continue; }
    const off = bv.byteOffset || 0;
    data = bin.subarray(off, off + bv.byteLength);
    imageBytes += bv.byteLength;
    const dims = readImageDims(data);
    if (!dims.width || !dims.height) { imageDecodeFailures += 1; continue; }
    const md = Math.max(dims.width, dims.height);
    if (md > maxImageDim) maxImageDim = md;
    if (md > BUDGETS.textureMaxDim) imagesOver2048.push({ name: im.name || ('image#' + (images.indexOf(im))), width: dims.width, height: dims.height });
  }

  const nodeNames = nodes.map((n, i) => (n.name === undefined ? ('node#' + i) : n.name));

  return {
    bytes,
    sha256: sha256(buf),
    glbVersion: version,
    declaredLength,
    lengthMatches: declaredLength === bytes,
    chunks,
    generator: json.asset && json.asset.generator ? json.asset.generator : null,
    extensionsUsed: json.extensionsUsed || [],
    extensionsRequired: json.extensionsRequired || [],
    nodes: nodes.length,
    meshNodes: meshNodeCount,
    meshes: (json.meshes || []).length,
    primitives: primitiveCount,
    nonTrianglePrimitives,
    triangles,
    positionRefs,
    indexCount,
    uvPrimitives,
    vertexColorPrimitives,
    materials: materials.length,
    textures: textures.length,
    images: images.length,
    imageBytes,
    externalImageUris,
    imageDecodeFailures,
    maxImageDim,
    imagesOver2048,
    missingTextureRefs: invalidMaterialTextureRefs + invalidTextureSources,
    invalidMaterialTextureRefs,
    invalidTextureSources,
    unreferencedImages,
    materialStats,
    bbox,
    nodesWithTransform,
    meshNodesWithTransform,
    unattachedNodes,
    animations: (json.animations || []).length,
    skins: (json.skins || []).length,
    nodeTriangleByName,
    nodeNames,
  };
}

function baseSummary(m) {
  return {
    path: m.path,
    bytes: m.bytes,
    sha256: m.sha256,
    glbVersion: m.glbVersion,
    generator: m.generator,
    triangles: m.triangles,
    positionRefs: m.positionRefs,
    nodes: m.nodes,
    meshNodes: m.meshNodes,
    meshes: m.meshes,
    primitives: m.primitives,
    materials: m.materials,
    textures: m.textures,
    images: m.images,
    imageBytes: m.imageBytes,
    maxImageDim: m.maxImageDim,
    imagesOver2048: m.imagesOver2048,
    externalImageUris: m.externalImageUris,
    missingTextureRefs: m.missingTextureRefs,
  };
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

function build() {
  const checks = [];
  function check(id, ok, detail) {
    checks.push({ id, ok: !!ok, detail: detail === undefined ? '' : String(detail) });
  }
  const readText = (p) => readFileSync(p, 'utf8');
  const jread = (p) => JSON.parse(readText(p));

  const routeStationsAbs = join(OPENWORLD, 'world-src/route-stations.json');
  const rs = jread(routeStationsAbs);
  const stations = rs.stations || [];
  const stationIds = stations.map((s) => s.id);
  check('canonical-stations-26', stations.length === 26 && new Set(stationIds).size === 26, 'route-stations.stations=' + stations.length);

  const layoutPathAbs = join(OLD_SITE, 'public/models/panorama-layout.json');
  const panoramaLayout = jread(layoutPathAbs);
  const hotspots = panoramaLayout.hotspots || [];
  check('hotspots-26', hotspots.length === 26, 'hotspots=' + hotspots.length);
  check('hotspot-ids-equal-stations-order', JSON.stringify(hotspots.map((h) => h.id)) === JSON.stringify(stationIds), 'hotspot order == station order');
  check('hotspot-ids-equal-stations-set', new Set(hotspots.map((h) => h.id)).size === 26 && hotspots.every((h) => stationIds.includes(h.id)), '');
  check('hotspot-coords-finite', hotspots.every((h) => [h.x, h.y, h.z].every((v) => typeof v === 'number' && Number.isFinite(v))), '');
  const hotspotIndex = new Map(hotspots.map((h, i) => [h.id, i]));
  const hotspotById = new Map(hotspots.map((h) => [h.id, h]));

  const manifestAbs = join(OLD_SITE, 'public/v2/world/manifest.json');
  const manifest = jread(manifestAbs);
  const manifestStops = manifest.stops || [];
  const manifestById = new Map(manifestStops.map((s) => [s.id, s]));
  check('world-manifest-stops-26', manifestStops.length === 26 && manifestStops.every((s) => stationIds.includes(s.id)), 'stops=' + manifestStops.length);
  const aliasStops = manifestStops.filter((s) => s.aliasOf);
  check('world-manifest-alias-stops-3', aliasStops.length === 3 && aliasStops.map((s) => s.id).sort().join(',') === 'nantianmen,shengxianfang,yitianmen', 'alias=' + aliasStops.map((s) => s.id + '->' + s.aliasOf).join(','));

  const placement = jread(join(OLD_SITE, 'public/v2/data/world-placement.json'));
  const placementStops = placement.stops || {};
  check('world-placement-stops-26', Object.keys(placementStops).length === 26 && stationIds.every((id) => placementStops[id]), 'placement=' + Object.keys(placementStops).length);

  const seed = jread(join(OLD_SITE, 'public/v2/data/landmarks.seed.json'));
  check('landmarks-seed-26', Array.isArray(seed) && seed.length === 26 && seed.every((s) => stationIds.includes(s.id)), 'seed=' + (Array.isArray(seed) ? seed.length : 'n/a'));

  let oldDataStopsCount = null;
  try {
    const oldStops = jread(join(OLD_SITE, 'data/stops.json'));
    oldDataStopsCount = Array.isArray(oldStops) ? oldStops.length : (oldStops.stops ? oldStops.stops.length : null);
  } catch (err) { oldDataStopsCount = null; }
  check('old-data-stops-26', oldDataStopsCount === 26, 'data/stops.json=' + oldDataStopsCount);

  // --- layouts ---
  const layoutDir = join(OLD_SITE, 'public/v2/layout');
  const layoutFiles = listDirSuffix(layoutDir, '.json');
  const layoutById = new Map();
  for (const f of layoutFiles) {
    const j = jread(join(layoutDir, f));
    layoutById.set(j.id || f.replace(/\.json$/, ''), j);
  }
  check('layouts-26', layoutFiles.length === 26 && stationIds.every((id) => layoutById.has(id)), 'layout files=' + layoutFiles.length);

  // --- source GLB files: enumerate from disk, join by filename ---
  const srcDirs = [
    { kind: 'landmark', dir: join(OLD_SITE, 'public/v2/models/landmarks'), rel: 'public/v2/models/landmarks' },
    { kind: 'pilot', dir: join(OLD_SITE, 'public/v2/models/pilots'), rel: 'public/v2/models/pilots' },
  ];
  const sourceByStation = new Map();
  const sourceFiles = [];
  for (const d of srcDirs) {
    for (const f of listDirSuffix(d.dir, '.glb')) {
      const id = f.replace(/\.glb$/, '');
      sourceFiles.push({ id, kind: d.kind, abs: join(d.dir, f), rel: d.rel + '/' + f });
      sourceByStation.set(id, { kind: d.kind, abs: join(d.dir, f), rel: d.rel + '/' + f });
    }
  }
  check('source-models-26', sourceFiles.length === 26 && stationIds.every((id) => sourceByStation.has(id)), 'source files=' + sourceFiles.length);
  const kindCounts = { landmark: 0, pilot: 0 };
  for (const sf of sourceFiles) kindCounts[sf.kind] += 1;
  check('source-model-kind-counts-23-3', kindCounts.landmark === 23 && kindCounts.pilot === 3, JSON.stringify(kindCounts));
  check('layout-glb-paths-match-source-files', stationIds.every((id) => {
    const lay = layoutById.get(id);
    if (!lay || !lay.glb) return false;
    return ('public/' + lay.glb) === sourceByStation.get(id).rel;
  }), 'layout.glb == discovered source file');

  // --- world LOD files: enumerate from disk ---
  const worldDir = join(OLD_SITE, 'public/v2/world');
  const lodFileNames = listDirSuffix(worldDir, '.glb').filter((f) => /\.lod[01]\.glb$/.test(f));
  const lodByStation = new Map();
  for (const f of lodFileNames) {
    const m = f.match(/^(.+)\.(lod[01])\.glb$/);
    if (!m) continue;
    if (!lodByStation.has(m[1])) lodByStation.set(m[1], {});
    lodByStation.get(m[1])[m[2]] = join(worldDir, f);
  }
  const selfGeometryStops = manifestStops.filter((s) => !s.aliasOf).map((s) => s.id);
  check('world-lod-files-46', lodFileNames.length === 46 && lodByStation.size === 23, 'lod files=' + lodFileNames.length);
  check('world-lod-coverage-23-self', selfGeometryStops.every((id) => lodByStation.get(id) && lodByStation.get(id).lod0 && lodByStation.get(id).lod1), '23 self-geometry stops have lod0 + lod1');
  check('alias-stops-have-no-lod-files', aliasStops.every((s) => !lodByStation.has(s.id)), aliasStops.map((s) => s.id).join(','));
  check('world-lod-no-orphans', [...lodByStation.keys()].every((id) => selfGeometryStops.includes(id)), '');

  // --- measure every GLB exactly once ---
  const measureCache = new Map();
  function measure(absPath, pathForRecord) {
    let a = measureCache.get(absPath);
    if (!a) { a = analyzeGlb(absPath); measureCache.set(absPath, a); }
    if (!pathForRecord) return a;
    return Object.assign({ path: pathForRecord }, a);
  }

  const perFile = [];
  const landmarks = [];
  const ledger = [];
  const flagSummary = {};
  const addFlag = (id, sid) => { (flagSummary[id] ||= []).push(sid); };
  const total = { source: { files: 0, bytes: 0, triangles: 0, positionRefs: 0, images: 0, imageBytes: 0, materials: 0 }, lod0: { files: 0, bytes: 0, triangles: 0, positionRefs: 0, images: 0, imageBytes: 0, materials: 0 }, lod1: { files: 0, bytes: 0, triangles: 0, positionRefs: 0, images: 0, imageBytes: 0, materials: 0 } };
  function addTotal(kind, m) {
    total[kind].files += 1; total[kind].bytes += m.bytes; total[kind].triangles += m.triangles; total[kind].positionRefs += m.positionRefs; total[kind].images += m.images; total[kind].imageBytes += m.imageBytes; total[kind].materials += m.materials;
  }

  const problems = [];
  let maxLod0BboxDelta = 0;
  let maxDimDelta = 0;
  let refsTotal = 0;
  let refsMissing = 0;
  let imageDecodeFailuresTotal = 0;
  let externalUrisTotal = 0;
  let missingTexRefsTotal = 0;
  let srcTerrainTrianglesTotal = 0;

  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    const id = st.id;
    const lay = layoutById.get(id);
    const ms = manifestById.get(id);
    const pl = placementStops[id];
    const hs = hotspotById.get(id);
    const sf = sourceByStation.get(id);
    if (!lay || !ms || !pl || !hs || !sf) { problems.push(id + ': join incomplete'); continue; }

    const srcAbs = sf.abs;
    const srcM = measure(srcAbs, sf.rel);
    addTotal('source', srcM);
    perFile.push(Object.assign({ role: 'source', stationId: id }, srcM));

    const l0Abs = ms.lod0 ? join(OLD_SITE, 'public', ms.lod0.path) : null;
    const l1Abs = ms.lod1 ? join(OLD_SITE, 'public', ms.lod1.path) : null;
    const l0M = l0Abs ? measure(l0Abs, 'public/' + ms.lod0.path) : null;
    const l1M = l1Abs ? measure(l1Abs, 'public/' + ms.lod1.path) : null;
    if (l0M) { addTotal('lod0', l0M); perFile.push(Object.assign({ role: 'lod0', stationId: id }, l0M)); }
    if (l1M) { addTotal('lod1', l1M); perFile.push(Object.assign({ role: 'lod1', stationId: id }, l1M)); }

    const refs = Array.isArray(lay.references) ? lay.references : [];
    refsTotal += refs.length;
    const missingRefs = refs.filter((r) => !existsSync(join(OLD_SITE, r.file || ''))).map((r) => r.file);
    refsMissing += missingRefs.length;

    const notesText = Array.isArray(lay.notes) ? lay.notes.join('\n') : String(lay.notes || '');
    const partialLine = notesText.split(/\r?\n|\.|。/).map((s) => s.trim()).find((s) => /未覆盖|代表性|非全|只做|只覆盖/.test(s)) || null;
    const partialScope = !!partialLine;

    // placement geometry partition (keep / drop / clip) vs source GLB node names
    const geom = pl.geometry || { keep: [], drop: [], clip: [] };
    const dropSet = new Set([...(geom.drop || []), ...(geom.clip || [])]);
    const allPlacement = new Set([...(geom.keep || []), ...dropSet]);
    const srcNodeNames = new Set(srcM.nodeNames);
    const placementEqualsNodes = allPlacement.size === srcNodeNames.size && [...allPlacement].every((n) => srcNodeNames.has(n));
    if (!placementEqualsNodes) problems.push(id + ': placement node-name partition != source nodes');
    let droppedTriangles = 0;
    for (const n of dropSet) droppedTriangles += srcM.nodeTriangleByName[n] || 0;
    srcTerrainTrianglesTotal += droppedTriangles;

    // flags
    const flags = [];
    const stateReasons = [];
    const detailReasons = [];
    const infoFlags = [];
    const aliasOf = ms.aliasOf || null;
    if (aliasOf) {
      flags.push('alias-no-own-lod');
      stateReasons.push('alias-no-own-lod');
      detailReasons.push('旧站 world 层 aliasOf=' + aliasOf + '（无独立 LOD0/LOD1；ownerGeometry=' + ((ms.stats && ms.stats.ownerGeometry) || aliasOf) + '），独立 source GLB ' + fmtInt(srcM.triangles) + ' tris 存在 → 需拆独立 LOD 或落 alias 合同');
    }
    if (l0M && l0M.triangles > BUDGETS.lod0Triangles) {
      flags.push('lod0-over-200k-budget');
      stateReasons.push('lod0-over-200k-budget');
      detailReasons.push('LOD0 实测 ' + fmtInt(l0M.triangles) + ' tris > 200,000 建议上限（PANORAMA-MASTERPLAN §3.3，未锁参）');
    }
    if (l1M && l1M.triangles > BUDGETS.lod1Triangles) {
      flags.push('lod1-over-30k-budget');
      stateReasons.push('lod1-over-30k-budget');
      detailReasons.push('LOD1 实测 ' + fmtInt(l1M.triangles) + ' tris > 30,000 建议上限（PANORAMA-MASTERPLAN §3.3，未锁参）');
    }
    if (srcM.maxImageDim > BUDGETS.textureMaxDim) {
      flags.push('texture-over-2k-budget');
      stateReasons.push('texture-over-2k-budget');
      detailReasons.push('贴图最大边 ' + srcM.maxImageDim + 'px > 2048 建议上限（' + srcM.imagesOver2048.length + ' 张超限：' + srcM.imagesOver2048.map((x) => x.name + ' ' + x.width + 'x' + x.height).join('; ') + '）');
    }
    if (refs.length === 0) {
      flags.push('no-reference-photos');
      stateReasons.push('no-reference-photos');
      detailReasons.push('layout.references=[]，无实拍参考图 → 需补参考/证据');
    }
    if (partialScope) {
      flags.push('partial-scope');
      stateReasons.push('partial-scope');
      detailReasons.push('layout.notes 自述仅覆盖代表性片段：' + partialLine);
    }
    if (dropSet.size > 0) infoFlags.push('source-has-terrain-shell');
    if (l0M && l0M.triangles < srcM.triangles) infoFlags.push('lod0-trimmed');
    if (ms.stats && Array.isArray(ms.stats.lod0ExcludedNodes) && ms.stats.lod0ExcludedNodes.length > 0) infoFlags.push('lod0-trimmed-by-override');
    if (l0M && l0M.images < srcM.images) infoFlags.push('lod0-images-pruned');

    let state = 'ready';
    if (flags.some((f) => REBUILD_FLAGS.includes(f))) state = 'rebuild';
    else if (flags.some((f) => FIX_FLAGS.includes(f))) state = 'fix';
    for (const f of flags) addFlag(f, id);
    for (const f of infoFlags) addFlag(f, id);

    // --- cross checks ---
    if (l0M) {
      const d0 = bboxDelta(l0M.bbox, ms.bounds);
      if (d0 > maxLod0BboxDelta) maxLod0BboxDelta = d0;
      if (d0 > 0.01) problems.push(id + ': lod0 bbox vs manifest.bounds delta ' + d0);
    }
    const dims = lay.dimensionsM || null;
    if (dims && srcM.bbox) {
      const dd = Math.max(Math.abs(srcM.bbox.size[0] - dims.x), Math.abs(srcM.bbox.size[1] - dims.y), Math.abs(srcM.bbox.size[2] - dims.z));
      if (dd > maxDimDelta) maxDimDelta = dd;
      if (dd > 0.1) problems.push(id + ': source bbox size vs layout.dimensionsM delta ' + dd);
    }
    imageDecodeFailuresTotal += srcM.imageDecodeFailures + (l0M ? l0M.imageDecodeFailures : 0) + (l1M ? l1M.imageDecodeFailures : 0);
    externalUrisTotal += srcM.externalImageUris + (l0M ? l0M.externalImageUris : 0) + (l1M ? l1M.externalImageUris : 0);
    missingTexRefsTotal += srcM.missingTextureRefs + (l0M ? l0M.missingTextureRefs : 0) + (l1M ? l1M.missingTextureRefs : 0);

    const layStats = lay.stats || {};
    const anchor = ms.anchor;
    const placementAnchor = pl.anchor;
    const anchorMatchesPlacement = JSON.stringify(anchor) === JSON.stringify(placementAnchor);

    ledger.push({ stationId: id, role: 'source', path: sf.rel, bytes: srcM.bytes, sha256: srcM.sha256, triangles: srcM.triangles });
    if (l0M) ledger.push({ stationId: id, role: 'lod0', path: l0M.path, bytes: l0M.bytes, sha256: l0M.sha256, triangles: l0M.triangles });
    if (l1M) ledger.push({ stationId: id, role: 'lod1', path: l1M.path, bytes: l1M.bytes, sha256: l1M.sha256, triangles: l1M.triangles });

    const sourceProject = lay.sourceProject || null;
    const sourceProjectExists = sourceProject ? existsSync(join(OLD_SITE, sourceProject)) : false;

    landmarks.push({
      stationId: id,
      order: st.order,
      name: st.name,
      englishName: st.englishName || null,
      chapter: st.chapter,
      type: st.type || null,
      hotspot: hs ? { id: hs.id, index: hotspotIndex.get(id), x: hs.x, y: hs.y, z: hs.z } : null,
      routeStation: { s: st.s, sourceS: st.sourceS, x: st.x, z: st.z, lat: st.lat, lon: st.lon, altitudeM: st.altitudeM, confidence: st.confidence, portalIds: st.portalIds || [] },
      anchor: { x: anchor.x, z: anchor.z, baseElevationM: anchor.baseElevationM, yawDeg: anchor.yawDeg },
      placementAnchor: { x: placementAnchor.x, z: placementAnchor.z, baseElevationM: placementAnchor.baseElevationM, yawDeg: placementAnchor.yawDeg },
      anchorMatchesPlacement,
      anchorNote: anchorMatchesPlacement ? null : (id === 'shibapan' ? 'manifest.anchor = M9 shibapan warp 后 anchor；placementAnchor 为 pre-warp prior（manifest.warp.applied=true）' : 'alias 站：manifest.anchor 取 warped centerline anchor，placementAnchor 为 pre-warp prior'),
      aliasOf,
      state,
      stateReasons,
      detailReasons,
      flags,
      infoFlags,
      source: Object.assign(baseSummary(srcM), {
        kind: sf.kind,
        bboxLocal: srcM.bbox,
        layoutReported: { triangles: layStats.triangles === undefined ? null : layStats.triangles, vertices: layStats.vertices === undefined ? null : layStats.vertices, bytes: layStats.bytes === undefined ? null : layStats.bytes, dimensionsM: dims },
      }),
      lods: {
        lod0: l0M ? Object.assign(baseSummary(l0M), { bboxWorld: l0M.bbox, manifestReported: { triangles: ms.lod0.triangles, bytes: ms.lod0.bytes, bounds: ms.bounds }, bboxMatchesManifest: bboxDelta(l0M.bbox, ms.bounds) <= 0.01 }) : null,
        lod1: l1M ? Object.assign(baseSummary(l1M), { bboxWorld: l1M.bbox, manifestReported: { triangles: ms.lod1.triangles, bytes: ms.lod1.bytes } }) : null,
      },
      terrainShell: {
        inSource: dropSet.size > 0,
        clipNodes: geom.clip || [],
        dropNodes: geom.drop || [],
        nodeCount: dropSet.size,
        droppedTriangles,
        droppedTriSharePct: srcM.triangles > 0 ? Math.round((droppedTriangles / srcM.triangles) * 1000) / 10 : 0,
        lod0TrimmedTriangles: l0M ? srcM.triangles - l0M.triangles : null,
        lod0TrimmedByOverride: !!(ms.stats && ms.stats.lod0ExcludedNodes && ms.stats.lod0ExcludedNodes.length),
        lod0ExcludedNodes: (ms.stats && ms.stats.lod0ExcludedNodes) || [],
      },
      grounding: {
        lod0BboxMinY: l0M ? l0M.bbox.min[1] : null,
        anchorBaseElevationM: anchor.baseElevationM,
        lod0MinYMinusAnchorBaseM: l0M ? Math.round((l0M.bbox.min[1] - anchor.baseElevationM) * 100) / 100 : null,
        demAtAnchorM: ms.demAtAnchorM === undefined ? null : ms.demAtAnchorM,
        baseMinusDemM: ms.baseMinusDemM === undefined ? null : ms.baseMinusDemM,
        verticalGapM: (ms.stats && ms.stats.verticalGapM) || null,
        verifiedInField: false,
      },
      provenance: {
        origin: 'legacy-old-site-readonly',
        oldSiteModelPath: sf.rel,
        oldSiteLayoutPath: 'public/v2/layout/' + id + '.json',
        oldSiteManifestPath: 'public/v2/world/manifest.json',
        sourceProject,
        sourceProjectExists,
        license: 'MIT (claimed: old-site project-original procedural model)',
        licenseStatus: 'claimed-not-legally-reviewed',
        licenseEvidence: ['docs/CREDITS.md:20', 'docs/v2/M11_CORRIDOR_PLAN.md:29', 'docs/v2/M11_CORRIDOR_PLAN.md:30'],
        referenceCount: refs.length,
        referenceFilesMissing: missingRefs.length,
        referenceFiles: refs.map((r) => r.file || null),
        referenceNote: refs.length ? '旧站官网/参考图，第三方版权，仅作参考，不随模型再分发' : '无实拍参考图（layout.references=[]）',
      },
    });

    // --- per-item cross checks accumulated into evidence arrays ---
    perFile[perFile.length - 1].stationId = id;
  }

  // --- global checks after loop ---
  const allMeasured = perFile.length === 72;
  check('glb-measured-72-files', allMeasured, 'source 26 + lod0 23 + lod1 23 = ' + perFile.length);
  check('glb-length-matches-declared', perFile.every((m) => m.lengthMatches), '');
  check('glb-no-external-image-uris', externalUrisTotal === 0, 'externalImageUris=' + externalUrisTotal);
  check('glb-no-missing-texture-refs', missingTexRefsTotal === 0, 'missingTextureRefs=' + missingTexRefsTotal);
  check('glb-images-decodable-dims', imageDecodeFailuresTotal === 0, 'imageDecodeFailures=' + imageDecodeFailuresTotal);
  check('no-placement-node-name-mismatch', problems.filter((p) => p.includes('partition')).length === 0, '');
  check('lod0-bbox-equals-manifest-bounds', maxLod0BboxDelta <= 0.01, 'maxDelta=' + maxLod0BboxDelta.toFixed(4) + 'm');
  check('source-bbox-size-equals-layout-dims', maxDimDelta <= 0.1, 'maxDelta=' + maxDimDelta.toFixed(3) + 'm');
  check('lod0-mesh-node-transforms-world-baked', perFile.filter((m) => m.role === 'lod0').every((m) => m.meshNodesWithTransform === 0), '');
  check('lod1-mesh-node-transforms-world-baked', perFile.filter((m) => m.role === 'lod1').every((m) => m.meshNodesWithTransform === 0), '');
  check('references-all-exist', refsMissing === 0, 'refs=' + refsTotal + ', missing=' + refsMissing);
  check('all-states-known', landmarks.length === 26 && landmarks.every((l) => ['ready', 'fix', 'rebuild'].includes(l.state)), '');
  check('states-sum-26', landmarks.filter((l) => l.state === 'ready').length + landmarks.filter((l) => l.state === 'fix').length + landmarks.filter((l) => l.state === 'rebuild').length === 26, '');
  check('non-ready-have-reasons', landmarks.every((l) => l.state === 'ready' || l.stateReasons.length > 0), '');
  check('reconciliation-25-is-26-minus-daimiao', stationIds.filter((x) => x !== 'daimiao').length === 25, '26 - daimiao = ' + stationIds.filter((x) => x !== 'daimiao').length);
  check('hash-ledger-unique-72', new Set(ledger.map((x) => x.sha256)).size === ledger.length, ledger.length + ' hashes');
  check('no-problems', problems.length === 0, problems.slice(0, 5).join(' | '));

  // --- tri cross checks vs layout / manifest (measured vs reported) ---
  let triMismatch = [];
  let bytesMismatch = [];
  for (const l of landmarks) {
    const s = l.source;
    if (s.layoutReported.triangles !== null && s.layoutReported.triangles !== s.triangles) triMismatch.push(l.stationId + ':layout');
    if (s.layoutReported.bytes !== null && s.layoutReported.bytes !== s.bytes) bytesMismatch.push(l.stationId + ':srcLayout');
    if (l.lods.lod0) {
      if (l.lods.lod0.manifestReported.triangles !== l.lods.lod0.triangles) triMismatch.push(l.stationId + ':lod0');
      if (l.lods.lod0.manifestReported.bytes !== l.lods.lod0.bytes) bytesMismatch.push(l.stationId + ':lod0');
    }
    if (l.lods.lod1) {
      if (l.lods.lod1.manifestReported.triangles !== l.lods.lod1.triangles) triMismatch.push(l.stationId + ':lod1');
      if (l.lods.lod1.manifestReported.bytes !== l.lods.lod1.bytes) bytesMismatch.push(l.stationId + ':lod1');
    }
  }
  check('tri-measured-equals-layout-and-manifest', triMismatch.length === 0, 'mismatches=' + triMismatch.length + (triMismatch.length ? ' ' + triMismatch.join(',') : ''));
  check('bytes-measured-equals-layout-and-manifest', bytesMismatch.length === 0, 'mismatches=' + bytesMismatch.length + (bytesMismatch.length ? ' ' + bytesMismatch.join(',') : ''));

  // --- stats cross-check (manifest.stats fields) ---
  let statsMismatch = [];
  for (const l of landmarks) {
    const ms = manifestById.get(l.stationId);
    if (l.lods.lod0 && ms.stats && ms.stats.lod0Tris !== undefined && ms.stats.lod0Tris !== l.lods.lod0.triangles) statsMismatch.push(l.stationId + ':lod0Tris');
    if (l.lods.lod1 && ms.stats && ms.stats.lod1Tris !== undefined && ms.stats.lod1Tris !== l.lods.lod1.triangles) statsMismatch.push(l.stationId + ':lod1Tris');
    if (ms.stats && ms.stats.sourceTris !== undefined && ms.stats.sourceTris !== l.source.triangles) statsMismatch.push(l.stationId + ':sourceTris');
  }
  check('manifest-stats-tri-match', statsMismatch.length === 0, statsMismatch.join(',') || 'ok');

  // --- reconciliation + provenance quotes ---
  const qref = (relRepo, line, needle) => {
    try {
      const lines = readText(join(OLD_SITE, relRepo)).split(/\r?\n/);
      const text = (lines[line - 1] || '').trim();
      return { path: relRepo, line, text, verified: needle ? text.includes(needle) : text.length > 0 };
    } catch (err) {
      return { path: relRepo, line, text: null, verified: false };
    }
  };
  const q25 = [
    qref('openworld/docs/plans/PANORAMA-MASTERPLAN.md', 23, '建议以 26 个可到达景点为 canonical list'),
    qref('docs/v2/PLAN.md', 10, '“25 个景点”指岱宗坊→日观峰·拱北石（25 站）'),
    qref('docs/v2/M2_GATE.md', 1, '全山 25 景 + 岱庙（26 站）'),
    qref('docs/v2/M2_GATE.md', 5, '25 站红门御道 + 岱庙 = 26 站'),
    qref('docs/v2/PREVIEW.md', 128, '25 站红门御道 + 岱庙'),
  ];
  const qBudget = [
    qref('openworld/docs/plans/PANORAMA-MASTERPLAN.md', 99, 'hero 目标 ≤200k 三角；LOD1 ≤30k'),
  ];
  const qLicense = [
    qref('docs/CREDITS.md', 20, '本项目自建/程序生成的三维模型与材质数据'),
    qref('docs/v2/M11_CORRIDOR_PLAN.md', 29, '项目 MIT + 引用志书'),
    qref('docs/v2/M11_CORRIDOR_PLAN.md', 30, '项目 MIT'),
    qref('docs/v2/PLAN.md', 35, '不引入未授权扫描/模型'),
    qref('docs/v2/M2_GATE.md', 48, '这是精雕批量，不是测绘扫描'),
  ];

  // --- public panorama candidate (aux) ---
  let taishanPanorama = null;
  const panoAbs = join(OLD_SITE, 'public/models/taishan-panorama.glb');
  if (existsSync(panoAbs)) {
    const pm = measure(panoAbs, 'public/models/taishan-panorama.glb');
    taishanPanorama = Object.assign({ note: '旧站总览底图候选；不属于 26 站 landmark 清单' }, pm);
  }
  const trailGlbs = listDirSuffix(worldDir, '.glb').filter((f) => !/\.lod[01]\.glb$/.test(f)).map((f) => ({ file: 'public/v2/world/' + f, bytes: statSync(join(worldDir, f)).size }));

  // --- aggregate counts / states ---
  const states = { ready: [], fix: [], rebuild: [] };
  for (const l of landmarks) states[l.state].push(l.stationId);
  const stateCounts = { ready: states.ready.length, fix: states.fix.length, rebuild: states.rebuild.length, unknown: 0 };

  const seedOrder = Array.isArray(seed) ? seed.map((s) => s.id) : [];
  const seedOrderMatches = JSON.stringify(seedOrder) === JSON.stringify(stationIds);
  check('landmarks-seed-order-equals-route-stations', seedOrderMatches, seedOrderMatches ? 'same order' : 'order differs');

  const reconciliation = {
    canonicalCount: 26,
    canonicalSource: 'openworld/world-src/route-stations.json',
    canonicalRule: '以 route-stations.json 的 26 站为唯一 stationId 主键清单；daimiao 与 riguanfeng 都算；26 个 hotspot / 26 个 source GLB 逐字同名。',
    counts: {
      routeStations: stations.length,
      panoramaHotspots: hotspots.length,
      worldManifestStops: manifestStops.length,
      worldManifestSelfGeometryStops: selfGeometryStops.length,
      worldManifestAliasStops: aliasStops.length,
      legacySourceModels: sourceFiles.length,
      legacyLandmarks: kindCounts.landmark,
      legacyPilots: kindCounts.pilot,
      layouts: layoutFiles.length,
      landmarksSeed: Array.isArray(seed) ? seed.length : null,
      oldDataStops: oldDataStopsCount,
      worldLod0Files: lodFileNames.filter((f) => f.endsWith('.lod0.glb')).length,
      worldLod1Files: lodFileNames.filter((f) => f.endsWith('.lod1.glb')).length,
      worldLodFiles: lodFileNames.length,
    },
    where25ComesFrom: q25,
    what25Means: '25 = 26 − daimiao：旧 v2 方案把岱庙单列为“起点核心景区”，只把岱宗坊→日观峰·拱北石计为 25 个景点。仓库里没有一份独立的 25 项站表；25 只是 26 站去掉 daimiao 后的计数。',
    excludedFrom25: 'daimiao',
    check25: { rule: 'stationIds without daimiao', count: stationIds.filter((x) => x !== 'daimiao').length, holds: stationIds.filter((x) => x !== 'daimiao').length === 25 },
    decision: 'canonical = 26（26 个可到达景点都进 inventory，含 daimiao 与 riguanfeng·拱北石）。若 UI 仍用“25 景”，必须先内容提案明确“岱庙单列为起点核心景区（不在 25 计数内）”，不得静默漏掉已有模型。',
    correctionsToMasterplan: [
      'PANORAMA-MASTERPLAN §0 写“lod0/lod1 共 48 个 GLB” → 实测 46（23 lod0 + 23 lod1）。3 个 alias 站（yitianmen→hongmengong、shengxianfang→shibapan、nantianmen→shibapan）没有自己的 LOD 文件；它们各有独立 source GLB（来自 public/v2/models/landmarks/），不在 world LOD 层。',
      'PANORAMA-MASTERPLAN §0 写“26 个景点 GLB 约 310.3 MB” → 实测 26 个文件 325,324,432 B = 310.25 MiB = 325.32 MB（十进制）；若按 MiB 计一致，文档需标单位。',
      '旧站文档 docs/v2/PREVIEW.md:85 / M2_GATE.md:24 写 bixiaci 81,348 tris → 实测 252,554（M4 后升级，旧 doc 未更新）。旧站 26 站合计 2,587,837 → 实测 2,759,043（差值 171,206 = bixiaci 升级）。',
      'PANORAMA-MASTERPLAN §3.4 的四段分组（5/6/9/6）与 route-stations.json chapter（4/6/10/6）不同：hongmengong 在 §3.4 归“山麓/入门”，chapter 是“红门幽境”；zhongtianmen 在 §3.4 归“红门幽境”，chapter 是“中天云梯”；kuaihuosanli 在 §3.4 归“中天云梯”，chapter 是“中天云梯”一致。area 若取 chapter，需在文档注明不等于 §3.4 分组。',
      '旧站 manifest.anchor 与 world-placement.anchor 有 3 站不等（shibapan / shengxianfang / nantianmen），原因是 M9 shibapan warp（manifest.warp）。world-baked LOD0 依 manifest.anchor 烘；inventory 同时给 anchor(manifest) 与 placementAnchor(legacy prior)。',
    ],
  };

  const classification = {
    basis: 'P0 桌面审计（desk audit）：旧站 GLB 二进制实测 + 旧站 manifest / world-placement / layout 文档交叉核对。不含视觉质量盲评，不是“成品可用”声明。',
    precedence: ['rebuild', 'fix', 'ready'],
    definitions: {
      ready: '可作 remaster 底材候选：独立 source GLB + 独立 LOD0 + 独立 LOD1，GLB 可解析、贴图全内嵌无缺、bbox 与 manifest 一致，且没有 fix/rebuild 触发 flag。',
      fix: '可作 remaster 底材但需先修：触发至少一个 fix flag（alias 无独立 LOD / 超预算 / 贴图超 2K / 无参考图）。',
      rebuild: '旧站资产范围不足（自述只做代表性片段），建议 hero 重制/扩面。',
    },
    budgets: { lod0Triangles: BUDGETS.lod0Triangles, lod1Triangles: BUDGETS.lod1Triangles, textureMaxDim: BUDGETS.textureMaxDim, source: 'PANORAMA-MASTERPLAN.md §3.3 建议门槛（真机后锁参）' },
    flagRules: {
      'alias-no-own-lod': '旧站 world manifest 为 aliasOf，无独立 LOD0/LOD1（source GLB 存在）',
      'lod0-over-200k-budget': '实测 LOD0 triangles > 200,000',
      'lod1-over-30k-budget': '实测 LOD1 triangles > 30,000',
      'texture-over-2k-budget': '实测内嵌贴图最大边 > 2048px',
      'no-reference-photos': 'layout.references=[]',
      'partial-scope': 'layout.notes 自述只覆盖代表性片段（未覆盖全段）',
      'source-has-terrain-shell': 'info：source GLB 内含 placement.drop/clip 的地形/背景壳节点（LOD0 已剔除）',
      'lod0-trimmed': 'info：LOD0 triangles < source triangles',
      'lod0-trimmed-by-override': 'info：manifest.stats.lod0ExcludedNodes 非空（LOD0 override，仅 shibapan）',
      'lod0-images-pruned': 'info：LOD0 images < source images',
    },
    caveat: 'state 是 P0 处置建议，不是 P1 验收；每站仍需 P1 视觉复核后才可进发布候选。license 为旧站文档自述，需 owner 发布前复核。',
  };

  const counts = {
    stations: landmarks.length,
    withHotspot: landmarks.filter((l) => l.hotspot).length,
    withSourceModel: landmarks.filter((l) => l.source).length,
    withOwnLod0: landmarks.filter((l) => l.lods.lod0).length,
    withOwnLod1: landmarks.filter((l) => l.lods.lod1).length,
    withAlias: landmarks.filter((l) => l.aliasOf).length,
    withReferences: landmarks.filter((l) => l.provenance.referenceCount > 0).length,
    withoutReferences: landmarks.filter((l) => l.provenance.referenceCount === 0).length,
    withMissingTextures: landmarks.filter((l) => l.source.missingTextureRefs > 0).length,
    states: stateCounts,
  };

  const inventory = {
    schemaVersion: 'panorama-landmark-inventory-1',
    generatedAt: new Date().toISOString(),
    generatedBy: 'scripts/panorama-inventory.mjs',
    title: '全景游泰山 2.0 · P0 景点资产清单（26 站，旧站只读审计）',
    status: 'p0-desk-audit',
    pathBase: 'shuyou-taishan repo root（旧站根；openworld 文件在 openworld/ 下）',
    oldSite: { root: '.', readOnly: true, note: '旧站只读：本脚本只读 <old-site> 文件，不写、不复制、不改名。' },
    coordinateSystem: manifest.coordinateSystem,
    manifest: { generatedAt: manifest.generatedAt || null, generator: manifest.generator || null, units: manifest.units || null },
    warp: manifest.warp ? { applied: !!manifest.warp.applied, stop: manifest.warp.stop || null, affectedStops: manifest.warp.affectedStops || [] } : null,
    canonical: {
      stationCount: 26,
      stationIds,
      stationSource: 'openworld/world-src/route-stations.json',
      stationSourceSha256: sha256(readFileSync(routeStationsAbs)),
      hotspotSource: 'public/models/panorama-layout.json',
      hotspotSourceSha256: sha256(readFileSync(layoutPathAbs)),
      hotspotCount: hotspots.length,
      hotspotIdsMatchStations: JSON.stringify(hotspots.map((h) => h.id)) === JSON.stringify(stationIds),
      legacySourceModelCount: sourceFiles.length,
      legacySourceModelBytes: total.source.bytes,
      legacySourceModelTriangles: total.source.triangles,
      worldManifestStops: manifestStops.length,
      selfGeometryStops: selfGeometryStops.length,
      aliasStops: aliasStops.map((s) => ({ stationId: s.id, aliasOf: s.aliasOf })),
      worldLod0Count: total.lod0.files,
      worldLod1Count: total.lod1.files,
      worldLodFileCount: total.lod0.files + total.lod1.files,
      worldLod0Triangles: total.lod0.triangles,
      worldLod1Triangles: total.lod1.triangles,
      worldLod0Bytes: total.lod0.bytes,
      worldLod1Bytes: total.lod1.bytes,
      worldLodFilesClaimedByMasterplan: 48,
      worldLodFilesMeasured: total.lod0.files + total.lod1.files,
    },
    counts,
    states,
    stateCounts,
    flagSummary,
    flagCounts: Object.fromEntries(Object.entries(flagSummary).map(([k, v]) => [k, v.length])),
    totals: total,
    reconciliation,
    classification,
    assetLedger: ledger,
    landmarks,
  };

  // --- audit evidence ---
  const audit = {
    schemaVersion: 'panorama-p0-inventory-audit-1',
    generatedAt: inventory.generatedAt,
    generatedBy: 'scripts/panorama-inventory.mjs',
    script: { path: 'openworld/scripts/panorama-inventory.mjs', sha256: sha256(readFileSync(SCRIPT_PATH)) },
    oldSite: { root: '.', readOnly: true },
    measurementMethod: {
      triangles: 'per mesh primitive: indices accessor.count / 3 (mode 4); POSITION accessor.count / 3 when indices absent; TRIANGLE_STRIP/FAN = count - 2; other modes counted as nonTrianglePrimitives',
      vertices: 'positionRefs = sum of POSITION accessor.count across primitives (NOT deduplicated)',
      bbox: 'union of 8 corner transforms of each POSITION accessor min/max through node world matrix (TRS/matrix); source bbox is model-local; lod0/lod1 bboxes are world-baked (mesh node transforms = 0)',
      imageDim: 'read embedded PNG IHDR / JPEG SOF / WebP header from the BIN chunk bufferView; no external image URIs present',
      crossCheck: 'layout.stats.triangles, manifest.lod0/lod1.triangles, manifest.stats.*, manifest.bounds are compared to measured values (not used as measured source)',
    },
    inputs: [],
    checks,
    problems,
    reconciliation,
    classification,
    flagSummary,
    perFile,
    aux: {
      taishanPanorama,
      worldDirNonLodGlbs: trailGlbs,
      sourceProjectExists: landmarks.filter((l) => l.provenance.sourceProjectExists).length,
      licenseQuotes: qLicense,
      budgetQuotes: qBudget,
    },
  };

  // --- inputs ledger (sha256 of every input we consumed) ---
  const inputRecords = [];
  const inSeen = new Set();
  function addInput(role, relRepo, bytes, sha) { if (inSeen.has(relRepo)) return; inSeen.add(relRepo); inputRecords.push({ role, path: relRepo, bytes, sha256: sha }); }
  addInput('canonical-stations', 'openworld/world-src/route-stations.json', statSync(routeStationsAbs).size, sha256(readFileSync(routeStationsAbs)));
  addInput('hotspot-layout', 'public/models/panorama-layout.json', statSync(layoutPathAbs).size, sha256(readFileSync(layoutPathAbs)));
  addInput('world-manifest', 'public/v2/world/manifest.json', statSync(manifestAbs).size, sha256(readFileSync(manifestAbs)));
  addInput('world-placement', 'public/v2/data/world-placement.json', statSync(join(OLD_SITE, 'public/v2/data/world-placement.json')).size, sha256(readFileSync(join(OLD_SITE, 'public/v2/data/world-placement.json'))));
  addInput('landmarks-seed', 'public/v2/data/landmarks.seed.json', statSync(join(OLD_SITE, 'public/v2/data/landmarks.seed.json')).size, sha256(readFileSync(join(OLD_SITE, 'public/v2/data/landmarks.seed.json'))));
  for (const f of layoutFiles) addInput('layout', 'public/v2/layout/' + f, statSync(join(layoutDir, f)).size, sha256(readFileSync(join(layoutDir, f))));
  for (const m of perFile) addInput(m.role, m.path, m.bytes, m.sha256);
  for (const doc of ['openworld/docs/plans/PANORAMA-MASTERPLAN.md', 'docs/CREDITS.md', 'docs/v2/PLAN.md', 'docs/v2/M2_GATE.md', 'docs/v2/PREVIEW.md', 'docs/v2/M11_CORRIDOR_PLAN.md']) {
    try { const p = join(OLD_SITE, doc); addInput('doc', doc, statSync(p).size, sha256(readFileSync(p))); } catch (err) { /* optional */ }
  }
  inputRecords.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  audit.inputs = inputRecords;
  audit.inputsDigest = sha256(Buffer.from(inputRecords.map((r) => r.path + ':' + r.sha256).join('\n')));
  inventory.inputsDigest = audit.inputsDigest;

  return { inventory, audit, checks };
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

function buildSummaryMarkdown(inventory, audit, checks) {
  const L = [];
  const c = inventory.canonical;
  const t = inventory.totals;
  L.push('# P0 全景资产只读审计 · 证据摘要');
  L.push('');
  L.push('> 自动生成：`openworld/scripts/panorama-inventory.mjs` · ' + inventory.generatedAt);
  L.push('> inventory: `openworld/world-src/panorama/landmark-inventory.json` · inputsDigest `' + inventory.inputsDigest + '`');
  L.push('');
  L.push('## 1. Joins / counts');
  L.push('');
  L.push('| 口径 | 数量 |');
  L.push('|---|---:|');
  L.push('| route-stations 站 | ' + c.stationCount + ' |');
  L.push('| panorama-layout hotspots | ' + c.hotspotCount + ' |');
  L.push('| world manifest stops | ' + c.worldManifestStops + ' |');
  L.push('| self-geometry stops | ' + c.selfGeometryStops + ' |');
  L.push('| alias stops | ' + c.aliasStops.length + ' (' + c.aliasStops.map((a) => a.stationId + '->' + a.aliasOf).join(', ') + ') |');
  L.push('| source models (landmarks + pilots) | ' + c.legacySourceModelCount + ' = ' + c.legacySourceModelCount + ' |');
  L.push('| world lod0 files | ' + c.worldLod0Count + ' |');
  L.push('| world lod1 files | ' + c.worldLod1Count + ' |');
  L.push('| world lod files (lod0+lod1) | ' + c.worldLodFileCount + ' |');
  L.push('| layouts | ' + audit.reconciliation.counts.layouts + ' |');
  L.push('| references files | ' + inventory.landmarks.reduce((a, l) => a + l.provenance.referenceCount, 0) + ' (missing ' + inventory.landmarks.reduce((a, l) => a + l.provenance.referenceFilesMissing, 0) + ') |');
  L.push('');
  L.push('## 2. 实测 totals（全部来自 GLB 二进制）');
  L.push('');
  L.push('| 集 | files | bytes | triangles | positionRefs | images | imageBytes | materials |');
  L.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const k of ['source', 'lod0', 'lod1']) {
    const x = t[k];
    L.push('| ' + k + ' | ' + x.files + ' | ' + fmtInt(x.bytes) + ' | ' + fmtInt(x.triangles) + ' | ' + fmtInt(x.positionRefs) + ' | ' + x.images + ' | ' + fmtInt(x.imageBytes) + ' | ' + x.materials + ' |');
  }
  L.push('');
  L.push('## 3. States（desk audit 建议，不是视觉验收）');
  L.push('');
  L.push('- ready (' + inventory.stateCounts.ready + '): ' + inventory.states.ready.join(', '));
  L.push('- fix (' + inventory.stateCounts.fix + '): ' + inventory.states.fix.join(', '));
  L.push('- rebuild (' + inventory.stateCounts.rebuild + '): ' + inventory.states.rebuild.join(', '));
  L.push('- unknown: ' + inventory.stateCounts.unknown);
  L.push('');
  L.push('## 4. Flag summary');
  L.push('');
  for (const [k, ids] of Object.entries(inventory.flagSummary)) L.push('- `' + k + '` (' + ids.length + '): ' + ids.join(', '));
  L.push('');
  L.push('## 5. Per-station (26)');
  L.push('');
  L.push('| # | stationId | chapter | src tris | src B | lod0 tris | lod1 tris | refs | state | flags |');
  L.push('|---:|---|---|---:|---:|---:|---:|---:|---|---|');
  for (const l of inventory.landmarks) {
    L.push('| ' + l.order + ' | ' + l.stationId + ' | ' + l.chapter + ' | ' + l.source.triangles + ' | ' + l.source.bytes + ' | ' + (l.lods.lod0 ? l.lods.lod0.triangles : '-') + ' | ' + (l.lods.lod1 ? l.lods.lod1.triangles : '-') + ' | ' + l.provenance.referenceCount + ' | ' + l.state + ' | ' + (l.flags.join(', ') || '-') + ' |');
  }
  L.push('');
  L.push('## 6. Checks (' + checks.filter((x) => x.ok).length + '/' + checks.length + ' pass)');
  L.push('');
  for (const ch of checks) L.push('- ' + (ch.ok ? 'PASS' : 'FAIL') + ' `' + ch.id + '`' + (ch.detail ? ' — ' + ch.detail : ''));
  L.push('');
  L.push('## 7. 26 vs 25');
  L.push('');
  L.push('- ' + inventory.reconciliation.what25Means);
  L.push('- 26 − daimiao = ' + inventory.reconciliation.check25.count + '（' + (inventory.reconciliation.check25.holds ? 'holds' : 'FAILS') + '）');
  L.push('- 决定：' + inventory.reconciliation.decision);
  L.push('- 数字校正：');
  for (const x of inventory.reconciliation.correctionsToMasterplan) L.push('  - ' + x);
  L.push('');
  return L.join('\n') + '\n';
}

function printSummary(inventory, checks) {
  const c = inventory.canonical;
  const failed = checks.filter((x) => !x.ok);
  console.log('[pano-inventory] old-site (read-only): ' + OLD_SITE);
  console.log('[join] stations=' + inventory.counts.stations + ' hotspots=' + c.hotspotCount + ' sourceGLB=' + c.legacySourceModelCount + ' lod0=' + c.worldLod0Count + ' lod1=' + c.worldLod1Count + ' alias=' + c.aliasStops.length);
  console.log('[measured] source ' + fmtInt(inventory.totals.source.triangles) + ' tris / ' + fmtInt(inventory.totals.source.bytes) + ' B; lod0 ' + fmtInt(inventory.totals.lod0.triangles) + ' tris / ' + fmtInt(inventory.totals.lod0.bytes) + ' B; lod1 ' + fmtInt(inventory.totals.lod1.triangles) + ' tris / ' + fmtInt(inventory.totals.lod1.bytes) + ' B');
  console.log('[states] ready ' + inventory.stateCounts.ready + ' | fix ' + inventory.stateCounts.fix + ' | rebuild ' + inventory.stateCounts.rebuild + ' | unknown ' + inventory.stateCounts.unknown);
  console.log('[checks] ' + (checks.length - failed.length) + ' pass / ' + failed.length + ' fail');
  for (const f of failed) console.log('  FAIL ' + f.id + ' :: ' + f.detail);
}

function main() {
  const out = build();
  const { inventory, audit, checks } = out;
  printSummary(inventory, checks);
  const failed = checks.filter((c) => !c.ok);

  if (CLI.check) {
    if (!existsSync(OUT_PATH)) { console.error('CHECK FAIL: inventory not found: ' + OUT_PATH); process.exit(1); }
    const prev = JSON.parse(readFileSync(OUT_PATH, 'utf8'));
    const norm = (o) => { const x = JSON.parse(JSON.stringify(o)); delete x.generatedAt; return JSON.stringify(x); };
    const a = norm(prev), b = norm(inventory);
    if (a === b) console.log('CHECK PASS: measured inventory == ' + OUT_PATH);
    else { console.log('CHECK FAIL: measured inventory differs from ' + OUT_PATH); process.exitCode = 1; }
    if (failed.length) process.exitCode = 1;
    return;
  }

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(inventory, null, 2) + '\n', 'utf8');
  writeFileSync(join(EVIDENCE_DIR, 'audit.json'), JSON.stringify(audit, null, 2) + '\n', 'utf8');
  writeFileSync(join(EVIDENCE_DIR, 'audit-summary.md'), buildSummaryMarkdown(inventory, audit, checks), 'utf8');
  console.log('[write] ' + OUT_PATH);
  console.log('[write] ' + join(EVIDENCE_DIR, 'audit.json'));
  console.log('[write] ' + join(EVIDENCE_DIR, 'audit-summary.md'));
  if (failed.length) process.exitCode = 1;
}

main();
