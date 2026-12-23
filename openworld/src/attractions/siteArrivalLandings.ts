/**
 * W24 (task-142): outside-gate map-arrival landings for the 25 non-daimiao sites.
 *
 * Data: world-src/panorama/site-arrival-landings.json (built by
 * scripts/build-site-arrival-landings.mjs). Each landing is a route point BEFORE the station
 * (approach side), outside the collision shell with LOS to the attraction; the map-click
 * arrival lands there instead of the old s−15 point that sat inside gates/halls.
 * daimiao keeps the 正阳门外 48 m ENTRY_VISTA.spawn (W1).
 */
import landingsRaw from '../../world-src/panorama/site-arrival-landings.json' with { type: 'json' }

export type SiteArrivalViewTarget = 'al' | 'hl' | 'bc' | 'bt' | 'at'

export interface SiteArrivalLanding {
  stationId: string
  name: string
  /** Route arc-length of the landing (before the station's s). */
  s: number
  x: number
  y: number
  z: number
  yawRad: number
  pitchRad: number
  lookAt: [number, number, number]
  viewTarget: SiteArrivalViewTarget
  dAnchorM: number
  clearanceM: number | null
  los: Record<string, boolean>
  approachKind: string
  basis: string
}

interface SiteArrivalLandingDoc {
  schemaVersion: string
  generatedAt: string
  generator: string
  method: string
  daimiao: { use: string; note: string }
  thresholds: Record<string, number>
  landings: Record<string, SiteArrivalLanding>
}

export const SITE_ARRIVAL_LANDINGS_DOC = landingsRaw as unknown as SiteArrivalLandingDoc
export const SITE_ARRIVAL_LANDINGS: Readonly<Record<string, SiteArrivalLanding>> = SITE_ARRIVAL_LANDINGS_DOC.landings

export function siteArrivalLandingFor(stationId: string): SiteArrivalLanding | null {
  return SITE_ARRIVAL_LANDINGS[stationId] ?? null
}

export function siteArrivalLandingCount(): number { return Object.keys(SITE_ARRIVAL_LANDINGS).length }
