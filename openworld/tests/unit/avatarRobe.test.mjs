/**
 * avatarRobe — 中国古典长袍 / classical cross-collar robe geometry + weights + painter.
 * node:test only (no DOM / Babylon); the painter test uses a fake 2D context.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AVATAR_ROBE_LAYOUT_HEIGHT_M,
  AVATAR_ROBE_RINGS,
  AVATAR_ROBE_SEGMENTS,
  AVATAR_ROBE_SKIN_BONES,
  AVATAR_BACKCOVER_SEGMENTS,
  AVATAR_BACKCOVER_MESH_NAME,
  avatarRobeVertexWeights,
  buildAvatarBackCoverGeometry,
  buildAvatarRobeGeometry,
  paintAvatarRobeTexture,
} from '../../src/game/avatarRobe.ts'

test('robe: 14x24 lathe geometry — 336 vertices / 624 triangles, top 1.52 → hem 0.11', () => {
  const g = buildAvatarRobeGeometry()
  assert.equal(AVATAR_ROBE_LAYOUT_HEIGHT_M, 1.75)
  assert.equal(AVATAR_ROBE_SEGMENTS, 24)
  assert.equal(AVATAR_ROBE_RINGS.length, 14)
  assert.equal(g.vertexCount, 14 * 24)
  assert.equal(g.triangleCount, 13 * 24 * 2)
  assert.equal(g.positions.length, g.vertexCount * 3)
  assert.equal(g.uvs.length, g.vertexCount * 2)
  assert.equal(g.indices.length, g.triangleCount * 3)
  assert.equal(g.topY, 1.52)
  assert.equal(g.bottomY, 0.11)
  // symmetric left/right; front at +Z (centre column θ=0), back at -Z
  for (let i = 0; i < g.vertexCount; i++) {
    const x = g.positions[i * 3], z = g.positions[i * 3 + 2]
    assert.ok(Number.isFinite(x) && Number.isFinite(z))
    assert.ok(Math.abs(x) <= 0.56)
  }
  const mid = 12 // θ=0 → front centre of the top ring
  assert.ok(g.positions[mid * 3 + 2] > 0.06, 'front centre is +Z')
  // hem flare: bottom rows wider than the waist (legs stay inside)
  let hemMaxX = 0, hemMinZ = 0, hemMaxZ = 0
  for (let j = 0; j < 24; j++) {
    const i = 13 * 24 + j
    hemMaxX = Math.max(hemMaxX, Math.abs(g.positions[i * 3]))
    hemMinZ = Math.min(hemMinZ, g.positions[i * 3 + 2])
    hemMaxZ = Math.max(hemMaxZ, g.positions[i * 3 + 2])
  }
  assert.ok(hemMaxX >= 0.5, 'hem half width ' + hemMaxX)
  assert.ok(hemMaxZ >= 0.6, 'hem front reach ' + hemMaxZ)
  assert.ok(hemMinZ <= -0.35, 'hem back reach ' + hemMinZ)
  // UV: u wraps 0..1, v=1 at collar (top), 0 at hem
  assert.equal(g.uvs[1], 1)
  assert.ok(Math.abs(g.uvs[(g.vertexCount - 1) * 2 + 1]) < 1e-6)
  // unit normals
  for (let i = 0; i < g.vertexCount; i++) assert.ok(Math.abs(Math.hypot(g.normals[i * 3], g.normals[i * 3 + 1], g.normals[i * 3 + 2]) - 1) < 1e-5)
})

test('robe weights: spine chain for the torso, pelvis-only skirt (no thigh split), sums to 1', () => {
  for (const n of AVATAR_ROBE_SKIN_BONES) assert.ok(typeof n === 'string' && n.startsWith('Bip01 '))
  const at = (y) => avatarRobeVertexWeights(y, 0.2)
  assert.deepEqual(at(1.5).map((v) => v.name), ['Bip01 Spine2'])
  const upper = at(1.15)
  assert.ok(upper.some((v) => v.name === 'Bip01 Spine2') && upper.some((v) => v.name === 'Bip01 Spine1'))
  const waist = at(0.9)
  assert.ok(waist.some((v) => v.name === 'Bip01 Spine') && waist.some((v) => v.name === 'Bip01 Pelvis'))
  for (const y of [1.5, 1.3, 1.15, 1.0, 0.9, 0.8, 0.5, 0.2]) {
    const w = avatarRobeVertexWeights(y, 0.14)
    assert.ok(w.length >= 1 && w.length <= 3)
    assert.ok(Math.abs(w.reduce((s, v) => s + v.w, 0) - 1) < 1e-9, 'weights sum at y=' + y)
    assert.ok(w.every((v) => v.w > 0))
  }
  // the wide skirt just hangs from the pelvis (thigh-split skinning tore it open during run)
  assert.deepEqual(at(0.5).map((v) => v.name), ['Bip01 Pelvis'])
  assert.deepEqual(at(0.11).map((v) => v.name), ['Bip01 Pelvis'])
})

test('robe painter: draws cross-collar bands, sash, hem band and pleats on a 2D context', () => {
  const fills = []; const strokes = []; const stops = []; let created = 0
  const gradient = { addColorStop: (at, color) => stops.push([at, color]) }
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '',
    createLinearGradient() { created++; return gradient },
    fillRect(...a) { fills.push(a) },
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() { strokes.push(ctx.strokeStyle) },
    arc() {}, ellipse() {}, fill() { fills.push(['fill']) },
  }
  paintAvatarRobeTexture(ctx, 1024, 1024)
  assert.ok(created >= 1 && stops.length >= 2)
  assert.ok(fills.length >= 10, 'fills=' + fills.length)
  assert.ok(strokes.length >= 10, 'strokes=' + strokes.length)
  assert.ok(strokes.includes('#1e3a4c') || strokes.includes('#223d55'), 'indigo collar/sash paint used')
  assert.ok(fills.some((a) => a[1] === 0 && a[3] === 1024), 'background gradient fill')
})

test('cloak back cover: 9x10 back-arc sheet covers ~±69° around the back and reaches the ankles', () => {
  const g = buildAvatarBackCoverGeometry()
  assert.equal(AVATAR_BACKCOVER_SEGMENTS, 10)
  assert.equal(g.vertexCount, 9 * 10)
  assert.equal(g.triangleCount, 8 * 9 * 2)
  assert.ok(AVATAR_BACKCOVER_MESH_NAME.startsWith('XingzheCloak'))
  assert.equal(g.topY, 1.46)
  assert.equal(g.bottomY, 0.08)
  // column centres on -Z (the back); arc edges come around to both flanks, never to +Z front
  const c = ( 4 * 0 ) // just to keep equations readable
  let maxZ = -9, minX = 9, maxX = -9
  for (let i = 0; i < g.vertexCount; i++) { maxZ = Math.max(maxZ, g.positions[i * 3 + 2]); minX = Math.min(minX, g.positions[i * 3]); maxX = Math.max(maxX, g.positions[i * 3]) }
  assert.ok(maxZ < 0, 'the whole liner stays behind the body (maxZ=' + maxZ + ')')
  assert.ok(minX < -0.4 && maxX > 0.4, 'wide enough to cover both flanks: ' + minX + '..' + maxX)
  const bottomCenter = 8 * 10 + 5 // middle column of the hem ring
  assert.ok(g.positions[bottomCenter * 3 + 2] < -0.25, 'hem centre hangs behind: ' + g.positions[bottomCenter * 3 + 2])
})
