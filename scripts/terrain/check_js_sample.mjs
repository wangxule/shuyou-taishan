// Validate the JS snippet embedded in data/terrain.json -> sampling.js against the Python-generated peaks.
// Run: node scripts/terrain/check_js_sample.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const terrain = JSON.parse(fs.readFileSync(path.join(root, "data/terrain.json"), "utf8"));
const buf = fs.readFileSync(path.join(root, terrain.heightmapFile));
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const heightmap = new Uint16Array(ab);
if (heightmap.length !== terrain.width * terrain.height) throw new Error("heightmap size mismatch");
const sample = new Function(terrain.sampling.js + "; return sampleTerrain;")();
const peaks = JSON.parse(fs.readFileSync(path.join(root, "data/terrain/peaks.json"), "utf8"));
const route = JSON.parse(fs.readFileSync(path.join(root, "data/route-profile.json"), "utf8"));
let n = 0, worst = 0;
for (const p of peaks.peaks) {
  const v = sample(terrain, heightmap, p.lat, p.lon);
  const d = Math.abs(v - p.demElevation);
  worst = Math.max(worst, d); n++;
  if (d > 0.6) throw new Error(`peak ${p.id}: js=${v} json=${p.demElevation}`);
}
for (const p of route.points) {
  const v = sample(terrain, heightmap, p.lat, p.lon);
  const d = Math.abs(v - p.demElevation);
  worst = Math.max(worst, d); n++;
  if (d > 0.6) throw new Error(`stop ${p.id}: js=${v} json=${p.demElevation}`);
}
// Round-trip check: the top DEM cell sampled through the JS helper should hit the heightmap max.
const top = peaks.demLocalMaxima[0];
const vmax = sample(terrain, heightmap, top.lat, top.lon);
console.log(`JS sample check: ${n} points, worst |js - json| = ${worst.toFixed(3)} m, top cell sample = ${vmax} (heightmap max ${terrain.maxElevation})`);
if (Math.abs(vmax - terrain.maxElevation) > 5) throw new Error("top cell check failed");
console.log("JS SAMPLE CHECK PASSED");
