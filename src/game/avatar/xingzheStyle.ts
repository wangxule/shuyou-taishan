/**
 * 泰山行者 styling on top of the CC0 KayKit rig: a procedural straw hat
 * (斗笠) attached to the `head` bone so it follows the idle/walk/run clips.
 * Pure geometry, no external assets; adds the "行者" read to the hooded rogue.
 */
import * as THREE from 'three'
import type { AvatarController } from './AvatarController'

/** Attach a straw hat to the rig's head bone. Returns the hat group (null when no head bone). */
export function dressXingzhe(avatar: AvatarController): THREE.Group | null {
  const head = avatar.model.getObjectByName('head')
  if (!head) return null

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

  // World placement: crown sits just above the hood (rig normalised to 1.72 m).
  hat.position.set(headPos.x, avatar.root.position.y + headPos.y + 0.55, headPos.z)
  hat.rotation.set(0.08, 0.4, 0.03)
  hat.updateMatrixWorld(true)
  head.attach(hat)
  return hat
}
