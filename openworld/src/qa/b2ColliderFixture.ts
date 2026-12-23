/**
 * B2 W4 — Havok QA fixture page module (browser only; loaded by tests/b2-collider-fixture.html).
 *
 * Exposes window.__b2qa (does NOT touch window.__openworld; not part of the app entry).
 * Uses NullEngine + the shipped Havok wasm; imports the production physicsWorld.ts so every
 * raycast / capsule test runs through the same shape expansion as the runtime.
 *
 * No visual GLB is loaded. Collision comes from the staged collider-proxy-v1 documents only.
 * scene.useRightHandedSystem = true (same as production quality.ts).
 *
 * Driven by tests/b2-collider-qa.mjs (Playwright). Each op builds a fresh NullEngine scene,
 * instantiates the docs via instantiateCollisionDocument, measures, disposes.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'

import {
  instantiateCollisionDocument,
  disposeCollisionCellInstance,
  applyConsumerFilter,
} from '../world/physicsWorld.ts'
import {
  CONTACT,
  RAY_MASK,
  SENSOR_MASK,
  contactsMatch,
  expandRampGrid,
  SEMANTIC_MASK,
} from '../world/colliderProxy.ts'
import {
  collectGroundRamps,
  groundYAt,
  groundYOnRamp,
  round9,
  Q04_LAMBDAS,
  Q04_STEP_M,
  CLEARANCE_MIN_M,
  CLEAR_TOL_M,
  MAX_SLOPE_DEG,
  type GroundRamp,
} from './b2QaMath.ts'
import { PlayerController, PLAYER_RADIUS, PLAYER_HEIGHT } from '../game/playerController.ts'

export const FIXTURE_VERSION = 'b2-collider-qa-fixture-2'

declare global {
  interface Window { __b2qa?: Record<string, unknown> }
}

interface RouteRec { id: string; sMin: number; sMax: number; cells: any[]; guide?: any; streaming?: any; [k: string]: any }
interface WorldRec { contentHash?: string; routes: RouteRec[]; [k: string]: any }
interface DocRec { cellId: string; routeId: string; s: [number, number]; proxies: any[]; portals?: any[]; [k: string]: any }
interface QaState {
  hp: any
  world: WorldRec | null
  docs: Map<string, DocRec>
  semanticByProxy: Map<string, string>
  worldContentHash: string | null
  baseUrl: string | null
  stairSections: any[]
}

const state: QaState = {
  hp: null,
  world: null,
  docs: new Map(),
  semanticByProxy: new Map(),
  worldContentHash: null,
  baseUrl: null,
  stairSections: [],
}

// ---------------------------------------------------------------------------
// scene / counts helpers
// ---------------------------------------------------------------------------

function newScene(): { engine: any; scene: any; plugin: any } {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  // Same handedness as production (src/game/quality.ts): winding of the ramp mesh relies on it.
  scene.useRightHandedSystem = true
  const plugin: any = new HavokPlugin(true, state.hp)
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin)
  return { engine, scene, plugin }
}

async function disposeScene(ctx: { engine: any; scene: any }): Promise<void> {
  try { await ctx.scene.dispose() } catch { /* best effort */ }
  try { ctx.engine.dispose() } catch { /* best effort */ }
}

function getCounts(plugin: any, scene: any) {
  return {
    bodies: plugin && plugin._bodies ? plugin._bodies.size : -1,
    shapes: plugin && plugin._shapes ? plugin._shapes.size : -1,
    meshes: scene && scene.meshes ? scene.meshes.length : -1,
    transformNodes: scene && scene.transformNodes ? scene.transformNodes.length : -1,
  }
}

function getRoute(routeId: string): RouteRec {
  if (!state.world) throw new Error('bootstrap() must be called first')
  const route = state.world.routes.find((r) => r.id === routeId)
  if (!route) throw new Error('unknown route ' + routeId)
  return route
}

interface RouteDocs {
  route: RouteRec
  docs: Array<{ cell: any; doc: DocRec; inst: any }>
  ramps: GroundRamp[]
}

function instantiateRoute(scene: any, routeId: string): RouteDocs {
  const route = getRoute(routeId)
  const docs: Array<{ cell: any; doc: DocRec; inst: any }> = []
  const ramps: GroundRamp[] = []
  for (const cell of route.cells) {
    const doc = state.docs.get(cell.id)
    if (!doc) {
      const cut = (route as any).courtyardSMax
      if (typeof cut === 'number' && Array.isArray(cell.s) && cell.s[1] <= cut + 1e-9) continue // P2 B courtyard cut
      throw new Error('missing doc for cell ' + cell.id)
    }
    const inst = instantiateCollisionDocument(scene, doc as any, cell.layers && cell.layers.collision ? cell.layers.collision.bytes : 0)
    docs.push({ cell, doc, inst })
    ramps.push(...collectGroundRamps(doc as any, cell.id))
  }
  return { route, docs, ramps }
}

function disposeRoute(rd: { docs: Array<{ inst: any }> }): void {
  for (const d of rd.docs) disposeCollisionCellInstance(d.inst)
}

// ---------------------------------------------------------------------------
// path / nearest / hit decode helpers
// ---------------------------------------------------------------------------

interface PathSample { s: number; x: number; y: number; z: number }

function buildPath(route: RouteRec, ramps: GroundRamp[]): PathSample[] {
  const samples: PathSample[] = []
  for (let k = 0; ; k++) {
    const s = round9(route.sMin + k * 0.25)
    if (s > route.sMax + 1e-9) break
    const g = groundYAt(ramps, s, 0)
    if (g) samples.push({ s, x: g.x, y: g.y, z: g.z })
  }
  // QA boundary fix (task-49, B2-qa-status §10.4): the 0.25 m sampling grid can end before
  // route.sMax (stairs: grid ends at 8890.0 while stairSections[2].toM = route.sMax = 8890.1),
  // so leg()'s existing reach test (now.s >= toS - 0.05) could never become true. Append the
  // terminal endpoint sample itself (one sample) instead of loosening the 0.05 m tolerance.
  // No other sample changes; the Q-05 ray grid is untouched.
  const lastS = samples.length ? samples[samples.length - 1].s : null
  if (lastS === null || lastS < route.sMax - 1e-9) {
    const gEnd = groundYAt(ramps, route.sMax, 0)
    if (gEnd) samples.push({ s: round9(route.sMax), x: gEnd.x, y: gEnd.y, z: gEnd.z })
  }
  return samples
}

interface NearResult { idx: number; s: number; lateral: number; tx: number; tz: number; nx: number; nz: number }

function nearestOnPath(samples: PathSample[], x: number, z: number, hint?: number | null): NearResult {
  let lo = 0
  let hi = samples.length - 1
  if (hint != null) { lo = Math.max(0, hint - 80); hi = Math.min(samples.length - 1, hint + 80) }
  let bi = lo
  let bd = Infinity
  for (let i = lo; i <= hi; i++) {
    const dx = x - samples[i].x
    const dz = z - samples[i].z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; bi = i }
  }
  const p = samples[bi]
  const a = samples[Math.max(0, bi - 1)]
  const b = samples[Math.min(samples.length - 1, bi + 1)]
  let tx = b.x - a.x
  let tz = b.z - a.z
  const h = Math.hypot(tx, tz) || 1
  tx /= h; tz /= h
  const nx = -tz
  const nz = tx
  const lateral = (x - p.x) * nx + (z - p.z) * nz
  return { idx: bi, s: p.s, lateral, tx, tz, nx, nz }
}

function pointAtS(ramps: GroundRamp[], s: number, lateral = 0): { x: number; y: number; z: number } | null {
  const g = groundYAt(ramps, s, lateral)
  if (!g) return null
  return { x: g.x, y: g.y, z: g.z }
}

/** decode a Havok hit's body name (col:<cellId>:<proxyId> where proxyId starts with <cellId>:). */
function decodeHitBody(hit: any): { cellId: string; proxyId: string; semantic: string } | null {
  const nm: string = hit && hit.body && hit.body.transformNode ? String(hit.body.transformNode.name || '') : ''
  if (!nm) return null
  const rest = nm.startsWith('col:') ? nm.slice(4) : nm
  const ci = rest.indexOf(':')
  if (ci < 0) return { cellId: '?', proxyId: rest, semantic: state.semanticByProxy.get(rest) || '?' }
  const cellId = rest.slice(0, ci)
  const proxyId = rest.slice(ci + 1)
  return { cellId, proxyId, semantic: state.semanticByProxy.get(proxyId) || '?' }
}

