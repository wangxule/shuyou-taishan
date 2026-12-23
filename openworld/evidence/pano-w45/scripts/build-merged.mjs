/**
 * W45 build-merged.mjs — chunked static world merge prototype (full route, default standard tier).
 * Merges into 66 s-cell chunks: route deck/stairs visuals + landmark LOD0 + landscape terrain (main+zones+benches+rims)
 *   + W4 city-street + W18 street-C mainline. Dynamic content is NOT included (avatar/NPC/living FX/weather/vegetation instances).
 * Outputs: .tmp/pano-w45/proto/chunks/<cellId>.static.glb (geometry-only, palette vertex colours, 1 material)
 *          .tmp/pano-w45/proto/merged-manifest.json
 * NOTE: never touches public/data or world-src.
 */
import fs from 'node:fs';
import path from 'node:path';
const ROOT = process.cwd();
const DATA = path.join(ROOT, 'public', 'data');
const OUT = path.join(ROOT, '.tmp', 'pano-w45', 'proto');
const CH = path.join(OUT, 'chunks');
fs.mkdirSync(CH, { recursive: true });
const T0 = Date.now();
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const world = readJson(path.join(DATA, 'world.v4.json'));
const full = world.routes.find((r) => r.id === 'full');
const cells = full.cells.slice().sort((a, b) => a.s[0] - b.s[0]);
function cellOfS(s) {
  if (s <= cells[0].s[0]) return cells[0];
  let lo = 0, hi = cells.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cells[m].s[0] <= s) lo = m; else hi = m - 1; }
  return cells[lo];
}
const chunks = new Map();
for (const c of cells) chunks.set(c.id, { id: c.id, s: c.s, pos: [], nrm: [], uv: [], col: [], idx: [], vcount: 0, tcount: 0, src: {}, bounds: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
function noteSize(ch, key, tris, verts, bytes) { const o = ch.src[key] || (ch.src[key] = { tris: 0, verts: 0, bytes: 0 }); o.tris += tris; o.verts += verts; o.bytes += bytes; }
const PALETTE = { terrain: [0.46, 0.42, 0.33], route: [0.70, 0.70, 0.67], landmark: [0.80, 0.59, 0.38], city: [0.76, 0.64, 0.42], streetC: [0.63, 0.52, 0.44] };
/** Append an indexed triangle mesh (pos Float32, optional nrm/uv, idx Uint32) to a chunk with a palette colour. */
function appendMesh(ch, key, pos, nrm, uv, idx) {
  const vn = pos.length / 3, tn = idx.length / 3;
  if (!vn || !tn) return;
  const base = ch.vcount;
  ch.pos.push(pos); ch.nrm.push(nrm); ch.uv.push(uv);
  const col = new Float32Array(vn * 3); const p = PALETTE[key] || [0.6, 0.6, 0.6];
  for (let i = 0; i < vn; i++) { col[i * 3] = p[0]; col[i * 3 + 1] = p[1]; col[i * 3 + 2] = p[2]; }
  ch.col.push(col);
  const ii = new Uint32Array(tn * 3); for (let i = 0; i < tn * 3; i++) ii[i] = idx[i] + base; ch.idx.push(ii);
  ch.vcount += vn; ch.tcount += tn;
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < ch.bounds[0]) ch.bounds[0] = x; if (y < ch.bounds[1]) ch.bounds[1] = y; if (z < ch.bounds[2]) ch.bounds[2] = z; if (x > ch.bounds[3]) ch.bounds[3] = x; if (y > ch.bounds[4]) ch.bounds[4] = y; if (z > ch.bounds[5]) ch.bounds[5] = z; }
  noteSize(ch, key, tn, vn, 0);
}
// ---------------- raw GLB reader ----------------
function readGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB: ' + file);
  const jsonLen = buf.readUInt32LE(12); const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binHdr = 20 + jsonLen; let bin = new Uint8Array(0);
  if (binHdr + 8 <= buf.length) { const bl = buf.readUInt32LE(binHdr); if (buf.readUInt32LE(binHdr + 4) === 0x004e4942) bin = buf.subarray(binHdr + 8, binHdr + 8 + bl); }
  return { json, bin, bytes: buf.length };
}
function accessorArray(json, bin, ai) {
  const a = json.accessors[ai], bv = json.bufferViews[a.bufferView];
  const comp = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0; const packed = comp.BYTES_PER_ELEMENT * nc;
  if (!stride || stride === packed) { return new comp(bin.buffer, bin.byteOffset + off, a.count * nc); }
  // strided: copy element-wise (rare; currently unused in our sources)
  const out = new comp(a.count * nc); const dv = new DataView(bin.buffer, bin.byteOffset + off);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < nc; k++) { const o = i * stride + k * comp.BYTES_PER_ELEMENT; out[i * nc + k] = a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o); }
  return out;
}
/** Read one GLB into world-space triangle soup arrays (all mesh nodes assumed identity; verified for this dataset). */
function glbToMesh(file) {
  const { json, bin, bytes } = readGlb(file);
  let posAll = [], nrmAll = [], uvAll = [], idxAll = []; let voff = 0, vtot = 0, ttot = 0;
  for (const node of json.nodes || []) {
    if (node.mesh == null) continue;
    if (node.matrix || node.translation || node.rotation || node.scale) throw new Error('non-identity mesh node in ' + file + ': ' + node.name);
    const mesh = json.meshes[node.mesh];
    for (const p of mesh.primitives || []) {
      if ((p.mode ?? 4) !== 4) continue;
      const pos = accessorArray(json, bin, p.attributes.POSITION); const vn = pos.length / 3;
      const nrm = p.attributes.NORMAL != null ? accessorArray(json, bin, p.attributes.NORMAL) : null;
      const uv = p.attributes.TEXCOORD_0 != null ? accessorArray(json, bin, p.attributes.TEXCOORD_0) : null;
      const ia = accessorArray(json, bin, p.indices);
      // concatenate primitive arrays; indices are local to the primitive
      const posF = new Float32Array(vn * 3); for (let i = 0; i < vn * 3; i++) posF[i] = pos[i];
      const nrmF = new Float32Array(vn * 3); if (nrm) for (let i = 0; i < vn * 3; i++) nrmF[i] = nrm[i];
      const uvF = new Float32Array(vn * 2); if (uv) for (let i = 0; i < vn * 2; i++) uvF[i] = uv[i];
      const idxF = new Uint32Array(ia.length); for (let i = 0; i < ia.length; i++) idxF[i] = ia[i] + voff;
      posAll.push(posF); nrmAll.push(nrmF); uvAll.push(uvF); idxAll.push(idxF);
      voff += vn; vtot += vn; ttot += idxF.length / 3;
    }
  }
  function cat(list, comps) { let n = 0; for (const a of list) n += a.length; const o = new Float32Array(n); let p = 0; for (const a of list) { o.set(a, p); p += a.length; } return o; }
  let idx = new Uint32Array(0); { let n = 0; for (const a of idxAll) n += a.length; idx = new Uint32Array(n); let p = 0; for (const a of idxAll) { idx.set(a, p); p += a.length; } }
  return { pos: cat(posAll), nrm: cat(nrmAll), uv: cat(uvAll), idx, vtot, ttot, bytes, json };
}
// ---------------- terrain arrays (copied from src/game/landscapeBackdrop.ts; pure functions) ----------------
const landscape = readJson(path.join(DATA, 'landscape/landscape.json'));
const tier = readJson(path.join(DATA, 'landscape/terrain-standard.json'));
const corners = landscape.terrain.cornersXZ; const rasterBbox = landscape.terrain.raster.bbox;
function cornerXZ(u, v) { const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v; return [corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11, corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11]; }
function cornerUVFromXZ(x, z) { const nw = corners.nw, ne = corners.ne, sw = corners.sw, se = corners.se; const bx = ne[0] - nw[0], bz = ne[1] - nw[1], cx = sw[0] - nw[0], cz = sw[1] - nw[1], dx = nw[0] - ne[0] - sw[0] + se[0], dz = nw[1] - ne[1] - sw[1] + se[1]; let u = 0.5, v = 0.5; for (let k = 0; k < 14; k++) { const px = nw[0] + bx * u + cx * v + dx * u * v, pz = nw[1] + bz * u + cz * v + dz * u * v; const ex = x - px, ez = z - pz; const au = bx + dx * v, az = bz + dz * v, bu = cx + dx * u, bz2 = cz + dz * u; const det = au * bz2 - bu * az; if (Math.abs(det) < 1e-12) return null; u += (ex * bz2 - bu * ez) / det; v += (au * ez - ex * az) / det; } return [u, v]; }
function terrainUvAtXZ(x, z) { const uv = cornerUVFromXZ(x, z); if (!uv) return [0, 1]; const u = Math.min(1, Math.max(0, uv[0])), v = Math.min(1, Math.max(0, uv[1])); const DEG = Math.PI / 180; const lat = rasterBbox.latMax - v * (rasterBbox.latMax - rasterBbox.latMin); const top = Math.asinh(Math.tan(rasterBbox.latMax * DEG)), bottom = Math.asinh(Math.tan(rasterBbox.latMin * DEG)); const mercV = (top - Math.asinh(Math.tan(lat * DEG))) / (top - bottom); return [u, 1 - mercV]; }
function buildTerrainMain() { const { cols, rows, us, vs, uvV, heights, zones = [] } = tier; const count = cols * rows; const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i; const [x, z] = cornerXZ(us[i], vs[j]); positions[k * 3] = x; positions[k * 3 + 1] = heights[k]; positions[k * 3 + 2] = z; uvs[k * 2] = us[i]; uvs[k * 2 + 1] = uvV[j]; } const kept = []; for (let j = 0; j < rows - 1; j++) { const mv = (vs[j] + vs[j + 1]) / 2; for (let i = 0; i < cols - 1; i++) { if (zones.length) { const mu = (us[i] + us[i + 1]) / 2; const mc = cornerXZ(mu, mv); let skip = false; for (const zn of zones) if (mc[0] >= zn.x0 && mc[0] <= zn.x1 && mc[1] >= zn.z0 && mc[1] <= zn.z1) { skip = true; break; } if (skip) continue; } kept.push(j * cols + i); } } const indices = new Uint32Array(kept.length * 6); let p = 0; for (const a of kept) { const b = a + 1, c = a + cols, d = c + 1; indices[p++] = a; indices[p++] = b; indices[p++] = c; indices[p++] = b; indices[p++] = d; indices[p++] = c; } return { positions, uvs, indices }; }
function buildZone(zone) { const { cols, rows, x0, z0, stepM, heights } = zone; const count = cols * rows; const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i; const x = x0 + i * stepM, z = z0 + j * stepM; positions[k * 3] = x; positions[k * 3 + 1] = heights[k]; positions[k * 3 + 2] = z; const uv = terrainUvAtXZ(x, z); uvs[k * 2] = uv[0]; uvs[k * 2 + 1] = uv[1]; } const indices = new Uint32Array((cols - 1) * (rows - 1) * 6); let p = 0; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1; indices[p++] = a; indices[p++] = b; indices[p++] = c; indices[p++] = b; indices[p++] = d; indices[p++] = c; } return { positions, uvs, indices }; }
function buildBench(bench) { const { cols, rows, x0, z0, dx, dz, heights } = bench; const count = cols * rows; const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i; const x = x0 + i * dx, z = z0 + j * dz; positions[k * 3] = x; positions[k * 3 + 1] = heights[k]; positions[k * 3 + 2] = z; const uv = terrainUvAtXZ(x, z); uvs[k * 2] = uv[0]; uvs[k * 2 + 1] = uv[1]; } const indices = new Uint32Array((cols - 1) * (rows - 1) * 6); let p = 0; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1; indices[p++] = a; indices[p++] = b; indices[p++] = c; indices[p++] = b; indices[p++] = d; indices[p++] = c; } return { positions, uvs, indices }; }
function buildRim(bench, rimDepth = 2.5) { const loop = []; const { cols, rows } = bench; for (let i = 0; i < cols - 1; i++) loop.push([i, 0]); for (let j = 0; j < rows - 1; j++) loop.push([cols - 1, j]); for (let i = cols - 1; i > 0; i--) loop.push([i, rows - 1]); for (let j = rows - 1; j > 0; j--) loop.push([0, j]); const n = loop.length; const positions = new Float32Array(n * 2 * 3); for (let k = 0; k < n; k++) { const [i, j] = loop[k]; const x = bench.x0 + i * bench.dx, z = bench.z0 + j * bench.dz, y = bench.heights[j * bench.cols + i]; const d = bench.rimDepths && Number.isFinite(bench.rimDepths[k]) ? bench.rimDepths[k] : rimDepth; positions[k * 6] = x; positions[k * 6 + 1] = y; positions[k * 6 + 2] = z; positions[k * 6 + 3] = x; positions[k * 6 + 4] = y - d; positions[k * 6 + 5] = z; } const indices = new Uint32Array(n * 6); let p = 0; for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; const pt = k * 2, pb = pt + 1, qt = k1 * 2, qb = qt + 1; indices[p++] = pt; indices[p++] = qt; indices[p++] = pb; indices[p++] = qt; indices[p++] = qb; indices[p++] = pb; } return { positions, indices }; }
function computeNormals(pos, idx) { const n = new Float32Array(pos.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2], cx = pos[c], cy = pos[c + 1], cz = pos[c + 2]; const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n; }
log('terrain arrays: main', tier.triangleCount, 'zones', tier.zones?.length, 'benches', tier.benches?.length);
// ---------------- fast nearest-s for terrain triangle partition ----------------
const profile = readJson(path.join(DATA, 'generated/full-profile.json'));
const A = profile.arrays;
function makeFastNearest() { const n = A.s.length, STEP = 24; const seeds = []; for (let i = 0; i < n; i += STEP) seeds.push(i); return (x, z) => { let best = Infinity, si = -1; for (let k = 0; k < seeds.length; k++) { const i = seeds[k], dx = A.x[i] - x, dz = A.z[i] - z, d = dx * dx + dz * dz; if (d < best) { best = d; si = i; } } let lo = Math.max(0, si - STEP * 2), hi = Math.min(n - 1, si + STEP * 2); for (let i = lo; i <= hi; i++) { const dx = A.x[i] - x, dz = A.z[i] - z, d = dx * dx + dz * dz; if (d < best) { best = d; si = i; } } return { s: A.s[si], i: si, d: Math.sqrt(best) }; }; }
const fastNearest = makeFastNearest();
function assignTrianglesByMeanS(positions, indices) { const vn = positions.length / 3; const sv = new Float32Array(vn); for (let i = 0; i < vn; i++) sv[i] = fastNearest(positions[i * 3], positions[i * 3 + 2]).s; const tn = indices.length / 3; const triCell = new Array(tn); for (let t = 0; t < tn; t++) { const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2]; const s = (sv[a] + sv[b] + sv[c]) / 3; triCell[t] = cellOfS(s).id; } return triCell; }
/** Split an indexed triangle mesh into chunk sub-meshes by per-triangle cell id; append each to its chunk. */
function addTerrainMesh(key, positions, uvs, indices) { const tn = indices.length / 3; const triCell = assignTrianglesByMeanS(positions, indices); const byChunk = new Map(); for (let t = 0; t < tn; t++) { const id = triCell[t]; let o = byChunk.get(id); if (!o) { o = []; byChunk.set(id, o); } o.push(t); } let totalAppended = 0; for (const [id, tris] of byChunk) { const ch = chunks.get(id); const vmap = new Map(); const posL = [], uvL = [], idxL = []; for (const t of tris) for (let k = 0; k < 3; k++) { const vi = indices[t * 3 + k]; let ni = vmap.get(vi); if (ni === undefined) { ni = vmap.size; vmap.set(vi, ni); posL.push(positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]); uvL.push(uvs[vi * 2], uvs[vi * 2 + 1]); } idxL.push(ni); } const pos = new Float32Array(posL), uv = new Float32Array(uvL), idx = new Uint32Array(idxL); const nrm = computeNormals(pos, idx); appendMesh(ch, key, pos, nrm, uv, idx); totalAppended += tris.length; } return totalAppended; }
let terrainTris = 0;
{ const m = buildTerrainMain(); terrainTris += addTerrainMesh('terrain', m.positions, m.uvs, m.indices); log('terrain main assigned', terrainTris); }
for (const z of tier.zones || []) { const m = buildZone(z); terrainTris += addTerrainMesh('terrain', m.positions, m.uvs, m.indices); }
log('terrain zones assigned, total', terrainTris);
for (const b of tier.benches || []) { const m = buildBench(b); terrainTris += addTerrainMesh('terrain', m.positions, m.uvs, m.indices); const r = buildRim(b); terrainTris += addTerrainMesh('terrain', r.positions, new Float32Array(r.positions.length / 3 * 2), r.indices); }
log('terrain benches+rims assigned, total', terrainTris);
// ---------------- route visuals (65 full cells) ----------------
let routeTris = 0, routeBytes = 0; let routeFiles = 0;
for (const c of cells) { const v = c.layers.visual; if (!v) continue; const ch = chunks.get(c.id); let cellTris = 0; for (const rec of v.records || []) { const f = path.join(DATA, rec.url); const m = glbToMesh(f); appendMesh(ch, 'route', m.pos, m.nrm, m.uv, m.idx); cellTris += m.ttot; routeTris += m.ttot; routeBytes += rec.bytes; routeFiles++; noteSize(ch, 'route', 0, 0, rec.bytes); } ch._routeTris = cellTris; }
log('route visuals', routeFiles, 'files', routeTris, 'tris', routeBytes, 'bytes');
// ---------------- landmark LOD0 (26) -> station cell ----------------
let lmTris = 0, lmBytes = 0, lmFiles = 0; const lmAssign = [];
for (const a of world.attractions) { const s = a.s; const cell = cellOfS(s); const f = path.join(DATA, a.lods.lod0.url); const m = glbToMesh(f); appendMesh(chunks.get(cell.id), 'landmark', m.pos, m.nrm, m.uv, m.idx); lmTris += m.ttot; lmBytes += a.lods.lod0.bytes; lmFiles++; noteSize(chunks.get(cell.id), 'landmark', 0, 0, a.lods.lod0.bytes); lmAssign.push({ id: a.id, s, cell: cell.id, tris: m.ttot, bytes: a.lods.lod0.bytes }); }
log('landmark LOD0', lmFiles, 'files', lmTris, 'tris', lmBytes, 'bytes');
// ---------------- city-street + street-C mainline -> chunk by midpoint s ----------------
let cityTris = 0, cityBytes = 0, scTris = 0, scBytes = 0;
const cityMan = readJson(path.join(DATA, 'city-street/manifest.json'));
for (const c of cityMan.chunks) { const mid = (c.fromS + c.toS) / 2; const cell = cellOfS(mid); const f = path.join(DATA, 'city-street', c.glb); const m = glbToMesh(f); appendMesh(chunks.get(cell.id), 'city', m.pos, m.nrm, m.uv, m.idx); cityTris += m.ttot; cityBytes += c.glbBytes; noteSize(chunks.get(cell.id), 'city', 0, 0, c.glbBytes); }
const scMan = readJson(path.join(DATA, 'street-c-mainline/manifest.json'));
for (const c of scMan.chunks) { const mid = (c.fromS + c.toS) / 2; const cell = cellOfS(mid); const f = path.join(DATA, 'street-c-mainline', c.glb); const m = glbToMesh(f); appendMesh(chunks.get(cell.id), 'streetC', m.pos, m.nrm, m.uv, m.idx); scTris += m.ttot; scBytes += c.glbBytes; noteSize(chunks.get(cell.id), 'streetC', 0, 0, c.glbBytes); }
log('city', cityTris, cityBytes, 'streetC', scTris, scBytes);

