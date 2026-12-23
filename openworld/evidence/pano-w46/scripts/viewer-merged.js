import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3, Color3, Color4 } from '@babylonjs/core/Maths/math.js'
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import '@babylonjs/loaders/glTF/2.0'
const q = new URLSearchParams(location.search)
const url = q.get('url') || './proto-pilot/full-009.merged.gltf'
const canvas = document.getElementById('c')
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true })
const scene = new Scene(engine); scene.useRightHandedSystem = true
scene.clearColor = new Color4(0.33, 0.45, 0.62, 1)
const cam = new TargetCamera('cam', new Vector3(0, 0, 0), scene); cam.minZ = 0.1; cam.maxZ = 30000; cam.fov = Number(q.get('fov') || 1.0)
const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, 0.1), scene); hemi.intensity = 0.85; hemi.groundColor = new Color3(0.24, 0.21, 0.16); hemi.diffuse = new Color3(0.76, 0.85, 1)
const sun = new DirectionalLight('sun', new Vector3(-0.45, -0.8, 0.38), scene); sun.intensity = 2.5; sun.diffuse = new Color3(1, 0.88, 0.7)
const t0 = performance.now()
const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.gltf' })
container.addAllToScene()
const loadMs = Math.round(performance.now() - t0)
let tris = 0, verts = 0, meshes = 0; for (const m of container.meshes) { if (m.getTotalIndices) { tris += Math.round(m.getTotalIndices()/3); verts += m.getTotalVertices ? m.getTotalVertices() : 0; meshes++ } }
const c = q.get('cam'), t = q.get('target')
if (c && t) { const cc = c.split(',').map(Number), tt = t.split(',').map(Number); cam.position.set(cc[0], cc[1], cc[2]); cam.setTarget(new Vector3(tt[0], tt[1], tt[2])) }
window.__w46stats = () => ({ url, loadMs, tris, verts, meshes, materials: scene.materials.length, textures: scene.textures.length, activeMeshes: scene.getActiveMeshes().length, fps: engine.getFps(), heap: performance.memory ? performance.memory.usedJSHeapSize : null })
window.__w46camera = (cc, tt) => { cam.position.set(cc[0], cc[1], cc[2]); cam.setTarget(new Vector3(tt[0], tt[1], tt[2])) }
engine.runRenderLoop(() => scene.render())
window.addEventListener('resize', () => engine.resize())
await new Promise((r) => setTimeout(r, 900))
window.__w46ready = true
console.log('[w46] ready', JSON.stringify(window.__w46stats()))