function emptySemanticCounts(): Record<string, number> {
  return { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
}

/** Count how many ramp triangles cover (px,pz) — used to flag switchback ribbon self-overlap. */
function countRampTrianglesAt(shape: any, px: number, pz: number): number {
  const grid = expandRampGrid(shape)
  const n = grid.length
  const m = grid[0].length
  let count = 0
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j], d = grid[i + 1][j + 1]
      for (const tri of [[a, b, c], [b, d, c]]) {
        const p1 = tri[0], p2 = tri[1], p3 = tri[2]
        const den = (p2[2] - p3[2]) * (p1[0] - p3[0]) + (p3[0] - p2[0]) * (p1[2] - p3[2])
        if (Math.abs(den) < 1e-12) continue
        const w1 = ((p2[2] - p3[2]) * (px - p3[0]) + (p3[0] - p2[0]) * (pz - p3[2])) / den
        const w2 = ((p3[2] - p1[2]) * (px - p3[0]) + (p1[0] - p3[0]) * (pz - p3[2])) / den
        const w3 = 1 - w1 - w2
        if (w1 >= -1e-9 && w2 >= -1e-9 && w3 >= -1e-9) count += 1
      }
    }
  }
  return count
}

function round(n: number, digits = 4): number {
  const f = Math.pow(10, digits)
  return Math.round(n * f) / f
}

// ---------------------------------------------------------------------------
// bootstrap: fetch world + all 80 staged docs (same relative-url rule as the manifest)
// ---------------------------------------------------------------------------

async function bootstrap(worldUrl: string): Promise<any> {
  const absWorld = new URL(worldUrl, location.href).href
  const wres = await fetch(absWorld)
  if (!wres.ok) throw new Error('world fetch failed: ' + wres.status + ' ' + absWorld)
  const world: WorldRec = await wres.json()
  const base = absWorld.slice(0, absWorld.lastIndexOf('/') + 1)

  if (!state.hp) state.hp = await HavokPhysics()
  state.world = world
  state.worldContentHash = world.contentHash || null
  state.baseUrl = base
  state.docs.clear()
  state.semanticByProxy.clear()

  let bytes = 0
  let proxies = 0
  let portals = 0
  for (const route of world.routes) {
    for (const cell of route.cells) {
      const rec = cell.layers && cell.layers.collision && cell.layers.collision.records && cell.layers.collision.records[0]
      const courtyardCut = route.id === 'full' && typeof (route as any).courtyardSMax === 'number' && Array.isArray(cell.s) && cell.s[1] <= (route as any).courtyardSMax + 1e-9
      if ((!rec || !rec.url) && courtyardCut) continue // P2 B courtyard cut: no route collision layer for s < courtyardSMax
      if (!rec || !rec.url) throw new Error('no collision record for ' + cell.id)
      const res = await fetch(new URL(String(rec.url), base).href)
      if (!res.ok) throw new Error('doc fetch failed ' + res.status + ' ' + rec.url)
      const doc: DocRec = await res.json()
      state.docs.set(cell.id, doc)
      bytes += Number(rec.bytes) || 0
      proxies += Array.isArray(doc.proxies) ? doc.proxies.length : 0
      portals += Array.isArray(doc.portals) ? doc.portals.length : 0
      for (const p of doc.proxies || []) state.semanticByProxy.set(String(p.id), String(p.semantic))
    }
  }
  // Q-09 stair sections come from the stairs guide (corridor profile) — navigation/reference only.
  const stairsRoute = world.routes.find((r) => r.id === 'stairs')
  if (stairsRoute && stairsRoute.guide && stairsRoute.guide.url) {
    try {
      const gr = await fetch(new URL(String(stairsRoute.guide.url), base).href)
      if (gr.ok) {
        const gj: any = await gr.json()
        state.stairSections = Array.isArray(gj.stairSections) ? gj.stairSections : []
      }
    } catch { state.stairSections = [] }
  }

  return {
    ok: true,
    fixtureVersion: FIXTURE_VERSION,
    worldUrl: absWorld,
    worldContentHash: world.contentHash || null,
    cells: state.docs.size,
    proxies,
    portals,
    collisionBytes: bytes,
  }
}
// ---------------------------------------------------------------------------
// Q-05 — full-route clearance scan (Havok raycast, 0.25 m × 7 λ, H = 2.0)
// ---------------------------------------------------------------------------

