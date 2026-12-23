/** Standalone Babylon harness for the task-113 泰安老街 GLB/collider preview (not the app). */
import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'
import { createCityStreet } from '/src/game/cityStreet.ts'

type Profile = { arrays: { s: number[]; x: number[]; y: number[]; z: number[]; tx: number[]; tz: number[] } }
const canvas = document.getElementById('c') as HTMLCanvasElement
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true })
const scene = new Scene(engine)
scene.clearColor = new Color4(0.49, 0.62, 0.76, 1)
const camera = new FreeCamera('harness-cam', new Vector3(0, 160, 0), scene)
camera.minZ = 0.06; camera.maxZ = 10000; camera.fov = 0.9
const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, -0.2), scene)
hemi.intensity = 0.85; hemi.diffuse = new Color3(1, 0.96, 0.9); hemi.groundColor = new Color3(0.38, 0.36, 0.32)
const sun = new DirectionalLight('sun', new Vector3(-0.35, -1, 0.35), scene)
sun.intensity = 1.7; sun.diffuse = new Color3(1, 0.93, 0.82)
scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, await HavokPhysics()))

const profile = (await (await fetch('/data/generated/full-profile.json')).json()) as Profile
const A = profile.arrays, N = A.s.length
function centerAt(s: number) {
  let lo = 0, hi = N - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  const t = (s - A.s[lo]) / Math.max(1e-9, A.s[hi] - A.s[lo])
  const lerp = (a: number, b: number) => a + (b - a) * t
  const tx = lerp(A.tx[lo], A.tx[hi]), tz = lerp(A.tz[lo], A.tz[hi]); const l = Math.hypot(tx, tz) || 1
  return { x: lerp(A.x[lo], A.x[hi]), y: lerp(A.y[lo], A.y[hi]), z: lerp(A.z[lo], A.z[hi]), tx: tx / l, tz: tz / l }
}
const street = await createCityStreet(scene, { baseUrl: '/data/city-street/' })
let lastS = 0
function tick(s: number) { lastS = s; street.tick(s) }
function setPose(s: number, headingOffsetDeg = 0, lateral = 0, eye = 1.65, pitchDeg = 0) {
  const c = centerAt(s)
  const yaw = Math.atan2(c.tx, c.tz) + headingOffsetDeg * Math.PI / 180
  camera.position.set(c.x - c.tz * lateral, c.y + eye, c.z + c.tx * lateral)
  const tgt = camera.position.add(new Vector3(Math.sin(yaw), Math.tan(pitchDeg * Math.PI / 180), Math.cos(yaw)))
  camera.setTarget(tgt)
}
engine.runRenderLoop(() => scene.render())
setInterval(() => { if (lastS) street.tick(lastS) }, 250)
window.__harness = {
  street, scene, engine, tick, setPose, centerAt,
  snapshot: () => street.snapshot(),
  setEnabled: (on: boolean) => street.setEnabled(on),
  meshNames: () => scene.meshes.filter((m) => m.metadata && (m.metadata as any).cityStreet).map((m) => m.name),
}
window.__B = { Vector3, Matrix }
window.__harnessReady = true