#!/usr/bin/env node
/**
 * W37 (task-154) build-w37-interiors.mjs — six hero interior cells for world.v4.
 *
 * For each design entry (world-src/interiors/w37-interiors.design.json):
 *   - site solve on the full-profile arc axis + union GroundSampler/SolidSampler (door world xz,
 *     floor level, step design) — DESIGN-LEVEL anchors, not surveyed.
 *   - public/data/interiors/<id>.visual.glb       real interior/room geometry (walls, real door
 *     opening 1.4 x 2.3 m, roof, furniture, lanterns; vertex-coloured glTF primitives).
 *   - public/data/interiors/<id>.collider-proxy.json  collider-proxy-v1: one ground floor slab +
 *     step boxes (semantic ground) and trimesh wall boxes that LEAVE THE DOOR OPEN + ceiling +
 *     furniture solids. Door clearance is static-probed by audit-w37-interiors.mjs.
 *   - public/data/interiors/<id>.gameplay.json   cell-gameplay-v1 nodes (see/hear/do/keep)
 *   - public/data/audio/cells/<id>.audio.json    cell-audio-v1 plan (music movement + ambience)
 *   - public/data/generated/nav/interior/cells/<id>.nav.json  nav-cell-v1 block (room grid)
 *   - public/data/hlod/cells/<id>.hlod.glb       low-poly interior massing GLB
 *   - world-src/gameplay/w37-interiors.content.json  GameplayContent (codex/items/quest/interactions)
 *   - world-src/content/w37-interior-density.json     W37 density ledger points
 *   - world-src/interiors/w37-interiors.by-cell.json  layer pack consumed by apply-w37-interiors.mjs
 *   - evidence/pano-w37/build.json + content-density.json
 *
 * Usage: node scripts/build-w37-interiors.mjs
 * Does NOT patch world JSON (apply-w37-interiors.mjs does that).
 */
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { GroundSampler, SolidSampler } from './lib/spatial-geom.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const INT_DIR = join(DATA, 'interiors')
const AUD_DIR = join(DATA, 'audio', 'cells')
const NAV_DIR = join(DATA, 'generated', 'nav', 'interior', 'cells')
const HLOD_DIR = join(DATA, 'hlod', 'cells')
const WS_INT = join(ROOT, 'world-src', 'interiors')
const WS_GP = join(ROOT, 'world-src', 'gameplay')
const WS_CNT = join(ROOT, 'world-src', 'content')
const EVID = join(ROOT, 'evidence', 'pano-w37')
for (const d of [INT_DIR, AUD_DIR, NAV_DIR, HLOD_DIR, WS_INT, WS_GP, WS_CNT, EVID]) mkdirSync(d, { recursive: true })

const sha256Full = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256Full(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r2 = (n) => Math.round(n * 100) / 100
const r3 = (n) => Math.round(n * 1000) / 1000
const r4 = (n) => Math.round(n * 10000) / 10000
const nowIso = () => new Date().toISOString()

const design = readJson(join(WS_INT, 'w37-interiors.design.json'))
const fp = readJson(join(DATA, 'generated', 'full-profile.json'))
const A = fp.arrays
const world = readJson(join(DATA, 'world.v4.json'))
const union = readJson(join(DATA, 'spatial', 'walkable-union.json'))
const routeById = new Map(world.routes.map((r) => [r.id, r]))
const fullRoute = routeById.get('full')
const OVERLAP_M = fullRoute.streaming.groundOverlapM
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])

// ---- audio manifests (same sources as W39) -------------------------------------
const musicManifest = readJson(join(ROOT, 'public', 'audio', 'music', 'manifest.json'))
const ambManifest = readJson(join(ROOT, 'public', 'audio', 'ambience', 'manifest.json'))
const musicScore = await import('../src/audio/musicScore.ts')
const soundscape = await import('../src/audio/soundscape.ts')
const musicSectionFor = musicScore.musicSectionFor
const computeSoundscape = soundscape.computeSoundscape
const SOUNDSCAPE_LAYER_IDS = soundscape.SOUNDSCAPE_LAYER_IDS

// ---- union samplers (full zone chunks; neighbour chunks included) --------------
const uDocCache = new Map()
function uDoc(id) {
  if (!uDocCache.has(id)) uDocCache.set(id, readJson(join(DATA, union.chunks.find((c) => c.id === id).doc.url)))
  return uDocCache.get(id)
}
const samplerCache = new Map()
function samplersForRow(i) {
  const s = A.s[i]
  let ci = fullChunks.findIndex((c) => s >= c.s[0] && s < c.s[1])
  if (ci < 0) ci = fullChunks.length - 1
  if (samplerCache.has(ci)) return samplerCache.get(ci)
  const ids = [fullChunks[ci - 1]?.id, fullChunks[ci].id, fullChunks[ci + 1]?.id].filter(Boolean)
  const proxies = []
  for (const id of ids) proxies.push(...uDoc(id).proxies)
  const out = { ids, S: new SolidSampler(proxies), G: new GroundSampler(proxies) }
  samplerCache.set(ci, out)
  return out
}
function rowIndex(s) {
  let lo = 0, hi = A.s.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  return Math.abs(A.s[lo] - s) <= Math.abs(A.s[hi] - s) ? lo : hi
}
function chunkOfS(s) {
  for (const c of fullChunks) if (s >= c.s[0] && s < c.s[1]) return c
  return fullChunks[fullChunks.length - 1]
}

// ---- site solve ----------------------------------------------------------------
function solveSite(entry) {
  const i = rowIndex(entry.hostS)
  const sHost = A.s[i]
  const tx0 = A.tx[i], tz0 = A.tz[i]
  const tl = Math.hypot(tx0, tz0) || 1
  const ux = tx0 / tl, uz = tz0 / tl
  const vx = -uz * entry.side, vz = ux * entry.side
  const cx = A.x[i], cy = A.y[i], cz = A.z[i]
  const dx = cx + vx * entry.lateralM, dz = cz + vz * entry.lateralM
  const { G, S, ids } = samplersForRow(i)
  const P = (a, b) => [dx + ux * a + vx * b, dz + uz * a + vz * b]
  function groundAt(a, b) {
    const [x, z] = P(a, b)
    const h = G.ray(x, z, cy + 40, cy - 60)
    return h ? h.y : null
  }
  // room ground grid (a -2.2..2.2, b 0.2..5.6)
  let gmax = -Infinity, gmin = Infinity, missing = 0
  for (let a = -2.2; a <= 2.2 + 1e-9; a += 0.25) for (let b = 0.2; b <= 5.6 + 1e-9; b += 0.25) {
    const g = groundAt(a, b)
    if (g === null) missing++
    else { gmax = Math.max(gmax, g); gmin = Math.min(gmin, g) }
  }
  if (missing > 0) throw new Error(entry.id + ': room footprint has ' + missing + ' ground gaps')
  const floorY = r2(gmax + 0.02)
  const doorGround = groundAt(0, 0)
  // approach profile from the route centerline (lateral 0) to the door (b = lateralM)
  const prof = []
  for (let t = 0; t <= entry.lateralM + 0.01; t += 0.4) {
    const g = groundAt(0, t - entry.lateralM)
    prof.push({ t: r2(t), y: g === null ? null : r2(g) })
  }
  // steps: apron from b=-0.9 .. 0.34 at floorY; add up to 3 descending step boxes if the outside ground is lower
  const steps = []
  let edgeB = -0.9, top = floorY
  for (let k = 0; k < 3; k++) {
    const gEdge = groundAt(0, edgeB - 0.12)
    if (gEdge === null || top - gEdge <= 0.16) break
    const nt = r2(top - 0.15)
    const nb0 = r2(edgeB - 0.6)
    steps.push({ a0: -2.2, a1: 2.2, b0: nb0, b1: edgeB, top: nt })
    edgeB = nb0; top = nt
  }
  const groundAtFinal = groundAt(0, edgeB - 0.12)
  const finalGap = groundAtFinal === null ? null : r2(top - groundAtFinal)
  // solid clearance over the apron/steps (must be free at body height)
  let apronHits = 0
  for (let a = -2.0; a <= 2.0 + 1e-9; a += 0.25) {
    for (let b = edgeB; b <= 0.34; b += 0.25) {
      const g = groundAt(a, b) || floorY
      for (const h of [0.5, 1.1, 1.7]) { const [x, z] = P(a, b); if (S.blocked(x, Math.max(g, floorY) + h, z)) apronHits++ }
    }
  }
  return { i, sHost, ux, uz, vx, vz, dx, dz, cx, cy, cz, floorY, gmin, gmax, doorGround, prof, steps, edgeB, finalGap, apronHits, ids }
}