async function runQ05(routeId: string): Promise<any> {
  const t0 = performance.now()
  const ctx = newScene()
  let out: any = null
  try {
    const rd = instantiateRoute(ctx.scene, routeId)
    try {
      const pe: any = ctx.scene.getPhysicsEngine()
      const before = getCounts(ctx.plugin, ctx.scene)
      const proxies = rd.docs.reduce((a, d) => a + (d.doc.proxies || []).length, 0)
      const q = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
      const bySemantic = emptySemanticCounts()
      const clearanceBuckets: Record<string, number> = { lt005: 0, lt01: 0, lt02: 0, lt03: 0, lt05: 0, lt10: 0, ge10: 0 }
      const byCell: Record<string, number> = {}
      const hitsAll: any[] = []
      let samples = 0
      let missingGround = 0
      let hits = 0
      const groundHitClasses: Record<string, number> = { sameStation: 0, localFold: 0, farGround: 0, unknown: 0 }
      const groundQuadClasses: Record<string, number> = { selfLocal: 0, fold: 0, farRamp: 0, unknown: 0 }
      const groundQuadDistHistogram: Record<string, number> = {}
      let groundCrossCellOverlapHits = 0
      let minHeadroomM = Infinity
      let minAt: any = null
      let minBlockingHeadroomM = Infinity
      let minBlockingAt: any = null

      const q05Cut = (rd.route as any).courtyardSMax
      for (let k = 0; ; k++) {
        const s = round9(rd.route.sMin + k * Q04_STEP_M)
        if (typeof q05Cut === 'number' && s < q05Cut - 1e-9) continue // P2 B courtyard cut: no route ramp for s < courtyardSMax
        if (s > rd.route.sMax + 1e-9) break
        for (const lam of Q04_LAMBDAS) {
          const g = groundYAt(rd.ramps, s, lam)
          if (!g) { missingGround += 1; continue }
          samples += 1
          const from = new Vector3(g.x, g.y + 0.02, g.z)
          const to = new Vector3(g.x, g.y + CLEARANCE_MIN_M, g.z)
          const hit = pe.raycast(from, to, q)
          if (!hit.hasHit) continue
          hits += 1
          const clearance = hit.hitDistance + 0.02
          const d = decodeHitBody(hit)
          const semantic = d ? d.semantic : '?'
          bySemantic[semantic] = (bySemantic[semantic] || 0) + 1
          if (clearance < 0.05) clearanceBuckets.lt005 += 1
          else if (clearance < 0.1) clearanceBuckets.lt01 += 1
          else if (clearance < 0.2) clearanceBuckets.lt02 += 1
          else if (clearance < 0.3) clearanceBuckets.lt03 += 1
          else if (clearance < 0.5) clearanceBuckets.lt05 += 1
          else if (clearance < 1.0) clearanceBuckets.lt10 += 1
          else clearanceBuckets.ge10 += 1
          const rec: any = {
            s: round(s, 3), lambda: lam, clearance: round(clearance, 4),
            y0: round(g.y, 3), hitY: round(hit.hitPointWorld.y, 3),
            cellId: d ? d.cellId : '?', proxyId: d ? d.proxyId : '?', semantic,
          }
          hitsAll.push(rec)
          if (d) byCell[d.cellId] = (byCell[d.cellId] || 0) + 1
          if (clearance < minHeadroomM) { minHeadroomM = clearance; minAt = rec }
          if (semantic !== 'ground') {
            if (clearance < minBlockingHeadroomM) { minBlockingHeadroomM = clearance; minBlockingAt = rec }
          } else if (d) {
            // Legacy s-window ground classification (fields unchanged; kept for continuity):
            //  - sameStation: the hit triangle is the sample's own station quad (ds < 0.01)
            //  - localFold:   ds < 20 m (mostly adjacent-quad self-contact; legacy misnomer)
            //  - farGround:   ds >= 20 m
            const doc = state.docs.get(d.cellId)
            const proxy = doc ? (doc.proxies || []).find((p: any) => p.id === d.proxyId) : undefined
            const rows = proxy && proxy.shape && proxy.shape.type === 'ramp' ? proxy.shape.rows : null
            const m = proxy && proxy.shape && proxy.shape.lats ? proxy.shape.lats.length : 0
            const ti = typeof hit.triangleIndex === 'number' ? hit.triangleIndex : -1
            let classified = false
            if (rows && m > 1 && ti >= 0) {
              const i = Math.floor(ti / (2 * (m - 1)))
              const r0 = rows.s[Math.min(i, rows.s.length - 1)]
              const r1 = rows.s[Math.min(i + 1, rows.s.length - 1)]
              const dsv = Math.min(Math.abs(r0 - s), Math.abs(r1 - s))
              rec.hitTriIndex = ti
              rec.hitTriRowS = [round(r0, 2), round(r1, 2)]
              rec.hitTriRowDeltaS = round(dsv, 2)
              if (dsv < 0.01) groundHitClasses.sameStation += 1
              else if (dsv < 20) groundHitClasses.localFold += 1
              else groundHitClasses.farGround += 1
              classified = true

              // Q05-G1a / Q05-G1b classification by quad distance (B2-residual-disposition §2.1):
              //   quadDist = hitQuadI - ownQuadI (hit triangle's quad row minus the quad holding this s)
              //   same ramp and quadDist <= 1 -> groundSelfLocal (Q05-G1a: reported, waived)
              //   same ramp and quadDist >= 2 -> groundFold (blocker)
              //   a different ramp            -> groundFarRamp (blocker)
              const hitQuadI = Math.floor(ti / (2 * (m - 1)))
              let ownQuadI = 0
              for (let qq = 0; qq < rows.s.length - 1; qq++) if (s >= rows.s[qq] - 1e-9 && s <= rows.s[qq + 1] + 1e-9) { ownQuadI = qq; break }
              const quadDist = hitQuadI - ownQuadI
              // A sample in a cell-overlap zone is covered by two ramps with the same (s,lambda,y).
              // Havok may return the neighbouring covering ramp's triangle; treat any covering ramp
              // as the same ground ribbon (B2-residual-disposition's sameRamp; task-49 decision).
              const exactRamp = d.cellId === g.cellId && d.proxyId === g.proxyId
              const coveringRamp = exactRamp || rd.ramps.some((rr) => rr.cellId === d.cellId && rr.proxyId === d.proxyId && groundYOnRamp(rr, s, lam) !== null)
              const sameRamp = coveringRamp
              if (coveringRamp && !exactRamp) groundCrossCellOverlapHits += 1
              rec.hitQuadI = hitQuadI
              rec.ownQuadI = ownQuadI
              rec.quadDist = quadDist
              rec.sameRamp = sameRamp
              rec.exactRamp = exactRamp
              rec.crossCellOverlap = coveringRamp && !exactRamp
              const qk = String(quadDist)
              groundQuadDistHistogram[qk] = (groundQuadDistHistogram[qk] || 0) + 1
              if (!sameRamp) { groundQuadClasses.farRamp += 1; rec.groundQuadClass = 'farRamp' }
              else if (quadDist >= 2) { groundQuadClasses.fold += 1; rec.groundQuadClass = 'fold' }
              else { groundQuadClasses.selfLocal += 1; rec.groundQuadClass = 'selfLocal' }
            }
            if (!classified) { groundHitClasses.unknown += 1; groundQuadClasses.unknown += 1; rec.groundQuadClass = 'unknown' }
          } else { groundHitClasses.unknown += 1; groundQuadClasses.unknown += 1; rec.groundQuadClass = 'unknown' }
        }
      }

      hitsAll.sort((a, b) => a.clearance - b.clearance)
      const nonGroundHits = hitsAll.filter((h) => h.semantic !== 'ground')
      const groundSelfLocalWorst = hitsAll.filter((h) => h.groundQuadClass === 'selfLocal').slice(0, 10)
      const groundFoldWorst = hitsAll.filter((h) => h.groundQuadClass === 'fold').slice(0, 10)
      const groundFarRampWorst = hitsAll.filter((h) => h.groundQuadClass === 'farRamp').slice(0, 10)

      disposeRoute(rd)
      const afterDispose = getCounts(ctx.plugin, ctx.scene)

      out = {
        routeId,
        ms: Math.round(performance.now() - t0),
        method: 'Havok PhysicsEngine.raycast via physicsWorld.instantiateCollisionDocument: membership=CONTACT.probe(0x800), collideWith=RAY_MASK(0x000F), shouldHitTriggers=false, from y0+0.02 to y0+2.0; clearance = hitDistance + 0.02 (no hit = 2.0 cap)',
        samples,
        missingGround,
        hits,
        minHeadroomM: hits === 0 ? CLEARANCE_MIN_M : round(minHeadroomM, 4),
        minAt,
        headroomCapM: CLEARANCE_MIN_M,
        thresholdM: CLEARANCE_MIN_M,
        toleranceM: CLEAR_TOL_M,
        bySemantic,
        clearanceBuckets,
        groundHits: hits - nonGroundHits.length,
        groundHitClasses,
        // Q05-G1a/G1b waiver classification (task-49): groundFoldHits now means quadDist >= 2 on the same ramp;
        // the legacy sameStation+localFold bucket count stays in groundHitClasses (do not compare directly).
        groundQuadClasses,
        groundQuadDistHistogram,
        groundSelfLocalHits: groundQuadClasses.selfLocal,
        groundFoldHits: groundQuadClasses.fold,
        groundFarRampHits: groundQuadClasses.farRamp,
        groundUnknownHits: groundQuadClasses.unknown,
        groundBlockingHits: nonGroundHits.length + groundQuadClasses.fold + groundQuadClasses.farRamp + groundQuadClasses.unknown,
        groundQuadClassComplete: groundQuadClasses.selfLocal + groundQuadClasses.fold + groundQuadClasses.farRamp + groundQuadClasses.unknown === hits - nonGroundHits.length,
        groundCrossCellOverlapHits,
        groundSelfLocalWorst,
        groundFoldWorst,
        groundFarRampWorst,
        groundFoldDefinition: 'groundFoldHits = same-ramp ground hits with quadDist = hitQuadI - ownQuadI >= 2 (B2-residual-disposition 2.1); groundSelfLocalHits = same-ramp quadDist <= 1. Legacy groundHitClasses (sameStation/localFold/farGround) is retained unchanged.',
        farGroundHits: groundHitClasses.farGround,
        nonGroundHits,
        minBlockingHeadroomM: nonGroundHits.length === 0 ? CLEARANCE_MIN_M : round(minBlockingHeadroomM, 4),
        minBlockingAt,
        worst: hitsAll.slice(0, 20),
        byCell,
        counts: { proxies, bodies: before.bodies, shapes: before.shapes, bodiesMatchProxies: before.bodies === proxies },
        dispose: afterDispose,
        disposePass: afterDispose.bodies === 0 && afterDispose.shapes === 0 && afterDispose.meshes === 0 && afterDispose.transformNodes === 0,
        pass: hits === 0,
        blockingOnlyPass: nonGroundHits.length === 0,
      }
    } catch (err) {
      try { disposeRoute(rd) } catch { /* best effort */ }
      throw err
    }
  } finally {
    await disposeScene(ctx)
  }
  return out
}

// ---------------------------------------------------------------------------
// Q-06 measured — portal gauge (Havok clearance inside the declared envelope)
// ---------------------------------------------------------------------------

function gridBetween(a: number, b: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((b - a) / step - 1e-9))
  const out: number[] = []
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n)
  return out
}
function symmetricGrid(half: number, step: number): number[] {
  const k = Math.max(1, Math.ceil(half / step - 1e-9))
  const out: number[] = []
  for (let i = 0; i <= 2 * k; i++) out.push(-half + (half * i) / k)
  return out
}

