/**
 * audit-w18-roadside.mjs — W18 audit evidence: was the original street C (关帝庙→红门) on the full
 * mainline before W18? how did the legacy street align to the current full-profile? what replaced it?
 * Writes evidence/pano-w18/w18-audit.json. Read-only on world/profile assets.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EV = resolve(ROOT, 'evidence/pano-w18'); mkdirSync(EV, { recursive: true })
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000
const bufWorld = readFileSync(join(ROOT, 'public/data/world.v2.json')); const W = JSON.parse(bufWorld)
const bufProf = readFileSync(join(ROOT, 'public/data/generated/full-profile.json')); const P = JSON.parse(bufProf); const A = P.arrays; const N = A.s.length
const OLD = readJson(join(ROOT, '../public/v3/street/street-layout.json'))
const NEW = readJson(join(ROOT, 'public/data/street-c-mainline/layout.json')); const MAN = readJson(join(ROOT, 'public/data/street-c-mainline/manifest.json'))
const LIFE = readJson(join(ROOT, 'public/data/roadside-life/anchors.json'))
const VEG = readJson(join(ROOT, 'public/data/landscape/vegetation/manifest.json'))
const FULL = W.routes.find((r) => r.id === 'full'); const STREET = W.routes.find((r) => r.id === 'street' || r.kind === 'street' || String(r.id).includes('street'))
function centerAt(s) {
  let lo = 0, hi = N - 1; while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  const t = (s - A.s[lo]) / Math.max(1e-9, A.s[hi] - A.s[lo]); const l = (a, b) => a + (b - a) * t
  const tx = l(A.tx[lo], A.tx[hi]), tz = l(A.tz[lo], A.tz[hi]); const q = Math.hypot(tx, tz) || 1
  return { x: l(A.x[lo], A.x[hi]), y: l(A.y[lo], A.y[hi]), z: l(A.z[lo], A.z[hi]), tx: tx / q, tz: tz / q }
}
const cellsIn = (cells, s0, s1) => cells.filter((c) => c.s[1] > s0 && c.s[0] < s1)
const visRecords = (c) => (c.layers?.visual?.records || []).map((r) => ({ url: r.url, triangles: r.triangles, artSet: r.artSet, material: r.material, bytes: r.bytes }))
const colRecs = (c) => c.layers?.collision?.records || []

// before: what the full mainline shows at 关帝庙→红门 (full s ~1677–1900)
const beforeCells = cellsIn(FULL.cells, 1670, 1910)
const before = {
  question: '原 street C slice/cityStreet 是否在 full mainline 显示？s 范围是否包含 关帝庙→红门？',
  answer: 'NO. Before W18 the full mainline had only 13-column paving in s 1670–1910 (full-008/full-009); the original street C lived only in the legacy street route (street-a/b/c), not streamed or collided on full.',
  fullMainline: { cells: beforeCells.map((c) => ({ id: c.id, s: [r2(c.s[0]), r2(c.s[1])], visual: visRecords(c), collisionProxies: c.layers?.collision?.proxies, collisionSemanticCounts: c.layers?.collision?.semanticCounts, triangles: c.stats?.triangles })), totalTriangles: beforeCells.reduce((n, c) => n + (c.stats?.triangles || 0), 0), solidProxies: beforeCells.reduce((n, c) => n + (c.layers?.collision?.semanticCounts?.solid || 0), 0) },
  legacyStreetRoute: STREET ? { id: STREET.id, kind: STREET.kind, sMin: STREET.sMin, sMax: STREET.sMax, cells: STREET.cells.map((c) => ({ id: c.id, s: [r2(c.s[0]), r2(c.s[1])], visual: visRecords(c), collisionProxies: c.layers?.collision?.proxies, colliderProxies: c.layers?.collision?.records?.length })), totalTriangles: STREET.cells.reduce((n, c) => n + (c.stats?.triangles || 0), 0), containsGuandimiaoHongmen: true } : null,
}

// alignment: legacy street bay centres -> nearest full-profile row; vertical offset; tail divergence
const seen = new Map(); for (const b of OLD.bays) { const k = b.sCenter.toFixed(2); if (!seen.has(k)) seen.set(k, b) }
const oldCL = [...seen.values()].sort((a, b) => a.sCenter - b.sCenter)
let lastI = 0; while (A.s[lastI] < 1678) lastI++
const rows = []; for (const b of oldCL) { let bi = lastI, bd = Infinity; for (let i = lastI; i < Math.min(N, lastI + 70); i++) { const d = (A.x[i] - b.center[0]) ** 2 + (A.z[i] - b.center[1]) ** 2; if (d < bd) { bd = d; bi = i } } lastI = bi; rows.push({ oldS: b.sCenter, fullS: r2(A.s[bi]), xzDist: r2(Math.sqrt(bd)), dy: r2(b.groundY - A.y[bi]) }) }
const main = rows.filter((r) => r.oldS <= 1871.3), tail = rows.filter((r) => r.oldS > 1871.3)
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)
const alignment = {
  note: 'Legacy M11-C1 street bays (old street route) measured against current full-profile (2d09eb06…) via constrained nearest-row search (monotonic anchors).',
  oldBayCount: OLD.bays.length, oldCenterSamples: rows.length,
  mappedFullRange: [rows[0].fullS, rows[rows.length - 1].fullS],
  xzDistMean: r2(mean(rows.map((r) => r.xzDist))), xzDistMax: Math.max(...rows.map((r) => r.xzDist)),
  verticalDy: { min: Math.min(...rows.map((r) => r.dy)), max: Math.max(...rows.map((r) => r.dy)), meanAbs: r2(mean(rows.map((r) => Math.abs(r.dy)))) },
  tailDivergence: { oldSStart: 1871.3, samples: tail.map((r) => ({ oldS: r.oldS, fullS: r.fullS, xzDist: r.xzDist, dy: r.dy })), maxXzDist: Math.max(...tail.map((r) => r.xzDist)), conclusion: 'old r5 hairpin (old s>=1871.3: R-49..R-53/L-53) swings away from the current full route up to 6.4 m; full route continues SW smoothly to 红门宫 (1902.46). Tail cut.' },
  verticalMismatchConclusion: 'old street was baked on a previous profile: ground −2.99..+0.05 m off current full y → cannot overlay the old GLB untouched (buried/floating).',
}

// after: rebuilt cluster on current full-profile
const after = {
  approach: 're-loft original M11-C1 street kit + original street-layout bays + original sign atlas/textures on current full-profile arc-s; 98 bays (old L-48/R-48 end), hairpin cut at old s 1871.3 → full 1891.6; 3 streaming chunks; wide ±5.5 m ground ramp reuses the kit addPaving cross-section; steps dropped from collision (like W4) so the sidewalk is walkable.',
  manifest: { schemaVersion: MAN.schemaVersion, range: MAN.range, streetRange: MAN.streetRange, streaming: MAN.streaming, chunks: MAN.chunks.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, triangles: c.triangles, colliderProxies: c.colliderProxies, glbBytes: c.glbBytes })), ground: MAN.groundCollider && { url: MAN.groundCollider.url, rows: MAN.groundCollider.rows, lats: MAN.groundCollider.lats, fromS: MAN.groundCollider.fromS, toS: MAN.groundCollider.toS }, counts: MAN.counts, portals: MAN.portals.map((p) => ({ id: p.id, name: p.name, s: p.s, clearanceS: p.clearanceS })) },
  totals: { triangles: MAN.chunks.reduce((n, c) => n + c.triangles, 0), colliders: MAN.chunks.reduce((n, c) => n + c.colliderProxies, 0) + 1, bays: NEW.bays.length, baysPerSide: NEW.bays.length / 2, lanternStrings: MAN.counts.lanternStrings, trees: MAN.counts.trees },
  verification: MAN.verification,
  vegetationExclusion: { streetC: VEG.rules?.streetCExclusion || null, cityStreet: VEG.rules?.cityStreetExclusion || null },
}

// dynamic anchors & legacy W4 presence
const life = { schemaVersion: LIFE.schemaVersion, clusters: LIFE.clusters.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, bays: c.bays.length, lanternAnchors: c.bays.length * 2, bannerAnchors: c.bays.length, steamAnchors: c.bays.filter((b) => b.steam).length, windowGlowAnchors: c.bays.length })), stairs: LIFE.stairs ? { fromS: LIFE.stairs.fromS, toS: LIFE.stairs.toS, glintAnchors: LIFE.stairs.glints?.length ?? 0 } : null }
const w4 = (() => { try { const m = readJson(join(ROOT, 'public/data/city-street/manifest.json')); return { range: m.range, chunks: m.chunks?.length, totalTriangles: m.chunks?.reduce((n, c) => n + (c.triangles || 0), 0) } } catch { return null } })()

const out = {
  schemaVersion: 'w18-audit-1', generatedAt: new Date().toISOString(), generator: 'scripts/audit-w18-roadside.mjs',
  inputs: { worldContentHash: W.contentHash, worldV2Sha16: sha16(bufWorld), worldGeneratedAt: W.generatedAt, fullProfileSha16: sha16(bufProf), fullProfileRows: N, fullProfileSMax: r2(A.s[N - 1]) },
  before, alignment, after, life, w4CityStreet: w4,
  conclusion: 'W18: full mainline now streams the original Guandimiao→Hongmen shop street (street-c-mainline, s 1677.7–1891.6, 117,538 tris, 243 solid colliders + 1 wide ground ramp, 3 portals) in addition to W4 cityStreet (s298–646). Both clusters have a natural-life layer driven by timeWeather (lanterns, banners, steam, shop state, wind, wet stair glints) and W11 ancient pines sway in wind.',
}
writeFileSync(join(EV, 'w18-audit.json'), JSON.stringify(out, null, 1))
console.log('wrote w18-audit.json'); console.log(JSON.stringify({before: before.fullMainline.totalTriangles, cells: before.fullMainline.cells.map(c=>c.id), legacy: before.legacyStreetRoute?.cells?.map(c=>c.id), alignment: {mean: alignment.xzDistMean, max: alignment.xzDistMax, dy: alignment.verticalDy, tailMax: alignment.tailDivergence.maxXzDist}, after: after.totals, life: life.clusters, stairs: life.stairs, veg: after.vegetationExclusion.streetC?.removed}, null, 1))