// ---------------- finalize: concat per chunk, write geometry-only GLB ----------------
function concatF32(list) { let n = 0; for (const a of list) n += a.length; const o = new Float32Array(n); let p = 0; for (const a of list) { o.set(a, p); p += a.length; } return o; }
function concatU32(list) { let n = 0; for (const a of list) n += a.length; const o = new Uint32Array(n); let p = 0; for (const a of list) { o.set(a, p); p += a.length; } return o; }
function pad4(n) { return (n + 3) & ~3; }
function writeStaticGlb(file, pos, nrm, uv, col, idx) {
  const vn = pos.length / 3, tn = idx.length / 3;
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const chunksBuf = []; let offset = 0; const views = []; const acc = [];
  const push = (arr, type, componentType, count, extra) => { const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const padded = pad4(buf.length); chunksBuf.push(buf); if (padded > buf.length) chunksBuf.push(Buffer.alloc(padded - buf.length)); views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target: extra && extra.target ? extra.target : undefined }); offset += padded; const a = { bufferView: views.length - 1, componentType, count, type }; if (extra && extra.min) { a.min = extra.min; a.max = extra.max; } acc.push(a); return acc.length - 1; };
  const aPos = push(pos, 'VEC3', 5126, vn, { min: mn, max: mx, target: 34962 });
  const aNrm = push(nrm, 'VEC3', 5126, vn, { target: 34962 });
  const aUv = push(uv, 'VEC2', 5126, vn, { target: 34962 });
  const aCol = push(col, 'VEC3', 5126, vn, { target: 34962 });
  const aIdx = push(idx, 'SCALAR', 5125, tn * 3, { target: 34963 });
  // clean undefined keys
  for (const v of views) if (v.target === undefined) delete v.target;
  const json = { asset: { version: '2.0', generator: 'W45 static-merge prototype (build-merged.mjs)' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'W45_static_merge', mesh: 0 }], meshes: [{ name: 'W45_static_merge', primitives: [{ attributes: { POSITION: aPos, NORMAL: aNrm, TEXCOORD_0: aUv, COLOR_0: aCol }, indices: aIdx, material: 0 }] }], materials: [{ name: 'W45_palette', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }], accessors: acc, bufferViews: views, buffers: [{ byteLength: offset }] };
  let jsonBuf = Buffer.from(JSON.stringify(json)); const jpad = pad4(jsonBuf.length); if (jpad > jsonBuf.length) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jpad - jsonBuf.length, 0x20)]);
  const binBuf = Buffer.concat(chunksBuf);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length; const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20);
  out.writeUInt32LE(binBuf.length, 20 + jsonBuf.length); out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length); binBuf.copy(out, 28 + jsonBuf.length);
  fs.writeFileSync(file, out); return out.length;
}
const manifest = { schemaVersion: 'w45-static-merge-1', generatedAt: new Date().toISOString(), generator: '.tmp/pano-w45/build-merged.mjs', worldContentHash: world.contentHash, scope: 'full route, default quality=standard: route visual records + landmark LOD0 + landscape terrain (main+zones+benches+rims) + city-street + street-C mainline; geometry-only (palette vertex colours), textures/materials not merged.', excluded: ['avatar', 'npc population', 'living Fx', 'scenery FX/weather', 'roadside vegetation instances', 'ancient pines (15)', 'interiors (6)', 'HLOD', 'street/stairs alternate-zone visuals'], chunks: [], totals: {}, sourceTotals: { route: { tris: routeTris, bytes: routeBytes, files: routeFiles }, landmark: { tris: lmTris, bytes: lmBytes, files: lmFiles }, terrain: { tris: terrainTris }, city: { tris: cityTris, bytes: cityBytes }, streetC: { tris: scTris, bytes: scBytes } } };
let sumBytes = 0, sumTris = 0, sumVerts = 0;
for (const c of cells) { const ch = chunks.get(c.id); if (!ch.tcount) continue; const pos = concatF32(ch.pos), nrm = concatF32(ch.nrm), uv = concatF32(ch.uv), col = concatF32(ch.col), idx = concatU32(ch.idx); const file = path.join(CH, c.id + '.static.glb'); const bytes = writeStaticGlb(file, pos, nrm, uv, col, idx); sumBytes += bytes; sumTris += ch.tcount; sumVerts += ch.vcount; manifest.chunks.push({ id: c.id, s: [Math.round(c.s[0] * 100) / 100, Math.round(c.s[1] * 100) / 100], bytes, tris: ch.tcount, verts: ch.vcount, bounds: ch.bounds.map((v) => Math.round(v * 100) / 100), src: ch.src, glb: 'chunks/' + c.id + '.static.glb' }); }
manifest.totals = { chunks: manifest.chunks.length, bytes: sumBytes, tris: sumTris, verts: sumVerts, rawAttrBytes: sumVerts * 36 + sumTris * 12 };
manifest.top10Chunks = manifest.chunks.slice().sort((a, b) => b.tris - a.tris).slice(0, 10).map((c) => ({ id: c.id, tris: c.tris, bytes: c.bytes, src: Object.fromEntries(Object.entries(c.src).map(([k, v]) => [k, v.tris])) }));
fs.writeFileSync(path.join(OUT, 'merged-manifest.json'), JSON.stringify(manifest, null, 1));
log('WROTE', manifest.chunks.length, 'chunks; bytes', sumBytes, 'tris', sumTris, 'verts', sumVerts);
log('top10', JSON.stringify(manifest.top10Chunks));