async function runQ06(): Promise<any> {
  const t0 = performance.now()
  const ctx = newScene()
  try {
    const rd = instantiateRoute(ctx.scene, 'street')
    try {
      const pe: any = ctx.scene.getPhysicsEngine()
      const q = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
      const portals: any[] = []
      for (const d of rd.docs) for (const p of d.doc.portals || []) portals.push(p)

      const clearance = (s: number, lam: number, H: number): any => {
        const g = groundYAt(rd.ramps, s, lam)
        if (!g) return null
        const hit = pe.raycast(new Vector3(g.x, g.y + 0.02, g.z), new Vector3(g.x, g.y + H, g.z), q)
        return { clearance: hit.hasHit ? hit.hitDistance + 0.02 : H, hit: hit.hasHit, y0: g.y }
      }

      const measuredPortals: any[] = []
      for (const p of portals) {
        if (p.passable !== true) continue
        const a = p.sRange[0]
        const b = p.sRange[1]
        const W = p.clearWidthM
        const H = p.clearHeightM
        const sSamples = gridBetween(a, b, 0.1)
        const halfEnv = W / 2 - 0.02
        const lamEnv = symmetricGrid(halfEnv, 0.05)
        let envSamples = 0
        let envBlocked = 0
        let envUndefined = 0
        let envMinClearance = Infinity
        let envMinAt: any = null
        const envBlockedSamples: any[] = []
        for (const s of sSamples) {
          for (const lam of lamEnv) {
            envSamples += 1
            const c = clearance(s, lam, H)
            if (c === null) { envUndefined += 1; continue }
            if (c.clearance < envMinClearance) envMinClearance = c.clearance
            if (c.clearance < H - CLEAR_TOL_M - 1e-9) {
              envBlocked += 1
              if (envBlockedSamples.length < 20) envBlockedSamples.push({ s: round(s, 3), lambda: round(lam, 3), clearance: round(c.clearance, 4) })
            }
          }
        }
        // measured clear height along the centreline
        let minClearHeightM = Infinity
        let minClearHeightAt: number | null = null
        let heightUndefined = 0
        for (const s of sSamples) {
          const c = clearance(s, 0, H)
          if (c === null) { heightUndefined += 1; continue }
          if (c.clearance < minClearHeightM) { minClearHeightM = c.clearance; minClearHeightAt = round(s, 3) }
        }
        // measured usable width: contiguous feasible run around lambda = 0, per s
        const halfW = W / 2 + 0.5
        const lamW = symmetricGrid(halfW, 0.05)
        let minUsableWidthM = Infinity
        let minUsableWidthAt: number | null = null
        let widthUndefined = 0
        let widthSamples = 0
        for (const s of sSamples) {
          const marks: boolean[] = []
          let und = 0
          for (const lam of lamW) {
            const c = clearance(s, lam, 2.0)
            if (c === null) { marks.push(false); und += 1; continue }
            marks.push(c.clearance >= CLEARANCE_MIN_M - CLEAR_TOL_M - 1e-9)
          }
          if (und) widthUndefined += 1
          widthSamples += 1
          let i0 = -1
          for (let i = 0; i < lamW.length; i++) if (Math.abs(lamW[i]) < 1e-9) { i0 = i; break }
          if (i0 < 0) i0 = Math.floor(lamW.length / 2)
          let w = 0
          if (marks[i0]) {
            let L = i0
            let R = i0
            while (L > 0 && marks[L - 1]) L -= 1
            while (R < lamW.length - 1 && marks[R + 1]) R += 1
            w = lamW[R] - lamW[L]
          }
          if (w < minUsableWidthM) { minUsableWidthM = w; minUsableWidthAt = round(s, 3) }
        }
        if (!isFinite(minClearHeightM)) minClearHeightM = H
        if (!isFinite(minUsableWidthM)) minUsableWidthM = 0
        const pass = envBlocked === 0 && envUndefined === 0 && heightUndefined === 0
          && minClearHeightM >= H - CLEAR_TOL_M - 1e-9 && minUsableWidthM >= W - 0.05 - 1e-9
        measuredPortals.push({
          id: p.id, sRange: [a, b], declaredW: W, declaredH: H,
          sSamples: sSamples.length, envelopeLambdaSamples: lamEnv.length,
          envelope: {
            samples: envSamples, blocked: envBlocked, undefined: envUndefined,
            minClearanceM: isFinite(envMinClearance) ? round(envMinClearance, 4) : round(H, 4),
            blockedSamples: envBlockedSamples,
          },
          minClearHeightM: round(minClearHeightM, 4), minClearHeightAt,
          minUsableWidthM: round(minUsableWidthM, 4), minUsableWidthAt,
          usableWidth: { lambdaSamples: lamW.length, widthSamples, undefined: widthUndefined, threshold: 2.0 },
          pass,
          reasons: [
            ...(envBlocked ? ['envelope_blocked'] : []),
            ...(envUndefined || heightUndefined ? ['ground_undefined'] : []),
            ...(minClearHeightM < H - CLEAR_TOL_M - 1e-9 ? ['clear_height_below_H_minus_tol'] : []),
            ...(minUsableWidthM < W - 0.05 - 1e-9 ? ['usable_width_below_W_minus_tol'] : []),
          ],
        })
      }
      measuredPortals.sort((x, y) => (x.sRange[0] - y.sRange[0]) || (x.id < y.id ? -1 : 1))
      const failingPortals = measuredPortals.filter((p) => !p.pass).map((p) => p.id)
      return {
        ms: Math.round(performance.now() - t0),
        method: 'Havok raycast from y0+0.02 upward H: envelope s step <=0.1 x lambda step <=0.05 (W/2-0.02 inset), centreline clear height, contiguous usable width around lambda=0 at 2.0 m (lambda step <=0.05, W/2+0.5 range)',
        portals: measuredPortals,
        failingPortals,
        pass: failingPortals.length === 0 && measuredPortals.length > 0,
      }
    } finally {
      disposeRoute(rd)
    }
  } finally {
    await disposeScene(ctx)
  }
}

// ---------------------------------------------------------------------------
// Q-08 — synthetic filter / block / sensor fixture (real Havok, same physicsWorld)
// ---------------------------------------------------------------------------

const QA_REF = { sourceId: 'b2-qa-fixture', confidence: 'designed', license: 'MIT-project-original' }
const QA_SEM_LAYER: Record<string, number> = { ground: 1, solid: 2, rail: 4, door: 8, water: 16, trigger: 32 }
const QA_SEM_MASK: Record<string, number> = { ground: 0x0f00, solid: 0x0f00, rail: 0x0f00, door: 0x0f00, water: 0x0300, trigger: 0x0300 }

function qaBoxProxy(id: string, semantic: string, center: number[], half: number[], yawRad = 0): any {
  return {
    id, semantic, layer: QA_SEM_LAYER[semantic], mask: QA_SEM_MASK[semantic],
    shape: { type: 'box', center, halfExtents: half, yawRad },
    sourceRef: { ...QA_REF },
  }
}
function qaRampProxy(id: string, rows: any, lats: number[], dys: number[]): any {
  return {
    id, kind: 'route-ground', semantic: 'ground', layer: 1, mask: 0x0f00,
    shape: { type: 'ramp', rows, lats, dys },
    sourceRef: { ...QA_REF },
  }
}

function makeQ08Doc(): any {
  return {
    schemaVersion: 'collider-proxy-v1', cellId: 'b2-qa-q08', routeId: 'b2-qa-fixture',
    s: [0, 32], units: 'm', overlapM: 1.2, generator: 'b2-w4-qa-fixture',
    portals: [{
      id: 'q08-door-portal', s: 8, sRange: [7, 9], clearWidthM: 1.5, clearHeightM: 2.0,
      center: [0, 1, 8], passable: true, sourceRef: { ...QA_REF },
    }],
    proxies: [
      qaRampProxy('q08:ramp:ground', { s: [0, 32], x: [0, 0], y: [0, 0], z: [0, 32], tx: [0, 0], tz: [1, 1] }, [-7, -5, -2.5, 0, 2.5, 5, 7], [0, 0, 0, 0, 0, 0, 0]),
      qaBoxProxy('q08:box:solid', 'solid', [0, 0.5, 8], [1, 0.5, 1]),
      qaBoxProxy('q08:box:rail', 'rail', [5, 0.5, 8], [0.07, 0.7, 2]),
      qaBoxProxy('q08:box:door', 'door', [-5, 1, 8], [1, 1, 1]),
      qaBoxProxy('q08:box:water', 'water', [-2.5, 0.5, 14], [1, 0.5, 1]),
      qaBoxProxy('q08:box:trigger', 'trigger', [2.5, 0.5, 14], [1, 0.5, 1]),
    ],
  }
}

function makeQ08UpperDoc(): any {
  return {
    schemaVersion: 'collider-proxy-v1', cellId: 'b2-qa-q08-upper', routeId: 'b2-qa-fixture',
    s: [0, 10], units: 'm', overlapM: 1.2, generator: 'b2-w4-qa-fixture', portals: [],
    proxies: [
      qaRampProxy('q08u:ramp:lower', { s: [0, 10], x: [0, 0], y: [0, 0], z: [0, 10], tx: [0, 0], tz: [1, 1] }, [-2, 0, 2], [0, 0, 0]),
      qaRampProxy('q08u:ramp:upper', { s: [4, 6], x: [0, 0], y: [1.8, 1.8], z: [4, 6], tx: [0, 0], tz: [1, 1] }, [-2, 0, 2], [0, 0, 0]),
    ],
  }
}

