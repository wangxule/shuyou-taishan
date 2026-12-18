/** Tai'an city base: satellite-derived urban massing (instanced blocks) plus warm city lights for dawn/dusk. */
import * as THREE from 'three'
import { terrainFrame } from '../geo'
import { localToSatelliteUv, sampleGrandTerrainHeight } from './terrain'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'
import type { GrandAnchor } from './anchors'

export interface GrandCityStats {
  buildings: number
  lights: number
}

export interface GrandCity {
  group: THREE.Group
  stats: GrandCityStats
  /** 0 = daylight (lights hidden), 1 = full night glow. */
  setLightStrength: (strength: number) => void
  dispose: () => void
}

interface UrbanMask {
  size: number
  data: Uint8Array
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Classify city pixels from the satellite image: bright, low-greenness = built-up. */
function buildUrbanMask(image: CanvasImageSource | null): UrbanMask | null {
  if (!image) return null
  try {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, size, size)
    const pixels = ctx.getImageData(0, 0, size, size).data
    const mask = new Uint8Array(size * size)
    for (let i = 0; i < size * size; i++) {
      const r = pixels[i * 4]
      const g = pixels[i * 4 + 1]
      const b = pixels[i * 4 + 2]
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const green = g - (r + b) / 2
      if (lum > 78 && green < 10) mask[i] = 1
    }
    return { size, data: mask }
  } catch {
    return null
  }
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.22, 'rgba(255,240,205,0.86)')
    gradient.addColorStop(0.55, 'rgba(255,214,150,0.28)')
    gradient.addColorStop(1, 'rgba(255,200,120,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

interface Building {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  rot: number
  color: THREE.Color
}

interface CityLight {
  x: number
  y: number
  z: number
  color: THREE.Color
}

const BUILDING_COLORS = ['#9c9788', '#8e8b81', '#aaa392', '#85877f', '#a19882', '#7c7e78', '#96907e']

/** Build the city massing + light layer from the satellite image's urban pixels. */
export function createGrandCity(args: {
  terrain: TerrainData
  world: WorldData
  corners: TerrainCorners | null
  image: CanvasImageSource | null
  anchors: GrandAnchor[]
}): GrandCity {
  const { terrain, world, corners, image, anchors } = args
  const group = new THREE.Group()
  group.name = 'GrandCity'
  const frame = terrainFrame(world)
  const mask = buildUrbanMask(image)
  const rand = mulberry32(0x51a7a2)
  const buildings: Building[] = []
  const lights: CityLight[] = []
  const capBuildings = 3200
  const capLights = 3600
  const step = 70
  const exclusion = anchors.map((anchor) => ({
    x: anchor.x,
    z: anchor.z,
    r: anchor.id === 'daimiao' ? 370 : 70,
  }))
  const palette = BUILDING_COLORS.map((hex) => new THREE.Color(hex))
  const lightWarm = new THREE.Color('#ffd08a')
  const lightCool = new THREE.Color('#e9f0ff')

  for (let z = frame.zMin + 40; z < frame.zMax; z += step) {
    for (let x = frame.xMin + 40; x < frame.xMax; x += step) {
      const jx = x + (rand() - 0.5) * 46
      const jz = z + (rand() - 0.5) * 46
      const r1 = rand()
      const r2 = rand()
      const r3 = rand()
      const r4 = rand()
      const r5 = rand()
      const r6 = rand()
      let urban = false
      if (mask) {
        const [u, v] = localToSatelliteUv(world, corners, jx, jz)
        const px = Math.min(mask.size - 1, Math.max(0, Math.floor(u * mask.size)))
        const py = Math.min(mask.size - 1, Math.max(0, Math.floor(v * mask.size)))
        urban = mask.data[py * mask.size + px] === 1
      } else {
        urban = jz > -4200 && jz < frame.zMax && jx > frame.xMin
      }
      if (!urban) continue
      const ground = sampleGrandTerrainHeight(terrain, world, corners, jx, jz)
      if (ground > 430) continue
      let excluded = false
      for (const ex of exclusion) {
        if (Math.hypot(jx - ex.x, jz - ex.z) < ex.r) {
          excluded = true
          break
        }
      }
      if (excluded) continue

      // Warm street lights: scattered over the same urban pixels, independent of the block density.
      if (r1 < 0.1 && lights.length < capLights) {
        const cool = r3 < 0.12
        lights.push({
          x: jx + (r4 - 0.5) * 50,
          y: ground + 5 + r5 * 48,
          z: jz + (r6 - 0.5) * 50,
          color: (cool ? lightCool : lightWarm).clone().multiplyScalar(0.72 + r2 * 0.5),
        })
      }

      if (r2 > 0.125 || buildings.length >= capBuildings) continue
      const dc = Math.hypot(jx, jz)
      let height = 5 + r3 * 9
      if (r4 < 0.18) height = 12 + r5 * 13
      if (r5 < 0.03) height = 26 + r6 * 22
      if (dc < 2600) height *= 1.2
      const w = 10 + r5 * 18
      const d = 10 + r4 * 18
      const color = palette[Math.floor(r6 * palette.length) % palette.length].clone()
      color.multiplyScalar(0.86 + r3 * 0.26)
      buildings.push({
        x: jx,
        y: ground + height / 2 - 1.2,
        z: jz,
        w,
        h: height,
        d,
        rot: (r6 - 0.5) * 0.16,
        color,
      })
    }
  }

  // Boxes: one InstancedMesh, standard material lit by the shared sun / hemisphere.
  let buildingMesh: THREE.InstancedMesh | null = null
  if (buildings.length > 0) {
    let list = buildings
    if (list.length > capBuildings) {
      const stride = list.length / capBuildings
      list = Array.from({ length: capBuildings }, (_, i) => list[Math.floor(i * stride)])
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 })
    material.envMapIntensity = 0.25
    buildingMesh = new THREE.InstancedMesh(geometry, material, list.length)
    buildingMesh.name = 'CityBlocks'
    buildingMesh.frustumCulled = false
    const matrix = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const euler = new THREE.Euler()
    const pos = new THREE.Vector3()
    const scale = new THREE.Vector3()
    list.forEach((building, index) => {
      euler.set(0, building.rot, 0)
      quat.setFromEuler(euler)
      pos.set(building.x, building.y, building.z)
      scale.set(building.w, building.h, building.d)
      matrix.compose(pos, quat, scale)
      buildingMesh!.setMatrixAt(index, matrix)
      buildingMesh!.setColorAt(index, building.color)
    })
    buildingMesh.instanceMatrix.needsUpdate = true
    if (buildingMesh.instanceColor) buildingMesh.instanceColor.needsUpdate = true
    buildingMesh.computeBoundingSphere()
    group.add(buildingMesh)
  }

  // City lights: additive warm points floating over the urban fabric.
  let points: THREE.Points | null = null
  let glowTexture: THREE.CanvasTexture | null = null
  if (lights.length > 0) {
    let list = lights
    if (list.length > capLights) {
      const stride = list.length / capLights
      list = Array.from({ length: capLights }, (_, i) => list[Math.floor(i * stride)])
    }
    const positions = new Float32Array(list.length * 3)
    const colors = new Float32Array(list.length * 3)
    list.forEach((light, index) => {
      positions[index * 3] = light.x
      positions[index * 3 + 1] = light.y
      positions[index * 3 + 2] = light.z
      colors[index * 3] = light.color.r
      colors[index * 3 + 1] = light.color.g
      colors[index * 3 + 2] = light.color.b
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    glowTexture = makeGlowTexture()
    const material = new THREE.PointsMaterial({
      size: 30,
      sizeAttenuation: true,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
    points = new THREE.Points(geometry, material)
    points.name = 'CityLights'
    points.frustumCulled = false
    points.visible = false
    points.renderOrder = 4
    group.add(points)
  }

  return {
    group,
    stats: { buildings: buildingMesh?.count ?? 0, lights: points ? points.geometry.getAttribute('position').count : 0 },
    setLightStrength(strength: number) {
      if (!points) return
      const material = points.material as THREE.PointsMaterial
      material.opacity = Math.min(1, Math.max(0, strength)) * 0.92
      points.visible = strength > 0.015
    },
    dispose() {
      group.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (mesh.isMesh || (node as THREE.Points).isPoints) {
          mesh.geometry?.dispose()
          const material = mesh.material
          const list = Array.isArray(material) ? material : material ? [material] : []
          for (const item of list) item.dispose()
        }
      })
      glowTexture?.dispose()
      group.removeFromParent()
    },
  }
}

