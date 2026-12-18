/** M6 atmosphere polish: soft procedural cloud-sea / mist banks hugging the mid-mountain slopes. */
import * as THREE from 'three'

export interface GrandCloudSea {
  group: THREE.Group
  /** 0..1 overall visibility (mood driven). */
  setStrength(strength: number): void
  tick(dt: number): void
  dispose(): void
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

/** White-on-transparent cloud wisp texture with a soft elliptical fade baked into the alpha. */
function makeCloudTexture(seed: number, blobs: number, stretch: number): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, size, size)
    ctx.filter = 'blur(9px)'
    const rand = mulberry32(seed)
    for (let i = 0; i < blobs; i++) {
      const x = size * (0.1 + rand() * 0.8)
      const y = size * (0.15 + rand() * 0.7)
      const radius = (16 + rand() * 70) * stretch
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
      gradient.addColorStop(0, 'rgba(255,255,255,' + (0.2 + rand() * 0.3).toFixed(3) + ')')
      gradient.addColorStop(0.55, 'rgba(255,255,255,' + (0.1 + rand() * 0.15).toFixed(3) + ')')
      gradient.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    ctx.filter = 'none'
    // Fade the layer to zero near its rectangle edge so the plane never shows a hard border.
    ctx.globalCompositeOperation = 'destination-in'
    const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5)
    mask.addColorStop(0, 'rgba(0,0,0,1)')
    mask.addColorStop(0.55, 'rgba(0,0,0,0.82)')
    mask.addColorStop(0.82, 'rgba(0,0,0,0.28)')
    mask.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = mask
    ctx.fillRect(0, 0, size, size)
    ctx.globalCompositeOperation = 'source-over'
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}

interface CloudLayer {
  mesh: THREE.Mesh
  material: THREE.MeshBasicMaterial
  baseOpacity: number
  texture: THREE.CanvasTexture
}

/** Build 3 horizontal cloud decks around the summit block (altitudes in metres above sea level). */
export function createGrandCloudSea(frame: { centerX: number; centerZ: number }): GrandCloudSea {
  const group = new THREE.Group()
  group.name = 'GrandCloudSea'
  const layers: CloudLayer[] = []
  const defs: Array<{ size: [number, number]; x: number; y: number; z: number; rot: number; base: number; seed: number; blobs: number; stretch: number }> = [
    // cloud sea around the central massif — sits above 中天门 (843 m) and cuts across the upper slopes
    { size: [16000, 12000], x: frame.centerX + 200, y: 1120, z: frame.centerZ - 1500, rot: 0.12, base: 0.58, seed: 0x9e37, blobs: 80, stretch: 1.15 },
    // thinner high veil wrapping the summit cluster
    { size: [9000, 6800], x: frame.centerX - 900, y: 1330, z: frame.centerZ - 2000, rot: -0.22, base: 0.34, seed: 0x51f1, blobs: 55, stretch: 0.85 },
  ]
  for (const def of defs) {
    const texture = makeCloudTexture(def.seed, def.blobs, def.stretch)
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xfff8ec,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.size[0], def.size[1]), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = def.rot
    mesh.position.set(def.x, def.y, def.z)
    mesh.renderOrder = 2
    mesh.name = 'CloudDeck'
    group.add(mesh)
    layers.push({ mesh, material, baseOpacity: def.base, texture })
  }
  let strength = 0.6
  let time = 0
  const apply = () => {
    for (const layer of layers) {
      layer.material.opacity = layer.baseOpacity * strength
      layer.mesh.visible = strength > 0.02
    }
  }
  apply()
  return {
    group,
    setStrength(next: number) {
      strength = Math.min(1.2, Math.max(0, next))
      apply()
    },
    tick(dt: number) {
      time += dt
      // Slow breathing so the cloud sea reads as alive, not a painted slab.
      const pulse = 1 + Math.sin(time * 0.16) * 0.06
      for (const layer of layers) layer.material.opacity = layer.baseOpacity * strength * pulse
    },
    dispose() {
      for (const layer of layers) {
        layer.mesh.geometry.dispose()
        layer.material.dispose()
        layer.texture.dispose()
      }
      group.removeFromParent()
      group.clear()
    },
  }
}
 
 
 