async function runQ08(): Promise<any> {
  const t0 = performance.now()
  const failedAssertions: string[] = []
  const ctx = newScene()
  let result: any = null
  try {
    const doc = makeQ08Doc()
    for (const p of doc.proxies) state.semanticByProxy.set(String(p.id), String(p.semantic))
    const inst = instantiateCollisionDocument(ctx.scene, doc)
    try {
      const pe: any = ctx.scene.getPhysicsEngine()
      const afterInstantiate = getCounts(ctx.plugin, ctx.scene)
      const beforeAll = getCounts(ctx.plugin, ctx.scene)
      const proxies = doc.proxies
      const bySem: Record<string, any> = {}
      for (const p of proxies) bySem[p.semantic] = p

      // 1) contactsMatch truth table
      const consumers: Record<string, { layer: number; mask: number }> = {
        player: { layer: CONTACT.player, mask: RAY_MASK },
        npc: { layer: CONTACT.npc, mask: RAY_MASK },
        camera: { layer: CONTACT.camera, mask: RAY_MASK },
        probe: { layer: CONTACT.probe, mask: RAY_MASK },
        sensor: { layer: CONTACT.player, mask: SENSOR_MASK },
      }
      const expectations: Array<[string, string, boolean]> = [
        ['player', 'ground', true], ['player', 'solid', true], ['player', 'rail', true], ['player', 'door', true],
        ['player', 'water', false], ['player', 'trigger', false],
        ['camera', 'water', false], ['camera', 'ground', true],
        ['probe', 'ground', true], ['probe', 'solid', true], ['probe', 'water', false], ['probe', 'trigger', false],
        ['sensor', 'water', true], ['sensor', 'trigger', true], ['sensor', 'solid', false], ['sensor', 'ground', false],
      ]
      const truthTable: any[] = []
      for (const [cname, sem, expected] of expectations) {
        const c = consumers[cname]
        const p = bySem[sem]
        const actual = contactsMatch({ layer: c.layer, mask: c.mask }, { layer: p.layer, mask: p.mask })
        truthTable.push({ consumer: cname, semantic: sem, expected, actual, pass: actual === expected })
        if (actual !== expected) failedAssertions.push('truth_table:' + cname + 'x' + sem)
      }
      // static-static / sensor-sensor negative rows
      const staticStatic = contactsMatch({ layer: bySem.ground.layer, mask: bySem.ground.mask }, { layer: bySem.solid.layer, mask: bySem.solid.mask })
      truthTable.push({ consumer: 'ground(static)', semantic: 'solid(static)', expected: false, actual: staticStatic, pass: staticStatic === false })
      if (staticStatic !== false) failedAssertions.push('truth_table:static_static')
      const sensorSensor = contactsMatch({ layer: bySem.water.layer, mask: bySem.water.mask }, { layer: bySem.trigger.layer, mask: bySem.trigger.mask })
      truthTable.push({ consumer: 'water', semantic: 'trigger', expected: false, actual: sensorSensor, pass: sensorSensor === false })
      if (sensorSensor !== false) failedAssertions.push('truth_table:water_trigger')
      const truthTablePass = truthTable.every((r) => r.pass)

      // 2) actual filter masks + isTrigger on the instantiated shapes
      const filterChecks: any[] = []
      for (let i = 0; i < proxies.length; i++) {
        const p = proxies[i]
        const shape: any = inst.shapes[i]
        const isSensor = p.semantic === 'water' || p.semantic === 'trigger'
        const rec = {
          id: p.id, semantic: p.semantic,
          membership: shape.filterMembershipMask, expectMembership: p.layer,
          collide: shape.filterCollideMask, expectCollide: p.mask,
          isTrigger: shape.isTrigger === true, expectIsTrigger: isSensor,
          pass: shape.filterMembershipMask === p.layer && shape.filterCollideMask === p.mask && (shape.isTrigger === true) === isSensor,
        }
        filterChecks.push(rec)
        if (!rec.pass) failedAssertions.push('filter:' + p.id)
      }
      const filterPass = filterChecks.every((r) => r.pass)

      // 3) raycasts
      const probeQ = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
      const sensorQ = { membership: CONTACT.player, collideWith: SENSOR_MASK, shouldHitTriggers: true }
      const sensorQNoTrig = { membership: CONTACT.player, collideWith: SENSOR_MASK, shouldHitTriggers: false }
      const down = (x: number, z: number, fromY: number, toY: number, query: any) => pe.raycast(new Vector3(x, fromY, z), new Vector3(x, toY, z), query)
      const rayTests: any[] = []
      const rayCase = (name: string, hit: any, expectHit: boolean) => {
        const d = hit.hasHit ? decodeHitBody(hit) : null
        const ok = hit.hasHit === expectHit
        rayTests.push({ name, expectHit, hasHit: hit.hasHit, semantic: d ? d.semantic : null, hitY: hit.hasHit ? round(hit.hitPointWorld.y, 3) : null, pass: ok })
        if (!ok) failedAssertions.push('ray:' + name)
      }
      rayCase('probe_ground', down(0, 2, 1.5, -0.5, probeQ), true)
      rayCase('probe_solid', down(0, 8, 1.5, -0.5, probeQ), true)
      rayCase('probe_rail', down(5, 8, 1.5, -0.5, probeQ), true)
      rayCase('probe_door', down(-5, 8, 2.5, -0.5, probeQ), true)
      // water/trigger probe misses: horizontal rays at mid-height through the sensor box (a downward ray would hit the ground below it)
      const hray = (x: number, query: any) => pe.raycast(new Vector3(x, 0.5, 12), new Vector3(x, 0.5, 16), query)
      rayCase('probe_water', hray(-2.5, probeQ), false)
      rayCase('probe_trigger', hray(2.5, probeQ), false)
      rayCase('probe_water_withTriggers', hray(-2.5, { ...probeQ, shouldHitTriggers: true }), false)
      rayCase('sensor_water', down(-2.5, 14, 1.5, -0.5, sensorQ), true)
      rayCase('sensor_trigger', down(2.5, 14, 1.5, -0.5, sensorQ), true)
      rayCase('sensor_solid', down(0, 8, 1.5, -0.5, sensorQ), false)
      rayCase('sensor_ground', down(0, 2, 1.5, -0.5, sensorQ), false)
      rayCase('sensor_water_shouldHitTriggers_false', down(-2.5, 14, 1.5, -0.5, sensorQNoTrig), false)
      const rayPass = rayTests.every((r) => r.pass)

      // 4) capsule pushes (real PlayerController, 60 Hz, 2 s = 120 ticks)
      const capLanes: Array<{ semantic: string; x: number; startZ: number; expectBlocked: boolean }> = [
        { semantic: 'solid', x: 0, startZ: 6.45, expectBlocked: true },
        { semantic: 'rail', x: 5, startZ: 5.45, expectBlocked: true },
        { semantic: 'door', x: -5, startZ: 6.45, expectBlocked: true },
        { semantic: 'water', x: -2.5, startZ: 12.45, expectBlocked: false },
        { semantic: 'trigger', x: 2.5, startZ: 12.45, expectBlocked: false },
      ]
      const capsule: any[] = []
      for (const lane of capLanes) {
        const pc = new PlayerController(ctx.scene, new Vector3(lane.x, 0.08, lane.startZ))
        try {
          applyConsumerFilter(pc.controller.shape, 'player')
          const f = {
            membership: (pc.controller.shape as any).filterMembershipMask,
            collide: (pc.controller.shape as any).filterCollideMask,
          }
          let snap = pc.snapshot(0, 0)
          for (let i = 0; i < 10; i++) snap = pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
          const settled = { x: snap.x, y: snap.y, z: snap.z, grounded: snap.grounded }
          const sx = snap.x
          const sz = snap.z
          let grounded = 0
          for (let i = 0; i < 120; i++) {
            snap = pc.step({ forward: 1, strafe: 0, run: false, jump: false, yaw: 0 })
            if (snap.grounded) grounded += 1
          }
          const displacement = Math.hypot(snap.x - sx, snap.z - sz)
          const expectedOk = lane.expectBlocked ? displacement < 0.3 : displacement > 1.5
          const ok = settled.grounded === true && expectedOk && snap.grounded === true
          capsule.push({
            semantic: lane.semantic, expectBlocked: lane.expectBlocked,
            startZ: lane.startZ, startX: lane.x, endZ: round(snap.z, 3), endX: round(snap.x, 3),
            displacementM: round(displacement, 3), groundedAfterSettle: settled.grounded,
            groundedTicks: grounded, groundedFinal: snap.grounded,
            playerConsumerFilter: f, playerConsumerFilterPass: f.membership === CONTACT.player && f.collide === RAY_MASK,
            pass: ok,
          })
          if (!ok) failedAssertions.push('capsule:' + lane.semantic)
          if (!(f.membership === CONTACT.player && f.collide === RAY_MASK)) failedAssertions.push('player_consumer_filter')
        } finally {
          pc.dispose()
        }
      }
      const capsulePass = capsule.every((c) => c.pass)
      const playerConsumerFilterPass = capsule.every((c) => c.playerConsumerFilterPass)

      const beforeDispose = getCounts(ctx.plugin, ctx.scene)
      inst.dispose()
      const afterDispose = getCounts(ctx.plugin, ctx.scene)
      const disposePass = afterDispose.bodies === 0 && afterDispose.shapes === 0 && afterDispose.meshes === 0 && afterDispose.transformNodes === 0
      if (!disposePass) failedAssertions.push('dispose_counts')
      const bodyCountPass = afterInstantiate.bodies === proxies.length && afterInstantiate.shapes === proxies.length
      if (!bodyCountPass) failedAssertions.push('body_count')

      result = {
        ms: Math.round(performance.now() - t0),
        docProxies: proxies.length,
        counts: { afterInstantiate, beforeDispose, afterDispose },
        truthTable, truthTablePass,
        filterChecks, filterPass,
        rayTests, rayPass,
        capsule, capsulePass, playerConsumerFilterPass,
        capsuleNote: 'blocked lanes start 0.55 m before the obstacle face (capsule radius 0.32 => contact after ~0.23 m); blocked = net horizontal displacement < 0.3 m and still grounded; water/trigger = displacement > 1.5 m',
        bodyCountPass,
        disposePass,
        pass: truthTablePass && filterPass && rayPass && capsulePass && playerConsumerFilterPass && bodyCountPass && disposePass,
        failedAssertions,
      }
    } catch (err) {
      try { disposeCollisionCellInstance(inst) } catch { /* best effort */ }
      throw err
    }
  } finally {
    await disposeScene(ctx)
  }

  // 5) upper ground also blocks clearance (separate 2-ramp synthetic scene)
  let upperGround: any = null
  {
    const ctx2 = newScene()
    try {
      const upperDoc = makeQ08UpperDoc()
      for (const p of upperDoc.proxies) state.semanticByProxy.set(String(p.id), String(p.semantic))
      const inst2 = instantiateCollisionDocument(ctx2.scene, upperDoc)
      const pe: any = ctx2.scene.getPhysicsEngine()
      const q = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
      const hit = pe.raycast(new Vector3(0, 0.02, 5), new Vector3(0, 2.0, 5), q)
      const d = hit.hasHit ? decodeHitBody(hit) : null
      const clearance = hit.hasHit ? hit.hitDistance + 0.02 : 2.0
      const noHitShort = pe.raycast(new Vector3(0, 0.02, 5), new Vector3(0, 1.7, 5), q).hasHit
      const pass = hit.hasHit === true && d !== null && d.semantic === 'ground' && clearance < CLEARANCE_MIN_M - CLEAR_TOL_M && noHitShort === false
      upperGround = {
        hit: hit.hasHit,
        semantic: d ? d.semantic : null,
        proxyId: d ? d.proxyId : null,
        clearanceM: round(clearance, 4),
        blocksClearance: clearance < CLEARANCE_MIN_M - CLEAR_TOL_M,
        shortRayHits: noHitShort,
        pass,
        note: 'lower ramp y=0, upper ground ramp y=1.8 over z=4..6; probe ray from y=0.02 upward 2.0 hits the upper ground (semantic ground) at clearance 1.82 < 1.98',
      }
      if (!pass) failedAssertions.push('upper_ground')
      inst2.dispose()
      const after = getCounts(ctx2.plugin, ctx2.scene)
      upperGround.afterDispose = after
      if (after.bodies !== 0 || after.shapes !== 0) failedAssertions.push('upper_ground_dispose')
    } finally {
      await disposeScene(ctx2)
    }
  }
  if (result) {
    result.upperGround = upperGround
    result.pass = result.pass === true && upperGround && upperGround.pass === true
    result.failedAssertions = failedAssertions
  }
  return result
}