// ---- 3D geometry builder -------------------------------------------------------
class Geom {
  constructor(site) { this.site = site; this.P = []; this.N = []; this.C = []; this.I = [] }
  pt(a, b, y) { const s = this.site; return [s.dx + s.ux * a + s.vx * b, y, s.dz + s.uz * a + s.vz * b] }
  tri(pa, pb, pc, color, hint) {
    let ax = pb[0] - pa[0], ay = pb[1] - pa[1], az = pb[2] - pa[2]
    let bx = pc[0] - pa[0], by = pc[1] - pa[1], bz = pc[2] - pa[2]
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { const t = pb; pb = pc; pc = t; ax = pb[0] - pa[0]; ay = pb[1] - pa[1]; az = pb[2] - pa[2]; bx = pc[0] - pa[0]; by = pc[1] - pa[1]; bz = pc[2] - pa[2]; nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    for (const p of [pa, pb, pc]) { this.P.push(p[0], p[1], p[2]); this.N.push(nx, ny, nz); this.C.push(color[0], color[1], color[2], 1); this.I.push(this.I.length) }
  }
  quad(pa, pb, pc, pd, color, hint) { this.tri(pa, pb, pc, color, hint); this.tri(pa, pc, pd, color, hint) }
  aBox(a0, a1, b0, b1, y0, y1, color, opts = {}) {
    const s = this.site
    const loA = Math.min(a0, a1), hiA = Math.max(a0, a1), loB = Math.min(b0, b1), hiB = Math.max(b0, b1)
    const c = (a, b, y) => this.pt(a, b, y)
    const c00 = c(loA, loB, 0), c10 = c(hiA, loB, 0), c11 = c(hiA, hiB, 0), c01 = c(loA, hiB, 0)
    const top = (y) => [c(loA, loB, y), c(hiA, loB, y), c(hiA, hiB, y), c(loA, hiB, y)]
    if (!opts.noTop) this.quad(...top(y1), color, [0, 1, 0])
    if (!opts.noBottom) this.quad(...top(y0), color, [0, -1, 0])
    this.quad(c(loA, loB, y0), c(hiA, loB, y0), c(hiA, loB, y1), c(loA, loB, y1), color, [-s.vx, 0, -s.vz])
    this.quad(c(hiA, loB, y0), c(hiA, hiB, y0), c(hiA, hiB, y1), c(hiA, loB, y1), color, [s.ux, 0, s.uz])
    this.quad(c(hiA, hiB, y0), c(loA, hiB, y0), c(loA, hiB, y1), c(hiA, hiB, y1), color, [s.vx, 0, s.vz])
    this.quad(c(loA, hiB, y0), c(loA, loB, y0), c(loA, loB, y1), c(loA, hiB, y1), color, [-s.ux, 0, -s.uz])
  }
  // quad on the interior face of a wall: plane at fixed b (facing -b or +b)
  wallQuad(a0, a1, y0, y1, b, facing, color) {
    const h = [this.site.vx * facing, 0, this.site.vz * facing]
    this.quad(this.pt(a0, b, y0), this.pt(a1, b, y0), this.pt(a1, b, y1), this.pt(a0, b, y1), color, h)
  }
  wedge(pa, pb, pc, color, hint) { this.tri(pa, pb, pc, color, hint) }
}

// trimesh box (world-space vertices) for collider-proxy-v1 (avoids box yaw ambiguity)
function triRamp(site, a0, a1, b0, b1, y0, y1) {
  // Sloped ground wedge (top quad rises from y0 at b0 to y1 at b1); same 8-vert / 12-tri topology as triBox.
  const P = (a, b, y) => [site.dx + site.ux * a + site.vx * b, y, site.dz + site.uz * a + site.vz * b]
  const yb = Math.min(y0, y1) - 0.4
  const v = [P(a0, b0, yb), P(a1, b0, yb), P(a1, b1, yb), P(a0, b1, yb), P(a0, b0, y0), P(a1, b0, y0), P(a1, b1, y1), P(a0, b1, y1)]
  const f = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]]
  return { type: 'trimesh', vertices: v.map((p) => [r4(p[0]), r4(p[1]), r4(p[2])]), indices: f }
}
function triBox(site, a0, a1, b0, b1, y0, y1) {
  const P = (a, b, y) => [site.dx + site.ux * a + site.vx * b, y, site.dz + site.uz * a + site.vz * b]
  const [x0, x1] = [Math.min(a0, a1), Math.max(a0, a1)], [z0, z1] = [Math.min(b0, b1), Math.max(b0, b1)]
  const v = [
    P(x0, z0, y0), P(x1, z0, y0), P(x1, z1, y0), P(x0, z1, y0),
    P(x0, z0, y1), P(x1, z0, y1), P(x1, z1, y1), P(x0, z1, y1),
  ]
  const f = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]]
  return { type: 'trimesh', vertices: v.map((p) => [r4(p[0]), r4(p[1]), r4(p[2])]), indices: f }
}


// ---------------------------------------------------------------------------
// W37 visual geometry: room shell + real door opening + roof + furniture + glow
// ---------------------------------------------------------------------------
const PALETTES = {
  hongmen: { wall: [0.82, 0.73, 0.58], wallIn: [0.88, 0.80, 0.66], roof: [0.24, 0.25, 0.27], column: [0.50, 0.13, 0.09], floor: [0.58, 0.53, 0.44], floorDark: [0.44, 0.40, 0.33], wood: [0.40, 0.26, 0.14], woodDark: [0.20, 0.13, 0.08], paper: [0.93, 0.89, 0.78], ink: [0.12, 0.11, 0.10], gold: [0.82, 0.63, 0.24], accent: [0.62, 0.26, 0.18] },
  hutian: { wall: [0.80, 0.78, 0.62], wallIn: [0.88, 0.85, 0.72], roof: [0.22, 0.26, 0.22], column: [0.29, 0.35, 0.20], floor: [0.50, 0.48, 0.40], floorDark: [0.40, 0.38, 0.31], wood: [0.38, 0.28, 0.15], woodDark: [0.18, 0.15, 0.09], paper: [0.92, 0.90, 0.80], ink: [0.10, 0.12, 0.10], gold: [0.78, 0.62, 0.30], accent: [0.36, 0.47, 0.25] },
  yunbu: { wall: [0.77, 0.79, 0.76], wallIn: [0.86, 0.87, 0.83], roof: [0.22, 0.27, 0.30], column: [0.20, 0.33, 0.38], floor: [0.52, 0.53, 0.51], floorDark: [0.41, 0.42, 0.41], wood: [0.38, 0.29, 0.18], woodDark: [0.17, 0.16, 0.13], paper: [0.93, 0.92, 0.85], ink: [0.10, 0.13, 0.15], gold: [0.80, 0.66, 0.30], accent: [0.30, 0.47, 0.52] },
  tianjie: { wall: [0.85, 0.71, 0.55], wallIn: [0.90, 0.80, 0.65], roof: [0.21, 0.20, 0.22], column: [0.52, 0.14, 0.10], floor: [0.52, 0.45, 0.35], floorDark: [0.40, 0.34, 0.26], wood: [0.42, 0.26, 0.14], woodDark: [0.21, 0.13, 0.08], paper: [0.94, 0.88, 0.74], ink: [0.14, 0.10, 0.09], gold: [0.88, 0.67, 0.27], accent: [0.66, 0.22, 0.14] },
  yuhuang: { wall: [0.87, 0.76, 0.50], wallIn: [0.93, 0.84, 0.62], roof: [0.79, 0.62, 0.23], column: [0.58, 0.13, 0.08], floor: [0.61, 0.55, 0.42], floorDark: [0.47, 0.41, 0.30], wood: [0.43, 0.25, 0.12], woodDark: [0.22, 0.12, 0.07], paper: [0.95, 0.88, 0.68], ink: [0.16, 0.10, 0.06], gold: [0.95, 0.79, 0.34], accent: [0.72, 0.16, 0.10] },
  tangmoya: { wall: [0.82, 0.82, 0.76], wallIn: [0.90, 0.89, 0.84], roof: [0.25, 0.25, 0.25], column: [0.22, 0.22, 0.22], floor: [0.48, 0.47, 0.43], floorDark: [0.38, 0.37, 0.34], wood: [0.34, 0.26, 0.17], woodDark: [0.16, 0.13, 0.10], paper: [0.94, 0.92, 0.86], ink: [0.10, 0.10, 0.10], gold: [0.70, 0.58, 0.30], accent: [0.30, 0.30, 0.31] },
}
const TONE = {
  wood: [0.42, 0.28, 0.15], stone: [0.45, 0.45, 0.42], gold: [0.78, 0.60, 0.22], red: [0.50, 0.13, 0.10], bronze: [0.36, 0.30, 0.20],
}

