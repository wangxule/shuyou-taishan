/// <reference types="vite/client" />

import type * as THREE from 'three'

declare global {
  interface Window {
    /** Active Three.js renderer, exposed for the vendored site-check skill. */
    __app?: { renderer: THREE.WebGLRenderer }
    /** True only after the active 3D scene has loaded successfully. */
    __ready?: boolean
  }
}

export {}
