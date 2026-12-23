/**
 * build-roadside-life.mjs — W18: derive world-space dynamic-life anchors for the two street clusters.
 * Pure data: no geometry. Reads both layout.json + full-profile; writes public/data/roadside-life/anchors.json.
 *   - per bay: 2 lantern anchors, 1 banner anchor, optional steam emitter (stall), window-glow anchor
 *   - stairs: w16StairsVisual arcRange (for wet-sheen glints)
 * Does not modify any manifest/hash of the street assets.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public/data/roadside-life')
mkdirSync(OUT, { recursive: true })
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r3 = (v) => Math.round(v * 1000) / 1000
const PROFILE = readJson(join(ROOT, 'public/data/generated/full-profile.json'))
const PA = PROFILE.arrays, N = PA.s.length
function centerAt(s) {
  let lo = 0, hi = N - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (PA.s[m] <= s) lo = m; else hi = m }
  const t = (s - PA.s[lo]) / Math.max(1e-9, PA.s[hi] - PA.s[lo])
  const lerp = (a, b) => a + (b - a) * t
  const tx = lerp(PA.tx[lo], PA.tx[hi]), tz = lerp(PA.tz[lo], PA.tz[hi]); const l = Math.hypot(tx, tz) || 1
  return { x: lerp(PA.x[lo], PA.x[hi]), y: lerp(PA.y[lo], PA.y[hi]), z: lerp(PA.z[lo], PA.z[hi]), tx: tx / l, tz: tz / l }
}

const CLUSTERS = [
  { id: 'city-street', cluster: 'city-street', layout: 'public/data/city-street/layout.json', facadeZ: 7.2, groundDy: -0.807, lanternTopRel: 2.98, bannerTopRel: 2.86, steamTopRel: 0.9, windowGlowRel: 1.85 },
  { id: 'street-c-mainline', cluster: 'street-c-mainline', layout: 'public/data/street-c-mainline/layout.json', facadeZ: 5.5, groundDy: 0, lanternTopRel: 2.98, bannerTopRel: 2.86, steamTopRel: 0.9, windowGlowRel: 1.85 },
]

const out = { schemaVersion: 'roadside-life-anchors-1', generatedAt: new Date().toISOString(), generator: 'scripts/build-roadside-life.mjs', clusters: [], stairs: null }
for (const def of CLUSTERS) {
  const L = readJson(join(ROOT, def.layout))
  const bays = []
  for (const b of L.bays) {
    const side = b.sideSign ?? (b.side === 'L' ? -1 : 1)
    const c = centerAt(b.sCenter)
    const groundY = c.y + def.groundDy
    const hw = (b.widthM || 4.2) / 2
    const idx = b.index ?? 0
    const place = (localX, lat, yRel) => {
      const cc = centerAt(b.sCenter + localX)
      const lx = cc.x - cc.tz * lat, lz = cc.z + cc.tx * lat
      return [r3(lx), r3(groundY + yRel), r3(lz)]
    }
    const lanterns = [-1, 1].map((sx) => place(sx * (hw - 0.62), side * (def.facadeZ - 0.42), def.lanternTopRel))
    const bx = (idx % 2 ? 1 : -1) * (hw - 0.52)
    const banner = { center: place(bx, side * (def.facadeZ - 0.45), def.bannerTopRel - 0.8), top: place(bx, side * (def.facadeZ - 0.45), def.bannerTopRel), width: 0.44, height: 1.56, tangent: [r3(c.tx), r3(c.tz)], lateral: [r3(-c.tz), r3(c.tx)] }
    const steam = b.stall ? place(0, side * (def.facadeZ - 1.62), def.steamTopRel) : null
    const windowGlow = place(0, side * (def.facadeZ - 0.08), def.windowGlowRel)
    bays.push({ id: b.id, cluster: def.id, s: r3(b.sCenter), side, index: idx, typeId: b.typeId, storeys: b.storeys, awning: !!b.awning, stall: !!b.stall, widthM: r3(b.widthM || 4.2), groundY: r3(groundY), x: r3(c.x), z: r3(c.z), yaw: r3(Math.atan2(-c.tz, c.tx)), lanterns, banner, steam, windowGlow })
  }
  out.clusters.push({ id: def.id, facadeZ: def.facadeZ, fromS: L.range?.fromS ?? Math.min(...bays.map((b) => b.s)), toS: L.range?.toS ?? Math.max(...bays.map((b) => b.s)), bays })
  console.log('cluster', def.id, bays.length, 'bays', 'lanterns', bays.length * 2, 'steam', bays.filter((b) => b.steam).length)
}
// ---- W26: wet glints now cover ALL 15 W23 stair sections (6249 steps), not only the old 3 man18 sections.
const sections = (PROFILE.stairSections || []).map((x) => ({ id: x.id, fromS: r3(x.fromM), toS: r3(x.toM), steps: x.steps }))
if (!sections.length) throw new Error('full-profile.stairSections missing (W23 profile required)')
const glints = []
let gi = 0
for (const sec of sections) {
  for (let ss = sec.fromS + 1.5; ss < sec.toS - 1; ss += 5.5) {
    const c = centerAt(ss)
    gi++
    const side = gi % 2 ? 1 : -1
    // rail top: man18 rail wall spans lateral ±2.42–2.90, rail top ~ +0.55 m over treads
    glints.push({ s: r3(ss), kind: 'rail', section: sec.id, x: r3(c.x - c.tz * side * 2.62), y: r3(c.y + 0.56), z: r3(c.z + c.tx * side * 2.62) })
    // tread glint near centre
    glints.push({ s: r3(ss + 2.2), kind: 'tread', section: sec.id, x: r3(c.x - c.tz * side * 0.95), y: r3(c.y + 0.05), z: r3(c.z + c.tx * side * 0.95) })
  }
}
out.stairs = { fromS: sections[0].fromS, toS: sections[sections.length - 1].toS, sections, glints, source: 'public/data/generated/full-profile.json stairSections (W23 · 6249 steps · 15 sections)' }
console.log('stairs sections', sections.length, 'glints', glints.length, 'range', out.stairs.fromS, out.stairs.toS)
console.log('stairs', JSON.stringify(out.stairs && { fromS: out.stairs.fromS, toS: out.stairs.toS, cells: out.stairs.cells?.length, glints: out.stairs.glints?.length }))
writeFileSync(join(OUT, 'anchors.json'), JSON.stringify(out))
console.log('wrote', join(OUT, 'anchors.json'), 'sha16', createHash('sha256').update(readFileSync(join(OUT, 'anchors.json'))).digest('hex').slice(0, 16))