function buildVisual(entry, site, room) {
  const pal = PALETTES[entry.palette] || PALETTES.hongmen
  const body = new Geom(site), glow = new Geom(site)
  const W = room.widthM, D = room.depthM
  const { wallM, wallHeightM: H, doorWidthM: DW, doorHeightM: DH, ceilingM: CTH, roofRiseM: RISE, overhangM: OV } = room
  const fy = site.floorY
  const hw = W / 2, hd = D / 2
  const set = new Set(entry.furniture.map((f) => f.tone))

  // stone plinth under the whole floor slab (covers sloped/uneven ground below the floor)
  body.aBox(-hw - 0.05, hw + 0.05, -0.95, D + 0.05, fy - 1.15, fy - 0.006, pal.floorDark)
  // --- floor tiles (visual) ---
  const aEdges = [-hw, -hw * 0.5, 0, hw * 0.5, hw]
  const bEdges = [-0.9, 0.0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, D]
  for (let ai = 0; ai < aEdges.length - 1; ai++) for (let bi = 0; bi < bEdges.length - 1; bi++) {
    const cc = (ai + bi) % 2 === 0 ? pal.floor : [pal.floor[0] * 0.9, pal.floor[1] * 0.9, pal.floor[2] * 0.9]
    body.quad(site ? body.pt(aEdges[ai], bEdges[bi], fy + 0.006) : null, body.pt(aEdges[ai + 1], bEdges[bi], fy + 0.006), body.pt(aEdges[ai + 1], bEdges[bi + 1], fy + 0.006), body.pt(aEdges[ai], bEdges[bi + 1], fy + 0.006), cc, [0, 1, 0])
  }
  // step tops (visual) + slab edge at the apron front
  for (const st of site.steps) body.aBox(st.a0, st.a1, st.b0, st.b1, st.top - 0.18, st.top, pal.floorDark)
  if (site.steps.length) body.aBox(-hw, hw, site.edgeB - 0.03, site.edgeB + 0.03, fy - 0.2, fy - 0.02, pal.floorDark)
  body.aBox(-hw, hw, -0.9, -0.86, fy - 0.14, fy - 0.01, pal.floorDark)

  // --- walls (visual boxes; the collision counterpart leaves the door gap) ---
  body.aBox(-hw, -DW / 2, 0, wallM, fy, fy + H, pal.wall)                       // front-left
  body.aBox(DW / 2, hw, 0, wallM, fy, fy + H, pal.wall)                         // front-right
  body.aBox(-DW / 2, DW / 2, 0, wallM, fy + DH, fy + H, pal.wall)                // lintel above the door
  body.aBox(-hw, -hw + wallM, wallM, D, fy, fy + H, pal.wall)                    // left side wall
  body.aBox(hw - wallM, hw, wallM, D, fy, fy + H, pal.wall)                      // right side wall
  body.aBox(-hw, hw, D - wallM, D, fy, fy + H, pal.wall)                        // back wall
  // interior wall liners
  body.wallQuad(-hw + wallM + 0.01, hw - wallM - 0.01, fy + 0.01, fy + H - 0.02, D - wallM - 0.01, -1, pal.wallIn)
  body.quad(body.pt(-hw + wallM + 0.01, wallM, fy + 0.01), body.pt(-hw + wallM + 0.01, D - wallM, fy + 0.01), body.pt(-hw + wallM + 0.01, D - wallM, fy + H - 0.02), body.pt(-hw + wallM + 0.01, wallM, fy + H - 0.02), pal.wallIn, [site.ux, 0, site.uz])
  body.quad(body.pt(hw - wallM - 0.01, D - wallM, fy + 0.01), body.pt(hw - wallM - 0.01, wallM, fy + 0.01), body.pt(hw - wallM - 0.01, wallM, fy + H - 0.02), body.pt(hw - wallM - 0.01, D - wallM, fy + H - 0.02), pal.wallIn, [-site.ux, 0, -site.uz])
  body.quad(body.pt(-hw + wallM, wallM + 0.01, fy + 0.01), body.pt(-DW / 2, wallM + 0.01, fy + 0.01), body.pt(-DW / 2, wallM + 0.01, fy + H - 0.02), body.pt(-hw + wallM, wallM + 0.01, fy + H - 0.02), pal.wallIn, [site.vx, 0, site.vz])
  body.quad(body.pt(DW / 2, wallM + 0.01, fy + 0.01), body.pt(hw - wallM, wallM + 0.01, fy + 0.01), body.pt(hw - wallM, wallM + 0.01, fy + H - 0.02), body.pt(DW / 2, wallM + 0.01, fy + H - 0.02), pal.wallIn, [site.vx, 0, site.vz])

  // wainscot (baseboard band on interior walls)
  const wainColor = [pal.wood[0] * 1.25, pal.wood[1] * 1.25, pal.wood[2] * 1.25]
  body.wallQuad(-hw + wallM, hw - wallM, fy + 0.01, fy + 0.95, D - wallM - 0.02, -1, wainColor)
  body.quad(body.pt(-hw + wallM + 0.02, wallM, fy + 0.01), body.pt(-hw + wallM + 0.02, D - wallM, fy + 0.01), body.pt(-hw + wallM + 0.02, D - wallM, fy + 0.95), body.pt(-hw + wallM + 0.02, wallM, fy + 0.95), wainColor, [site.ux, 0, site.uz])
  body.quad(body.pt(hw - wallM - 0.02, D - wallM, fy + 0.01), body.pt(hw - wallM - 0.02, wallM, fy + 0.01), body.pt(hw - wallM - 0.02, wallM, fy + 0.95), body.pt(hw - wallM - 0.02, D - wallM, fy + 0.95), wainColor, [-site.ux, 0, -site.uz])

  // --- ceiling + beams ---
  body.aBox(-hw, hw, 0, D, fy + H, fy + H + CTH, pal.woodDark)
  body.quad(body.pt(-hw + wallM, wallM, fy + H - 0.005), body.pt(hw - wallM, wallM, fy + H - 0.005), body.pt(hw - wallM, D - wallM, fy + H - 0.005), body.pt(-hw + wallM, D - wallM, fy + H - 0.005), pal.woodDark, [0, -1, 0])
  for (const bb of [1.0, 2.8, 4.6]) body.aBox(-hw + wallM, hw - wallM, bb - 0.09, bb + 0.09, fy + H - 0.17, fy + H, pal.wood)

  // --- door frame, plaque, threshold (visual; opening stays physically clear) ---
  body.aBox(-DW / 2 - 0.2, -DW / 2, -0.06, wallM + 0.02, fy, fy + DH + 0.18, pal.column)
  body.aBox(DW / 2, DW / 2 + 0.2, -0.06, wallM + 0.02, fy, fy + DH + 0.18, pal.column)
  body.aBox(-DW / 2 - 0.2, DW / 2 + 0.2, -0.07, wallM + 0.02, fy + DH, fy + DH + 0.2, pal.column)
  body.aBox(-DW / 2 - 0.2, DW / 2 + 0.2, -0.09, -0.05, fy + DH + 0.2, fy + DH + 0.28, pal.gold)
  // plaque board + gold border + 4 glyph blocks (abstract; the label is in the UI/content)
  const py0 = fy + DH + 0.42, py1 = py0 + 0.5
  body.aBox(-0.82, 0.82, -0.13, -0.07, py0, py1, [0.10, 0.08, 0.06])
  body.aBox(-0.86, 0.86, -0.14, -0.08, py0 - 0.05, py0, pal.gold)
  body.aBox(-0.86, 0.86, -0.14, -0.08, py1, py1 + 0.05, pal.gold)
  body.aBox(-0.86, -0.80, -0.14, -0.08, py0, py1, pal.gold)
  body.aBox(0.80, 0.86, -0.14, -0.08, py0, py1, pal.gold)
  for (let gi = 0; gi < 4; gi++) body.quad(body.pt(-0.56 + gi * 0.34, -0.132, py0 + 0.12), body.pt(-0.34 + gi * 0.34, -0.132, py0 + 0.12), body.pt(-0.34 + gi * 0.34, -0.132, py0 + 0.38), body.pt(-0.56 + gi * 0.34, -0.132, py0 + 0.38), pal.gold, [0, 0, -1])
  // threshold sill (visual only; real floor collision sits at floorY)
  body.aBox(-DW / 2, DW / 2, -0.07, 0.3, fy, fy + 0.045, pal.floorDark)
  // two open door leaves (visual, folded flat against the inner wall)
  body.aBox(-DW / 2 - 0.03, -DW / 2 + 0.02, wallM + 0.03, wallM + 0.62, fy + 0.08, fy + DH - 0.04, pal.accent)
  body.aBox(DW / 2 - 0.02, DW / 2 + 0.03, wallM + 0.03, wallM + 0.62, fy + 0.08, fy + DH - 0.04, pal.accent)

  // --- roof: pitched double slope + gables + eave trim + ridge + ribs ---
  const eaveY = fy + H + CTH + 0.03, ridgeY = eaveY + RISE
  const eaveB = -OV, backEaveB = D + OV, ridgeB = hd, roofA = hw + 0.36
  body.quad(body.pt(-roofA, eaveB, eaveY), body.pt(roofA, eaveB, eaveY), body.pt(roofA, ridgeB, ridgeY), body.pt(-roofA, ridgeB, ridgeY), pal.roof, [0, 1, 0])
  body.quad(body.pt(-roofA, ridgeB, ridgeY), body.pt(roofA, ridgeB, ridgeY), body.pt(roofA, backEaveB, eaveY), body.pt(-roofA, backEaveB, eaveY), pal.roof, [0, 1, 0])
  // gables at a=+-hw (fill the triangular wall top)
  for (const sg of [-1, 1]) {
    const ax = sg * (hw + 0.01)
    body.tri(body.pt(ax, 0.02, eaveY - 0.03), body.pt(ax, ridgeB, ridgeY), body.pt(ax, D - 0.02, eaveY - 0.03), pal.wall, [sg * site.ux, 0, sg * site.uz])
  }
  // eave trims + ridge cap + end ornaments
  body.aBox(-roofA, roofA, eaveB - 0.04, eaveB + 0.1, eaveY - 0.1, eaveY + 0.04, pal.woodDark)
  body.aBox(-roofA, roofA, backEaveB - 0.1, backEaveB + 0.04, eaveY - 0.1, eaveY + 0.04, pal.woodDark)
  body.aBox(-roofA, roofA, ridgeB - 0.1, ridgeB + 0.1, ridgeY - 0.05, ridgeY + 0.15, pal.woodDark)
  for (const sg of [-1, 1]) body.aBox(sg * roofA - 0.06, sg * roofA + 0.06, ridgeB - 0.12, ridgeB + 0.12, ridgeY, ridgeY + 0.42, pal.gold)
  // 7 tile ribs per slope (slightly raised strips)
  for (let k = -3; k <= 3; k++) {
    const ac = k * 0.72
    const pitch = 0.07
    body.quad(body.pt(ac - pitch, eaveB + 0.05, eaveY + 0.035), body.pt(ac + pitch, eaveB + 0.05, eaveY + 0.035), body.pt(ac + pitch, ridgeB - 0.05, ridgeY + 0.035), body.pt(ac - pitch, ridgeB - 0.05, ridgeY + 0.035), pal.woodDark, [0, 1, 0])
    body.quad(body.pt(ac - pitch, ridgeB + 0.05, ridgeY + 0.035), body.pt(ac + pitch, ridgeB + 0.05, ridgeY + 0.035), body.pt(ac + pitch, backEaveB - 0.05, eaveY + 0.035), body.pt(ac - pitch, backEaveB - 0.05, eaveY + 0.035), pal.woodDark, [0, 1, 0])
  }

  // --- lanterns (emissive glow) ---
  const lamp = [1.0, 0.55, 0.22]
  for (const la of [-1.3, 1.3]) {
    glow.aBox(la - 0.12, la + 0.12, 0.78, 1.02, fy + 2.36, fy + 2.66, lamp)
    body.aBox(la - 0.015, la + 0.015, 0.89, 0.91, fy + 2.66, fy + H - 0.02, pal.woodDark)
  }
  for (const la of [-1.12, 1.12]) glow.aBox(la - 0.1, la + 0.1, -0.36, -0.16, fy + 2.16, fy + 2.42, lamp)

  // --- wall scrolls (interior decor) ---
  const scroll = (a0, a1, y0, y1, b, facing) => {
    body.wallQuad(a0, a1, y0, y1, b, facing, pal.paper)
    body.wallQuad(a0 + 0.08, a1 - 0.08, y0 + 0.35, y0 + 0.55, b + facing * 0.004, facing, pal.ink)
    body.wallQuad(a0 + 0.15, a1 - 0.25, y0 + 0.75, y0 + 0.82, b + facing * 0.004, facing, pal.ink)
    body.wallQuad(a0 + 0.15, a1 - 0.15, y0 + 0.95, y0 + 1.0, b + facing * 0.004, facing, pal.ink)
  }
  scroll(-0.5, 0.5, fy + 1.55, fy + 2.85, D - wallM - 0.025, -1)

  // --- furniture (visual; collision added separately) ---
  for (const f of entry.furniture) {
    const col = TONE[f.tone] || pal.wood
    const [a0, a1] = f.a, [b0, b1] = f.b, top = fy + f.h
    body.aBox(a0, a1, b0, b1, fy, top, col)
    if (['table', 'counter', 'desk', 'altar', 'bench', 'bed', 'stool', 'chest', 'shelf', 'stove', 'censer', 'statue', 'pillar'].includes(f.kind)) {
      body.aBox(a0 - 0.03, a1 + 0.03, b0 - 0.03, b1 + 0.03, top - 0.035, top + 0.02, [Math.min(1, col[0] * 1.25), Math.min(1, col[1] * 1.25), Math.min(1, col[2] * 1.25)])
    }
    const mid = [(a0 + a1) / 2, (b0 + b1) / 2]
    if (f.kind === 'counter' || f.kind === 'table') {
      // jars / teapot / cups on top
      body.aBox(mid[0] - 0.2, mid[0] - 0.04, mid[1] - 0.12, mid[1] + 0.06, top + 0.02, top + 0.22, pal.accent)
      body.aBox(mid[0] + 0.05, mid[0] + 0.2, mid[1] - 0.16, mid[1] - 0.04, top + 0.02, top + 0.14, pal.paper)
      body.aBox(mid[0] + 0.02, mid[0] + 0.12, mid[1] + 0.08, mid[1] + 0.2, top + 0.02, top + 0.1, pal.paper)
    } else if (f.kind === 'altar') {
      for (const ca of [-0.8, 0.8]) body.aBox(mid[0] + ca - 0.05, mid[0] + ca + 0.05, mid[1] - 0.1, mid[1] + 0.1, top + 0.02, top + 0.45, pal.gold)
      body.aBox(mid[0] - 0.25, mid[0] + 0.25, mid[1] - 0.16, mid[1] + 0.16, top + 0.02, top + 0.2, pal.gold)
    } else if (f.kind === 'bed') {
      body.aBox(a0 + 0.08, a1 - 0.08, b0 + 0.08, b1 - 0.05, top + 0.02, top + 0.14, pal.accent)
      body.aBox(a0 + 0.12, a0 + 0.6, b0 + 0.1, b0 + 0.45, top + 0.14, top + 0.28, pal.paper)
    } else if (f.kind === 'desk') {
      body.aBox(mid[0] - 0.3, mid[0] + 0.3, mid[1] - 0.25, mid[1] + 0.25, top + 0.02, top + 0.035, pal.paper)
      body.aBox(mid[0] + 0.25, mid[0] + 0.36, mid[1] - 0.06, mid[1] + 0.06, top + 0.02, top + 0.16, pal.ink)
    } else if (f.kind === 'shelf') {
      // jars on the middle shelf band
      for (let k = 0; k < 4; k++) {
        const ac = a0 + 0.25 + k * ((a1 - a0 - 0.5) / 3)
        body.aBox(ac - 0.1, ac + 0.1, b0 + 0.05, b0 + 0.26, fy + 1.15, fy + 1.45, k % 2 ? pal.accent : pal.paper)
      }
    } else if (f.kind === 'stove') {
      body.aBox(mid[0] - 0.15, mid[0] + 0.15, mid[1] - 0.12, mid[1] + 0.12, top + 0.02, top + 0.24, pal.ink)
    } else if (f.kind === 'pillar') {
      body.aBox(a0 - 0.04, a1 + 0.04, b0 - 0.04, b1 + 0.04, top, top + 0.12, pal.gold)
    } else if (f.kind === 'statue') {
      body.aBox(a0 + 0.05, a1 - 0.05, b0 + 0.05, b1 - 0.1, top + 0.02, top + 0.42, pal.gold)
      body.aBox(mid[0] - 0.16, mid[0] + 0.16, mid[1] - 0.12, mid[1] + 0.1, top + 0.42, top + 0.62, pal.gold)
    }
  }

  // --- theme garnish (banners / curtain) ---
  if (entry.theme === 'shrine') {
    for (const sa of [-1, 1]) {
      body.quad(site ? body.pt(sa * 1.1 - 0.16, wallM + 0.05, fy + 1.1) : null, body.pt(sa * 1.1 + 0.16, wallM + 0.05, fy + 1.1), body.pt(sa * 1.1 + 0.16, wallM + 0.05, fy + 2.9), body.pt(sa * 1.1 - 0.16, wallM + 0.05, fy + 2.9), pal.accent, [site.vx, 0, site.vz])
      body.quad(body.pt(sa * 1.1 - 0.04, wallM + 0.06, fy + 1.3), body.pt(sa * 1.1 + 0.04, wallM + 0.06, fy + 1.3), body.pt(sa * 1.1 + 0.04, wallM + 0.06, fy + 2.7), body.pt(sa * 1.1 - 0.04, wallM + 0.06, fy + 2.7), pal.gold, [site.vx, 0, site.vz])
    }
  } else if (entry.theme === 'inn') {
    for (const sa of [-1, 1]) body.wallQuad(sa * 0.9 - 0.22, sa * 0.9 + 0.22, fy + 1.7, fy + 2.6, D - wallM - 0.03, -1, sa < 0 ? pal.accent : pal.gold)
  } else if (entry.theme === 'study') {
    for (let k = 0; k < 3; k++) body.wallQuad(-1.3 + k * 0.9, -0.8 + k * 0.9, fy + 1.5, fy + 2.5, D - wallM - 0.03, -1, pal.paper)
  } else if (entry.theme === 'teahouse') {
    body.wallQuad(-0.9, 0.9, fy + 1.55, fy + 2.2, D - wallM - 0.03, -1, pal.paper)
    body.wallQuad(-0.7, 0.6, fy + 1.72, fy + 1.78, D - wallM - 0.02, -1, pal.ink)
  }

  return { body, glow }
}

