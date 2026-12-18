/** Sky dome, sun/hemisphere lights and fog for the grand satellite world, tweened between three moods. */
import * as THREE from 'three'
import type { GrandMood } from './types'

interface MoodState {
  top: THREE.Color
  mid: THREE.Color
  horizon: THREE.Color
  bottom: THREE.Color
  sun: THREE.Color
  sunDir: THREE.Vector3
  skyGlow: THREE.Color
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  sunIntensity: number
  hemiIntensity: number
  ambientIntensity: number
  fog: THREE.Color
  fogDensity: number
  exposure: number
  cityLights: number
  cloudOpacity: number
  envIntensity: number
  sunPower: number
}

function makeMood(partial: {
  top: string
  mid: string
  horizon: string
  bottom: string
  sun: string
  sunDir: [number, number, number]
  skyGlow: string
  hemiSky: string
  hemiGround: string
  sunIntensity: number
  hemiIntensity: number
  ambientIntensity: number
  fog: string
  fogDensity: number
  exposure: number
  cityLights: number
  cloudOpacity: number
  envIntensity: number
  sunPower: number
}): MoodState {
  return {
    top: new THREE.Color(partial.top),
    mid: new THREE.Color(partial.mid),
    horizon: new THREE.Color(partial.horizon),
    bottom: new THREE.Color(partial.bottom),
    sun: new THREE.Color(partial.sun),
    sunDir: new THREE.Vector3(partial.sunDir[0], partial.sunDir[1], partial.sunDir[2]).normalize(),
    skyGlow: new THREE.Color(partial.skyGlow),
    hemiSky: new THREE.Color(partial.hemiSky),
    hemiGround: new THREE.Color(partial.hemiGround),
    sunIntensity: partial.sunIntensity,
    hemiIntensity: partial.hemiIntensity,
    ambientIntensity: partial.ambientIntensity,
    fog: new THREE.Color(partial.fog),
    fogDensity: partial.fogDensity,
    exposure: partial.exposure,
    cityLights: partial.cityLights,
    cloudOpacity: partial.cloudOpacity,
    envIntensity: partial.envIntensity,
    sunPower: partial.sunPower,
  }
}

function copyMood(target: MoodState, source: MoodState): void {
  target.top.copy(source.top)
  target.mid.copy(source.mid)
  target.horizon.copy(source.horizon)
  target.bottom.copy(source.bottom)
  target.sun.copy(source.sun)
  target.sunDir.copy(source.sunDir)
  target.skyGlow.copy(source.skyGlow)
  target.hemiSky.copy(source.hemiSky)
  target.hemiGround.copy(source.hemiGround)
  target.sunIntensity = source.sunIntensity
  target.hemiIntensity = source.hemiIntensity
  target.ambientIntensity = source.ambientIntensity
  target.fog.copy(source.fog)
  target.fogDensity = source.fogDensity
  target.exposure = source.exposure
  target.cityLights = source.cityLights
  target.cloudOpacity = source.cloudOpacity
  target.envIntensity = source.envIntensity
  target.sunPower = source.sunPower
}

function cloneMood(source: MoodState): MoodState {
  const copy = makeMood({
    top: '#000000',
    mid: '#000000',
    horizon: '#000000',
    bottom: '#000000',
    sun: '#000000',
    sunDir: [0, 1, 0],
    skyGlow: '#000000',
    hemiSky: '#000000',
    hemiGround: '#000000',
    sunIntensity: 0,
    hemiIntensity: 0,
    ambientIntensity: 0,
    fog: '#000000',
    fogDensity: 0,
    exposure: 1,
    cityLights: 0,
    cloudOpacity: 0,
    envIntensity: 0,
    sunPower: 1000,
  })
  copyMood(copy, source)
  return copy
}

