/** W45 build-wide-ramp.mjs — W44 candidate: widen the W31 union route-ground ramp from 3 columns
 * (lats [-2.3,0,2.3]) to the same 13-column cross section as the full-route visual deck
 * (full-profile.lats / crossSectionDy = world.v4.routes.full.visualSource.lats).
 * Rows are copied verbatim from the union route-ground ramp (same s domain, overlap rows kept).
 * Writes ONLY under .tmp/pano-w45/proto/wide-ramp/ — does not touch public/data or world-src.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const ROOT = process.cwd();
const DATA = path.join(ROOT, 'public', 'data');
const UNION = path.join(DATA, 'spatial', 'union');
const OUT = path.join(ROOT, '.tmp', 'pano-w45', 'proto', 'wide-ramp');
fs.mkdirSync(OUT, { recursive: true });
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const sha16 = (b) => sha256(b).slice(0, 16);
const world = JSON.parse(fs.readFileSync(path.join(DATA, 'world.v4.json'), 'utf8'));
const profile = JSON.parse(fs.readFileSync(path.join(DATA, 'generated', 'full-profile.json'), 'utf8'));
const LATS = profile.lats;
const DYS = profile.crossSectionDy;
if (!Array.isArray(LATS) || LATS.length !== 13 || !Array.isArray(DYS) || DYS.length !== 13) throw new Error('expected 13-col profile lats/dys');
const union = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial', 'walkable-union.json'), 'utf8'));
const fullChunks = union.chunks.filter((c) => c.zone === 'full');
const manifest = { schemaVersion: 'w45-wide-ramp-1', generatedAt: new Date().toISOString(), generator: 'scripts build-wide-ramp.mjs (W45)', sourceUnionContentHash: union.contentHash, sourceProfileSha16: sha16(fs.readFileSync(path.join(DATA, 'generated', 'full-profile.json'))), lats: LATS, dys: DYS, note: 'W44 candidate: union route-ground ramp lats extended 3 -> 13 columns using the visual deck cross-section (full-profile.lats/crossSectionDy). All other proxies byte-identical to W31 union; rows copied verbatim.', chunks: [] };
let totalCand = 0; const diffs = [];
for (const c of fullChunks) {
  const srcPath = path.join(UNION, c.id + '.collider-proxy.json');
  const raw = fs.readFileSync(srcPath);
  const doc = JSON.parse(raw.toString('utf8'));
  const rg = doc.proxies.filter((p) => p.kind === 'route-ground');
  if (rg.length === 0) { manifest.skipped = manifest.skipped || []; manifest.skipped.push({ id: c.id, reason: 'no route-ground ramp: daimiao courtyard cut (courtyard-ground box + terrain corridor)' }); continue; }
  if (rg.length !== 1) throw new Error(c.id + ': expected exactly 1 route-ground, got ' + rg.length);
  const sh = rg[0].shape;
  if (sh.type !== 'ramp') throw new Error(c.id + ': route-ground not ramp');
  if (sh.lats.length !== 3 || JSON.stringify(sh.lats) !== JSON.stringify([-2.3, 0, 2.3])) throw new Error(c.id + ': unexpected old lats ' + JSON.stringify(sh.lats));
  sh.lats = LATS.slice(); sh.dys = DYS.slice();
  // provenance note on the changed proxy (harmless for schema unless notes is an array)
  const outBuf = Buffer.from(JSON.stringify(doc));
  fs.writeFileSync(path.join(OUT, c.id + '.collider-proxy.json'), outBuf);
  totalCand += outBuf.length;
  const oldTriEst = sh.rows.s.length * 2 * (3 - 1);
  const newTriEst = sh.rows.s.length * 2 * (13 - 1);
  manifest.chunks.push({ id: c.id, s: c.s, sha16: sha16(outBuf), bytes: outBuf.length, rampRows: sh.rows.s.length, oldLats: 3, newLats: 13, rampTrisOld: oldTriEst, rampTrisNew: newTriEst, rootProxyId: rg[0].id });
  diffs.push({ id: c.id, bytes: outBuf.length });
}
manifest.totals = { chunks: manifest.chunks.length, bytes: totalCand, rampRows: manifest.chunks.reduce((a, c) => a + c.rampRows, 0), rampTrisOld: manifest.chunks.reduce((a, c) => a + c.rampTrisOld, 0), rampTrisNew: manifest.chunks.reduce((a, c) => a + c.rampTrisNew, 0) };
fs.writeFileSync(path.join(OUT, 'wide-ramp-manifest.json'), JSON.stringify(manifest, null, 1));
console.log(JSON.stringify(manifest.totals));
console.log('wrote', OUT);