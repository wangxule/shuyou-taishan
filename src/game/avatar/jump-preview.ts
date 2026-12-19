import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const q = new URLSearchParams(location.search)
const tt = Number(q.get('t') || 0.3)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(900, 900)
renderer.setClearColor(0x1b2328)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.4))
const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(2, 4, 3); scene.add(sun)
scene.add(new THREE.GridHelper(6, 12, 0x445566, 0x334455))
const cam = new THREE.PerspectiveCamera(42, 1, 0.05, 60)
cam.position.set(2.6, 1.45, 3.4); cam.lookAt(0, 1.0, 0)

const gltf = await new GLTFLoader().loadAsync('/v3/avatar/taishan-xingzhe.glb')
scene.add(gltf.scene)
const mixer = new THREE.AnimationMixer(gltf.scene)
const clip = gltf.animations.find((a) => a.name === 'Jump')
const a = mixer.clipAction(clip!)
a.play(); a.time = tt; mixer.update(0)
document.getElementById('h')!.textContent = 'Jump @ ' + tt + 's / ' + clip!.duration.toFixed(2)
renderer.render(scene, cam)
;(window as unknown as Record<string, unknown>).__ready = true