// ---------------------------------------------------------------------------
// F-07 dispose accounting: street-b (228 proxies) + all 3 street docs (460 proxies)
// ---------------------------------------------------------------------------

async function runF07(): Promise<any> {
  const ctx = newScene()
  try {
    const before = getCounts(ctx.plugin, ctx.scene)
    const docB = state.docs.get('street-b')
    if (!docB) throw new Error('missing street-b doc')
    const instB = instantiateCollisionDocument(ctx.scene, docB as any, 0)
    const afterB = getCounts(ctx.plugin, ctx.scene)
    instB.dispose()
    const afterBDispose = getCounts(ctx.plugin, ctx.scene)

    const rd = instantiateRoute(ctx.scene, 'street')
    const afterRoute = getCounts(ctx.plugin, ctx.scene)
    const routeProxies = rd.docs.reduce((a, d) => a + d.doc.proxies.length, 0)
    disposeRoute(rd)
    const afterRouteDispose = getCounts(ctx.plugin, ctx.scene)

    const single = {
      cellId: 'street-b', proxies: docB.proxies.length,
      afterInstantiate: afterB, afterDispose: afterBDispose,
      pass: afterB.bodies === docB.proxies.length && afterB.shapes === docB.proxies.length
        && afterBDispose.bodies === 0 && afterBDispose.shapes === 0 && afterBDispose.meshes === 0 && afterBDispose.transformNodes === 0,
    }
    const route = {
      routeId: 'street', proxies: routeProxies,
      afterInstantiate: afterRoute, afterDispose: afterRouteDispose,
      pass: afterRoute.bodies === routeProxies && afterRoute.shapes === routeProxies
        && afterRouteDispose.bodies === 0 && afterRouteDispose.shapes === 0 && afterRouteDispose.meshes === 0 && afterRouteDispose.transformNodes === 0,
    }
    return { before, single, route, pass: single.pass && route.pass }
  } finally {
    await disposeScene(ctx)
  }
}

// ---------------------------------------------------------------------------
// Q-09 — fixed-tick capsule walks (real PlayerController, 60 Hz, collision docs only)
// ---------------------------------------------------------------------------

interface LegResult {
  direction: number
  targetS: number
  ticks: number
  groundedTicks: number
  ungroundedTicks: number
  groundedRatio: number
  reached: boolean
  stuck: boolean
  stuckAtS: number | null
  fall: boolean
  endS: number
  maxTickDeltaY: number
  crossSeamTicks: number
  crossSeamDeltaY: number
  seamWindowMaxDeltaY: number
  maxNegativeDeltaY: number
  negativeDeltaTicks: number
  minY: number
  maxY: number
}

interface Walker { leg: (toS: number, dir: 1 | -1, seamS?: number | null, maxTicks?: number) => LegResult; dispose: () => void }

function makeWalker(scene: any, route: RouteRec, ramps: GroundRamp[], samples: PathSample[], startS: number): Walker {
  const st = pointAtS(ramps, startS, 0)
  if (!st) throw new Error('makeWalker: no ground at ' + startS)
  const pc = new PlayerController(scene, new Vector3(st.x, st.y + 0.08, st.z))
  let hint = nearestOnPath(samples, st.x, st.z).idx
  for (let i = 0; i < 12; i++) pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })

  function leg(toS: number, dir: 1 | -1, seamS: number | null = null, maxTicks = 40000): LegResult {
    let ticks = 0
    let groundedTicks = 0
    let ungroundedTicks = 0
    let prevY: number | null = null
    let prevS: number | null = null
    let maxTickDeltaY = 0
    let crossSeamTicks = 0
    let crossSeamDeltaY = 0
    let seamWindowMaxDeltaY = 0
    let maxNegativeDeltaY = 0
    let negativeDeltaTicks = 0
    let minY = Infinity
    let maxY = -Infinity
    let lastProgressS: number | null = null
    let lastProgressTick = 0
    let stuck = false
    let stuckAtS: number | null = null
    let fall = false
    let reached = false

    for (let i = 0; i < maxTicks; i++) {
      const cur = nearestOnPath(samples, pc.feet.x, pc.feet.z, hint)
      hint = cur.idx
      const aheadS = Math.max(route.sMin, Math.min(route.sMax, cur.s + dir * 1.5))
      const ahead = pointAtS(ramps, aheadS)
      if (!ahead) break
      const yaw = Math.atan2(ahead.x - pc.feet.x, ahead.z - pc.feet.z)
      const snap = pc.step({ forward: 1, strafe: 0, run: false, jump: false, yaw })
      ticks += 1
      if (snap.grounded) groundedTicks += 1
      else ungroundedTicks += 1
      const now = nearestOnPath(samples, snap.x, snap.z, hint)
      hint = now.idx
      if (snap.y < minY) minY = snap.y
      if (snap.y > maxY) maxY = snap.y
      if (prevY !== null && prevS !== null) {
        const dy = snap.y - prevY
        const ady = Math.abs(dy)
        if (ady > maxTickDeltaY) maxTickDeltaY = ady
        if (dy < 0) {
          negativeDeltaTicks += 1
          if (-dy > maxNegativeDeltaY) maxNegativeDeltaY = -dy
        }
        if (seamS !== null) {
          if ((prevS - seamS) * (now.s - seamS) <= 0 && prevS !== now.s) {
            crossSeamTicks += 1
            if (ady > crossSeamDeltaY) crossSeamDeltaY = ady
          }
          if (Math.abs(now.s - seamS) <= 0.5 && ady > seamWindowMaxDeltaY) seamWindowMaxDeltaY = ady
        }
      }
      prevY = snap.y
      prevS = now.s

      const gy = pointAtS(ramps, now.s, 0)
      if (gy && snap.y < gy.y - 0.75) { fall = true; break }

      if (lastProgressS === null) { lastProgressS = now.s; lastProgressTick = 0 }
      if (dir * (now.s - lastProgressS) > 0.2) { lastProgressS = now.s; lastProgressTick = ticks }
      if (ticks - lastProgressTick > 300) { stuck = true; stuckAtS = round(now.s, 2); break }

      if (dir > 0 ? now.s >= toS - 0.05 : now.s <= toS + 0.05) { reached = true; break }
    }

    let endS = startS
    try { endS = nearestOnPath(samples, pc.feet.x, pc.feet.z, hint).s } catch { /* ignore */ }
    return {
      direction: dir,
      targetS: round(toS, 3),
      ticks,
      groundedTicks,
      ungroundedTicks,
      groundedRatio: round(groundedTicks / Math.max(1, ticks), 4),
      reached,
      stuck,
      stuckAtS,
      fall,
      endS: round(endS, 3),
      maxTickDeltaY: round(maxTickDeltaY, 4),
      crossSeamTicks,
      crossSeamDeltaY: round(crossSeamDeltaY, 4),
      seamWindowMaxDeltaY: round(seamWindowMaxDeltaY, 4),
      maxNegativeDeltaY: round(maxNegativeDeltaY, 4),
      negativeDeltaTicks,
      minY: round(minY, 2),
      maxY: round(maxY, 2),
    }
  }

  return { leg, dispose: () => pc.dispose() }
}