function lerpMood(target: MoodState, source: MoodState, k: number): void {
  target.top.lerp(source.top, k)
  target.mid.lerp(source.mid, k)
  target.horizon.lerp(source.horizon, k)
  target.bottom.lerp(source.bottom, k)
  target.sun.lerp(source.sun, k)
  target.sunDir.lerp(source.sunDir, k).normalize()
  target.skyGlow.lerp(source.skyGlow, k)
  target.hemiSky.lerp(source.hemiSky, k)
  target.hemiGround.lerp(source.hemiGround, k)
  target.sunIntensity += (source.sunIntensity - target.sunIntensity) * k
  target.hemiIntensity += (source.hemiIntensity - target.hemiIntensity) * k
  target.ambientIntensity += (source.ambientIntensity - target.ambientIntensity) * k
  target.fog.lerp(source.fog, k)
  target.fogDensity += (source.fogDensity - target.fogDensity) * k
  target.exposure += (source.exposure - target.exposure) * k
  target.cityLights += (source.cityLights - target.cityLights) * k
  target.cloudOpacity += (source.cloudOpacity - target.cloudOpacity) * k
  target.envIntensity += (source.envIntensity - target.envIntensity) * k
  target.sunPower += (source.sunPower - target.sunPower) * k
}

const PALETTES: Record<GrandMood, MoodState> = {
  dawn: makeMood({
    top: '#0d2333',
    mid: '#3d606f',
    horizon: '#f2bf8d',
    bottom: '#6a6b5c',
    sun: '#ffd3a1',
    sunDir: [0.84, 0.21, 0.22],
    skyGlow: '#ffc98c',
    hemiSky: '#9fc2d6',
    hemiGround: '#453f31',
    sunIntensity: 2.3,
    hemiIntensity: 1.05,
    ambientIntensity: 0.18,
    fog: '#c7b6a3',
    fogDensity: 0.00003,
    exposure: 0.96,
    cityLights: 0.4,
    cloudOpacity: 0.62,
    envIntensity: 0.42,
    sunPower: 1400,
  }),
  day: makeMood({
    top: '#2a6a9a',
    mid: '#7aa9c4',
    horizon: '#d9e9ef',
    bottom: '#93a8a3',
    sun: '#fff4de',
    sunDir: [0.36, 0.82, 0.4],
    skyGlow: '#fff3d6',
    hemiSky: '#cde5f2',
    hemiGround: '#4e4a39',
    sunIntensity: 2.9,
    hemiIntensity: 1.15,
    ambientIntensity: 0.18,
    fog: '#c2d5dc',
    fogDensity: 0.000021,
    exposure: 1.0,
    cityLights: 0.0,
    cloudOpacity: 0.22,
    envIntensity: 0.55,
    sunPower: 2600,
  }),
  dusk: makeMood({
    top: '#131d3b',
    mid: '#4b4568',
    horizon: '#ff9c5e',
    bottom: '#513b36',
    sun: '#ffb472',
    sunDir: [-0.84, 0.18, 0.18],
    skyGlow: '#ff9e63',
    hemiSky: '#b09aad',
    hemiGround: '#3d2f26',
    sunIntensity: 2.6,
    hemiIntensity: 0.85,
    ambientIntensity: 0.16,
    fog: '#b78d80',
    fogDensity: 0.000027,
    exposure: 1.0,
    cityLights: 1.0,
    cloudOpacity: 0.52,
    envIntensity: 0.36,
    sunPower: 900,
  }),
}

const SKY_RADIUS = 60000

/** Owns the sky dome, lights and fog; call tick() once per rendered frame. */
export class GrandAtmosphere {
  readonly group = new THREE.Group()
  readonly fog: THREE.FogExp2
  readonly sun: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight
  readonly ambient: THREE.AmbientLight
  readonly sky: THREE.Mesh
  private readonly material: THREE.ShaderMaterial
  private readonly current: MoodState
  private readonly target: MoodState
  private readonly centerX: number
  private readonly centerZ: number
  exposure = 1
  cityLightStrength = 0
  cloudOpacity = 0.6
  envIntensity = 0.5

