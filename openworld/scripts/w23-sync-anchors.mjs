/** W23 anchors sync: stationAnchor y (new profile sample at station.s), navigation entry nearest nav node, anchor point copies; attractionsHash; copy v2 top-level fields into world.v3. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sampleFullProfile, headingDeg, attractionsHash } from './attraction-contract.mjs'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const DATA = join(ROOT, 'public', 'data')
const prof = JSON.parse(readFileSync(join(DATA, 'generated', 'full-profile.json'), 'utf8'))
const w2 = JSON.parse(readFileSync(join(DATA, 'world.v2.json'), 'utf8')); const w3 = JSON.parse(readFileSync(join(DATA, 'world.v3.json'), 'utf8'))
const nav = JSON.parse(readFileSync(join(DATA, 'generated', 'nav', 'manifest.json'), 'utf8'))
const nodes = []; for (const c of nav.cells) { const b = JSON.parse(readFileSync(join(DATA, 'generated', 'nav', c.block), 'utf8')); for (const nd of b.nodes) nodes.push(nd) }
if (nodes.length !== 66738) throw new Error('nav nodes ' + nodes.length)
const r3 = (v) => Math.round(v * 1000) / 1000
let changed = 0
for (const a of w3.attractions) {
  const pt = sampleFullProfile(prof, a.s); const sa = a.stationAnchor
  if (Math.abs(sa.y - pt.y) > 1e-9) changed++
  a.stationAnchor = { ...sa, x: pt.x, y: pt.y, z: pt.z, yawDeg: headingDeg(pt.tx, pt.tz) }
  if (typeof sa.fullProfileRowS === 'number') { let bi = 0, bd = 1e9; for (let i = 0; i < prof.arrays.s.length; i++) { const d = Math.abs(prof.arrays.s[i] - sa.fullProfileRowS); if (d < bd) { bd = d; bi = i } } a.stationAnchor.fullProfileRowIndex = bi }
  let nn = null, nd = 1e9; for (const ndd of nodes) { const d = Math.hypot(ndd.x - pt.x, ndd.y - pt.y, ndd.z - pt.z); if (d < nd) { nd = d; nn = ndd } }
  a.navigation = { ...a.navigation, s: a.s, entry: [pt.x, pt.y, pt.z], entryNodeId: nn.id, entryNodeS: nn.s, entryNodeDistanceM: r3(nd) }
  if (a.anchorDecision && Array.isArray(a.anchorDecision.stationPoint)) a.anchorDecision = { ...a.anchorDecision, stationPoint: [pt.x, pt.y, pt.z] }
  if (a.anchorProvenance && Array.isArray(a.anchorProvenance.currentStationPoint)) a.anchorProvenance = { ...a.anchorProvenance, currentStationPoint: [pt.x, pt.y, pt.z] }
}
w3.attractionsHash = attractionsHash(w3.attractions)
for (const k of Object.keys(w2)) { if (k === 'schemaVersion') continue; w3[k] = w2[k] }
w3.schemaVersion = 'world.v3'
w3.attractions = w3.attractions; w3.attractionsHash = attractionsHash(w3.attractions)
writeFileSync(join(DATA, 'world.v3.json'), JSON.stringify(w3, null, 2) + '\n')
console.log('W23 anchors: changed', changed, 'of', w3.attractions.length, 'attractionsHash', w3.attractionsHash, 'contentHash', w3.contentHash)