function seamLegReasons(leg: LegResult, prefix: string): string[] {
  const r: string[] = []
  if (!leg.reached) r.push(prefix + '_not_reached')
  if (leg.stuck) r.push(prefix + '_stuck')
  if (leg.fall) r.push(prefix + '_fall')
  if (leg.groundedRatio < 0.99) r.push(prefix + '_grounded_below_0.99')
  if (leg.crossSeamDeltaY > 0.05 + 1e-9) r.push(prefix + '_cross_seam_delta_y_gt_0.05')
  return r
}

async function runQ09Seams(routeId: string): Promise<any> {
  const t0 = performance.now()
  const ctx = newScene()
  try {
    const rd = instantiateRoute(ctx.scene, routeId)
    try {
      const samples = buildPath(rd.route, rd.ramps)
      const allSeams = rd.route.cells.slice(0, -1).map((c: any) => c.s[1] as number)
      const q09Cut = (rd.route as any).courtyardSMax
      const seams = allSeams.filter((sb: number) => !(typeof q09Cut === 'number' && sb < q09Cut))
      const fixtures: any[] = []
      for (let i = 0; i < seams.length; i++) {
        const sb = seams[i]
        const w = makeWalker(ctx.scene, rd.route, rd.ramps, samples, sb - 2)
        let fwd: LegResult
        let rev: LegResult
        try {
          fwd = w.leg(sb + 2, 1, sb)
          rev = w.leg(sb - 2, -1, sb)
        } finally { w.dispose() }
        const reasons = [...seamLegReasons(fwd, 'forward'), ...seamLegReasons(rev, 'reverse')]
        const windowWarn = Math.max(fwd.seamWindowMaxDeltaY, rev.seamWindowMaxDeltaY) > 0.05 + 1e-9
        const oi = allSeams.indexOf(sb)
        fixtures.push({
          index: i, seamCell: rd.route.cells[oi].id, nextCell: rd.route.cells[oi + 1].id,
          s: round(sb, 6), forward: fwd, reverse: rev,
          pass: reasons.length === 0, reasons,
          seamWindowDeltaYWarn: windowWarn,
        })
      }
      const reasonsHistogram: Record<string, number> = {}
      for (const f of fixtures) for (const rr of f.reasons) reasonsHistogram[rr] = (reasonsHistogram[rr] || 0) + 1
      const sum = (k: 'ticks' | 'groundedTicks' | 'ungroundedTicks') => fixtures.reduce((a, f) => a + f.forward[k] + f.reverse[k], 0)
      const fwdGround = fixtures.reduce((a, f) => a + f.forward.groundedTicks, 0)
      const fwdTicks = fixtures.reduce((a, f) => a + f.forward.ticks, 0)
      const revGround = fixtures.reduce((a, f) => a + f.reverse.groundedTicks, 0)
      const revTicks = fixtures.reduce((a, f) => a + f.reverse.ticks, 0)
      const agg = {
        fixtures: fixtures.length,
        passCount: fixtures.filter((f) => f.pass).length,
        forwardPassCount: fixtures.filter((f) => seamLegReasons(f.forward, 'forward').length === 0).length,
        reversePassCount: fixtures.filter((f) => seamLegReasons(f.reverse, 'reverse').length === 0).length,
        ticks: sum('ticks'),
        groundedTicks: sum('groundedTicks'),
        groundedRatio: round(sum('groundedTicks') / Math.max(1, sum('ticks')), 4),
        forwardGroundedRatio: round(fwdGround / Math.max(1, fwdTicks), 4),
        reverseGroundedRatio: round(revGround / Math.max(1, revTicks), 4),
        forwardGroundedMin: round(Math.min(...fixtures.map((f) => f.forward.groundedRatio)), 4),
        reverseGroundedMin: round(Math.min(...fixtures.map((f) => f.reverse.groundedRatio)), 4),
        reverseGroundedMax: round(Math.max(...fixtures.map((f) => f.reverse.groundedRatio)), 4),
        maxCrossSeamDeltaY: round(Math.max(...fixtures.map((f) => Math.max(f.forward.crossSeamDeltaY, f.reverse.crossSeamDeltaY))), 4),
        maxSeamWindowDeltaY: round(Math.max(...fixtures.map((f) => Math.max(f.forward.seamWindowMaxDeltaY, f.reverse.seamWindowMaxDeltaY))), 4),
        stuck: fixtures.filter((f) => f.forward.stuck || f.reverse.stuck).length,
        fall: fixtures.filter((f) => f.forward.fall || f.reverse.fall).length,
        notReached: fixtures.filter((f) => !f.forward.reached || !f.reverse.reached).length,
        reasonsHistogram,
        windowDeltaYWarningCount: fixtures.filter((f) => f.seamWindowDeltaYWarn).length,
      }
      return {
        routeId, ms: Math.round(performance.now() - t0), count: fixtures.length,
        pass: fixtures.every((f) => f.pass),
        aggregate: agg,
        fixtures,
      }
    } finally { disposeRoute(rd) }
  } finally { await disposeScene(ctx) }
}

function portalLegReasons(leg: LegResult, prefix: string): string[] {
  const r: string[] = []
  if (!leg.reached) r.push(prefix + '_not_reached')
  if (leg.stuck) r.push(prefix + '_stuck')
  if (leg.fall) r.push(prefix + '_fall')
  if (leg.groundedRatio < 0.99) r.push(prefix + '_grounded_below_0.99')
  if (leg.maxTickDeltaY > 0.05 + 1e-9) r.push(prefix + '_tick_delta_y_gt_0.05')
  return r
}

async function runQ09Portals(): Promise<any> {
  const t0 = performance.now()
  const ctx = newScene()
  try {
    const rd = instantiateRoute(ctx.scene, 'street')
    try {
      const samples = buildPath(rd.route, rd.ramps)
      const portals: any[] = []
      for (const d of rd.docs) for (const p of d.doc.portals || []) if (p.passable === true) portals.push(p)
      const fixtures: any[] = []
      for (const p of portals) {
        const a = Math.max(rd.route.sMin, p.sRange[0] - 2)
        const bDeclared = p.sRange[1] + 2
        const b = Math.min(rd.route.sMax - 0.15, bDeclared)
        const targetClamped = b < bDeclared - 1e-9
        for (const dir of [1, -1] as Array<1 | -1>) {
          const startS = dir === 1 ? a : b
          const toS = dir === 1 ? b : a
          const w = makeWalker(ctx.scene, rd.route, rd.ramps, samples, startS)
          let leg: LegResult
          try { leg = w.leg(toS, dir, null) } finally { w.dispose() }
          const prefix = dir === 1 ? 'forward' : 'reverse'
          const reasons = portalLegReasons(leg, prefix)
          fixtures.push({
            portalId: p.id, startS: round(startS, 3),
            declaredStartS: round(dir === 1 ? p.sRange[0] - 2 : p.sRange[1] + 2, 3),
            targetClamped, ...leg,
            pass: reasons.length === 0, reasons,
          })
        }
      }
      const reasonsHistogram: Record<string, number> = {}
      for (const f of fixtures) for (const rr of f.reasons) reasonsHistogram[rr] = (reasonsHistogram[rr] || 0) + 1
      return {
        ms: Math.round(performance.now() - t0), count: fixtures.length,
        pass: fixtures.every((f) => f.pass),
        aggregate: {
          passCount: fixtures.filter((f) => f.pass).length,
          forwardPassCount: fixtures.filter((f) => f.direction === 1 && f.pass).length,
          reversePassCount: fixtures.filter((f) => f.direction === -1 && f.pass).length,
          stuck: fixtures.filter((f) => f.stuck).length,
          fall: fixtures.filter((f) => f.fall).length,
          notReached: fixtures.filter((f) => !f.reached).length,
          targetClampedCount: fixtures.filter((f) => f.targetClamped).length,
          reasonsHistogram,
        },
        fixtures,
      }
    } finally { disposeRoute(rd) }
  } finally { await disposeScene(ctx) }
}