// --- GLB writer -------------------------------------------------------------
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
function addPrim(doc, buffer, geom, name, mat, extra) {
  if (!geom.I.length) return null
  const posAcc = doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array(geom.P))
  const norAcc = doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array(geom.N))
  const colAcc = doc.createAccessor().setType('VEC4').setBuffer(buffer).setArray(new Float32Array(geom.C))
  const idxAcc = doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint32Array(geom.I))
  const prim = doc.createPrimitive().setAttribute('POSITION', posAcc).setAttribute('NORMAL', norAcc).setAttribute('COLOR_0', colAcc).setIndices(idxAcc).setMaterial(mat)
  doc.createMesh(name).addPrimitive(prim)
  return prim
}
async function writeVisualGlb(entry, geoms, outPath) {
  const d = new Document()
  const buf = d.createBuffer()
  const mat = d.createMaterial('W37_' + entry.id + '_body').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.88).setDoubleSided(true)
  const matGlow = d.createMaterial('W37_' + entry.id + '_glow').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.6).setEmissiveFactor([0.95, 0.45, 0.12]).setDoubleSided(false)
  const scene = d.createScene('W37_' + entry.id)
  addPrim(d, buf, geoms.body, 'W37_' + entry.id + '_body', mat, {})
  if (geoms.glow.I.length) addPrim(d, buf, geoms.glow, 'W37_' + entry.id + '_glow', matGlow, {})
  const node = d.createNode('W37_' + entry.id + '_root')
  for (const m of d.getRoot().listMeshes()) node.addChild(d.createNode(m.getName() + '_n').setMesh(m))
  scene.addChild(node)
  const bin = await io.writeBinary(d)
  writeFileSync(outPath, bin)
  const rb = await io.read(outPath)
  let tris = 0, verts = 0
  for (const m of rb.getRoot().listMeshes()) for (const p of m.listPrimitives()) { tris += p.getIndices().getCount() / 3; verts += p.getAttribute('POSITION').getCount() }
  return { bytes: bin.length, triangles: tris, vertices: verts, prims: rb.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0) }
}

// --- simple low-poly interior massing for HLOD --------------------------------
function buildHlodGeom(entry, site, room) {
  const g = new Geom(site)
  const fy = site.floorY, H = room.wallHeightM, hw = room.widthM / 2, D = room.depthM
  g.aBox(-hw, hw, -0.9, D, fy - 0.3, fy + H + 0.2, [0.52, 0.44, 0.32])
  // roof prism (two front/back slopes) as a low-poly quad pair
  g.quad(g.pt(-hw - 0.3, -0.4, fy + H + 0.2), g.pt(hw + 0.3, -0.4, fy + H + 0.2), g.pt(hw + 0.3, D / 2, fy + H + 1.5), g.pt(-hw - 0.3, D / 2, fy + H + 1.5), [0.30, 0.31, 0.33], [0, 1, 0])
  g.quad(g.pt(-hw - 0.3, D / 2, fy + H + 1.5), g.pt(hw + 0.3, D / 2, fy + H + 1.5), g.pt(hw + 0.3, D + 0.4, fy + H + 0.2), g.pt(-hw - 0.3, D + 0.4, fy + H + 0.2), [0.30, 0.31, 0.33], [0, 1, 0])
  return g
}


// ---------------------------------------------------------------------------
// W37 gameplay content: 6 interiors x 3 free interactions + 1 quest ("五内景·山门访帖")
// ---------------------------------------------------------------------------
const EXTRA_CODEX = {
  'codex.w37.tea': ['泰山女儿茶', '泰山女儿茶，采自山麓茶园。茶汤清黄，入口微涩，回甘里带着一点松烟香；一壶下去，红门街市的喧闹便远了。'],
  'codex.w37.hutian_tea': ['壶天松萝', '壶天阁的松萝茶，以山泉烹之。茶烟里有松针的清苦，也有泉水的甘冽。'],
  'codex.w37.hutian_spring': ['壶天泉', '竹筒把崖壁上的泉水引进茶寮。泉声细而长，与松涛一起落在茶盏里。'],
  'codex.w37.yunbu_spring': ['云步山泉', '云步桥下的山泉，雨后最盛。取一瓢烹茶，水声就从窗缝里进了屋。'],
  'codex.w37.yunbu_view': ['临瀑窗', '云步茶亭的临瀑窗，正对云步桥的飞瀑。水雾漫上来，窗纸都是潮的。'],
  'codex.w37.tianjie_rest': ['天街宿帖', '天街客舍的宿帖：山高风大，且住为佳。留名的人里，有赶路的，也有看云的。'],
  'codex.w37.tianjie_lantern': ['天街风灯', '天街风大，檐下的风灯却亮了一夜。灯罩上落着一层薄霜。'],
  'codex.w37.yuhuang_altar': ['玉皇殿香案', '玉皇殿香案，供三炷清香。殿外是泰山极顶的风，殿内是长明灯的火。'],
  'codex.w37.yuhuang_lamp': ['长明灯', '玉皇殿的长明灯，灯花爆了一声，照亮金身的半张脸。'],
  'codex.w37.tangmoya_rub': ['《纪泰山铭》拓片', '唐摩崖《纪泰山铭》的拓片，字口清晰，墨色匀净；纸角还带着一点潮气。'],
  'codex.w37.tangmoya_stack': ['碑帖架', '拓经书坊的碑帖架上，立着历代题刻的拓本。翻一页，便是千年的风。'],
  'codex.w37.quest': ['五内景 · 山门访帖', '红门茶肆揭帖，壶天茶寮、云步茶亭、天街客舍逐一记行程，回玉皇殿交帖。五处内景走过，泰山的门便都推开了。'],
}
const EXTRA_ITEMS = {
  'item.w37.tea_hongmen': ['红门女儿茶', '红门茶肆的一瓮泰山女儿茶。'],
  'item.w37.tea_hutian': ['壶天松萝', '壶天茶寮的松萝茶包。'],
  'item.w37.tea_yunbu': ['云步山泉', '云步茶亭的一盏山泉茶。'],
  'item.w37.inn_note': ['天街宿帖', '留了名的一纸天街宿帖。'],
  'item.w37.yuhuang_fu': ['玉皇殿平安符', '玉皇殿香案前求的一枚平安符。'],
  'item.w37.rubbing': ['唐摩崖拓片', '拓经书坊里亲手拓下的一张《纪泰山铭》残片。'],
  'item.w37.visit_rubbing': ['五内景访帖拓本', '五内景行程记满，玉皇殿前盖了印。'],
}

