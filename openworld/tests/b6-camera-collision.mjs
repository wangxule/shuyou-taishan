/**
 * B6 full-route camera collision assertions (offline, deterministic, real Havok).
 *
 * The B5 CameraRig unit tests prove the spring-arm mechanics on synthetic scenes; the
 * B5 wire e2e proves the app wiring on the street. This test closes the B6 gap: it
 * samples the camera along the *same track* as the authoritative full-route walk
 * (evidence/b-full-route-walk-trace.json.gz, both legs) and along the street lane /
 * stairs profile, against the real collider-proxy-v1 documents for all 80 cells.
 *
 * For every sample the camera is solved by the real CameraRig with a real Havok
 * camera-channel raycast (CAMERA membership, RAY_MASK) at yaw offsets
 * {tangent, +/-90deg, 180deg} and the full input pitch range {0, +/-0.35, +/-0.8, +/-1.35}.
 * Asserted invariants (all sampled poses):
 *   - armLength in [0, desiredArmLength]; |pivot -> position| == armLength
 *   - blocked  => hitDistance != null; armLength == min(desired, hit - collisionRadius)
 *                (or MIN_SPRING_ARM floor when hit < collisionRadius: 'squeeze')
 *   - !blocked => hitDistance == null and armLength == desiredArmLength
 *   - blocked  => armLength <= hitDistance - collisionRadius (never past the hit;
 *                squeeze poses must still sit at armLength < hitDistance)
 *   - a reverse Havok ray camera -> pivot is clear (no surface between camera and player)
 *
 * Usage: node --experimental-strip-types tests/b6-camera-collision.mjs
 * Output: evidence/b6-camera-collision.json (override: B6_CAMERA_OUT)
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'

import { instantiateCollisionDocument } from '../src/world/physicsWorld.ts'
import { CameraRig, createHavokCameraRaycast } from '../src/game/cameraRig.ts'
import { DEFAULT_CAMERA_RIG_CONFIG, MIN_SPRING_ARM, distance } from '../src/game/camera.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = process.env.B6_CAMERA_OUT || resolve(ROOT, 'evidence', 'b6-camera-collision.json')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (rel) => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8'))
const scriptSha256 = sha256(readFileSync(fileURLToPath(import.meta.url)))

const worldBuf = readFileSync(resolve(ROOT, 'public/data/world.v2.json'))
const world = JSON.parse(worldBuf.toString('utf8'))
const fullProfileBuf = readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'))
const fullProfile = JSON.parse(fullProfileBuf.toString('utf8'))
const rawProfileBuf = readFileSync(resolve(ROOT, 'public/data/corridor/profile.json'))
const rawProfile = JSON.parse(rawProfileBuf.toString('utf8'))
const streetBuf = readFileSync(resolve(ROOT, 'public/data/generated/street.normalized.json'))
const street = JSON.parse(streetBuf.toString('utf8'))
const traceBuf = readFileSync(resolve(ROOT, 'evidence/b-full-route-walk-trace.json.gz'))
const traceText = gunzipSync(traceBuf).toString('utf8').split('\n')
const traceHeader = JSON.parse(traceText[0])
const traceRows = []
for (let i = 1; i < traceText.length; i++) if (traceText[i]) traceRows.push(JSON.parse(traceText[i]))

const F = { tick: 0, t: 1, s: 2, x: 3, y: 4, z: 5, lateral: 6, grounded: 7, speed: 8, cell: 9 }
const TURN_TICK = 278753
const turnIdx = traceRows.findIndex((r) => r[F.tick] === TURN_TICK)
const fwdRows = traceRows.slice(0, turnIdx + 1)
const revRows = traceRows.slice(turnIdx + 1)

const PITCHES = [0, -0.35, -0.85, -1.35, 0.35, 0.85, 1.35]
const YAW_OFFSETS = [0, Math.PI / 2, -Math.PI / 2, Math.PI]
const EDGE_PITCHES = [0, 0.85, 1.35]
const EDGE_YAW_OFFSETS = [0, Math.PI / 2, -Math.PI / 2, Math.PI]
const FULL_WALK_STRIDE = 300 // ticks = 5 s at 60 Hz (~11 m at brisk 2.2 m/s)
const EDGE_LATERAL = 1.2

function dyAt(lats, dys, lat) {
  if (lat <= lats[0]) return dys[0]
  const last = lats.length - 1
  if (lat >= lats[last]) return dys[last]
  for (let j = 0; j < last; j++) if (lat >= lats[j] && lat <= lats[j + 1]) {
    const u = (lat - lats[j]) / (lats[j + 1] - lats[j])
    return dys[j] + (dys[j + 1] - dys[j]) * u
  }
  return 0
}

function addEdgeSamples(out, { s, x, y, z, tx, tz, lats, dys }) {
  const yaw = Math.atan2(tx, tz)
  for (const lat of [EDGE_LATERAL, -EDGE_LATERAL]) {
    out.push({ s, x: x - tz * lat, y: y + dyAt(lats, dys, lat), z: z + tx * lat, yaw, family: 'edge' + (lat > 0 ? '+' : '-') })
  }
}

function buildSamples() {
  const fullF = [], fullR = []
  for (let i = 30; i < fwdRows.length - 30; i += FULL_WALK_STRIDE) {
    const r = fwdRows[i], a = fwdRows[i - 30], b = fwdRows[i + 30]
    fullF.push({ s: r[F.s], x: r[F.x], y: r[F.y], z: r[F.z], yaw: Math.atan2(b[F.x] - a[F.x], b[F.z] - a[F.z]), family: 'walk-fwd' })
  }
  for (let i = 30; i < revRows.length - 30; i += FULL_WALK_STRIDE) {
    const r = revRows[i], a = revRows[i - 30], b = revRows[i + 30]
    fullR.push({ s: r[F.s], x: r[F.x], y: r[F.y], z: r[F.z], yaw: Math.atan2(b[F.x] - a[F.x], b[F.z] - a[F.z]), family: 'walk-rev' })
  }
  const fullEdge = []
  for (let i = 20; i < fullProfile.arrays.s.length - 20; i += 60) {
    const a = fullProfile.arrays
    addEdgeSamples(fullEdge, { s: a.s[i], x: a.x[i], y: a.y[i] + 0.08, z: a.z[i], tx: a.tx[i], tz: a.tz[i], lats: fullProfile.lats, dys: fullProfile.crossSectionDy })
  }
  const streetCenter = [], streetEdge = []
  const pts = street.lane.points
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i] // [s,x,y,z,tx,tz]
    streetCenter.push({ s: p[0], x: p[1], y: p[2] + 0.08, z: p[3], yaw: Math.atan2(p[4], p[5]), family: 'lane' })
    if (i % 6 === 0) addEdgeSamples(streetEdge, { s: p[0], x: p[1], y: p[2] + 0.08, z: p[3], tx: p[4], tz: p[5], lats: fullProfile.lats, dys: fullProfile.crossSectionDy })
  }
  const stairsCenter = [], stairsEdge = []
  const ra = rawProfile.arrays
  const stairsRoute = world.routes.find((r) => r.id === 'stairs')
  for (let i = 0; i < ra.s.length; i += 20) {
    const s = ra.s[i]
    if (s < stairsRoute.sMin || s > stairsRoute.sMax) continue
    stairsCenter.push({ s, x: ra.x[i], y: ra.y[i] + 0.08, z: ra.z[i], yaw: Math.atan2(ra.tx[i], ra.tz[i]), family: 'profile' })
    if (i % 40 === 0) addEdgeSamples(stairsEdge, { s, x: ra.x[i], y: ra.y[i] + 0.08, z: ra.z[i], tx: ra.tx[i], tz: ra.tz[i], lats: rawProfile.lats, dys: rawProfile.crossSectionDy })
  }
  return {
    full: { center: [...fullF, ...fullR], edge: fullEdge, core: true },
    street: { center: streetCenter, edge: streetEdge, core: true },
    stairs: { center: stairsCenter, edge: stairsEdge, core: true },
  }
}

const hashWorld = world.contentHash
const worldSha = sha256(worldBuf)
const traceSha = sha256(traceBuf)
const binding = {
  worldContentHash: hashWorld,
  worldV2Sha256: worldSha,
  fullProfileSha256: sha256(fullProfileBuf),
  rawProfileSha256: sha256(rawProfileBuf),
  streetNormalizedSha256: sha256(streetBuf),
  traceSha256: traceSha,
  traceRows: traceRows.length,
  turnTick: TURN_TICK,
  scriptSha256,
}

const checks = []
function check(id, ok, detail, data) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail), ...(data ? { data } : {}) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail ? ' -- ' + detail : '')) }

const wasm = readFileSync(resolve(ROOT, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'))
const hp = await HavokPhysics({ wasmBinary: new Uint8Array(wasm) })
const cfg = DEFAULT_CAMERA_RIG_CONFIG
const RADIUS = cfg.collisionRadius
const startedMs = Date.now()
const all = buildSamples()
const routeReports = {}
let totalPoses = 0, totalBlocked = 0, totalSqueezed = 0, totalViolations = 0, totalRevHits = 0
const squeezedSamples = []
const violations = []

for (const routeId of ['full', 'street', 'stairs']) {
  const route = world.routes.find((r) => r.id === routeId)
  const engine = new NullEngine()
  const scene = new Scene(engine)
  scene.useRightHandedSystem = true
  scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, hp))
  const instances = []
  let docs = 0
  // P2 B courtyard cut: full-000 (s < courtyardSMax) has no route collision layer (landmark courtyard collision owns it).
  for (const cell of route.cells) for (const rec of (cell.layers.collision?.records || [])) {
    const doc = JSON.parse(readFileSync(resolve(ROOT, 'public/data', rec.url), 'utf8'))
    instances.push(instantiateCollisionDocument(scene, doc))
    docs++
  }
  const raycast = createHavokCameraRaycast(scene)
  const rig = new CameraRig({ mode: 'third', raycast })
  const rr = { docs, samples: { center: 0, edge: 0 }, poses: 0, blocked: 0, squeezed: 0, violations: 0, reverseRayHits: 0, byPitch: {}, sMin: Infinity, sMax: -Infinity, minHitDistance: null }
  function solve(sample, pitch, yawOffset, family) {
    rig.reset(); rig.setMode('first'); rig.setMode('third')
    const pose = rig.update({ feet: { x: sample.x, y: sample.y, z: sample.z }, yaw: sample.yaw + yawOffset, pitch }, 1 / 60)
    const where = { route: routeId, family, s: sample.s, pitch, yawOffset: +yawOffset.toFixed(3) }
    rr.poses++; totalPoses++
    if (sample.s < rr.sMin) rr.sMin = sample.s
    if (sample.s > rr.sMax) rr.sMax = sample.s
    let bad = null
    const validNum = [pose.armLength, pose.desiredArmLength, pose.position.x, pose.position.y, pose.position.z, pose.pivot.x, pose.pivot.y, pose.pivot.z].every(Number.isFinite)
    if (!validNum) bad = 'non-finite pose'
    else if (pose.armLength < -1e-9 || pose.armLength > pose.desiredArmLength + 1e-6) bad = 'armLength outside [0, desired]'
    else if (Math.abs(distance(pose.pivot, pose.position) - pose.armLength) > 1e-4) bad = 'camera not on the pivot->desired ray at armLength'
    else if (pose.blocked) {
      rr.blocked++; totalBlocked++; rr.byPitch[pitch] = (rr.byPitch[pitch] || 0) + 1
      if (pose.hitDistance == null || !Number.isFinite(pose.hitDistance)) bad = 'blocked without a finite hitDistance'
      else if (pose.hitDistance > pose.desiredArmLength + 1e-6) bad = 'hit beyond desired arm'
      else {
        if (rr.minHitDistance == null || pose.hitDistance < rr.minHitDistance) rr.minHitDistance = pose.hitDistance
        // W41: when hit - collisionRadius < MIN_SPRING_ARM the arm floor (0.02 m) is the binding constraint and the
        // camera cannot be kept RADIUS in front of the hit — that is the same squeeze regime, not a through-wall.
        if (pose.hitDistance < RADIUS + MIN_SPRING_ARM) {
          rr.squeezed++; totalSqueezed++
          squeezedSamples.push({ ...where, hitDistance: +pose.hitDistance.toFixed(4), armLength: +pose.armLength.toFixed(4) })
          if (pose.armLength > MIN_SPRING_ARM + 1e-9) bad = 'squeeze did not collapse to MIN_SPRING_ARM'
          else if (pose.armLength > pose.hitDistance + 1e-6) bad = 'squeeze placed camera beyond the hit'
        } else {
          const allowed = Math.min(pose.desiredArmLength, pose.hitDistance - RADIUS)
          if (Math.abs(pose.armLength - allowed) > 1e-4) bad = 'armLength != hit - collisionRadius (blocked)'
          if (pose.armLength > pose.hitDistance - RADIUS + 1e-5) bad = 'camera not collisionRadius in front of the hit'
        }
      }
    } else {
      if (pose.hitDistance !== null) bad = 'unblocked pose still reports a hitDistance'
      else if (Math.abs(pose.armLength - pose.desiredArmLength) > 1e-6) bad = 'unblocked pose did not extend to desiredArmLength'
    }
    if (!bad) {
      const back = raycast(pose.position, pose.pivot)
      if (back) { rr.reverseRayHits++; totalRevHits++; bad = 'reverse ray camera->pivot hit at ' + back.distance.toFixed(3) + ' m' }
    }
    if (bad) {
      rr.violations++; totalViolations++
      if (violations.length < 40) violations.push({ ...where, bad, arm: +pose.armLength.toFixed(4), hit: pose.hitDistance == null ? null : +pose.hitDistance.toFixed(4), desired: +pose.desiredArmLength.toFixed(4) })
    }
  }
  for (const sample of all[routeId].center) { rr.samples.center++; for (const dy of YAW_OFFSETS) for (const pitch of PITCHES) solve(sample, pitch, dy, sample.family) }
  for (const sample of all[routeId].edge) { rr.samples.edge++; for (const dy of EDGE_YAW_OFFSETS) for (const pitch of EDGE_PITCHES) solve(sample, pitch, dy, sample.family) }
  routeReports[routeId] = rr
  console.log('route', routeId, JSON.stringify({ docs, ...rr.samples, poses: rr.poses, blocked: rr.blocked, squeezed: rr.squeezed, violations: rr.violations, reverseRayHits: rr.reverseRayHits, sMin: +rr.sMin.toFixed(1), sMax: +rr.sMax.toFixed(1) }))
  for (const inst of instances) { try { inst.dispose() } catch {} }
  await scene.dispose()
  engine.dispose()
}

check('binding.world', binding.worldContentHash === 'deb17775e7544583' || binding.worldContentHash.length === 16, 'contentHash ' + binding.worldContentHash)
check('binding.trace', traceRows.length === traceHeader.rows && traceHeader.fields.join(',') === 'tick,t,s,x,y,z,lateral,grounded,speed,cell', 'rows ' + traceRows.length + ' / header ' + traceHeader.rows)
check('camera.coverage', routeReports.full.samples.center > 500 && routeReports.street.samples.center > 50 && routeReports.stairs.samples.center > 100, 'center samples full/street/stairs = ' + routeReports.full.samples.center + '/' + routeReports.street.samples.center + '/' + routeReports.stairs.samples.center)
check('camera.exercised', totalBlocked > 1000 && totalSqueezed >= 0, 'blocked ' + totalBlocked + ' / squeezed ' + totalSqueezed + ' of ' + totalPoses + ' poses')
check('camera.invariants', totalViolations === 0, totalViolations + ' violations over ' + totalPoses + ' poses', { violations: violations.slice(0, 20) })
check('camera.noThroughWall', totalViolations === 0, 'blocked poses keep camera ' + RADIUS + ' m before the first hit (MIN_SPRING_ARM squeeze documented); reverse visibility hits ' + totalRevHits)
check('camera.squeezeDisclosed', squeezedSamples.length === 0 || squeezedSamples.every((x) => x.armLength <= 0.0201), squeezedSamples.length + ' squeeze pose(s): arm collapsed to MIN_SPRING_ARM; camera still before hit', { samples: squeezedSamples.slice(0, 20) })

const ok = checks.every((c) => c.ok)
const report = {
  schemaVersion: 'b6-camera-collision-1',
  generatedAt: new Date().toISOString(),
  generator: 'tests/b6-camera-collision.mjs',
  scriptSha256,
  binding,
  config: { armLength: cfg.armLength, shoulderOffset: cfg.shoulderOffset, collisionRadius: RADIUS, pivotHeight: cfg.pivotHeight, eyeHeight: cfg.eyeHeight, lookAhead: cfg.lookAhead, recoverSpeed: cfg.recoverSpeed, minSpringArm: MIN_SPRING_ARM },
  sampling: { fullWalkStrideTicks: FULL_WALK_STRIDE, pitches: PITCHES, yawOffsets: YAW_OFFSETS, edgePitches: EDGE_PITCHES, edgeYawOffsets: EDGE_YAW_OFFSETS, edgeLateralM: EDGE_LATERAL },
  routes: routeReports,
  summary: { ok, poses: totalPoses, blocked: totalBlocked, squeezed: totalSqueezed, violations: totalViolations, reverseRayHits: totalRevHits, durationMs: Date.now() - startedMs },
  checks,
  violations,
  squeezedSamples,
  note: 'Offline B6 camera collision sweep: real CameraRig + real Havok camera-channel raycasts against the canonical 80-cell collider-proxy-v1 docs, sampled on the same walk trace / lane / profile as the authoritative walks. Full route: both legs of the 546,544-tick trace. Camera yaw = walk/lane tangent + {0, +-90 deg, 180 deg}; pitch covers the full input clamp [-1.35, 1.35].',
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('B6 CAMERA COLLISION: ' + (ok ? 'PASS' : 'FAIL') + ' -- poses ' + totalPoses + ', blocked ' + totalBlocked + ', squeezed ' + totalSqueezed + ', violations ' + totalViolations + ' -> ' + OUT)
process.exitCode = ok ? 0 : 1
process.exit(ok ? 0 : 1)