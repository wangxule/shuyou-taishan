import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3, Color3, Color4 } from '@babylonjs/core/Maths/math.js'
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import '@babylonjs/loaders/glTF/2.0'
import '@babylonjs/core/Culling/ray.js'
const q = new URLSearchParams(location.search)
const chunkIds = (q.get('chunks') || 'full-009').split(',').filter(Boolean)
const canvas = document.getElementById('c')
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true })
const scene = new Scene(engine)
scene.useRightHandedSystem = true // match production (src/game/quality.ts:144): glTF world coords stay unflipped
scene.clearColor = new Color4(0.055, 0.075, 0.10, 1)
const cam = new TargetCamera('cam', new Vector3(0, 200, 200), scene)
cam.minZ = 0.5; cam.maxZ = 30000; cam.fov = 0.9
const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, 0.1), scene); hemi.intensity = 0.85; hemi.groundColor = new Color3(0.16, 0.15, 0.14)
const sun = new DirectionalLight('sun', new Vector3(-0.5, -0.85, 0.25), scene); sun.intensity = 1.35; sun.diffuse = new Color3(1.0, 0.95, 0.85); sun.specular = new Color3(0.15, 0.14, 0.12)
const t0 = performance.now()
const stats = { viewer: 'w45-static-merge-viewer', chunks: [], load: {}, scene: {}, memory: {} }
stats.memory.before = performance.memory ? performance.memory.usedJSHeapSize : null
let totalTris = 0, totalVerts = 0, totalMeshes = 0
for (const id of chunkIds) {
  const t = performance.now()
  const url = './proto/chunks/' + id + '.static.glb'
  const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' })
  container.addAllToScene()
  const ms = performance.now() - t
  let tris = 0, verts = 0, meshes = 0
  for (const m of container.meshes) { if (m.getTotalIndices) { tris += Math.round(m.getTotalIndices() / 3); verts += m.getTotalVertices ? m.getTotalVertices() : 0; meshes++ } }
  totalTris += tris; totalVerts += verts; totalMeshes += meshes
  stats.chunks.push({ id, loadMs: Math.round(ms), tris, verts, meshes })
  console.log('[w45] loaded', id, 'in', Math.round(ms), 'ms', tris, 'tris')
}
const loadMs = Math.round(performance.now() - t0)
// camera: explicit cam + target, else auto frame around the loaded chunk bounds (mesh bounding boxes)
let center = new Vector3(0, 0, 0), rad = 100
if (q.get('cam') && q.get('target')) {
  const c = q.get('cam').split(',').map(Number), t = q.get('target').split(',').map(Number)
  cam.position.set(c[0], c[1], c[2]); cam.setTarget(new Vector3(t[0], t[1], t[2]))
} else {
  let mn = new Vector3(Infinity, Infinity, Infinity), mx = new Vector3(-Infinity, -Infinity, -Infinity)
  for (const m of scene.meshes) { if (!m.getBoundingInfo) continue; const b = m.getBoundingInfo().boundingBox; mn = Vector3.Minimize(mn, b.minimumWorld); mx = Vector3.Maximize(mx, b.maximumWorld) }
  center = mn.add(mx).scale(0.5); const size = mx.subtract(mn); rad = Math.max(size.x, size.z, size.y * 1.5)
  cam.position.set(center.x - rad * 0.55, center.y + rad * 0.42 + 15, center.z + rad * 0.62); cam.setTarget(center)
}
if (q.get('fov')) cam.fov = Number(q.get('fov'))
stats.load.totalMs = loadMs; stats.load.chunkCount = chunkIds.length; stats.load.tris = totalTris; stats.load.verts = totalVerts; stats.load.meshes = totalMeshes
stats.scene.activeMeshes = scene.getActiveMeshes().length; stats.scene.materials = scene.materials.length; stats.scene.textures = scene.textures.length
stats.memory.after = performance.memory ? performance.memory.usedJSHeapSize : null
window.__w45stats = () => ({ ...stats, fps: engine.getFps(), activeMeshes: scene.getActiveMeshes().length, drawCalls: engine._drawCalls != null ? engine._drawCalls : null, memoryNow: performance.memory ? performance.memory.usedJSHeapSize : null })
window.__w45camera = (c, t) => { cam.position.set(c[0], c[1], c[2]); cam.setTarget(new Vector3(t[0], t[1], t[2])) }
engine.runRenderLoop(() => scene.render())
window.addEventListener('resize', () => engine.resize())
await new Promise((r) => setTimeout(r, 800))
window.__w45ready = true
window.__w45 = stats
window.__w45scene = scene; window.__w45cameraObj = cam; window.__w45engine = engine
console.log('[w45] ready', JSON.stringify(stats.load))
window.__w45measure = async (sec = 3) => { const t0 = performance.now(); const gaps = []; let last = t0; let n = 0; await new Promise((resolve) => { const tick = (t) => { gaps.push(t - last); last = t; n++; if (t - t0 < sec * 1000) requestAnimationFrame(tick); else resolve(); }; requestAnimationFrame(tick); }); gaps.shift(); gaps.sort((a,b)=>a-b); const sum = gaps.reduce((a,b)=>a+b,0); const renderT0 = performance.now(); for (let i=0;i<30;i++) scene.render(); const renderMs = (performance.now()-renderT0)/30; return { frames: gaps.length, avgMs: +(sum/gaps.length).toFixed(2), p50: +gaps[Math.floor(gaps.length*0.5)].toFixed(2), p95: +gaps[Math.floor(gaps.length*0.95)].toFixed(2), max: +gaps[gaps.length-1].toFixed(2), avgFps: +(1000/(sum/gaps.length)).toFixed(1), renderMsPerFrame: +renderMs.toFixed(2), activeMeshes: scene.getActiveMeshes().length, drawCalls: engine._drawCalls && engine._drawCalls._current != null ? engine._drawCalls._current : null, memoryNow: performance.memory ? performance.memory.usedJSHeapSize : null }; };
