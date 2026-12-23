#!/usr/bin/env node
/**
 * W37 (task-154) audit-w37-interiors.mjs — static audit of the six interior cells.
 *
 * Read-only probes over the applied world.v4.interiors + public/data/interiors/*:
 *   A. registration: 6 interior cells in world.v4/v3/v2, =5..8, 6 layers each, contentHash chain.
 *   B. geometry clearance (SolidSampler + GroundSampler on union chunk + interior collider):
 *        - door opening: contiguous clear width at the 0.34 m front wall plane, clear height;
 *        - depth path: centre line clear from 2 m outside through the door to 1.5 m inside;
 *        - walls block: front-left, front-right, lintel-above-door, both sides, back, ceiling;
 *        - room body free of UNION solids (design site is clear);
 *        - approach path from the host route centreline to the door: no union solids, ground steps <= 0.26 m;
 *        - furniture solids block at body height; apron/steps free of union solids.
 *   C. content: W37 GameplayContent validates; all 5 visit + take/turnin + free interactions exist;
 *        all 49 cell-gameplay nodes resolve; 18 codex; one new quest; 7 items.
 *   D. density: 49 new perceptible points integrated with the W36 769 ledger -> 818 points,
 *        0/393 windows below 3 (before 0/393), >=3 points per interior.
 *   E. nav block + HLOD readback (triangle count equality), contentSources sha.
 *
 * Writes evidence/pano-w37/static-audit.json (not part of validate-world).
 * Usage: node scripts/audit-w37-interiors.mjs
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GroundSampler, SolidSampler } from './lib/spatial-geom.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const EVID = join(ROOT, 'evidence', 'pano-w37')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const r3 = (n) => Math.round(n * 1000) / 1000


// SolidSampler.blocked() only tests trimesh triangles whose XZ projection is non-degenerate
// (pointInTriVertical). W37 interior colliders are closed trimesh BOXES whose wall faces are
// vertical, so the audit adds a 3D point-triangle distance check on top of SolidSampler.blocked()
// (same TriGrid candidate lookup). Boxes/cylinders still use SolidSampler.blocked().
function nearTri3D(t, p, thr) {
  const a = t[0], b = t[1], c = t[2]
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
  const nx = ab[1] * ac[2] - ab[2] * ac[1], ny = ab[2] * ac[0] - ab[0] * ac[2], nz = ab[0] * ac[1] - ab[1] * ac[0]
  const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9) return false
  const d = (ap[0] * nx + ap[1] * ny + ap[2] * nz) / nl
  if (Math.abs(d) > thr) return false
  const d00 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]
  const d01 = ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2]
  const d11 = ac[0] * ac[0] + ac[1] * ac[1] + ac[2] * ac[2]
  const d20 = ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]
  const d21 = ap[0] * ac[0] + ap[1] * ac[1] + ap[2] * ac[2]
  const den = d00 * d11 - d01 * d01; if (Math.abs(den) < 1e-12) return false
  const v = (d11 * d20 - d01 * d21) / den
  const w = (d00 * d21 - d01 * d20) / den
  const u = 1 - v - w
  return u >= -0.02 && v >= -0.02 && w >= -0.02
}
function blockedStrict(S, x, y, z, thr = 0.04) {
  const k = S.blocked(x, y, z); if (k) return k
  const cand = S.grid.at(x, z); if (!cand) return null
  for (const ti of cand) if (nearTri3D(S.tris[ti], [x, y, z], thr)) return (S.triMeta && S.triMeta[ti]) || 'trimesh'
  return null
}

const checks = []
const check = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }

const world = readJson(join(DATA, 'world.v4.json'))
const w2 = readJson(join(DATA, 'world.v2.json')), w3 = readJson(join(DATA, 'world.v3.json'))
const design = readJson(join(ROOT, 'world-src', 'interiors', 'w37-interiors.design.json'))
const union = readJson(join(DATA, 'spatial', 'walkable-union.json'))
const ib = world.interiors
const cells = ib?.cells ?? []
check('A.interiorsCount5to8', cells.length >= 5 && cells.length <= 8, 'cells=' + cells.length)
check('A.v2v3v4Registered', !!w2.interiors && !!w3.interiors && JSON.stringify(w2.interiors.contentHash) === JSON.stringify(ib.contentHash) && JSON.stringify(w3.interiors.contentHash) === JSON.stringify(ib.contentHash), 'same interiors contentHash in v2/v3/v4')
check('A.contentHashChain', ib.contentHash === sha16(Buffer.from(JSON.stringify(cells))), ib.contentHash + ' == sha16(JSON.stringify(cells))')
check('A.worldContentHashUnchanged', world.contentHash === w2.contentHash && world.contentHash === w3.contentHash && world.contentHash === sha16(Buffer.from(JSON.stringify(world.routes))), world.contentHash)
check('A.unionMatchesManifest', world.walkableUnion?.contentHash === union.contentHash && union.chunkCount === 80, union.contentHash + ' (W43/W44 final; W37 does not touch union)')
check('A.portalsAnchors', ib.portals.length === cells.length && ib.anchors.length === cells.length * 4, 'portals ' + ib.portals.length + ' anchors ' + ib.anchors.length)

// union lookup
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const uDocs = new Map()
const uDoc = (id) => { if (!uDocs.has(id)) uDocs.set(id, readJson(join(DATA, union.chunks.find((c) => c.id === id).doc.url))); return uDocs.get(id) }
function unionProxiesForChunk(chunkId) {
  const i = fullChunks.findIndex((c) => c.id === chunkId)
  const ids = [fullChunks[i - 1]?.id, fullChunks[i]?.id, fullChunks[i + 1]?.id].filter(Boolean)
  const out = []; for (const id of ids) out.push(...uDoc(id).proxies)
  return out
}

const summary = { interiors: {}, doors: {}, walls: {}, approach: {}, content: {}, density: {} }
let allOk = true

for (const c of cells) {
  const id = c.id
  const lf = c.localFrame, rl = c.roomLocal, an = c.anchors
  const fy = rl.floorY
  const P = (a, b, y) => [lf.origin[0] + lf.ux * a + lf.vx * b, y, lf.origin[2] + lf.uz * a + lf.vz * b]
  const A = (a, b) => P(a, b, fy)
  const colDoc = readJson(join(DATA, c.layers.collision.records[0].url))
  const intProxies = colDoc.proxies
  const uProxies = unionProxiesForChunk(c.host.chunkId)
  const mergedS = new SolidSampler([...uProxies, ...intProxies])
  const mergedG = new GroundSampler([...uProxies, ...intProxies])
  const unionS = new SolidSampler(uProxies)
  const unionG = new GroundSampler(uProxies)
  const intS = new SolidSampler(intProxies)
  const blockedM = (a, b, y, thr = 0.04) => blockedStrict(mergedS, ...P(a, b, y), thr)
  const blockedU = (a, b, y, thr = 0.04) => blockedStrict(unionS, ...P(a, b, y), thr)
  const gM = (a, b) => { const [x, , z] = A(a, b); const h = mergedG.ray(x, z, fy + 60, fy - 80); return h ? h.y : null }
  const gU = (a, b) => { const [x, , z] = A(a, b); const h = unionG.ray(x, z, fy + 60, fy - 80); return h ? h.y : null }
  const out = { id, floorY: fy, host: c.host }

  // ---- B1: door opening grid at the front wall mid-plane (b=0.17) ----
  const door = { half: 1.2, uStep: 0.05, vStep: 0.1, vMax: 2.3 }
  const cols = []
  for (let a = -door.half; a <= door.half + 1e-9; a += door.uStep) {
    let bodyFree = true
    for (let v = 0.25; v <= 1.75; v += door.vStep) if (blockedM(a, 0.17, fy + v)) { bodyFree = false; break }
    cols.push(bodyFree)
  }
  const mid = Math.round(door.half / door.uStep)
  let lo = mid, hi = mid
  if (cols[mid]) { while (lo > 0 && cols[lo - 1]) lo--; while (hi < cols.length - 1 && cols[hi + 1]) hi++ }
  const clearWidth = cols[mid] ? r3((hi - lo + 1) * door.uStep) : 0
  let clearHeight = 0
  for (let v = 0.1; v <= door.vMax + 1e-9; v += door.vStep) { if (blockedM(0, 0.17, fy + v)) { clearHeight = r3(v); break } clearHeight = r3(v) }
  if (blockedM(0, 0.17, fy + 0.1)) clearHeight = 0
  out.door = { clearWidth, clearHeight, centreFree: !blockedM(0, 0.17, fy + 0.9), declaredWidth: c.portal.clearWidthM, declaredHeight: c.portal.clearHeightM }
  check(id + '.doorClearWidth', clearWidth >= 1.2 && clearWidth + 0.05 >= c.portal.clearWidthM, 'clearWidth ' + clearWidth + ' vs declared ' + c.portal.clearWidthM)
  check(id + '.doorClearHeight', clearHeight >= 2.0 && clearHeight + 0.05 >= c.portal.clearHeightM, 'clearHeight ' + clearHeight + ' vs declared ' + c.portal.clearHeightM)
  check(id + '.doorCentreFree', out.door.centreFree, 'centre at 0.9 m clear')

  // ---- B2: door depth path (b = -2.0 .. 1.5), all 3 body heights clear ----
  let depthBlocked = 0, depthN = 0
  for (let b = -2.0; b <= 1.5 + 1e-9; b += 0.1) for (const v of [0.35, 0.9, 1.65]) { depthN++; if (blockedM(0, b, fy + v)) depthBlocked++ }
  // ground continuity from host route centreline (b=-lateralM) to inside (b=1.5): merged ground exists, step <= 0.26
  let prevG = null, maxStep = 0, gaps = 0
  for (let b = -c.host.lateralM; b <= 1.5 + 1e-9; b += 0.1) {
    const g = gM(0, b); if (g === null) { gaps++; continue }
    if (prevG !== null) maxStep = Math.max(maxStep, Math.abs(g - prevG)); prevG = g
  }
  out.path = { depthBlocked, depthN, gaps, maxStep: r3(maxStep), startG: gM(0, -c.host.lateralM), insideG: gM(0, 1.5), floorY: fy }
  check(id + '.doorDepthPathClear', depthBlocked === 0, depthBlocked + '/' + depthN + ' blocked samples')
  check(id + '.approachGroundContinuous', gaps === 0 && maxStep <= 0.27, 'gaps ' + gaps + ' maxStep ' + r3(maxStep))
  check(id + '.floorAtOrAboveGround', (out.path.insideG ?? -999) <= fy + 0.02 && fy - (out.path.insideG ?? 0) <= 0.75, 'insideG ' + out.path.insideG + ' floorY ' + fy + ' (floor must not sit below the ground)')

  // ---- B3: walls block (solid where a wall/ceiling exists) ----
  // The interior colliders are trimesh boxes (closed shells); SolidSampler treats trimesh as a
  // zero-thickness surface, so probe just inside the inner/outer face planes (within 0.04 m).
  const wallTests = {
    frontLeftInner: blockedM(-1.3, 0.33, fy + 1.0),
    frontLeftOuter: blockedM(-1.3, 0.01, fy + 1.0),
    frontRightInner: blockedM(1.3, 0.33, fy + 1.0),
    frontRightOuter: blockedM(1.3, 0.01, fy + 1.0),
    lintelAboveDoorInner: blockedM(0, 0.33, fy + 2.7),
    lintelAboveDoorOuter: blockedM(0, 0.01, fy + 2.7),
    sideLeftInner: blockedM(-1.85, 2.5, fy + 1.0),
    sideLeftOuter: blockedM(-2.19, 2.5, fy + 1.0),
    sideRightInner: blockedM(1.85, 2.5, fy + 1.0),
    sideRightOuter: blockedM(2.19, 2.5, fy + 1.0),
    backInner: blockedM(0, 5.27, fy + 1.0),
    backOuter: blockedM(0, 5.59, fy + 1.0),
    ceilingBottom: blockedM(0, 2.8, fy + 3.19),
    cornerFL: blockedM(-2.0, 0.33, fy + 1.0),
    cornerBR: blockedM(2.0, 5.27, fy + 1.0),
  }
  out.walls = wallTests
  for (const [k, v] of Object.entries(wallTests)) check(id + '.wallBlocks.' + k, !!v, 'expected merged solid at ' + k)

  // ---- B4: room body free of UNION solids (site clearance) ----
  let unionHits = 0, unionN = 0
  for (let a = -1.86; a <= 1.86 + 1e-9; a += 0.12) for (let b = 0.34; b <= 5.26 + 1e-9; b += 0.12) for (const v of [0.4, 1.0, 1.6, 2.2, 2.8]) { unionN++; if (blockedU(a, b, fy + v)) unionHits++ }
  out.unionBodyHits = unionHits
  check(id + '.roomBodyFreeOfUnionSolids', unionHits === 0, unionHits + '/' + unionN + ' union-solid hits inside room body')

  // ---- B5: approach band (a +-0.45) from route centreline to door, no union solid ----
  let approachHits = 0, approachN = 0
  for (let b = -c.host.lateralM; b <= -0.9 + 1e-9; b += 0.2) for (const a of [-0.45, 0, 0.45]) for (const v of [0.4, 0.9, 1.5]) {
    const g = gU(a, b); if (g === null) { approachHits++; continue }
    approachN++; if (blockedStrict(unionS, ...P(a, b, g + v))) approachHits++
  }
  out.approach = { approachHits, approachN, apronHits: c.approach.apronHits ?? null }
  check(id + '.approachBandClearOfUnion', approachHits === 0, approachHits + '/' + approachN + ' union blockers on approach (a +-0.45)')

  // ---- B6: apron/steps clear of union solids at body height ----
  let apronHits = 0, apronN = 0
  for (let a = -2.0; a <= 2.0 + 1e-9; a += 0.25) for (let b = -c.host.lateralM; b <= 0.34 + 1e-9; b += 0.25) {
    const g = gU(a, b); if (g === null || g > fy + 0.25) continue
    for (const v of [0.5, 1.1, 1.7]) { apronN++; if (blockedStrict(unionS, ...P(a, b, Math.max(g, fy) + v))) apronHits++ }
  }
  out.apron = { apronHits, apronN }
  check(id + '.apronClearOfUnion', apronHits === 0, apronHits + '/' + apronN + ' union blockers over apron/steps')

  // ---- B7: furniture solids block ----
  let furnOk = true; const furn = []
  const furnDesign = design.interiors.find((e) => e.id === id).furniture
  for (const f of furnDesign) {
    // probe near the a0 / b0 vertical faces of the furniture trimesh box
    const hh = blockedM(f.a[0] + 0.01, (f.b[0] + f.b[1]) / 2, fy + Math.min(0.2, f.h / 2)) || blockedM((f.a[0] + f.a[1]) / 2, f.b[0] + 0.01, fy + Math.min(0.2, f.h / 2))
    furn.push({ id: f.id, hit: !!hh })
    if (!hh) furnOk = false
  }
  out.furniture = furn
  check(id + '.furnitureSolids', furnOk, furn.filter((x) => !x.hit).map((x) => x.id).join(',') || 'all furniture solid at 0.25 m')

  // ---- C: cell layer identity / counts ----
  const layersOk = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].every((k) => c.layers[k] && c.layers[k].records?.length)
  check(id + '.sixLayers', layersOk, JSON.stringify(Object.fromEntries(['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].map((k) => [k, !!c.layers[k]]))))
  check(id + '.roomLocalValid', rl.aMin < rl.aMax && rl.bMin < rl.bMax && rl.bMin > 0 && rl.bMax < 5.6, JSON.stringify(rl))
  summary.interiors[id] = out

  // count 49 nodes etc globally below
}

// ---- C: content / density / nav / hlod readback ----
const content = readJson(join(ROOT, 'world-src', 'gameplay', 'w37-interiors.content.json'))
const validateMod = await import('../src/gameplay/validate.ts')
const cErrors = validateMod.validateGameplayContent(content)
check('C.contentValid', cErrors.length === 0, cErrors.slice(0, 5).join(' | ') || 'validateGameplayContent 0 errors')
const interIds = new Set(content.interactions.map((i) => i.id))
const codexIds = new Set(content.codex.map((x) => x.id))
const itemIds = new Set(content.items.map((x) => x.id))
check('C.questAdded', content.quests.length === 1 && content.quests[0].id === 'w37.side.inners' && content.quests[0].stages.length === 3, 'quest ' + content.quests.map((q) => q.id).join(','))
check('C.interactionCounts', content.interactions.length === 25, 'interactions=' + content.interactions.length)
check('C.visitInteractions', ['hongmen', 'hutian', 'yunbu', 'tianjie', 'yuhuang'].every((k) => interIds.has('int.w37.' + k + '.visit')), '5 visit interactions')
check('C.takeTurnin', interIds.has('int.w37.quest.take') && interIds.has('int.w37.quest.turnin'), 'take+turnin')
check('C.codex18', content.codex.length === 18 && content.codex.every((x) => x.name && x.description), 'codex=' + content.codex.length)
check('C.items7', content.items.length === 7 && content.items.every((x) => x.name), 'items=' + content.items.length)
// all 49 gameplay nodes resolve
let nodeCount = 0, refs = 0, unresolved = []
for (const c of cells) {
  const gd = readJson(join(DATA, c.layers.gameplay.records[0].url))
  for (const n of gd.nodes) {
    nodeCount++
    if (n.contentRef) { refs++; const rf = n.contentRef; const doc = readJson(join(ROOT, rf.file)); const arr = doc[rf.collection]; if (!Array.isArray(arr) || !arr.some((x) => x.id === rf.id)) unresolved.push(n.id) }
  }
}
check('C.gameplayNodes49', nodeCount === 49, 'nodes=' + nodeCount)
check('C.contentRefsResolve', unresolved.length === 0 && refs === 31, refs + ' refs, unresolved ' + unresolved.length)
// density
const dens = readJson(join(EVID, 'content-density.json'))
const w37ledger = readJson(join(ROOT, 'world-src', 'content', 'w37-interior-density.json'))
check('D.densityAdded49', w37ledger.points.length === 49 && dens.after.added === 49, JSON.stringify(dens.after))
check('D.densityWindowsPass', dens.pass === true && dens.after.below3Windows === 0 && dens.after.minWindowCount >= 3 && dens.before.below3Windows === 0, 'before ' + JSON.stringify(dens.before) + ' after ' + JSON.stringify(dens.after))
check('D.densityPerInterior3plus', Object.values(dens.after.addedByInterior).every((n) => n >= 3) && Object.keys(dens.after.addedByInterior).length === 6, JSON.stringify(dens.after.addedByInterior))
summary.density = dens.after
summary.content = { interactions: content.interactions.length, codex: content.codex.length, items: content.items.length, quests: content.quests.length, nodes: nodeCount, contentRefs: refs }

// HLOD readback via glb JSON chunk
function glbTris(buf) { const jlen = buf.readUInt32LE(12); const j = JSON.parse(buf.slice(20, 20 + jlen).toString('utf8')); let t = 0; for (const m of j.meshes ?? []) for (const p of m.primitives ?? []) { const a = p.indices !== undefined ? j.accessors?.[p.indices] : j.accessors?.[p.attributes?.POSITION]; if (a && (p.mode ?? 4) === 4) t += a.count / 3 } return t }
let hlodOk = true, navOk = true
for (const c of cells) {
  const hrec = c.layers.hlod.records[0]
  const hb = readFileSync(join(DATA, hrec.url)); const ht = glbTris(hb)
  if (Math.abs(ht - hrec.triangles) > 1e-6 || Math.abs(ht - c.layers.hlod.triangles) > 1e-6) hlodOk = false
  const nd = readJson(join(DATA, c.layers.navigation.records[0].url))
  if (nd.nodes.length !== c.layers.navigation.nodes || nd.edges.length !== c.layers.navigation.edges || nd.cellId !== c.id) navOk = false
}
check('E.hlodReadback', hlodOk, 'all 6 HLOD GLB triangle counts match manifest')
check('E.navBlocks', navOk, 'all 6 nav-cell blocks match layer counts')

// world-content-bound edge: world.interiors.contentHash referenced in evidence
summary.world = { contentHash: world.contentHash, interiorsContentHash: ib.contentHash, unionContentHash: world.walkableUnion.contentHash, v2Sha16: sha16(readFileSync(join(DATA, 'world.v2.json'))), v4Sha16: sha16(readFileSync(join(DATA, 'world.v4.json'))) }
summary.interiorsOk = checks.filter((x) => x.ok).length
const report = { schemaVersion: 'w37-interiors-static-audit-1', generatedAt: new Date().toISOString(), generator: 'scripts/audit-w37-interiors.mjs (W37 task-154)', passed: checks.filter((x) => x.ok).length, failed: checks.filter((x) => !x.ok).length, checks, summary }
writeFileSync(join(EVID, 'static-audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log('W37 static audit:', report.passed + '/' + checks.length, report.failed ? 'FAIL' : 'PASS')
process.exitCode = report.failed ? 1 : 0
