import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'
import { SEMANTIC_LAYER, SEMANTIC_MASK } from '../../src/world/colliderProxy.ts'
import { instantiateCollisionDocument } from '../../src/world/physicsWorld.ts'
import { PlayerController } from '../../src/game/playerController.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WASM = readFileSync(resolve(ROOT, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'))
const hp = await HavokPhysics({ wasmBinary: new Uint8Array(WASM) })
const engine = new NullEngine(); const scene = new Scene(engine); scene.useRightHandedSystem = true
scene.enablePhysics(new Vector3(0,-9.81,0), new HavokPlugin(true, hp))
const ramp = { id:'ground', semantic:'ground', layer:SEMANTIC_LAYER.ground, mask:SEMANTIC_MASK.ground, sourceRef:{sourceId:'probe',confidence:'designed',license:'MIT'}, shape:{ type:'ramp', rows:{s:[0,80],x:[0,0],y:[0,0],z:[0,80],tx:[0,0],tz:[1,1]}, lats:[-5,0,5], dys:[0,0,0] } }
const doc = { schemaVersion:'collider-proxy-v1', cellId:'probe', routeId:'probe', s:[0,80], units:'m', overlapM:1.2, portals:[], proxies:[ramp] }
const inst = instantiateCollisionDocument(scene, doc)
const pc = new PlayerController(scene, new Vector3(0,0.1,2), { tickRate:60 })
let s = pc.snapshot(0,0); console.log('s0.y', s.y, 'grounded', s.grounded)
for (let i=0;i<12;i++) s=pc.step({forward:0,strafe:0,run:false,jump:false,yaw:0})
console.log('settled y', s.y, 'grounded', s.grounded, 'vy', s.vy)
for (let i=0;i<24;i++) s=pc.step({forward:1,strafe:0,run:false,jump:false,yaw:0,speedTier:'jog'})
console.log('moving y', s.y, 'z', s.z, 'speed', s.speed)
let maxY=s.y; for(let i=0;i<120;i++){ s=pc.step({forward:1,strafe:0,run:false,jump:false,yaw:0,speedTier:'jog'}); maxY=Math.max(maxY,s.y) }
console.log('maxY after 2s', maxY)
// raycast from center down
const pe = scene.getPhysicsEngine(); const from = new Vector3(s.x, s.y+0.86, s.z); const to = new Vector3(s.x, s.y-0.3, s.z)
const hit = pe.raycast(from,to,{membership:0x0800,collideWith:0x000f,shouldHitTriggers:false})
console.log('raycast hit', hit.hasHit, hit.hasHit ? hit.hitPointWorld.y : null, 'feet', s.y, 'gap', hit.hasHit ? (s.y - hit.hitPointWorld.y) : null)
pc.dispose(); inst.dispose(); await scene.dispose(); engine.dispose()