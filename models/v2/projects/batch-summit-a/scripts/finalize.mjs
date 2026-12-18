// Finalize batch-summit-a landmark: patch leaf alpha, copy GLB, compute stats, write layout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(HERE, '..');
const ROOT = path.resolve(PROJ, '..', '..', '..', '..');
const id = process.argv[2];
const glbPath = path.join(PROJ, 'deliverables', id + '.glb');
let buf = fs.readFileSync(glbPath);
function parse(b) { let off = 12, json = null, bin = null; while (off < b.length) { const l = b.readUInt32LE(off); const t = b.toString('ascii', off + 4, off + 8); const c = b.subarray(off + 8, off + 8 + l); if (t === 'JSON') json = JSON.parse(c.toString('utf8')); else bin = c; off += 8 + l; } return { json, bin }; }
let { json, bin } = parse(buf);
let patched = 0;
for (const m of json.materials) if (m.name.startsWith('leaf_') && m.alphaMode !== 'MASK') { m.alphaMode = 'MASK'; m.alphaCutoff = 0.4; patched++; }
if (patched) {
  const jb = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (jb.length % 4)) % 4;
  const jc = Buffer.concat([jb, Buffer.alloc(pad, 0x20)]);
  const out = Buffer.alloc(12 + 8 + jc.length + 8 + bin.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jc.length, 12); out.write('JSON', 16, 4); jc.copy(out, 20);
  out.writeUInt32LE(bin.length, 20 + jc.length); out.write('BIN\0', 24 + jc.length, 4); bin.copy(out, 28 + jc.length);
  fs.writeFileSync(glbPath, out); buf = out; ({ json, bin } = parse(buf));
}
let tris = 0, verts = 0; const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (const m of json.meshes) for (const pr of m.primitives) {
  const pa = json.accessors[pr.attributes.POSITION]; verts += pa.count;
  tris += (pr.indices !== undefined ? json.accessors[pr.indices].count : pa.count) / 3;
  for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], pa.min[i]); mx[i] = Math.max(mx[i], pa.max[i]); }
}
const bytes = buf.length;
const pubdir = path.join(ROOT, 'public', 'v2', 'models', 'landmarks'); fs.mkdirSync(pubdir, { recursive: true });
fs.copyFileSync(glbPath, path.join(pubdir, id + '.glb'));
const meta = JSON.parse(fs.readFileSync(path.join(PROJ, 'layout_meta', id + '.json'), 'utf8'));
const cameras = JSON.parse(fs.readFileSync(path.join(PROJ, 'cameras_' + id + '.json'), 'utf8'));
const stats = { triangles: tris, vertices: verts, objects: json.nodes.length, meshObjects: json.meshes.length,
  materials: json.materials.length, textures: json.images.length, images: json.images.length, bytes,
  normalTextureMaterials: json.materials.filter(m => m.normalTexture).length,
  metallicRoughnessMaterials: json.materials.filter(m => m.pbrMetallicRoughness && m.pbrMetallicRoughness.metallicRoughnessTexture).length,
  glbVersion: 2 };
const lay = { id, name: meta.name, glb: 'v2/models/landmarks/' + id + '.glb', units: 'm',
  dimensionsM: { x: +(mx[0] - mn[0]).toFixed(2), y: +(mx[1] - mn[1]).toFixed(2), z: +(mx[2] - mn[2]).toFixed(2) },
  bbox: { min: mn.map(v => +v.toFixed(2)), max: mx.map(v => +v.toFixed(2)) },
  originNote: meta.originNote, cameras, defaultCamera: meta.defaultCamera || cameras[0].id,
  orbit: meta.orbit || { target: [0, 3, 0], minDistance: 2, maxDistance: 400 },
  references: meta.references || [], stats, sourceProject: 'models/v2/projects/batch-summit-a',
  notes: meta.notes || [] };
for (const k of ['features', 'inscriptions', 'poi']) if (meta[k]) lay[k] = meta[k];
fs.writeFileSync(path.join(ROOT, 'public', 'v2', 'layout', id + '.json'), JSON.stringify(lay, null, 1) + '\n');
console.log(JSON.stringify({ id, bytes, tris, verts, mats: stats.materials, images: stats.images, normal: stats.normalTextureMaterials, mr: stats.metallicRoughnessMaterials, dims: lay.dimensionsM, patched }));
