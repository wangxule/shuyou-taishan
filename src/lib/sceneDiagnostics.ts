/**
 * Browser-QA hooks consumed by the vendored open-3d-skills `site-check` script.
 * They expose only the active renderer and a readiness flag; nothing leaves the page.
 */
import type { WebGLRenderer } from 'three'

export function exposeRenderer(renderer: WebGLRenderer): void {
  window.__app = { renderer }
  window.__ready = false
}

export function markSceneReady(): void {
  window.__ready = true
}

export function clearSceneDiagnostics(renderer: WebGLRenderer | null): void {
  if (renderer && window.__app?.renderer === renderer) {
    window.__ready = false
    delete window.__app
  }
}