function buildContent() {
  const items = [], codex = [], interactions = [], quests = []
  const codexSeen = new Set()
  const addCodex = (id, name, description, category) => { if (codexSeen.has(id)) return; codexSeen.add(id); codex.push({ id, name, description, category, designLevel: true }) }
  const addItem = (id) => { if (items.some((x) => x.id === id)) return; const [name, description] = EXTRA_ITEMS[id] || [id, id]; items.push({ id, name, description, category: 'w37-interior', designLevel: true }) }
  const visitIds = []
  const byKey = {}
  for (const entry of design.interiors) {
    const key = entry.id.split('-')[1]
    byKey[key] = entry
    addCodex('codex.w37.' + key, entry.content.codex.name, entry.content.codex.description, 'w37-interior')
    for (const it of entry.content.interact) {
      const iid = 'int.w37.' + key + '.' + it.key
      if (!('' + it.key).includes('visit')) { /* noop */ }
      const conds = [{ type: 'flag', id: 'w37.inside.' + entry.id }]
      const effects = []
      if (it.codex) { effects.push({ type: 'unlockCodex', id: it.codex }); if (it.codex !== 'codex.w37.' + key) { const ex = EXTRA_CODEX[it.codex]; if (ex) addCodex(it.codex, ex[0], ex[1], 'w37-interior') } }
      if (it.item) { effects.push({ type: 'giveItem', id: it.item, count: 1 }); addItem(it.item) }
      interactions.push({
        id: iid, kind: it.kind, label: it.label, prompt: it.prompt,
        s: entry.hostS, radiusM: 4.0, once: true,
        conditions: conds, effects, disabledHint: '先穿过门洞，走进「' + entry.name + '」内景。',
        percept: 'do', perceptKind: '内景互动', designLevel: true,
      })
    }
  }
  // visit interactions (5 interiors: hongmen / hutian / yunbu / tianjie / yuhuang)
  const questEntries = design.interiors.filter((e) => e.content.quest)
  for (const entry of questEntries) {
    const key = entry.id.split('-')[1]
    const iid = 'int.w37.' + key + '.visit'
    visitIds.push(iid)
    interactions.push({
      id: iid, kind: 'inspect', label: '山门访帖 · ' + entry.name + ' 行程', prompt: '在访帖上记一笔',
      s: entry.hostS, radiusM: 4.0, once: true,
      conditions: [{ type: 'flag', id: 'w37.inside.' + entry.id }, { type: 'quest', questId: 'w37.side.inners', status: 'active', stage: 1 }],
      disabledHint: '先在红门茶肆揭下「山门访帖」，再来逐处记行程。',
      percept: 'do', perceptKind: '支线互动', designLevel: true,
    })
  }
  // take (hongmen) + turnin (yuhuang)
  const hongmen = byKey['hongmen'], yuhuang = byKey['yuhuang']
  interactions.push({ id: 'int.w37.quest.take', kind: 'inspect', label: '红门茶肆 · 案上的山门访帖', prompt: '揭下「山门访帖」', s: hongmen.hostS, radiusM: 4.0, once: true, conditions: [{ type: 'flag', id: 'w37.inside.' + hongmen.id }, { type: 'quest', questId: 'w37.side.inners', status: 'notStarted' }], disabledHint: '先走进红门茶肆，案上有一封访帖。', effects: [{ type: 'startQuest', questId: 'w37.side.inners' }], percept: 'do', perceptKind: '支线接取', designLevel: true })
  interactions.push({ id: 'int.w37.quest.turnin', kind: 'inspect', label: '玉皇殿 · 交回山门访帖', prompt: '交回访帖', s: yuhuang.hostS, radiusM: 4.0, once: true, conditions: [{ type: 'flag', id: 'w37.inside.' + yuhuang.id }, { type: 'quest', questId: 'w37.side.inners', status: 'active', stage: 2 }], disabledHint: '先把五处内景的行程都记全，再回玉皇殿交帖。', percept: 'do', perceptKind: '支线交付', designLevel: true })

  const visitObjs = [
    { entry: hongmen, key: 'hongmen' }, { entry: byKey['hutian'], key: 'hutian' }, { entry: byKey['yunbu'], key: 'yunbu' }, { entry: byKey['tianjie'], key: 'tianjie' }, { entry: yuhuang, key: 'yuhuang' },
  ].map((v) => ({ id: 'o.w37.inners.' + v.key, kind: 'interact', target: 'int.w37.' + v.key + '.visit', description: '走进「' + v.entry.name + '」，在访帖上记一笔行程' }))
  quests.push({
    id: 'w37.side.inners', title: '五内景 · 山门访帖', chapter: '支线 · 五内景（设计级）',
    description: '红门茶肆揭下访帖，过壶天茶寮、云步茶亭、天街客舍，逐处记下行程，再到玉皇殿交帖。五处内景都在门洞之后，走着进去，再走出来。',
    onStart: [{ type: 'setFlag', id: 'w37.side.inners.accepted' }],
    stages: [
      { id: 'stage.w37.inners.take', title: '揭下「山门访帖」', objectives: [{ id: 'o.w37.inners.take', kind: 'interact', target: 'int.w37.quest.take', description: '在红门茶肆案上揭下「山门访帖」' }] },
      { id: 'stage.w37.inners.visit', title: '五内景 · 逐处记行程', objectives: visitObjs },
      { id: 'stage.w37.inners.turnin', title: '回玉皇殿交帖', objectives: [{ id: 'o.w37.inners.turnin', kind: 'interact', target: 'int.w37.quest.turnin', description: '回到玉皇殿，交回山门访帖' }] },
    ],
    onComplete: [{ type: 'giveItem', id: 'item.w37.visit_rubbing', count: 1 }, { type: 'unlockCodex', id: 'codex.w37.quest' }, { type: 'setFlag', id: 'w37.side.inners.done' }, { type: 'addCounter', id: 'w37.side.completions', count: 1 }],
    designLevel: true,
  })
  addCodex('codex.w37.quest', EXTRA_CODEX['codex.w37.quest'][0], EXTRA_CODEX['codex.w37.quest'][1], 'w37-side-quest')
  addItem('item.w37.visit_rubbing')
  const content = { $comment: 'W37 content-interiors — 6 interior cells, 15 free interactions + 5 visit + take/turnin + 1 quest + 18 codex + 7 items. DESIGN-LEVEL copy/anchors.', items, codex, quests, interactions }
  return { content, byKey, visitIds }
}

const contentBuild = buildContent()
const contentDoc = contentBuild.content
const validateMod = await import('../src/gameplay/validate.ts')
const contentErrors = validateMod.validateGameplayContent(contentDoc)
if (contentErrors.length) { console.error('W37 content validation failed:\n' + contentErrors.slice(0, 40).join('\n')); process.exitCode = 1; throw new Error('w37 content invalid: ' + contentErrors.length) }
const contentRel = 'world-src/gameplay/w37-interiors.content.json'
const designRel = 'world-src/interiors/w37-interiors.design.json'
fs.writeFileSync(join(ROOT, contentRel), JSON.stringify(contentDoc, null, 2) + '\n')
const contentMeta = { path: contentRel, sha256: sha256Full(readFileSync(join(ROOT, contentRel))), bytes: readFileSync(join(ROOT, contentRel)).length }
const designMeta = { path: designRel, sha256: sha256Full(readFileSync(join(ROOT, designRel))), bytes: readFileSync(join(ROOT, designRel)).length }
const contentHashOf = (obj) => sha256Full(JSON.stringify(obj))
console.log('[w37] content: interactions', contentDoc.interactions.length, 'quests', contentDoc.quests.length, 'codex', contentDoc.codex.length, 'items', contentDoc.items.length, 'validate errors', contentErrors.length)


