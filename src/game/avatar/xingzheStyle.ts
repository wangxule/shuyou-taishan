/**
 * 泰山行者 styling for the Rocketbox realistic avatar:
 *   - procedural straw hat (斗笠) attached to the head bone,
 *   - simulated travel cloak (披风, see Cloak.ts) with a painted cloth texture.
 * Both are pure procedural geometry/textures — no extra downloads.
 */
import * as THREE from 'three'
import type { AvatarController } from './AvatarController'
import { Cloak } from './Cloak'

export interface XingzheStyle {
  hat: THREE.Group | null
  cloak: Cloak
}

/** Painted cloth texture: deep pine-green weave, gold hem, 泰 emblem on the back. */
export function makeCloakTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 768
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#1d3d32')
  grad.addColorStop(0.55, '#173328')
  grad.addColorStop(1, '#0d211b')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // woven twill
  ctx.lineWidth = 1
  for (let i = -H; i < W + H; i += 5) {
    ctx.strokeStyle = 'rgba(220, 240, 215, 0.035)'
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i + H * 0.55, H)
    ctx.stroke()
  }
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * W
    const y = Math.random() * H
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 2)
  }

  // gold border + hem
  ctx.strokeStyle = '#c9a45f'
  ctx.lineWidth = 5
  ctx.strokeRect(14, 14, W - 28, H - 28)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(201, 164, 95, 0.65)'
  ctx.strokeRect(24, 24, W - 48, H - 48)
  ctx.fillStyle = '#c9a45f'
  ctx.fillRect(36, H - 58, W - 72, 5)
  ctx.fillStyle = 'rgba(201, 164, 95, 0.5)'
  ctx.fillRect(36, H - 46, W - 72, 1.5)

  // corner cloud curls
  ctx.strokeStyle = 'rgba(201, 164, 95, 0.8)'
  ctx.lineWidth = 3
  for (const [cx, cy, sx, sy] of [
    [46, 52, 1, 1],
    [W - 46, 52, -1, 1],
    [46, H - 92, 1, -1],
    [W - 46, H - 92, -1, -1],
  ] as const) {
    ctx.beginPath()
    ctx.arc(cx + 14 * sx, cy + 8 * sy, 13, Math.PI * 0.2, Math.PI * 1.45)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx + 30 * sx, cy + 18 * sy, 9, Math.PI * 0.2, Math.PI * 1.45)
    ctx.stroke()
  }

  // emblem: double gold ring around 泰
  const cx = W / 2
  const cy = 286
  ctx.beginPath()
  ctx.arc(cx, cy, 104, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(6, 16, 13, 0.55)'
  ctx.fill()
  ctx.strokeStyle = '#d3ae69'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 88, 0, Math.PI * 2)
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(211, 174, 105, 0.7)'
  ctx.stroke()
  ctx.fillStyle = '#e0bc78'
  ctx.font = '700 122px "KaiTi", "STKaiti", "Noto Serif SC", "SimSun", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('泰', cx, cy + 3)
  ctx.font = '500 28px "KaiTi", "STKaiti", "SimSun", serif'
  ctx.fillStyle = 'rgba(224, 188, 120, 0.82)'
  ctx.fillText('行  者', cx, 436)
  ctx.fillStyle = 'rgba(224, 188, 120, 0.55)'
  ctx.font = '500 20px "KaiTi", "STKaiti", "SimSun", serif'
  ctx.fillText('· 云 阶 ·', cx, 480)

  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeStrawHat(avatar: AvatarController): THREE.Group | null {
  const rocketboxHead = avatar.model.getObjectByName('Bip01_Head') ?? avatar.model.getObjectByName('Bip01 Head')
  const head = rocketboxHead ?? avatar.model.getObjectByName('head')
  if (!head) return null
  const isRocketbox = !!rocketboxHead
  avatar.root.updateMatrixWorld(true)
  const headPos = new THREE.Vector3()
  head.getWorldPosition(headPos)

  const hat = new THREE.Group()
  hat.name = 'XingzheStrawHat'
  const straw = new THREE.MeshStandardMaterial({ color: 0xc9a45f, roughness: 0.96, metalness: 0 })
  const strawDark = new THREE.MeshStandardMaterial({ color: 0x8f6f3c, roughness: 0.95, metalness: 0 })
  const cord = new THREE.MeshStandardMaterial({ color: 0x6f2f22, roughness: 0.85, metalness: 0 })

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.28, 24, 1, false), straw)
  cone.position.y = 0.14
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.548, 0.022, 7, 30), strawDark)
  brim.rotation.x = Math.PI / 2
  brim.position.y = 0.012
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 7, 22), cord)
  band.rotation.x = Math.PI / 2
  band.position.y = 0.2
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), strawDark)
  knob.position.y = 0.29
  for (const m of [cone, brim, band, knob]) {
    m.castShadow = true
    m.receiveShadow = true
    hat.add(m)
  }

  if (isRocketbox) {
    // human head: crown base just above the skull, hat ~0.68 m wide
    hat.position.set(headPos.x, headPos.y + 0.155, headPos.z + 0.01)
    hat.scale.setScalar(0.58)
    hat.rotation.set(0.035, 0.35, 0.02)
  } else {
    // legacy KayKit chibi rig
    hat.position.set(headPos.x, avatar.root.position.y + headPos.y + 0.55, headPos.z)
    hat.rotation.set(0.08, 0.4, 0.03)
  }
  hat.updateMatrixWorld(true)
  head.attach(hat)
  return hat
}

/** Attach the straw hat and the simulated cloak to the avatar. Idempotent-ish: call once. */
export function dressXingzhe(avatar: AvatarController): XingzheStyle {
  const hat = makeStrawHat(avatar)
  const cloak = new Cloak(avatar, { texture: makeCloakTexture() })
  avatar.cloak = cloak
  return { hat, cloak }
}

/** Remove the cloak and hat created by dressXingzhe. */
export function undressXingzhe(style: XingzheStyle): void {
  style.hat?.removeFromParent()
  style.cloak.dispose()
}