async function runQ09Stairs(): Promise<any> {
  const t0 = performance.now()
  const ctx = newScene()
  try {
    const rd = instantiateRoute(ctx.scene, 'stairs')
    try {
      const samples = buildPath(rd.route, rd.ramps)
      const sections = (state as any).stairSections || []
      if (!sections.length) throw new Error('stairSections not loaded (bootstrap must load stairs guide)')
      const out: any[] = []
      for (const sec of sections) {
        const upW = makeWalker(ctx.scene, rd.route, rd.ramps, samples, sec.fromM)
        let up: LegResult
        try { up = upW.leg(sec.toM, 1, null) } finally { upW.dispose() }
        const dnW = makeWalker(ctx.scene, rd.route, rd.ramps, samples, sec.toM)
        let down: LegResult
        try { down = dnW.leg(sec.fromM, -1, null) } finally { dnW.dispose() }
        const reasons: string[] = []
        for (const [name, leg] of [['up', up], ['down', down]] as Array<[string, LegResult]>) {
          if (!leg.reached) reasons.push(name + '_not_reached')
          if (leg.stuck) reasons.push(name + '_stuck')
          if (leg.fall) reasons.push(name + '_fall')
          if (leg.groundedRatio < 0.95) reasons.push(name + '_grounded_below_0.95')
        }
        if (up.maxNegativeDeltaY > 0.05 + 1e-9) reasons.push('up_y_not_monotonic_gt_0.05')
        out.push({
          id: sec.id, fromM: sec.fromM, toM: sec.toM, up, down,
          upwardMonotonicPass: up.maxNegativeDeltaY <= 0.05 + 1e-9,
          pass: reasons.length === 0, reasons,
        })
      }
      return {
        ms: Math.round(performance.now() - t0), count: out.length,
        pass: out.every((s) => s.pass),
        sections: out,
        aggregate: {
          passCount: out.filter((s) => s.pass).length,
          upPassCount: out.filter((s) => !s.reasons.some((r: string) => r.startsWith('up_')) && s.upwardMonotonicPass).length,
          downPassCount: out.filter((s) => !s.reasons.some((r: string) => r.startsWith('down_'))).length,
          ticks: out.reduce((a, s) => a + s.up.ticks + s.down.ticks, 0),
          reasonsHistogram: out.reduce((acc: Record<string, number>, s: any) => { for (const r of s.reasons as string[]) acc[r] = (acc[r] || 0) + 1; return acc }, {}),
        },
      }
    } finally { disposeRoute(rd) }
  } finally { await disposeScene(ctx) }
}

// ---------------------------------------------------------------------------
// Q-09 push fixtures: stairs rail (real docs) + street solid (synthetic face-on scene
// using a real street solid's box size; see note) 
// ---------------------------------------------------------------------------

async function runQ09Push(): Promise<any> {
  const t0 = performance.now()
  const out: any = { stairsRail: null, streetSolid: null, pass: false }
  {
    const ctx = newScene()
    try {
      const rd = instantiateRoute(ctx.scene, 'stairs')
      try {
        const samples = buildPath(rd.route, rd.ramps)
        let rail: any = null
        for (const d of rd.docs) for (const p of d.doc.proxies || []) if (p.id === 'stairs-00:box:guardrail-L-00') rail = p
        if (!rail) throw new Error('rail fixture proxy stairs-00:box:guardrail-L-00 not found')
        const [cx, cy, cz] = rail.shape.center
        const n0 = nearestOnPath(samples, cx, cz)
        const s0 = n0.s
        const railLat = n0.lateral
        const startLat = railLat + 0.62
        const start = pointAtS(rd.ramps, s0, startLat)
        if (!start) throw new Error('rail push: no ground at start')
        const pc = new PlayerController(ctx.scene, new Vector3(start.x, start.y + 0.08, start.z))
        try {
          let hint = nearestOnPath(samples, start.x, start.z).idx
          for (let i = 0; i < 12; i++) pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
          const ss: any = pc.snapshot(0, 0)
          const m0 = nearestOnPath(samples, ss.x, ss.z, hint)
          hint = m0.idx
          const yaw = Math.atan2(cx - ss.x, cz - ss.z)
          let snap: any = ss
          let groundedTicks = 0
          for (let i = 0; i < 120; i++) {
            snap = pc.step({ forward: 1, strafe: 0, run: false, jump: false, yaw })
            if (snap.grounded) groundedTicks += 1
          }
          const m1 = nearestOnPath(samples, snap.x, snap.z, hint)
          const lateralDisplacement = Math.abs(m1.lateral - m0.lateral)
          const railHalf = Number(rail.shape.halfExtents[0])
          const railInnerFaceAbs = Math.abs(railLat) - railHalf
          const centerWithinRailInner = Math.abs(m1.lateral) <= railInnerFaceAbs + 1e-9
          const pass = lateralDisplacement < 0.5 && centerWithinRailInner
          out.stairsRail = {
            railProxyId: rail.id, s: round(s0, 3), railLat: round(railLat, 3), startLat: round(m0.lateral, 3), endLat: round(m1.lateral, 3),
            railHalfThicknessM: railHalf, railInnerFaceAbsM: round(railInnerFaceAbs, 3),
            lateralDisplacementM: round(lateralDisplacement, 3), totalDisplacementM: round(Math.hypot(snap.x - ss.x, snap.z - ss.z), 3),
            groundedTicks, groundedFinal: snap.grounded, ticks: 120,
            pass, reasons: [...(lateralDisplacement < 0.5 ? [] : ['lateral_displacement_ge_0.5']), ...(centerWithinRailInner ? [] : ['center_beyond_rail_inner_face'])],
          }
        } finally { pc.dispose() }
      } finally { disposeRoute(rd) }
    } finally { await disposeScene(ctx) }
  }

  {
    // street solid push: a synthetic flat-ramp scene carrying a real street solid's box dimensions.
    // NOTE: on the staged street the ground ribbon is lats [-2.7, 2.7]; the nearest solid face to the
    // centreline is |lambda| ~3.17 (step), so a street solid cannot be reached from the ramp without
    // leaving ground. This scene therefore uses the exact halfExtents of a real street solid
    // (street-a:box:stall-R-02) and places it face-on in front of a flat ground strip.
    const ctx = newScene()
    try {
      const srcDoc = state.docs.get('street-a')
      const srcProxy: any = srcDoc ? (srcDoc.proxies || []).find((p: any) => p.id === 'street-a:box:stall-R-02') : null
      const half = srcProxy ? srcProxy.shape.halfExtents : [0.9, 0.55, 0.39]
      const halfZ = Number(half[2])
      const frontZ = 5 - halfZ // solid centre z=5
      const doc: any = {
        schemaVersion: 'collider-proxy-v1', cellId: 'b2-qa-q09-solid', routeId: 'b2-qa-fixture',
        s: [0, 12], units: 'm', overlapM: 1.2, generator: 'b2-w4-qa-fixture', portals: [],
        proxies: [
          qaRampProxy('q09:ramp:ground', { s: [0, 12], x: [0, 0], y: [0, 0], z: [0, 12], tx: [0, 0], tz: [1, 1] }, [-4, 0, 4], [0, 0, 0]),
          qaBoxProxy('q09:box:street-solid', 'solid', [0, half[1], 5], [half[0], half[1], half[2]], 0),
        ],
      }
      for (const p of doc.proxies) state.semanticByProxy.set(String(p.id), String(p.semantic))
      const inst = instantiateCollisionDocument(ctx.scene, doc)
      try {
        const startZ = frontZ - 0.55
        const pc = new PlayerController(ctx.scene, new Vector3(0, 0.08, startZ))
        try {
          for (let i = 0; i < 12; i++) pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
          let snap: any = pc.snapshot(0, 0)
          const ss = snap
          let groundedTicks = 0
          for (let i = 0; i < 120; i++) {
            snap = pc.step({ forward: 1, strafe: 0, run: false, jump: false, yaw: 0 })
            if (snap.grounded) groundedTicks += 1
          }
          const displacement = Math.hypot(snap.x - ss.x, snap.z - ss.z)
          const pass = displacement < 0.3 && ss.grounded === true && snap.grounded === true
          out.streetSolid = {
            sourceProxy: 'street-a:box:stall-R-02', syntheticScene: true,
            halfExtents: [half[0], half[1], half[2]], frontZ: round(frontZ, 3), startZ: round(startZ, 3),
            startX: 0, endZ: round(snap.z, 3), endX: round(snap.x, 3),
            displacementM: round(displacement, 3), groundedAfterSettle: ss.grounded, groundedFinal: snap.grounded,
            groundedTicks, ticks: 120, pass,
            reasons: [...(displacement < 0.3 ? [] : ['displacement_ge_0.3']), ...(snap.grounded && ss.grounded ? [] : ['not_grounded'])],
            note: 'street ground ribbon is lats [-2.7,2.7]; nearest solid face to centreline is |lambda|~3.17 (step), so no street solid is reachable from the ramp. This minimal scene places a real street solid box size face-on in front of a flat ramp.',
          }
        } finally { pc.dispose() }
      } finally { inst.dispose() }
    } finally { await disposeScene(ctx) }
  }
  out.pass = !!(out.stairsRail && out.stairsRail.pass && out.streetSolid && out.streetSolid.pass)
  out.ms = Math.round(performance.now() - t0)
  return out
}

// ---------------------------------------------------------------------------
// install window.__b2qa (never touches window.__openworld)
// ---------------------------------------------------------------------------

export const b2qaApi = {
  fixtureVersion: FIXTURE_VERSION,
  bootstrap,
  runQ05,
  runQ06,
  runQ08,
  runF07,
  runQ09Seams,
  runQ09Portals,
  runQ09Stairs,
  runQ09Push,
  stateInfo: () => ({ worldContentHash: state.worldContentHash, docs: state.docs.size, baseUrl: state.baseUrl, stairSections: ((state as any).stairSections || []).length }),
}

if (typeof window !== 'undefined') {
  window.__b2qa = b2qaApi as unknown as Record<string, unknown>
  // eslint-disable-next-line no-console
  console.log('[b2qa] fixture module loaded', FIXTURE_VERSION)
}