// ---------------------------------------------------------------------------
// collision document, anchors, nav, audio, gameplay docs
// ---------------------------------------------------------------------------
function buildCollision(entry, site, room) {
  const fy = site.floorY, H = room.wallHeightM, hw = room.widthM / 2, D = room.depthM, wallM = room.wallM
  const DW = room.doorWidthM, DH = room.doorHeightM, CTH = room.ceilingM
  const proxies = []
  let seq = 0
  const sourceRef = { sourceId: 'w37-interior-design', confidence: 'designed', license: 'project-original', pointer: designRel + '#/interiors/' + entry.id }
  const add = (name, semantic, a0, a1, b0, b1, y0, y1, notes) => {
    const shape = triBox(site, a0, a1, b0, b1, y0, y1)
    proxies.push({
      id: 'w37:' + entry.id + ':' + name,
      kind: 'w37-interior-' + (semantic === 'ground' ? 'ground' : 'solid'),
      semantic, layer: semantic === 'ground' ? 1 : 2, mask: 3840, shape,
      sourceRef, notes,
    })
  }
  // ground: one slab from apron front (-0.9) through the room (b=5.6) at floorY
  add('ground:floor', 'ground', -hw, hw, -0.9, D, fy - 1.15, fy, 'W37 interior floor slab (top = floorY); includes the 0.9 m front apron; 1.15 m deep plinth for sloped ground')
  for (let k = 0; k < site.steps.length; k++) {
    const st = site.steps[k]
    if (entry.rampStep && k === 0) {
      // W49 P1b (2026-12-22): hongmen sits on a 239.67 m union room ground after the W49 site-first moves, so its
      // 240.45 floor / 240.30 step box makes the character step-up land on the floor's front edge with a tilted
      // normal (0.56 < maxSlopeCosine 0.6428) and it gets stuck at b=-1.17. Replace the step box with a ~18° ramp
      // from step-top (240.30) up to floorY (240.45) over b -1.5..-0.9: no step-up needed, walk it like a slope.
      proxies.push({ id: 'w37:' + entry.id + ':ground:step:0', kind: 'w37-interior-ground', semantic: 'ground', layer: 1, mask: 3840, shape: triRamp(site, st.a0, st.a1, st.b0, st.b1, st.top, fy), sourceRef, notes: 'W37 threshold ramp (sloped ground, replaces the step box for hongmen): top rises from ' + st.top + ' at b=' + st.b0 + ' to floorY ' + fy + ' at b=' + st.b1 })
    } else {
      add('ground:step:' + k, 'ground', st.a0, st.a1, st.b0, st.b1, st.top - 0.4, st.top, 'W37 outside step ' + k + ' (top ' + st.top + ')')
    }
  }
  // walls — the front wall is split into two leaves + a lintel above the door; the 1.4 x 2.3 m doorway is physically OPEN
  add('solid:wall:front-left', 'solid', -hw, -DW / 2, 0, wallM, fy, fy + H, 'front wall left of the door opening')
  add('solid:wall:front-right', 'solid', DW / 2, hw, 0, wallM, fy, fy + H, 'front wall right of the door opening')
  add('solid:wall:lintel', 'solid', -DW / 2, DW / 2, 0, wallM, fy + DH, fy + H, 'lintel above the 2.3 m door opening')
  add('solid:wall:left', 'solid', -hw, -hw + wallM, wallM, D, fy, fy + H, 'left side wall')
  add('solid:wall:right', 'solid', hw - wallM, hw, wallM, D, fy, fy + H, 'right side wall')
  add('solid:wall:back', 'solid', -hw, hw, D - wallM, D, fy, fy + H, 'back wall')
  add('solid:ceiling', 'solid', -hw, hw, 0, D, fy + H, fy + H + CTH, 'ceiling slab (stops jumping out of the room)')
  // furniture solids (same boxes as the design / visual)
  for (const f of entry.furniture) add('solid:furniture:' + f.id, 'solid', f.a[0], f.a[1], f.b[0], f.b[1], fy, fy + f.h, 'furniture solid: ' + (f.label || f.id) + ' (' + f.kind + ')')
  const semanticCounts = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  let groundTriangles = 0
  for (const p of proxies) { semanticCounts[p.semantic] = (semanticCounts[p.semantic] || 0) + 1; if (p.semantic === 'ground') groundTriangles += p.shape.indices.length }
  return { proxies, semanticCounts, groundTriangles }
}

function computeAnchors(entry, site, room) {
  const fy = site.floorY
  const P = (a, b, y) => [r3(site.dx + site.ux * a + site.vx * b), r3(y), r3(site.dz + site.uz * a + site.vz * b)]
  const yaw = Math.atan2(site.vx, site.vz) // facing from the route into the door
  const door = { id: 'anchor:' + entry.id + ':door', cellId: entry.id, role: 'door', position: P(0, -0.02, fy), yawRad: r3(yaw) }
  const entryA = { id: 'anchor:' + entry.id + ':entry', cellId: entry.id, role: 'entry', position: P(0, 1.35, fy), yawRad: r3(yaw) }
  const exitA = { id: 'anchor:' + entry.id + ':exit', cellId: entry.id, role: 'exit', position: P(0, -0.55, fy), yawRad: r3(yaw + Math.PI) }
  const center = { id: 'anchor:' + entry.id + ':center', cellId: entry.id, role: 'center', position: P(0, room.depthM / 2, fy + 1.6), yawRad: r3(yaw) }
  const lookAt = P(0, room.depthM / 2, fy + 1.5)
  return { door, entry: entryA, exit: exitA, center, lookAt, list: [door, entryA, exitA, center] }
}

function buildPortal(entry, site, room, anchors) {
  const fy = site.floorY
  return {
    id: 'w37:portal:' + entry.id, portalId: 'w37-portal-' + entry.id.split('-')[1], kind: 'interior-door', cellId: entry.id,
    name: entry.doorLabel, center: anchors.center.position.slice(), yawRad: anchors.door.yawRad,
    clearWidthM: room.doorWidthM, clearHeightM: room.doorHeightM, passable: true,
    anchors,
    host: { routeId: 'full', s: r3(site.sHost), chunkId: chunkOfS(site.sHost).id, stationId: entry.stationId },
    sourceRef: { sourceId: 'w37-interior-design', confidence: 'designed', license: 'project-original', pointer: designRel + '#/interiors/' + entry.id },
  }
}

function buildNav(entry, site, room, cellS) {
  const fy = site.floorY, midS = (cellS[0] + cellS[1]) / 2
  const aVals = [-1.2, 0, 1.2], bVals = [0.9, 1.9, 2.9, 3.9, 4.9]
  const nodes = []
  for (let bi = 0; bi < bVals.length; bi++) for (let ai = 0; ai < aVals.length; ai++) {
    const id = bi * aVals.length + ai
    nodes.push({ id, x: r3(site.dx + site.ux * aVals[ai] + site.vx * bVals[bi]), y: r3(fy), z: r3(site.dz + site.uz * aVals[ai] + site.vz * bVals[bi]), s: r3(midS), lane: ai })
  }
  const edges = []
  const addEdge = (from, to, cost, kind) => edges.push([Math.min(from, to), Math.max(from, to), r3(cost), kind])
  for (let bi = 0; bi < bVals.length; bi++) for (let ai = 0; ai < aVals.length; ai++) {
    const id = bi * aVals.length + ai
    if (ai + 1 < aVals.length) addEdge(id, id + 1, aVals[ai + 1] - aVals[ai], 'lateral')
    if (bi + 1 < bVals.length) addEdge(id, id + aVals.length, bVals[bi + 1] - bVals[bi], 'along')
  }
  return { schemaVersion: 'nav-cell-v1', routeId: 'full', cellId: entry.id, s: cellS, nodes, edges, firstNodeId: 0, lastNodeId: nodes.length - 1, lanes: aVals, generator: 'scripts/build-w37-interiors.mjs (W37 task-154)', note: 'W37 interior room walk-grid (5 x 3 nodes, along/lateral edges only); not part of route.navigation manifolds.' }
}

function buildAudioDoc(entry, site, room, cellS) {
  const midS = (cellS[0] + cellS[1]) / 2
  const sec = musicSectionFor('full', midS)
  const track = musicManifest.tracks.find((t) => t.id === sec.id)
  if (!track) throw new Error('no music track for ' + sec.id)
  const music = {
    sectionId: sec.id, chapter: sec.chapter, title: sec.title, titleEn: sec.titleEn, mood: sec.mood,
    fromS: sec.fromS, toS: sec.toS, bpm: sec.bpm, key: sec.key, loopSec: sec.loopSec, palette: sec.palette,
    crossfadeMs: musicScore.MUSIC_CROSSFADE_MS, crossesBoundary: false, boundariesInCell: [],
    track: { schemaVersion: 'audio-music-1', url: '../' + track.file, bytes: track.bytes, sha256: track.sha256, id: track.id, title: track.title, loopSec: track.loopSec, bpm: track.bpm, key: track.key },
  }
  const ctx = { routeId: 'full', s: midS, hour: 10, wind: 0.35, weather: 'clear', season: 'spring' }
  const mix = computeSoundscape(ctx)
  const ambience = {
    context: ctx, mix: mix.layers, active: mix.active, summary: mix.summary,
    layers: SOUNDSCAPE_LAYER_IDS.map((id) => { const l = ambManifest.layers.find((x) => x.id === id); return { schemaVersion: 'audio-ambience-1', url: '../' + l.file, bytes: l.bytes, sha256: l.sha256, id, title: l.title, loopSec: l.loopSec, gain: r3(mix.layers[id] ?? 0) } }),
  }
  const doc = {
    schemaVersion: 'cell-audio-v1', cellId: entry.id, routeId: 'full', s: cellS, title: entry.title,
    generatedAt: nowIso(), generator: 'scripts/build-w37-interiors.mjs (W37 task-154)', designLevel: true,
    note: 'W37 interior audio plan: music movement from src/audio/musicScore.ts at the host-s arc position + deterministic ambience mix from src/audio/soundscape.ts + the W37 interior soundscape cue. All mp3 refs carry real url/bytes/sha256 from public/audio manifests. W37 adds an interiorAudio cue block (design-level); runtime couples the interior state to the existing AudioExperience/AudioDirector cues.',
    music, ambience,
    guide: { stations: [], pois: [], poems: [], autoGuide: null },
    interiorAudio: { id: 'w37.audio.' + entry.id.split('-')[1], name: entry.doorLabel, summary: entry.audio.ambienceSummary, listening: entry.content.hear.text, interior: true },
    summary: { guideStations: 0, guidePois: 0, poems: 0, activeAmbience: ambience.active.length, musicSection: sec.id, interiorAudio: 1 },
  }
  return doc
}