  constructor(scene: THREE.Scene, centerX: number, centerZ: number) {
    this.centerX = centerX
    this.centerZ = centerZ
    this.current = cloneMood(PALETTES.dawn)
    this.target = cloneMood(PALETTES.dawn)

    this.fog = new THREE.FogExp2(PALETTES.dawn.fog.getHex(), PALETTES.dawn.fogDensity)
    scene.fog = this.fog

    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color() },
        midColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        bottomColor: { value: new THREE.Color() },
        sunColor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunPower: { value: 1200 },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 topColor;',
        'uniform vec3 midColor;',
        'uniform vec3 horizonColor;',
        'uniform vec3 bottomColor;',
        'uniform vec3 sunColor;',
        'uniform vec3 sunDir;',
        'uniform float sunPower;',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.2, h));',
        '  col = mix(col, topColor, smoothstep(0.12, 0.72, h));',
        '  float sd = max(dot(d, normalize(sunDir)), 0.0);',
        '  col += sunColor * (pow(sd, sunPower) * 2.4 + pow(sd, 18.0) * 0.28 + pow(sd, 4.0) * 0.05);',
        '  col = mix(col, bottomColor, smoothstep(0.0, 0.26, -h));',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    })
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), this.material)
    this.sky.name = 'GrandSky'
    this.sky.frustumCulled = false
    this.sky.renderOrder = -100
    this.group.add(this.sky)

    this.sun = new THREE.DirectionalLight(0xffffff, 2)
    this.sun.name = 'GrandSun'
    this.group.add(this.sun)
    this.group.add(this.sun.target)
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1)
    this.group.add(this.hemi)
    this.ambient = new THREE.AmbientLight(0xffffff, 0.2)
    this.group.add(this.ambient)
    scene.add(this.group)
    this.apply(true)
  }

  /** Target a mood; the change eases over ~1.2 s unless immediate. */
  setMood(mood: GrandMood, immediate = false): void {
    copyMood(this.target, PALETTES[mood])
    if (immediate) this.apply(true)
  }

  /** Advance the easing, move the sky dome with the camera and push the current state to GPU uniforms. */
  tick(dt: number, camera: THREE.Camera): void {
    const k = 1 - Math.exp(-Math.max(0, dt) * 2.4)
    lerpMood(this.current, this.target, k)
    this.apply(false)
    this.sky.position.copy(camera.position)
  }

  private apply(immediate: boolean): void {
    const cur = this.current
    const u = this.material.uniforms
    if (immediate) {
      /* state is already current */
    }
    u.topColor.value.copy(cur.top)
    u.midColor.value.copy(cur.mid)
    u.horizonColor.value.copy(cur.horizon)
    u.bottomColor.value.copy(cur.bottom)
    u.sunColor.value.copy(cur.sun)
    u.sunDir.value.copy(cur.sunDir)
    u.sunPower.value = cur.sunPower
    this.fog.color.copy(cur.fog)
    this.fog.density = cur.fogDensity
    this.hemi.color.copy(cur.hemiSky)
    this.hemi.groundColor.copy(cur.hemiGround)
    this.hemi.intensity = cur.hemiIntensity
    this.sun.color.copy(cur.sun)
    this.sun.intensity = cur.sunIntensity
    this.ambient.intensity = cur.ambientIntensity
    this.sun.position.set(
      this.centerX + cur.sunDir.x * 30000,
      Math.max(400, cur.sunDir.y * 30000),
      this.centerZ + cur.sunDir.z * 30000,
    )
    this.sun.target.position.set(this.centerX, 500, this.centerZ)
    this.sun.target.updateMatrixWorld()
    this.exposure = cur.exposure
    this.cityLightStrength = cur.cityLights
    this.cloudOpacity = cur.cloudOpacity
    this.envIntensity = cur.envIntensity
  }

  dispose(): void {
    this.sky.geometry.dispose()
    this.material.dispose()
    this.group.removeFromParent()
  }
}




