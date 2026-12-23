/**
 * audit-w16-stairs-visual.mjs — W16 审计：full 主线十八盘视觉是否切到 man18-arc、对齐/覆盖/未改碰撞。
 * 只读：full-profile / world.v2.v3（current + baseline 副本）/ man18 man?ifests / man18arc manifest / decisions。
 * 输出：evidence/pano-w16/w16-stairs-visual-audit.json（唯一写入）。
 * 用法：node scripts/audit-w16-stairs-visual.mjs [--quiet]
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const EVID = join(ROOT, 'evidence', 'pano-w16')
const QUIET = process.argv.includes('--quiet')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha(b).slice(0, 16)
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'))
const f = (v, d = 2) => (v == null ? 'null' : Number(v).toFixed(d))

const fullBuf = readFileSync(join(DATA, 'generated', 'full-profile.json'))
const fullSha = sha(fullBuf)
const full = JSON.parse(fullBuf.toString('utf8'))
const A = full.arrays
const v2Buf = readFileSync(join(DATA, 'world.v2.json'))
const v3Buf = readFileSync(join(DATA, 'world.v3.json'))
const v2 = JSON.parse(v2Buf.toString('utf8'))
const v3 = JSON.parse(v3Buf.toString('utf8'))
const baseV2 = rj(join(EVID, 'baseline-world.v2.json'))
const baseV3 = rj(join(EVID, 'baseline-world.v3.json'))
const baseline = rj(join(EVID, 'baseline.json'))
const man = rj(join(DATA, 'v4', 'corridor', 'man18arc-full-manifest.json'))
const manOld = rj(join(DATA, 'v4', 'corridor', 'man18-full-manifest.json'))
const fvm = rj(join(DATA, 'generated', 'full-visual-manifest.json'))
const dec = rj(join(ROOT, 'world-src', 'decisions', 'data-repairs.json'))
const raw = rj(join(DATA, 'corridor', 'profile.json')).arrays
const fullRoute = v2.routes.find((r) => r.id === 'full')
const baseFull = baseV2.routes.find((r) => r.id === 'full')
const stairsRoute = v2.routes.find((r) => r.id === 'stairs')
const baseStairs = baseV2.routes.find((r) => r.id === 'stairs')
const results = []
const chk = (id, ok, detail) => { results.push({ id, ok: !!ok, detail: String(detail).slice(0, 500) }); if (!QUIET) console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + ' — ' + String(detail).slice(0, 260)) }

// ---- step topology ----
const steps = []
{ let pz = -99, pk = -99; for (let i = 0; i < A.s.length; i++) { if (A.stepIdx[i] < 0) continue; if (A.zoneIdx[i] !== pz || A.stepIdx[i] !== pk) { steps.push({ g: steps.length, zone: A.zoneIdx[i], k: A.stepIdx[i], s: A.s[i], y: A.y[i], row: i }); pz = A.zoneIdx[i]; pk = A.stepIdx[i] } } }
for (let i = 0; i < steps.length; i++) steps[i].sB = i + 1 < steps.length ? steps[i + 1].s : A.s[A.s.length - 1]
let firstRow = 0, lastRow = 0; for (let i = 0; i < A.s.length; i++) if (A.stepIdx[i] >= 0) { if (!firstRow) firstRow = i; lastRow = i }
const stairS0 = A.s[firstRow], stairS1 = A.s[lastRow]

// ---- source-s (raw) -> arc mapping by row order (arrays same length/order) ----
function toArc(srcS) { let lo = 0, hi = raw.s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (raw.s[m] < srcS) lo = m + 1; else hi = m } return A.s[lo] }
const gstep = (z, k) => (z === 0 ? k : z === 1 ? 393 + k : 1160 + k)
const oldChunks = manOld.chunks.map((ch) => { let rows = []; for (let i = 0; i < A.stepIdx.length; i++) { if (A.stepIdx[i] < 0) continue; const g = gstep(A.zoneIdx[i], A.stepIdx[i]); if (g >= ch.stepFrom && g <= ch.stepTo) rows.push(i) } let md = 0; for (const i of rows) { const d = Math.hypot(raw.x[i] - A.x[i], raw.z[i] - A.z[i]); if (d > md) md = d } return { index: ch.index, file: ch.file, stepFrom: ch.stepFrom, stepTo: ch.stepTo, srcS: [ch.sFrom, ch.sTo], arcS: [+A.s[rows[0]].toFixed(1), +A.s[rows[rows.length - 1]].toFixed(1)], maxOffsetVsFullM: +md.toFixed(2) } })
const bypassArc = (dec.fullStairBypasses || []).map((b) => ({ id: b.id, srcS: [b.fromS, b.toS], arcS: [+toArc(b.fromS).toFixed(1), +toArc(b.toS).toFixed(1)], ...(b.mode ? { mode: b.mode } : {}) }))
const smoothArc = (dec.fullStairSmooths || []).map((b) => ({ id: b.id, srcS: [b.fromS, b.toS], arcS: [+toArc(b.fromS).toFixed(1), +toArc(b.toS).toFixed(1)] }))

// ---- gate-ish checks ----
chk('A01 full-profile sha == baseline', fullSha === baseline.fullProfile.sha256, fullSha.slice(0, 16))
chk('A02 stair topology unchanged 1633', steps.length === 1633 && Math.abs(stairS0 - 7913.993299787744) < 1e-6 && Math.abs(stairS1 - 8523.388048157478) < 1e-6, 'steps ' + steps.length + ' s ' + f(stairS0, 3) + '..' + f(stairS1, 3))
const w16Cells = man.chunks.map((c) => c.cellId)
chk('A03 W16 cells == full-041..full-057', w16Cells.length === 17 && w16Cells[0] === 'full-041' && w16Cells[16] === 'full-057' && new Set(w16Cells).size === 17, w16Cells.join(','))
let covOk = true; for (let i = 1; i < man.chunks.length; i++) if (Math.abs(man.chunks[i].sFrom - man.chunks[i - 1].sTo) > 1.5e-3) covOk = false
chk('A04 chunk arc coverage contiguous', covOk && Math.abs(man.chunks[0].sFrom - stairS0) < 1.5e-3 && Math.abs(man.chunks[16].sTo - stairS1) < 1.5e-3, f(man.chunks[0].sFrom, 3) + '..' + f(man.chunks[16].sTo, 3))
let stepCov = true; for (let i = 0; i < man.chunks.length; i++) if (man.chunks[i].stepFrom !== (i === 0 ? 0 : man.chunks[i - 1].stepTo + 1)) stepCov = false
chk('A05 chunks cover steps 0..1632', stepCov && man.chunks[16].stepTo === 1632 && man.chunks.reduce((a, c) => a + c.steps, 0) === 1633, man.chunks.reduce((a, c) => a + c.steps, 0) + ' steps')
let maxOver = 0, maxOverAt = null; for (const ch of man.chunks) { const cell = fullRoute.cells.find((c) => c.id === ch.cellId); const o = Math.max(0, cell.s[0] - ch.sFrom, ch.sTo - cell.s[1]); if (o > maxOver) { maxOver = o; maxOverAt = ch.cellId } }
chk('A06 chunk within cell ±0.60 m', maxOver <= 0.6, 'max overhang ' + f(maxOver, 3) + ' m @' + maxOverAt)

let oldRefs = 0, manRefs = 0, trimRefs = 0, artBad = 0
for (const cid of w16Cells) { const cell = fullRoute.cells.find((c) => c.id === cid); const v = cell.layers.visual; if (!v || !v.artSet || !String(v.artSet).includes('w16-man18-arc')) artBad++; for (const r of v.records) { if (/generated\/full-visual\/paving-0(4[1-9]|5[0-7])\.glb/.test(r.url)) oldRefs++; if (/man18arc_/.test(r.url)) manRefs++; if (/w16-paving/.test(r.url)) trimRefs++ } }
chk('A07 17 cells swapped to w16 (0 old 041..057 paving refs)', oldRefs === 0 && artBad === 0 && manRefs === 17, 'man18arc refs ' + manRefs + ', trims ' + trimRefs + ', old refs ' + oldRefs + ', artBad ' + artBad)
const h41 = fullRoute.cells.find((c) => c.id === 'full-041').layers.visual.records.find((r) => /w16-paving/.test(r.url))
const h57 = fullRoute.cells.find((c) => c.id === 'full-057').layers.visual.records.find((r) => /w16-paving/.test(r.url))
const trimArc = (rec) => { const c = fvm.chunks.find((c) => c.chunkId === (rec.url.includes('041') ? 'full-041' : 'full-057')); return null }
const c41 = fullRoute.cells.find((c) => c.id === 'full-041'), c57 = fullRoute.cells.find((c) => c.id === 'full-057')
const t41 = c41.layers.visual.provenance?.pavingTrim?.arc, t57 = c57.layers.visual.provenance?.pavingTrim?.arc
chk('A08 boundary paving trims cover non-stair remainder', !!t41 && !!t57 && Math.abs(t41[0] - c41.s[0]) < 0.002 && Math.abs(t41[1] - stairS0) < 0.002 && Math.abs(t57[0] - stairS1) < 0.002 && Math.abs(t57[1] - c57.s[1]) < 0.002, JSON.stringify({ t41, t57 }))

const ch = (w) => sha16(Buffer.from(JSON.stringify(w.routes)))
chk('A09 contentHash matches recomputed (v2/v3) + routes equal', ch(v2) === v2.contentHash && v3.contentHash === v2.contentHash && JSON.stringify(v3.routes) === JSON.stringify(v2.routes), v2.contentHash)
let otherChanged = 0; for (const c of fullRoute.cells) { if (w16Cells.includes(c.id)) continue; const b = baseFull.cells.find((x) => x.id === c.id); if (JSON.stringify(c) !== JSON.stringify(b)) otherChanged++ }
chk('A10 all non-stair cells unchanged', otherChanged === 0, otherChanged + ' changed')
let collChanged = 0, navChanged = 0, guideChanged = 0; for (const cid of w16Cells) { const c = fullRoute.cells.find((x) => x.id === cid), b = baseFull.cells.find((x) => x.id === cid); if (JSON.stringify(c.layers.collision) !== JSON.stringify(b.layers.collision)) collChanged++; if (JSON.stringify(c.layers.navigation) !== JSON.stringify(b.layers.navigation)) navChanged++ } if (JSON.stringify(fullRoute.guide) !== JSON.stringify(baseFull.guide)) guideChanged++
chk('A11 collision/navigation/guide untouched', collChanged === 0 && navChanged === 0 && guideChanged === 0, 'coll ' + collChanged + ' nav ' + navChanged + ' guide ' + guideChanged)
const stairsNorm = structuredClone(stairsRoute); if (stairsNorm.navigation?.manifest && baseStairs.navigation?.manifest) { stairsNorm.navigation.manifest.sha256 = baseStairs.navigation.manifest.sha256; stairsNorm.navigation.manifest.bytes = baseStairs.navigation.manifest.bytes }
chk('A12 stairs route untouched (only nav manifest sha re-bound)', JSON.stringify(stairsNorm) === JSON.stringify(baseStairs), 'equal after nav re-bind: ' + (JSON.stringify(stairsNorm) === JSON.stringify(baseStairs)) + '; nav sha ' + (baseStairs.navigation?.manifest?.sha256 || '') + ' -> ' + (stairsRoute.navigation?.manifest?.sha256 || ''))
chk('A13 world.v3 attractions/attractionsHash unchanged', JSON.stringify(v3.attractions) === JSON.stringify(baseV3.attractions) && v3.attractionsHash === baseV3.attractionsHash, 'attractions ' + (v3.attractions || []).length)
chk('A14 budget raised only on full (32→64 MiB visual, 48→96 total)', fullRoute.streaming.budgets.maxVisualBytes === 67108864 && fullRoute.streaming.budgets.maxTotalBytes === 100663296 && baseFull.streaming.budgets.maxVisualBytes === 33554432, JSON.stringify(fullRoute.streaming.budgets))

// ---- GLB JSON level materials for the 17 w16 chunks ----
function glbJson(path) { const b = readFileSync(path); const len = b.readUInt32LE(12), type = b.readUInt32LE(16); if (type !== 0x4e4f534a) throw new Error('no json chunk ' + path); return JSON.parse(b.subarray(20, 20 + len).toString('utf8')) }
let matOk = 0, primBad = 0, matCount = {}
for (const c of man.chunks) { const j = glbJson(join(DATA, c.file)); const prims = j.meshes[0].primitives; const names = [...new Set(prims.map((p) => j.materials[p.material].name))].sort().join(','); matCount[names] = (matCount[names] || 0) + 1; if (prims.length === 5) matOk++; else primBad++; if (!names.includes('v4_granite_face_a') || !names.includes('v4_seam_dirt')) primBad++ }
chk('A15 17 w16 GLBs: 5 prims, granite_face a/b/c + seam_dirt', matOk === 17 && primBad === 0, JSON.stringify(matCount))
chk('A16 manifest steps/centerTopDev QA', man.qa.steps === 1633 && man.qa.stepsExpect1633 === true && man.qa.centerTopDev.minM >= 0.015 && man.qa.centerTopDev.maxM <= 0.035 && man.qa.profileSha256 === fullSha, JSON.stringify(man.qa.centerTopDev))

// ---- bytes / artSet composition ----
const oldB = baseFull.cells.filter((c) => w16Cells.includes(c.id)).reduce((a, c) => a + (c.layers.visual?.bytes || 0), 0)
const newB = fullRoute.cells.filter((c) => w16Cells.includes(c.id)).reduce((a, c) => a + c.layers.visual.bytes, 0)
const artCount = {}; for (const c of fullRoute.cells) { const a = c.layers.visual?.artSet || 'none'; artCount[a] = (artCount[a] || 0) + 1 }
const oldArt = {}; for (const c of baseFull.cells) { const a = c.layers.visual?.artSet || 'none'; oldArt[a] = (oldArt[a] || 0) + 1 }
chk('A17 visual composition: 15 man18arc + 2 hybrid + 48 old paving + 1 none', artCount['w16-man18-arc'] === 15 && artCount['w16-man18-arc+b1-full-visual-source'] === 2 && artCount['b1-full-visual-source'] === 48 && (artCount['none'] || 0) === 1, JSON.stringify(artCount))
chk('A18 visual bytes Δ recorded', oldB === 2964776 && newB === 52717956, f(oldB, 0) + ' -> ' + f(newB, 0) + ' (+' + f(newB - oldB, 0) + ')')

// ---- summary objects ----
const out = {
  schemaVersion: 'w16-stairs-visual-audit-1', task: 'task-125', generatedAt: new Date().toISOString(), readOnly: true,
  inputs: { fullProfile: { sha256: fullSha, bytes: fullBuf.length, rows: A.s.length, sMax: A.s[A.s.length - 1] }, worldV2: { sha256: sha(v2Buf), contentHash: v2.contentHash }, worldV3: { sha256: sha(v3Buf), contentHash: v3.contentHash }, baseline: { worldV2Sha256: baseline.worldV2.sha256, worldV2ContentHash: baseline.worldV2.contentHash, worldV3Sha256: baseline.worldV3.sha256, fullProfileSha256: baseline.fullProfile.sha256 }, man18arcManifest: { path: 'v4/corridor/man18arc-full-manifest.json', sha256: sha(readFileSync(join(DATA, 'v4', 'corridor', 'man18arc-full-manifest.json'))) } },
  arcMapping: {
    stairArc: { sFrom: +stairS0.toFixed(3), sTo: +stairS1.toFixed(3), lengthM: +(stairS1 - stairS0).toFixed(3), steps: 1633, zones: full.stairSections.map((z) => ({ id: z.id, fromM: +z.fromM.toFixed(3), toM: +z.toM.toFixed(3), steps: z.steps })) },
    legacyStairs: { sFrom: manOld.range.sFrom, sTo: manOld.range.sTo, lengthM: manOld.range.lengthM, note: 'raw source-s domain (route stairs); does NOT equal full arc-s' },
    sourceToArcAtChunkBoundaries: manOld.chunks.map((c) => ({ sFromSource: c.sFrom, sToSource: c.sTo, arcFrom: +toArc(c.sFrom).toFixed(2), arcTo: +toArc(c.sTo).toFixed(2) })),
    oldMan18Chunks: oldChunks,
    fullStairBypassesArc: bypassArc, fullStairSmoothsArc: smoothArc,
    newMan18ArcChunks: man.chunks.map((c) => ({ index: c.index, cellId: c.cellId, sFrom: c.sFrom, sTo: c.sTo, stepFrom: c.stepFrom, stepTo: c.stepTo, steps: c.steps, bytes: c.bytes, tris: c.tris, verts: c.verts, centerTopDev: c.centerTopDev })),
  },
  before: { artSetCounts: oldArt, stairCellVisualBytes: oldB, totalFullVisualBytes: baseFull.cells.reduce((a, c) => a + (c.layers.visual?.bytes || 0), 0), material: 'v4_paving_slab_all (b1-full-visual-source 13-col reloft)', man18InMainline: false },
  after: { artSetCounts: artCount, stairCellVisualBytes: newB, totalFullVisualBytes: fullRoute.cells.reduce((a, c) => a + (c.layers.visual?.bytes || 0), 0), fullArtSet: fullRoute.artSet, budget: fullRoute.streaming.budgets, w16: v2.w16StairsVisual || null },
  checks: results,
  pass: results.every((r) => r.ok),
}
writeFileSync(join(EVID, 'w16-stairs-visual-audit.json'), JSON.stringify(out, null, 2) + '\n')
if (!QUIET) console.log('W16 audit', results.filter((r) => r.ok).length + '/' + results.length, 'PASS ->', 'evidence/pano-w16/w16-stairs-visual-audit.json')
process.exit(results.every((r) => r.ok) ? 0 : 1)