function buildGameplayDoc(entry, site, room, cellS) {
  const key = entry.id.split('-')[1]
  const midS = (cellS[0] + cellS[1]) / 2
  const nodes = []
  const add = (id, category, kind, label, source, extra = {}) => nodes.push({ id, s: r3(midS), category, kind, label, source, evidence: 'design', designLevel: true, ...extra })
  add('w37:' + entry.id + ':see:door', 'see', 'interior:门楼', entry.name + ' · 门楼与匾额', designRel)
  add('w37:' + entry.id + ':see:room', 'see', 'interior:内景', entry.name + ' · 内景', designRel)
  add('w37:' + entry.id + ':hear:mood', 'hear', 'interior:声景', entry.content.hear.label, designRel, { note: entry.content.hear.text })
  const localInteractionIds = []
  for (const it of entry.content.interact) {
    const iid = 'int.w37.' + key + '.' + it.key
    localInteractionIds.push(iid)
    add('w37:' + entry.id + ':' + (it.kind === 'use' ? 'do' : 'see') + ':' + it.key, it.kind === 'use' ? 'do' : 'see', 'interior:interaction:' + it.kind, it.label, contentRel, { contentRef: { file: contentRel, collection: 'interactions', id: iid } })
  }
  if (entry.content.quest) {
    const vid = 'int.w37.' + key + '.visit'
    localInteractionIds.push(vid)
    add('w37:' + entry.id + ':do:visit', 'do', 'interior:interaction:inspect', '山门访帖 · ' + entry.name + ' 行程', contentRel, { contentRef: { file: contentRel, collection: 'interactions', id: vid } })
  }
  if (key === 'hongmen') { localInteractionIds.push('int.w37.quest.take'); add('w37:' + entry.id + ':do:quest-take', 'do', 'interior:interaction:inspect', '红门茶肆 · 案上的山门访帖', contentRel, { contentRef: { file: contentRel, collection: 'interactions', id: 'int.w37.quest.take' } }) }
  if (key === 'yuhuang') { localInteractionIds.push('int.w37.quest.turnin'); add('w37:' + entry.id + ':do:quest-turnin', 'do', 'interior:interaction:inspect', '玉皇殿 · 交回山门访帖', contentRel, { contentRef: { file: contentRel, collection: 'interactions', id: 'int.w37.quest.turnin' } }) }
  add('w37:' + entry.id + ':keep:codex', 'keep', 'interior:图鉴', entry.content.codex.name, contentRel, { contentRef: { file: contentRel, collection: 'codex', id: 'codex.w37.' + key } })

  const byCategory = { see: 0, hear: 0, do: 0, keep: 0 }
  for (const n of nodes) byCategory[n.category]++
  // questStages: stages whose objectives target a local interaction
  const quest = contentDoc.quests.find((q) => q.id === 'w37.side.inners')
  const questStages = []
  for (const st of quest.stages) {
    const matched = []
    for (const o of st.objectives) if (localInteractionIds.includes(o.target)) matched.push(o)
    if (!matched.length) continue
    questStages.push({ questId: quest.id, questTitle: quest.title, chapter: quest.chapter, stageId: st.id, stageTitle: st.title, objectiveIds: matched.map((o) => o.id), matchedTargets: matched.map((o) => o.target), source: contentRel, questSource: contentRel })
  }
  const doc = {
    schemaVersion: 'cell-gameplay-v1', cellId: entry.id, routeId: 'full', s: cellS, title: entry.title,
    generatedAt: nowIso(), generator: 'scripts/build-w37-interiors.mjs (W37 task-154)', designLevel: true,
    note: 'W37 interior cell gameplay index: see/hear/do/keep nodes are references into w37-interiors.content.json (interactions/codex) + the W37 design file; all anchors are design-level on the host full arc-s.',
    indexSources: [designMeta],
    summary: { nodes: nodes.length, byCategory, byKind: {}, questStages: questStages.length, contentRefNodes: nodes.filter((n) => n.contentRef).length, contentSources: 2 },
    nodes, questStages,
    contentSources: [designMeta, contentMeta],
  }
  return doc
}

// ---------------------------------------------------------------------------
// main build
// ---------------------------------------------------------------------------
const hlodDocFor = (entry, site, room) => buildHlodGeom(entry, site, room)
const byCell = {}
const buildReport = { schemaVersion: 'w37-interiors-build-1', generatedAt: nowIso(), generator: 'scripts/build-w37-interiors.mjs (W37 task-154 content-interiors)', design: designMeta, content: contentMeta, interiors: {}, totals: { interiors: 0, visualBytes: 0, triangles: 0, collisionBytes: 0, collisionProxies: 0, gameplayNodes: 0, hlodTriangles: 0, hlodBytes: 0, navNodes: 0 } }
const w37Points = []

for (const entry of design.interiors) {
  const id = entry.id, key = id.split('-')[1]
  const room = { ...design.defaults.room, ...(entry.room || {}) }
  const site = solveSite(entry)
  const cellS = [r3(site.sHost), r3(site.sHost) + 2]
  const visuals = buildVisual(entry, site, room)
  if (site.apronHits > 0) console.warn('[w37] WARN apron overlaps union solids:', id, site.apronHits)
  const glbPath = join(INT_DIR, id + '.visual.glb')
  const vmeta = await writeVisualGlb(entry, visuals, glbPath)
  const vbuf = readFileSync(glbPath)

  const col = buildCollision(entry, site, room)
  const anchors = computeAnchors(entry, site, room)
  const portal = buildPortal(entry, site, room, anchors)
  const colDoc = {
    schemaVersion: 'collider-proxy-v1', cellId: id, routeId: 'full', s: cellS, units: 'm', overlapM: OVERLAP_M,
    generator: 'scripts/build-w37-interiors.mjs (W37 task-154 content-interiors)',
    notes: ['W37 interior cell ' + id + ': ground slab + step boxes + closed shell walls with a real 1.4 x 2.3 m door opening (front wall split left/right + lintel), ceiling, furniture solids.', 'W37 interior colliders are NOT part of the W31 route union; they live in world.interiors.cells[id].layers.collision and are loaded ONLY through the WorldStreamer portal lease (WorldStreamer.acquire -> read -> assets).', 'All geometry is design-level project-original; not surveyed.'],
    portals: [portal],
    proxies: col.proxies,
  }
  const colBuf = Buffer.from(JSON.stringify(colDoc) + '\n')
  writeFileSync(join(INT_DIR, id + '.collider-proxy.json'), colBuf)

  const navDoc = buildNav(entry, site, room, cellS)
  const navBuf = Buffer.from(JSON.stringify(navDoc) + '\n')
  writeFileSync(join(NAV_DIR, id + '.nav.json'), navBuf)

  const audioDoc = buildAudioDoc(entry, site, room, cellS)
  const audioBuf = Buffer.from(JSON.stringify(audioDoc) + '\n')
  writeFileSync(join(AUD_DIR, id + '.audio.json'), audioBuf)

  const gpDoc = buildGameplayDoc(entry, site, room, cellS)
  const gpBuf = Buffer.from(JSON.stringify(gpDoc) + '\n')
  writeFileSync(join(INT_DIR, id + '.gameplay.json'), gpBuf)

  // HLOD massing glb
  const hg = hlodDocFor(entry, site, room)
  const hdoc = new Document(); const hbuf = hdoc.createBuffer()
  const hmat = hdoc.createMaterial('W37_' + id + '_hlod').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.95).setDoubleSided(true)
  addPrim(hdoc, hbuf, hg, 'W37_' + id + '_hlod', hmat, {})
  const hscene = hdoc.createScene('W37_' + id + '_hlod')
  for (const m of hdoc.getRoot().listMeshes()) hscene.addChild(hdoc.createNode(m.getName() + '_n').setMesh(m))
  const hbin = await io.writeBinary(hdoc)
  const hpath = join(HLOD_DIR, id + '.hlod.glb')
  writeFileSync(hpath, hbin)
  const hrb = await io.read(hpath); let htris = 0, hverts = 0
  for (const m of hrb.getRoot().listMeshes()) for (const p of m.listPrimitives()) { htris += p.getIndices().getCount() / 3; hverts += p.getAttribute('POSITION').getCount() }

  // bounds from actual visual vertices + anchors
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  const consider = (pt) => { minX = Math.min(minX, pt[0]); maxX = Math.max(maxX, pt[0]); minY = Math.min(minY, pt[1]); maxY = Math.max(maxY, pt[1]); minZ = Math.min(minZ, pt[2]); maxZ = Math.max(maxZ, pt[2]) }
  for (let k = 0; k < visuals.body.P.length; k += 3) consider([visuals.body.P[k], visuals.body.P[k + 1], visuals.body.P[k + 2]])
  for (let k = 0; k < visuals.glow.P.length; k += 3) consider([visuals.glow.P[k], visuals.glow.P[k + 1], visuals.glow.P[k + 2]])
  for (const a of anchors.list) consider(a.position)
  const bounds = { min: [r3(minX - 0.06), r3(minY - 0.06), r3(minZ - 0.06)], max: [r3(maxX + 0.06), r3(maxY + 0.06), r3(maxZ + 0.06)] }
  for (const a of anchors.list) {
    if (a.position[0] < bounds.min[0] || a.position[0] > bounds.max[0] || a.position[1] < bounds.min[1] || a.position[1] > bounds.max[1] || a.position[2] < bounds.min[2] || a.position[2] > bounds.max[2]) throw new Error(id + ': anchor outside bounds: ' + a.id)
  }

  const visualLayer = { format: 'glb', schemaVersion: 'gltf2', bytes: vmeta.bytes, records: [{ schemaVersion: 'gltf2', url: 'interiors/' + id + '.visual.glb', bytes: vmeta.bytes, sha256: sha16(vbuf), sha256Full: sha256Full(vbuf), triangles: vmeta.triangles }], triangles: vmeta.triangles, vertices: vmeta.vertices, note: 'W37 interior room GLB: walls with a real 1.4x2.3 m doorway, roof, furniture, lantern glow; vertex-coloured glTF primitives.' }
  const collisionLayer = { format: 'collider-proxy-v1', bytes: colBuf.length, records: [{ schemaVersion: 'collider-proxy-v1', url: 'interiors/' + id + '.collider-proxy.json', bytes: colBuf.length, sha256: sha16(colBuf), sha256Full: sha256Full(colBuf) }], proxies: col.proxies.length, semanticCounts: col.semanticCounts, portals: 1, overlapM: OVERLAP_M, note: 'W37 interior combined collider: ground slab + steps + walls (door gap) + ceiling + furniture.' }
  const navigationLayer = { format: 'nav-cell-v1', bytes: navBuf.length, records: [{ schemaVersion: 'nav-cell-v1', url: 'generated/nav/interior/cells/' + id + '.nav.json', bytes: navBuf.length, sha256: sha16(navBuf), sha256Full: sha256Full(navBuf) }], nodes: navDoc.nodes.length, edges: navDoc.edges.length, firstNodeId: 0, lastNodeId: navDoc.nodes.length - 1, lanes: navDoc.lanes }
  const gameplayLayer = { format: 'cell-gameplay-v1', schemaVersion: 'cell-gameplay-v1', bytes: gpBuf.length, records: [{ schemaVersion: 'cell-gameplay-v1', url: 'interiors/' + id + '.gameplay.json', bytes: gpBuf.length, sha256: sha16(gpBuf), sha256Full: sha256Full(gpBuf) }], nodes: gpDoc.nodes.length, byCategory: gpDoc.summary.byCategory, questStages: gpDoc.questStages.length, contentRefNodes: gpDoc.summary.contentRefNodes, note: 'W37 interior cell gameplay index (see/hear/do/keep).' }
  const audioLayer = { format: 'cell-audio-v1', schemaVersion: 'cell-audio-v1', bytes: audioBuf.length, records: [{ schemaVersion: 'cell-audio-v1', url: 'audio/cells/' + id + '.audio.json', bytes: audioBuf.length, sha256: sha16(audioBuf), sha256Full: sha256Full(audioBuf) }], musicSection: audioDoc.music.sectionId, musicTitle: audioDoc.music.title, guideStations: 0, guidePois: 0, poems: 0, activeAmbience: audioDoc.ambience.active, note: 'W37 interior audio plan (cell-audio-v1): music movement + ambience mix + interiorAudio cue.' }
  const hlodLayer = { format: 'hlod-glb-set-v1', schemaVersion: 'cell-hlod-v1', strategy: 'interior-shell-massing-v1', bytes: hbin.length, triangles: htris, records: [{ schemaVersion: 'hlod-cell-massing-v1', role: 'cell-massing', url: 'hlod/cells/' + id + '.hlod.glb', bytes: hbin.length, sha256: sha16(hbin), sha256Full: sha256Full(hbin), triangles: htris, vertices: hverts, samplingM: 0, halfWidthM: r3(room.widthM / 2), skirtDepthM: 0.5, colors: true, textures: 0, source: 'W37 interior shell+roof massing proxy' }], attractionIds: [], budget: { hlodTrianglesMax: 12000, note: 'W37 interior cell massing proxy; hidden by default (W39 hlod loader), never gates.' } }

  const layers = { visual: visualLayer, collision: collisionLayer, navigation: navigationLayer, gameplay: gameplayLayer, audio: audioLayer, hlod: hlodLayer }
  const cell = {
    id, kind: 'interior', routeId: 'full', title: entry.title,
    host: { routeId: 'full', s: r3(site.sHost), chunkId: chunkOfS(site.sHost).id, stationId: entry.stationId, stationName: entry.stationName, heroArea: entry.heroArea, side: entry.side, lateralM: entry.lateralM, rowIndex: site.i },
    s: cellS, bounds, contentHash: sha16(JSON.stringify(layers)),
    localFrame: { origin: [r3(site.dx), r3(site.floorY), r3(site.dz)], ux: r4(site.ux), uz: r4(site.uz), vx: r4(site.vx), vz: r4(site.vz), yawRad: r3(Math.atan2(site.vx, site.vz)) },
    roomLocal: { aMin: -r3(room.widthM / 2 - room.wallM), aMax: r3(room.widthM / 2 - room.wallM), bMin: r3(room.wallM), bMax: r3(room.depthM - room.wallM), floorY: site.floorY },
    portalId: portal.id, anchors: { door: anchors.door, entry: anchors.entry, exit: anchors.exit, center: anchors.center, lookAt: anchors.lookAt, list: anchors.list },
    portal,
    streaming: { mode: 'portal-lease', anchorKind: 'cells', loadRadiusM: design.defaults.trigger.loadRadiusM, unloadRadiusM: design.defaults.trigger.unloadRadiusM, layers: ['gameplay', 'collision', 'navigation', 'visual', 'audio', 'hlod'], owner: 'w37-interior' },
    approach: { hostS: r3(site.sHost), side: entry.side, lateralM: entry.lateralM, floorY: site.floorY, doorGround: r3(site.doorGround || site.floorY), steps: site.steps, stepEdgeB: site.edgeB, finalGap: site.finalGap, apronHits: site.apronHits },
    content: { codex: entry.content.codex, interact: entry.content.interact, hear: entry.content.hear, quest: entry.content.quest },
    description: entry.description, interiorMood: entry.interiorMood, theme: entry.theme, designLevel: true,
    layers,
    stats: { visualBytes: vmeta.bytes, triangles: vmeta.triangles, colliderBodies: col.proxies.length, groundTriangles: col.groundTriangles, gameplayNodes: gpDoc.nodes.length, audioGuideStations: 0, hlodTriangles: htris, hlodBytes: hbin.length, navNodes: navDoc.nodes.length },
  }
  byCell[id] = cell
  buildReport.interiors[id] = { site: { hostS: r3(site.sHost), side: entry.side, lateralM: entry.lateralM, doorXZ: [r3(site.dx), r3(site.dz)], floorY: site.floorY, gyMin: r3(site.gmin), gyMax: r3(site.gmax), steps: site.steps, finalGap: site.finalGap, apronHits: site.apronHits, path: site.prof }, bounds, stats: cell.stats, hashes: { visual: sha16(vbuf), collision: sha16(colBuf), nav: sha16(navBuf), gameplay: sha16(gpBuf), audio: sha16(audioBuf), hlod: sha16(hbin), cell: cell.contentHash } }
  buildReport.totals.interiors++; buildReport.totals.visualBytes += vmeta.bytes; buildReport.totals.triangles += vmeta.triangles; buildReport.totals.collisionBytes += colBuf.length; buildReport.totals.collisionProxies += col.proxies.length; buildReport.totals.gameplayNodes += gpDoc.nodes.length; buildReport.totals.hlodTriangles += htris; buildReport.totals.hlodBytes += hbin.length; buildReport.totals.navNodes += navDoc.nodes.length

  for (const n of gpDoc.nodes) w37Points.push({ id: n.id, s: r3((cellS[0] + cellS[1]) / 2), category: n.category, kind: n.kind, label: n.label, source: n.source, evidence: 'design', designLevel: true, interiorId: id })
  console.log('[w37] built', id, 's', cellS[0], 'door', r2(site.dx), r2(site.dz), 'floorY', site.floorY, 'steps', site.steps.length, 'tris', vmeta.triangles, 'proxies', col.proxies.length, 'nodes', gpDoc.nodes.length)
}

// ---- density ledger (W36 ledger stays frozen; W37 adds its own point ledger) ----
const w36Ledger = readJson(join(ROOT, 'world-src', 'content', 'w36-density-ledger.json'))
const sMax = w36Ledger.sMax
const catCount = { see: 0, hear: 0, do: 0, keep: 0 }
for (const p of w37Points) catCount[p.category]++
const w37Ledger = { schemaVersion: 'w37-interior-density-1', generatedAt: nowIso(), generatedBy: 'scripts/build-w37-interiors.mjs (W37 task-154)', definition: 'W37 interior perceptible points: one per W37 cell-gameplay node (see/hear/do/keep) on the host full arc-s. DESIGN-LEVEL.', totalPoints: w37Points.length, byCategory: catCount, points: w37Points }
writeFileSync(join(ROOT, 'world-src', 'content', 'w37-interior-density.json'), JSON.stringify(w37Ledger, null, 2) + '\n')
// combined sliding window check (same 100 m / 25 m method as W36; + end window)
const allPts = [...w36Ledger.points, ...w37Points]
const starts = []
for (let s = 0; s <= sMax - 100 + 1e-9; s += 25) starts.push(s)
if (starts[starts.length - 1] < sMax - 100) starts.push(sMax - 100)
const windowCount = (pts) => starts.map((s0) => ({ s0: r2(s0), s1: r2(s0 + 100), n: pts.filter((p) => p.s >= s0 && p.s <= s0 + 100).length }))
const wBefore = windowCount(w36Ledger.points), wAfter = windowCount(allPts)
const belowBefore = wBefore.filter((w) => w.n < 3).length, belowAfter = wAfter.filter((w) => w.n < 3).length
const densityReport = {
  schemaVersion: 'w37-interior-density-audit-1', generatedAt: nowIso(),
  method: { windowM: 100, strideM: 25, threshold: 3, windows: starts.length, sMax },
  before: { points: w36Ledger.points.length, meanPer100m: r2(w36Ledger.points.length / (sMax / 100)), below3Windows: belowBefore, minWindowCount: Math.min(...wBefore.map((w) => w.n)) },
  after: { points: allPts.length, meanPer100m: r2(allPts.length / (sMax / 100)), below3Windows: belowAfter, minWindowCount: Math.min(...wAfter.map((w) => w.n)), added: w37Points.length, addedByCategory: catCount, addedByInterior: Object.fromEntries(Object.keys(byCell).map((id) => [id, w37Points.filter((p) => p.interiorId === id).length])) },
  pass: belowAfter === 0 && Object.values(Object.fromEntries(Object.keys(byCell).map((id) => [id, w37Points.filter((p) => p.interiorId === id).length]))).every((n) => n >= 3),
  windows: wAfter.map((w, i) => ({ ...w, before: wBefore[i].n })),
}
writeFileSync(join(EVID, 'content-density.json'), JSON.stringify(densityReport, null, 2) + '\n')

// ---- layer pack + interiors block (applied to world.v4/v3/v2 by apply-w37-interiors.mjs) ----
const cells = design.interiors.map((e) => byCell[e.id])
const portals = cells.map((c) => c.portal)
const anchors = cells.flatMap((c) => c.anchors.list)
const interiorsBlock = {
  schemaVersion: 'w37-interiors-1', contract: 'world.v4.interiors', generatedAt: nowIso(), generator: 'scripts/build-w37-interiors.mjs (W37 task-154 content-interiors)',
  design: 'DESIGN-LEVEL sites/content: chosen on the full-profile arc axis by union GroundSampler/SolidSampler clearance; not surveyed.',
  contentHash: sha16(JSON.stringify(cells)),
  streaming: { mode: 'portal-lease', anchorKind: 'cells', requiredLayers: ['collision', 'navigation'], leaseLayers: ['gameplay', 'collision', 'navigation', 'visual', 'audio', 'hlod'], loadRadiusM: design.defaults.trigger.loadRadiusM, unloadRadiusM: design.defaults.trigger.unloadRadiusM, owner: 'w37-interior', note: 'WorldStreamer.acquire(interiorId, owner, layers) keeps the interior cell loaded while the player is at the door/inside; releasing the lease + leaving the radius lets the standard evict grace unload it (B3 §6.6 lease path). Route anchor is kept (the route streamer keeps the host cell loaded).' },
  counts: { interiors: cells.length, portals: portals.length, anchors: anchors.length, layers: cells.length * 6, mainCells: 80 },
  cells, portals, anchors,
  sources: [designMeta, contentMeta, { path: 'world-src/interiors/w37-interiors.by-cell.json', note: 'layer pack written at build' }],
}
writeFileSync(join(WS_INT, 'w37-interiors.by-cell.json'), JSON.stringify({ schemaVersion: 'w37-interiors-bylcell-1', generatedAt: nowIso(), baseWorldContentHash: world.contentHash, interiors: interiorsBlock }, null, 1) + '\n')

buildReport.contentDensity = densityReport
buildReport.interiorsBlock = { contentHash: interiorsBlock.contentHash, counts: interiorsBlock.counts }
writeFileSync(join(EVID, 'build.json'), JSON.stringify(buildReport, null, 2) + '\n')
console.log('[w37] done: interiors', cells.length, 'points', w37Points.length, 'density after', densityReport.after, 'pass', densityReport.pass)
